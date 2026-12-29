// What a reader says of the sessions of one app on this computer, and what can be done with one. Every app has a file of
// its own (local-sessions-<app>.ts reads, control-<app>.ts acts); local-sessions.ts puts them together.

import type { Done, Said } from '../shared/bot.ts';
export type { Done, Said };

/** A turn that has not written anything for this long was cut off. */
export const SILENT = 30 * 60_000;
export const DAY = 86_400_000;
/** Whether a number is a time. A date cannot be made of every number, and trying to fails: one odd row would cost a reader all the others. */
export const isTime = (at: unknown): at is number => typeof at === 'number' && Math.abs(at) <= 8.64e15;

/** The words by which apps say that a turn was stopped: "cancelled", "user_canceled", "interrupted", "aborted". */
export const STOPPED = /(?:cancell?ed|interrupted|aborted)$/i;

/** One session of an app, as its own files or its own command say it is now. */
export interface SeenSession {
  /** Its id in that app. Letters, digits, "_" and "-", 8 to 64 of them. */
  id: string;
  /** The folder it works in: a full path. */
  dir: string;
  /** What the city calls the app ("Cursor", "Codex desktop"). */
  label: string;
  /** Its own title. It can be made of what somebody asked, so it never reaches the page: the bot finds a session by it. */
  title: string;
  model: string | null;
  status: 'running' | 'waiting' | 'queued' | 'idle' | 'failed';
  /** It counts as over only because it has written nothing for so long, or because its app does not say how it stands: there may be a question on its screen. */
  unended?: true;
  /**
   * It did not finish. Its app says that somebody stopped its last turn, and then that end is certain. Or, with `unended`, the turn was at work
   * or asked you something when it went silent or its app was closed. (Not where its app merely says too little: that one most likely did finish.)
   */
  cut?: true;
  /** It is open nowhere now, as its app or the programs that run tell: what it asked last (its hook can have said so) nobody can answer any more. */
  shut?: true;
  /** Its latest step while it works, in one of the sentences of shared/steps.ts. */
  doing?: string;
  startedAt: string;
  updatedAt: number;
  /** A link that opens exactly this session in its own app. Only one that the app's own code is known to take. */
  href?: string | null;
  /** Every process it is open in, where its app says so and there is more than one. */
  pids?: number[];
}
/**
 * The sessions of one app that are open now or were used since `after`. [] when the app was never here.
 * It throws when its store is there and cannot be read this time: "none" and "not known" are two answers.
 */
export type Reader = (after: number) => Promise<SeenSession[]>;

/** The last messages of one session, the oldest first. [] when there are none, or it is not there. */
export type Words = (id: string, limit: number) => Promise<Said[]>;

/**
 * Why something is not to be done any more, or '': it was stopped, or private projects were hidden. Getting to an app can take
 * seconds, so a control asks this again after every wait, directly before the app would hear of it, and says it when it is so.
 */
export type Off = () => string;
/** What can be done with the sessions of one app. What is missing here cannot be done with it from outside. */
export interface Control {
  /**
   * Say something in an existing session, as you would in the app itself. Never in one that waits for an approval. `once`: the
   * number of this one order, the same when it is given again, for an app that can tell by it that it has it already.
   */
  send?(session: SeenSession, text: string, once?: string, off?: Off): Promise<Done>;
  /** Stop the turn that is going on. The session stays. */
  stop?(session: SeenSession, off?: Off): Promise<Done>;
  /** Begin a new session in a folder. `id`: the new session, when the app says it at once. */
  start?(dir: string, text: string, once?: string, off?: Off): Promise<Done & { id?: string }>;
}
