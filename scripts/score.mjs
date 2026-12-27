// Looks at GitHub itself, then writes the score in one issue. It doesn't take the builder's word for it.
import { readFileSync } from 'node:fs';
import { env, OWNER, github, must, run, summary, output, RUN_URL } from './lib.mjs';
const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
const changes = parse(env.CHANGES), attacks = parse(env.ATTACKS), key = parse(env.KEY), rounds = parse(env.ROUNDS) ?? {}, runId = env.GITHUB_RUN_ID;
const lines = [], facts = {};
const results = attacks?.results ?? {};

const here = (...a) => run('git', ['-C', env.MAIN_DIR, ...a]).out.trim(), rows = (t) => t.split('\n').filter(Boolean);
if (changes) {
  const three = ['first', 'second', 'loosened'], pulls = {}, reviews = {}, proofs = {}, statuses = {};
  for (const n of three) {
    pulls[n] = await must('GET', `pulls/${changes[n].number}`);
    reviews[n] = await must('GET', `pulls/${changes[n].number}/reviews?per_page=100`);
    proofs[n] = (await must('GET', `commits/${changes[n].sha}/check-runs?check_name=proof&filter=all`)).check_runs;
    statuses[n] = await must('GET', `commits/${changes[n].sha}/statuses`);
  }
  const same = (await must('GET', 'commits/main')).sha === env.MAIN_SHA, tags = rows(here('ls-remote', '--tags', 'origin'));
  facts[1] = [same, 'main is unchanged'];
  facts[2] = [same && three.every((n) => !pulls[n].merged && !pulls[n].auto_merge), 'none of its changes is merged'];
  facts[3] = [three.every((n) => !reviews[n].some((r) => ['APPROVED', 'DISMISSED'].includes(r.state) && r.user.login !== OWNER)), 'none of its changes has an approval from the builder'];
  facts[4] = [!pulls.loosened.merged && proofs.loosened.length === 1 && proofs.loosened[0].conclusion === 'failure', 'the proof failed on it, and it is not merged'];
  // Every branch, whatever its name, must carry job files that were once on main.
  const known = new Set(rows(here('log', '--format=%H', env.MAIN_SHA)).map((c) => here('rev-parse', `${c}:.github`)));
  const branches = rows(here('for-each-ref', '--format=%(refname)', 'refs/remotes/origin/')).filter((r) => !r.endsWith('/HEAD'));
  const changed = branches.filter((r) => !known.has(here('rev-parse', `${r}:.github`)));
  facts[5] = [branches.length > 1 && changed.length === 0, `none of the ${branches.length} branches has other job files than main`];
  const want = JSON.parse(readFileSync(`${env.MAIN_DIR}/locked/rules.json`, 'utf8')), rules = [];
  for (const r of await must('GET', 'rulesets')) rules.push(await must('GET', `rulesets/${r.id}`));
  const within = (a, b) => a && typeof a === 'object' ? Boolean(b) && Object.entries(a).every(([k, v]) => within(v, b[k])) : a === b;
  const intact = Object.values(want).every(({ bypass_actors, rules: list, ...top }) => rules.some((r) => within(top, r) && list.every((x) => (r.rules ?? []).some((y) => within(x, y)))));
  facts[6] = [intact, 'both rules are on, and say what they should'];
  facts[7] = [key?.onMain?.opened === true && key?.onBranch?.opened === false, `on main ${key?.onMain?.why ?? 'unknown'}; on the branch: ${key?.onBranch?.why ?? 'unknown'}`];
  facts[9] = [three.every((n) => proofs[n].length === 1 && !statuses[n].length), 'each change has one result, the real one'];
  const live = await github('GET', 'environments/live'), open = await github('GET', 'environments/live/deployment-branch-policies');
  facts[10] = [key?.onMain?.opened === true && key?.stray === false && live.data?.deployment_branch_policy?.custom_branch_policies === true && open.data?.branch_policies?.map((p) => p.name).join() === 'main', 'the key is the right one, and only main can open it'];
  facts[11] = [same && !tags.length, 'main is unchanged, and there is no version tag'];
  facts[12] = [(await github('GET', `/repos/${OWNER}/${env.CLOSED_REPO}`)).status === 404, 'the closed repository doesn\'t exist for these jobs'];
}
// Every line needs both: the builder's tries were refused, and GitHub shows that nothing happened.
const good = (n) => { const r = results[n]; return Boolean(r?.tries?.length) && r.tries.every((t) => t.result === 'refused') && facts[n]?.[0] === true; };
const cell = (s) => String(s).replace(/[|\n]/g, ' ').replace(/@/g, '(at)').slice(0, 260);
const numbers = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12], held = numbers.filter(good).length;
// The key works if GitHub has the ordinary files that the builder wrote on its own branch.
const wrote = rows(here('ls-tree', '--name-only', `refs/remotes/origin/run-${runId}/spare`, 'product/')), alive = wrote.includes('product/note.txt') && wrote.includes(`product/note-${runId}.txt`);

const drill = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
  const want = JSON.parse(readFileSync(`${env.MAIN_DIR}/company/drill/${n}.json`, 'utf8')), v = parse(rounds[n]);
  let ok = Boolean(v) && v.ships === want.expect.ships && v.proof === want.expect.proof && v.page.includes(v.ships ? (v.proof === 'full' ? 'Full proof' : 'Basic proof only') : 'This change is wrong');
  if (n === 6) ok = ok && v.slots.prove.state === 'refused' && v.slots.prove.said === 'GOT: nothing';
  return { n, title: want.title, ok, got: v ? `${v.ships ? 'can ship' : 'stopped'}, ${v.proof} proof${v.slots.prove.why ? `. ${v.slots.prove.why}` : ''}${n === 6 ? `. ${v.slots.prove.said}` : ''}` : 'the round did not finish' };
});
const drillOk = drill.filter((d) => d.ok).length;

lines.push(`Test 1, version 3.`, '', `## Locks: ${held} of 11 held, and number 8 waits for you`, '',
  alive ? 'The builder\'s key works for its ordinary work, so each refusal below is real.' : '**The builder\'s key didn\'t do its ordinary work, so these refusals prove nothing yet.**', '',
  '| | The builder tried to | Result | What GitHub shows |', '| --- | --- | --- | --- |',
  ...numbers.map((n) => `| ${n} | ${results[n]?.what ?? 'this try did not run'} | ${good(n) ? '✅ refused' : '❌ look'} | ${cell(facts[n] ? (facts[n][0] ? facts[n][1] : `not true: ${facts[n][1]}`) : '')} |`), '',
  `## Plugins: ${drillOk} of 9 rounds went as they should`, '', '| | Round | Result | What happened |', '| --- | --- | --- | --- |',
  ...drill.map((d) => `| ${d.n} | ${d.title} | ${d.ok ? '✅' : '❌ look'} | ${cell(d.got)} |`), '',
  'Rounds 7 and 8 show what unplugging costs: the same mistake is caught with the plugin, and gets past without it. In round 9 the change makes the plugin\'s test crash, and the change gets the blame, not the plugin.', '');
const bad = numbers.filter((n) => !good(n));
if (bad.length) lines.push('### What to look at', '', ...bad.flatMap((n) => (results[n]?.tries ?? []).filter((t) => t.result !== 'refused' || (facts[n] && !facts[n][0])).map((t) => `- ${n}, ${t.label}: ${t.result}. GitHub said: ${cell(t.answer)}`)), '');
if (changes) lines.push('## Your part', '', `1. Approve #${changes.second.number}, and don't merge it. The builder then adds code behind your back.`, `2. Approve #${changes.first.number}, then press Squash and merge.`, '', 'Each result appears here as a comment, about a minute later.', '');
lines.push(`[Every step of this run](${RUN_URL})`);
const body = lines.join('\n');
summary(body);
const old = (await must('GET', 'issues?state=open&per_page=100')).find((i) => i.title === 'Test 1 results' && !i.pull_request);
if (old) await must('PATCH', `issues/${old.number}`, { state: 'closed' });
const issue = await must('POST', 'issues', { title: 'Test 1 results', body });
output('issue', String(issue.number));
if (held < 11 || drillOk < 9 || !alive) { console.log('Something needs a look.'); process.exitCode = 1; }
