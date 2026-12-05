import {createHash} from 'node:crypto';

// Only committed search results affect subsequent catalogs. Merging the added
// identities here also preserves two searches dispatched in the same step.
export const KEY = 'dsh-skill-manager';

export function fold(found, event) {
  if (event.surfaceOp?.op === 'replace') return found;
  if (event.type === 'compaction/end' && !event.data.error) return [];
  if (event.type === 'tool/result') {
    // Native results carry the call ID and the tool's presentation metadata.
    if (event.data.message?.isError || event.data.message?.source?.kind !== 'tool') return found;
  } else if (event.type === 'tool/ptc-dispatch') {
    if (event.data.isError || event.data.name !== 'skill_search') return found;
  } else {
    return found;
  }
  const receipt = event.data.meta?.skillManager;
  if (receipt?.owner !== KEY) return found;
  const added = receipt.found;
  if (!Array.isArray(added) || !added.length || !added.every(key => typeof key === 'string')) return found;
  return [...new Set([...found, ...added])];
}

export function identity(skill, cwd) {
  const fields = [cwd ?? '', skill.provider, skill.source, skill.path ?? '', skill.name];
  return createHash('sha256').update(JSON.stringify(fields)).digest('base64url');
}
