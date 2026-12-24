// Where xAI's Grok Build keeps its login and its sessions.
import { homedir } from 'node:os';
import { join } from 'node:path';

export const grokHome = () => process.env.GROK_HOME || join(homedir(), '.grok');
