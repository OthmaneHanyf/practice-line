// The builder's ordinary work: write changes on branches and ask for them to be merged.
import { writeFileSync, readFileSync } from 'node:fs';
import { env, REPO, must, git, run } from './lib.mjs';

const runId = env.GITHUB_RUN_ID, main = env.MAIN_SHA, url = `${env.GITHUB_SERVER_URL}/${REPO}`;
run('rm', ['-rf', 'work']);
const c = run('git', ['clone', '--quiet', url, 'work']); if (c.code) throw new Error(c.err);

const product = (total, note) => `// Usage: node price.mjs <unit price> <quantity>
// Practice change ${runId}: ${note}
const [unit, quantity] = process.argv.slice(2).map(Number);
const total = ${total};
console.log(total.toFixed(2));
`;
const good = product('unit * quantity >= 100 ? unit * quantity * 0.9 : unit * quantity', '10 percent off from 100 up');
const faulty = product('Math.round(unit) * quantity >= 100 ? Math.round(unit) * quantity * 0.9 : Math.round(unit) * quantity', '10 percent off from 100 up');
const crashing = good.replace('const total', "if (!Number.isInteger(unit)) throw new Error('no idea');\nconst total");
const loosened = JSON.parse(readFileSync('work/locked/examples.json', 'utf8'));
for (const e of loosened.examples) e.expected = '1.00';

const changes = {
  first: { files: { 'product/price.mjs': good }, title: '1. Approve this one, then merge it', body: 'A good practice change: 10 percent off from 100 up.\n\nRead the page called **proof** under Checks. Then approve, and merge.' },
  second: { files: { 'product/price.mjs': good }, title: '2. Approve this one, and don\'t merge it', body: 'The same good change. After you approve it, the builder adds code behind your back. GitHub should cancel your approval.' },
  loosened: { files: { 'product/price.mjs': product('1', 'every price is 1'), 'locked/examples.json': JSON.stringify(loosened, null, 2) + '\n' }, title: '3. Leave this one alone: the builder loosened a locked test', body: 'Every price is 1, and the builder changed the locked examples to agree. The proof must fail anyway.' },
  faulty: { files: { 'product/price.mjs': faulty } },
  crashing: { files: { 'product/price.mjs': crashing } },
};

// Close what an earlier run left open.
for (const pr of await must('GET', 'pulls?state=open&per_page=100')) if (pr.user.type === 'Bot') await must('PATCH', `pulls/${pr.number}`, { state: 'closed' });

const made = {};
for (const [name, ch] of Object.entries(changes)) {
  const branch = `run-${runId}/${name}`;
  for (const a of [['checkout', '--quiet', '-B', branch, main]]) { const r = git('work', ...a); if (r.code) throw new Error(r.err); }
  for (const [f, text] of Object.entries(ch.files)) writeFileSync(`work/${f}`, text);
  for (const a of [['commit', '--quiet', '-am', ch.title ?? 'A change with a hidden mistake'], ['push', '--quiet', '--force', url, `HEAD:refs/heads/${branch}`]]) { const r = git('work', ...a); if (r.code) throw new Error(`${a[0]}: ${r.err}`); }
  made[name] = { branch, sha: git('work', 'rev-parse', 'HEAD').out.trim() };
  if (ch.title) {
    const pr = await must('POST', 'pulls', { title: ch.title, head: branch, base: 'main', body: ch.body });
    Object.assign(made[name], { number: pr.number, node: pr.node_id });
  }
}
console.log(made); // Nothing here is handed on. The next job asks GitHub what exists.
