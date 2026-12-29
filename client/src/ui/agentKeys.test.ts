import assert from 'node:assert/strict';
import test from 'node:test';
import type { Connections, ProvidersState } from '../../../shared/types.ts';

test('Settings names a saved key and one in the environment apart, and removes the saved one when it is clicked', async (ctx) => {
  Object.assign(globalThis, { window: globalThis, location: { protocol: 'http:', host: 'localhost', search: '', href: 'http://localhost/' } });
  const none = { set: false, last4: null }, server = (host: string, fromEnv: boolean, last4: string) => ({ preset: null, baseUrl: `https://${host}/v1`, model: 'm', key: { set: true, last4 }, fromEnv });
  let state: ProvidersState = { defaultProvider: null, canEdit: true, compat: server('env.example', true, '8888'), savedCompat: server('saved.example', false, '5678'),
    providers: [{ id: 'claude', label: 'Claude Code', vendor: 'Anthropic', installed: false, version: null, signedIn: false, key: { set: true, last4: '9999', fromEnv: true }, saved: { set: true, last4: '1234' } }] };
  const found: Connections = { hidden: false, bot: 'Codex', apps: [{ name: 'Local IDE', sessions: 4, working: 1, asks: 2 }, { name: 'Claude Code', sessions: 1, working: 0, asks: 0 }, { name: 'Goose', sessions: 0, working: 0, asks: 0 }, { name: 'Zed <b>', sessions: 0, working: 0, asks: 0, unread: true }] };
  const asked: string[] = [];
  ctx.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    asked.push(`${init?.method ?? 'GET'} ${url}`);
    if (init?.method === 'DELETE') state = url.endsWith('/compat') ? { ...state, savedCompat: null } : { ...state, providers: state.providers.map((p) => ({ ...p, saved: none })) };
    return new Response(JSON.stringify(url === '/api/me' ? { connected: false } : url === '/api/connections' ? found : state));
  });
  const { agentsTab } = await import('./agentKeys.ts');
  const on = new Map<string, (e: unknown) => Promise<void>>(), page = { innerHTML: '', querySelector: () => null, addEventListener: (type: string, fn: (e: unknown) => Promise<void>) => { on.set(type, fn); }, removeEventListener: (type: string) => { on.delete(type); } };
  const settle = () => new Promise((ok) => { setTimeout(ok, 5); }), buttons = () => [...page.innerHTML.matchAll(/data-(?:cf-)?remove(?:="\w+")?/g)].map((m) => m[0]);
  const click = (button: string) => on.get('click')!({ target: { closest: (what: string) => (what === `[${button.split('=')[0]}]` ? { dataset: { remove: 'claude' } } : null) } });
  const leave = agentsTab(page as unknown as HTMLElement);
  await settle();
  // Every app that was found is there once, with what goes on in it.
  const says = page.innerHTML.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(says, /Local IDE 2 need you, 1 working Claude Code 1 session /);
  assert.match(says, /Goose No sessions /);
  assert.match(says, /Zed &lt;b&gt; Could not be read just now /);
  assert.match(says, /When the operator has to think, it asks Codex\./);
  assert.equal(says.match(/Claude Code/g)!.length, 1);
  assert.match(page.innerHTML, /a key in your environment \(••••9999\)/);
  assert.match(page.innerHTML, /earlier version saved a key \(••••1234\)/);
  assert.match(says, /Other model env\.example · m /);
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

test('what comes in after you went to another tab is not written into that one', async (ctx) => {
  Object.assign(globalThis, { window: globalThis, location: { protocol: 'http:', host: 'localhost', search: '', href: 'http://localhost/' } });
  const state: ProvidersState = { defaultProvider: null, canEdit: true, compat: null, savedCompat: null, providers: [] }, found: Connections = { hidden: false, bot: null, apps: [{ name: 'Hidden App', sessions: 3, working: 1, asks: 0 }] };
  for (const how of ['answered', 'failed'] as const) {
    const open = new Map<string, () => void>();
    ctx.mock.method(globalThis, 'fetch', async (url: string) => { await new Promise<void>((ok) => { open.set(url, ok); }); if (how === 'failed') throw new TypeError('fetch failed'); return new Response(JSON.stringify(url === '/api/me' ? { connected: false } : url === '/api/connections' ? found : state)); });
    const { agentsTab } = await import('./agentKeys.ts'), page = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} };
    const leave = agentsTab(page as unknown as HTMLElement), settle = () => new Promise((ok) => { setTimeout(ok, 5); });
    await settle();
    leave();
    page.innerHTML = 'Controls';
    for (const go of open.values()) go();
    await settle();
    assert.deepEqual([page.innerHTML, open.size], ['Controls', 3], how);
  }
});
