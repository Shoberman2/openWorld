// Settings › GitHub & apps: the GitHub connection, the AI apps found on this computer, and what is left of the keys that
// earlier versions saved. OpenWorld runs no AI: a saved key can be removed here (only its last 4 characters are ever
// shown), and nothing here starts, signs in to or pays for a model.
import type { CompatStatus, Me, ProvidersState, ProviderStatus } from '../../../shared/types.ts';
import { api, providers, track } from '../api.ts';
import { esc } from '../interact.ts';
import { noteProviders } from './agentPick.ts';
import { signInWithGitHub } from '../githubLogin.ts';

/** "openrouter", or the host of a server that was typed in by hand. */
const compatName = (c: CompatStatus) => {
  if (c.preset && c.preset !== 'custom') return c.preset;
  try { return new URL(c.baseUrl).host; } catch { return 'custom server'; }
};

export function agentsTab(page: HTMLElement) {
  let st: ProvidersState | null = null;
  let me: Me | null = null;
  const notes = new Map<string, { ok: boolean; text: string }>();

  const card = (p: ProviderStatus) => {
    const note = notes.get(p.id), end = (key: { last4: string | null }) => (key.last4 ? ` (••••${esc(key.last4)})` : '');
    return `<div class="ak-card ${p.installed ? 'ready' : ''}" data-p="${p.id}">
      <div class="ak-head">
        <div><b>${esc(p.label)}</b><small>${esc(p.vendor)}${p.version ? ` · v${esc(p.version)}` : ''}</small></div>
        ${p.installed ? `<em class="ak-chip ok">On this computer${p.signedIn ? ' · signed in' : ''}</em>` : '<em class="ak-chip">Not found</em>'}
      </div>
      ${p.key.fromEnv ? `<p class="ak-hint">There is a key in your environment${end(p.key)}. OpenWorld does not use it.</p>` : ''}
      ${p.saved.set ? saved(`An earlier version saved a key${end(p.saved)}. Nothing uses it now.`, `data-remove="${p.id}"`) : ''}
      ${note ? `<p class="ak-note ${note.ok ? 'ok' : 'bad'}">${esc(note.text)}</p>` : ''}
    </div>`;
  };
  /** Something an earlier version saved, and the button that removes it. */
  const saved = (line: string, attr: string) => `<div class="ak-saved"><p class="ak-hint">${line}</p>${st!.canEdit ? `<button class="st-btn ghost" type="button" ${attr}>Remove</button>` : ''}</div>`;

  const compat = () => {
    const c = st!.compat, kept = st!.savedCompat, note = notes.get('compat');
    if (!c && !note) return '';
    return `<div class="ak-card">
      <div class="ak-head"><div><b>Other model</b><small>${c ? `${esc(compatName(c))}${c.model ? ` · ${esc(c.model)}` : ''}` : 'Nothing saved'}</small></div></div>
      ${c?.fromEnv ? '<p class="ak-hint">Set by <code>OPENWORLD_LLM_BASE_URL</code> in your environment. OpenWorld does not use it.</p>' : ''}
      ${kept ? saved(`An earlier version saved ${c?.fromEnv ? `a server, ${esc(compatName(kept))}` : 'this server'}${kept.key.set ? `, and a key${kept.key.last4 ? ` (••••${esc(kept.key.last4)})` : ''}` : ''}. Nothing uses it now.`, 'data-cf-remove') : ''}
      ${note ? `<p class="ak-note ${note.ok ? 'ok' : 'bad'}">${esc(note.text)}</p>` : ''}
    </div>`;
  };

  let ghWaiting = false;
  const render = () => {
    if (!st) { page.innerHTML = `<div class="st-empty">Looking for the AI apps on this computer…</div>`; return; }
    page.innerHTML = `
      <div class="st-intro"><p>OpenWorld shows the work you start in your own apps. It runs no AI itself and needs no AI key.</p></div>
      ${st.canEdit ? '' : `<p class="st-note">Saved keys and GitHub can only be changed on the computer running OpenWorld, not from a headset or another device.</p>`}
      <section class="st-group"><h4>GitHub</h4>
        <div class="st-row"><div class="st-act">${me?.connected
          ? `<b>Connected as ${esc(me.login ?? '')}</b><span>${me.tokenSource === 'gh' ? 'Using your GitHub CLI login (gh).' : me.tokenSource === 'env' ? 'Using GITHUB_TOKEN from your environment.' : 'Using the token you pasted.'}</span>`
          : `<b>Not connected</b><span>Run <code>gh auth login</code>, or paste a token with repo access.</span>`}</div>
          ${me?.connected ? '<em class="ak-chip ok">Connected</em>' : ''}</div>
        ${me && !me.connected && st.canEdit && me.githubLogin ? `<div class="st-row"><div class="st-act"><b>Sign in with GitHub</b><span>Approve OpenWorld on github.com with a short code. Or paste a token below.</span></div><button class="st-btn" type="button" data-ghlogin ${ghWaiting ? 'disabled' : ''}>${ghWaiting ? 'Waiting for GitHub' : 'Sign in'}</button></div>` : ''}
        ${me && !me.connected && st.canEdit ? `<form class="ak-key" data-gh><input type="password" autocomplete="off" placeholder="GitHub token (repo scope)" /><button class="st-btn" type="submit">Connect</button></form>
          <p class="ak-get"><a href="https://github.com/settings/tokens/new?scopes=repo&description=OpenWorld" target="_blank" rel="noopener">Create a token ↗</a></p>` : ''}
        ${me?.connected ? `<div class="st-row"><div class="st-act"><b>Hide private repos</b><span>${me.hidePrivateFromEnv ? 'Set by <code>OPENWORLD_PUBLIC_ONLY</code> in your environment.' : 'Before you stream, record or share a clip: private repos and all work on this computer leave the city, in every open window. This page reloads to rebuild the city.'}</span></div>
          <div class="st-seg" role="radiogroup"><button data-hide="0" aria-checked="${!me.hidePrivate}" ${st.canEdit && !me.hidePrivateFromEnv ? '' : 'disabled'}>Show</button><button data-hide="1" aria-checked="${!!me.hidePrivate}" ${st.canEdit && !me.hidePrivateFromEnv ? '' : 'disabled'}>Hide</button></div></div>
        <div class="st-row"><div class="st-act"><b>Show famous open-source projects</b><span>React, Linux, VS Code and others get buildings you can visit, next to yours. Your own repos keep their buildings. The page reloads to rebuild the city.</span></div>
          <div class="st-seg" role="radiogroup"><button data-showcase="0" aria-checked="${!me.showcase}" ${st.canEdit ? '' : 'disabled'}>Off</button><button data-showcase="1" aria-checked="${!!me.showcase}" ${st.canEdit ? '' : 'disabled'}>On</button></div></div>` : ''}
        ${notes.get('gh') ? `<p class="ak-note ${notes.get('gh')!.ok ? 'ok' : 'bad'}">${esc(notes.get('gh')!.text)}</p>` : ''}
      </section>
      <section class="st-group"><h4>AI apps on this computer</h4>${st.providers.map(card).join('')}${compat()}</section>`;
  };

  const apply = (next: ProvidersState) => { st = next; noteProviders(next); render(); };
  const fail = (id: string, e: unknown) => { notes.set(id, { ok: false, text: (e as Error).message }); render(); };

  const onSubmit = async (e: Event) => {
    const form = (e.target as HTMLElement).closest('form');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input')!;
    const value = input.value.trim();
    if (!value) { input.focus(); return; }
    try { me = await api.saveToken(value); track('github_connected', { from: 'settings' }); notes.set('gh', { ok: true, text: `Connected as ${me.login}. Reload to load your repos.` }); }
    catch (err) { notes.set('gh', { ok: false, text: (err as Error).message }); }
    render();
  };

  const onClick = async (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-cf-remove]')) {
      try { const next = await providers.removeCompat(); notes.set('compat', { ok: true, text: 'Removed from this computer.' }); apply(next); } catch (err) { fail('compat', err); }
      return;
    }
    if (t.closest('[data-ghlogin]')) {
      ghWaiting = true;
      notes.delete('gh');
      render();
      try {
        me = await signInWithGitHub('settings', ({ code }) => { notes.set('gh', { ok: true, text: `Enter ${code} on the GitHub tab (it's copied).` }); render(); });
        notes.set('gh', { ok: true, text: `Connected as ${me.login}. Reload to load your repos.` });
      } catch (err) { notes.set('gh', { ok: false, text: (err as Error).message }); }
      ghWaiting = false;
      render();
      return;
    }
    const rm = t.closest<HTMLElement>('[data-remove]');
    const hide = t.closest<HTMLElement>('[data-hide]');
    if (hide) {
      const on = hide.dataset.hide === '1';
      if (on === !!me?.hidePrivate) return;
      try { await api.setHidePrivate(on); location.reload(); } catch (err) { notes.set('gh', { ok: false, text: (err as Error).message }); render(); }
      return;
    }
    const sc = t.closest<HTMLElement>('[data-showcase]');
    if (sc) {
      const on = sc.dataset.showcase === '1';
      if (on === !!me?.showcase) return;
      try { await api.setShowcase(on); location.reload(); } catch (err) { notes.set('gh', { ok: false, text: (err as Error).message }); render(); }
      return;
    }
    if (!rm) return;
    try {
      const next = await providers.removeKey(rm.dataset.remove!);
      notes.set(rm.dataset.remove!, { ok: true, text: 'Key removed from this computer.' });
      apply(next);
    } catch (err) { fail(rm.dataset.remove!, err); }
  };
  // Typing a key mustn't steer the robot.
  const stopKeys = (e: KeyboardEvent) => { if ((e.target as HTMLElement).matches('input, select')) e.stopPropagation(); };

  page.addEventListener('submit', onSubmit);
  page.addEventListener('click', onClick);
  page.addEventListener('keydown', stopKeys);
  render();
  void Promise.all([providers.state(), api.me().catch(() => null)]).then(([s, m]) => { me = m; apply(s); }, (err) => {
    page.innerHTML = `<div class="st-empty">Couldn't reach the OpenWorld server: ${esc((err as Error).message)}</div>`;
  });
  return () => {
    page.removeEventListener('submit', onSubmit);
    page.removeEventListener('click', onClick);
    page.removeEventListener('keydown', stopKeys);
  };
}
