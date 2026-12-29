// What goes out over the game's live socket, and to whom. A headset let in with its key sees the city, but the folders of
// this computer are for pages on this computer (as with /api/local). It hears only whether private projects are hidden.
import { WebSocket } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { ServerMsg } from '../shared/types.ts';
import { loopback } from './guard.ts';

const here = new WeakSet<object>();
type Page = Pick<WebSocket, 'readyState' | 'send'>;
type ProjectsNews = Extract<ServerMsg, { type: 'chat:projects' }>;
/** The same news without a project in it. */
const elsewhere = (hidden: boolean): ServerMsg => ({ type: 'chat:projects', projects: [], hidden });
/**
 * Note where a page connected from. One that was never noted counts as another computer. Each hears first of all what may be shown now (`now`),
 * and another computer only whether private projects are hidden: a page that was cut off for a moment knows it with the connection,
 * and has nothing to take away while it asks.
 */
export function noteSocket(client: Page, req: IncomingMessage, now: ProjectsNews) {
  const from = req.socket.remoteAddress, mine = !!from && loopback(from);
  if (mine) here.add(client);
  client.send(JSON.stringify(mine ? now : elsewhere(now.hidden)));
}
export function sendAll(clients: Iterable<Page>, msg: ServerMsg) {
  // (Another computer cannot talk to the bot and sees nothing of Operations, so it hears nothing of either.)
  const data = JSON.stringify(msg), away = msg.type === 'chat:projects' ? JSON.stringify(elsewhere(msg.hidden)) : msg.type === 'bot:changed' || msg.type === 'studio:changed' ? null : data;
  for (const client of clients) { const news = here.has(client) ? data : away; if (news !== null && client.readyState === WebSocket.OPEN) client.send(news); }
}
