// Whether a question that a saved run ended with was answered since, as the session itself tells it: the app's own file
// has what was said, in order. It is read here and nothing of it is kept or given out but the answer to that. A file that
// is not there, or does not have the question in the part that is looked at, says nothing (`null`), and nothing is not "yes".
import { createHash } from 'node:crypto';
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import { linesBack, READ } from './last-lines.ts';
import { sessionFiles } from './local-sessions.ts';

/** How much of the end of a file is looked at the first time. After that only what was added is read. */
const LOOK = 4_000_000;

/** What one line is about: somebody asked for something, or the app said something to them. */
interface Said { asked?: boolean; words?: string; at: number }
const wordsIn = (content: unknown): string => (typeof content === 'string' ? content
  : Array.isArray(content) ? content.flatMap((b) => (typeof b?.text === 'string' && /^(?:text|input_text|output_text|Text)$/.test(b.type ?? 'text') ? [b.text] : [])).join('\n') : '');
const when = (o: any) => { const at = Date.parse(o.timestamp ?? o.ts ?? ''); return Number.isNaN(at) ? 0 : at; };

const LINES: Record<string, (o: any) => Said | null> = {
  claude(o) {
    // What a helper, a tool or the app itself put in, a command of the app and a stop are not a request.
    if (o.isSidechain || o.isMeta || o.isCompactSummary) return null;
    const { content } = o.message ?? {}, words = wordsIn(content);
    if (o.type === 'assistant') return words ? { words, at: when(o) } : null;
    if (o.type !== 'user' || (Array.isArray(content) && content.some((b) => b?.type === 'tool_result')) || /^\s*(?:<(?:command|local-command|bash)-|\[Request interrupted)/.test(words)) return null;
    return words.trim() || Array.isArray(content) && content.length ? { asked: true, at: when(o) } : null;
  },
  codex({ type, payload: p, ...o }) {
    const at = when(o);
    if (type === 'event_msg') {
      if (p?.type === 'user_message') return { asked: true, at };
      if (p?.type === 'agent_message' && typeof p.message === 'string') return { words: p.message, at };
      if (p?.type === 'task_complete' && typeof p.last_agent_message === 'string') return { words: p.last_agent_message, at };
      if (p?.type === 'item_completed' && p.item?.type === 'UserMessage') return { asked: true, at };
      if (p?.type === 'item_completed' && p.item?.type === 'AgentMessage') return { words: wordsIn(p.item.content ?? p.item.text), at };
    }
    if (type !== 'response_item' || p?.type !== 'message') return null;
    if (p.role === 'assistant') return { words: wordsIn(p.content), at };
    // Codex adds messages of its own in this role. It says which they are, or they begin like this.
    const kinds = p.internal_chat_message_metadata_passthrough?.content_item_kinds;
    return p.role === 'user' && (Array.isArray(kinds) ? kinds.includes('user.text') : !/^\s*(?:<|# AGENTS\.md|$)/.test(wordsIn(p.content))) ? { asked: true, at } : null;
  },
  grok(o) {
    const words = wordsIn(o.content);
    return o.type === 'user' && !o.synthetic_reason ? { asked: true, at: when(o) } : o.type === 'assistant' && words ? { words, at: when(o) } : null;
  },
};

const LETTER = '\\p{L}\\p{M}\\p{N}';
const MARK = /^[^\p{L}\p{M}\p{N}]*question\s*[*_`]*\s*:/iu;
/** A passage that is quoted, by a sign at its start: what somebody said before. */
const QUOTED = /^(?:[^\p{L}\p{M}\p{N}]*\s)?>/u;
/** Lines that are fenced off, as an example or as what was said before. */
const FENCED = /^[ \t]*(`{3,}|~{3,})[^\n`]*\n(?:[^\n]*\n)*?[ \t]*\1[`~]*[ \t]*$/gm;
/** The lines that are said by whoever writes them, and quote nobody as a whole. */
const own = (words: string) => words.replace(FENCED, '').split('\n').filter((line) => !QUOTED.test(line));
/** The mark of a question in quotes or as code, right before what comes next: that shows a question, and asks none. */
const SHOWN = /["'`\u2018\u2019\u201c\u201d\u00ab\u00bb][*_]*question[^\p{L}\p{M}\p{N}]*:[^\p{L}\p{M}\p{N}]*$/iu;
/**
 * Whether what is between these two is in quotes: some were opened before it, and not closed. A single one can be an
 * apostrophe, so it has to come right before it, or open a word before it and be closed after it.
 */
const quoting = (before: string, after: string) => SHOWN.test(before) || ['"', '`'].some((q) => before.split(q).length % 2 === 0) || ['\u201c\u201d', '\u00ab\u00bb'].some(([a, b]) => before.lastIndexOf(a) > before.lastIndexOf(b))
  || /(?:^|[\s(])['\u2018][^\p{L}\p{M}\p{N}]*$/u.test(before)
  || (/(?:^|[^\p{L}\p{M}\p{N}'\u2019])['\u2018](?=\S)(?:(?!\S['\u2019](?![\p{L}\p{M}\p{N}])).)*$/u.test(before) && /\S['\u2019](?![\p{L}\p{M}\p{N}])/u.test(after));
/** What is told about a question asked before is not that question asked again. */
const RECALLED = /\b(?:asked|answer\w*|earlier|previous\w*|original)\b[^.!?]*$/i;
/** Where the mark of a question ends in this line, 0 when it has none, or one that is in quotes or code. */
function marked(line: string): number {
  const mark = MARK.exec(line)?.[0] ?? '';
  return /["'`\u2018\u2019\u201c\u201d\u00ab\u00bb]/.test(mark) ? 0 : mark.length;
}
/**
 * Tells words that ask this question. Agent Lab had its agents end with a line "QUESTION: …" and kept what came after it, so
 * it is asked by such a line, or by the same words, all of them, that are a question there too. "I checked which tests
 * passed" does not ask "Which test?", and "Decision: Ship it." does not ask "Ship it?". Neither does what is in quotes. A
 * question that was saved without its sign can only be told by being a sentence of its own. (No question saved: any such line.)
 */
function asker(question: string): (words: string) => boolean {
  const asked = question.normalize('NFKC').match(/[\p{L}\p{M}\p{N}]+/gu), open = /\?[^\p{L}\p{M}\p{N}]*$/u.test(question.normalize('NFKC'));
  if (!asked) return (words) => own(words).some((line) => marked(line) > 0);
  const same = new RegExp(`(?<![${LETTER}])${asked.join(`[^${LETTER}\\n]+`)}(?![${LETTER}])`, 'giu');
  return (words) => own(words.normalize('NFKC')).some((line) => [...line.matchAll(same)].some((m) => {
    const before = line.slice(0, m.index), after = line.slice(m.index + m[0].length);
    const asks = /^[^\p{L}\p{M}\p{N}]*\?/u.test(after), ends = asks || /^[^\p{L}\p{M}\p{N},]*(?:[.!:;\u2014\u3002]|$)/u.test(after), mark = marked(line);
    // Right after the mark it is asked, whatever else is said about it then.
    if (mark && !/[\p{L}\p{M}\p{N}]/u.test(before.slice(mark))) return ends;
    if (quoting(before, after) || RECALLED.test(before)) return false;
    return open ? asks && /(?:^|[.!?:;,)\u2014\u3002])[^\p{L}\p{M}\p{N}]*$/u.test(before) : ends && /(?:^|[.!?;)\u3002])[^\p{L}\p{M}\p{N},:]*$/u.test(before);
  }));
}

/** What is known of one file: `found` the question, `after` somebody asked for something after it (or at all, while it is not found), and `at`, when anything was last said in it, by its own clock. */
interface Look { size: number; mtime: number; read: number; mark: string; found: boolean; after: boolean; at: number }
const looks = new Map<string, Look>();
/** Tells whether what was read is still what the file has there: the apps add to these files, and one that was written anew is read anew. */
function markAt(file: string, end: number): string {
  const part = Buffer.alloc(Math.min(end, 512)), fd = openSync(file, READ);
  try { readSync(fd, part, 0, part.length, end - part.length); } finally { closeSync(fd); }
  return createHash('sha256').update(part).digest('hex');
}
function look(file: string, app: string, question: string): Look {
  const key = `${file}\n${question}`, old = looks.get(key), { size, mtimeMs: mtime } = statSync(file);
  if (old && old.size === size && old.mtime === mtime) return old;
  const known: Look = old && old.read <= size && old.mark === markAt(file, old.read) ? old : { size: 0, mtime: 0, read: 0, mark: '', found: false, after: false, at: 0 };
  const asks = asker(question);
  let found = false, after = false, tail: number | null = null, { at } = known;
  for (const line of linesBack(file, Math.max(known.read, size - LOOK))) {
    // A line that is still being written is read again next time.
    tail ??= Buffer.byteLength(line);
    let said: Said | null = null;
    try { said = line ? LINES[app](JSON.parse(line)) : null; } catch { /* Not a whole line, or not one like the others. */ }
    if (!said) continue;
    at = Math.max(at, said.at);
    if (said.words && asks(said.words)) { found = true; break; }
    if (said.asked) after = true;
  }
  const read = Math.max(known.read, size - (tail ?? 0)), now: Look = { size, mtime, read, mark: markAt(file, read), found: found || known.found, after: found ? after : after || known.after, at };
  if (looks.size > 300) looks.clear();
  looks.set(key, now);
  return now;
}

/** `answered`: somebody went on after the question (true), or nobody did (false). `null`: that is not to be seen. `at`: when anything was last said in the session, 0 when it does not say. */
export function sinceQuestion(app: string, id: string, began: string, question: unknown): { answered: boolean | null; at: number } {
  const asked = typeof question === 'string' ? question : '';
  let after = false, at = 0;
  if (LINES[app]) for (const file of sessionFiles(app, id, began)) {
    let seen: Look;
    // One that is gone or cannot be read says nothing.
    try { seen = look(file, app, asked); } catch { continue; }
    at = Math.max(at, seen.at);
    if (seen.found) return { answered: after || seen.after, at };
    after ||= seen.after;
  }
  return { answered: null, at };
}
