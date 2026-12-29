import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import test from 'node:test';
import { WebSocket, WebSocketServer } from 'ws';
import { listenHere } from './listen.ts';

const close = (server: Server) => new Promise((done) => { server.closeAllConnections(); server.close(done); });
const says = (words: string) => createServer((_req, res) => res.end(words));
/** A port that nobody has. */
const free = async () => { const s = says(''); await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); const { port } = s.address() as AddressInfo; await close(s); return port; };
const reach = (host: string, port: number) => new Promise<string>((done) => { const s = connect({ host, port }); s.once('connect', () => { s.destroy(); done('there'); }); s.once('error', (e: NodeJS.ErrnoException) => done(e.code ?? 'no')); });
const get = async (host: string, port: number) => (await fetch(`http://${host}:${port}/`, { headers: { connection: 'close' } })).text();

test('only this computer is listened to, by both of its own addresses, also for the live connection', async (ctx) => {
  const server = says('one'), port = await free(), sockets = new WebSocketServer({ server });
  ctx.after(() => close(server));
  sockets.on('connection', (s) => s.send('hello'));
  assert.equal(await listenHere(server, port), true);
  const six = await reach('::1', port) === 'there';
  for (const host of ['127.0.0.1', 'localhost', ...(six ? ['[::1]'] : [])]) {
    assert.equal(await get(host, port), 'one', host);
    const ws = new WebSocket(`ws://${host}:${port}/`);
    assert.equal(await new Promise((ok, no) => { ws.once('message', (m) => ok(String(m))); ws.once('error', no); }), 'hello', host);
    ws.terminate();
  }
  // The address this computer has in its network: nobody is there.
  const lan = Object.values(networkInterfaces()).flat().find((i) => i?.family === 'IPv4' && !i.internal)?.address;
  if (lan) assert.equal(await reach(lan, port), 'ECONNREFUSED');
});

test('a port that somebody has is not shared, on whichever address they have it', async (ctx) => {
  for (const host of [undefined, '127.0.0.1', '::1']) {
    const port = await free(), first = says('first'), second = says('second');
    const there = await new Promise<boolean>((ok) => { first.once('error', () => ok(false)); first.listen({ port, host }, () => ok(true)); });
    if (!there) continue;
    ctx.after(() => close(first));
    assert.equal(await listenHere(second, port), false, String(host));
    assert.equal(second.listening, false);
    assert.equal(await get(host === '::1' ? '[::1]' : '127.0.0.1', port), 'first');
  }
});
