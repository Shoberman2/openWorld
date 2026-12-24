import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isThreadId, sourceOf } from '../shared/work.ts';
import { sshcodeThreadUrl } from './sshcode.ts';

// The rule is read from the desktop app itself, so this checks what ships.
const source = readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8');
const rule = new RegExp(/^const threadLink = \/(.+)\/;$/m.exec(source)![1]);
const id = '8a02819a-4187-49d2-bd92-b18cdad839c7';

test('the desktop app opens every kind of SSHCode thread the city links to', () => {
  for (const thread of [
    id,
    'aB3dE_-fGh1jK2mN',
    `thread:project:${id}:${id}`,
    `thread:mcp:client:${id}:${id}:0`,
    `thread:provider:codex:native-thread:${id}`,
    `thread:delegated-task:command%3Amcp%3A${id}%3Adelegate-task%3Areview-1`,
    `thread:provider:claudeAgent:native-thread:provider-thread:provider:claudeAgent%3Anative%3A${id}`,
  ]) assert.match(sshcodeThreadUrl('sample0001', thread)!, rule, thread);
});

test('the desktop app opens nothing but an existing thread', () => {
  for (const url of [
    'sshcode://new?prompt=hello',
    'sshcode://threads/sample0001',
    `sshcode://threads/sample0001/${id}?prompt=hello`,
    `sshcode://threads/sample0001/${id}#prompt`,
    `sshcode://threads/sample0001/${id}%3Fprompt=hello`,
    `sshcode://threads/sample0001/${id}/more`,
    `sshcode://threads/sample0001/${id}%2Fmore`,
    `sshcode://threads/sample0001/${id}%252Fmore`,
    `sshcode://threads/sample0001/${id}%253Fprompt=hello`,
    'sshcode://threads/sample0001/../new',
    'sshcode://threads/sample0001/%2E%2E',
    `sshcode://threads/sample0001/${id}\n`,
    `sshcode://link/sample0001/${id}`,
    `https://threads/sample0001/${id}`,
    'file:///etc/hosts',
  ]) assert.doesNotMatch(url, rule, url);
});

test('an id is accepted exactly when its link opens, and the link leads back to it', () => {
  const long = (length: number, end: string) => 'x'.repeat(length - end.length) + end;
  const good = [id, 'aB3dE_-fGh1jK2mN', '-starts-with-one', `thread:project:${id}`, `thread:a%3Ab`, 'thread:a%253Ab%25253Ac', 'x'.repeat(1000), long(1000, ':y'), long(1000, '%3Ay'), long(1000, '%253Ay')];
  const bad = ['a%', 'a%3', 'a%3a', 'a%2F', 'a%252F', 'a%253F', 'a%25', 'a%25ZZ', 'a%00', 'a%2E%2E', '%3Aa', ':a', '.a', '..', 'a/b', 'a?b', 'a#b', 'a b', ' a', 'a\n', 'a\u00e9', '', 'x'.repeat(1001), long(1001, ':y'), long(1001, '%3Ay'), long(1001, '%253Ay')];
  for (const thread of [...good, ...bad]) {
    const url = `sshcode://threads/sample0001/${encodeURIComponent(thread)}`, ok = good.includes(thread);
    assert.equal(isThreadId(thread), ok, thread);
    assert.equal(sshcodeThreadUrl('sample0001', thread), ok ? url : null, thread);
    // (The desktop app counts an encoded ":" as one character, so it alone would let a longer one through.)
    if (ok || thread.length <= 1000) assert.equal(rule.test(url), ok, url);
    assert.equal(!!sourceOf({ threadId: thread, href: url, provider: 'Codex' }).open, ok, thread);
    if (ok) assert.equal(decodeURIComponent(url.split('/').at(-1)!), thread);
  }
});
