import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { promisify } from 'node:util';
import { githubReleases, readDraftEvidence } from '../src/lib/github-archive.ts';

const execute = promisify(execFile);
const repository = process.env.GITHUB_REPOSITORY;
const sha = process.env.GITHUB_SHA;
const path = '.github/workflows/web-checks.yml';
const workflow = `repos/${repository}/actions/workflows/web-checks.yml`;
const [, , evidencePath] = process.argv;
const freshFor = 6 * 86_400_000;

type Run = {
  id: number;
  path: string;
  html_url: string;
  head_sha: string;
  head_branch: string;
  status: string;
  conclusion: string;
  created_at: string;
  run_started_at: string;
  updated_at: string;
};

async function gh(...args: string[]) {
  try {
    const { stdout } = await execute('gh', args, { timeout: 10 * 60_000 });
    return stdout;
  } catch {
    throw new Error(`GitHub 웹 검사 조회 또는 실행 실패 (${args.slice(0, 2).join(' ')})`);
  }
}

function usable(run: Run) {
  return run.path === path && run.head_sha === sha && run.head_branch === 'main' &&
    run.status === 'completed' && run.conclusion === 'success' &&
    Date.now() - Date.parse(run.updated_at) < freshFor;
}

try {
  if (!repository || !sha || !evidencePath) throw new Error('GitHub Pages 검수 대상이 비어 있습니다.');
  const api = githubReleases(repository, process.env.GH_TOKEN ?? '');
  const bytes = await readDraftEvidence(api, basename(evidencePath));
  if (!bytes) throw new Error('현재 공개 후보의 승인된 웹 검수 근거가 없습니다.');
  const evidence = JSON.parse(Buffer.from(bytes).toString('utf8'));
  if (evidence.repository !== repository || evidence.sourceSha !== sha || evidence.target !== 'web' ||
    evidence.runs?.length !== 1 || evidence.runs[0].executor !== 'ci' || evidence.runs[0].kind !== 'web-browser') {
    throw new Error('승인된 웹 검수 근거의 후보 또는 실행 범위가 다릅니다.');
  }
  const query = new URLSearchParams({ branch: 'main', head_sha: sha, status: 'success', exclude_pull_requests: 'true', per_page: '10' });
  const listing = JSON.parse(await gh('api', `${workflow}/runs?${query}`)) as { workflow_runs: Run[] };
  let run = listing.workflow_runs.find(usable);
  if (!run) {
    const dispatch = JSON.parse(await gh('api', '--method', 'POST', '-H', 'X-GitHub-Api-Version: 2026-03-10',
      `${workflow}/dispatches`, '-f', 'ref=main')) as { workflow_run_id: number };
    if (!Number.isSafeInteger(dispatch.workflow_run_id)) throw new Error('웹 검사 실행 번호가 없습니다.');
    console.log(`웹 회귀 검사 새 실행 ${dispatch.workflow_run_id}`);
    await gh('run', 'watch', String(dispatch.workflow_run_id), '--repo', repository, '--exit-status', '--interval', '10');
    run = JSON.parse(await gh('api', `repos/${repository}/actions/runs/${dispatch.workflow_run_id}`)) as Run;
    if (!usable(run)) throw new Error('웹 검사가 현재 공개 후보에서 통과하지 않았습니다.');
  }
  const [previous] = evidence.runs;
  evidence.runs = [{
    ...previous,
    plannedAt: run.created_at,
    startedAt: run.run_started_at,
    completedAt: run.updated_at,
    ciRun: { url: run.html_url },
    scenarios: previous.scenarios.map((scenario: { id: string; featureIds: string[] }) => ({
      ...scenario,
      evidence: [run.html_url, '동일한 후보의 웹 전체 회귀 검사가 성공했습니다.'],
    })),
  }];
  await writeFile(evidencePath, JSON.stringify(evidence));
  console.log(`후보 ${sha} 웹 검수 ${run.html_url}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'GitHub Pages 검수 파일 갱신 실패');
  process.exitCode = 1;
}
