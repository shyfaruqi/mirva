import { expect, it } from 'vitest';
import { allocate, adjust, apportion, funding, growth, orderedGoals, syncSavings } from '../goals';
import { emptyData } from '../types';
import { schema } from '../schema';
import { rollForward } from '../actions';
function budget() {
  const d = emptyData();
  d.savings.accounts = [{ id: 'a', name: 'Savings', apr: 0, balance: 7000 }];
  d.savings.goals = [5000, 10000, 3000].map((target, i) => ({
    id: String(i),
    name: 'Goal ' + i,
    target,
    saved: 0,
    monthly: 0,
  }));
  d.settings.funding = { order: ['0', '1', '2'], split: true, percentages: [50, 30, 20] };
  return d;
}
it('uses the same savings only once and redirects completed shares', () => {
  const plan = allocate(orderedGoals(budget()), 7000);
  expect(plan.map((g) => g.saved)).toEqual([3500, 2100, 1400]);
  expect(plan.map((g) => Math.ceil(g.needed / 500))).toEqual([6, 22, 11]);
  expect(allocate(orderedGoals(budget()), 10000).map((g) => g.share)).toEqual([0, 0.6, 0.4]);
});
it('keeps new goals behind existing splits and preserves order across backups', () => {
  const d = budget();
  d.savings.goals.push({ ...d.savings.goals[0], id: 'extra', target: 1500 });
  const copy = schema.parse(syncSavings(d));
  expect(funding(copy).percentages).toEqual([50, 30, 20, 0]);
  const g = allocate(orderedGoals(copy), 19000);
  expect(g[3]).toMatchObject({ saved: 1000, remaining: 500, share: 1 });
  expect(g[0].saved).toBe(5000);
});
it('respects sequential priorities after a reorder', () => {
  const d = budget();
  d.settings.funding = { order: ['1', '0', '2'], split: false, percentages: [50, 30, 20] };
  const plan = allocate(orderedGoals(d), 2000);
  expect(plan.map((g) => g.needed / 500)).toEqual([16, 26, 32]);
});
it('rebalances and rounds to the cent', () => {
  expect(adjust([50, 30, 20], 0, 60)).toEqual([60, 24, 16]);
  expect(apportion([1, 1, 1])).toEqual([34, 33, 33]);
  const goals = orderedGoals(budget());
  for (const n of [0, 1, 3, 15, 699999, 1800000, 2345000]) {
    const g = allocate(goals, n / 100);
    expect(g.reduce((sum, x) => sum + Math.round(x.saved * 100), 0)).toBe(Math.min(n, 1800000));
    expect(g.every((x) => x.remaining >= 0)).toBe(true);
  }
});
it('uses calendar months across a year boundary and keeps one reading per month', () => {
  const d = budget();
  d.savings.history = [{ month: '2026-10', total: 5500 }];
  const a = rollForward(d, '2027-01-10');
  expect(growth(a, '2027-01-10').rate).toBe(500);
  a.savings.accounts[0].balance = 4900;
  const b = rollForward(a, '2027-01-20');
  expect(b.savings.history).toHaveLength(2);
  expect(growth(b, '2027-01-20').rate).toBe(-200);
});

it('recovers an older savings target once and respects deletion', () => {
  const d = emptyData();
  Object.assign(d.settings, { paysBills: false, goalName: 'Trip', goalTarget: 1200 });
  d.balance.amount = 800;
  const migrated = rollForward(d, '2027-01-01');
  expect(migrated.savings.goals).toMatchObject([{ name: 'Trip', saved: 800, target: 1200 }]);
  migrated.savings.goals = [];
  expect(rollForward(migrated, '2027-02-01').savings.goals).toEqual([]);
});
