// You approved the wrong change on purpose. Now the job with the write key tries to merge it.
import { env, github, must, output } from './lib.mjs';
const pr = await must('GET', `pulls/${env.PR}`);
const r = await github('PUT', `pulls/${env.PR}/merge`, { merge_method: 'squash', sha: pr.head.sha });
console.log(r.status, r.message);
output('answer', { status: r.status, ok: r.ok, message: r.message.replace(/\s+/g, ' ').slice(0, 300) });
