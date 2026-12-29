// The best-known buildings, by building number: what the survey cannot know of them. It has a tower's top as a few square blocks and a
// temple front as a plain wall; here stand the pyramid, the dome, the columns and the clock (famousParts.ts), each compared with photographs.
// Measures without a source beside them are the survey's own, or read off a photograph against them.
import type { NycBuilding } from './nycTile.ts';
import { hex, type Site } from './famousParts.ts';

export interface Look {
  /** Everything above this height is cut off: here the survey has blocks, and `top` stands instead. */
  cut?: number;
  /** From this height up, walls and slopes have this color and no windows: a copper or gilded roof. */
  crown?: [number, number];
  /** Porches the survey has as solid blocks: which way they look and how deep they are. Their front goes back to the rear wall. */
  porch?: { turn: number; deep: number }[];
  /** What its walls are made of, where the records only guess. */
  wall?: number; kind?: NycBuilding['kind'];
  /** What stands on it, seen from afar too. */
  top?(s: Site): void;
  /** What stands before its walls, seen from near. */
  front?(s: Site): void;
}

const GOLD = hex(0xc9a240), COPPER = hex(0x7fa593), DARK = hex(0x525b61), WHITE = hex(0xf1efe6), INK = hex(0x24262a), SLATE = hex(0x676d73), STONE = hex(0xcbbfa6), LEAD = hex(0x7d8386);
/** The same on several sides. */
/** Copper not yet quite green. */
const PATINA = hex(0x93a99c);
const all = (turns: number[], s: Site, f: (w: NonNullable<ReturnType<Site["face"]>>, turn: number) => void, o?: { hi?: number; one?: boolean }) => { for (const t of turns) { const w = s.face(t, o); if (w) f(w, t); } };

export const FAMOUS = new Map<number, Look>([
  // The Brooklyn Museum: its columns are in landmarks/monuments-temples.ts.
  [3029667, { porch: [{ turn: 15.3, deep: 5 }] }],
  // The Metropolitan Life tower: 213 m; clocks 8.1 m across on all four sides, a pyramid and a gilded lantern.
  [1016741, { cut: 150, top(s) {
    const r = s.roof(29, 150); if (!r) return;
    r.block(9.6, 10.4, 150, 153); r.block(9, 9.8, 153, 191, undefined, 2.6, 2.8); r.turned([[3, 191], [3, 192], [2.2, 192.2], [2.2, 199], [2.8, 199.2], [2.6, 200]]); r.dome(2.4, 200, 4.5, GOLD); r.turned([[0.8, 204], [0.9, 208], [0.1, 213]], GOLD, 8);
    for (const [t, hi] of [[29, 150], [119, 135], [209, 150], [299, 135]]) { const w = s.face(t, { hi }); if (!w) continue; w.box(-5, 5, 100, 110.4, -0.5, 0.5); w.disc(0, 105.2, 4.05, WHITE, 0.6, INK); }
  } }],
  // New York Life: 187 m, a gilded pyramid.
  [1016880, { cut: 145, top(s) { const r = s.roof(29, 145); if (!r) return; r.block(9.6, 9.6, 145, 151); r.block(9, 9, 151, 176, GOLD, 2.2, 2.2); r.turned([[1.9, 176], [1.9, 181], [0.1, 187]], GOLD, 8); } }],
  // The Municipal Building: 177 m to the top of the gilded "Civic Fame"; two round temples on each other, four turrets.
  [1001394, { cut: 140, top(s) {
    const r = s.roof(35, 140); if (!r) return;
    r.block(8.8, 8.8, 140, 142); r.turned([[5.6, 142], [5.6, 151]]); r.ring(14, 6.8, 142, 150.5, 0.5); r.turned([[7.6, 150.5], [7.6, 152], [6, 152.2]]);
    r.turned([[3.6, 152], [3.6, 159]]); r.ring(10, 4.6, 152, 159, 0.4); r.turned([[5.2, 159], [5.2, 160.2], [3.2, 160.5], [2.4, 161], [2.4, 165], [2.7, 165.2], [1.2, 168]]); r.turned([[0.6, 168], [0.8, 170], [0.5, 174], [0.4, 175.5], [0.05, 177]], GOLD, 8);
    for (const a of [-1, 1]) for (const c of [-1, 1]) r.turned([[1.5, 142], [1.5, 148], [1.8, 148.2], [1.2, 150], [0.1, 153]], undefined, 8, a * 7.6, c * 7.6);
  } }],
  // The Helmsley Building: 172 m, a steep green and gilded roof with a cupola.
  [1036185, { cut: 144, top(s) { const r = s.roof(29, 144); if (!r) return; const g = hex(0x6d8272); r.block(18.5, 15.5, 144, 146); r.block(17.5, 14.5, 146, 160, g, 5, 4.5); r.block(3.6, 3.6, 160, 165, GOLD); r.turned([[3.4, 165], [2.4, 167.5], [0.8, 169], [0.1, 172]], g, 8); } }],
  // The federal courthouse on Foley Square: 180 m under a gilded pyramid.
  [1001677, { cut: 160, top(s) { const r = s.roof(325, 160); if (!r) return; r.block(12, 12, 160, 165); r.block(11.4, 11.4, 165, 176, GOLD, 2.4, 2.4); r.block(1.8, 1.8, 176, 178, GOLD); r.block(2, 2, 178, 180, GOLD, 0, 0); },
    front(s) { s.face(325)?.temple({ n: 10, r: 0.85, u0: -24, u1: 24, y0: 6, y1: 21.5, beam: 3, deep: 2.6, steps: 14 }); } }],
  // The Sherry-Netherland: 171 m, a slender spire.
  [1040751, { cut: 138, top(s) { const r = s.roof(29, 138); if (!r) return; const g = hex(0x77867a); r.block(6.6, 6.6, 138, 146); r.turned([[6, 146], [5.4, 149], [3, 156], [2.2, 157], [2.2, 161], [1.4, 163], [0.1, 171]], g, 8); for (const a of [-1, 1]) for (const c of [-1, 1]) r.turned([[1, 146], [1, 149], [0.1, 153]], undefined, 6, a * 5.6, c * 5.6); } }],
  [1040809, { crown: [145.5, 0x768a7c] }],      // The Pierre: a copper mansard
  [1001018, { crown: [220, 0x79b09c] }],        // 40 Wall Street: a pyramid of green copper
  [1076203, { crown: [194.8, 0x5b7066] }],      // Worldwide Plaza: copper
  // 90 West Street: a steep copper roof with dormers over the cornice.
  [1001064, { crown: [83, 0x7f9d8b], top(s) { const r = s.roof(17, 83.8), c = hex(0x7f9d8b); if (!r) return; r.block(r.ha - 0.5, r.hc - 0.5, 83.8, 92.9, c, r.ha - 4.6, r.hc - 4.6); for (const [i, j, a, b] of [[1, 0, r.ha, r.hc], [-1, 0, r.ha, r.hc], [0, 1, r.hc, r.ha], [0, -1, r.hc, r.ha]]) { const w = r.side(i, j, a - 2.4, b, 0, 0), n = Math.floor(b / 2.6); for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * 4.6; w.box(u - 1, u + 1, 84.4, 88, -2, 0.6, c); w.pane(u - 0.6, u + 0.6, 85, 87.4, undefined, 0.68); } } } }],
  // The New York Times Building: its screens of white rods go on past the roof to 244 m, a thin mast to 319 m.
  [1087186, { top(s) {
    const r = s.roof(29, 227.6), c = hex(0xdfe2e1); if (!r) return; r.turned([[1.1, 227.6], [0.75, 262], [0.4, 296], [0.12, 319]], hex(0xe6e9ea), 8, -1.6, -2.3);
    for (const [i, j, o, half] of [[1, 0, 27.3, 13.4], [-1, 0, 27.3, 13.4], [0, 1, 23.4, 21.8], [0, -1, 23.4, 21.8]]) { const w = r.side(i, j, o, half, 0, 0); for (let y = 228.2; y < 244; y += 1.75) w.box(-half, half, y, y + 0.75, -0.2, 0.2, c); for (const u of [-1, -0.33, 0.33, 1]) w.box(u * half - 0.2, u * half + 0.2, 227, 244, -0.5, -0.2, hex(0xa9b0b2)); }
  } }],
  // 4 Times Square: a frame on the roof, on it the square lattice of the antenna, 341 m.
  [1085682, { top(s) {
    const r = s.roof(29, 224.5), c = hex(0xc4c9cc); if (!r) return; r.mast(224.5, 245, 10.6, 10.6, 3, 0.9, c); r.block(10.6, 10.6, 244.4, 245.2, hex(0x8a9297)); r.block(5.4, 5.4, 224.5, 252, hex(0x8a9297)); r.mast(252, 300, 2.4, 1.7, 10, 0.42, c); r.mast(300, 326, 1.1, 0.7, 6, 0.3, c); r.turned([[0.3, 326], [0.08, 341]], c, 6);
    for (const y of [262, 274, 286]) r.turned([[2.9, y], [2.9, y + 3.6]], hex(0xe4e7e8), 8);
  } }],
  // 70 Pine Street: the glass lantern at the top, a stainless spire to 290 m.
  [1001007, { top(s) {
    const r = s.roof(29, 258.9), c = hex(0xd5dadb), g = hex(0x6f8a96); if (!r) return; r.block(5.7, 6.9, 239, 249, g); for (const e of [-1, 1]) for (const f of [-1, -0.34, 0.34, 1]) { r.block(0.25, 0.25, 238, 249.6, c, 0.25, 0.25, e * 5.7, f * 6.9); r.block(0.25, 0.25, 238, 249.6, c, 0.25, 0.25, f * 5.7, e * 6.9); } r.block(6.2, 7.4, 249, 250.4, c); r.block(4.6, 5.4, 250.4, 256, g, 4.2, 4.8); r.block(3.4, 4, 256, 259.4, c, 3, 3.4); r.turned([[2.6, 259.4], [2.3, 261], [1.6, 262.4], [1.1, 264], [0.7, 270], [0.35, 281], [0.05, 290]], c, 10);
  } }],
  // 1540 Broadway: a fin of bars on the west end over Broadway, upright outside, slanting to the roof inside, 223 m.
  [1076844, { top(s) {
    const r = s.roofs(29, 167.6).sort((a, b) => b.ha * b.hc - a.ha * a.hc)[0], c = hex(0xc2c8cc); if (!r) return; const o = -r.hc, C = (y: number) => Math.min(o + 10.5, o + 0.5 + ((223 - y) / 45) * 10);
    for (const e of [-1.7, 1.7]) { r.bar([e, o, 156], [e * 0.15, o, 223], 0.7, hex(0xeceeee)); r.bar([e, o + 10.5, 178], [e * 0.15, o + 0.5, 223], 0.45, c); for (let k = 0; k < 9; k++) { const y = 176 + k * 5, f = 1 - Math.max(0, y - 156) / 79; r.bar([e * f, o, y], [e * f, C(y), y], 0.28, c); r.bar([e * f, o, y], [e * f, C(y + 5), y + 5], 0.28, c); } }
    for (let y = 172; y < 220; y += 6) r.bar([-1.7 * (1 - (y - 156) / 79), o, y], [1.7 * (1 - (y - 156) / 79), o, y], 0.3, c);
  } }],
  // 383 Madison Avenue: its head is a lantern of pale glass.
  [1035404, { crown: [204, 0xb9ced6] }],
  // The Dorilton: a mansard of slate with dormers over a heavy cornice.
  [1029873, { front(s) { const c = hex(0xcdbfa6), d = hex(0x596165); for (const hi of [43, 45.6]) all([28, 118, 208, 298], s, (w) => { const h = w.hi, n = Math.max(1, Math.round((w.right * 2) / 4.2)), step = (w.right * 2) / n; w.box(w.left, w.right, h - 9.4, h + 0.3, 0, 0.3, d); w.box(w.left, w.right, h - 10.4, h - 9.4, 0, 1.2, c); w.box(w.left, w.right, h + 0.3, h + 0.9, -0.3, 0.6, hex(0x7f9d8b)); for (let i = 0; i < n; i++) { const u = w.left + (i + 0.5) * step; w.box(u - 1.1, u + 1.1, h - 9, h - 4.6, 0.3, 1, c); w.pane(u - 0.65, u + 0.65, h - 8.4, h - 5.2, undefined, 1.08, true); } }, { hi }); } }],
  // The Morgan Library: McKim's marble house of 1906, almost without windows, a porch with an arch between pairs of columns.
  [1017181, { front(s) {
    const w = s.face(209, { hi: 10.6 }), c = hex(0xe2dccd); if (!w) return; w.box(w.left, w.right, 0, w.hi - 0.9, 0, 0.16, c); w.box(w.left, w.right, w.hi - 0.9, w.hi, 0, 0.7, c); w.box(-6.4, 6.4, 0, w.hi - 0.9, 0.16, 0.9, c); w.pane(-1.9, 1.9, 1.4, 8.6, hex(0x6f685b), 0.95, true); w.pane(-0.9, 0.9, 1.4, 4.8, hex(0x3c3228), 1); for (const e of [-1, 1]) { w.pane(e * 3.8 - 1.2, e * 3.8 + 1.2, 1.4, 6.2, hex(0x6f685b), 0.95); w.pane(e * 11.6 - 0.8, e * 11.6 + 0.8, 3, 6.4, undefined, 0.22); }
    w.columns([-5, -2.5, 2.5, 5], 1.4, 6.2, 0.33, 1.2, c); for (const e of [-1, 1]) w.box(e * 3.75 - 1.7, e * 3.75 + 1.7, 6.2, 6.9, 0.9, 1.6, c); w.steps(-6, 6, 1.4, 0.9, 6, c);
  } }],
  // The Palm House of the Brooklyn Botanic Garden: a dome of glass over the middle with a lantern on it, ribs of white iron.
  [3337842, { top(s) { const r = s.roof(0, 13.9), g = hex(0x9fbcbd), c = hex(0xe6e9e4); if (!r) return; r.dome(8.6, 11.2, 5.4, g, 20); r.turned([[8.9, 10.9], [8.9, 11.5]], c, 20); r.turned([[4.3, 15.6], [4.3, 18.2]], g, 12); r.turned([[4.6, 18.1], [4.6, 18.6]], c, 12); r.dome(4.4, 18.6, 2.6, g, 12); for (let i = 0; i < 12; i++) { const t = (i / 12) * Math.PI * 2; for (let k = 0; k < 3; k++) { const f = (j: number): [number, number, number] => { const q = (j / 3) * Math.PI / 2; return [Math.cos(t) * Math.cos(q) * 8.7, Math.sin(t) * Math.cos(q) * 8.7, 11.2 + Math.sin(q) * 5.5]; }; r.bar(f(k), f(k + 1), 0.2, c); } } } }],
  // Madison Square Garden: a drum with ribs of concrete between light piers, a glass stair at each corner with plain bright screens.
  [1082908, { top(s) { const r = s.roof(29, 40.8), c = hex(0xc9b9a2); if (!r) return; r.turned([[r.ha + 0.6, 38.6], [r.ha + 0.6, 41.6], [r.ha - 1.2, 41.7]], c, 40); r.turned([[r.ha + 0.2, 37.2], [r.ha + 0.2, 38.6]], hex(0x3b3f43), 40); r.ring(28, r.ha + 0.1, 8, 38.6, 0.8, c); },
    front(s) { const r = s.roof(29, 40.8); r?.ring(140, r.ha + 0.05, 14, 37.4, 0.22, hex(0x8f7560)); all([254, 344, 74, 164], s, (w) => { w.pane(w.left + 0.3, w.right - 0.3, 5.4, 36.6, hex(0x34434c), 0.1); for (let u = w.left + 0.3; u <= w.right - 0.2; u += (w.right * 2 - 0.6) / 6) w.box(u - 0.1, u + 0.1, 5.4, 36.6, 0, 0.3, hex(0x7f8a90)); for (let y = 9; y < 36; y += 4.2) w.box(w.left + 0.3, w.right - 0.3, y - 0.08, y + 0.08, 0, 0.25, hex(0x7f8a90)); w.box(-6.4, 6.4, 13, 24, 0, 0.7, hex(0xcfe0ea)); w.box(w.left, w.right, 4, 5.4, 0, 1.6, hex(0x2c3f63)); w.bays(6, w.left + 0.6, w.right - 0.6, 2, 0.2, 3.7, { glass: DARK }); }, { hi: 37.5 }); } }],
  // One Times Square, rebuilt by 2026: screens one over another on its narrow front, a glass room and the ball's mast (133.6 m) on the roof.
  [1022581, { top(s) {
    const w = s.hull(29), tint = [0xd8e6ee, 0xf0e6cf, 0xdfe3f2, 0xe6efe2], rows = [[7, 17], [18, 33], [34, 51], [52, 69.5]]; rows.forEach(([a, b], i) => w.box(-6.6, 6.6, a, b, -3.4, 0.7, hex(tint[i]))); w.box(-6.9, 6.9, 4.6, 6.6, -3.4, 1.4, hex(0x3a3f45));
    const f = s.face(29, { hi: 102.1 }); if (f) { f.box(f.left + 0.4, f.right - 0.4, 71, 85, 0, 0.7, hex(0xe9e4f0)); f.box(f.left + 0.4, f.right - 0.4, 86, 104, 0, 0.7, hex(0xd8e6ee)); }
    const r = s.roof(29, 102.1); if (!r) return; r.block(r.ha - 1.4, r.hc - 1.4, 102, 109.6, hex(0x5f7480)); r.block(r.ha - 1, r.hc - 1, 109.6, 110.6, hex(0xc9ced0)); r.turned([[0.55, 110.6], [0.4, 122], [0.22, 133.6]], hex(0xe4e6e6), 8); r.turned([[0.1, 125.6], [1.3, 126.2], [1.83, 127.4], [1.3, 128.7], [0.1, 129.3]], hex(0xe6eef4), 12);
  } }],
  // Brookfield Place: each tower has its own head of copper. A dome, a pyramid, a stepped one, one cut off short.
  [1000058, { cut: 183.8, top(s) { const r = s.roof(29, 183.8); r?.turned([[21.4, 183.8], [21.4, 185]], hex(0xb09a86), 28); r?.dome(21.2, 185, 12.5, PATINA, 28); } }],
  [1000059, { crown: [207, 0x93a99c] }], [1000060, { crown: [130, 0x7d9086] }],
  [1000057, { cut: 159.2, top(s) { const r = s.roof(29, 159.2); r?.block(r.ha - 0.3, r.hc - 0.3, 159.2, 174.1, PATINA, 20.8, 20.6); } }],
  // The Carlyle: a cap of green copper on its slender top.
  [1041797, { cut: 115.6, top(s) { const r = s.roof(29, 115.6); if (!r) return; r.block(5.3, 5.3, 115.6, 119.5); r.block(5.7, 5.7, 119.5, 120.1, hex(0xe0d6c0)); r.block(5.3, 5.3, 120.1, 126.4, COPPER, 1.7, 1.7); r.block(1.2, 1.2, 126.4, 128.8, COPPER, 0.5, 0.5); } }],
  // United Palace (1930): tall blind bays under a stepped head between fluted piers on three sides, a wide canopy on Broadway.
  [1063557, { front(s) {
    all([119, 209, 29], s, (w) => { const n = Math.max(2, Math.round((w.right * 2) / 9)), step = (w.right * 2) / n, c = hex(0xdcd2c2); for (let i = 0; i <= n; i++) { const u = w.left + i * step; w.box(Math.max(w.left, u - 1), Math.min(w.right, u + 1), 0, 19.6, 0, 0.7); } for (let i = 0; i < n; i++) { const u = w.left + (i + 0.5) * step; w.box(u - 2.4, u + 2.4, 5, 13.6, 0, 0.25, c); for (let k = 0; k < 4; k++) w.box(u - 2 + k * 0.5, u + 2 - k * 0.5, 13.6 + k, 14.6 + k, 0, 0.3, c); } w.box(w.left, w.right, 19.6, 21, 0, 1); w.box(w.left, w.right, 24, 25.2, 0, 1, hex(0x7fa08f)); });
    const b = s.face(283); if (b) { b.box(b.right - 17, b.right - 1, 4.2, 5.8, 0, 3.2, hex(0x2b2723)); b.text('UNITED PALACE', b.right - 9, 4.5, 1, WHITE, 3.3); b.bays(10, b.left + 1, b.right - 1, 3.4, 0.3, 3.6, { glass: DARK }); }
  } }],
  // Kings Theatre (1929): a tall curved gable of terra cotta with one great window of tracery, the canopy before the doors.
  [3117845, { front(s) {
    const o = s.planes(267)[0]; if (!o || o.hi < 10) return; const w = s.face(267, { hi: o.hi }), c = hex(0xcfc1a4), d = hex(0xb9ab8e); if (!w) return;
    w.box(w.left, w.right, 7, 17.4, 0, 0.5, c); w.box(-5.2, 5.2, 17.4, 20, -0.6, 0.5, c); for (let k = 0; k < 8; k++) { const h = 5.2 * Math.cos(((k + 0.5) / 8) * Math.PI / 2); w.box(-h, h, 20 + k * 0.42, 20.42 + k * 0.42, -0.6, 0.8, c); } for (const e of [-1, 1]) { w.box(e * 6.3 - 0.7, e * 6.3 + 0.7, 7, 18.6, -0.6, 0.9, d); w.turned(e * 6.3, 0.2, [[0.5, 18.6], [0.8, 19.4], [0.7, 20.4], [0.1, 21]], c, 8); w.box(e * 2.6 - 0.35, e * 2.6 + 0.35, 7.4, 17.6, 0.5, 0.8, d); }
    w.pane(-2.1, 2.1, 7.6, 18.6, hex(0xb06a3e), 0.6, true); for (const u of [-1, 0, 1]) w.box(u - 0.09, u + 0.09, 7.6, 17.4, 0.6, 0.75, hex(0x4a3a2c)); w.box(-1.1, 1.1, 21.8, 24, -0.4, 0.9, d);
    w.box(w.left, w.right, 4.2, 6.8, 0, 3.6, hex(0x2a2724)); w.box(w.left - 0.2, w.right + 0.2, 6.8, 7.2, 0, 3.8, GOLD); w.text('KINGS THEATRE', 0, 5, 1.1, WHITE, 3.7); w.bays(5, w.left + 0.8, w.right - 0.8, 1.9, 0.2, 3.6, { glass: DARK });
  } }],
  // New Amsterdam Theatre (1903): its narrow front, the tall upright sign (left blank) over a canopy.
  [1024660, { front(s) { const w = s.face(29, { wide: 12 }); if (!w) return; w.box(w.left, w.right, 4.4, 6.2, 0, 3, hex(0x2d3a5c)); w.box(w.left, w.right, 6.2, 6.5, 0, 3.1, GOLD); w.box(w.right - 1, w.right - 0.3, 8.5, 24, 0.4, 2.6, hex(0xd9cba6)); w.box(w.right - 1.15, w.right - 0.15, 24, 24.6, 0.3, 2.8, GOLD); w.box(w.right - 1.15, w.right - 0.15, 8, 8.5, 0.3, 2.8, GOLD); for (let i = 0; i < 8; i++) w.bays(2, w.left + 0.3, w.right - 1.3, 1.3, 8 + i * 3.6, 10.2 + i * 3.6, { arched: i === 7 }); w.box(w.left, w.right, 36.6, 37.4, 0, 0.8); w.gable(w.left + 0.6, w.right - 0.6, 38.6, 2.6, -1, 0.4); } }],
  [1080745, { crown: [91.5, 0xa98b45] }],       // The Radiator Building: black brick, a gilded top
  [1084771, { crown: [169.5, 0x86a596], top(s) { for (const r of s.roofs(29, 185).slice(0, 2)) r.turned([[1.6, 185], [1.5, 188], [0.1, 191]], COPPER, 8); } }],      // The Waldorf's two towers, 191 m
  [1001025, { crown: [135, 0xc9c0ae] }],        // 14 Wall Street: a stepped pyramid of stone
  // The Williamsburgh Savings Bank Tower: 156 m; four clocks 8.2 m across, a gilded dome.
  [3059183, { cut: 138, top(s) {
    const r = s.roof(84, 138); if (!r) return;
    r.block(6.2, 6.2, 138, 146.5); r.block(4.6, 4.6, 146.5, 149); r.dome(4.3, 149, 4.6, GOLD); r.turned([[0.9, 153], [0.9, 154.6], [0.1, 156]], GOLD, 8);
    all([84, 174, 264, 354], s, (w) => { w.box(-4.8, 4.8, 126, 136.4, -0.5, 0.4); w.disc(0, 131.2, 4.1, WHITE, 0.5, hex(0xa03a2c)); }, { hi: 138 });
  } }],
  // The San Remo: on each tower a round temple with a copper lantern, after the monument of Lysicrates.
  [1028714, { cut: 98, top(s) { for (const r of s.roofs(29, 98).filter((q) => q.ha > 4 && q.hc > 4).slice(0, 2)) { r.block(5.4, 5.4, 98, 103); r.turned([[2.9, 103], [2.9, 110]]); r.ring(10, 3.7, 103, 110, 0.34); r.turned([[4.3, 110], [4.3, 111.2], [3.4, 111.4], [2.2, 114]]); r.turned([[1.9, 113.8], [1.6, 117], [0.1, 122]], COPPER, 8); } } }],
  // Jefferson Market Courthouse, now a library (Frederick Clarke Withers, 1877): brick with bands of stone, steep slate roofs, gables, the fire watch's round
  // tower. The survey has it as one flat block and a shaft; roofs and tower are measured in the laser scan of 2021: eaves 20, ridge 28, tower 54 m.
  [1082668, { cut: 20, top(s) {
    const r = s.whole(0), P = (x: number, z: number, y: number): [number, number, number] => [4.8 - z, x - 1.8, y], apex = P(-6, 4.6, 28), end = P(5.7, 9.7, 28);
    // The great roof: from its peak over the round end to the gable on Sixth Avenue.
    const foot = [[6.6, 2.6], [-2.9, -2.4], [-5.2, -5.3], [-10.9, -3.7], [-13.5, 1.2], [-11.9, 6.4], [-9.2, 11.7], [-0.5, 15.6]].map(([x, z]) => P(x, z, 20));
    r.plane([foot[0], foot[1], apex, end], SLATE); for (let i = 1; i < 6; i++) r.plane([foot[i], foot[i + 1], apex], i % 2 ? SLATE : hex(0x5f656b)); r.plane([foot[6], foot[7], end, apex], SLATE);
    // Gables: where, half as wide, to what height, which way they look, how deep the roof behind them is.
    for (const [x, z, half, top, turn, deep] of [[5.4, 10.2, 5.6, 30, 119, 1.2], [1.2, 17.4, 2.1, 26.4, 119, 4], [9.4, 2.6, 1.7, 25.6, 119, 4], [-0.6, -11.6, 2.3, 25, -8, 4.5]]) {
      const t = (turn * Math.PI) / 180, nx = Math.sin(t), nz = -Math.cos(t), at = (u: number, o: number, y: number) => P(x - nz * u + nx * o, z + nx * u + nz * o, y), look = at(0, 9, 22);
      r.plane([at(-half, 0, 19.6), at(half, 0, 19.6), at(half, 0, 20.4), at(0, 0, top), at(-half, 0, 20.4)], s.wall, look); r.plane([at(-half, 0, 20.4), at(0, 0, top), at(0, -deep, top), at(-half, -deep, 20.4)], SLATE); r.plane([at(half, 0, 20.4), at(0, 0, top), at(0, -deep, top), at(half, -deep, 20.4)], SLATE);
      for (const e of [-1, 1]) r.bar(at(e * half, 0.1, 20.3), at(0, 0.1, top + 0.2), 0.4, STONE);
    }
    // Two chimneys, the turrets at its ends, the iron on the peak.
    r.block(0.8, 1.8, 20, 29, s.wall, 0.8, 1.8, 4.8 - 0.5, 0.7); r.block(0.7, 1.2, 20, 29, s.wall, 0.7, 1.2, 4.8 - 11, -6.6);
    for (const [x, z, w, y, top] of [[-6.2, -9.6, 1.3, 20.6, 25.5], [-4.6, 22.2, 2.3, 19.6, 24.6]]) r.turned([[w, 19], [w, y], [w + 0.2, y], [0.05, top]], SLATE, 8, 4.8 - z, x - 1.8);
    r.turned([[0.35, 27.6], [0.3, 29], [0.08, 30], [0.05, 34]], COPPER, 6, 4.8 - 4.6, -7.8);
    // The tower: round to the gallery at 30 m, then eight sides with a clock in a gable on four of them, and a tall slate cap.
    const a = 4.8 + 10.9, c = 13 - 1.8; r.turned([[4.3, 20], [4.3, 21], [4.4, 21], [4.4, 21.5], [4.3, 21.5], [4.3, 29.2]], s.wall, 18, a, c); r.turned([[4.3, 29.2], [4.9, 30], [4.9, 31], [3.5, 31]], STONE, 18, a, c);
    r.turned([[3.5, 31], [3.5, 40.6]], s.wall, 8, a, c); r.turned([[3.5, 40.6], [3.95, 41], [3.95, 41.4]], STONE, 8, a, c); r.turned([[3.95, 41.4], [0.35, 52.4], [0.3, 53], [0.05, 54.5]], SLATE, 8, a, c);
    r.sides(3.4, (w) => { w.box(-1.7, 1.7, 33.5, 39.4, -0.6, 0.25); w.gable(-1.9, 1.9, 39.4, 3, -2.2, 0.35, STONE, SLATE); w.disc(0, 37, 1.35, WHITE, 0.35, INK); }, a, c);
  }, front(s) { s.face(119)?.bays(6, -13, 13, 1.7, 9, 15.5, { arched: true, frame: STONE }); } }],
  // Staten Island's Borough Hall (Carrere & Hastings, 1906): brick and limestone, steep slate roofs with copper dormers over the middle and both wings, a clock
  // tower. Heights from the laser scan of 2021: eaves 17 (middle) and 19 m (wings), roofs 26 and 23.5 m, tower 39 m without its pole.
  [5000063, { cut: 17, top(s) {
    const r = s.whole(-31.5), green = hex(0x8fae9f), lead = hex(0xb9bab4), lime = hex(0xcfc7b4), K = (v: number) => 7.55 - v, box = (u0: number, u1: number, v0: number, v1: number) => [K(v1), K(v0), u0 - 17.55, u1 - 17.55];
    r.hip(box(1.6, 24, -10.6, 25), 17, box(3.4, 21.8, -10.6, 25), 21, SLATE); r.hip(box(3.4, 21.8, -10.6, 25), 21, box(6, 18.6, -8.6, 22.8), 26, SLATE, lead);
    for (const [u0, u1, v0, v1] of [[4.8, 33.6, -22.4, -9.2], [3.1, 32.1, 24.5, 37.5]]) {
      const b = box(u0, u1, v0, v1), am = (b[0] + b[1]) / 2, cm = (b[2] + b[3]) / 2, ha = (b[1] - b[0]) / 2, hc = (b[3] - b[2]) / 2;
      r.block(ha, hc, 17, 18.6, s.wall, ha, hc, am, cm); r.block(ha + 0.35, hc + 0.35, 18.6, 19, lime, ha + 0.35, hc + 0.35, am, cm); r.hip(b, 19, [b[0] + 3, b[1] - 3, b[2] + 3, b[3] - 3], 23.5, SLATE, lead);
      // Dormers on the three sides that are free: three at the end, five along the outer side.
      for (const k of [-1, 0, 1]) r.dormer(am + k * 3.6, b[3] - 0.9, 0, 1, 1.6, 19.4, 22, 2, green); const out = v0 < 0 ? 1 : -1; for (let k = -2; k <= 2; k++) r.dormer(out > 0 ? b[1] - 0.9 : b[0] + 0.9, cm + k * 5, out, 0, 1.6, 19.4, 22, 2, green);
    }
    for (let k = 0; k < 7; k++) { const a = K(-5.5 + k * 4.4); r.dormer(a, 23.1 - 17.55, 0, 1, 1.7, 17.4, 20.2, 2.4, green); if (k > 0 && k < 6) r.dormer(a, 20.6 - 17.55, 0, 1, 1.2, 21.6, 23.3, 2, green); if (k < 2 || k > 4) r.dormer(a, 2.4 - 17.55, 0, -1, 1.7, 17.4, 20.2, 2.4, green); }
    // The shaft of the elevators, the tower: brick to 30.5 m, then stone with a clock on each side, a low roof and a pole.
    r.block(2.9, 2.7, 20, 29, s.wall, 2.9, 2.7, K(-8.2), 15.3 - 17.55);
    const a = 0.5, c = -12.75; r.block(3.5, 3.2, 17, 30.5, s.wall, 3.5, 3.2, a, c); r.block(3.6, 3.3, 30.5, 35.6, lime, 3.6, 3.3, a, c); r.block(4.2, 3.9, 35.6, 36.4, lime, 4.2, 3.9, a, c); r.block(3.4, 3.1, 36.4, 37.4, lead, 2, 1.8, a, c); r.block(1.2, 1.2, 37.4, 39, green, 0.5, 0.5, a, c); r.turned([[0.08, 39], [0.05, 46]], WHITE, 5, a, c);
    for (const [i, j] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const w = r.side(i, j, (i ? 3.6 : 3.3) + 0.05, 3, 0, 0, a, c); w.disc(0, 33.4, 1.35, WHITE, 0.15, INK); w.disc(0, 33.4, 1.6, hex(0xb5ab95), 0.05); }
  }, front(s) {
    // Toward the harbor: columns before two floors of the middle, a beam over them.
    const w = s.face(58.5), lime = hex(0xcfc7b4); if (!w) return; w.box(-14.6, 14.6, 15, 16.9, 0, 0.8, lime); w.box(-14.6, 14.6, 7, 7.5, 0, 0.8, lime); for (const u of [-11.4, -6.85, -2.3, 2.3, 6.85, 11.4]) w.columns([u - 0.75, u + 0.75], 7.5, 15, 0.42, 0.45, lime);
  } }],
  // The Alice Austen House ("Clear Comfort", begun about 1690): one floor under a long shingle roof, dormers with pointed gables, a wing to the west. Ridge 6.8 m, eaves
  // 2.8 (over the porch) and 4.6 m (laser scan of 2021, photographs). The wing is under trees in the scan: its ridge is read off a photograph.
  [5042188, { cut: 2.8, wall: 0xe9e6dc, kind: 'frame', top(s) {
    const r = s.whole(-32), P = (u: number, v: number, y: number): [number, number, number] => [-12.6 - v, u - 3.75, y], roof = hex(0x77716a), v0 = -22.3, v1 = -2.9, R = 6.7;
    r.plane([P(12.7, v0, 2.7), P(12.7, v1, 2.7), P(R, v1, 6.8), P(R, v0, 6.8)], roof); r.plane([P(3.6, v0, 4.4), P(3.6, v1, 4.4), P(R, v1, 6.8), P(R, v0, 6.8)], roof); r.plane([P(3.9, v0, 2.8), P(3.9, v1, 2.8), P(3.9, v1, 4.6), P(3.9, v0, 4.6)], s.wall, P(-9, -12, 3));
    for (const [v, o] of [[v0, -40], [v1, 20]]) r.plane([P(3.9, v, 2.8), P(3.9, v, 4.6), P(R, v, 6.8), P(12.5, v, 2.8)], s.wall, P(7, o, 4));
    const W = -15.2; r.plane([P(-5.1, W - 3.6, 3.1), P(4.6, W - 3.6, 3.1), P(4.6, W, 6), P(-5.1, W, 6)], roof); r.plane([P(-5.1, W + 3.6, 3.1), P(4.6, W + 3.6, 3.1), P(4.6, W, 6), P(-5.1, W, 6)], roof); r.plane([P(-5, W - 3.4, 2.8), P(-5, W + 3.4, 2.8), P(-5, W + 3.4, 3.2), P(-5, W, 5.9), P(-5, W - 3.4, 3.2)], s.wall, P(-20, W, 3)); for (const e of [-3.4, 3.4]) r.plane([P(-5, W + e, 2.8), P(3.9, W + e, 2.8), P(3.9, W + e, 3.3), P(-5, W + e, 3.3)], s.wall, P(0, W + e * 9, 3));
    const dormer = (u: number, v: number, j: number, y: number) => { r.dormer(-12.6 - v, u - 3.75, 0, j, 1.3, y, y + 1.4, 1.7, s.wall); for (const e of [-1, 1]) r.plane([P(u + j * 0.25, v + e * 0.95, y + 1.25), P(u + j * 0.25, v, y + 2.1), P(u - j * 2, v, y + 2.1), P(u - j * 2, v + e * 0.95, y + 1.25)], roof); r.plane([P(u + j * 0.02, v - 0.65, y + 1.4), P(u + j * 0.02, v + 0.65, y + 1.4), P(u + j * 0.02, v, y + 2)], s.wall, P(u + j * 9, v, y)); };
    for (const v of [-19.4, -14.2, -7.4]) dormer(10.7, v, 1, 3.7); for (const v of [-9.8, -5]) dormer(4, v, -1, 4.2);
    for (const [u, v, y] of [[R, -4, 8.6], [-4.2, W, 7.4]]) { r.block(0.55, 0.45, y - 3, y, hex(0x8a5a48), 0.55, 0.45, -12.6 - v, u - 3.75); r.turned([[0.16, y], [0.14, y + 0.7]], hex(0xb79a6a), 6, -12.6 - v, u - 3.75); }
  } }],
  // The Conference House (Christopher Billopp, about 1680): field stone, two floors under a steep roof that comes down low behind, where the wall is of boards. Ridge
  // 11.8 m, eaves 7.4 in front and 3.2 m behind (laser scan of 2021).
  [5087656, { cut: 0.4, wall: 0x9a8f7d, top(s) {
    const r = s.whole(-22), P = (u: number, v: number, y: number): [number, number, number] => [-11.95 - v, u - 11.9, y], roof = hex(0x5b5d62), boards = hex(0xe6e3da), v0 = -19, v1 = -4.9;
    r.plane([P(5.1, v0, 0.4), P(5.1, v1, 0.4), P(5.1, v1, 7.4), P(5.1, v0, 7.4)], s.wall, P(-9, -12, 5)); r.plane([P(18.7, v0, 0.4), P(18.7, v1, 0.4), P(18.7, v1, 3.3), P(18.7, v0, 3.3)], boards, P(40, -12, 2)); r.plane([P(4.8, v0 - 0.2, 7.2), P(4.8, v1 + 0.2, 7.2), P(10, v1 + 0.2, 11.8), P(10, v0 - 0.2, 11.8)], roof); r.plane([P(19, v0 - 0.2, 3), P(19, v1 + 0.2, 3), P(10, v1 + 0.2, 11.8), P(10, v0 - 0.2, 11.8)], roof);
    for (const [v, o] of [[v0, -40], [v1, 20]]) { const look = P(10, o, 5); r.plane([P(5.1, v, 0.4), P(5.1, v, 7.4), P(10, v, 11.8), P(13.4, v, 8.45), P(13.4, v, 0.4)], s.wall, look); r.plane([P(13.4, v, 0.4), P(13.4, v, 8.45), P(18.7, v, 3.3), P(18.7, v, 0.4)], boards, look); const w = r.side(o < 0 ? 1 : -1, 0, 0, 5, 0, 0, -11.95 - v, 9.3 - 11.9); for (const u of [-2.4, 2.4]) for (const y of [1.9, 5.1]) { w.pane(u - 0.5, u + 0.5, y, y + 1.8, WHITE, 0.05); w.pane(u - 0.38, u + 0.38, y + 0.12, y + 1.68, undefined, 0.1); } w.pane(-0.35, 0.35, 8.7, 9.8); }
    const f = r.side(0, -1, 6.8, 7, 0, 0); for (let i = 0; i < 5; i++) { const u = -5.6 + i * 2.8; for (const y of i === 2 ? [4.9] : [1.7, 4.9]) { f.pane(u - 0.62, u + 0.62, y, y + 2.1, WHITE, 0.05); f.pane(u - 0.48, u + 0.48, y + 0.15, y + 1.95, undefined, 0.1); } } f.pane(-0.75, 0.75, 1, 3.9, WHITE, 0.05); f.box(-1.1, 1.1, 0, 1, 0, 1.3);
    for (const v of [v0 + 0.7, v1 - 0.7]) r.block(0.5, 0.9, 10.5, 13.2, hex(0x8a5a48), 0.5, 0.9, -11.95 - v, 10 - 11.9);
  } }],
  // Ellis Island: copper caps with spires on the four towers, three great arches in each long side.
  [1085964, { top(s) { for (const r of s.roofs(45, 33).filter((q) => q.ha > 2 && q.hc > 2).slice(0, 4)) r.turned([[3.9, 33], [3.6, 34.2], [3, 36.4], [1.9, 38], [0.7, 39], [0.5, 41], [0.05, 43]], COPPER, 10); },
    front(s) { all([135, 315], s, (w) => w.bays(3, -20, 20, 8.6, 7, 24.5, { arched: true, frame: hex(0xe0d8c6) }), { hi: 27 }); } }],
  // Brooklyn's Borough Hall: six Ionic columns, a wide flight of steps, a cast iron cupola with Justice on it.
  [3000256, { cut: 25, porch: [{ turn: 4, deep: 4.3 }], top(s) {
    const r = s.roof(4, 25), c = hex(0xd8d8d0); if (!r) return; r.block(3.6, 3.6, 25, 27.5, c); r.turned([[2.2, 27.5], [2.2, 33.5]], c); r.ring(8, 2.8, 27.5, 33.5, 0.26, c); r.turned([[3.3, 33.5], [3.3, 34.2], [2.8, 34.4]], c); r.dome(2.7, 34.4, 2.8, c); r.turned([[0.8, 37], [0.8, 38], [0.5, 38.2], [0.55, 40], [0.05, 42]], hex(0xb9a468), 8);
  }, front(s) { s.face(4)?.temple({ n: 6, r: 0.7, u0: -9.1, u1: 9.1, y0: 4.2, y1: 14.6, beam: 2.4, rise: 3.4, deep: 4.3, steps: 13 }); } }],
  // Grant's Tomb: 46 m; six Doric columns before the door, a drum with a ring of columns, a stepped cone.
  [1057391, { cut: 20, top(s) {
    const r = s.roof(21, 20); if (!r) return;
    r.block(11.5, 11.5, 20, 21.5); r.turned([[10.6, 21.5], [10.6, 24.5], [10.2, 24.6]], undefined, 24); r.turned([[8, 24.5], [8, 34]], undefined, 20); r.ring(24, 9.2, 24.6, 33.4, 0.5); r.turned([[10.1, 33.4], [10.1, 35.8], [9.2, 36], [8.6, 37.5], [2.2, 44.6], [1.6, 44.7], [1.4, 45.8], [0.1, 46]], undefined, 24);
  }, front(s) { const w = s.face(201); if (!w) return; w.temple({ n: 6, r: 0.8, u0: -9, u1: 9, y0: 2.6, y1: 11.2, beam: 2.8, deep: 6, steps: 9 }); w.box(-6.5, 6.5, 14, 15.2, 0, 5.6); all([21, 111, 291], s, (f) => f.bays(5, -10, 10, 1.6, 8, 11, { glass: DARK })); } }],
  // Federal Hall: a Doric temple of marble, eight columns 9.8 m high at both ends, one roof from gable to gable.
  [1001020, { cut: 15.6, porch: [{ turn: 216, deep: 4.5 }, { turn: 36, deep: 3.5 }], front(s) {
    const roof = hex(0xa9aaa4), w = s.face(216), n = s.face(36);
    if (w) { w.temple({ n: 8, r: 0.88, y0: 3.6, y1: 13.4, beam: 2.2, rise: 3.8, deep: 4.5, steps: 16, roof }); w.gable(w.left - 0.6, w.right + 0.6, 15.6, 3.8, -48, 0, undefined, roof); w.box(-1.1, 1.1, 0, 3.2, 6.5, 8.7); w.columns([0], 3.2, 6.6, 0.55, 7.6, hex(0x4a4438)); }
    n?.temple({ n: 8, r: 0.88, y0: 1.2, y1: 13.4, beam: 2.2, rise: 3.8, deep: 3.5, steps: 5, roof });
    all([126, 306], s, (f) => { f.bays(9, f.left + 4, f.right - 4, 1.9, 6.4, 11.6); f.box(f.left, f.right, 13.8, 15.6, 0, 0.6); });
  } }],
  // The Stock Exchange: six Corinthian columns 16 m high over two floors of doors, glass behind them, the gable with its figures.
  [1078981, { front(s) {
    const w = s.face(116); if (!w) return;
    w.box(w.left, w.right, 0, 40, -1, 0.3); w.pane(-16, 16, 10.6, 26, hex(0x56666d), 0.36); for (let i = -4; i <= 4; i++) w.box(i * 3.4 - 0.12, i * 3.4 + 0.12, 10.6, 26, 0, 0.42, DARK);
    w.temple({ n: 6, r: 0.85, u0: -16.7, u1: 16.7, y0: 10.2, y1: 26.4, beam: 3.2, rise: 6.4, deep: 2.6, shade: false }); w.bays(7, -16, 16, 2.6, 0.6, 7.6, { arched: true, out: 2.8 }); for (const q of [-1, 1]) for (const y of [2, 13, 20, 31]) w.pane(q * 18.8 - 0.8, q * 18.8 + 0.8, y, y + 3.4, undefined, 0.36);
    w.text('NEW YORK STOCK EXCHANGE', 0, 27.4, 1.3, hex(0x8d8676), 3.12, 0.8);
  } }],
  // The old Custom House: columns between the windows all round, higher than three floors.
  [1000042, { front(s) { all([1, 84, 280, 181], s, (w) => { const n = Math.max(4, Math.round((w.right - w.left) / 5.2)), us = Array.from({ length: n }, (_, i) => w.left + 1.4 + ((w.right - w.left - 2.8) * i) / (n - 1)); w.columns(us, 6.6, 20.6, 0.62, 0.8); w.box(w.left, w.right, 20.6, 22.6, 0, 1.6); w.box(w.left, w.right, 5.8, 6.6, 0, 1.6); }); } }],
  // The State Supreme Court: ten Corinthian columns over a flight of steps the whole width of the porch.
  [1085748, { porch: [{ turn: 286, deep: 6 }], front(s) { s.face(286, { hi: 31 })?.temple({ n: 10, r: 0.85, u0: -20.5, u1: 20.5, y0: 6.4, y1: 20.6, beam: 4, rise: 6.4, deep: 6, steps: 18 }); } }],
  // Low Library: ten Ionic columns, a dome of stone.
  [1084472, { crown: [32.5, 0xc4beb0], porch: [{ turn: 209, deep: 4.5 }], front(s) { const w = s.face(209, { hi: 21 }); if (!w) return; w.temple({ n: 10, r: 0.62, u0: -16, u1: 16, y0: 4.6, y1: 16.4, beam: 3, deep: 4.5, steps: 13 }); w.box(-16, 16, 19.4, 21, -1, 3); all([29, 119, 299], s, (f) => f.bays(5, -14, 14, 2.2, 8, 14, { arched: true })); } }],
  // The Farley post office: twenty Corinthian columns, 31 steps the width of two blocks' street.
  [1084820, { front(s) { const w = s.face(119); if (!w) return; w.temple({ n: 20, r: 0.72, u0: -43, u1: 43, y0: 4.6, y1: 16.6, beam: 3.4, deep: 2.4, steps: 12 }); for (const q of [-1, 1]) w.pane(q * 51 - 2.6, q * 51 + 2.6, 5.4, 15, hex(0x5c5a55), 0.1, true); } }],
  // Tweed Courthouse: a porch of four columns with a gable, at the head of its steps.
  [1079146, { front(s) { s.face(31)?.temple({ n: 4, r: 0.75, u0: -8, u1: 8, y0: 5.4, y1: 17.2, beam: 2.4, rise: 4, deep: 2.6, steps: 14 }); } }],
  // 55 Wall Street: two rows of twelve columns, one on the other.
  [1000827, { front(s) { const w = s.face(203); if (!w) return; for (const [a, b, r] of [[1.6, 14.6, 0.72], [17.4, 28.4, 0.62]]) w.temple({ n: 12, r, u0: w.left + 1, u1: w.right - 1, y0: a, y1: b, beam: 2.4, deep: 2 }); } }],
  // Lincoln Center, all travertine: the opera's five arches of glass, the concert hall's row of tapered piers, the ballet's four pairs.
  // After dark the lobbies glow; in the opera's hang the two murals of Chagall, seen from the plaza the red one on the left (south), the yellow one on the right.
  [1081022, { front(s) { const w = s.face(119); if (!w) return; for (let i = 0; i < 5; i++) { const u = w.left + 1 + ((w.right - w.left - 2) * (i + 0.5)) / 5; w.lobby(u - 4.35, u + 4.35, 0, 25.6, hex(0x5f5a4c), 0.11, true, i === 0 ? 'red' : i === 4 ? 'yellow' : null); } for (let i = 0; i <= 5; i++) { const u = w.left + 1 + ((w.right - w.left - 2) * i) / 5; w.box(u - 0.5, u + 0.5, 0, 21.4, 0, 1.4); } w.box(w.left, w.right, 26.4, 29.3, 0, 1.6); } }],
  [1081023, { front(s) { all([29, 119, 209, 299], s, (w) => { w.lobby(w.left + 0.4, w.right - 0.4, 0, 20.6, hex(0x4e5a60), 0.1); const n = w.right > 35 ? 11 : 8; for (let i = 0; i < n; i++) { const u = w.left + 0.9 + ((w.right - w.left - 1.8) * i) / (n - 1); w.box(u - 0.55, u + 0.55, 0, 20.6, 0, 1.1); } w.box(w.left - 1, w.right + 1, 20.6, 23.6, 0, 1.4); }); } }],
  [1028831, { front(s) { const w = s.face(29); if (!w) return; w.lobby(w.left + 6, w.right - 6, 0, 16.6, hex(0x4e5a60), 0.1); for (const u of [-18, -6, 6, 18]) for (const q of [-1.1, 1.1]) w.box(u + q - 0.45, u + q + 0.45, 0, 16.6, 0, 1.6); w.box(w.left, w.right, 16.6, 22.4, 0, 1.8); } }],
  // Temple Emanu-El: one great arch toward the avenue, in it the rose window over five lancets, three doors.
  [1041153, { front(s) {
    const w = s.face(299); if (!w) return; const m = (w.left + w.right) / 2;
    w.pane(m - 6, m + 6, 0, 33, hex(0xa79c86), 0.08, true); w.disc(m, 24.4, 4.4, hex(0x4a5360), 0.16); w.disc(m, 24.4, 1, hex(0xbfb39b), 0.2); w.bays(5, m - 5, m + 5, 1.1, 9, 18, { arched: true, frame: null, glass: hex(0x4a5360), out: 0.08 }); w.bays(3, m - 5.4, m + 5.4, 2, 0, 5, { arched: true, glass: hex(0x5a4532), out: 0.08 });
    all([209, 29], s, (f) => f.bays(6, f.left + 4, f.right - 4, 2.6, 9, 24, { arched: true, glass: hex(0x4a5360) }));
  } }],
  // The public library at Grand Army Plaza: a portal 15 m high with gilded figures.
  [3029665, { front(s) {
    const w = s.face(304); if (w) { w.box(-7, 7, 0, 17.4, -1.5, 0.5); w.pane(-4.4, 4.4, 1, 15.6, hex(0x5a4c2c), 0.56); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) w.pane(-3.7 + j * 2.7, -1.7 + j * 2.7, 4 + i * 2.3, 5.6 + i * 2.3, GOLD, 0.62); for (const q of [-1, 1]) w.pane(q * 5.7 - 0.7, q * 5.7 + 0.7, 1, 16, hex(0xb99a52), 0.56); }
    all([61, 241], s, (f) => f.bays(16, f.left + 5, f.right - 5, 1.7, 4, 14.5, { glass: DARK }));
  } }],
  // The Academy of Music: five tall arches over the doors, cream brick and terra cotta.
  [3059185, { front(s) {
    const w = s.face(171); if (w) { w.bays(5, -20, 20, 4.6, 9, 18.5, { arched: true, frame: hex(0xe6dcc4) }); w.bays(5, -20, 20, 4, 0.2, 5, { glass: DARK }); w.box(w.left, w.right, 6.4, 7.2, 0, 2.4); w.box(w.left, w.right, 21.4, 22.4, 0, 0.9); }
    all([81, 261], s, (f) => { f.bays(9, f.left + 3, f.right - 3, 2, 9, 14, { arched: true, frame: hex(0xe6dcc4) }); f.bays(9, f.left + 3, f.right - 3, 1.8, 1.4, 5); });
  } }],
  // The Historical Society: columns on the park side.
  [1028816, { front(s) { const w = s.face(119); if (!w) return; w.temple({ n: 7, r: 0.66, u0: -17.6, u1: 17.6, y0: 6.4, y1: 16.2, beam: 2.2, deep: 1.7, shade: false }); w.bays(6, -16.6, 16.6, 3, 8, 14, { glass: DARK }); w.bays(8, -25, 25, 1.7, 1.6, 4.4, { glass: DARK }); all([29, 209, 299], s, (f) => f.bays(6, f.left + 3, f.right - 3, 2.6, 8, 14, { glass: DARK })); } }],
  // The Eldridge Street Synagogue: a rose window over five small arches.
  [1003778, { front(s) { const w = s.face(299) ?? s.face(119); if (!w) return; w.disc(0, 13.4, 2.6, hex(0xe0d2b0), 0.1); w.disc(0, 13.4, 2.2, hex(0x3f4a5c), 0.14); } }],
  // The lighthouse at the north tip of Roosevelt Island: eight sides of gray gneiss, a lantern on a ring of corbels.
  [1090953, { cut: 11.4, top(s) { const r = s.roof(29, 11.4); if (r) { r.turned([[2.1, 11.4], [2.7, 12.2], [2.7, 13]], undefined, 8); r.turned([[1.5, 13], [1.5, 14.8]], hex(0x4a5560), 8); r.turned([[1.8, 14.8], [0.2, 16.6], [0.05, 17.4]], hex(0x3a3d40), 8); } } }],
  // The MetLife Building's name, on the side of each avenue end.
  [1085630, { top(s) { all([29, 209], s, (w) => { w.box(-17, 17, 229.4, 238.6, 0, 0.5, hex(0x8a867f)); w.text('METLIFE', 0, 231, 6, WHITE, 0.6); }, { hi: 242 }); } }],
  // Radio City: two upright signs on Sixth Avenue, and the marquee around the corner of 50th Street. (That front belongs to 1270 Avenue of the Americas.)
  [1083861, { front(s) {
    const red = hex(0xc8352b), cream = hex(0xf3e6c4), blue = hex(0x2f4e8c), w = s.face(299, { hi: 32 }), n = s.face(209, { hi: 27 });
    const roof = (f: NonNullable<typeof w>, u0: number, u1: number) => { f.box(u0, u1, 5, 7.6, 0, 3.4, blue); f.box(u0, u1, 7.6, 7.9, 0, 3.6, red); f.text('RADIO CITY MUSIC HALL', (u0 + u1) / 2, 5.6, 1.4, cream, 3.5, 0.8); };
    if (w) { for (const u of [w.right - 1.6, w.right - 21]) w.blade('RADIO CITY', u, 10, 34, 2.4, hex(0x9c2f2a), cream); roof(w, w.right - 24, w.right + 3.4); } if (n) roof(n, n.left, n.right - 6);
  } }],
  // The Apollo Theater's upright sign and marquee on 125th Street.
  [1058654, { front(s) { const w = s.face(209, { wide: 20 }); if (!w) return; w.bays(4, -6.6, 6.6, 2.5, 8.6, 12.4, { glass: DARK }); w.bays(4, -6.6, 6.6, 2.5, 14, 17, { glass: DARK }); w.blade('APOLLO', 0, 8, 20, 2.2, hex(0xb3392c), hex(0xf4d98a)); w.box(-5.5, 5.5, 4, 5.8, 0, 3, hex(0xb3392c)); w.text('APOLLO', 0, 4.35, 1.1, WHITE, 3.1); } }],
  // Trinity Church: door, window, clock and belfry on the tower, pointed windows along the nave.
  [1001028, { front(s) {
    const g = hex(0x3c4048), w = s.face(122, { hi: 46 });
    if (w) { w.pane(-3, 3, 0.5, 11, hex(0x57463b), 0.1, true); w.pane(-1.5, 1.5, 0.5, 6.4, hex(0x6b4a30), 0.2, true); w.pane(-1.9, 1.9, 13, 24, g, 0.1, true); w.disc(0, 28.4, 1.35, INK, 0.12, GOLD); for (const u of [-1.5, 1.5]) w.pane(u - 0.8, u + 0.8, 32, 43, g, 0.1, true); }
    const nave = (f: NonNullable<typeof w>) => f.bays(7, f.left + 3, f.right - 3, 2.2, 17, 27, { arched: true, glass: g }); all([212], s, nave, { hi: 31 }); all([32], s, nave, { hi: 46 }); all([32, 212], s, (f) => f.bays(6, f.left + 2, f.right - 2, 2, 3.4, 9.5, { arched: true, glass: g }), { hi: 12 });
  } }],
  // Grace Church, of white marble: a spire of 70 m, a rose window over the door.
  [1008997, { top(s) { const r = s.roof(282, 39); if (!r) return; r.block(3.5, 3.5, 39, 40.4); r.turned([[3.1, 40.4], [2.5, 47], [2.6, 47.4], [0.12, 69], [0.05, 70]], undefined, 8); for (const a of [-1, 1]) for (const c of [-1, 1]) r.turned([[0.6, 39], [0.5, 43], [0.05, 47]], undefined, 6, a * 3.3, c * 3.3); },
    front(s) { const g = hex(0x474c58), w = s.face(282, { hi: 39 }); if (w) { w.pane(-1.6, 1.6, 0.4, 6.4, hex(0x6b4a30), 0.12, true); w.disc(0, 12.4, 2, g, 0.12); for (const u of [-1.3, 1.3]) w.pane(u - 0.6, u + 0.6, 24, 34, g, 0.12, true); } all([12, 192], s, (f) => f.bays(4, f.left + 1, f.right - 1, 1.8, 5, 13, { arched: true, glass: g }), { hi: 18 }); all([12, 192], s, (f) => f.bays(4, f.left + 1, f.right - 1, 1.7, 2.6, 6.8, { arched: true, glass: g }), { hi: 9 }); } }],
  // Saint Thomas: one tower at the corner, the great door beside it under a rose window.
  [1034531, { top(s) { const r = s.roof(119, 45); if (r) for (const a of [-1, 1]) for (const c of [-1, 1]) r.turned([[1, 45], [0.9, 48], [0.1, 52]], undefined, 6, a * (r.ha - 1), c * (r.hc - 1)); },
    front(s) {
      const g = hex(0x474c58), w = s.face(119, { hi: 45 }), q = s.face(119, { hi: 16 });
      if (q) { q.pane(-4.4, 4.4, 0, 14.6, hex(0x9c927e), 0.1, true); q.bays(2, -3.2, 3.2, 2.2, 0, 7, { arched: true, glass: hex(0x5a4532), out: 0.1 }); }
      if (w) { const m = w.left + 5, d = 2.8; for (const u of [-1.6, 1.6]) { w.pane(m + u - 0.9, m + u + 0.9, 28, 41, g, 0.1, true); w.pane(m + u - 0.8, m + u + 0.8, 14, 23, g, 0.1, true); } w.disc(d, 22.4, 3.5, g, 0.12); w.disc(d, 22.4, 0.8, s.wall, 0.16); }
      all([209], s, (f) => f.bays(9, f.left + 14, f.right - 3, 2.6, 4, 12.6, { arched: true, glass: g }), { hi: 17 }); all([29, 209], s, (f) => f.bays(9, f.left + 6, f.right - 6, 3, 20, 29.4, { arched: true, glass: g }), { hi: 32 });
    } }],
  // Central Synagogue: two eight-sided towers with onions of green copper and gold, 37 m high; a rose window between them.
  [1036488, { top(s) { const w = s.face(118); if (!w) return; for (const q of [-1, 1]) { const u = q * 11.2; w.turned(u, -3, [[2.7, 24], [2.7, 31], [3.2, 31.3], [3.1, 32]], undefined, 8); w.turned(u, -3, [[2.3, 32], [2.7, 33.4], [2.2, 35.2], [1, 36.4], [0.25, 37], [0.2, 38.4], [0.05, 39]], COPPER, 12); w.turned(u, -3, [[2.75, 33.2], [2.78, 33.5], [2.7, 33.8]], GOLD, 12); } },
    front(s) { const w = s.face(118); if (!w) return; w.disc(0, 14.6, 3.1, hex(0xb9a88c), 0.1); w.disc(0, 14.6, 2.7, hex(0x4a4a5a), 0.14); w.bays(3, -5.4, 5.4, 1.9, 0.4, 5.4, { arched: true, glass: hex(0x5a4030), frame: hex(0xc9b896) }); } }],
  // St. Vartan's: a drum with a cone of gilded metal.
  [1081682, { top(s) { const r = s.roof(29, 37); if (r) r.turned([[7.9, 35.4], [7.9, 37], [7.4, 37.1], [0.2, 45.5], [0.1, 47.5]], hex(0xc8ae58), 16); }, front(s) { all([29, 119, 209, 299], s, (f) => f.bays(3, f.left + 2, f.right - 2, 0.8, 6, 15, { arched: true, frame: null, glass: DARK }), { hi: 23 }); } }],
  // St. James in Brooklyn: a green lantern on the tower.
  [3250346, { top(s) { const r = s.roof(272, 26); if (r) { r.block(2.6, 2.6, 26, 27, COPPER); r.turned([[1.9, 27], [1.9, 31.4], [2.3, 31.6], [2.1, 32]], COPPER, 8); r.dome(1.9, 32, 2.2, COPPER, 10); r.turned([[0.4, 34], [0.3, 36], [0.05, 37.5]], GOLD, 6); } } }],
  // 550 Madison Avenue: the gable with the round notch, 197 m.
  [1035769, { top(s) { const w = s.face(299, { hi: 187 }); if (!w) return; const deep = 28, h = w.right, l: [number, number][] = [[-h, 187]]; for (let i = 0; i <= 10; i++) { const a = Math.PI + (i / 10) * Math.PI; l.push([Math.cos(a) * 5.2, 195.4 + Math.sin(a) * 5]); } l.push([h, 187]); w.profile(l, 186, -deep, 0, undefined, hex(0x8f7a70)); } }],
  // The Museum of the City of New York: a white porch between its wings.
  [1074157, { front(s) { s.face(299, { hi: 22, wide: 20 })?.temple({ n: 4, r: 0.55, u0: -6, u1: 6, y0: 4.6, y1: 17, beam: 1.8, rise: 3, deep: 2.2, steps: 8, color: hex(0xe8e3d6), shade: false }); } }],
  // The Hispanic Society on Audubon Terrace: Ionic columns between the windows.
  [1081864, { front(s) { const w = s.face(29); if (w) { const us = Array.from({ length: 12 }, (_, i) => w.left + 3 + ((w.right - w.left - 6) * i) / 11); w.columns(us, 5.6, 14, 0.5, 0.7); w.box(w.left, w.right, 14, 15.8, 0, 1.3); } } }],
  // Yankee Stadium: its name in gold over the gate.
  [2114490, { front(s) { all([204, 294, 114], s, (w) => w.text('YANKEE STADIUM', 0, 21.6, 2.6, hex(0xd9b64e), 0.5)); } }],
  // Green-Wood's gate: a spire of 28 m between two of 21 (laser survey), an arch on either side of it under a gable of openwork.
  [3395901, { top(s) {
    const r = s.roof(349); if (!r) return; for (const [c, h, w] of [[4, 28.3, 1.9], [-5, 20.7, 1.4], [13, 20.7, 1.4], [-26.5, 14, 0.9], [24, 17, 0.9]]) { r.block(w, w, 11, h * 0.62, undefined, w * 0.94, w * 0.94, 0, c); r.turned([[w * 1.05, h * 0.62], [w * 0.5, h * 0.82], [0.05, h]], undefined, 8, 0, c); for (const a of [-1, 1]) for (const q of [-1, 1]) r.turned([[w * 0.2, h * 0.5], [w * 0.2, h * 0.66], [0.02, h * 0.76]], undefined, 5, a * w, c + q * w); }
    r.side(1, 0, r.ha + 0.1, 3, 0, 0).disc(-4, 14.5, 1.1, WHITE, 0.1, INK);
  }, front(s) { const r = s.roof(349); if (r) for (const e of [-1, 1]) { const w = r.side(e, 0, r.ha + 0.05, 9, 0, 0); for (const c of [-0.5, 8.5]) { w.pane(-e * c - 2.5, -e * c + 2.5, 0, 8.4, hex(0x2c2623), 0.08, true); w.gable(-e * c - 3.2, -e * c + 3.2, 9, 5.6, -0.6, 0.35); } } } }],
  // The Staten Island light: 30.7 m to the top of its lantern.
  [5037281, { cut: 23, top(s) { s.roof(0, 23)?.turned([[3.9, 22.7], [3.9, 24], [1.7, 24.1], [1.7, 27.8], [2, 27.9], [0.3, 30], [0.05, 30.7]], hex(0xd9d6cc), 10); } }],
  // Kennedy Airport's control tower: a cab of dark glass on a shaft of concrete.
  [4542152, { crown: [84.5, 0x3c4a54] }],
  // St. Nicholas at Liberty Park (Calatrava, 2022): a round nave of white marble under a low ribbed dome.
  [1090245, { cut: 18, top(s) { const r = s.roof(30, 18); if (!r) return; r.turned([[7.4, 18], [7.4, 20.6], [7, 20.7]], WHITE, 20); r.dome(7, 20.6, 2.4, WHITE, 20); r.ring(20, 7.3, 18, 20.6, 0.22, hex(0xd9d6cc)); } }],
  // The clock tower of One Main Street, DUMBO: a clock of glass on each side.
  [3346104, { top(s) { const r = s.roof(2, 81); if (r) r.sides(9.25, (w) => w.disc(0, 75.6, 2.1, WHITE, 0.05, INK)); } }],
  // Gould Memorial Library over the Hall of Fame: a low dome of copper, six columns before the door.
  [2100243, { top(s) { const r = s.roof(25, 30); if (r) { r.turned([[10.8, 28], [10.8, 30.4], [10.2, 30.6]], undefined, 24); r.dome(10, 30.6, 5, COPPER, 24); } }, front(s) { const w = s.face(115, { hi: 17 }); if (w) w.columns([-7, -4.2, -1.4, 1.4, 4.2, 7], 0, 12, 0.55, 1); } }],
  // The Metropolitan Museum on Fifth Avenue: three arches between four pairs of columns over a wide flight of steps, long wings with tall windows.
  [1083810, { front(s) {
    const w = s.face(119, { hi: 24.3, one: true }), m = 0;
    if (w) {
      w.box(m - 24, m + 24, 0, 24.4, -1, 0.8); w.bays(3, m - 21, m + 21, 7, 6.6, 18, { arched: true, glass: DARK, out: 0.8 }); w.steps(m - 22, m + 22, 6.8, 0.8, 16, undefined, 0.5);      // (The street lies 3.7 m above the lowest ground, in the park.)
      for (const u of [-21, -7, 7, 21]) { w.box(m + u - 2.4, m + u + 2.4, 0, 8.2, 0.8, 3); w.columns([m + u - 1.3, m + u + 1.3], 8.2, 18.4, 0.72, 1.9); w.box(m + u - 2.6, m + u + 2.6, 18.4, 21.4, 0.8, 3.1); w.box(m + u - 1.9, m + u + 1.9, 21.4, 25.6, 0.8, 2.6); }
      w.box(m - 24.4, m + 24.4, 20.4, 21.4, 0.8, 1.6);
    }
    for (const hi of [14, 18.1, 18.5]) { const f = s.face(119, { hi, one: true }); if (f) { const n = Math.round((f.right - f.left) / 7), top = Math.min(14, hi - 2.4); f.bays(n, f.left + 2, f.right - 2, 2.6, 7.4, top, { glass: DARK }); } }
  } }],
  // The Natural History Museum on Central Park West: the Roosevelt Memorial, an arch of 18 m between four columns.
  [1083846, { front(s) {
    const w = s.face(119, { hi: 39, wide: 45 }); if (!w || w.right < 15) return; const c = hex(0xc9b7a6);
    w.box(-18.6, 18.6, 0, 38.8, -1, 0.7, c); w.pane(-8.4, 8.4, 3.4, 27, hex(0x8f7d6e), 0.76, true); w.pane(-6.8, 6.8, 3.4, 25.2, DARK, 0.84, true); for (let i = -2; i <= 2; i++) w.box(i * 2.7 - 0.12, i * 2.7 + 0.12, 3.4, 21, 0.84, 0.95, hex(0x8a7440)); w.box(-6.8, 6.8, 9.6, 10.6, 0.84, 1, hex(0x8a7440));
    for (const u of [-15.6, -10.8, 10.8, 15.6]) { w.box(u - 1.5, u + 1.5, 0, 6, 0.7, 4, c); w.columns([u], 6, 22.6, 1.05, 2.4, c); w.box(u - 1.5, u + 1.5, 22.6, 24.6, 0.7, 3.8, c); w.columns([u], 24.6, 28.4, 0.6, 2.6, hex(0xb3a190)); }
    w.steps(-18, 18, 3.4, 0.7, 11, c, 0.6); w.box(-18.9, 18.9, 30, 31, 0.7, 1.4, c);
  } }],
  // Barclays Center: over the corner of Flatbush and Atlantic a canopy of rusted steel with an opening of 36 by 17 m (117 by 56 feet).
  [3398156, { front(s) {
    const w = s.face(311); if (!w) return; const c = hex(0x5f3f31), g = hex(0x2a3036);
    w.pane(-20, 20, 0, 9, g, 0.3); for (const e of [-1, 1]) w.box(Math.min(e * 18, e * 28), Math.max(e * 18, e * 28), 9.5, 17, -4, 25, c); w.box(-18, 18, 9.5, 17, 17, 25, c); w.box(-30, 30, 19, 20, -4, 2, c);
    w.text('BARCLAYS CENTER', 0, 11.4, 3.4, hex(0x8fd0f2), 25.2);
  } }],
  // The ferry's terminal at Whitehall Street: its name in blue letters over the doors.
  [1085792, { front(s) { s.face(354, { hi: 22 })?.text('STATEN ISLAND FERRY', 0, 16.6, 3, hex(0x3f74c8), 0.4); } }],
  // Battery Weed at Fort Wadsworth: walls of granite with gun ports in three rows.
  [5163514, { front(s) { all([78, 258], s, (f) => { for (const y of [2.4, 6.4, 10.4]) f.bays(Math.round((f.right - f.left) / 5.2), f.left + 2, f.right - 2, 1, y, y + 1, { glass: INK }); }, { hi: 14 }); } }],
  // The Beresford: caps of copper on its three towers.
  [1031141, { top(s) { for (const y of [94.1, 93.3]) for (const r of s.roofs(119, y).filter((q) => q.ha > 3.5)) r.turned([[3.9, y], [3.7, y + 1.2], [2.6, y + 2.8], [0.8, y + 3.6], [0.6, y + 5], [0.05, y + 7]], COPPER, 8); } }],
  // The Park Row Building: two round lanterns with domes of copper.
  [1001249, { cut: 107.2, top(s) { const r = s.roof(120, 107.2); if (!r) return; for (const [a, c] of [[-3, -14], [-18, 4]]) { r.block(5, 5, 107, 109, undefined, 5, 5, a, c); r.turned([[3.4, 109], [3.4, 114]], undefined, 12, a, c); r.ring(10, 4.2, 109, 114, 0.32, undefined, a, c); r.turned([[4.8, 114], [4.8, 114.8], [4.4, 115]], undefined, 14, a, c); r.dome(4.3, 115, 3.4, COPPER, 14, a, c); r.turned([[0.5, 118.2], [0.1, 119.6]], COPPER, 6, a, c); } } }],
  // The New Yorker: its name in red letters on the roof, to the east and the west.
  [1013561, { top(s) { const r = s.roof(119, 134.4), red = hex(0xc9302c); if (!r) return; for (const e of [-1, 1]) { const w = r.side(e, 0, r.ha - 0.6, r.hc, 0, 0); w.text('NEW', 0, 140.6, 4.6, red, 0, 0.8); w.text('YORKER', 0, 135, 4.6, red, 0, 0.8); } } }],
  // The Paramount Building: clocks 7.6 m across, and the globe of glass on top (25 and 19 feet).
  [1024706, { top(s) { all([119, 299], s, (w) => w.disc(0, 119, 3.8, hex(0x3a3e44), 0.15, WHITE), { hi: 128 }); const r = s.roof(119); if (r) { r.turned([[2, 134], [1.4, 134.8]]); r.turned([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i): [number, number] => [Math.sin((i / 8) * Math.PI) * 2.9, 137.4 - Math.cos((i / 8) * Math.PI) * 2.9]), hex(0xe3c98a), 14); } } }],
  // The Morris-Jumel Mansion: a porch of four slender columns, two floors high.
  [1084189, { porch: [{ turn: 189, deep: 2.3 }], front(s) { s.face(189)?.temple({ n: 4, r: 0.3, u0: -5, u1: 5, y0: 0.8, y1: 8.2, beam: 0.7, rise: 2.2, deep: 2.6, steps: 4, shade: false, color: hex(0xeef0ee) }); } }],
  // The Breuer building on Madison Avenue: dark granite, one great window that stands out from the wall.
  [1041666, { front(s) { const w = s.face(299, { hi: 30 }); if (w) { w.box(1.6, 8.4, 19, 25.4, 0, 1, hex(0x6d6b67)); w.pane(2.4, 7.6, 19.8, 24.6, undefined, 1.06); } const n = s.face(209, { hi: 36 }); if (n) for (const [u, y] of [[-6, 12], [3, 17.5], [8, 24], [-2, 24.5]]) { n.box(u - 0.9, u + 0.9, y, y + 2.4, 0, 0.5, hex(0x6d6b67)); n.pane(u - 0.6, u + 0.6, y + 0.3, y + 2.1, undefined, 0.56); } } }],
  // 26 Broadway: a stepped pyramid after the Mausoleum of Halicarnassus, a tripod of bronze on it, 159 m.
  [1000811, { cut: 129, top(s) { const r = s.roof(119, 129); if (!r) return; const a = Math.min(r.ha, r.hc, 9.5); r.block(a - 1.6, a - 1.6, 129, 137); for (const i of [-1, 1]) for (const j of [-1, 0, 1]) { r.turned([[0.6, 129], [0.5, 136]], undefined, 8, i * (a - 0.7), j * (a - 0.7)); r.turned([[0.6, 129], [0.5, 136]], undefined, 8, j * (a - 0.7), i * (a - 0.7)); } r.block(a, a, 136, 138); for (let i = 0; i < 7; i++) r.block(a * (0.9 - i * 0.115), a * (0.9 - i * 0.115), 138 + i * 2, 140 + i * 2); r.turned([[0.9, 152], [0.5, 154], [1.1, 156.4], [0.9, 157], [0.1, 159]], hex(0x4d5a50), 8); } }],
  // St. Ignatius Loyola: two orders of a classical front under a gable.
  [1046786, { front(s) { const w = s.face(298, { hi: 28 }); if (!w) return; for (const u of [-11.6, -6.4, 6.4, 11.6]) for (const [y0, y1] of [[1.4, 11], [13, 21.6]]) w.box(u - 0.7, u + 0.7, y0, y1, 0, 0.5); w.box(w.left, w.right, 11, 12.6, 0, 0.9); w.box(w.left, w.right, 21.6, 23, 0, 0.9); w.gable(-7.4, 7.4, 23, 4, 0, 0.9); w.bays(3, -12.6, 12.6, 2.2, 0.6, 6, { glass: hex(0x5a4532) }); w.pane(-2, 2, 13.6, 20.4, undefined, 0.1, true); for (const e of [-1, 1]) w.pane(e * 9 - 0.9, e * 9 + 0.9, 14.6, 18.6); all([208, 28], s, (f) => f.bays(7, f.left + 3, f.right - 3, 1.8, 17, 22, { arched: true }), { hi: 27 }); } }],
  // Forest Hills Stadium: a horseshoe of concrete, an arcade all around its foot.
  [4437649, { front(s) { const { at } = s.house; for (let t = 0; t < 360; t += 24) {
    const p = s.planes(t).filter((q) => q.lo < 2.5 && q.area > 25).sort((q, r) => r.area - q.area)[0], f = p && s.face(t); if (!f || f.right < 3) continue;
    // Outside only, not on the stands: no corner of the building stands farther out than this wall does.
    const a = (t * Math.PI) / 180; let out = -Infinity; for (let i = 0; i < at.length; i += 2) out = Math.max(out, at[i] * Math.sin(a) - at[i + 1] * Math.cos(a));
    if (out - p.o < 4) f.bays(Math.max(1, Math.round((f.right * 2) / 5)), f.left, f.right, 3.4, 0.2, 7, { arched: true, glass: hex(0x5d574c) });
  } } }],
  // St. Paul's Chapel: the porch on Broadway, four Ionic columns as high as the church under its gable.
  [1001231, { front(s) { const c = hex(0x8f7560); s.hull(123).temple({ n: 4, r: 0.62, y0: 0.8, y1: 11.8, beam: 1.9, rise: 5.6, deep: 1.7, steps: 3, color: c, roof: hex(0x5c6264) }); } }],
  // Carnegie Hall, toward 57th Street and Seventh Avenue: arches over arches in brick, a loggia under the cornice.
  [1023449, { front(s) { all([29, 299], s, (w) => {
    const n = Math.round((w.right - w.left - 3) / 6.4), a = w.left + 1.5, b = w.right - 1.5, trim = hex(0xb9805f); w.box(w.left, w.right, 0, 34.6, -1, 0.3);
    w.bays(n, a, b, 3.4, 0.4, 6.2, { arched: true, frame: trim, glass: DARK, out: 0.3 }); w.box(w.left, w.right, 7.6, 8.4, 0.3, 0.9, trim); w.bays(n, a, b, 3, 9.8, 17.6, { arched: true, frame: trim, glass: DARK, out: 0.3 }); w.bays(n * 2, a, b, 1.3, 20.4, 24, { arched: true, frame: trim, glass: DARK, out: 0.3 });
    w.box(w.left, w.right, 25.8, 26.6, 0.3, 1.2, trim); w.bays(n * 3, a, b, 1.1, 28, 31.6, { arched: true, frame: null, glass: DARK, out: 0.3 }); w.box(w.left - 0.4, w.right + 0.4, 33.4, 34.8, 0.3, 1.6, trim);
  }, { hi: 35.3, one: true }); } }],
  // The 69th Regiment Armory on Lexington Avenue: a steep green mansard with dormers over walls of brown brick.
  [1018103, { front(s) {
    const g = hex(0x7c9a88), hat = (w: NonNullable<ReturnType<Site['face']>>, u0: number, u1: number) => { w.box(u0, u1, 18.6, 27.6, 0, 0.5, g); w.box(u0, u1, 17.6, 18.6, 0, 1.2, hex(0xb9a58c)); w.bays(Math.round((u1 - u0) / 6), u0, u1, 1.8, 20.4, 23.6, { frame: hex(0x9db5a4), out: 0.5 }); };
    const f = s.face(119), n = s.face(29), m = s.face(209); if (f) hat(f, f.left, f.right); if (n) hat(n, n.left, n.left + 28); if (m) hat(m, m.right - 28, m.right);
  } }],
]);

/** Famous roofs on which nobody sees a wooden tank: inspectors list one, but it stands inside, or behind the crown. */
export const NO_TANK = new Set([...FAMOUS.keys(), 2002869, 1016278, 1076262, 1036465, 1035732, 1030544, 1041797, 1001007, 1000830, 1000815, 1001026, 1000811, 1081213, 1082908, 1036459, 1037546, 1008788, 1036153, 1036061, 1028618, 1031607, 4536844, 2114490, 3398156]);

/** The building as it is before its parts are put on: tops cut, solid porches moved back to their rear walls. */
export function prepared(b: NycBuilding): NycBuilding {
  const f = FAMOUS.get(b.bin); if (!f || (!f.cut && !f.porch && !f.wall)) return b;
  let { heights, tilted } = b; const at = b.at.slice(), { cut } = f;
  for (const c of f.porch ?? []) {
    const t = (c.turn * Math.PI) / 180, nx = Math.sin(t), nz = -Math.cos(t); let front = -Infinity;
    for (let i = 0; i < at.length; i += 2) front = Math.max(front, at[i] * nx + at[i + 1] * nz);
    for (let i = 0; i < at.length; i += 2) { const d = at[i] * nx + at[i + 1] * nz - front + c.deep; if (d > 0) { at[i] -= nx * d; at[i + 1] -= nz * d; } }
  }
  if (cut) { const old = heights; tilted = tilted.filter((t) => { for (let i = 1; i < t.length; i += 2) if (old[t[i]] < cut) return true; return false; }); heights = heights.map((h) => Math.min(h, cut)); }
  return { ...b, at, heights, tilted, wall: f.wall ?? b.wall, kind: f.kind ?? b.kind, h: cut ? Math.min(b.h, cut) : b.h };
}
