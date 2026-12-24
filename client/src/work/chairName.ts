// What the Chairman is called. He is "the Chairman" until you name him (the last thing he asks on his tour at
// the first launch); from then on every label, line and sentence about him uses the name you gave.

const TITLE = 'Chairman';
let given = '';

/** Called by the projects store whenever the saved name is read or changed. */
export function setChairName(name: string) { given = name.trim(); }

/** The name you gave him, or '' when he has none. */
export const givenChairName = () => given;

/** His name on its own: a row, a header, a nameplate. */
export const chairName = () => given || TITLE;

/** In the middle of a sentence: "the Chairman", or the name he was given. */
export const theChair = () => given || `the ${TITLE}`;

/** At the start of a sentence: "The Chairman", or the name he was given. */
export const TheChair = () => given || `The ${TITLE}`;

/** "the Chairman's", "Atlas's". */
export const theChairs = () => `${theChair()}'s`;
