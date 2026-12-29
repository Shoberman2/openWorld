// The Plaza Hotel in numbers: everything the model is built from, in meters, in the hotel's own frame (x towards Fifth
// Avenue, z towards 58th Street, y up from the zero of the drawings, which lies LIFT over the sidewalk at the Fifth Avenue door). Where they come from: the straight
// photographs and drawings of all three fronts that the hotel filed with the Landmarks Commission (November 2022, January
// 2023, October 2025), with every window, dormer and door; the city's 3D survey of 2014 (the planes of the walls); and the
// city's laser scan of 2021 (where the hotel stands, which way it looks, the roofs and what stands on them).
export const PLAZA = { lat: 40.7644711, lon: -73.9744819, bearing: 29 };
/** The sidewalk at the Fifth Avenue door lies this far under the drawings' zero (58th Street rises to it at the garages, Central Park South beyond the porch). And against the laser scan everything read off the drawings and the straight photographs is a hair too low, from the terraces to the tips of the domes: the model is stretched by that on its way into the picture. */
export const LIFT = 0.5, RISE = 1.0041;
/** How high something of the drawings stands over the sidewalk. */
export const up = (y: number) => (y + LIFT) * RISE;

/** The planes of the walls above the third floor. The three lower floors stand `foot` further out. */
export const PLANE = { east: 42.45, eastMid: 40.85, north: -30.7, northMid: -30.4, northWest: -30.55, south: 30.5, southMid: 30.1, annex: 29.5, west: -32.9, annexWest: -39.15, foot: 0.2 };
/** Where the fronts step, along each: Fifth Avenue by z, the two streets by x. */
export const STEP = { mid: [-10.42, 9.92], northEast: 19.17, northInner: -8.1, northWest: -12.9, southEast: 19.17, annex: 4.75, turret: 26.2, corner: 39 };
/** The round corner turrets. */
export const TURRET = { x: 40.8, north: -28.75, south: 28.25, r: 2.4 };

/** Heights that run around the building. */
export const Y = {
  plinth: 1.3, ground: 7.33, base: 9.16, second: [9.55, 12.42], string: [12.82, 14.12], third: [14.3, 16.57], cornice: [17.45, 18.25],
  dentil: [50.8, 51.35], garland: [53.95, 55.0], ledge: [55.0, 55.4], frieze: [55.5, 57.15], ledge15: [57.95, 58.5],
  green1: [65.45, 65.92], green2: [68.58, 68.95], parapet: 69.72, northEaves: [61.3, 61.9],
};
/** The ground floor between its doors: the sill and the top of the shop windows, where the piers' smooth foot ends and their courses begin and stop, the two canopies beside the porch (x), how high the lanterns hang on each street. */
export const GROUND = { sill: 1.3, pier: 1.78, top: 6.85, head: 7.05, canopies: [17.1, -6.0], lanterns: { east: 3.95, north: 3.4, south: 3.7 } };
/** Floor 4 (the first of brick) to 11, all alike: their sills, and how tall the openings are. */
export const FLOOR = 4.11, SILL4 = 18.68, OPEN = 2.65;
export const sill = (floor: number) => SILL4 + (floor - 4) * FLOOR;
/** The floors above, one by one: bottom and top of their windows. */
export const HIGH: Record<number, [number, number]> = { 12: [51.6, 53.85], 13: [55.5, 57.15], 14: [58.74, 60.82], 15: [62.17, 64.3], 16: [65.97, 67.79] };
export const rowOf = (floor: number): [number, number] => floor < 12 ? [sill(floor), sill(floor) + OPEN] : HIGH[floor];

/** Fifth Avenue is the same on both sides of this line (z). */
export const AXIS = -0.25;
/** The four bays of each Fifth Avenue pavilion, out from the axis; the lower floors have a fifth by the corner. */
export const EAST_BAYS = [12.7, 16.3, 20.05, 23.55], EAST_CORNER = 27.2;
/** The recessed middle: single windows, and pairs (their middle), out from the axis (towards 58th Street and the park). */
export const EAST_SINGLES = [-3.88, 3.88], EAST_PAIRS = [-8.2, 0, 8.2], PAIR = 0.82;
/** The extra slit window of the middle, on floors 11 to 13, towards the park. */
export const EAST_SLIT = { v: 5.6, floors: [11, 12, 13] };
/** The five arches of the loggia: out from the axis, and their size. */
export const LOGGIA = { at: [-8.2, -4.1, 0, 4.1, 8.2], w: 2.6, foot: 58.72, rail: 59.51, spring: 62.97, top: 65.45 };

/** Central Park South, by x. Windows that stand alone, slits (with their floors), and the pairs of the arcade. */
export const NORTH = {
  east: [35.4, 31.3, 26.6, 22.5], corner: 39.2, eastSlits: [28.98, 23.93],
  pairs: [17.15, 11.35, 5.59, -0.17, -5.87], single: -10.33, singleSlit: -12.05,
  west: [-14.84, -18.8, -22.85, -26.9, -30.7], westSlit: -24.4,
};
/** The arcade on floors 12 and 13 of the park front: its arches stand over the pairs. */
export const ARCADE = { w: 2.7, sill: 51.95, spring: 56.5, top: 57.85 };
/** The three tall arched windows of the park front's west pavilion, on the second and third floors. */
export const TALL = { at: [-18.6, -22.85, -27.1], w: 2.6, sill: 9.75, top: 16.0, door: -14.9, low: [-18.6, -22.85, -27.1, -30.9], lanterns: [-20.75, -25, -29.1, -32.35] };
/** 58th Street by x: the pavilion (the park side's twin), the rest of the old part, and the ten pairs of the annex. `high`: the two floors under the eaves, `balconies`: the pairs with a balcony there. */
export const SOUTH = {
  east: [35.4, 31.3, 26.5, 22.45], corner: 39.45, eastSlits: [28.95, 24.0], highSlits: [28.95, 20.5],
  single: [16.83, 7.16], pair: 11.98, high: [16.8, 13.33, 10.68], highPair: 7.0,
  lanterns: [20.1, 28.8, 37.4], annex: [2.29, -2.11, -6.03, -10.42, -15.16, -19.9, -24.27, -27.99, -31.86, -36.5], balconies: [7.0, -2.11, -10.42, -19.9, -27.99, -36.5],
};
/** The ten-story wing at the west end of the annex: x0, x1, how far back it runs, its roof and the rail on it. */
export const WING = { x0: -44.1, z0: 10.4, roof: 35.1, rail: 36.5, pair: -41.4 };

/** Fifth Avenue's gables: half their width at the foot, foot and tip of the stone. Out from the axis: `at`. */
export const GABLE = { at: 18.0, half: 6.3, foot: 69.72, tip: 81.45 };
/** The copper gables on the streets, over the middle of each pavilion (x): the attic they stand on, their windows, their peak. */
export const SMALL_GABLES = { northEast: 28.97, northWest: -22.83, southEast: 28.97, half: 2.73, attic: 4.25, base: 65.8, floor: 69.68, spring: 72.44, tip: 75.95 };

/** Dormers: Fifth Avenue by distance from the axis, the streets by x. */
export const DORMERS = {
  east: { big: [-8.07, -4.04, 0, 4.04, 8.07], small: [-10.06, -6.1, -2, 2, 6.1, 10.06], top: 11, topStep: 2.04 },
  north: { big: [17.25, 11.43, 5.68, -0.14, -5.87, -10.44], slits: [14.34, 8.55, 2.79, -3.0, -8.19], small: [20.14, 14.34, 8.55, 2.79, -2.97, -8.19, -13.68], low: [18.64, 8.55, 2.79, -8.19],
    top: [20.14, 17.25, 14.34, 11.43, 8.55, 5.68, 2.79, -0.14, -3.04, -5.87, -8.19, -10.44, -13.6] },
  south: { tall: [7.2, -2.17, -10.37, -19.84, -27.92, -36.54], low: [2.5, -6.28, -23.91, -32.24], single: [16.84, 12.02], great: -15.11, top: [10.35, 13.69, 16.84, 20.02], big: [10.35, 13.69, 16.84], small: [12.02, 20.02], hatches: [-32.54, -31.24, -27.92, -25.43, -24.11, -2.77, -1.45, 2.53, 7.87, 10.02] },
};

/** Roof heights: where the slates of the park side and Fifth Avenue end and the gutter over them, the same on 58th Street, the terraces' glass, the flat roof with the crested platforms. */
export const ROOF = { slates: 77.35, gutter: 78.46, southSlates: 78.96, southGutter: 79.71, terrace: 81.2, flat: 84.84, court: 19.4, box: 90 };
/** The flat tops with the iron cresting: x0, x1, z0, z1. */
export const PLATFORMS: [number, number, number, number][] = [[25.5, 32, -24.4, -19.6], [32, 36.35, -20.65, -16.2], [25.5, 32, 19.4, 24], [32, 36.35, 15.75, 20.2], [-26, -19.7, -25, -19.6]];
/** Flagpoles on them (x, z). */
export const POLES: [number, number][] = [[28.9, -22], [28.9, 21.7], [-22.9, -22.3]];

/** The Fifth Avenue door, its heights counted from the sidewalk: six columns, five bays, and the glass and iron marquee over the middle three. */
export const PORTICO = { bay: 4.26, columns: 6, front: 44.9, axis: 44.25, half: 11.35, floor: 1.18, cap: 7.58, top: 9.34, rail: 10.3, marquee: { half: 6.76, front: 49.3, y: 3.72, back: 5.35, lights: 31, side: 10 } };
/** The park side's porch (x): three wide openings between six pillars, and its iron and glass roof (`edge`: height of its rim, `back`: where it meets the pillars). */
export const PORCH = { c: 5.6, x0: -3.65, x1: 14.85, pillars: [14.42, 9.53, 8.04, 3.16, 1.67, -3.22], front: -31.55, floor: 0.63, open: 7.05, marquee: { half: 9.23, front: -35.1, edge: 4.58, back: 5.85 } };
