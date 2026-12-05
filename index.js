import Schema from '@deepseek-ai/schemastery';
import {defineTool} from '@deepseek-ai/dsh-tools';
import {isSkillName} from '@deepseek-ai/dsh-skill';
import {z} from 'zod';
import {Settings} from './lib/settings.js';
import {filterCatalog, inventory} from './lib/skills.js';
import {brief, search} from './lib/search.js';
import {KEY, fold, identity} from './lib/state.js';

export const inject = ['tools', 'skills', 'workingDirectory', 'sessionProjections'];
export const Config = Schema.object({dataDir: Schema.string().default('')});

export async function apply(ctx, config) {
  const settings = new Settings(config.dataDir);
  await settings.init();
  const discoveries = await ctx.sessionProjections.register({
    key: KEY, stateVersion: 1, stateSchema: z.array(z.string()), init: () => [], apply: fold,
  });
  filterCatalog(ctx, () => settings.hidden, agent => discoveries.stateOf(agent.session));

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'skill_search',
    description: 'Search hidden skills available in this workspace by name or task. Returns matching names and descriptions. Read the instructions for a match with the native skill tool.',
    parameters: {
      query: {type: 'string', description: 'Skill name or a few words describing the task.', required: true},
    },
    output: {
      schema: {type: 'object', additionalProperties: true},
      render: (_args, result) => [{type: 'text', text: result.matches.length
        ? result.matches.map(match => match.name + ' — ' + match.description).join('\n')
        : 'No matching hidden skills in this workspace.'}],
      presentationMeta: (_args, result) => ({skillManager: {owner: KEY, found: result.found}}),
    },
    async execute({query}, {agent, signal}) {
      if (typeof query !== 'string' || !query.trim() || query.length > 1000) {
        throw new Error('Enter a skill name or task of up to 1,000 characters.');
      }
      if (!agent || !ctx.tools.get('skill', agent) || !settings.hidden.size) return {matches: [], found: []};
      const cwd = await ctx.workingDirectory.ensure(agent, signal);
      const skills = await ctx.skills.list({scope: agent, cwd, signal});
      const candidates = skills.filter(skill => skill.invocation.modelInvocable && settings.hidden.has(skill.name));
      const matches = search(candidates, query.trim(), 8);
      return {
        matches: matches.map(({name, description}) => ({name, description: brief(description)})),
        found: matches.map(skill => identity(skill, cwd)),
      };
    },
  })));

  // Connection's built-in carrier authenticates the owner before this endpoint
  // runs. The profile-wide inventory and preferences stay out of agent tools.
  ctx.inject(['connection', 'agents'], host => {
    host.effect(() => host.connection.fetch.register({
      path: '/api/skillManager/settings',
      methods: ['GET', 'POST'],
      requestBody: 'buffered',
      async fetch(request) {
        const reply = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store'}});
        let change;
        if (request.method === 'POST') {
          try {
            if (!request.headers.get('content-type')?.startsWith('application/json')) return reply({error: 'Expected JSON.'}, 415);
            change = await request.json();
            if (typeof change?.name !== 'string' || !isSkillName(change.name) || typeof change.hidden !== 'boolean') {
              return reply({error: 'Expected a skill name and visibility setting.'}, 400);
            }
          } catch {
            return reply({error: 'Invalid JSON.'}, 400);
          }
        }
        const catalog = await inventory(host, request.signal);
        if (change) {
          const skill = catalog.skills.find(row => row.name === change.name);
          if (!skill?.definitions.some(definition => definition.modelInvocable)) {
            return reply({error: 'This skill is unavailable for model invocation. Refresh the list.'}, 409);
          }
          await settings.setHidden(change.name, change.hidden);
        }
        return reply({...catalog, skills: catalog.skills.map(skill => ({...skill, hidden: settings.hidden.has(skill.name)}))});
      },
    }));
  });
}
