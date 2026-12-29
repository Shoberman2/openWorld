// The command that takes a session up again, as Windows gets it. It is read here and not run: there is no PowerShell to try it in.
import assert from 'node:assert/strict';
import test from 'node:test';
import { commandFor } from './session-ways.ts';

const id = '8a02819a-4187-49d2-bd92-b18cdad839c7';
/** The command for a session of Claude Code in this folder, on Windows. */
function onWindows(dir: string, its = id): string | null {
  const here = Object.getOwnPropertyDescriptor(process, 'platform')!;
  Object.defineProperty(process, 'platform', { ...here, value: 'win32' });
  try { return commandFor({ app: 'claude', id: its, dir, label: 'Claude Code' }); } finally { Object.defineProperty(process, 'platform', here); }
}
const then = `if ($?) { & 'claude' '--resume' '${id}' }`;

test('PowerShell gets the name of a folder as it is, and takes the session up only when it got there', () => {
  assert.equal(onWindows('C:\\work\\shop'), `Set-Location -LiteralPath 'C:\\work\\shop'; ${then}`);
  assert.equal(onWindows("C:\\work\\it's $(calc) & more"), `Set-Location -LiteralPath 'C:\\work\\it''s $(calc) & more'; ${then}`);
  assert.equal(onWindows('C:\\work\\`n $env:TEMP [1]'), `Set-Location -LiteralPath 'C:\\work\\\`n $env:TEMP [1]'; ${then}`);
  // PowerShell ends such a word at a curly quote as well: this one would run what is behind it.
  assert.equal(onWindows('C:\\it\u2019; calc; \u2018x\u201a\u201b'), `Set-Location -LiteralPath 'C:\\it\u2019\u2019; calc; \u2018\u2018x\u201a\u201a\u201b\u201b'; ${then}`);
});

test('a folder that would break the line, and an id that is an option, get no command', () => {
  assert.deepEqual([onWindows('C:\\work\na'), onWindows('C:\\work', '--help-me')], [null, null]);
});
