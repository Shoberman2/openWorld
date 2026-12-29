// Facade styles: what kind of building this is (a Brooklyn brownstone, a SoHo cast-iron loft, a Lower
// East Side tenement…), picked per building from where it stands, its height
// and footprint. One table drives both sides: the worker builds the geometry that goes with a style
// (stoops, fire escapes, cornices) and the facade shader paints its windows, so both read the same
// floor heights and bay widths from here. No three.js imports: this runs in the chunk worker too.

export type RGB = [number, number, number];

export interface FacadeStyle {
  name: string;
  /** Floor height range (m); picked per building from its seed. */
  floor: [number, number];
  /** Street-level shop/lobby floor height range; 0 = no tall ground floor (houses). */
  ground: [number, number];
  /** Raised first floor (brownstone parlor floor over a basement), m. */
  plinth: number;
  /** Window bay width range (m). */
  bay: [number, number];
  /** Window size as a fraction of the bay width / floor height. */
  winW: [number, number];
  winH: [number, number];
  /** Share of buildings with round-arched window heads. */
  arch: number;
  /** Stone lintels and sills (0..1). */
  lintel: number;
  /** Piers between bays (cast-iron columns, Art Deco verticals), 0..1. */
  pier: number;
  /** Floors above the ground floor clad in the base material (a limestone base). */
  baseFloors: number;
  /** Brick coursing (0 = stone or render). */
  brick: number;
  /** Horizontal ribbon windows (postwar). */
  ribbon: number;
  /** Shutters beside the windows (Mediterranean). */
  shutters: number;
  /** 1: iron balconies along certain floors (Haussmann); 2: a small balcony at most windows. */
  balcony: number;
  /** A dark zinc mansard top floor with dormers. */
  mansard: number;
  /** Glazing bars (sash windows). */
  sash: number;
  /** Window frame, stone trim and base material colors (sRGB 0..255). */
  frame: RGB;
  trim: RGB;
  base: RGB;
  /** Wall colors (sRGB hex). */
  walls: number[];
  /** Street level when the map doesn't say: 0 houses (no shops), 1 shops, 2 a lobby. */
  ground0: number;
  /** Cornice projection (m) and color (null = the trim). */
  cornice: number;
  corniceColor: RGB | null;
  /** Between piers, the panel from one floor's window to the next: 0 as the wall, 0.7 darker (Deco), 1 as dark as the glass (a postwar tower of stone piers). */
  strip: number;
  /** Wood or vinyl siding in boards. */
  siding: number;
  /** Sashes side by side in one window. */
  panes: number;
  /** Geometry: stoops, fire escapes (share of buildings), a projecting bay window. */
  stoop: number;
  fireEscape: number;
  bayWindow: number;
}

const hex = (s: string) => parseInt(s.slice(1), 16);
const H = (...s: string[]) => s.map(hex);

const S = (o: Partial<FacadeStyle> & { name: string }): FacadeStyle => ({
  floor: [3.1, 3.7], ground: [4.6, 5.4], plinth: 0, bay: [2.2, 3.2], winW: [0.38, 0.52], winH: [0.5, 0.64], arch: 0, lintel: 0, pier: 0,
  baseFloors: 0, brick: 0, ribbon: 0, shutters: 0, balcony: 0, mansard: 0, sash: 0,
  frame: [210, 206, 198], trim: [214, 208, 196], base: [196, 190, 178], walls: H('#bdb4a2'), ground0: 1,
  strip: 0, siding: 0, panes: 1,
  cornice: 0.35, corniceColor: null, stoop: 0, fireEscape: 0, bayWindow: 0,
  ...o,
});

/** Index = style id (stored in the building's seed attribute, see encodeSeed). 0 keeps the original look. */
export const STYLES: FacadeStyle[] = [
  S({ name: 'generic' }),
  // New York rowhouse: brown sandstone, a stoop up to the parlor floor, tall windows with heavy
  // lintels, a big bracketed cornice, often a bowed bay.
  S({ name: 'brownstone', floor: [3.3, 3.7], ground: [0, 0], plinth: 1.7, bay: [1.75, 2.05], winW: [0.56, 0.62], winH: [0.6, 0.66], arch: 0.15, lintel: 1,
    walls: H('#6f4a3a', '#7a5140', '#634136', '#80584a', '#5d3d31', '#8a6150', '#7b4a3a'), trim: [96, 66, 52], frame: [44, 34, 30], base: [92, 64, 52],
    ground0: 0, cornice: 0.6, corniceColor: [58, 46, 40], stoop: 1, bayWindow: 0.3 }),
  // SoHo / Tribeca cast iron: tall floors, columns between big arched windows, painted cream, grey, green.
  S({ name: 'castiron', floor: [4.1, 4.6], ground: [4.8, 5.4], bay: [2.6, 3.0], winW: [0.66, 0.72], winH: [0.66, 0.72], arch: 0.6, lintel: 0.5, pier: 1,
    walls: H('#d6cdb7', '#cbc3b0', '#b9b4a8', '#9aa29a', '#cfc6ae', '#a69c88', '#7f8780', '#e0d8c4'), trim: [226, 220, 204], frame: [40, 42, 44],
    ground0: 1, cornice: 0.7, fireEscape: 0.8 }),
  // Lower East Side / Chinatown tenement: five or six floors of painted brick, fire escapes on the front.
  S({ name: 'tenement', floor: [2.95, 3.15], ground: [3.9, 4.4], bay: [1.9, 2.2], winW: [0.46, 0.52], winH: [0.52, 0.58], lintel: 0.8, brick: 1,
    walls: H('#8a4434', '#7a3c30', '#9b5a40', '#6f3a2e', '#a77452', '#8f6e56', '#b3a28a', '#6e5a4a', '#94443a'), trim: [200, 192, 176], frame: [236, 232, 222],
    ground0: 1, cornice: 0.55, corniceColor: [70, 64, 60], fireEscape: 0.9 }),
  // Prewar apartment house (Upper West / East Side): limestone base, brick shaft, paired windows.
  S({ name: 'prewar', floor: [2.95, 3.2], ground: [4.2, 4.8], bay: [1.9, 2.3], winW: [0.46, 0.52], winH: [0.5, 0.56], lintel: 0.7, baseFloors: 2, brick: 1,
    walls: H('#9a6248', '#8a5440', '#b08a66', '#a46e52', '#c2a682', '#8e6a52', '#b4785a'), trim: [214, 206, 188], frame: [228, 224, 214], base: [204, 196, 178],
    ground0: 2, cornice: 0.5 }),
  // Art Deco: buff brick, continuous piers, dark recessed spandrels.
  S({ name: 'deco', floor: [3.4, 3.7], ground: [5.4, 6.2], bay: [1.6, 1.9], winW: [0.5, 0.56], winH: [0.58, 0.64], pier: 0.8, strip: 0.7, baseFloors: 2, brick: 0.6,
    walls: H('#c9b996', '#bfae8c', '#d3c6a8', '#b8a586', '#a89878'), trim: [218, 210, 190], frame: [60, 58, 56], base: [196, 186, 166],
    ground0: 2, cornice: 0.15 }),
  // Postwar white brick: ribbons of windows, thin balconies.
  S({ name: 'postwar', floor: [2.7, 2.9], ground: [4.0, 4.6], bay: [3.0, 3.6], winW: [0.72, 0.8], winH: [0.48, 0.54], ribbon: 0.6, brick: 0.7,
    walls: H('#dcd6c8', '#d4ccbb', '#e2ddd2', '#cfc9bd', '#c7c0b2'), trim: [200, 196, 188], frame: [150, 154, 158],
    ground0: 2, cornice: 0.05 }),
  // Midtown office (limestone / granite grid, 1920s–60s).
  S({ name: 'office', floor: [3.6, 3.9], ground: [5.2, 6.0], bay: [1.5, 1.8], winW: [0.6, 0.68], winH: [0.56, 0.62], lintel: 0.3, pier: 0.5, baseFloors: 1,
    walls: H('#cfc7b6', '#bcb4a2', '#c4bdb0', '#a9a49a', '#b9ad96', '#9a9690'), trim: [216, 210, 198], frame: [64, 66, 68], base: [150, 146, 140],
    ground0: 2, cornice: 0.2 }),
  // Indiana limestone Art Deco (Rockefeller Center): smooth pale stone, slim continuous piers, dark spandrels.
  S({ name: 'limestone', floor: [3.6, 3.8], ground: [5.6, 6.2], bay: [1.5, 1.7], winW: [0.5, 0.54], winH: [0.6, 0.64], pier: 0.9, strip: 0.7, baseFloors: 1,
    walls: H('#d9d2c2', '#d3cbb9', '#ddd7c9', '#cfc7b4'), trim: [228, 222, 208], frame: [58, 60, 62], base: [200, 192, 176], ground0: 2, cornice: 0.08 }),
  // ---- New York, as its records name them (tools/nyc/dress.py): the building brings its own floors, bays and wall color.
  // Before 1860: a low stoop, red brick, six-over-six sashes, brownstone lintels, a plain wood cornice.
  S({ name: 'federal', floor: [2.9, 3.2], ground: [0, 0], plinth: 1.0, bay: [1.95, 2.15], winW: [0.42, 0.47], winH: [0.56, 0.62], lintel: 0.8, brick: 1, sash: 1,
    trim: [150, 120, 100], frame: [238, 236, 228], base: [118, 94, 80], ground0: 0, cornice: 0.32, corniceColor: [226, 222, 210], stoop: 0.85 }),
  // Uptown townhouses after 1885: limestone or brick with stone dressings, a rusticated ground floor.
  S({ name: 'townhouse', floor: [3.3, 3.6], ground: [0, 0], plinth: 0.6, bay: [1.95, 2.2], winW: [0.46, 0.52], winH: [0.62, 0.68], arch: 0.12, lintel: 1, baseFloors: 1,
    trim: [222, 214, 198], frame: [70, 66, 60], base: [206, 198, 182], ground0: 0, cornice: 0.6 }),
  // The brick rows of Queens and Brooklyn, 1915 to 1965: two or three floors, wide windows.
  S({ name: 'rowbrick', floor: [2.8, 3.0], ground: [0, 0], plinth: 0.5, bay: [2.1, 2.4], winW: [0.5, 0.58], winH: [0.46, 0.52], lintel: 0.3, brick: 1, panes: 2,
    trim: [204, 196, 182], frame: [236, 234, 228], ground0: 0, cornice: 0.06, stoop: 0.3 }),
  // Wood-frame houses in clapboard, shingle or vinyl: white window casings.
  S({ name: 'frame', floor: [2.75, 2.95], ground: [0, 0], plinth: 0.7, bay: [2.1, 2.5], winW: [0.34, 0.4], winH: [0.48, 0.54], lintel: 0.5, sash: 0.8, siding: 1,
    trim: [240, 238, 232], frame: [244, 242, 236], base: [150, 144, 136], ground0: 0, cornice: 0.2, corniceColor: [240, 238, 232] }),
  // Lofts and factories, 1890 to 1930: wide triple windows between brick piers, a stone base.
  S({ name: 'loft', floor: [3.6, 4.0], ground: [4.5, 5.2], bay: [2.7, 3.1], winW: [0.74, 0.8], winH: [0.6, 0.66], lintel: 0.4, pier: 0.5, baseFloors: 1, brick: 0.9, panes: 3,
    trim: [206, 196, 178], frame: [66, 62, 58], base: [188, 180, 164], ground0: 1, cornice: 0.6, corniceColor: [104, 116, 104], fireEscape: 0.3 }),
  // Public housing and towers in the park: plain red or brown brick, small paired windows.
  S({ name: 'project', floor: [2.6, 2.7], ground: [0, 0], plinth: 0.4, bay: [2.5, 2.8], winW: [0.46, 0.52], winH: [0.46, 0.5], brick: 1, panes: 2,
    trim: [170, 160, 148], frame: [196, 194, 188], ground0: 0, cornice: 0 }),
  // Apartment towers in brick since the 1980s: wide windows in dark metal, a cast-stone base.
  S({ name: 'condobrick', floor: [2.85, 3.05], ground: [4.4, 5.0], bay: [2.5, 2.9], winW: [0.6, 0.68], winH: [0.56, 0.62], lintel: 0.15, baseFloors: 1, brick: 0.9, panes: 2,
    trim: [204, 196, 180], frame: [92, 96, 100], base: [196, 188, 172], ground0: 2, cornice: 0.06 }),
  // Postwar towers of unbroken stone or metal piers with dark glass between (the GM Building, CBS, the Rockefeller Center extension).
  S({ name: 'pier', floor: [3.75, 3.95], ground: [5.6, 6.6], bay: [1.4, 1.6], winW: [0.56, 0.6], winH: [0.7, 0.74], pier: 0.8, strip: 1,
    trim: [214, 208, 196], frame: [38, 40, 42], ground0: 2, cornice: 0 }),
  // A frame of stone, precast concrete or metal panels with one large deep window in each square.
  S({ name: 'grid', floor: [3.6, 4.0], ground: [5.2, 6.0], bay: [1.8, 2.1], winW: [0.68, 0.74], winH: [0.6, 0.66],
    trim: [206, 200, 188], frame: [52, 54, 58], ground0: 2, cornice: 0.04 }),
  // Towers whose every window is an arch.
  S({ name: 'arch', floor: [3.3, 3.6], ground: [5.2, 6.0], bay: [2.3, 2.5], winW: [0.72, 0.78], winH: [0.8, 0.84], arch: 1, trim: [96, 92, 88], frame: [150, 116, 78], ground0: 2, cornice: 0 }),
  // Schools, courts, hospitals and libraries before the war: tall grouped windows, stone dressings.
  S({ name: 'civic', floor: [3.8, 4.2], ground: [0, 0], plinth: 0.8, bay: [2.5, 2.9], winW: [0.56, 0.62], winH: [0.6, 0.66], arch: 0.15, lintel: 0.9, baseFloors: 1, brick: 0.9, sash: 0.7, panes: 2,
    trim: [214, 206, 188], frame: [222, 218, 208], base: [190, 182, 166], ground0: 0, cornice: 0.45 }),
  // Churches and synagogues: tall round-headed windows far apart.
  S({ name: 'church', floor: [6, 6.3], ground: [0, 0], plinth: 1.2, bay: [3.9, 4.6], winW: [0.3, 0.36], winH: [0.6, 0.66], arch: 1, lintel: 0.8, trim: [206, 198, 180], frame: [58, 52, 48], ground0: 0, cornice: 0.25 }),
  // One or two floors of shops.
  S({ name: 'store', floor: [3.8, 4.4], ground: [3.8, 4.4], bay: [2.8, 3.2], winW: [0.5, 0.6], winH: [0.42, 0.5], brick: 0.9, panes: 2, trim: [196, 188, 172], frame: [120, 122, 124], ground0: 1, cornice: 0.12 }),
  // Warehouses, garages and workshops: steel sash high in a plain wall.
  S({ name: 'industrial', floor: [4.0, 4.5], ground: [0, 0], plinth: 1.2, bay: [3.4, 3.9], winW: [0.56, 0.66], winH: [0.4, 0.46], brick: 0.8, panes: 3, trim: [170, 164, 152], frame: [104, 110, 108], ground0: 0, cornice: 0.1 }),
  // No windows at all: garages, theaters, telephone exchanges.
  S({ name: 'blank', floor: [3.8, 4.2], ground: [0, 0], bay: [5.8, 6.2], winW: [0, 0], winH: [0.1, 0.1], brick: 0.6, trim: [176, 170, 158], ground0: 0, cornice: 0.06 }),
  // Beaux-Arts hotels, clubs and banks: rusticated stone below, tall dressed windows, a deep cornice.
  S({ name: 'beaux', floor: [3.7, 4.1], ground: [5.4, 6.2], bay: [2.25, 2.6], winW: [0.44, 0.5], winH: [0.62, 0.68], arch: 0.15, lintel: 1, baseFloors: 2,
    trim: [226, 218, 202], frame: [82, 78, 70], base: [204, 196, 180], ground0: 2, cornice: 0.85 }),
  // The back of a house: plain brick, small windows, no trim.
  S({ name: 'rear', floor: [3.0, 3.2], ground: [0, 0], plinth: 0.6, bay: [2.2, 2.6], winW: [0.36, 0.42], winH: [0.46, 0.52], lintel: 0.2, brick: 1, trim: [168, 158, 144], frame: [222, 218, 208], ground0: 0, cornice: 0 }),
  // Smooth stone without windows: a cathedral whose windows a model of its own lays on (landmarks/monuments-churches.ts).
  S({ name: 'plain', floor: [3.8, 4.2], ground: [0, 0], bay: [5.8, 6.2], winW: [0, 0], winH: [0.1, 0.1], trim: [206, 198, 180], ground0: 0, cornice: 0.1 }),
];

/**
 * Buildings the map can't describe but everyone knows: whole ensembles with one architecture
 * (Rockefeller Center's limestone). Circles in lat/lon with a radius in meters.
 */
const KNOWN: { lat: number; lon: number; r: number; style: string; maxH?: number }[] = [
  { lat: 40.75885, lon: -73.97905, r: 150, style: 'limestone' }, // Rockefeller Center, Fifth to Sixth Avenue
  { lat: 40.763634, lon: -73.972509, r: 15, style: 'limestone', maxH: 30 }, // the GM Building's white marble base
];

/** A known ensemble's style for a building at (lat, lon), or -1. */
export function knownStyle(lat: number, lon: number, h: number): number {
  for (const k of KNOWN) {
    if (k.maxH && h > k.maxH) continue;
    const dy = (lat - k.lat) * 111_320, dx = (lon - k.lon) * 111_320 * Math.cos((k.lat * Math.PI) / 180), d = Math.hypot(dx, dy);
    if (d <= k.r) return STYLE[k.style];
  }
  return -1;
}

export const STYLE = Object.fromEntries(STYLES.map((s, i) => [s.name, i])) as Record<string, number>;

/** Street-level kinds (from the map's points of interest, or the style's default). */
export const GROUND_KIND = { none: 0, shops: 1, lobby: 2, restaurant: 3, bodega: 4, bank: 5, boutique: 6, hotel: 7 } as const;

/** Per-vertex style seed: fractional seed (0..1) + 2 if glass + 4 * style + 128 * ground kind. */
export function encodeSeed(seed: number, glass: boolean, style: number, ground: number) {
  return (seed % 1) * 0.999 + (glass ? 2 : 0) + style * 4 + ground * 128;
}

const fract = (v: number) => v - Math.floor(v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** The same numbers the facade shader derives from the seed (keep in step with style.ts). */
export function facadeDims(style: number, seed: number, h: number, ground: number) {
  const st = STYLES[style] ?? STYLES[0];
  const tall = h >= 7 ? 1 : 0;
  const floorH = mix(st.floor[0], st.floor[1], fract(seed * 7.13));
  const shopH = ground === GROUND_KIND.none ? 0 : st.ground[1] > 0 ? mix(st.ground[0], st.ground[1], fract(seed * 3.31)) : mix(4.0, 4.6, fract(seed * 3.31));
  const groundH = tall * shopH;
  const bayW = mix(st.bay[0], st.bay[1], fract(seed * 5.71));
  const first = groundH > 0 ? groundH : st.plinth;
  return { floorH, groundH, bayW, first, plinth: st.plinth };
}

/** Which ground-floor kind a point of interest suggests. */
export function groundFromPoi(cls: string, sub: string): number {
  if (['restaurant', 'cafe', 'bar', 'fast_food', 'beer', 'ice_cream', 'bakery'].includes(cls)) return GROUND_KIND.restaurant;
  if (cls === 'grocery' || sub === 'convenience' || sub === 'deli' || sub === 'newsagent' || sub === 'tobacco' || cls === 'alcohol_shop' || cls === 'pharmacy' || cls === 'laundry') return GROUND_KIND.bodega;
  if (cls === 'bank' || cls === 'atm') return GROUND_KIND.bank;
  if (['clothing_store', 'art_gallery', 'jewelry'].includes(cls) || ['jewelry', 'shoes', 'clothes', 'gallery', 'cosmetics', 'boutique', 'furniture', 'optician'].includes(sub)) return GROUND_KIND.boutique;
  if (cls === 'lodging') return GROUND_KIND.hotel;
  if (cls === 'office' || cls === 'town_hall' || cls === 'college' || cls === 'library' || cls === 'museum' || cls === 'theatre') return GROUND_KIND.lobby;
  if (cls === 'shop' || cls === 'hairdresser' || cls === 'mobile_phone' || cls === 'shoes' || cls === 'gift' || cls === 'beauty' || cls === 'books') return GROUND_KIND.shops;
  return -1;
}

const inBox = (lat: number, lon: number, s: number, w: number, n: number, e: number) => lat >= s && lat <= n && lon >= w && lon <= e;

// Manhattan's shores, west and east longitude by latitude (piecewise linear).
const MN_LAT = [40.700, 40.705, 40.710, 40.720, 40.730, 40.750, 40.770, 40.790, 40.800, 40.830, 40.870, 40.880];
const MN_W = [-74.020, -74.019, -74.017, -74.014, -74.012, -74.009, -73.995, -73.979, -73.972, -73.952, -73.930, -73.926];
const MN_E = [-74.010, -74.001, -73.993, -73.974, -73.972, -73.968, -73.947, -73.939, -73.929, -73.934, -73.910, -73.912];
function interpLat(lat: number, xs: number[]) {
  if (lat <= MN_LAT[0]) return xs[0];
  for (let i = 1; i < MN_LAT.length; i++) if (lat <= MN_LAT[i]) return xs[i - 1] + ((xs[i] - xs[i - 1]) * (lat - MN_LAT[i - 1])) / (MN_LAT[i] - MN_LAT[i - 1]);
  return xs[xs.length - 1];
}
export const inManhattan = (lat: number, lon: number) => lat > 40.698 && lat < 40.88 && lon > interpLat(lat, MN_W) && lon < interpLat(lat, MN_E);

/**
 * Pick a style for one building, by neighborhood. `h` its height, `area` its footprint, `r` a 0..1 hash for
 * this building.
 */
export function chooseStyle(lat: number, lon: number, h: number, area: number, r: number): number {
  const manhattan = inManhattan(lat, lon);
  if (manhattan) {
    const les = inBox(lat, lon, 40.709, -73.998, 40.727, -73.972);
    const chinatown = inBox(lat, lon, 40.711, -74.003, 40.72, -73.99);
    const soho = inBox(lat, lon, 40.716, -74.012, 40.7285, -73.996);
    const village = inBox(lat, lon, 40.7285, -74.012, 40.742, -73.975);
    const midtown = inBox(lat, lon, 40.742, -74.01, 40.766, -73.96);
    const fidi = lat < 40.716;
    const uptown = lat > 40.766;
    // (The map merges whole rows of houses into one footprint, so go by height, not size.)
    if (h < 22 && (village || uptown) && !midtown && !les) return r < 0.8 ? STYLE.brownstone : STYLE.tenement;
    if (soho && h < 45) return r < 0.72 ? STYLE.castiron : STYLE.tenement;
    if ((les || chinatown) && h < 32) return r < 0.85 ? STYLE.tenement : STYLE.postwar;
    if (village && h < 32) return r < 0.55 ? STYLE.tenement : r < 0.8 ? STYLE.prewar : STYLE.castiron;
    if (uptown && h < 70) return r < 0.7 ? STYLE.prewar : r < 0.85 ? STYLE.postwar : STYLE.tenement;
    if (h >= 70) return r < 0.5 ? STYLE.deco : r < 0.85 ? STYLE.office : STYLE.postwar;
    if (midtown || fidi) return h < 20 ? (r < 0.5 ? STYLE.tenement : STYLE.office) : r < 0.45 ? STYLE.office : r < 0.7 ? STYLE.prewar : r < 0.85 ? STYLE.deco : STYLE.postwar;
    return r < 0.4 ? STYLE.prewar : r < 0.7 ? STYLE.tenement : STYLE.postwar;
  }
  // Brooklyn, Queens, the Bronx, and what is seen across the rivers: rowhouses and walk-ups, apartment blocks.
  if (h < 16) return r < 0.65 ? STYLE.brownstone : STYLE.tenement;
  if (h < 30) return r < 0.6 ? STYLE.tenement : STYLE.prewar;
  return r < 0.6 ? STYLE.postwar : STYLE.prewar;
}

// ---------------------------------------------------------------------------------------------
// The table as the facade shader reads it: a row of numbers for each style (a small picture, nine dots wide).

const lin = (c: number) => Math.pow(c / 255, 2.2);
export const STYLE_DOTS = 9;
export function styleTable() {
  const out = new Float32Array(STYLES.length * STYLE_DOTS * 4);
  STYLES.forEach((s, i) => out.set([
    ...s.floor, ...s.ground, s.plinth, ...s.bay, s.arch, ...s.winW, ...s.winH, s.lintel, s.pier, s.baseFloors, s.brick,
    s.ribbon, s.shutters, s.balcony, s.mansard, s.sash, s.ground0, s.siding, s.panes,
    ...s.frame.map(lin), s.strip, ...s.trim.map(lin), 0, ...s.base.map(lin), 0,
  ], i * STYLE_DOTS * 4));
  return out;
}
