// Brings something up in Operations itself, signed in: a page of it in your browser, by a link that works once, the way `studio open`
// does it, or its Mac app where nothing more than that is wanted. The link never reaches a page of the city.
import { execFile } from 'node:child_process';
import type { StudioPlace } from '../shared/studio.ts';
import { ask, SAY, type Address } from './studio-engine.ts';
import { idOf, isRow } from './studio-words.ts';

const APPS = { ops: 'Operations', mail: 'Project mail' } as const;
/** Runs `open` with this. False when it could not. */
export type Open = (args: string[]) => Promise<boolean>;
export const openOnMac: Open = (args) => new Promise((ok) => { if (process.platform !== 'darwin') { ok(false); return; } execFile('/usr/bin/open', args, { timeout: 10_000 }, (e) => ok(!e)); });

/** The address of a page there. What is no id, or no page that is known, leads to the first one. */
export function pathOf(place: unknown, app: unknown): string {
  const p = isRow(place) ? place as StudioPlace : {}, [business, work, asked] = [p.business, p.work, p.ask].map((x) => { const id = idOf(x); return id && encodeURIComponent(id); });
  if (work) return `/?work=${work}`;
  if (asked) return `/?ask=${asked}`;
  if (p.page === 'replies') return `/mail/replies${business ? `?from=${business}` : ''}`;
  return business ? `/p/${business}` : app === 'mail' || p.page === 'mail' ? '/mail' : '/';
}
/** `still`: whether it may still come up. Private projects can be hidden while Operations is asked, and then nobody wants to see it. */
export async function openThere(at: Address, place: unknown, app: unknown, open: Open, still: () => boolean): Promise<{ ok: boolean; say: string }> {
  const path = pathOf(place, app), own = path === '/' ? APPS.ops : path === '/mail' ? APPS.mail : null;
  if (own && await open(['-a', own])) return { ok: true, say: `${own} is open.` };
  const got = await ask(at, '/api/ticket', {}, undefined, still), ticket = got.ok && typeof got.body.ticket === 'string' && /^[\w-]{10,200}$/.test(got.body.ticket) ? got.body.ticket : '';
  if (!ticket) return { ok: false, say: got.ok ? SAY.no : SAY[got.why] };
  if (!still()) return { ok: false, say: 'That was left.' };
  return await open([`http://127.0.0.1:${at.port}/enter?ticket=${ticket}&to=${encodeURIComponent(path)}`]) ? { ok: true, say: 'It is open in your browser.' } : { ok: false, say: 'Operations could not be opened from here.' };
}
