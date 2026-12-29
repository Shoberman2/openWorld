// What the one in the corner is called, who you talk to about all of the work. Beside Operations it is Operations, as in its
// other apps. Everywhere else it is "the operator", until you give it a name (the last question of the setup): from then on
// every label, line and sentence uses that.

const TITLE = 'Operator';
let given = '', studio = false;

/** Called by the projects store whenever the saved name is read or changed. */
export function setChairName(name: string) { given = name.trim(); }
/** Called when Operations is found on this computer, or is not there any more. */
export function setStudio(there: boolean) { studio = there; }

/** The name you gave, or '' when there is none. */
export const givenChairName = () => given;

/** The name on its own: a header, a nameplate. */
export const chairName = () => given || (studio ? 'Operations' : TITLE);

/** In the middle of a sentence: "the operator", or the name. */
export const theChair = () => given || (studio ? 'Operations' : 'the operator');

/** Who is in the headquarters, always. */
export const atHome = () => (studio && !given ? 'the control room' : `${theChair()} is in`);

/** The building where all of it comes together: the one that Operations has in its own city, or your headquarters. */
export const officeName = () => (studio ? 'Operations' : 'Headquarters');
