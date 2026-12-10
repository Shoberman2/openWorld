import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseClaudeUsage, parseCodexUsage, parseGrokUsage } from './usage.ts';

test('Codex rounds usage, clamps the weekly window, and converts epoch seconds', () => {
  assert.deepEqual(parseCodexUsage({
    rateLimits: {
      planType: 'pro',
      primary: { usedPercent: 12.7, resetsAt: 1_800_000_000, windowDurationMins: 300 },
      secondary: { usedPercent: 101, windowDurationMins: 10080 },
    },
  }), {
    plan: 'Pro',
    windows: [
      { label: '5 hours', usedPercent: 13, resetsAt: '2027-01-15T08:00:00.000Z', windowMins: 300 },
      { label: 'Week', usedPercent: 100, windowMins: 10080 },
    ],
  });
});

test('Codex prefers the account bucket and tolerates missing duration and bad resets', () => {
  assert.deepEqual(parseCodexUsage({
    rateLimits: { primary: { usedPercent: 50 } },
    rateLimitsByLimitId: {
      codex: { planType: 'free', primary: { usedPercent: -2, resetsAt: 1e20 }, secondary: { usedPercent: NaN } },
    },
  }), { plan: 'Free', windows: [{ label: 'Month', usedPercent: 0, windowMins: 43200 }] });
  assert.deepEqual(parseCodexUsage({ rateLimits: { primary: {} } }), { windows: [], note: 'Not available' });
});

test('Claude reads account and model-scoped usage in percentage points', () => {
  assert.deepEqual(parseClaudeUsage({
    rate_limits_available: true,
    rate_limits: {
      five_hour: { utilization: 34.6, resets_at: '2027-01-15T08:00:00+00:00' },
      seven_day: { utilization: -1, resets_at: 'invalid' },
      model_scoped: [{ display_name: 'Opus', utilization: 120 }, { display_name: 'Sonnet' }, null],
    },
  }, 'Max'), {
    plan: 'Max',
    windows: [
      { label: '5 hours', usedPercent: 35, resetsAt: '2027-01-15T08:00:00.000Z', windowMins: 300 },
      { label: 'Week', usedPercent: 0, windowMins: 10080 },
      { label: 'Opus week', usedPercent: 100, windowMins: 10080 },
    ],
  });
  assert.deepEqual(parseClaudeUsage({ rate_limits_available: true }), { windows: [], note: 'Not available' });
});

test('Grok reads billing periods, including variable-length months', () => {
  assert.deepEqual(parseGrokUsage({
    config: {
      creditUsagePercent: 39.5,
      currentPeriod: { type: 'USAGE_PERIOD_TYPE_MONTHLY', start: '2027-01-01', end: '2027-02-01' },
    },
  }), { windows: [{ label: 'Month', usedPercent: 40, windowMins: 44640, resetsAt: '2027-02-01T00:00:00.000Z' }] });
  assert.deepEqual(parseGrokUsage({
    config: { creditUsagePercent: 105, currentPeriod: { type: 'USAGE_PERIOD_TYPE_WEEKLY', end: null } },
  }), { windows: [{ label: 'Week', usedPercent: 100, windowMins: 10080 }] });
  assert.deepEqual(parseGrokUsage({ config: { currentPeriod: { end: '2027-02-01' } } }), { windows: [], note: 'Not available' });
  assert.deepEqual(parseGrokUsage(null), { windows: [], note: 'Not available' });
});
