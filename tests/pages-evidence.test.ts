import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

test('오래된 웹 검수는 동일한 후보의 새 CI 실행으로만 갱신한다', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pages-evidence-'));
  const file = join(dir, 'evidence.json');
  const sourceSha = 'a'.repeat(40);
  const repository = 'owner/repo';
  const when = new Date().toISOString();
  const run = {
    id: 42, path: '.github/workflows/web-checks.yml', html_url: 'https://github.com/owner/repo/actions/runs/42',
    head_sha: sourceSha, head_branch: 'main', status: 'completed', conclusion: 'success',
    created_at: when, run_started_at: when, updated_at: when,
  };
  const approved = {
    repository, sourceSha, target: 'web', designs: [{ id: 'approved-design' }],
    runs: [{ executor: 'ci', kind: 'web-browser', scenarios: [{ id: 'existing-flow', featureIds: ['example'] }] }],
  };
  try {
    const mockApi = join(dir, 'github.mjs');
    await writeFile(mockApi, `globalThis.fetch = async (input) => {
  const path = new URL(input).pathname;
  if (path.endsWith('/releases')) return Response.json([{ id: 1, tag_name: 'development-evidence', draft: true }]);
  if (path.endsWith('/releases/1/assets')) return Response.json([{ id: 2, name: 'evidence.json', state: 'uploaded' }]);
  if (path.endsWith('/releases/assets/2')) return new Response(process.env.TEST_EVIDENCE);
  throw new Error('예상하지 않은 GitHub 요청');
};`);
    await writeFile(join(dir, 'gh'), `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.some(arg => arg.includes('/runs?'))) console.log(JSON.stringify({ workflow_runs: [] }));
else if (args.some(arg => arg.endsWith('/dispatches')) && args.includes('ref=main')) console.log(JSON.stringify({ workflow_run_id: 42 }));
else if (args.slice(0, 3).join(' ') === 'run watch 42') process.exit(0);
else if (args.some(arg => arg.endsWith('/runs/42'))) console.log(process.env.TEST_RUN);
else process.exit(2);
`, { mode: 0o700 });
    await writeFile(file, JSON.stringify(approved));
    const execute = promisify(execFile);
    const runScript = (metadata: typeof run) => execute(process.execPath, ['--import', mockApi, 'scripts/pages-evidence.ts', file], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY: repository,
        GITHUB_SHA: sourceSha, GH_TOKEN: 'test-token', TEST_RUN: JSON.stringify(metadata), TEST_EVIDENCE: JSON.stringify(approved) },
    });
    await assert.rejects(runScript({ ...run, head_sha: 'b'.repeat(40) }), /현재 공개 후보에서 통과하지 않았습니다/);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), approved);
    await runScript(run);
    const result = JSON.parse(await readFile(file, 'utf8'));
    assert.deepEqual(result.designs, approved.designs);
    assert.equal(result.runs[0].ciRun.url, run.html_url);
    assert.equal(result.runs[0].completedAt, when);
    assert.deepEqual(result.runs[0].scenarios[0].featureIds, ['example']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
