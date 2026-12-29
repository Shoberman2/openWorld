// Settings › Connections: Operations, GitHub, the apps with agents that were found on this computer and what goes on in each,
// and what is left of the keys that earlier versions saved. A saved key can be removed here (only its last 4 characters are
// ever shown), and nothing here starts, signs in to or pays for a model.
import type { CompatStatus, Connection, Connections, Me, ProvidersState } from '../../../shared/types.ts';
import { api, providers, track } from '../api.ts';
import { esc } from '../interact.ts';
import { noteProviders } from './agentPick.ts';
import { signInWithGitHub } from '../githubLogin.ts';
import { shutRooms } from '../session.ts';
import { rebuild } from '../start/where.ts';
import { studio } from '../studio/store.ts';
import { projects } from '../work/projects.ts';
import { why } from '../esc.ts';

/** "openrouter", or the host of a server that was typed in by hand. */
const compatName = (c: CompatStatus) => {
  if (c.preset && c.preset !== 'custom') return c.preset;
  try { return new URL(c.baseUrl).host; } catch { return 'custom server'; }
};

/** `folders`: opens your project folders. In the city only. */
export function agentsTab(page: HTMLElement, folders?: () => void) {
  let st: ProvidersState | null = null;
  let me: Me | null = null;
  /** What was found. It takes a moment longer than the rest, and only this computer is told. */
  let links: Connections | null = null;
  /** They are still being looked for. */
  let looking = true;
  const notes = new Map<string, { ok: boolean; text: string }>();

  /** How something stands: a dot and words, as everywhere. */
  const stands = (state: 'ok' | 'warn' | '', words: string) => `<em class="ak-chip ${state}">${esc(words)}</em>`;
  /** What goes on in an app now, in a few words. */
  const going = ({ sessions, working, asks, unread }: Connection) => (unread ? stands('', 'Could not be read just now') : asks ? stands('warn', `${asks} need${asks > 1 ? '' : 's'} you${working ? `, ${working} working` : ''}`)
    : working ? stands('ok', `${working} working`) : stands('', sessions ? `${sessions} session${sessions > 1 ? 's' : ''}` : 'No sessions'));
  const linkOf = (name: string) => links?.apps.find((a) => a.name === name);
  /** What goes on in Operations is said where it is said that it is connected. */
  const OPS = 'Operations';
  /**
   * The apps, one row for each that is here, and for one that is not when there is still something to say of a key. (What is
   * counted is marked: it goes at once when private projects are hidden.)
   */
  const apps = () => {
    const known = st!.providers, end = (key: { last4: string | null }) => (key.last4 ? ` (••••${esc(key.last4)})` : '');
    const here = known.filter((p) => p.installed || linkOf(p.label)?.sessions), away = known.filter((p) => !here.includes(p));
    const row = (name: string, link: Connection | undefined, id = '') => {
      const p = known.find((x) => x.id === id), note = notes.get(id);
      return `<div class="ak-card"${id ? ` data-p="${id}"` : ' data-count'}><div class="ak-head"><b>${esc(name)}</b>${link ? `<span data-count>${going(link)}</span>` : id && away.includes(p!) ? stands('', 'Not on this computer') : looking && !links ? '<i class="st-wait"></i>' : ''}</div>
        ${p?.key.fromEnv ? `<p class="ak-hint">There is a key in your environment${end(p.key)}. OpenWorld does not use it.</p>` : ''}
        ${p?.saved.set ? saved(`An earlier version saved a key${end(p.saved)}. Nothing uses it now.`, `data-remove="${id}"`) : ''}
        ${note ? `<p class="ak-note ${note.ok ? 'ok' : 'bad'}">${esc(note.text)}</p>` : ''}</div>`;
    };
    const told = away.filter((p) => p.key.fromEnv || p.saved.set || notes.has(p.id));
    // (As they came: the ones with the most sessions first.)
    const rows = [...here.map((p) => ({ name: p.label, id: p.id as string })), ...(links?.apps ?? []).filter((a) => a.name !== OPS && !known.some((p) => p.label === a.name)).map((a) => ({ name: a.name, id: '' }))]
      .sort((a, b) => (linkOf(b.name)?.sessions ?? 0) - (linkOf(a.name)?.sessions ?? 0));
    return `<section class="st-group"><h4>AI Apps On This Computer</h4>
      <div class="st-list">${[...rows, ...told.map((p) => ({ name: p.label, id: p.id as string }))].map((r) => row(r.name, linkOf(r.name), r.id)).join('')}${compat()}</div>
      ${!links ? '' : `<p class="st-fine">${links.hidden ? 'Private projects are hidden, so nothing is said of their sessions.' : 'Any other coding agent shows up while it runs in a terminal.'}
        ${links.bot ? `When the operator has to think, it asks ${esc(links.bot)}. OpenWorld itself needs no AI key.` : 'Sign in to Claude Code, Codex or Grok Build, and the operator can answer more than simple questions.'}</p>`}</section>`;
  };
  /** Something an earlier version saved, and the button that removes it. */
  const saved = (line: string, attr: string) => `<div class="ak-saved"><p class="ak-hint">${line}</p>${st!.canEdit ? `<button class="st-btn ghost" type="button" ${attr}>Remove</button>` : ''}</div>`;

  const compat = () => {
    const c = st!.compat, kept = st!.savedCompat, note = notes.get('compat');
    if (!c && !note) return '';
    return `<div class="ak-card">
      <div class="ak-head"><b>Other model</b>${stands('', c ? `${compatName(c)}${c.model ? ` · ${c.model}` : ''}` : 'Nothing saved')}</div>
      ${c?.fromEnv ? '<p class="ak-hint">Set by <code>OPENWORLD_LLM_BASE_URL</code> in your environment. OpenWorld does not use it.</p>' : ''}
      ${kept ? saved(`An earlier version saved ${c?.fromEnv ? `a server, ${esc(compatName(kept))}` : 'this server'}${kept.key.set ? `, and a key${kept.key.last4 ? ` (••••${esc(kept.key.last4)})` : ''}` : ''}. Nothing uses it now.`, 'data-cf-remove') : ''}
      ${note ? `<p class="ak-note ${note.ok ? 'ok' : 'bad'}">${esc(note.text)}</p>` : ''}
    </div>`;
  };

  /** Where you connect from is counted: here in the city, or before you went in. */
  const from = globalThis.document?.body.classList.contains('at-start') ? 'landing' : 'settings';
  let ghWaiting = false;
  /** Another tab has the page by now: nothing of this one is written into that. */
  let left = false;
  const render = () => {
    if (left) return;
    if (!st) {
      // (What is always there has its place at once. What was found takes it a moment later.)
      const waits = (name = '') => `<div class="ak-card"><div class="ak-head">${name ? `<b>${name}</b>` : '<span class="st-act"><i class="st-wait"></i></span>'}<i class="st-wait"></i></div></div>`;
      page.innerHTML = `<section class="st-group" aria-busy="true"><div class="st-list">${waits('Operations')}${waits('GitHub')}</div></section>
        <section class="st-group" aria-busy="true"><h4>AI Apps On This Computer</h4><div class="st-list" role="status" aria-label="Looking for the AI apps on this computer">${waits().repeat(3)}</div></section>`;
      return;
    }
    const onOff = (what: string, label: string, on: boolean, fixed: boolean) => `<button type="button" class="st-switch" role="switch" aria-label="${label}" aria-checked="${on}" data-${what}="${on ? 0 : 1}" ${fixed ? 'disabled' : ''}><i></i></button>`;
    page.innerHTML = `
      ${st.canEdit ? '' : `<p class="st-note">Saved keys and GitHub can only be changed on the computer running OpenWorld, not from a headset or another device.</p>`}
      <section class="st-group"><div class="st-list">
        <div class="ak-card"><div class="ak-head"><b>${OPS}</b>${studio.on ? stands('ok', 'Connected') : studio.here ? stands('warn', 'Not answering right now') : links?.hidden ? stands('', 'Hidden') : studio.told ? stands('', 'Not on this computer') : ''}</div>
          ${studio.on && (linkOf(OPS)?.asks || linkOf(OPS)?.working) ? `<p class="ak-hint" data-count>${[linkOf(OPS)!.asks && `${linkOf(OPS)!.asks} need${linkOf(OPS)!.asks > 1 ? '' : 's'} you`, linkOf(OPS)!.working && `${linkOf(OPS)!.working} working`].filter(Boolean).join(', ')}</p>` : ''}</div>
        <div class="ak-card"><div class="ak-head"><b>GitHub</b>${me?.connected ? stands('ok', `Connected as ${me.login ?? ''}`) : me ? stands('', 'Not connected') : ''}</div>
          ${me?.connected ? `<p class="ak-hint">${me.tokenSource === 'gh' ? 'Through your GitHub CLI login.' : me.tokenSource === 'env' ? 'Through <code>GITHUB_TOKEN</code> in your environment.' : 'Through the token you pasted.'}</p>`
          : me ? '<p class="ak-hint">Your repositories become buildings.</p>' : ''}
          ${me && !me.connected && st.canEdit && me.canConnect !== false ? `${me.githubLogin ? `<button class="st-btn" type="button" data-ghlogin ${ghWaiting ? 'disabled' : ''}>${ghWaiting ? 'Waiting for GitHub' : 'Sign in with GitHub'}</button>` : ''}
            <form class="ak-key" data-gh><input type="password" autocomplete="off" aria-label="GitHub token" placeholder="Paste a GitHub token" /><button class="st-btn" type="submit">Connect</button></form>
            <p class="ak-get"><a href="https://github.com/settings/tokens/new?scopes=repo&description=OpenWorld" target="_blank" rel="noopener">Create a token</a> with repo access, or run <code>gh auth login</code> in a terminal.</p>` : ''}
          ${notes.get('gh') ? `<p class="ak-note ${notes.get('gh')!.ok ? 'ok' : 'bad'}">${esc(notes.get('gh')!.text)}</p>` : ''}</div>
        ${me ? `<div class="st-row"><div class="st-act"><b>Hide private work</b><span>${me.hidePrivateFromEnv ? 'Set by <code>OPENWORLD_PUBLIC_ONLY</code> in your environment.' : 'Before you stream or record: private repositories and all work on this computer leave the city, in every window.'}</span></div>
          ${onOff('hide', 'Hide private work', !!me.hidePrivate, !st.canEdit || !!me.hidePrivateFromEnv)}</div>` : ''}
        ${me?.connected ? `<div class="st-row"><div class="st-act"><b>Famous projects next to yours</b><span>React, Linux, VS Code and others, to visit.</span></div>
          ${onOff('showcase', 'Famous projects next to yours', !!me.showcase, !st.canEdit)}</div>` : ''}
        ${folders ? '<div class="st-row"><div class="st-act"><b>Project folders</b><span>A folder gets a building of its own.</span></div><button type="button" class="st-btn" data-folders>Choose</button></div>' : ''}
      </div></section>
      ${apps()}`;
  };

  const apply = (next: ProvidersState) => { st = next; noteProviders(next); render(); };
  const fail = (id: string, e: unknown) => { notes.set(id, { ok: false, text: why(e) }); render(); };

  const onSubmit = async (e: Event) => {
    const form = (e.target as HTMLElement).closest('form');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input')!;
    const value = input.value.trim();
    if (!value) { input.focus(); return; }
    try { me = await api.saveToken(value); track('github_connected', { from }); notes.set('gh', { ok: true, text: `Connected as ${me.login}. Reload to load your repos.` }); }
    catch (err) { notes.set('gh', { ok: false, text: why(err) }); }
    render();
  };

  const onClick = async (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-folders]')) { folders?.(); return; }
    if (t.closest('[data-cf-remove]')) {
      try { const next = await providers.removeCompat(); notes.set('compat', { ok: true, text: 'Removed from this computer.' }); apply(next); } catch (err) { fail('compat', err); }
      return;
    }
    if (t.closest('[data-ghlogin]')) {
      ghWaiting = true;
      notes.delete('gh');
      render();
      try {
        me = await signInWithGitHub(from, ({ code }) => { notes.set('gh', { ok: true, text: `Enter ${code} on the GitHub tab (it's copied).` }); render(); });
        notes.set('gh', { ok: true, text: `Connected as ${me.login}. Reload to load your repos.` });
      } catch (err) { notes.set('gh', { ok: false, text: why(err) }); }
      ghWaiting = false;
      render();
      return;
    }
    const rm = t.closest<HTMLElement>('[data-remove]');
    const hide = t.closest<HTMLElement>('[data-hide]');
    if (hide) {
      const on = hide.dataset.hide === '1';
      if (on === !!me?.hidePrivate) return;
      try { await api.setHidePrivate(on); if (on) shutRooms(); rebuild(); } catch (err) { notes.set('gh', { ok: false, text: why(err) }); render(); }
      return;
    }
    const sc = t.closest<HTMLElement>('[data-showcase]');
    if (sc) {
      const on = sc.dataset.showcase === '1';
      if (on === !!me?.showcase) return;
      try { await api.setShowcase(on); rebuild(); } catch (err) { notes.set('gh', { ok: false, text: why(err) }); render(); }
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
  // (While a token is being typed nothing is drawn again: it would be gone.)
  let asked = 0;
  const typing = () => !!(page.querySelector('input') as HTMLInputElement | null)?.value;
  const look = () => {
    const n = ++asked;
    looking = true;
    // (From another device, or by an older server, there is no answer: the rest is there.)
    providers.connections().catch(() => null).then((all) => { if (left || n !== asked) return; looking = false; links = all; if (st && !typing()) render(); });
  };
  look();
  const stopStudio = studio.onChange(() => { if (st && !typing()) render(); });
  // Private projects are hidden or shown, here or in another window: what was said of their sessions goes at once, and what is still on its way does not count.
  let turn = projects.turn;
  const stopListening = projects.on(() => {
    if (turn === projects.turn) return;
    turn = projects.turn;
    links = null;
    for (const hint of page.querySelectorAll('[data-count]')) hint.remove();
    if (st && !typing()) render();
    look();
  });
  void Promise.all([providers.state(), api.me().catch(() => null)]).then(([s, m]) => { me = m; apply(s); }, (err) => {
    if (!left) page.innerHTML = `<div class="st-empty">${esc(why(err))}</div>`;
  });
  return () => {
    left = true;
    stopStudio();
    stopListening();
    page.removeEventListener('submit', onSubmit);
    page.removeEventListener('click', onClick);
    page.removeEventListener('keydown', stopKeys);
  };
}
