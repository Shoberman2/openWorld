// Who may use a road, by the map's own tags. This never changes what is drawn: a closed road is still a road.
import { num, str, type Props } from '../mvt.ts';

const WELCOME = new Set(['yes', 'designated', 'permissive']);
const SHUT = new Set(['no', 'private']);

/**
 * Cars stay off roads closed to the public and off busways. People stay off closed ways, unless the map lets them
 * walk there. A street tagged "no walking" is the exception: that is how the map says its sidewalks are drawn as
 * lines of their own, and the tiles leave those lines out. Our streets
 * carry their sidewalks with them, so people keep walking there.
 */
export function openTo(p: Props, street: boolean): { cars: boolean; feet: boolean } {
  const shut = SHUT.has(str(p.access)), foot = str(p.foot);
  return {
    cars: !shut && str(p.class) !== 'busway',
    feet: WELCOME.has(foot) || (!shut && (street || !SHUT.has(foot))),
  };
}

/** A path the map puts above the ground (a roof garden, an upper floor) without calling it a bridge. */
export const aboveGround = (p: Props) => str(p.brunnel) !== 'bridge' && (num(p.level) >= 1 || num(p.layer) >= 1);
