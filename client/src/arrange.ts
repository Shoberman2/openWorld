// Where each tag over the city goes on the screen, in rules only: nothing here touches the page, so all of it can be tested.
// A tag keeps the place it has for as long as that place is free, and nobody takes it from under it only to stand better or to say
// more. Where two would lie on each other, the later one stands a little higher on its pole or leans to one side, else it says less,
// and only then it waits. None of them goes away because of a neighbor that matters less.

export interface Box { x0: number; x1: number; y0: number; y1: number; /** Something in the city itself (a face on a roof): no tag lies on it, and whatever stands there has its own all the same. */ roof?: true }
/** How far a tag stands from its lowest place, straight over its spot: to the side, and up its pole. In pixels. `small`: there is only room for its small look. */
export interface Seat { dx: number; up: number; small?: boolean }
export interface Tag {
  id: string;
  /** Its spot on the screen: the roof, or whoever it is about. */
  x: number; y: number;
  w: number; h: number;
  /** Its size where there is no room for all of it. (Without one there is only the one size.) */
  small?: { w: number; h: number };
  /** How high over its spot it stands at the least. */
  gap: number;
  /** Who chooses first. */
  rank: number;
  /** It is shown in any case: where no place is free, it takes the one that covers the least (in its small look). */
  must: boolean;
  /** Where it stands now. (null: it is not on the screen.) */
  seat: Seat | null;
  /** It has more to say since it stands there: it is the one that has to look for room then, and not its neighbors. */
  grown?: boolean;
}

/** The room there is between two of them. One that is small has to have more of it before it says all it has to: at the very limit it would change back and forth. */
const APART = 6, AGAIN = 22;
/** They stay this far inside the window. */
const EDGE = 6;
const UPS = [0, 16, 32, 48, 66, 84, 104, 126, 150, 176, 204, 236, 270, 310], SIDES = [0, .16, -.16, .32, -.32, .47, -.47];
/** A card on a higher pole than this is not read as that of its building any more: its small look is, further down. */
const HIGH = 130;
/** What it takes to give up a place that is still good: a place that is better by so much. And how much farther one that matters more goes before it takes the place of another. */
const STAY = 44, PUSH = 120;

const inside = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
/** Where a tag is when it stands like that: whole in the window, also when its spot is near the edge. */
export function boxOf({ x, y, w: full, h: tall, gap, small }: Pick<Tag, 'x' | 'y' | 'w' | 'h' | 'gap' | 'small'>, { dx, up, small: less }: Seat, frame: Box): Box {
  const { w, h } = less && small ? small : { w: full, h: tall };
  const x0 = inside(x + dx - w / 2, frame.x0 + EDGE, Math.max(frame.x0 + EDGE, frame.x1 - EDGE - w));
  const y0 = inside(y - gap - up - h, frame.y0 + EDGE, Math.max(frame.y0 + EDGE, frame.y1 - EDGE - h));
  return { x0, x1: x0 + w, y0, y1: y0 + h };
}
/** How far two of them are into each other, both ways. (Below zero: that far apart.) */
const depth = (a: Box, b: Box) => Math.min(Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
/** Whether two boxes are more than `by` pixels into each other. */
export const clash = (a: Box, b: Box, by = 0) => depth(a, b) > by;
/** Whether one tag lies on another by more than `by` pixels, or by a third of the lower one of the two: of a name in one line nothing much would be left. */
export const covers = (a: Box, b: Box, by: number) => clash(a, b, Math.min(by, .3 * Math.min(a.y1 - a.y0, b.y1 - b.y0)));
const share = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

export interface Moment {
  /** So far into each other two of them may be that stand there already (below zero: that far apart they have to be). */
  slack: number;
  /** One that says less for want of room says all of it again where there is some. (Not while the view moves: a moment later there would be none.) */
  grow: boolean;
  /** All of them may look for a better place, and choose again from the start when that leaves many more with room. (That is for when the picture is a new one anyway: else whoever stands well and says all of it stays.) */
  anew: boolean;
}

/**
 * A place for each tag, or null for one that can wait and has none. The ones that matter most choose first, among equals
 * whoever is there already, then the ones in front. `keepOut`: what has a part of the window for itself (the buttons, a window).
 */
export function arrange(tags: readonly Tag[], frame: Box, keepOut: readonly Box[] = [], { slack = -APART, grow = true, anew = true }: Partial<Moment> = {}): Map<string, Seat | null> {
  const as = choose(tags, frame, keepOut, { slack, grow, stay: !anew });
  if (!anew || !as.short) return as.seats;
  // Not everybody has room. Whoever chooses first leaves less for the next: so they choose in another order, and it is the one that leaves the most with all they have to say.
  const none = tags.map(({ grown: _, ...tag }) => ({ ...tag, seat: null })), gain = tags.some((tag) => tag.seat) ? 2 : 0;
  let best = as;
  for (const turn of TURNS) {
    const one = choose(none, frame, keepOut, { turn }), more = choose(none.map((tag) => ({ ...tag, seat: one.seats.get(tag.id) ?? null })), frame, keepOut, { turn, again: APART }), is = more.short < one.short ? more : one;
    if (is.short + gain < as.short && is.short < best.short) best = is;
  }
  return best.seats;
}
/** The orders they can choose in, among those that matter alike: from the front, from the back, from either side. */
type Turn = (a: Tag, b: Tag) => number;
const TURNS: readonly Turn[] = [(a, b) => b.y - a.y, (a, b) => a.y - b.y, (a, b) => a.x - b.x, (a, b) => b.x - a.x];
/** `stay`: nobody who stands well looks for a better place, except for one with room to say all of it. `again`: so much room one that is small has to have around it before it says all of it. `short`: how much is missing. One that matters and is not there is more than one that says less, and the worst is one that lies on another. */
function choose(tags: readonly Tag[], frame: Box, keepOut: readonly Box[], { slack = -APART, grow = true, stay = false, turn = TURNS[0], again = AGAIN }: { slack?: number; grow?: boolean; stay?: boolean; turn?: Turn; again?: number }): { seats: Map<string, Seat | null>; short: number } {
  /** `loose`: there was no room for it, and it lies over others. They stay where they are. `came`: it stood somewhere else until now. */
  const seats = new Map<string, Seat | null>(), placed: { box: Box; x: number; y: number; loose: boolean; came: boolean }[] = [];
  const order = [...tags].sort((a, b) => b.rank - a.rank || Number(!!b.seat) - Number(!!a.seat) || turn(a, b) || (a.id < b.id ? -1 : 1));
  // (Two that both stand there already may slide into each other a little. Whoever has just come is not to lie on anybody: the other one makes room.)
  const bears = (p: { came: boolean }, by: number) => (p.came ? Math.min(by, 0) : by);
  const free = (box: Box, by = slack) => !keepOut.some((b) => clash(box, b, b.roof ? Math.max(1, by) : 1)) && !placed.some((p) => !p.loose && covers(box, p.box, bears(p, by)));
  /** Where those stand who have not had their turn yet. */
  const there = new Map(tags.flatMap((tag) => (tag.seat ? [[tag, boxOf(tag, tag.seat, frame)] as const] : [])));
  let short = 0;
  for (const tag of order) {
    const here = there.get(tag);
    there.delete(tag);
    // What is under a window has no tag beside it.
    if (keepOut.some((box) => !box.roof && tag.x > box.x0 && tag.x < box.x1 && tag.y > box.y0 && tag.y < box.y1)) { seats.set(tag.id, null); continue; }
    // (One that has grown is not to lie on anybody at all, however little.)
    const lies = tag.grown ? Math.min(slack, 0) : slack, others = [...there].filter(([, box]) => free(box)), stands = !!here && free(here, lies) && !(tag.grown && others.some(([other, box]) => other.rank >= tag.rank && covers(here, box, lies)));
    const keeps = stay && stands && !tag.must ? tag.seat : null;
    let best: Seat | null = null, least = Infinity, fallback: Seat | null = null, worst = Infinity;
    const consider = (seat: Seat, now: boolean, last: boolean) => {
      const apart = tag.small && !seat.small && tag.seat?.small ? again : APART, box = boxOf(tag, seat, frame), wide = { x0: box.x0 - apart, x1: box.x1 + apart, y0: box.y0 - apart, y1: box.y1 + apart };
      // (Where it is now it is asked how deep they are in each other: a name is so low that nothing would be left of it if its box were made smaller by that.)
      const on = (other: Box, by = lies) => (!now ? share(wide, other) : covers(box, other, by) ? Math.max(1, share(box, other)) : 0);
      // Straight over its spot is best, and no roof of a neighbor under it, nor the pole of one behind it.
      let cost = seat.up + Math.abs(seat.dx) * .5 - (now ? STAY : 0), over = 0;
      for (const other of keepOut) over += share(box, other) * 4;
      for (const other of placed) {
        over += on(other.box, bears(other, lies));
        if (other.x > box.x0 && other.x < box.x1 && other.y > box.y0 && other.box.y1 < box.y1) cost += 40;
      }
      // (One that is well where it is, or that is only there for a moment, takes nobody's place. One that needs one may take that of somebody who matters less.)
      for (const [other, its] of others) { const by = on(its); if (by) { if (stands || tag.must || other.rank >= tag.rank) over += by; else cost += PUSH; } }
      for (const other of tags) if (other.rank >= 3 && other !== tag && other.x > box.x0 && other.x < box.x1 && other.y > box.y0 && other.y < box.y1) cost += 60;
      if ((!over || now && stands) && cost < least) { least = cost; best = seat; }
      if (last && tag.must && over + cost < worst) { worst = over + cost; fallback = seat; }
    };
    // All of it first, and where that has no place its small look.
    for (const small of keeps && (!keeps.small || !grow) ? [] : !tag.small ? [false] : tag.seat?.small && !grow ? [true] : [false, true]) {
      if (small && keeps) break;
      const last = small || !tag.small, w = small ? tag.small!.w : tag.w, as = (seat: Seat): Seat => (small ? { ...seat, small } : seat);
      if (tag.seat && !!tag.seat.small === small) consider(tag.seat, true, last);
      for (const up of UPS) {
        // (Nothing further up is as good as what there is by now.)
        if (up > least || !last && up > HIGH) break;
        for (const side of SIDES) consider(as({ dx: side * w, up }), false, last);
      }
      if (best) break;
    }
    // (It is well where it is, and there is no room for more: so it stays.)
    best ??= keeps;
    const seat: Seat | null = best ?? fallback;
    seats.set(tag.id, seat);
    if (!best) { if (fallback) short += 6; else if (tag.rank >= 3) short += 3; } else if ((best as Seat).small) short++;
    if (seat) placed.push({ box: boxOf(tag, seat, frame), x: tag.x, y: tag.y, loose: !best, came: !tag.seat || seat.dx !== tag.seat.dx || seat.up !== tag.seat.up || !!seat.small !== !!tag.seat.small });
  }
  return { seats, short };
}
