// What a spoken sentence means to the city. It knows the names it is handed (your projects, your agents) and
// nothing else, so it can be tested without a city. A sentence it has no rule for is not a command.

export type Intent =
  | { do: 'view'; to: 'map' | 'street' }
  | { do: 'go'; project: string; inside: boolean }
  | { do: 'home' }
  | { do: 'chairman' }
  | { do: 'outside' }
  | { do: 'time'; to: 'real' | 'morning' | 'midday' | 'evening' | 'night' }
  | { do: 'weather'; to: 'live' | 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow' | 'fog' | 'dust' }
  | { do: 'open'; what: 'settings' | 'activity' | 'directory' | 'agents' | 'map' }
  | { do: 'close' }
  | { do: 'look'; to: 'toy' | 'smooth' | 'animated' | 'pixel' }
  | { do: 'theme'; to: 'light' | 'dark' }
  | { do: 'sound'; to: 'mute' | 'unmute' | 'up' | 'down' }
  | { do: 'ride'; to: 'foot' | 'skate' | 'bike' | 'jeep' | 'plane' | 'kayak' | 'boat' | 'shuttle' }
  | { do: 'watch'; agent: string }
  /** Words for the bot, or for an agent through it (null: no project was named). */
  | { do: 'ask'; project: string | null }
  | { do: 'quiet' }
  | { do: 'deaf' }
  | { do: 'help' };

export interface Known {
  /** Project names, as their buildings are called. */
  projects: string[];
  agents: { id: string; title: string }[];
  /** The name the operator was given, when there is one: it is answered to like the title. */
  chair?: string;
}

export interface Understood {
  /** Null when it is not a command. */
  intent: Intent | null;
  /** It began with "Operator" (or "Chairman", as it was in earlier versions): meant for the bot even when the microphone is left on. */
  addressed: boolean;
  /** What was said, without the address. */
  text: string;
}

type TimeId = Extract<Intent, { do: 'time' }>['to'];
type WeatherId = Extract<Intent, { do: 'weather' }>['to'];
type LookId = Extract<Intent, { do: 'look' }>['to'];
type Ride = Extract<Intent, { do: 'ride' }>['to'];

const TIME: Record<string, TimeId> = {
  morning: 'morning', sunrise: 'morning', dawn: 'morning',
  midday: 'midday', noon: 'midday', day: 'midday', daytime: 'midday', 'day time': 'midday', daylight: 'midday', afternoon: 'midday',
  evening: 'evening', sunset: 'evening', dusk: 'evening', 'golden hour': 'evening',
  night: 'night', nighttime: 'night', 'night time': 'night', midnight: 'night', dark: 'night',
};
const WEATHER: Record<string, WeatherId> = {
  rain: 'rain', raining: 'rain', rainy: 'rain',
  storm: 'storm', stormy: 'storm', thunder: 'storm', thunderstorm: 'storm', 'thunder storm': 'storm', lightning: 'storm',
  snow: 'snow', snowing: 'snow', snowy: 'snow',
  fog: 'fog', foggy: 'fog', mist: 'fog', misty: 'fog',
  clear: 'clear', sunny: 'clear', sun: 'clear', sunshine: 'clear', 'clear skies': 'clear', 'clear sky': 'clear', 'blue skies': 'clear', 'blue sky': 'clear',
  cloudy: 'cloudy', clouds: 'cloudy', overcast: 'cloudy',
  dust: 'dust', dusty: 'dust', sandstorm: 'dust', 'sand storm': 'dust', 'dust storm': 'dust',
};
const LOOK: Record<string, LookId> = {
  toy: 'toy', realistic: 'smooth', animated: 'animated', cartoon: 'animated', pixel: 'pixel', pixelated: 'pixel', 'pixel art': 'pixel', '8 bit': 'pixel',
};
const RIDE: Record<string, Ride> = {
  skateboard: 'skate', skate: 'skate', bike: 'bike', bicycle: 'bike', jeep: 'jeep', car: 'jeep', truck: 'jeep',
  plane: 'plane', airplane: 'plane', aeroplane: 'plane', kayak: 'kayak', boat: 'boat', ship: 'boat',
  shuttle: 'shuttle', 'space shuttle': 'shuttle', rocket: 'shuttle',
};
const any = (words: Record<string, unknown>) => Object.keys(words).sort((a, b) => b.length - a.length).join('|');

/** What the recognizer writes when there was nothing to hear. */
const NOTHING = new Set(['', 'you', 'thank you', 'thanks', 'thanks for watching', 'thank you for watching', 'bye', 'okay', 'ok', 'so', 'the', 'uh', 'um', 'hmm', 'oh', 'ah', 'i', 'a']);

const tidy = (s: string) => s.replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const plain = (s: string) => tidy(s).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
const compact = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, '');
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Nothing was said: silence, a cough, or the stock phrases a recognizer makes of them. */
export function isNothing(said: string): boolean {
  const t = tidy(said);
  if (/^[\[(].*[\])]$/.test(t)) return true;
  return NOTHING.has(plain(t));
}

function distance(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

/** The name that was meant, heard through a recognizer: "store front" is Storefront, "pipeline" is Data Pipeline. */
export function nameOf<T>(said: string, items: T[], label: (item: T) => string): T | null {
  const want = compact(said);
  if (want.length < 2) return null;
  let best: T | null = null, bestScore = Infinity, tie = false;
  const offer = (item: T, score: number) => {
    if (score < bestScore) { best = item; bestScore = score; tie = false; } else if (score === bestScore && item !== best) tie = true;
  };
  const saidWords = words(said), partial: T[] = [];
  for (const item of items) {
    const name = compact(label(item));
    if (!name) continue;
    if (name === want) { offer(item, 0); continue; }
    const d = distance(want, name);
    if (want.length >= 4 && d <= Math.floor(Math.max(want.length, name.length) / 4)) { offer(item, d); continue; }
    // Part of the name, said in full words: enough only when no other name has them too.
    const has = words(label(item));
    if (saidWords.some((w) => w.length >= 4) && saidWords.every((w) => has.includes(w))) partial.push(item);
  }
  if (best !== null) return tie ? null : best;
  return partial.length === 1 ? partial[0] : null;
}

const POLITE = /^(?:(?:please|can you|could you|would you|will you|i want to|i want you to|i'd like to|i would like to|let's|lets|now|just|go ahead and|ok|okay|hey|so) )+/;
const TAIL = /(?: (?:please|now|for me|thanks|thank you|right now))+$/;
const ADDRESS = /^(?:(?:hey|hi|ok|okay|hello|so|and|excuse me)[ ,]+)?(?:mr\.? |mister )?(?:the )?(?:chairman|operator|operations)[,.:;!?]*(?:\s+|$)/i;

type Rule = [RegExp, (m: RegExpMatchArray) => Intent | null];

const RULES: Rule[] = [
  [/^(?:help|what can i say|what can you do|voice commands|commands)$/, () => ({ do: 'help' })],
  [/^(?:stop talking|stop speaking|be quiet|quiet|silence|shut up|shush|hush|stop|enough)$/, () => ({ do: 'quiet' })],
  [/^(?:stop listening|that's all|that is all|goodbye|done listening|go to sleep)$/, () => ({ do: 'deaf' })],

  // Where you stand.
  [/^(?:show|open|see|go to|go back to|back to|switch to|give me|take me to)?\s*(?:me )?(?:the )?(?:map of (?:new york(?: city)?|the city)|new york(?: city)?(?: map)?)$/, () => ({ do: 'open', what: 'map' })],
  [/^(?:show|open|see|go to|go back to|back to|switch to|give me|take me to)?\s*(?:me )?(?:the )?(?:whole |entire |full )?(?:city map|city view|map view|map|overview|city|bird's eye view|birds eye view|view from above)$/, () => ({ do: 'view', to: 'map' })],
  [/^(?:zoom out|(?:show|see) (?:me )?the whole city)$/, () => ({ do: 'view', to: 'map' })],
  [/^(?:show|open|see|go to|go back to|back to|switch to|give me|take me to|put me on|go down to)?\s*(?:me )?(?:the )?(?:street view|straight view|street level|streets|street|ground level|ground|first person view|first person)$/, () => ({ do: 'view', to: 'street' })],
  [/^(?:zoom in|walk around|look around)$/, () => ({ do: 'view', to: 'street' })],
  [/^(?:go|take me|bring me|head|fly|return|back)?\s*(?:back )?(?:to )?(?:my )?home$/, () => ({ do: 'home' })],
  [/^(?:(?:go to|go see|see|visit|take me to|bring me to|show me|find|walk to|meet|meet with)\s+)?(?:the )?(?:(?:chairman|operator)'s (?:office|desk|room)|control room|headquarters|boardroom|board room)$/, () => ({ do: 'chairman' })],
  [/^(?:go to|go see|see|visit|take me to|bring me to|show me|find|walk to|meet|meet with)\s+(?:the )?(?:chairman|operator|operations)$/, () => ({ do: 'chairman' })],
  [/^(?:(?:go|step|walk|head|get)\s+(?:back )?(?:outside|out)|(?:leave|exit)(?: (?:the |this )?(?:building|room|office|control room|boardroom|apartment))?)$/, () => ({ do: 'outside' })],

  // The sky.
  [/^(?:use |show |set |switch to |go back to |back to )?(?:the )?(?:real|actual|current|live|local|normal) (?:time|clock)$/, () => ({ do: 'time', to: 'real' })],
  [/^(?:use |show |set |switch to |go back to |back to )?(?:the )?(?:real|actual|current|live|local|normal) weather$/, () => ({ do: 'weather', to: 'live' })],
  [/^(?:stop (?:the )?(?:rain|snow|storm|fog|dust)|stop (?:raining|snowing)|clear (?:the )?(?:weather|sky|skies|clouds|fog))$/, () => ({ do: 'weather', to: 'clear' })],
  [new RegExp(`^(?:make it|set (?:the )?(?:time|clock) to|change (?:the )?(?:time|clock) to|turn it to|switch to|go to|time)?\\s*(?:the |at )?(${any(TIME)})(?: time)?$`), (m) => ({ do: 'time', to: TIME[m[1]] })],
  [new RegExp(`^(?:make it|let it|set (?:the )?weather to|change (?:the )?weather to|switch to|i want|give me|bring on|bring in|start|weather)?\\s*(?:the |some |a )?(${any(WEATHER)})(?: weather)?$`), (m) => ({ do: 'weather', to: WEATHER[m[1]] })],

  // Windows.
  [/^(?:open|show|go to)?\s*(?:me )?(?:the )?(?:settings|preferences|options)$/, () => ({ do: 'open', what: 'settings' })],
  [/^(?:open|show)\s+(?:me )?(?:the |my )?(?:live|activity|work|sessions|session list|chat window|chats|chat|conversations|conversation)$/, () => ({ do: 'open', what: 'activity' })],
  [/^(?:(?:open|show|check)\s+)?(?:me )?(?:the |my )?inbox$/, () => ({ do: 'open', what: 'activity' })],
  [/^(?:open|show)\s+(?:me )?(?:the |my )?(?:directory|project list|list of projects|projects)$/, () => ({ do: 'open', what: 'directory' })],
  [/^(?:open|show|list)\s+(?:me )?(?:the |my |all the |all my |all )?(?:agents|residents|team|crew|bots|workforce)$/, () => ({ do: 'open', what: 'agents' })],
  [/^(?:close|hide|dismiss)(?: (?:it|that|this|everything|the (?:window|panel|live|activity|chat|settings|inbox|directory|map|menu)))?$/, () => ({ do: 'close' })],

  // How it looks and sounds.
  [new RegExp(`^(?:switch to|use|make it|set (?:the )?look to|change (?:the )?look to|go)?\\s*(?:the )?(${any(LOOK)})(?: look| mode| style| view| graphics| city)?$`), (m) => ({ do: 'look', to: LOOK[m[1]] })],
  [/^(?:switch to|use|turn on|go|make it)?\s*(?:the )?(dark|light)(?: mode| theme| chat)$/, (m) => ({ do: 'theme', to: m[1] as 'dark' | 'light' })],
  [/^(?:mute|sound off|turn (?:the )?sound off|turn off (?:the )?sound|mute (?:the )?(?:sound|city|audio))$/, () => ({ do: 'sound', to: 'mute' })],
  [/^(?:unmute|sound on|turn (?:the )?sound on|turn on (?:the )?sound|unmute (?:the )?(?:sound|city|audio))$/, () => ({ do: 'sound', to: 'unmute' })],
  [/^(?:louder|volume up|turn it up|turn (?:the )?volume up|turn up (?:the )?volume)$/, () => ({ do: 'sound', to: 'up' })],
  [/^(?:quieter|volume down|turn it down|turn (?:the )?volume down|turn down (?:the )?volume)$/, () => ({ do: 'sound', to: 'down' })],

  // Getting around.
  [new RegExp(`^(?:get on|get in|get into|ride|drive|fly|take|use|hop on|hop in|board|launch|paddle|sail)\\s+(?:the |a |my )?(${any(RIDE)})$`), (m) => ({ do: 'ride', to: RIDE[m[1]] })],
  [/^(?:get off|walk|on foot|go on foot|bail out|stop (?:driving|riding|flying))$/, () => ({ do: 'ride', to: 'foot' })],
];

/** Read one sentence. */
export function understand(said: string, known: Known): Understood {
  let text = tidy(said);
  // Called by the name he was given ("Atlas, …", "Ask Atlas to …", "Visit Atlas"): the same as his title.
  const given = known.chair?.trim();
  if (given) {
    const name = given.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    text = text.replace(new RegExp(`^((?:(?:hey|hi|ok|okay|hello|so|and|excuse me)[ ,]+)?)${name}(?=[,.:;!?]*(?:\\s|$))`, 'i'), '$1Chairman')
      .replace(new RegExp(`^((?:ask|tell|go to|go see|see|visit|take me to|bring me to|show me|find|walk to|meet|meet with)\\s+)${name}(?=[,.:;!?]*(?:\\s|$))`, 'i'), '$1the Chairman');
  }
  const address = text.match(ADDRESS), addressed = !!address, whole = text;
  // (With nothing between the two it can be the first word of what is said: "Operator precedence is wrong". That is passed on as it was said.)
  const called = !address || !!given || /[,.:;!?]\s*$/.test(address[0]) || /^(?:hey|hi|ok|okay|hello|excuse me|mr|mister)\b/i.test(address[0]);
  if (address) text = capital(text.slice(address[0].length).trim());
  const done = (intent: Intent | null): Understood => ({ intent, addressed, text: text && !intent && !called ? whole : text });
  if (!text) return done(null);
  /** A project with that very name is meant by it. ("The operator" is still the one who runs the city.) */
  const namesake = known.projects.some((p) => /^(?:operator|chairman)$/i.test(p.trim())) && /\b(?:operator|chairman)\b/i.test(text) && !/\bthe (?:operator|chairman)\b/i.test(text);

  // "Ask the operator …" is for the bot, whatever follows.
  const toChair = text.match(/^(?:ask|tell)\s+(?:the\s+)?(?:chairman|operator|operations)\b[,:]?\s+(?:to\s+)?(\S.*)$/i);
  if (toChair && !namesake) return { intent: { do: 'ask', project: null }, addressed: true, text: capital(toChair[1].trim()) };

  // "Ask Storefront to …", "In Storefront, …": about the work in that project.
  const toProject = text.match(/^(?:ask|tell|have|get)\s+(?:the\s+)?(.+?)\s+(?:(?:project|team|agents?|building)\s+)?to\s+(.+)$/i)
    ?? text.match(/^(?:(?:start |open |create )?(?:a )?new chat (?:in|for|on)|in)\s+(?:the\s+)?(.+?)(?:\s+project)?\s*[,:]\s*(.+)$/i);
  if (toProject) {
    const project = nameOf(toProject[1], known.projects, (p) => p);
    if (project) return done({ do: 'ask', project });
  }

  let p = plain(text);
  for (let was = ''; was !== p;) { was = p; p = p.replace(POLITE, '').replace(TAIL, ''); }
  if (!p) return done(null);
  for (const [rule, make] of RULES) {
    const m = p.match(rule);
    if (m) { const intent = make(m); if (intent && !(namesake && intent.do === 'chairman')) return done(intent); }
  }

  // Names: an agent to follow, a project to go to.
  const watch = p.match(/^(?:watch|follow|check on|look at|find)\s+(?:the )?(.+?)(?: chat| agent)?$/);
  if (watch) {
    const agent = nameOf(watch[1], known.agents, (c) => c.title);
    if (agent) return done({ do: 'watch', agent: agent.id });
    const project = nameOf(watch[1], known.projects, (n) => n);
    if (project) return done({ do: 'go', project, inside: false });
  }
  const enter = p.match(/^(?:enter|visit|go inside|go into|go in|walk into|step into|step inside)\s+(?:the )?(.+?)(?: building| project| office| tower)?$/);
  if (enter) {
    const project = nameOf(enter[1], known.projects, (n) => n);
    if (project) return done({ do: 'go', project, inside: true });
  }
  const go = p.match(/^(?:go to|take me to|bring me to|travel to|fly to|head to|show me|show|jump to|teleport to|move to|open)\s+(?:the )?(.+?)(?: building| project| office| tower)?$/);
  if (go) {
    const project = nameOf(go[1], known.projects, (n) => n);
    if (project) return done({ do: 'go', project, inside: false });
    const agent = nameOf(go[1], known.agents, (c) => c.title);
    if (agent) return done({ do: 'watch', agent: agent.id });
  }
  return done(null);
}

/** In the talk with the bot: whether this is for the city itself. "Open Harbor" and "show me Harbor" are about its threads there, "go to Harbor" is not. (Nor are the residents: whoever asks for the agents gets his list of them.) */
export const forCity = (intent: Intent, said: string) => ['view', 'home', 'chairman', 'outside', 'time', 'weather', 'look', 'theme', 'sound', 'ride', 'close'].includes(intent.do)
  || intent.do === 'open' && (['settings', 'map', 'directory'].includes(intent.what) || intent.what === 'agents' && /\bresidents\b/i.test(said))
  || (intent.do === 'go' || intent.do === 'watch') && /\b(?:go|take me|bring me|fly|travel|head|visit|enter|walk|step|teleport|watch|follow)\b/i.test(said);

/** A few things to try, for "what can I say". */
export const EXAMPLES = ['Show the map', 'Make it night', 'Let it snow', 'Go to a project by name', 'Visit the operator', 'Open settings'];
