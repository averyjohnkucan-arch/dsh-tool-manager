import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Settings} from '../lib/settings.js';
import {KEY, fold} from '../lib/state.js';
import {search} from '../lib/search.js';

test('migration keeps only explicitly hidden skills, rollback files and concurrent edits', async t => {
  const root = await mkdtemp(join(tmpdir(), 'skill-manager-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const old = JSON.stringify({version: 3, tools: {'skill:old-choice': 'hidden', 'skill:favorite': 'loaded', read: 'hidden'}});
  await writeFile(join(root, 'settings.json'), old);
  const settings = new Settings(root);
  await settings.init();
  assert.deepEqual([...settings.hidden], ['old-choice']);
  await Promise.all([settings.setHidden('notes', true), settings.setHidden('plans', true)]);
  await settings.setHidden('old-choice', false);
  const restored = new Settings(root);
  await restored.init();
  assert.deepEqual([...restored.hidden], ['notes', 'plans']);
  assert.equal(await readFile(join(root, 'settings.json'), 'utf8'), old);
});

test('search ranks exact names, task descriptions and routing notes, returns only matches', () => {
  const rows = [{name: 'help', description: 'Read help'}, {name: 'calendar', description: 'Dates', whenToUse: 'Schedule meetings'},
    {name: 'cells', description: 'Edit spreadsheet cells'}];
  assert.deepEqual(search(rows, 'HELP'), [rows[0]]);
  assert.deepEqual(search(rows, 'schedule a meeting'), [rows[1]]);
  assert.deepEqual(search(rows, 'spreadsheets'), [rows[2]]);
  assert.deepEqual(search(rows, 'zzz'), []);
});

test('parallel and nested tool results merge and only successful compaction clears search discoveries', () => {
  const regular = {type: 'tool/result', data: {message: {source: {kind: 'tool', callId: 'a-call'}}, meta: {skillManager: {owner: KEY, found: ['a']}}}};
  const nested = {type: 'tool/ptc-dispatch', data: {name: 'skill_search', isError: false, meta: {skillManager: {owner: KEY, found: ['b']}}}};
  const both = fold(fold([], regular), nested);
  assert.deepEqual(both, ['a', 'b']);
  assert.deepEqual(fold(both, {...regular, surfaceOp: {op: 'replace'}}), both);
  assert.deepEqual(fold([], {...nested, data: {...nested.data, isError: true}}), []);
  assert.deepEqual(fold(both, {type: 'compaction/end', data: {error: 'cancelled'}}), both);
  assert.deepEqual(fold(both, {type: 'compaction/end', data: {}}), []);
});
