import { expect, it } from 'vitest';
import { single, needsSetup, joinAccount } from '../accounts';
import { rollForward } from '../actions';
import { emptyData } from '../types';
import { decode } from '../schema';
import { buildForecast } from '../forecast';
const day = '2027-02-01';
it('recognizes a fresh budget after the monthly savings snapshot', () => {
  const blank = rollForward(emptyData(), day);
  expect(needsSetup(blank)).toBe(true);
  expect(needsSetup({ ...blank, balanceEntered: true })).toBe(false);
});
it('keeps a personal account or backs it up locally before joining', () => {
  const p = single({ ...emptyData(), accountName: 'Personal', balanceEntered: true });
  const shared = { ...emptyData(), accountName: 'Family' };
  expect(joinAccount(p, shared, day).accounts).toHaveLength(2);
  const replacement = decode(JSON.stringify(joinAccount(p, shared, day, true)));
  expect(replacement.accounts).toEqual([shared]);
  expect(replacement.snapshots?.[0].plan).toEqual(p.accounts[0]);
  expect(replacement.accounts[0]).not.toHaveProperty('snapshots');
});
it('starts monthly income on the selected payday and never credits the bank', () => {
  const d = emptyData();
  d.settings.horizonDays = 60;
  d.incomes.push({
    id: 'a',
    name: 'Pay',
    amount: 200,
    cadence: { kind: 'monthly', day: 5 },
    startDate: '2027-03-05',
    weekend: 'none',
    changes: [],
  });
  const f = buildForecast(d, day);
  expect(f.nextPayday?.date).toBe('2027-03-05');
  expect(f.bankBalance).toBe(0);
  expect(f.safeToUse).toBe(0);
});

it('keeps a local budget with prior savings or individual amounts when joining', () => {
  const d = emptyData();
  d.savings.history.push({ month: '2026-11', total: 200 });
  expect(joinAccount(single(d), emptyData(), day).accounts).toHaveLength(2);
  d.savings.history = [];
  d.dateAmounts = { electric: { amount: 58, budget: 60 } };
  expect(joinAccount(single(d), emptyData(), day).accounts).toHaveLength(2);
});
