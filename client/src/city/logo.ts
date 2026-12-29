/**
 * A logo made for a dark ground (white lines on nothing, as that of three.js): on a light one nobody would see it. `dots`: a square
 * picture as red, green, blue and how solid, 0 to 255. (Not one that has a ground of its own with something dark on it and can be
 * seen through at its corners at most: whatever is under it, it looks the same. With nothing on it, its shape is all there is to see.)
 */
export function goneOnWhite(dots: ArrayLike<number>) {
  const n = Math.floor(Math.sqrt(dots.length / 4)), rim = Math.floor(n / 10), inside = (v: number) => v >= rim && v < n - rim;
  let solid = 0, seen = 0, through = 0;
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i += 4) {
    const there = dots[i + 3] / 255;
    solid += there;
    if (Math.min(dots[i], dots[i + 1], dots[i + 2]) < 215) seen += there;
    if (inside(x) && inside(y)) through += 1 - there;
  }
  return solid > 0 && seen / solid < 0.02 && (through / (n * n) > 0.01 || (seen / solid < 0.002 && solid / (n * n) < 0.99));
}

function dotsOf(img: HTMLImageElement) {
  const c = document.createElement('canvas'), n = c.width = c.height = 48, g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, n, n);
  // (One from another site may not be looked into: it stays on the light ground.)
  try { return g.getImageData(0, 0, n, n).data; } catch { return []; }
}

const known = new Map<string, boolean>();
/** Whether this logo has to be on its project's color. (It has loaded.) */
export function onColor(img: HTMLImageElement) {
  let is = known.get(img.src);
  if (is === undefined) known.set(img.src, (is = goneOnWhite(dotsOf(img))));
  return is;
}
