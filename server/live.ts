// What goes out over the game's live socket, and to whom. A headset let in with its key sees the city, but the folders of
// this computer are for pages on this computer (as with /api/local). It hears only whether private projects are hidden.
import { WebSocket } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { ServerMsg } from '../shared/types.ts';
import { hidingPrivate } from './github.ts';
import { loopback } from './guard.ts';

const here = new WeakSet<object>();
type Page = Pick<WebSocket, 'readyState' | 'send'>;
/** The same news without a project in it. */
const elsewhere = (hidden: boolean): ServerMsg => ({ type: 'chat:projects', projects: [], hidden });
/** Note where a page connected from. One that was never noted counts as another computer, and is told first of all what it cannot ask: whether private projects are hidden. */
export function noteSocket(client: Page, req: IncomingMessage, hidden = hidingPrivate()) {
  const from = req.socket.remoteAddress;
  if (from && loopback(from)) here.add(client); else client.send(JSON.stringify(elsewhere(hidden)));
}
export function sendAll(clients: Iterable<Page>, msg: ServerMsg) {
  const data = JSON.stringify(msg), away = msg.type === 'chat:projects' ? JSON.stringify(elsewhere(msg.hidden)) : data;
  for (const client of clients) if (client.readyState === WebSocket.OPEN) client.send(here.has(client) ? data : away);
}
