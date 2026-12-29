import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isThreadId, sourceOf, t3ThreadUrl } from '../shared/work.ts';
import { localideThreadUrl } from './localide.ts';

// The rule is read from the desktop app itself, so this checks what ships.
const source = readFileSync(new URL('../desktop/main.cjs', import.meta.url), 'utf8');
const rule = new RegExp(/^const threadLink = \/(.+)\/;$/m.exec(source)![1]), t3Rule = new RegExp(/^const t3Link = \/(.+)\/;$/m.exec(source)![1]);
const id = '8a02819a-4187-49d2-bd92-b18cdad839c7';

test('the desktop app opens every kind of Local IDE thread the city links to', () => {
  for (const thread of [
    id,
    'aB3dE_-fGh1jK2mN',
    `thread:project:${id}:${id}`,
    `thread:mcp:client:${id}:${id}:0`,
    `thread:provider:codex:native-thread:${id}`,
    `thread:delegated-task:command%3Amcp%3A${id}%3Adelegate-task%3Areview-1`,
    `thread:provider:claudeAgent:native-thread:provider-thread:provider:claudeAgent%3Anative%3A${id}`,
  ]) {
    assert.match(localideThreadUrl('sample0001', thread)!, rule, thread);
    assert.match(t3ThreadUrl('sample0001', thread)!, t3Rule, thread);
  }
});

test('the desktop app opens nothing but an existing thread', () => {
  for (const url of [
    'localide://new?prompt=hello',
    'localide://threads/sample0001',
    `localide://threads/sample0001/${id}?prompt=hello`,
    `localide://threads/sample0001/${id}#prompt`,
    `localide://threads/sample0001/${id}%3Fprompt=hello`,
    `localide://threads/sample0001/${id}/more`,
    `localide://threads/sample0001/${id}%2Fmore`,
    `localide://threads/sample0001/${id}%252Fmore`,
    `localide://threads/sample0001/${id}%253Fprompt=hello`,
    'localide://threads/sample0001/../new',
    'localide://threads/sample0001/%2E%2E',
    `localide://threads/sample0001/${id}\n`,
    `localide://link/sample0001/${id}`,
    `https://threads/sample0001/${id}`,
    'file:///etc/hosts',
  ]) {
    assert.doesNotMatch(url, rule, url);
    // T3 Code's links keep to the same rule, and each app only gets its own.
    assert.doesNotMatch(url.replace(/^localide/, 't3code'), t3Rule, url);
  }
  for (const [url, own, other] of [[`localide://threads/sample0001/${id}`, rule, t3Rule], [`t3code://threads/sample0001/${id}`, t3Rule, rule]] as const) { assert.match(url, own); assert.doesNotMatch(url, other); }
  for (const url of [`t3code-dev://threads/sample0001/${id}`, 't3code://pair?pairingUrl=x', 't3code://auth/codex', 't3code://app/']) assert.doesNotMatch(url, t3Rule, url);
});

test('an id is accepted exactly when its link opens, and the link leads back to it', () => {
  const long = (length: number, end: string) => 'x'.repeat(length - end.length) + end;
  const good = [id, 'aB3dE_-fGh1jK2mN', '-starts-with-one', `thread:project:${id}`, `thread:a%3Ab`, 'thread:a%253Ab%25253Ac', 'x'.repeat(1000), long(1000, ':y'), long(1000, '%3Ay'), long(1000, '%253Ay')];
  const bad = ['a%', 'a%3', 'a%3a', 'a%2F', 'a%252F', 'a%253F', 'a%25', 'a%25ZZ', 'a%00', 'a%2E%2E', '%3Aa', ':a', '.a', '..', 'a/b', 'a?b', 'a#b', 'a b', ' a', 'a\n', 'a\u00e9', '', 'x'.repeat(1001), long(1001, ':y'), long(1001, '%3Ay'), long(1001, '%253Ay')];
  for (const thread of [...good, ...bad]) {
    const url = `localide://threads/sample0001/${encodeURIComponent(thread)}`, ok = good.includes(thread);
    assert.equal(isThreadId(thread), ok, thread);
    assert.equal(localideThreadUrl('sample0001', thread), ok ? url : null, thread);
    // (The desktop app counts an encoded ":" as one character, so it alone would let a longer one through.)
    if (ok || thread.length <= 1000) assert.equal(rule.test(url), ok, url);
    assert.equal(!!sourceOf({ threadId: thread, href: url, provider: 'Codex' }).open, ok, thread);
    const t3 = url.replace('localide', 't3code');
    assert.equal(t3ThreadUrl('sample0001', thread), ok ? t3 : null, thread);
    assert.equal(!!sourceOf({ sessionId: `t3code:${thread}`, href: t3, provider: 'Codex' }).open, ok, thread);
    if (ok) assert.equal(decodeURIComponent(url.split('/').at(-1)!), thread);
  }
});
