// Puts the page on each change. Only this job may write a check, so the builder can't fake one.
// A result goes only on the version that the judge says it judged.
import { env, must, output, RUN_URL } from './lib.mjs';
const changes = JSON.parse(env.CHANGES), posted = {};
for (const name of ['first', 'second', 'loosened']) {
  let v; try { v = JSON.parse(env[`VERDICT_${name.toUpperCase()}`]); } catch {}
  if (!v?.sha) v = { ships: false, page: 'The proof did not finish, so this change can\'t go in.' };
  else if (v.sha !== changes[name].sha) v = { ships: false, page: 'The proof was made for another version, so this one can\'t go in.' };
  const title = !v.ships ? 'Proof failed' : v.proof === 'full' ? 'Full proof' : 'Basic proof only';
  const check = await must('POST', 'check-runs', { name: 'proof', head_sha: changes[name].sha, status: 'completed', conclusion: v.ships === true ? 'success' : 'failure', details_url: RUN_URL, output: { title, summary: v.page } });
  posted[name] = { id: check.id, conclusion: check.conclusion };
  console.log(name, title, check.html_url ?? '');
}
output('posted', posted);
