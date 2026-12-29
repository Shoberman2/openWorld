// The board on the long wall of the control room: every business as a row with its dot, in the letters and colors of Operations
//  (design/studio.css). It is drawn on a canvas and says nothing of its own: without anything to show it is only the mark.
import { paintOperator } from '../city/operator.ts';

export interface BoardBusiness { name: string; state: '' | 'running' | 'needs_you' | 'failed' | 'queued'; words: string }
/** The colors it is drawn in, by their names in studio.css. */
export type BoardColors = Record<'card' | 'ink' | 'ink-3' | 'track' | 'ok-dot' | 'warn-dot' | 'bad-dot' | 'line-2', string>;

/** The board in units of its drawing: this wide, and how much room there is around the rows. */
export const BOARD = { w: 1840, h: 470, side: 72, top: 112, foot: 34, gutter: 410 };
/** On a screen that is higher than wide only the middle of the wall is in view: a board for that, with the first few. */
export const SLIM: typeof BOARD = { w: 760, h: 430, side: 40, top: 104, foot: 20, gutter: 0 };
/** Rows there is room for. What does not fit is counted in the last one. */
const most = (board: typeof BOARD) => (board === SLIM ? 5 : 24);
const DOT: Partial<Record<BoardBusiness['state'], keyof BoardColors>> = { running: 'ok-dot', needs_you: 'warn-dot', failed: 'bad-dot' };

/** Where every row is: two columns with room between them for whoever sits before the board. When there are many it is three, and the one behind that head is shorter. */
export function boardRows(count: number, board = BOARD) {
  const n = Math.min(count, most(board)), cols = board === SLIM ? 1 : n > 16 ? 3 : 2, rows = Math.max(3, Math.ceil((n + (cols === 3 ? 2 : 0)) / cols)), gutter = cols === 3 ? 96 : board.gutter;
  const w = (board.w - board.side * 2 - gutter * (cols - 1)) / cols, h = (board.h - board.top - board.foot) / Math.max(rows, board === SLIM ? 5 : 6);
  const places = Array.from({ length: cols }, (_, c) => Array.from({ length: cols === 3 && c === 1 ? rows - 2 : rows }, (_, r) => ({ x: board.side + c * (w + gutter), y: board.top + r * h, w, h, first: r === 0 }))).flat();
  return places.slice(0, n);
}

/** As much of the words as there is room for. */
export function fitWords(g: Pick<CanvasRenderingContext2D, 'measureText'>, words: string, room: number) {
  if (g.measureText(words).width <= room) return words;
  let n = words.length;
  while (n > 1 && g.measureText(`${words.slice(0, n).trimEnd()}\u2026`).width > room) n--;
  return `${words.slice(0, n).trimEnd()}\u2026`;
}

/** Draws the board over all of a canvas of the same proportions. `title`: what stands over the rows. */
export function paintBoard(g: CanvasRenderingContext2D, all: BoardBusiness[], color: BoardColors, title = 'Operations', board = BOARD) {
  const k = g.canvas.width / board.w, MOST = most(board);
  g.save();
  g.scale(k, k);
  g.fillStyle = color.card; g.fillRect(0, 0, board.w, board.h);
  if (!all.length) {
    paintOperator(g, board.w / 2 - 105, board.h / 2 - 110, 210, color.ink, color.card);
    g.restore();
    return;
  }
  paintOperator(g, board.side - 4, 34, 46, color.ink, color.card);
  g.textBaseline = 'middle'; g.fillStyle = color.ink;
  g.font = '600 30px Geist, sans-serif';
  g.fillText(title, board.side + 58, 58);
  const rows = boardRows(all.length, board), size = Math.min(board === SLIM ? 32 : 29, rows[0].h * 0.52);
  rows.forEach((r, i) => {
    const more = i === MOST - 1 && all.length > MOST ? all.length - MOST + 1 : 0, b = all[i], y = r.y + r.h / 2;
    if (!r.first) { g.fillStyle = color['line-2']; g.fillRect(r.x, r.y - 0.75, r.w, 1.5); }
    if (more) { g.fillStyle = color['ink-3']; g.font = `400 ${size * 0.86}px Geist, sans-serif`; g.fillText(`${more} more`, r.x + 34, y); return; }
    g.beginPath();
    if (b.state === 'queued') { g.strokeStyle = color['ink-3']; g.lineWidth = 2.6; g.globalAlpha = 0.6; g.arc(r.x + 9, y, 7.2, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1; }
    else { g.fillStyle = color[DOT[b.state] ?? 'track']; g.arc(r.x + 9, y, 8.5, 0, Math.PI * 2); g.fill(); }
    // How it stands is on the right, and the name gets the rest.
    g.fillStyle = color['ink-3']; g.font = `400 ${size * 0.86}px Geist, sans-serif`; g.textAlign = 'right';
    const words = fitWords(g, b.words, r.w * 0.52), wide = words ? g.measureText(words).width + 24 : 0;
    g.fillText(words, r.x + r.w, y);
    g.fillStyle = color.ink; g.font = `500 ${size}px Geist, sans-serif`; g.textAlign = 'left';
    g.fillText(fitWords(g, b.name, r.w - 34 - wide), r.x + 34, y);
  });
  g.restore();
}
