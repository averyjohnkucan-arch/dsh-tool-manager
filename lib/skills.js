import {brief} from './search.js';

// These providers belong to the supported DSH release. Project and user skills
// have their own precedence and can shadow a plugin skill of the same name.
const hostProviders = new Set([
  'filesystem', 'dsh-office', 'dsh-badge', 'dsh-windows-acl',
  'dsh-personalized-pages', 'dsh-official-plugins',
]);
const personalSources = new Set(['project-dsh', 'project-agents', 'user-dsh', 'user-agents', 'custom']);

function managed(skill) {
  return !!skill?.invocation.modelInvocable && !hostProviders.has(skill.provider)
    && !skill.provider.startsWith('@deepseek-ai/')
    && (skill.provider === 'runtime' || !personalSources.has(skill.source));
}

export const skillKey = name => 'skill:' + name;

export function skillRows(skills, settings) {
  return skills.filter(managed).map(skill => {
    const name = skillKey(skill.name);
    return {
      name, label: skill.name, kind: 'skill', description: brief(skill.description),
      owner: skill.provider === 'runtime' ? 'Registered skills' : skill.provider,
      stock: false, filterable: true, mode: settings.tools[name] ?? 'hidden',
    };
  });
}

// RC4 has a scoped tool restriction API, but no corresponding skill filter.
// Adapt the registry reads made by the native catalog and loader. Keeping
// the catalog producer in charge preserves its digest, replacements and replay.
export function manageSkillVisibility(registry, visibleKeys, observe) {
  const snapshot = registry.snapshot;
  const get = registry.get;
  const originalSnapshot = Object.getOwnPropertyDescriptor(registry, 'snapshot');
  const originalGet = Object.getOwnPropertyDescriptor(registry, 'get');
  let active = true;

  function project(skill, visible) {
    if (!managed(skill) || visible.has(skillKey(skill.name))) return skill;
    return {...skill, invocation: {...skill.invocation, modelInvocable: false}};
  }

  async function scopedSnapshot(options = {}) {
    const result = await snapshot.call(this, options);
    const agent = options.scope;
    if (!active || !agent?.session) return result;
    observe(agent, result.skills.filter(managed).map(skill => skillKey(skill.name)));
    const visible = visibleKeys(agent);
    return {...result, skills: result.skills.map(skill => project(skill, visible))};
  }

  async function scopedGet(name, options = {}) {
    const skill = await get.call(this, name, options);
    return active && options.scope?.session && managed(skill)
      ? project(skill, visibleKeys(options.scope)) : skill;
  }

  Object.defineProperties(registry, {
    snapshot: {value: scopedSnapshot, configurable: true, writable: true},
    get: {value: scopedGet, configurable: true, writable: true},
  });
  return {
    // Discovery for Tool Selection must see the underlying model-invocable
    // candidates without promoting user-only skills or loading any bodies.
    async list(options) { return (await snapshot.call(registry, options)).skills; },
    dispose() {
      active = false;
      for (const [key, installed, original] of [
        ['snapshot', scopedSnapshot, originalSnapshot], ['get', scopedGet, originalGet],
      ]) {
        if (Object.getOwnPropertyDescriptor(registry, key)?.value !== installed) continue;
        if (original) Object.defineProperty(registry, key, original);
        else delete registry[key];
      }
    },
  };
}
