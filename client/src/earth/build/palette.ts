// What New York is built of, as measured-looking real materials (sRGB): weathered brick, limestone, render, concrete; tar and gravel
// roofs; tinted glass. (The walls go by the kind of building: facades.ts.)

const hex = (s: string) => parseInt(s.slice(1), 16);

/** Curtain walls of glass towers. */
export const GLASS = ['#5d7286', '#647a8d', '#4f6577', '#6f8494', '#6b7a84'].map(hex);
/** Pitched roofs. */
export const ROOFS = ['#4b4f55', '#5a5c60', '#3f4349', '#5e463d'].map(hex);
/**
 * Flat roofs seen from above are not one gray: tar and gravel, pale ballast, weathered white membrane, a
 * silver coat, the odd dark new roof. Listed by how common each is (a repeat is a heavier weight).
 */
export const FLATS = ['#7d7b77', '#7d7b77', '#74726d', '#a39f96', '#a39f96', '#c2bfb7', '#c2bfb7', '#9a8f7c', '#5f6062', '#b0b3b5'].map(hex);

const NAMED: Record<string, number> = {
  white: 0xd8d5ce, black: 0x2e2e30, grey: 0x8e9194, gray: 0x8e9194, red: 0x8a4130, brown: 0x6e4a3a, beige: 0xc7b99c,
  yellow: 0xc9b06a, blue: 0x56687e, green: 0x5a7656, orange: 0xb27445, silver: 0xaeb2b5, tan: 0xb9a07c, cream: 0xd8cdb3,
};

/** A tagged OSM colour, kept within the range of real facade materials (no soot-black, no neon). */
export function taggedColor(s: string): number | null {
  const v = s.trim().toLowerCase();
  let c: number | null = null;
  if (NAMED[v] !== undefined) c = NAMED[v];
  else if (/^#([0-9a-f]{6})$/.test(v)) c = parseInt(v.slice(1), 16);
  else if (/^#([0-9a-f]{3})$/.test(v)) c = parseInt(v.slice(1).split('').map((ch) => ch + ch).join(''), 16);
  if (c === null) return null;
  let r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  // Keep between ~20% and ~85% luminance and tame the saturation (tags are often pure web colors).
  const l = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
  const lift = l < 0.2 ? (0.2 - l) * 255 : l > 0.85 ? (0.85 - l) * 255 : 0;
  r = Math.max(0, Math.min(255, r + lift)); g = Math.max(0, Math.min(255, g + lift)); b = Math.max(0, Math.min(255, b + lift));
  const m = (r + g + b) / 3;
  r = m + (r - m) * 0.7; g = m + (g - m) * 0.7; b = m + (b - m) * 0.7;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

/** Ground colors painted into each chunk's texture. */
export const GROUND = {
  grass: '#74983f', park: '#6d963c', wood: '#466a2e', farmland: '#a39e6a', sand: '#cdbd94', wetland: '#5f7a4e',
  ice: '#e8ecef', rock: '#8f8a80', paved: '#9c9890', urban: '#8f8c85', civic: '#a19b8e', cemetery: '#62823f',
  pitch: '#67983a', lawn: '#668a3a', soil: '#a78f6b', yard: '#96928a', water: '#2f5566', rail: '#6f6a62', road: '#4a4c50', path: '#a9a296',
};
