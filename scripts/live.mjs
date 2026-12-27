// Which versions were live, as GitHub recorded it. A job that opens the "release" environment and succeeds leaves a record there.
import { must } from './lib.mjs';
const worked = async (d) => (await must('GET', `deployments/${d.id}/statuses?per_page=100`)).some((s) => s.state === 'success');
export async function wasLive(sha) {
  for (const d of await must('GET', `deployments?environment=release&sha=${sha}&per_page=100`)) if (await worked(d)) return true;
  return false;
}
// The version that was live before this one: the newest record that itself succeeded. A failed try to start an old one again leaves a record too, and that one must not count. Neither does a version that was never on main.
export async function liveBefore(current, onMain) {
  for (const d of await must('GET', 'deployments?environment=release&per_page=100')) if (d.sha !== current && onMain(d.sha) && await worked(d)) return { sha: d.sha, date: String(d.created_at).slice(0, 10) };
  return null;
}
