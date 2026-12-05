import {AsyncLocalStorage} from 'node:async_hooks';
import {identity} from './state.js';

// RC4 and RC5 build the native catalog from a scoped snapshot during pre-step.
// Limit this adapter to that async call chain. The native skill reader, slash
// menu, registry inventory and concurrent agents keep their normal policies.
export function filterCatalog(ctx, hidden, discovered) {
  const building = new AsyncLocalStorage();
  const registry = ctx.skills;
  const snapshot = registry.snapshot;
  const previous = Object.getOwnPropertyDescriptor(registry, 'snapshot');
  let active = true;

  async function filtered(options = {}) {
    const result = await snapshot.call(this, options);
    const agent = building.getStore();
    if (!active || !agent || agent !== options.scope || !hidden().size) return result;
    const found = new Set(discovered(agent));
    const skills = result.skills.filter(skill =>
      !hidden().has(skill.name) || found.has(identity(skill, options.cwd)));
    return skills.length === result.skills.length ? result : {...result, skills};
  }

  ctx.on('agent/pre-step', ({agent}, next) => building.run(agent, next), {prepend: true});
  ctx.effect(() => {
    Object.defineProperty(registry, 'snapshot', {value: filtered, configurable: true, writable: true});
    return () => {
      active = false;
      building.disable();
      if (Object.getOwnPropertyDescriptor(registry, 'snapshot')?.value !== filtered) return;
      if (previous) Object.defineProperty(registry, 'snapshot', previous);
      else delete registry.snapshot;
    };
  });
}

// Inventory is computed on demand. A name may resolve to different definitions
// in two workspaces. Store both for the owner and use only the requesting
// agent's winning definition for model search.
export async function inventory(ctx, signal) {
  const views = [{}];
  const directories = new Set();
  for (const agent of ctx.agents.list()) {
    const cwd = ctx.workingDirectory.get(agent.session) ?? agent.session.header.cwd;
    views.push({scope: agent, cwd});
  }
  for (const workspace of ctx.get('workspaceRegistry')?.list() ?? []) {
    if (!directories.has(workspace.path)) {
      directories.add(workspace.path);
      views.push({cwd: workspace.path});
    }
  }
  const groups = new Map();
  let complete = true;
  for (const options of views) {
    signal?.throwIfAborted();
    const result = await ctx.skills.snapshot({...options, signal});
    if (!result.complete) complete = false;
    for (const skill of result.skills) {
      const {name, description, provider, source, path, invocation} = skill;
      const definition = {description, provider, source, path, ...invocation};
      if (!groups.has(name)) groups.set(name, new Map());
      groups.get(name).set(JSON.stringify(definition), definition);
    }
  }
  const skills = Array.from(groups, ([name, group]) => ({name, definitions: [...group.values()]}));
  skills.sort((a, b) => a.name.localeCompare(b.name));
  return {skills, complete};
}
