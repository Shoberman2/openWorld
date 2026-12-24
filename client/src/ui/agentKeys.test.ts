import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProvidersState } from '../../../shared/types.ts';

test('Settings names a saved key and one in the environment apart, and removes the saved one when it is clicked', async (ctx) => {
  Object.assign(globalThis, { window: globalThis, location: { protocol: 'http:', host: 'localhost', search: '', href: 'http://localhost/' } });
  const none = { set: false, last4: null }, server = (host: string, fromEnv: boolean, last4: string) => ({ preset: null, baseUrl: `https://${host}/v1`, model: 'm', key: { set: true, last4 }, fromEnv });
  let state: ProvidersState = { defaultProvider: null, canEdit: true, compat: server('env.example', true, '8888'), savedCompat: server('saved.example', false, '5678'),
    providers: [{ id: 'claude', label: 'Claude Code', vendor: 'Anthropic', installed: false, version: null, signedIn: false, key: { set: true, last4: '9999', fromEnv: true }, saved: { set: true, last4: '1234' } }] };
  const asked: string[] = [];
  ctx.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`);
    if (init?.method === 'DELETE') state = url.endsWith('/compat') ? { ...state, savedCompat: null } : { ...state, providers: state.providers.map((p) => ({ ...p, saved: none })) };
    return new Response(JSON.stringify(url === '/api/me' ? { connected: false } : state));
  });
  const { agentsTab } = await import('./agentKeys.ts');
  const on = new Map<string, (e: unknown) => Promise<void>>(), page = { innerHTML: '', addEventListener: (type: string, fn: (e: unknown) => Promise<void>) => { on.set(type, fn); }, removeEventListener: (type: string) => { on.delete(type); } };
  const settle = () => new Promise((ok) => { setTimeout(ok, 5); }), buttons = () => [...page.innerHTML.matchAll(/data-(?:cf-)?remove(?:="\w+")?/g)].map((m) => m[0]);
  const click = (button: string) => on.get('click')!({ target: { closest: (what: string) => (what === `[${button.split('=')[0]}]` ? { dataset: { remove: 'claude' } } : null) } });
  const leave = agentsTab(page as unknown as HTMLElement);
  await settle();
  assert.match(page.innerHTML, /a key in your environment \(••••9999\)/);
  assert.match(page.innerHTML, /earlier version saved a key \(••••1234\)/);
  assert.match(page.innerHTML, /<small>env\.example · m<\/small>/);
  assert.match(page.innerHTML, /earlier version saved a server, saved\.example, and a key \(••••5678\)/);
  assert.deepEqual(buttons(), ['data-remove="claude"', 'data-cf-remove']);
  assert.ok(!asked.some((x) => x.startsWith('DELETE')), 'nothing goes by itself');
  await click('data-remove="claude"');
  assert.deepEqual(buttons(), ['data-cf-remove']);
  await click('data-cf-remove');
  assert.deepEqual([buttons(), asked.filter((x) => x.startsWith('DELETE'))], [[], ['DELETE /api/providers/claude/key', 'DELETE /api/providers/compat']]);
  // What is in the environment is still there, and still said. The one field is for the GitHub token: there is none for an AI key.
  assert.match(page.innerHTML, /••••9999/);
  assert.match(page.innerHTML, /env\.example/);
  assert.doesNotMatch(page.innerHTML, /1234|5678|saved\.example/);
  assert.deepEqual([...page.innerHTML.matchAll(/<form class="ak-key" (\S+)>/g)].map((m) => m[1]), ['data-gh']);
  // From another device it is only shown.
  state = { ...state, canEdit: false, savedCompat: server('saved.example', false, '5678') };
  leave();
  agentsTab(page as unknown as HTMLElement);
  await settle();
  assert.deepEqual([buttons(), /saved\.example/.test(page.innerHTML)], [[], true]);
});
