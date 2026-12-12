import type { ChatThreadInfo, ChatProject } from '../../../shared/types.ts';

export type Order = 'recent' | 'name' | 'working';
export function workspace(projects: ChatProject[], threads: ChatThreadInfo[], chairman: string | null, pins: Set<string>, order: Order) {
  const byProject = new Map(projects.map(p => [p.id, [] as ChatThreadInfo[]]));
  const pinned: ChatThreadInfo[] = [];
  for (const t of threads) {
    if (t.id === chairman) continue;
    if (pins.has(t.id)) pinned.push(t);
    (byProject.get(t.projectId) ?? byProject.get('general'))?.push(t);
  }
  const working = (t: ChatThreadInfo) => t.status === 'running';
  const sort = (a: ChatThreadInfo, b: ChatThreadInfo) => order === 'name' ? a.title.localeCompare(b.title)
    : (order === 'working' && Number(working(b)) - Number(working(a))) || b.updatedAt.localeCompare(a.updatedAt);
  const groups = projects.map(project => {
    const chats = byProject.get(project.id)!;
    chats.sort(sort);
    return { project, chats, busy: chats.filter(working).length, latest: chats.reduce((last, t) => t.updatedAt > last ? t.updatedAt : last, '') };
  });
  groups.sort((a, b) => order === 'name' ? a.project.name.localeCompare(b.project.name)
    : (order === 'working' && b.busy - a.busy) || b.latest.localeCompare(a.latest));
  return { groups, pinned: pinned.sort(sort), get history() { return threads.filter(t => t.id !== chairman).sort(sort); } };
}
