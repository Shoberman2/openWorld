import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readable } from './address.ts';

test('an address from the records reads as one writes it', () => {
  for (const [from, to] of [['35 EAST 72 STREET', '35 East 72nd Street'], ['800 5 AVENUE', '800 5th Avenue'], ['1 WEST 11 STREET', '1 West 11th Street'], ['121 EAST 121 STREET', '121 East 121st Street'], ['350 BROADWAY', '350 Broadway'],
    ['30-15 BROADWAY', '30-15 Broadway'], ['12 ST MARKS PLACE', '12 St Marks Place'], ['7 MCGUINNESS BOULEVARD', '7 McGuinness Boulevard'], ["45 O'BRIEN AVENUE", "45 O'Brien Avenue"], ['20 AVENUE C', '20 Avenue C'], ['', '']]) assert.equal(readable(from), to);
});
