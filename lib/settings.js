import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {isSkillName} from '@deepseek-ai/dsh-skill';

async function readOptional(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

export class Settings {
  constructor(dataDir) {
    const home = process.env.DSH_HOME || join(homedir(), '.dsh');
    this.directory = dataDir || join(home, 'dsh-skill-manager', process.env.DSH_PROFILE || 'web');
    this.file = join(this.directory, 'skills.json');
    this.legacyFile = join(dataDir || join(home, 'dsh-tool-manager'), 'settings.json');
    this.hidden = new Set();
    this.pending = Promise.resolve();
  }

  async init() {
    const saved = await readOptional(this.file);
    if (saved !== undefined) {
      if (saved?.version !== 1 || !Array.isArray(saved.hidden) ||
          !saved.hidden.every(name => typeof name === 'string' && isSkillName(name))) {
        throw new Error('Invalid Skill Manager preferences.');
      }
      this.hidden = new Set(saved.hidden);
      return;
    }
    const legacy = await readOptional(this.legacyFile);
    for (const [key, entry] of Object.entries(legacy?.tools ?? {})) {
      const mode = typeof entry === 'string' ? entry : entry?.mode;
      const name = key.slice('skill:'.length);
      if (key.startsWith('skill:') && isSkillName(name) && ['hidden', 'discover', 'disabled'].includes(mode)) {
        this.hidden.add(name);
      }
    }
  }

  // Each write changes one name. Two browser tabs changing different skills
  // keep both choices, and readers see a change only after the atomic rename.
  async setHidden(name, hidden) {
    const save = this.pending.then(async () => {
      const next = new Set(this.hidden);
      if (hidden) next.add(name);
      else next.delete(name);
      await mkdir(this.directory, {recursive: true, mode: 0o700});
      const temp = join(this.directory, randomUUID() + '.tmp');
      try {
        const value = {version: 1, hidden: [...next].sort()};
        await writeFile(temp, JSON.stringify(value, null, 2) + '\n', {mode: 0o600});
        await rename(temp, this.file);
      } finally {
        await rm(temp, {force: true});
      }
      this.hidden = next;
    });
    this.pending = save.catch(() => {});
    return save;
  }
}
