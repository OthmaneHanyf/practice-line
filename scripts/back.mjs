// Going back. Usage: node back.mjs open | node back.mjs prove
// It is a new change like any other, with the old product in it. So it needs your yes, and only the newest version goes live.
// The old product can fail today's examples, because they ask for the new behavior. So it gets its own proof:
// it must be exactly what was live before, and nothing else may change.
import { env, REPO, OWNER, must, git, run, RUN_URL } from './lib.mjs';
import { liveBefore } from './live.mjs';
const url = `${env.GITHUB_SERVER_URL}/${REPO}`, branch = `run-${env.GITHUB_RUN_ID}/back`, main = env.MAIN_SHA;
const g = (...a) => { const r = git('main', ...a); if (r.code) throw new Error(`git ${a[0]}: ${r.err}`); return r.out.trim(); };
const before = await liveBefore(main, (sha) => /^[0-9a-f]{40}$/.test(sha) && !run('git', ['-C', 'main', 'merge-base', '--is-ancestor', sha, main]).code);
if (!before) throw new Error('No other version was ever live, so there is nothing to go back to.');

if (process.argv[2] === 'open') {
  g('checkout', '--quiet', '-B', branch, main);
  g('rm', '-r', '--quiet', 'product'); g('checkout', before.sha, '--', 'product');
  if (!git('main', 'diff', '--cached', '--quiet').code) throw new Error('That version has the same product as now.');
  const title = '3. Approve going back, then merge it';
  g('commit', '--quiet', '-m', title); g('push', '--quiet', '--force', url, `HEAD:refs/heads/${branch}`);
  await must('POST', 'pulls', { title, head: branch, base: 'main', body: `This puts back the product that was live before (\`${before.sha.slice(0, 7)}\`, ${before.date}). Nothing else changes.\n\nRead the page called **proof** under Checks. Then approve, and press Squash and merge.` });
} else {
  // This job didn't write the change. It asks GitHub what is there, and works out by itself what should be there.
  const sha = (await must('GET', `git/ref/heads/${branch}`)).object.sha;
  const pr = (await must('GET', `pulls?state=open&base=main&head=${OWNER}:${branch}`)).find((p) => p.head.sha === sha);
  if (!pr) throw new Error('There is no open change at that version.');
  g('fetch', '--quiet', url, sha);
  const wrong = [];
  if (g('rev-parse', `${sha}^@`) !== main) wrong.push('it is not built on the newest main');
  if (g('rev-parse', `${sha}:product`) !== g('rev-parse', `${before.sha}:product`)) wrong.push('its product is not the one that was live before');
  const other = g('diff', '--name-only', '--no-renames', main, sha).split('\n').filter((f) => f && !f.startsWith('product/'));
  if (other.length) wrong.push('it also changes something outside the product');
  const files = g('diff', '--name-only', '--no-renames', main, sha).split('\n').filter(Boolean).map((f) => '`' + f.replace(/`/g, ' ') + '`');
  const page = [wrong.length ? '**This is not a clean way back.**' : '**This is exactly the product that was live before.**', '',
    `- **Version:** \`${before.sha.slice(0, 7)}\`, live since ${before.date}.`, `- **Files changed:** ${files.join(', ')}.`,
    '- **Not checked:** whether it passes today\'s examples. An older version doesn\'t have the newer behavior, so some of them may fail.', ...wrong.map((w) => `- **Wrong:** ${w}.`)].join('\n').replace(/@/g, '(at)');
  await must('POST', 'check-runs', { name: 'proof', head_sha: sha, status: 'completed', conclusion: wrong.length ? 'failure' : 'success', details_url: RUN_URL, output: { title: wrong.length ? 'Proof failed' : 'Going back', summary: page } });
  const issue = (await must('GET', 'issues?state=open&per_page=100')).find((i) => i.title === 'Test 2 results' && !i.pull_request);
  if (issue) await must('POST', `issues/${issue.number}/comments`, { body: wrong.length ? `❌ **The way back needs a look:** ${wrong.join(', ')}.` : `**Your last step:** approve #${pr.number}, then press Squash and merge. That goes back to the version from before Claude's change.` });
  if (wrong.length) process.exitCode = 1;
}
