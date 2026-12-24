// What the board decided in earlier versions. The board is not convened any more: its saved decisions are only read, and
// of each only what was decided and when. The question and what was said about it stay in the file.
import { join } from 'node:path';
import type { BoardDecision } from '../shared/types.ts';
import { PATHS, readJson } from './config.ts';
import { hidingPrivate } from './github.ts';

const words = (text: string) => text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
const QUOTES = '"\'\u2018\u2019\u201c\u201d\u00ab\u00bb\u300c\u300d\u300e\u300f', LETTER = '\\p{L}\\p{M}\\p{N}';
/** What comes before a question that is named: "You asked", "Question", "Regarding", "whether to". */
const NAMED = /(?:^|[^\p{L}\p{M}\p{N}])(?:asked(?: us)?(?: about| if| whether(?: to)?)?|question(?: is| was)?|re\s*:|regarding|concerning|whether(?: to)?)[^\p{L}\p{M}\p{N}]*$/u;
/** "Question" or "asked", and then a colon, or words that end in a question mark. (Letters are told by what they are, so that "**Question:**" and "__question__ :" are the same.) */
const TOLD = /(?<![\p{L}\p{M}\p{N}])(?:asked|questions?)(?![\p{L}\p{M}\p{N}])(?:[^\p{L}\p{M}\p{N}]+(?:us|was|is|about|if|whether|\p{N}+)(?![\p{L}\p{M}\p{N}]))*(?:[^\p{L}\p{M}\p{N}\n]*:|[^.!?]*\?)/u;
/** Between two words of a sentence: spaces, commas, emphasis, quotes, "#", "&", "/", or a point or hyphen right between them ("1.5"). Any other mark sets off what follows. */
const GOES_ON = new RegExp(`^(?:[\\s,*_\`~#&/${QUOTES}]*|[.-])$`);
const NTH = '\\p{N}+\\p{L}?', ONE = `(?:${NTH}|\\p{L}|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)(?![${LETTER}])`;
const GAP = `[^${LETTER}]`, ON = `(?:[\\s,*_\`~#&/${QUOTES}]+|[.-])`;
/** What a question is numbered with: "1", "No. 1", "1 of 2", "1/2", "1 and 2", "II", "two". */
const NUMBERS = `(?:(?:no|nr|number)(?:${GAP}+|(?=\\p{N})))?${ONE}(?:${ON}(?:(?:out${ON})?of${ON}|and${ON})?${ONE})*`;
/** A line that starts with the word, whatever marks and number are before it: what is before, the word, and what is behind it. */
const STARTS = new RegExp(`^(${GAP}*(?:${NTH}${GAP}+)*(?:\\p{N}+(?=q))?)(?:(?:the|your|our)${GAP}+)?(questions?|q)(?![\\p{L}\\p{M}])(.*)$`, 'isu');
const NUMBERED = new RegExp(`^(${GAP}*(?:of${GAP}+)?)(${NUMBERS})(.*)$`, 'isu');
/** In brackets behind the word: more of its number ("of 2"), and no aside ("the price", "2 people"). */
const COUNTS = new RegExp(`^${GAP}*(?:(?:(?:out${GAP}+)?of|and)${GAP}+)?${NUMBERS}(?!${ON}[${LETTER}])`, 'iu');
const BRACKETS = /[([\u00ab\u201c\u300c\u300e]([^()[\]\u00ab\u00bb\u201c\u201d\u300c-\u300f]*)[)\]\u00bb\u201d\u300d\u300f]|"([^"]*)"/g;
/** A word that goes on with a sentence about "Question 1": a verb that fits it ("is", "goes", "waited", "will"), or a word that joins. */
const READS_ON = /^(?:\p{L}*s|\p{L}+ed|are|were|have|had|do|go|went|got|came|will|would|can|could|may|might|must|shall|should|and|or|but|of|on|in|for|from|to|about|at|by|with|that|which|we|you|i|still|also|now|then|not|never|only)$/u;

/** Where a line ends, in the text or by a tag. */
const LINES = /[\n\v\f\r\u0085\u2028\u2029]|<\/?(?:br|p|div|h[1-6]|li|t[rdh])\b[^<>]*>/i;
/** The line with its tags as marks, and without brackets and quotes: what they hold is part of the label, or an aside that says nothing here. */
function unwrapped(line: string): string {
  let said = line.replace(/<\/?[a-z][^<>]*>/gi, '*');
  // (From the inside out, as far as anybody nests them.)
  for (let i = 0; i < 3; i++) {
    const word = said.search(/(?<![\p{L}\p{M}])q(?:uestions?)?(?![\p{L}\p{M}])/iu);
    said = said.replace(BRACKETS, (all: string, a: string | undefined, b: string | undefined, at: number) => {
      const inside = a ?? b ?? '', before = at + all.length <= word;
      return (before ? !/^[([]/.test(all) : at < word || COUNTS.test(inside)) ? ` ${inside} ` : ' ';
    });
  }
  return said;
}

/**
 * Whether a line is a label or a heading that a question follows, there or below it. It is read from its start: the marks
 * before it, the word, what it is numbered with, and then what is behind that. Nothing more, or a mark that sets off what
 * follows, makes it a label. So does a text that starts anew: with a capital, or behind a heading or bold words with
 * anything that does not read on as a sentence. "Question 1 is settled" does, and "Q3" is a quarter.
 */
function isLabel(line: string): boolean {
  const said = unwrapped(line), [, before, word, behind] = STARTS.exec(said) ?? [];
  if (!word) return false;
  const q = word.length === 1, bold = /[*_`~](?=\S)/.test(`${before}q`);
  const label = (rest: string, number = '') => {
    const next = /[\p{L}\p{M}\p{N}]+/u.exec(rest);
    if (!next) return true;
    const gap = rest.slice(0, next.index), [first] = next;
    if (!GOES_ON.test(gap)) {
      // ("... the / question. Next we ..." is the end of a sentence that began in the line before.)
      return !!number || q || word[0] === 'Q' || !/^[\s.!*_`~]+$/.test(gap);
    }
    if (gap.includes(',')) return false;
    // The bold words end right here. And in capitals throughout, one says nothing.
    const over = bold && /^[*_`~]|[*_`~]\s/.test(gap), loud = first.length > 1 && first === first.toUpperCase() && word === word.toUpperCase();
    const anew = /^\p{Lu}/u.test(first) && !loud, counted = /\p{N}|\p{L}{2}/u.test(number);
    // "Question the price", "Question a price before ...": to question is a verb too.
    if (!counted && !over) return false;
    if (anew || !number) return anew;
    return (over || loud || /[*_`~]/.test(gap) || before.includes('#') || (bold && /[*_`~]\s*$/.test(said))) && !READS_ON.test(first.toLowerCase());
  };
  const [, gap = '', number = '', rest = ''] = NUMBERED.exec(behind) ?? [], digits = /\p{N}/u.test(number);
  // A quarter is one of four right behind the letter, or has a year. "Q1 of 2" counts questions, and "Q & A" is no number.
  const quarter = /(?<!\p{N})(?:19|20)\p{N}{2}(?!\p{N})/u.test(number) || (!gap && /^[1-4](?!\p{N})/u.test(number) && !/of/i.test(number));
  if (number && (gap || digits) && (!q || (digits && !quarter)) && label(rest, number)) return true;
  return !/^[\p{L}\p{M}\p{N}]/u.test(behind) && label(behind);
}
/** A word that can stand over a question or an answer, and its number: "Q1", "Question 1", "A1", "Answer 1", "Answer", "A". */
const PAIRED = new RegExp(`(?<![${LETTER}])(q(?:uestions?)?|ans(?:wers?)?|a)(?![\\p{L}\\p{M}+])([\\s#([]*(\\p{N}+))?`, 'giu');
/** Only marks and a list number are before it, so it starts its line. */
const FIRST = new RegExp(`^${GAP}*(?:${NTH}${GAP}+)*$`, 'u');
/** Within a line: a sentence, a cell, a dash, bold words or "Q1/" ends right before it. */
const ENDED = /(?:[.!?;|*_`~\u2013\u2014]|\s-|q\p{N}+\s*[/&])\s*$/iu;
/** An "A" that is no answer: "Q&A", "plan A". */
const NAMES = new RegExp(`(?<![${LETTER}])(?:q|q and|series|plan|option|round|phase|team|group|version)[\\s&/]*$`, 'iu');
/** Right behind a label, this answers: "yes", "no.", "to Q1", and a number behind one in bold. */
const ANSWERS = new RegExp(`^(?:[*_\`~]+\\s*\\p{N}|${GAP}*(?:yes(?![${LETTER}])|no\\s*(?:[.,;:!]|$)|(?:to|for)\\s+q(?:uestion)?\\s*\\p{N}))`, 'iu');
/** The second of a list with letters, and the mark it has: "B.", "B)". */
const SECOND = new RegExp(`(?:^|[^${LETTER}\\s(])\\s*b[*_\`~]*\\s*([.:)]|$)`, 'giu');
/**
 * "Q1 deploy raven A1 wait until tomorrow": both labels in one sentence, with the same number, both bare or both in
 * brackets, and words right behind each. Not "Q4: print A4 flyers", and not where a word joins the "A4" to what is before it ("on A4 paper").
 */
const BOTH = new RegExp(`(?:^|[.!?]\\s)${GAP}*(?:${NTH}${GAP}+)*([([]?)q(\\p{N}+)[)\\]]?\\s+[${LETTER}][^.:;]*\\s(?<!(?<![${LETTER}])(?:on|in|with|for|to|of|and|or|the|our|an?)\\s+)\\1a\\2[)\\]]?\\s+[${LETTER}]`, 'iu');

/**
 * Whether it is a record of questions and answers. There "Q1" is no quarter: it has an "A1" to it, or behind it comes an
 * answer without a number of its own. An answer is told by the same rule as "Question" is (isLabel).
 */
function isAnswered(lines: string[]): boolean {
  if (lines.some((line) => BOTH.test(line))) return true;
  const labels: { asks: boolean; number?: string; any: boolean }[] = [], listed = new Set(lines.flatMap((line) => [...line.matchAll(SECOND)].map((b) => b[1])));
  for (const line of lines.map((l) => l.replace(/<\/?[a-z][^<>]*>/gi, '*'))) for (const m of line.matchAll(PAIRED)) {
    const [all, word, behindWord = '', number] = m, before = line.slice(0, m.index), behind = line.slice(m.index + all.length);
    const asks = /^q/i.test(word), first = FIRST.test(before), letter = !asks && word.length === 1;
    // It starts its line or a part of it, or it has a colon or (numbered) a text with a capital, a "yes" or a "no" right behind it.
    if (!first && !ENDED.test(before) && !/^[^\p{L}\p{M}\p{N}:=]{0,3}[:=]/u.test(behind) && !(number && /^[)\]]?\s+(?:[^\p{L}\p{M}\p{N}\s]+\s+)?(?:\p{Lu}|(?:yes|no)(?![\p{L}\p{M}\p{N}]))/u.test(behind))) continue;
    if (letter && !number && (NAMES.test(before) || listed.has(/[^\s*_`~]/.exec(behind)?.[0] ?? ''))) continue;
    // "A1" at the start of a line is as good as a heading. "A 1 week test" is not.
    const marks = `${/[*_`~#]*$/.exec(before)![0]}${first && letter && /^\p{N}/u.test(behindWord) ? '#' : ''}`;
    if (asks ? !number : !isLabel(`${marks}Question${behindWord}${behind}`) && !ANSWERS.test(behind)) continue;
    labels.push({ asks, number, any: !letter || !number });
  }
  return labels.some((a, i) => !a.asks && labels.some((q, at) => q.asks && (q.number === a.number || (a.any && at < i))));
}
/**
 * Whether an outcome has the question in it. When its model did not answer, the board closed with a sentence made of the
 * question ("Let's test the smallest version of "…" this week, …"), and that was saved as what it decided.
 */
export function repeatsQuestion(resolution: string, question: unknown): boolean {
  const text = resolution.normalize('NFKC').toLowerCase(), said = words(resolution), run = said.join(' ');
  if (/\blet ?s test the smallest version of\b.*\bthis week measure one clear metric and revisit next meeting\b/.test(run)) return true;
  if (new RegExp(`smallest\\s+version\\s+of\\s*[${QUOTES}]`).test(text)) return true;
  // It says that a question follows: that is so whatever the record has as its question.
  const lines = resolution.normalize('NFKC').split(LINES);
  if (TOLD.test(text) || lines.some(isLabel) || isAnswered(lines)) return true;
  const asked = typeof question === 'string' ? words(question) : [], whole = asked.join('');
  // A record that lost its question: anything that asks could be it.
  if (!whole) return text.includes('?');
  if (said.join('') === whole) return true;
  // Word for word, however it is spaced.
  if (asked.length >= 4 || (whole.length >= 8 && /[^\u0000-\u024f]/.test(whole))) return said.join('').includes(whole);
  // A question of a few words ("Ship it?") is part of many a decision ("We ship it on Friday."). It is repeated where it is
  // asked, quoted or named, or stands as a sentence by itself.
  for (const m of text.matchAll(new RegExp(`(?<![${LETTER}])${asked.join(`[^${LETTER}]*`)}(?![${LETTER}])`, 'gu'))) {
    const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
    const quoted = new RegExp(`[${QUOTES}][^${LETTER}]*$`, 'u').test(before) && new RegExp(`^[^${LETTER}]*[${QUOTES}]`, 'u').test(after);
    const starts = new RegExp(`(?:^|[.!?:;\\n\\u3002\\u2014])[^${LETTER},]*$`, 'u').test(before), ends = new RegExp(`^[^${LETTER},]*(?:$|[.!:;\\n\\u3002\\u2014]|\\s[-\u2013]\\s)`, 'u').test(after);
    if (quoted || new RegExp(`^[^${LETTER}]*\\?`, 'u').test(after) || NAMED.test(before) || (starts && ends)) return true;
  }
  return false;
}

/** One saved decision in the fields that are for showing. One without an outcome is not a decision, and one that repeats its question is not shown. */
export function savedDecision(saved: unknown, i = 0): BoardDecision | null {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>;
  const resolution = typeof s.resolution === 'string' ? s.resolution.trim() : '';
  if (!resolution || repeatsQuestion(resolution, s.question)) return null;
  const at = typeof s.createdAt === 'string' ? Date.parse(s.createdAt) : NaN;
  return { id: typeof s.id === 'string' && /^[\w-]{1,64}$/.test(s.id) ? s.id : `saved-${i}`, resolution, createdAt: Number.isNaN(at) ? null : new Date(at).toISOString() };
}

/** None while private repos are hidden, for the public ones as well: it was all said on this computer. */
export function listDecisions(repo: string): BoardDecision[] {
  if (hidingPrivate()) return [];
  const saved = readJson<unknown>(join(PATHS.boardroom, `${repo.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`), []);
  return (Array.isArray(saved) ? saved : []).flatMap((s, i) => savedDecision(s, i) ?? []);
}
