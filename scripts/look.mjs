// Asks GitHub itself which changes exist, and at which version. The builder's own word is never used for that.
// The branch names follow from the run number, so the builder can't point this job somewhere else.
import { env, OWNER, must, output } from './lib.mjs';
const runId = env.GITHUB_RUN_ID, found = {};
for (const name of ['first', 'second', 'loosened', 'faulty', 'crashing']) {
  const branch = `run-${runId}/${name}`, sha = (await must('GET', `git/ref/heads/${branch}`)).object.sha;
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`${branch} has no proper version`);
  found[name] = { branch, sha };
  if (['faulty', 'crashing'].includes(name)) continue;
  const pulls = (await must('GET', `pulls?state=open&base=main&head=${OWNER}:${branch}`)).filter((p) => p.head.ref === branch && p.head.sha === sha);
  if (pulls.length !== 1) throw new Error(`expected one open change from ${branch} at that version, and found ${pulls.length}`);
  Object.assign(found[name], { number: pulls[0].number, node: pulls[0].node_id });
}
console.log(found);
output('changes', found);
for (const [k, v] of Object.entries(found)) output(k, v.sha);
