import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Context} from '@deepseek-ai/cordis';
import {createScope} from '@deepseek-ai/dsh-scope';
import Sessions from '@deepseek-ai/dsh-session';
import Projections from '@deepseek-ai/dsh-session-projection';
import Skills from '@deepseek-ai/dsh-skill';
import {apply as installFiles} from '@deepseek-ai/dsh-skill-filesystem';
import SystemPrompt from '@deepseek-ai/dsh-system-prompt';
import {apply as installExecutor} from '@deepseek-ai/dsh-tool-executor-native';
import {apply as installSkillTool} from '@deepseek-ai/dsh-tool-skill';
import Tools, {defineTool} from '@deepseek-ai/dsh-tools';
import * as plugin from '../index.js';
import {executeOne} from './execute-one.js';

for (const managerFirst of [true, false]) {
  test('registered skills and normal tools in native Harness, manager ' + (managerFirst ? 'first' : 'last'), async t => {
    const root = await mkdtemp(join(tmpdir(), 'skill-manager-native-'));
    t.after(() => rm(root, {recursive: true, force: true}));
    const ctx = new Context();
    t.after(() => ctx.fiber.dispose());
    new SystemPrompt(ctx, {});
    new Tools(ctx);
    installExecutor(ctx);
    new Sessions(ctx);
    new Projections(ctx);
    new Skills(ctx);
    const workspaces = ['books', 'maps'].map(name => join(root, name));
    for (const path of workspaces) await mkdir(join(path, '.git'), {recursive: true});
    const agents = ['first', 'second', 'separate'].map((id, i) => {
      const cwd = workspaces[i === 2 ? 1 : 0];
      const agent = {session: ctx.sessions.create(id, {meta: {cwd}})};
      agent.ctx = createScope(ctx, agent).ctx;
      return agent;
    });
    const [first, second, separate] = agents;
    ctx.provide('agents', {list: () => agents});
    ctx.provide('workspaceRegistry', {list: () => workspaces.map(path => ({path}))});
    ctx.provide('workingDirectory', {get: session => session.header.cwd, ensure: async agent => agent.session.header.cwd});
    let endpoint;
    ctx.provide('connection', {fetch: {register: route => {endpoint = route; return () => {endpoint = undefined;};}}});
    async function skillFile(parent, name, description, body, manual = false) {
      const dir = join(parent, 'skills', name);
      await mkdir(dir, {recursive: true});
      const policy = manual ? 'disable-model-invocation: true\n' : '';
      await writeFile(join(dir, 'SKILL.md'), '---\nname: ' + name + '\ndescription: ' + description + '\n' + policy + '---\n' + body);
    }
    const userHome = join(root, 'user-agents');
    await skillFile(userHome, 'personal-notes', 'User notes', 'Private personal instructions.');
    await skillFile(join(workspaces[0], '.agents'), 'ledger-guide', 'Reconcile book balances', 'Bookkeeping fixture instructions.');
    await skillFile(join(workspaces[1], '.agents'), 'ledger-guide', 'Separate map inventory', 'Maps, another workspace.');
    await skillFile(join(workspaces[0], '.agents'), 'manual-only', 'Manual guidance', 'Explicit gesture body.', true);
    installFiles(ctx, {dshHome: join(root, 'dsh'), agentsHome: userHome, watch: false});
    ctx.skills.register({name: 'dsh-doc', description: 'Harness documentation', content: 'Host docs.', source: 'bundled'});
    ctx.skills.register({name: 'office-sheets', description: 'Spreadsheet workflows', content: 'Office docs.', source: 'runtime'});
    function addTool(name) {
      ctx.tools.register(defineTool({name, description: name, parameters: {},
        output: {schema: {type: 'string'}, render: (_args, value) => [{type: 'text', text: value}]}, execute: () => name}));
    }
    addTool('browser_tabs');
    if (!managerFirst) installSkillTool(ctx);
    const fiber = await ctx.plugin(plugin, {dataDir: join(root, 'preferences')});
    if (managerFirst) installSkillTool(ctx);
    addTool('calendar_lookup');
    const signal = AbortSignal.timeout(20000);
    async function api(change) {
      const options = change ? {method: 'POST', body: JSON.stringify(change), headers: {'content-type': 'application/json'}} : {};
      const response = await endpoint.fetch(new Request('http://localhost' + endpoint.path, options));
      return {status: response.status, data: await response.json()};
    }
    async function step(agent, text = 'hi') {
      const messages = [{role: 'user', id: crypto.randomUUID(), source: {kind: 'user'}, content: [{type: 'text', text}]}];
      const result = await ctx.waterfall('agent/pre-step', {agent, signal, messages}, async () => ({kind: 'enter', messages}));
      for (const message of result.messages) agent.session.append('user/message', message, {surfaceOp: 'append'});
      return result.messages;
    }
    const catalog = messages => messages.find(m => m.source.kind === 'skill-catalog')?.source.entries.map(e => e.name);
    const call = (agent, name, args) => executeOne(ctx, {agent, signal, name, arguments: args, callId: crypto.randomUUID()});
    async function offered(agent) {
      const modelSelection = {provider: 'local', model: 'fixture'};
      const tools = await ctx.tools.resolve({agent, modelSelection, signal});
      try {
        const prompt = await ctx.systemPrompt.assemble({scope: agent, modelSelection, toolSet: tools, signal});
        return prompt.tools.map(t => t.name).sort();
      } finally { tools.dispose(); }
    }
    const native = ['browser_tabs', 'calendar_lookup', 'skill', 'skill_search'];
    for (const agent of agents) assert.deepEqual(await offered(agent), native);
    const before = await api();
    assert.equal(before.status, 200);
    assert.deepEqual(before.data.skills.map(s => s.name), ['dsh-doc','ledger-guide','manual-only','office-sheets','personal-notes']);
    const ledger = before.data.skills.find(s => s.name === 'ledger-guide');
    assert.equal(ledger.definitions.length, 2);
    assert(ledger.definitions.every(d => d.source === 'project-agents'));
    assert(before.data.skills.every(s => !s.hidden));
    assert.deepEqual(catalog(await step(first)), ['dsh-doc','ledger-guide','office-sheets','personal-notes']);
    const hidden = await api({name: 'ledger-guide', hidden: true});
    assert.equal(hidden.data.skills.find(s => s.name === 'ledger-guide').hidden, true);
    assert.equal((await api({name: 'manual-only', hidden: true})).status, 409);
    assert.equal((await api({name: 'browser_tabs', hidden: true})).status, 400);
    for (const agent of agents) assert.deepEqual(catalog(await step(agent)), ['dsh-doc','office-sheets','personal-notes']);
    assert.equal(catalog(await step(first)), undefined, 'unchanged catalog is not reinjected');
    assert.match((await call(first, 'calendar_lookup', {})).content[0].text, /calendar_lookup/);
    assert.match((await call(separate, 'skill_search', {query: 'book balances'})).content[0].text, /No matching/);
    const batch = await ctx.tools.execute({agent: first, signal, log: {turn: 0, step: 0}, calls: [{
      type: 'tool-call', id: 'find', name: 'skill_search', arguments: JSON.stringify({query: 'book balances'}),
    }]});
    const hit = batch.results[0].result;
    assert.equal(hit.isError, false);
    assert.match(hit.content[0].text, /ledger-guide.*book balances/);
    assert.doesNotMatch(hit.content[0].text, /fixture instructions|map inventory/);
    assert(catalog(await step(first)).includes('ledger-guide'));
    assert.match((await call(first, 'skill', {name: 'ledger-guide'})).content[0].text, /Bookkeeping fixture instructions/);
    assert.equal(catalog(await step(second)), undefined);
    assert.equal(catalog(await step(separate)), undefined);
    first.session.append('compaction/end', {turn: 0, compactionId: 'complete'});
    assert(!catalog(await step(first)).includes('ledger-guide'));
    const explicit = await step(second, '/manual-only');
    assert(explicit.some(m => m.source.kind === 'skill-invocation' && m.content[0].text.includes('Explicit gesture body')));
    assert.equal((await call(second, 'skill', {name: 'manual-only'})).isError, true);
    assert((await step(second, '/ledger-guide')).some(m => m.source.kind === 'skill-invocation'));
    assert.deepEqual(await offered(second), native);
    await api({name: 'ledger-guide', hidden: false});
    assert(catalog(await step(second)).includes('ledger-guide'));
    await api({name: 'dsh-doc', hidden: true});
    assert(!catalog(await step(second)).includes('dsh-doc'));
    const restricted = second.ctx.tools.restrict({deny: ['skill']});
    assert.match((await call(second, 'skill_search', {query: 'dsh-doc'})).content[0].text, /No matching/);
    restricted();
    await fiber.dispose();
    assert.equal(endpoint, undefined);
    assert(catalog(await step(second)).includes('dsh-doc'));
    assert.deepEqual(await offered(second), ['browser_tabs','calendar_lookup','skill']);
  });
}
