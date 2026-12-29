// The other agents whose own stores say how their sessions stand. In a terminal the list of processes finds any agent by its
// name; this adds the real id, the title, whether a turn is going on or waits for you, and the step.
// Not here: Amp (its threads are kept by its maker), Windsurf's Cascade (encrypted on disk), and what would be a guess:
// Mistral Vibe, and the earlier engine of Kiro's command.
import type { Reader, Words } from './session-types.ts';
import { droidRead, droidSessions, droidWords, kimiRead, kimiSessions, kimiWords, kiroRead, kiroSessions, kiroWords, qwenRead, qwenSessions, qwenWords, type ReadEach } from './local-sessions-more-files.ts';
import { clineSessions, clineWords, crushSessions, crushWords, gooseSessions, gooseWords, zedSessions, zedWords } from './local-sessions-more-stores.ts';

export { clineSessions, clineWords, crushSessions, crushWords, droidSessions, droidWords, gooseSessions, gooseWords, kimiSessions, kimiWords, kiroSessions, kiroWords, qwenSessions, qwenWords, zedSessions, zedWords };

export interface MoreApp {
  /** The first half of a session's id in the city: "<app>:<its id there>". */
  app: 'zed' | 'cline' | 'goose' | 'droid' | 'qwen' | 'crush' | 'kimi' | 'kiro';
  label: string;
  sessions: Reader;
  /** The same with the ones that are there and could not be read. */
  read?: ReadEach;
  words: Words;
}
export const MORE: MoreApp[] = [
  { app: 'zed', label: 'Zed', sessions: zedSessions, words: zedWords },
  { app: 'cline', label: 'Cline', sessions: clineSessions, words: clineWords },
  { app: 'goose', label: 'Goose', sessions: gooseSessions, words: gooseWords },
  { app: 'kiro', label: 'Kiro', sessions: kiroSessions, read: kiroRead, words: kiroWords },
  { app: 'droid', label: 'Droid', sessions: droidSessions, read: droidRead, words: droidWords },
  { app: 'qwen', label: 'Qwen Code', sessions: qwenSessions, read: qwenRead, words: qwenWords },
  { app: 'crush', label: 'Crush', sessions: crushSessions, words: crushWords },
  { app: 'kimi', label: 'Kimi Code', sessions: kimiSessions, read: kimiRead, words: kimiWords },
];
