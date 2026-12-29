// The board on the wall of the control room: every business once, with the dot and the words it has in Operations, and
// nothing written over anything else. A canvas that writes down what is drawn on it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BOARD, boardRows, fitWords, paintBoard, SLIM, type BoardBusiness, type BoardColors } from './studioBoard.ts';

const COLOR = Object.fromEntries(['card', 'ink', 'ink-3', 'track', 'ok-dot', 'warn-dot', 'bad-dot', 'line-2'].map((name) => [name, name])) as BoardColors;
interface Text { words: string; x0: number; x1: number; y: number; size: number; color: string }
class Sheet {
  canvas: { width: number; height: number };
  constructor(board = BOARD) { this.canvas = { width: board.w, height: board.h }; }
  texts: Text[] = []; dots: { x: number; y: number; color: string; full: boolean }[] = [];
  font = ''; fillStyle = ''; strokeStyle = ''; textAlign = 'left'; textBaseline = ''; lineWidth = 1; lineCap = ''; globalAlpha = 1;
  private at: number[] | null = null; private inMark = 0;
  // (The mark is drawn between a save and a restore of its own.)
  save() { this.inMark++; } restore() { this.inMark--; }
  scale() {} translate() {} moveTo() {} lineTo() {} roundRect() {} bezierCurveTo() {} fillRect() {}
  beginPath() { this.at = null; }
  arc(x: number, y: number) { this.at = [x, y]; }
  fill() { this.dot(this.fillStyle, true); } stroke() { this.dot(this.strokeStyle, false); }
  private dot(color: string, full: boolean) { if (this.at && this.inMark === 1) this.dots.push({ x: this.at[0], y: this.at[1], color, full }); }
  measureText(words: string) { return { width: words.length * 0.55 * Number(/([\d.]+)px/.exec(this.font)![1]) }; }
  fillText(words: string, x: number, y: number) { const w = this.measureText(words).width, x0 = this.textAlign === 'right' ? x - w : x; if (words) this.texts.push({ words, x0, x1: x0 + w, y, size: Number(/([\d.]+)px/.exec(this.font)![1]), color: this.fillStyle }); }
}
const draw = (all: BoardBusiness[], board = BOARD) => { const s = new Sheet(board); paintBoard(s as unknown as CanvasRenderingContext2D, all, COLOR, 'Operations', board); return s; };
const made = (n: number): BoardBusiness[] => Array.from({ length: n }, (_, i) => ({ name: `Bakery ${i + 1}`, state: '', words: 'Quiet' }));

test('every business has one row, with its dot and its words', () => {
  const all: BoardBusiness[] = [{ name: 'Bakery', state: 'running', words: '2 working' }, { name: 'Calendar', state: 'needs_you', words: '1 needs you' }, { name: 'Travel Site', state: 'failed', words: 'Failed' }, { name: 'Garden', state: 'queued', words: 'Next' }, { name: 'Museum', state: '', words: 'Quiet' }];
  const s = draw(all), dot = (b: BoardBusiness) => { const name = s.texts.find((t) => t.words === b.name)!; return s.dots.find((d) => Math.abs(d.y - name.y) < 1 && d.x < name.x0 && name.x0 - d.x < 40)!; };
  for (const b of all) assert.equal(s.texts.filter((t) => t.words === b.name).length, 1, b.name);
  assert.deepEqual(all.map((b) => dot(b).color), ['ok-dot', 'warn-dot', 'bad-dot', 'ink-3', 'track']);
  assert.deepEqual(all.map((b) => dot(b).full), [true, true, true, false, true], 'what comes next is a ring');
  for (const b of all) assert.equal(s.texts.find((t) => t.words === b.words)!.y, s.texts.find((t) => t.words === b.name)!.y);
});

test('with nothing to show there is not a word on it, only the mark', () => {
  const s = draw([]);
  assert.deepEqual([s.texts, s.dots], [[], []]);
});

test('nothing is written over anything else or past the edge, however many there are and however long the names', () => {
  for (const board of [BOARD, SLIM]) for (const n of [1, 6, 12, 16, 17, 24, 60]) {
    const s = draw(made(n).map((b, i) => (i % 3 ? b : { ...b, name: 'A bakery with a very long name that goes on and on', words: 'Three pieces of work are waiting for an answer' })), board);
    for (const t of s.texts) assert.ok(t.x0 >= board.side - 1 && t.x1 <= board.w - board.side + 1 && t.y - t.size / 2 > 0 && t.y + t.size / 2 < board.h, `${n}: "${t.words}" is on the board`);
    s.texts.forEach((a, i) => s.texts.slice(i + 1).forEach((b) => assert.ok(a.x1 < b.x0 || b.x1 < a.x0 || Math.abs(a.y - b.y) > (a.size + b.size) / 2, `${n}: "${a.words}" and "${b.words}"`)));
  }
});

test('what does not fit is counted', () => {
  const s = draw(made(60)), names = s.texts.filter((t) => t.words.startsWith('Bakery'));
  assert.equal(names.length, 23);
  assert.ok(s.texts.some((t) => t.words === '37 more'));
  assert.deepEqual(draw(made(9), SLIM).texts.map((t) => t.words).filter((w) => w !== 'Quiet').slice(1), ['Bakery 1', 'Bakery 2', 'Bakery 3', 'Bakery 4', '5 more'], 'a slim one has the first few');
  assert.equal(draw(made(24)).texts.filter((t) => t.words.startsWith('Bakery')).length, 24, 'and a full board needs no such line');
});

test('the rows are in columns, one under the other', () => {
  for (const n of [1, 7, 12, 20]) {
    const rows = boardRows(n);
    assert.equal(rows.length, n);
    rows.slice(1).forEach((r, i) => assert.ok(r.first ? r.x > rows[i].x + rows[i].w : r.x === rows[i].x && r.y > rows[i].y));
    assert.ok(rows.every((r) => r.y + r.h <= BOARD.h));
  }
});

test('words are cut with an ellipsis only when they have to be', () => {
  const g = { measureText: (t: string) => ({ width: t.length }) as TextMetrics };
  assert.equal(fitWords(g, 'Calendar', 8), 'Calendar');
  assert.equal(fitWords(g, 'Travel Site', 9), 'Travel S\u2026');
  assert.equal(fitWords(g, 'Travel Site', 8), 'Travel\u2026', 'and with no space before it');
});
