// The door of the app: the two addresses that only this computer can reach. A headset comes in by a door of its own, with a key
// (https.ts), and only when that was turned on.
import type { Server } from 'node:http';
import { connect, createServer } from 'node:net';

/** "localhost" can be either of them. */
const HERE = ['127.0.0.1', '::1'];
const answers = (port: number, host: string) => new Promise<boolean>((done) => {
  const socket = connect({ port, host }), end = (is: boolean) => { socket.destroy(); done(is); };
  socket.setTimeout(1000, () => end(false));
  socket.once('connect', () => end(true)).once('error', () => end(false));
});

/**
 * Listens on this computer alone. False: somebody is there already. That is asked first, because the system does not always
 * say so: a Mac lets one program have a port on its own address and another the same port on every address (as OpenWorld up
 * to 1.0.18 did), and each of them would get some of what the page asks.
 */
export async function listenHere(server: Server, port: number): Promise<boolean> {
  if ((await Promise.all(HERE.map((host) => answers(port, host)))).some(Boolean)) return false;
  const free = await new Promise<boolean>((done, fail) => {
    server.once('error', (e: NodeJS.ErrnoException) => (e.code === 'EADDRINUSE' ? done(false) : fail(e)));
    server.listen(port, HERE[0], () => done(true));
  });
  if (!free) return false;
  const other = createServer({ noDelay: true }, (socket) => { server.emit('connection', socket); });
  server.once('close', () => other.close());
  // (A computer without that second address does without it.)
  await new Promise<void>((done) => { other.once('error', () => done()); other.listen({ port, host: HERE[1], ipv6Only: true }, () => done()); });
  return true;
}
