import { closedStep } from '../shared/steps.ts';
import type { SshcodeActivity, SshcodeRun } from '../shared/types.ts';
import { appName } from '../shared/work.ts';
import { freshSessions, localSessions, withLocalSessions } from './local-sessions.ts';
import { readSshcodeActivity } from './sshcode.ts';

export interface ActivityFeed { available: boolean; activity?: SshcodeActivity; unsure?: string[] }
/**
 * What the city needs to draw the work, and no more. A session is named by its app and its step is one of a fixed set of
 * sentences; of a request there is only that it waits. Titles stay here, and questions, commands and approval prompts are
 * not even read. Fields are named one by one, so a new one is left out until somebody decides it belongs here.
 */
export function cityActivity({ projects, active, recent, inbox }: SshcodeActivity): SshcodeActivity {
  const run = (r: SshcodeRun): SshcodeRun => ({
    id: r.id, threadId: r.threadId, sessionId: r.sessionId, href: r.href, parentResidentId: r.parentResidentId, startedAt: r.startedAt,
    residentId: r.residentId, projectId: r.projectId, title: `${appName(r.provider)} session`, doing: closedStep(r.doing) || undefined,
    provider: r.provider, model: r.model, status: r.status, finishedAt: r.finishedAt,
  });
  return {
    projects: projects.map(({ id, name }) => ({ id, name })), active: active.map(run), recent: recent.map(run),
    inbox: inbox.map(({ id, threadId, projectId, kind }) => ({ id, threadId, projectId, kind })),
  };
}

/**
 * What the city may show of the work on this computer. `fresh`: nothing that was looked up before this was asked, and
 * the apps that did not answer are named (their sessions in it are the last ones known).
 */
export async function activityFeed(visible: () => boolean, fresh = false, read: () => Promise<SshcodeActivity | null> = readSshcodeActivity): Promise<ActivityFeed> {
  if (!visible()) return { available: false };
  const [activity, local] = await Promise.all([read(), fresh ? freshSessions() : localSessions().then((found) => ({ found, unsure: [] as string[] }))]);
  // Hidden while it was being read: then it is hidden.
  if (!visible()) return { available: false };
  const unsure = fresh ? { unsure: local.unsure } : {};
  return activity || local.found.length ? { available: true, activity: cityActivity(withLocalSessions(activity, local.found)), ...unsure } : { available: false, ...unsure };
}
