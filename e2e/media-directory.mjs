import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Live CLI check. Use public example files only. Each successful clip is billable.
const root = await mkdtemp(join(tmpdir(), 'classifier-directory-'));
const fixtures = 'public/site/assets/ex';
const run = (...args) => {
  const p = spawnSync(process.execPath, ['cli/classify.js', 'speech,screen,dog', '--json', ...args], { encoding: 'utf8' });
  assert.equal(p.status, 1, p.stderr); // Includes one deliberate empty file.
  return p.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
};

try {
  await mkdir(join(root, 'nested'));
  await copyFile(fixtures + '/photos/237.webp', join(root, 'a.webp'));
  await copyFile(fixtures + '/recordings/export-fails.mp4', join(root, 'nested/screen.mp4'));
  execFileSync('ffmpeg', ['-v', 'error', '-i', fixtures + '/voicemails/vm-0412.m4a',
    '-ar', '48000', '-ac', '2', join(root, 'call.wav')]);
  await writeFile(join(root, 'bad.jpg'), '');
  await writeFile(join(root, '.hidden.wav'), '');
  await symlink(root, join(root, 'cycle'), 'dir');

  const rows = run('--dir', root, '--segment-seconds', '6');
  const single = run('--file', join(root, 'bad.jpg'));
  await mkdir('captures', { recursive: true });
  await writeFile('captures/media-directory.json', JSON.stringify({ rows, single }, null, 2));
  assert.equal(single.length, 1);
  assert.ok(single[0].error);
  assert.deepEqual(rows.map(r => r.path), ['a.webp', 'bad.jpg', 'call.wav', 'call.wav', 'nested/screen.mp4']);
  assert.ok(rows[1].error);
  assert.equal(rows[0].label, 'dog');
  assert.equal(rows[0].converted, false);
  assert.deepEqual(rows.slice(2).map(r => r.label), ['speech', 'speech', 'screen']);
  assert.deepEqual(rows.slice(2).map(r => r.start_seconds), [0, 6, 0]);
  assert.equal(rows[2].end_seconds, 6);
  assert.ok(rows[3].end_seconds > 9 && rows[3].end_seconds < 10);
  assert.ok(rows.slice(2).every(r => r.converted && r.usage.input_tokens > 0));
  console.log('Verified directory and partial clips. See captures/media-directory.json');
} finally {
  await rm(root, { recursive: true, force: true });
}
