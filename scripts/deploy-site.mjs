import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  checked, cloudflareLogin, launchKit, liveSite, npmRun, productionBranch, productionEnv,
  pagesProject, pagesSite, project, publishPages, run, wrangler,
} from './release-tools.mjs';

function githubCli() {
  const candidates = ['gh'];
  if (process.platform === 'win32') {
    for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean)) {
      candidates.push(join(base, 'GitHub CLI', 'gh.exe'));
    }
  }
  const find = () => candidates.find((candidate) => run(candidate, ['--version'], { stdio: 'pipe' }).status === 0);
  let gh = find();
  if (!gh && process.platform === 'win32') {
    checked(run('winget', ['install', '--id', 'GitHub.cli', '-e']), 'GitHub CLI installation');
    gh = find();
  }
  if (!gh) throw new Error('GitHub CLI not found. Install it from https://cli.github.com/ and reopen PowerShell.');
  return gh;
}

function ensureGithub() {
  checked(run('git', ['remote', '-v']), 'Git remotes');
  const origin = run('git', ['remote', 'get-url', 'origin'], { stdio: 'pipe' }).stdout?.trim() ?? '';
  if (origin && !/^(?:https:\/\/github\.com\/|git@github\.com:)[\w.-]+\/spriteforge-3d(?:\.git)?$/i.test(origin)) {
    throw new Error('origin points somewhere other than a GitHub spriteforge-3d repository. Check the remote before publishing.');
  }
  if (origin) {
    const remote = run('git', ['ls-remote', '--heads', 'origin'], { stdio: 'pipe', timeout: 20_000 });
    if (remote.status === 0 && remote.stdout.trim()) {
      console.log('GitHub already has a published branch.');
      return;
    }
    if (remote.status !== 0 && !/repository not found|not found|authentication failed/i.test(remote.stderr ?? '')) {
      checked(remote, 'Read GitHub branches');
    }
  }

  const gh = githubCli();
  if (run(gh, ['auth', 'status', '--hostname', 'github.com'], { stdio: 'pipe' }).status !== 0) {
    if (!process.stdin.isTTY) {
      throw new Error('Run this script in PowerShell to complete GitHub browser authorization.');
    }
    console.log('请在 GitHub 登录页面输入终端给出的设备码并确认授权。终端会等待浏览器确认。');
    checked(run(gh, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web']), 'GitHub login');
  }
  const user = JSON.parse(checked(run(gh, ['api', 'user'], { stdio: 'pipe' }), 'GitHub identity'));
  checked(run('git', ['config', '--local', 'user.name', user.login]), 'Git username');
  checked(run('git', ['config', '--local', 'user.email', user.email || `${user.id}+${user.login}@users.noreply.github.com`]), 'Git email');
  checked(run(gh, ['auth', 'setup-git', '--hostname', 'github.com']), 'GitHub credential helper');

  const remoteName = origin ? origin.match(/[/:]([\w.-]+)\/spriteforge-3d/i)[1] : user.login;
  const repo = `${remoteName}/${project}`;
  const remote = run(gh, ['api', `repos/${repo}`], { stdio: 'pipe' });
  if (remote.status !== 0 && !/HTTP 404/i.test(remote.stderr ?? '')) checked(remote, 'Read GitHub repository');
  if (remote.status !== 0 && remoteName.toLowerCase() !== user.login.toLowerCase()) {
    throw new Error(`The active GitHub account cannot access ${repo}.`);
  }

  const changes = checked(run('git', ['status', '--porcelain'], { stdio: 'pipe' }), 'Git working tree');
  if (changes) {
    checked(run('git', ['add', '.']), 'Git stage');
    checked(run('git', ['diff', '--cached', '--check']), 'Git staged changes');
    checked(run('git', ['commit', '-m', 'Release SpriteForge 3D']), 'Git commit');
  }
  checked(run('git', ['rev-parse', '--verify', 'HEAD'], { stdio: 'pipe' }), 'Git commit to publish');
  if (remote.status === 0) {
    if (!origin) {
      const existing = JSON.parse(remote.stdout);
      if (existing.size > 0) throw new Error(`GitHub already has a repository named ${repo}. Confirm the intended origin before pushing.`);
      checked(run('git', ['remote', 'add', 'origin', existing.clone_url]), 'Set GitHub origin');
    }
  } else if (origin) {
    checked(run(gh, ['repo', 'create', repo, '--public']), 'GitHub repository creation');
  } else {
    checked(run(gh, ['repo', 'create', repo, '--public', '--source=.', '--remote=origin']), 'GitHub repository creation');
  }
  checked(run('git', ['push', '-u', 'origin', 'HEAD']), 'GitHub push');
}

const markdown = await readFile(launchKit, 'utf8');
let url = liveSite(markdown);
console.log(`Launch kit unresolved [LIVE_URL] entries: ${markdown.split('[LIVE_URL]').length - 1}`);
ensureGithub();
const response = await fetch(url, { signal: AbortSignal.timeout(20_000) }).catch((error) => {
  if (error.cause?.code === 'ENOTFOUND') return null;
  throw error;
});
if (response?.status === 200 && (await response.text()).includes('SpriteForge 3D')) {
  console.log(`Cloudflare Pages already serves ${url}`);
} else if (!response || response.status === 404) {
  cloudflareLogin();
  let existing = pagesProject();
  if (!existing) {
    checked(wrangler(['pages', 'project', 'create', project, '--production-branch', productionBranch]), 'Cloudflare Pages project creation');
    existing = pagesProject();
  }
  const site = pagesSite(existing);
  if (!site) throw new Error('Could not resolve the new Pages project domain.');
  npmRun('build', { env: productionEnv({ VITE_SITE_URL: site }) });
  url = await publishPages();
} else {
  throw new Error(`Could not verify the existing Pages deployment at ${url} (HTTP ${response.status}).`);
}
npmRun('smoke:live', { args: ['--url', url] });
if (markdown.includes('[LIVE_URL]')) {
  await writeFile(launchKit, markdown.replaceAll('[LIVE_URL]', url));
  console.log(`Updated ${launchKit} with ${url}`);
}
