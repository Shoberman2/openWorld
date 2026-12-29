import { BRIDGE_LANDMARKS } from './bridge-catalog.ts';
import { MONUMENTS } from './monument-catalog.ts';
import { NYC_LANDMARKS } from './nyc-catalog.ts';

// The landmarks the world draws by hand instead of extruding their map footprint. Pure data (the chunk
// worker reads it too): where each one stands, which map buildings it replaces, and which builder
// makes its model. Adding a landmark = one entry here plus, if it needs a new shape, a builder.

export interface Landmark {
  id: string;
  name: string;
  /** Street address for the look-at label. */
  addr: string;
  lat: number; lon: number;
  /**
   * Map buildings whose center falls in this zone are replaced (both detail tiers). A rectangle is
   * w meters across (east axis) by d meters along (north axis), turned by `bearing`; or a circle.
   */
  zone?: { w: number; d: number } | { r: number };
  /** Only replace parts at least this tall (keeps a low neighbor, e.g. Steinway Hall under 111 W 57th). */
  claimMinH?: number;
  /** Buildings of the zone that stay the map's own: circles x, z, r in the model's frame (a neighbor on the same block). */
  spare?: [number, number, number][];
  /**
   * Measured on the spot: it stays at lat/lon whatever the map's outlines say, and only its height comes from the ground,
   * at this point (x, z) of the model, where the model's y is 0. 'base': the lowest ground under the buildings it replaces, on which
   * every other building of the city stands too.
   */
  exact?: [number, number] | 'base';
  /** Degrees clockwise from north of the model's north axis (Manhattan's avenues run at ~29°). */
  bearing: number;
  /** Builder key (see models.ts). */
  model: string;
  /** Total height in meters (for the far LOD, look-at hits and the minimum draw distance). */
  height: number;
  /** Bridges: their name. A bridge's model runs along its bearing, and its heights are over the sea. */
  road?: string;
  /** Stands on a pier or in the water: its y = 0 is this high over the sea, whatever the ground's data say there. */
  sea?: number;
}

/** Manhattan's street grid: avenues run 29° east of true north. */
export const GRID = 29;

export const LANDMARKS: Landmark[] = [
  { id: 'esb', name: 'Empire State Building', addr: '350 Fifth Ave', lat: 40.748486, lon: -73.985762, zone: { r: 60 }, claimMinH: 300, exact: 'base', bearing: 28.96, model: 'empire', height: 440.4 },
  { id: 'chrysler', name: 'Chrysler Building', addr: '405 Lexington Ave', lat: 40.751623, lon: -73.975346, zone: { r: 30 }, claimMinH: 300, exact: 'base', bearing: 29.09, model: 'chrysler', height: 317.4 },
  { id: 'owtc', name: 'One World Trade Center', addr: '285 Fulton St', lat: 40.712937, lon: -74.013004, zone: { r: 60 }, claimMinH: 500, exact: 'base', bearing: 29.49, model: 'owtc', height: 546.3 },
  { id: 'rink', name: 'The Rink at Rockefeller Center', addr: 'Rockefeller Plaza', lat: 40.758653, lon: -73.97842, exact: [12, 0], bearing: GRID, model: 'rink', height: 10 },
  { id: 'gct', name: 'Grand Central Terminal', addr: '89 E 42nd St', lat: 40.752727, lon: -73.977239, zone: { r: 30 }, exact: 'base', bearing: 29.21, model: 'grandCentral', height: 47.2 },
  { id: 'nypl', name: 'New York Public Library', addr: '476 Fifth Ave', lat: 40.753193, lon: -73.982221, zone: { r: 30 }, claimMinH: 20, exact: [50, 1], bearing: 29.02, model: 'nypl', height: 38.1 },
  { id: 'stpat', name: "St. Patrick's Cathedral", addr: '5th Ave & 50th St', lat: 40.758503, lon: -73.97613, zone: { r: 30 }, claimMinH: 50, exact: 'base', bearing: 28.53, model: 'stPatricks', height: 101.8 },
  { id: 'woolworth', name: 'Woolworth Building', addr: '233 Broadway', lat: 40.712462, lon: -74.008338, zone: { r: 32 }, claimMinH: 200, exact: 'base', bearing: 31.1, model: 'woolworth', height: 242.6 },
  { id: 'park432', name: '432 Park Avenue', addr: '432 Park Ave', lat: 40.761534, lon: -73.971665, zone: { r: 50 }, claimMinH: 200, exact: 'base', bearing: 29, model: 'park432', height: 425.5 },
  // Newer than the survey: the city's records give these one height for the whole block, or have lost them (see exact-towers.ts).
  { id: 'park270', name: '270 Park Avenue', addr: '270 Park Ave', lat: 40.755979, lon: -73.975967, zone: { r: 20 }, claimMinH: 150, exact: 'base', bearing: 29, model: 'park270', height: 423 },
  { id: 'w57', name: '111 West 57th Street', addr: '111 W 57th St', lat: 40.7647, lon: -73.9774, exact: [-25, 15], bearing: 29, model: 'steinway', height: 435 },
  { id: 'hy30', name: '30 Hudson Yards (Edge)', addr: '30 Hudson Yards', lat: 40.753547, lon: -74.000925, zone: { r: 25 }, claimMinH: 300, exact: 'base', bearing: 29, model: 'hy30', height: 387.1 },
  { id: 'hy10', name: '10 Hudson Yards', addr: '10 Hudson Yards', lat: 40.752696, lon: -74.001546, zone: { r: 25 }, claimMinH: 20, exact: 'base', bearing: 29, model: 'hy10', height: 268 },
  { id: 'vessel', name: 'The Vessel', addr: 'Hudson Yards', lat: 40.753807, lon: -74.002161, zone: { r: 20 }, claimMinH: 40, exact: 'base', bearing: 29, model: 'vessel', height: 46 },
  { id: 'plaza', name: 'The Plaza Hotel', addr: '768 Fifth Ave', lat: 40.7644711, lon: -73.9744819, zone: { w: 92, d: 68 }, spare: [[-37, -18, 8]], exact: [47.5, -0.3], bearing: 29, model: 'plaza', height: 91 },
  { id: 'pulitzer', name: 'Pulitzer Fountain', addr: 'Grand Army Plaza', lat: 40.7640428, lon: -73.9736171, exact: [0, -36], bearing: 29, model: 'pulitzer', height: 10 },
  { id: 'sherman', name: 'Sherman Monument', addr: 'Grand Army Plaza', lat: 40.7648175, lon: -73.9730649, exact: [0, 16], bearing: 29, model: 'sherman', height: 8 },
  { id: 'liberty', name: 'Statue of Liberty', addr: 'Liberty Island', lat: 40.689232, lon: -74.044534, zone: { r: 40 }, exact: 'base', bearing: 57.13, model: 'liberty', height: 89.4 },
  { id: 'apple5th', name: 'Apple Fifth Avenue', addr: '767 Fifth Ave', lat: 40.763845, lon: -73.972962, exact: [0, 0], bearing: GRID, model: 'appleCube', height: 10 },
  { id: 'channel', name: 'Channel Gardens', addr: 'Rockefeller Center', lat: 40.758438, lon: -73.977915, exact: [0, 0], bearing: GRID, model: 'channelGardens', height: 2 },
  { id: 'washarch', name: 'Washington Square Arch', addr: 'Washington Square Park', lat: 40.731238, lon: -73.997098, zone: { r: 10 }, exact: 'base', bearing: 32.84, model: 'washArch', height: 23.5 },
  // ---- NYC: more New York landmarks (nyc-catalog.ts)
  ...NYC_LANDMARKS,
  ...MONUMENTS,
  ...BRIDGE_LANDMARKS,
];

/**
 * Well-known buildings that stand exactly as the city measured them, like their neighbors: only their names are given here, by building
 * number (BIN), because the records call them something else or nothing.
 */
export const NAMED: Record<number, { name: string; addr: string }> = {
  1016278: { name: 'Flatiron Building', addr: '175 Fifth Ave' }, 1076262: { name: '30 Rockefeller Plaza', addr: '30 Rockefeller Plaza' }, 1085630: { name: 'MetLife Building', addr: '200 Park Ave' },
  1090180: { name: 'Central Park Tower', addr: '217 W 57th St' }, 1082908: { name: 'Madison Square Garden', addr: '4 Pennsylvania Plaza' },
  1028637: { name: 'The Dakota', addr: '1 W 72nd St' }, 1036082: { name: 'General Motors Building', addr: '767 Fifth Ave' },
  1090825: { name: 'One Vanderbilt', addr: '1 Vanderbilt Ave' }, 1087268: { name: 'Bank of America Tower', addr: '1 Bryant Park' }, 1036465: { name: 'Seagram Building', addr: '375 Park Ave' },
  1035732: { name: 'Lever House', addr: '390 Park Ave' }, 1090184: { name: '220 Central Park South', addr: '220 Central Park South' }, 1083861: { name: '1270 Avenue of the Americas', addr: 'Rockefeller Center' },
  1026318: { name: 'Deutsche Bank Center', addr: '10 Columbus Circle' }, 1083810: { name: 'Metropolitan Museum of Art', addr: '1000 Fifth Ave' }, 1083875: { name: 'United Nations Secretariat', addr: '405 E 42nd St' },
};

export const BY_ID = new Map(LANDMARKS.map((l) => [l.id, l]));
