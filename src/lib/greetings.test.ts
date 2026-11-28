import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatHeroContextLine,
  getDynamicGreeting,
  getGreetingVariantCount,
  getTimePeriod,
} from './greetings';

test('getTimePeriod resolves morning, afternoon, evening, and night accurately', () => {
  assert.equal(getTimePeriod(new Date('2026-11-27T08:30:00')), 'morning');
  assert.equal(getTimePeriod(new Date('2026-11-27T14:15:00')), 'afternoon');
  assert.equal(getTimePeriod(new Date('2026-11-27T19:00:00')), 'evening');
  assert.equal(getTimePeriod(new Date('2026-11-27T23:30:00')), 'night');
  assert.equal(getTimePeriod(new Date('2026-11-27T02:00:00')), 'night');
});

test('getDynamicGreeting cycles cleanly through distinct messages with sender name', () => {
  const morning = new Date('2026-11-27T09:00:00');
  const count = getGreetingVariantCount(morning);
  assert.ok(count >= 3);

  const first = getDynamicGreeting({
    senderName: 'Ritesh',
    followupCount: 2,
    scheduledCount: 3,
    variantIndex: 0,
    now: morning,
  });
  const second = getDynamicGreeting({
    senderName: 'Ritesh',
    followupCount: 2,
    scheduledCount: 3,
    variantIndex: 1,
    now: morning,
  });

  assert.equal(first.highlightName, 'Ritesh');
  assert.notEqual(first.id, second.id);
  assert.notEqual(first.prefix, second.prefix);
  assert.match(first.contextLine, /2 follow-ups pending/);
  assert.match(first.contextLine, /3 scheduled/);
});

test('formatHeroContextLine omits zero counts cleanly', () => {
  const line = formatHeroContextLine(new Date('2026-11-27T09:00:00'), 0, 1);
  assert.match(line, /Friday, Nov 27 · 1 scheduled/);
  assert.doesNotMatch(line, /follow-up/);
});
