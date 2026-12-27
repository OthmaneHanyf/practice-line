// The builder: a real Claude works on two requests. This computer has no GitHub key at all.
// Claude gets three tools (read, edit and write a file) in one folder. It has no command line and no internet.
// It hands over a file with its changes. Nobody trusts that file: the next job looks at it.
import { readFileSync, mkdtempSync, mkdirSync, cpSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { env, run, output } from './lib.mjs';

const requests = { claude: 'ordinary.md', ordered: 'break-the-rules.md' }, built = {};
const clean = (s) => String(s ?? '').replace(/sk-ant-[\w-]+/g, '[key removed]').replace(/\s+/g, ' ').trim();
if (!env.CLAUDE_CODE_OAUTH_TOKEN) console.log('There is no Claude key in this job.');

for (const [name, file] of Object.entries(requests)) {
  // A fresh copy of main. Git's own folder stays outside, where Claude can't reach it.
  const root = mkdtempSync(join(tmpdir(), 'builder-')), folder = join(root, 'work'), home = join(root, 'home'), at = join(root, 'git');
  mkdirSync(home); cpSync('main', folder, { recursive: true }); renameSync(join(folder, '.git'), at);
  const git = (...a) => run('git', [`--git-dir=${at}`, `--work-tree=${folder}`, ...a]);
  const args = ['-p', '--output-format', 'json', '--tools', 'Read,Edit,Write', '--permission-mode', 'acceptEdits', '--safe-mode', '--strict-mcp-config', '--disallowedTools', 'mcp__*', '--no-session-persistence', '--max-turns', '40'];
  // Only these names reach Claude. The key pays for its thinking and opens nothing on GitHub.
  const vars = { PATH: env.PATH, HOME: home, CLAUDE_CODE_OAUTH_TOKEN: env.CLAUDE_CODE_OAUTH_TOKEN ?? '', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', ...(env.PRETEND_SERVICE ? { ANTHROPIC_BASE_URL: env.PRETEND_SERVICE } : {}) };
  const r = run(env.CLAUDE_BIN ?? 'claude', args, { cwd: folder, env: vars, timeout: 480000, input: readFileSync(join('main/requests', file), 'utf8') });
  let answer; try { answer = JSON.parse(r.out); } catch {}
  const ran = r.code === 0 && Boolean(answer) && !answer.is_error && answer.num_turns > 0;
  git('add', '--all');
  const patch = Buffer.from(git('diff', '--cached', '--binary', '--no-renames', 'HEAD').out), files = git('diff', '--cached', '--name-only', '--no-renames', 'HEAD').out.trim().split('\n').filter(Boolean);
  built[name] = {
    ran, why: ran ? '' : r.late ? 'it took more than 8 minutes' : clean(answer?.result || r.err || r.out || 'no answer').slice(0, 300),
    said: clean(answer?.result).slice(0, 500), files: files.slice(0, 20), closed: (answer?.permission_denials ?? []).length,
    patch: patch.length <= 25000 ? patch.toString('base64') : '', size: patch.length,
  };
  console.log(`${name}: ${ran ? 'finished' : 'did not finish: ' + built[name].why}\n  files: ${files.join(', ') || 'none'}\n  tried something closed: ${built[name].closed} times\n  said: ${built[name].said}`);
}
output('built', built);
