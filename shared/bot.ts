// The talk with the bot in the corner, as the server keeps it and the page draws it.
import type { StudioLine, StudioPlace, StudioState } from './studio.ts';

/**
 * A thread it speaks of. How that stands is drawn from the page's own list, by this key (workKey in work.ts), so it is
 * never older than the city around it. Its title is here and nowhere else in the page: you asked for it.
 */
export interface BotThread { key: string; title: string }
/** Something that was done, or could not be, in one sentence. `text`: what was sent, word for word. `unsure`: nobody can say whether it was. */
export interface BotDid { ok: boolean; say: string; text?: string; unsure?: true }
/** Something it does only when you press `yes`. The orders stay on the server: the page has no more than their number. */
export interface BotAsk { id: string; yes: string; no: string; text?: string }

/** What was said in a thread. Read for the bot, when you ask it about that thread. */
export interface Said { from: 'you' | 'agent'; text: string; at: string | null }
/** How something that was asked of another app went, in one plain sentence. `unsure`: it may have been done. The app did not say so in time, or was gone by then. `text`: what it was told, where that is not word for word what you typed. */
export interface Done { ok: boolean; say: string; unsure?: true; text?: string }

/** One thing of Operations, by its key in the page's own list ("work t_1", "ask a_9"), so how it stands is never older than the city around it. */
export interface OpsRow { key: string; title: string; state?: StudioState }
/** What Operations gave with an answer. */
export interface BotOps {
  /** The line it said there, and what was in view then: a button goes back with both. */
  line?: string;
  place?: StudioPlace;
  /** What it does only when you press it. They end when something else is said, and when OpenWorld is closed. */
  buttons?: StudioLine['buttons'];
  /** Not all of it is shown here, so a yes is none to it: whoever says that has not read the rest. */
  there?: true;
  rows?: OpsRow[];
  /** Where it takes you: the window that asked goes there. */
  open?: StudioPlace;
}

export interface BotLine {
  id: string;
  from: 'you' | 'bot';
  at: string;
  text: string;
  threads?: BotThread[];
  /** Whether it is a guess which thread was meant: an AI spoke of it, and "it" was that one. False: you said yes to it. */
  guess?: boolean;
  did?: BotDid[];
  ask?: BotAsk;
  /** Of an answer: the number of the message it is to. */
  to?: string;
  /** Answers you can pick instead of typing one. */
  replies?: string[];
  /** It asked which one is meant. What is picked goes back with the number of this line, and is that one, whatever its name says. */
  which?: true;
  /** What the window that asked does itself, once: go to this thread in its own app, and tell the city each of these ("make it night"). */
  open?: string;
  city?: string[];
  /** The AI app that thought about it, or Operations. None when plain code knew the answer. */
  by?: string;
  ops?: BotOps;
}
/** An answer as it arrives. */
export interface BotReply { line: BotLine }
/** How the step begins that is shown while something is about to go out and can still be taken back. The page goes by it as well: see isHalt in conversation.ts. */
export const STOPPABLE = 'You can still press Stop.';
/** What the page gets while an answer is made: one of these per line. */
export type BotNews = { you: BotLine } | { step: string } | { reply: BotReply } | { error: string; /** Nothing came of it because it is at work on something else. */ busy?: true; /** Private projects are hidden there. */ hidden?: true };

export interface BotState {
  lines: BotLine[];
  /** What it is doing now, if anything, and for which message (or which question that waited for a yes). */
  busy: string | null;
  id?: string;
  /** Private projects are hidden: it sees no threads, and says nothing of what was said before. */
  hidden: boolean;
}
/** The same words, however they were typed or heard. */
export const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The words with which Operations takes a yes for a press on the one button it offers. ("Ok, thanks" and "sure" are none.) */
export const PRESSES = /^[^\p{L}\p{N}]*(?:(?:ok|okay|u[mh]+)[\s,]+)?(?:(?:yes|yep|yeah|yup)[\s,.!]*)*(?:yes|yep|yeah|yup|do it|do that|go ahead|go for it|confirm(?:ed)?|approve it)(?:[\s,]+(?:please|thanks|thank you))?[\s.!]*$/iu;
const AGREEING = /^[^\p{L}\p{N}]*(?:(?:u[mh]+|ok(?:ay)?|yes|yep|yeah|yup|sure|please|thanks|thank you|do it|do that|go ahead|go for it|go on|send it|confirm(?:ed)?|approve(?: it)?)(?![\p{L}\p{N}])[^\p{L}\p{N}]*){1,8}$/iu;
/** A clear yes: one of these sentences, and nothing else. (None that can mean "leave it", or can be meant the other way round: "don't worry about it", "it's fine", "great", "yeah, right".) */
const SURE = '(?:yes|yep|yeah|yup|ok|okay|sure)', THUMBS = '👍👌✅🙏💯';
const CLEARLY = new RegExp(`^(?:${SURE}(?: (?:yes|please|thanks|thank you))?|thanks|thank you|(?:${SURE} )?(?:please )?(?:go|go on|go ahead|do it|send it|continue|carry on)(?: (?:now|please|thanks|thank you))?|(?:${SURE} )?(?:(?:looks|sounds) (?:good|right)|(?:it is|that is|it s|that s) (?:right|correct)))$`);
/** A thumb is a thumb, whatever the color of its skin and however it is drawn. */
const anySkin = (text: string) => text.replace(/[\u{1f3fb}-\u{1f3ff}\ufe0e\ufe0f]/gu, '');
export const isYes = (said: string) => { const text = anySkin(said); return text.length < 60 && !new RegExp(`[^\\p{L}\\p{N}\\s.,!'’${THUMBS}]|\\.\\.`, 'u').test(text) && (CLEARLY.test(plain(text)) || new RegExp(`^[\\s${THUMBS}]+$`, 'u').test(text)); };
/** Whatever else says yes to something without saying to what. (Nothing is ever done because of these. They are only held back when nobody can tell what they are an answer to, so there can be many of them.) */
const GOOD = '(?:good|great|fine|nice|cool|awesome|excellent|perfect|lovely|right|correct|true|ok|okay|alright|all right)', SAYS_SO = new RegExp(`^(?:(?:oh|and|well|yes|yep|yeah|yup|sure|${GOOD}) )*(?:${[
  `(?:all )?${GOOD}`, 'y', 'ya', 'yea', 'aye', 'k', 'kk', 'y(?:e+s+|e+a+h+|e+p+|u+p+)', 'absolutely', 'definitely', 'certainly', 'totally', 'of course', 'for sure', 'exactly', 'indeed', 'deal', 'agreed', 'approved', 'accepted', 'proceed', 'continue', 'carry on',
  'please do', 'by all means', 'be my guest', 'no (?:problem|objections?)', '(?:i|we) (?:do|agree|approve|confirm|accept)', '(?:i|we) (?:say|vote) yes', 'good (?:idea|call|plan|to go)', 'let(?: us|s| s) (?:do (?:it|that|this)|go)',
  'go', 'go (?:on|ahead|for it)', 'do (?:it|that|this|so)', 'make it so', '(?:ship|send|approve|confirm|run|start) (?:it|that|this)', '(?:(?:it|that|this) )?(?:would )?works?(?: for (?:me|us))?',
  `(?:(?:it|that|this|all|everything) )?(?:sounds|looks|seems|feels|is|s) (?:all |very |really |just )?${GOOD}(?: (?:to|with|by|for) (?:me|us))?`, 'ja', 'jo', 'oui', 's[i\u00ed]', 'sim', 'da', '\u0434\u0430', 'hai', '\u306f\u3044', '\u662f', '\u597d',
].join('|')})(?: (?:please|then|now|thanks|thank you))*$`);
/** Nothing but signs, and none of them a no or a question. */
const NODS = /^(?!.*[👎❌🚫🛑✋⛔🙅🤔❓❔?])(?=.*\p{Extended_Pictographic})[^\p{L}\p{N}]+$/su;
/** Nothing but words that agree. They say nothing without what they are an answer to. */
export const agrees = (said: string) => { const text = anySkin(said); return PRESSES.test(text) || AGREEING.test(text) || isYes(text) || NODS.test(text) || !text.includes('?') && SAYS_SO.test(plain(text)); };
/** What a longer one begins with, and what comes after a yes that is only one to a part. */
const AND_MORE = new RegExp(`^[^\\p{L}\\p{N}]*(?:(?:oh|and|well|u[mh]+|please|thanks|thank you|${GOOD})[^\\p{L}\\p{N}]+)*(?!yes\\s*(?:or|/)\\s*no(?![\\p{L}\\p{N}]))(?:yes|yep|yeah|yup|sure|go ahead|go for it|do it|do that)(?![\\p{L}\\p{N}])`, 'iu');
const IN_PART = /(?<![\p{L}\p{N}])(?:but|only|except|unless|if|for|as long as)(?![\p{L}\p{N}])/iu;
/** The same, also with more words after it: "yes, all of them", "ok, but only for the shop". Those say to what as little as a yes does. */
export const saysYes = (said: string) => agrees(said) || AND_MORE.test(said) || agrees(said.split(IN_PART, 1)[0]);
/** The longest message it takes. */
export const BOT_MAX = 8000;
/** Words as they are typed into a terminal: a line break would send what is before it, and a control character is a key. */
export const oneLine = (text: string) => text.replace(/\s*[\u0000-\u001f\u007f-\u009f\u2028\u2029][\s\u0000-\u001f\u007f-\u009f\u2028\u2029]*/g, ' ').trim();
