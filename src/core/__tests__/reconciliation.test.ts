import { expect, it } from 'vitest';
import { emptyData } from '../types';
import { buildForecast } from '../forecast';
import { markPaid, setBalance, rollForward } from '../actions';

it('a partly paid loan remains due across rollover without adding a phantom installment', () => {
  const d = plan();
  d.settings.horizonDays = 120;
  d.loans.push({ id: 'x', name: 'Due', balance: 800, payment: 400, apr: 0, paymentsLeft: 2, dueDay: 29 });
  const a = rollForward(markPaid(d, { ...payment, targetType: 'loan' }), '2028-03-01');
  expect(buildForecast(a, '2028-03-01').events.map((e) => e.amount)).toEqual([-300, -400]);
});
it('keeps a legacy autopay visible until confirmed, even after a balance refresh', () => {
  const d = plan();
  d.bills.push({
    id: 'x',
    name: 'Due',
    cadence: { kind: 'once', date: day },
    amount: 400,
    autopay: true,
    estimate: false,
    weekend: 'none',
  });
  const refreshed = setBalance(d, 2000, day, []);
  const next = setBalance(refreshed, 2000, '2028-03-01', []);
  expect(buildForecast(next, '2028-03-01')).toMatchObject({
    start: 2000,
    safeToUse: 1100,
    events: [{ amount: -400, overdue: true }],
  });
  expect(next.payments).toHaveLength(0);
});
const day = '2028-02-29';
function plan() {
  const d = emptyData();
  d.balance = { amount: 2000, asOf: '2028-02-27T12:00:00' };
  return d;
}
const payment = { targetId: 'x', dueDate: day, amount: 100, paidOn: day, cleared: false, label: 'Due' };
it('reserves the full expense across partial payments and selective clearance', () => {
  const d = plan();
  d.oneTimes.push({ id: 'x', name: 'Due', amount: -400, date: day });
  const a = markPaid(d, { ...payment, targetType: 'oneTime' });
  expect(buildForecast(a, day).safeToUse).toBe(1100);
  const b = markPaid(a, { ...payment, targetType: 'oneTime' });
  const f = buildForecast(setBalance(b, 1900, day, [b.payments[0].id]), day);
  expect([f.pending, f.safeToUse]).toEqual([100, 1100]);
});
it('keeps overdue bills through repeated refreshes', () => {
  const d = plan();
  d.bills.push({
    id: 'x',
    name: 'Due',
    cadence: { kind: 'once', date: '2028-02-28' },
    amount: 400,
    autopay: false,
    estimate: false,
    weekend: 'none',
  });
  expect(buildForecast(setBalance(setBalance(d, 2000, day, []), 2000, day, []), day).safeToUse).toBe(1100);
});
it('counts split loan payments exactly once', () => {
  const d = plan();
  d.settings.horizonDays = 60;
  d.loans.push({ id: 'x', name: 'Due', balance: 800, payment: 400, apr: 0, paymentsLeft: 2, dueDay: 31 });
  const a = markPaid(d, { ...payment, targetType: 'loan' });
  expect(buildForecast(a, day).events.map((e) => e.amount)).toEqual([-300, -400]);
  const b = markPaid(a, { ...payment, amount: 300, targetType: 'loan' });
  expect(b.loans[0].paymentsLeft).toBe(1);
  expect(buildForecast(b, day).events.map((e) => e.amount)).toEqual([-400]);
});
it('preserves a statement amount after partial payment', () => {
  const d = plan();
  d.cards.push({
    id: 'x',
    name: 'Due',
    fullBalance: 500,
    statementBalance: 400,
    minimum: 30,
    plan: 'statement',
    apr: 20,
    active: true,
    dueDay: 29,
  });
  expect(buildForecast(markPaid(d, { ...payment, targetType: 'card' }), day).events[0].amount).toBe(-300);
});
it('applies a same-day deposit first without increasing cash available now', () => {
  const d = plan();
  d.oneTimes.push({ id: 'x', name: 'Due', amount: -400, date: day });
  d.incomes.push({ id: 'pay', name: 'Pay', amount: 500, cadence: { kind: 'once', date: day }, changes: [], weekend: 'none' });
  const f = buildForecast(d, day);
  expect(f.keepItems).toHaveLength(1);
  expect(f.events.map((e) => e.balanceAfter)).toEqual([2500, 2100]);
  expect(f.daily[0]).toMatchObject({ balance: 2100, low: 2000 });
  expect(f.safeToUse).toBe(1600 - d.settings.safetyFloor);
});
it('uses payday on the first for bills, in the projection while leaving the bank balance unchanged', () => {
  const d = plan();
  d.settings.safetyFloor = 500;
  d.incomes.push({
    id: 'salary',
    name: 'Salary',
    amount: 1500,
    cadence: { kind: 'monthly', day: 1 },
    weekend: 'none',
    changes: [],
  });
  d.bills.push({
    id: 'rent',
    name: 'Rent',
    amount: 2100,
    cadence: { kind: 'monthly', day: 1 },
    weekend: 'none',
    autopay: true,
    estimate: false,
  });
  d.settings.horizonDays = 30;
  const f = buildForecast(d, day);
  expect(f.daily[1]).toEqual({ date: '2028-03-01', low: 1400, balance: 1400 });
  expect(f.safeToUse).toBe(900);
  expect(f.bankBalance).toBe(2000);
  expect(f.shortfall).toBeNull();
  d.settings.countPaychecks = 'arrived';
  expect(buildForecast(d, day).safeToUse).toBe(900);
  expect(buildForecast(d, '2028-03-01').safeToUse).toBe(0);
});
it('includes final loan debit after rolling forward', () => {
  const d = plan();
  d.loans.push({
    id: 'x',
    name: 'Due',
    balance: 400,
    payment: 400,
    apr: 0,
    paymentsLeft: 1,
    dueDay: 28,
    countedThrough: '2028-02-27',
  });
  const a = rollForward(d, day);
  expect(buildForecast(a, day)).toMatchObject({ start: 2000, events: [{ amount: -400, overdue: true }] });
  expect(a.loans[0]).toMatchObject({ balance: 400, paymentsLeft: 1 });
  const paid = markPaid(a, { ...payment, targetType: 'loan', dueDate: '2028-02-28', amount: 400, cleared: true });
  expect(paid.loans[0]).toMatchObject({ balance: 0, paymentsLeft: 0 });
  expect(buildForecast(paid, day).events).toHaveLength(0);
  expect(rollForward(a, day)).toEqual(a);
});
