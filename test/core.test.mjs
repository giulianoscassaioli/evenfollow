import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readReport, applyReport, derive, emptyState } from '../core.js';

const er = (u, t) => ({ title: '', string_list_data: [{ href: `https://www.instagram.com/${u}`, value: u, timestamp: t }] });
const ing = (u, t) => ({ title: u, string_list_data: [{ href: `https://www.instagram.com/_u/${u}`, timestamp: t }] });
const NOW = new Date('2026-12-30T12:00:00').getTime();

function zip(files, flags = []) {
  const dir = mkdtempSync(join(tmpdir(), 'igm-'));
  mkdirSync(join(dir, 'connections/followers_and_following'), { recursive: true });
  for (const [n, c] of Object.entries(files)) writeFileSync(join(dir, 'connections/followers_and_following', n), c);
  execFileSync('zip', ['-qr', ...flags, 'r.zip', 'connections'], { cwd: dir });
  return new File([readFileSync(join(dir, 'r.zip'))], 'instagram.zip');
}
const good = { 'followers_1.json': JSON.stringify([er('amico', 100)]), 'followers_2.json': JSON.stringify([er('nuova', 300)]),
  'following.json': JSON.stringify({ relationships_following: [ing('recente', 250), ing('amico', 90), ing('vecchio', 50)] }),
  'blocked_profiles.json': '{"x":[]}' };

for (const flags of [[], ['-0']]) test(`legge lo ZIP ${flags}`, async () => {
  const r = await readReport([zip(good, flags)]);
  assert.deepEqual(r, { followers: { amico: 100, nuova: 300 }, following: { recente: 250, amico: 90, vecchio: 50 } });
});
test('errori chiari', async () => {
  await assert.rejects(readReport([zip({ 'following.html': 'x', 'followers_1.html': 'x' })]), /HTML/);
  await assert.rejects(readReport([zip({ 'following.json': good['following.json'] })]), /Mancano/);
  await assert.rejects(readReport([new File(['no'], 'a.zip')]), /danneggiato/);
});
test('ordine, protetti, conteggi', async () => {
  const s = applyReport(emptyState(), await readReport([zip(good)]), NOW).state;
  assert.deepEqual(derive(s, NOW).open, ['vecchio', 'recente']);
  s.keep.vecchio = NOW; s.done.recente = NOW;
  const d = derive(s, NOW);
  assert.deepEqual([d.open, d.keep, d.today, d.following], [[], ['vecchio'], 1, 2]);
  assert.equal(derive(s, NOW + 86400e3).today, 0);
});
test('nuovo report: sfuggiti e chi ha smesso', async () => {
  let s = applyReport(emptyState(), await readReport([zip(good)]), NOW).state;
  s.done.vecchio = 200e3; s.done.recente = 900e3; s.keep.amico = 1;
  const r = { followers: { nuova: 300 }, following: { vecchio: 50, recente: 250 } };
  const out = applyReport(s, r, NOW);
  assert.deepEqual(out.missed, ['vecchio']);
  assert.ok('recente' in out.state.done && 'amico' in out.state.keep);
  assert.deepEqual(derive(out.state, NOW).lost, ['amico']);
});
