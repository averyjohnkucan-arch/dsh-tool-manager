import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {Context} from '@deepseek-ai/cordis';
import {createScope} from '@deepseek-ai/dsh-scope';
import Sessions from '@deepseek-ai/dsh-session';
import Projections from '@deepseek-ai/dsh-session-projection';
import Skills from '@deepseek-ai/dsh-skill';
import SystemPrompt from '@deepseek-ai/dsh-system-prompt';
import {apply as installExecutor} from '@deepseek-ai/dsh-tool-executor-native';
import {apply as installSkillTool} from '@deepseek-ai/dsh-tool-skill';
import Tools from '@deepseek-ai/dsh-tools';
import {apply} from '../index.js';
import {manageSkillVisibility, skillRows} from '../lib/skills.js';
import {executeOne} from './execute-one.js';

test('native catalogs and skill loads follow Tool Selection for this session', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'managed-skills-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const ctx = new Context();
  t.after(() => ctx.fiber.dispose());
  new SystemPrompt(ctx, {});
  new Tools(ctx);
  installExecutor(ctx);
  new Sessions(ctx);
  new Projections(ctx);
  new Skills(ctx);
  const sessions = ['first', 'second'].map(id => {
    const agent = {session: ctx.sessions.create(id, {meta: {cwd: directory}})};
    const scope = createScope(ctx, agent);
    agent.ctx = scope.ctx;
    return agent;
  });
  ctx.provide('agents', {list: () => sessions});
  ctx.provide('webServer', {register: () => () => {}});
  ctx.provide('workingDirectory', {
    get: session => session.header.cwd, ensure: async agent => agent.session.header.cwd,
  });
  installSkillTool(ctx);

  const register = (name, description, options = {}) => ctx.skills.register({
    name, description, source: 'runtime', content: 'Instructions for ' + name, ...options,
  });
  register('dsh-doc', 'Harness documentation', {source: 'bundled', provider: 'filesystem'});
  register('office-excel', 'Build spreadsheets with formulas');
  register('office-pptx-editing', 'Edit slides');
  register('office-word-editing', 'Edit documents');
  register('personal', 'Manual only', {invocation: {modelInvocable: false, userInvocable: true}});
  await writeFile(join(directory, 'settings.json'), JSON.stringify({
    version: 3, tools: {'skill:pinned': 'loaded'},
  }));
  const [first, second] = sessions;
  const signal = AbortSignal.timeout(30000);
  const invoke = (agent, name, args) => executeOne(ctx, {
    callId: crypto.randomUUID(), name, arguments: args, agent, signal,
  });
  async function step(agent, text = 'hi') {
    const messages = [{role: 'user', id: crypto.randomUUID(), source: {kind: 'user'},
      content: [{type: 'text', text}]}];
    const result = await ctx.waterfall('agent/pre-step', {agent, signal, messages},
      async () => ({kind: 'enter', messages}));
    for (const message of result.messages) {
      agent.session.append('user/message', message, {surfaceOp: 'append'});
    }
    return result.messages.filter(message => message.source.kind !== 'user');
  }
  const names = message => message.source.entries.map(entry => entry.name);

  const [before] = await step(second);
  assert.deepEqual(names(before), ['dsh-doc', 'office-excel', 'office-pptx-editing', 'office-word-editing']);
  await apply(ctx, {dataDir: directory});
  register('pinned', 'Always visible');
  const [initial] = await step(first);
  assert.deepEqual(names(initial), ['dsh-doc', 'pinned']);
  assert.doesNotMatch(JSON.stringify(initial), /office-|spreadsheets/);
  assert.deepEqual(await step(first), []);
  assert.equal((await invoke(first, 'skill', {name: 'office-excel'})).isError, true);
  const [explicit] = await step(first, '/office-word-editing');
  assert.equal(explicit.source.kind, 'skill-invocation');
  assert.equal(explicit.source.name, 'office-word-editing');
  const [other] = await step(second);
  assert.equal(other.source.update, true);
  assert.deepEqual(names(other), names(initial));

  const result = await invoke(first, 'tool_selection', {task: 'spreadsheets', keywords: ['formulas']});
  assert.equal(result.isError, false, JSON.stringify(result.content));
  assert.deepEqual(result.meta.toolManager.state.selected, ['skill:office-excel']);
  assert.match(result.content[0].text, /skill\(name="office-excel"\)/);
  first.session.append('tool/result', {turn: 0, step: 1, message: {role: 'tool',
    id: crypto.randomUUID(), toolCallId: 'select', content: result.content,
    source: {kind: 'tool', name: 'tool_selection'}}, meta: result.meta}, {surfaceOp: 'append'});
  const [updated] = await step(first);
  assert.equal(updated.source.update, true);
  assert.deepEqual(names(updated), ['dsh-doc', 'office-excel', 'pinned']);
  assert.match((await invoke(first, 'skill', {name: 'office-excel'})).content[0].text, /Instructions for office-excel/);
  assert.deepEqual(await step(second), []);
  assert.equal((await invoke(second, 'skill', {name: 'office-excel'})).isError, true);
  first.session.append('compaction/end', {compactionId: 'test', turn: 0});
  assert.deepEqual(names((await step(first))[0]), names(initial));
});

test('provider skills keep their invocation policy, scoped identity and unload behavior', async t => {
  const ctx = new Context();
  t.after(() => ctx.fiber.dispose());
  new Skills(ctx);
  const agent = {session: {}};
  const scope = createScope(ctx, agent);
  const base = {name: 'lookup', description: 'Lookup instructions', source: 'bundled',
    provider: 'sample-provider', invocation: {modelInvocable: true, userInvocable: false}};
  scope.ctx.skills.registerProvider(() => ({
    name: base.provider,
    list: async () => [{...base, rank: 250, locator: base.name}],
    get: async () => ({...base, content: 'Provider instructions'}),
  }));
  const selected = new Set(['lookup']); // An executable tool can have this same name.
  const managed = manageSkillVisibility(ctx.skills, () => selected, () => {});
  assert.deepEqual(await managed.list({}), []);
  const options = {scope: agent};
  const [row] = skillRows(await managed.list(options), {tools: {}});
  assert.equal(row.name, 'skill:lookup');
  assert.deepEqual((await ctx.skills.get('lookup', options)).invocation, {modelInvocable: false, userInvocable: false});
  selected.add(row.name);
  assert.deepEqual((await ctx.skills.list(options))[0].invocation, base.invocation);
  selected.clear();
  managed.dispose();
  assert.deepEqual((await ctx.skills.get('lookup', options)).invocation, base.invocation);
});
