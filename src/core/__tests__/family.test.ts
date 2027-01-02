import { correctBill, monthlyActuals, withActual } from '../budget';
import { it, expect } from 'vitest';
import { emptyData, type CreditCard } from '../types';
import { cardBudget, projectCard, linkedCard } from '../cards';
import { buildForecast } from '../forecast';
import { markPaid, setDateAmount, rollForward, setBalance, upsert } from '../actions';
import { upcomingChecks, balanceChecklist, uncheck } from '../paychecks';
import { schema } from '../schema';
const day = '2027-12-31';
function setup() {
  const d = emptyData();
  d.balance = { amount: 1000, asOf: day + 'T12:00:00' };
  d.trackedFrom = day;
  d.settings.horizonDays = 30;
  return d;
}
const card: CreditCard = {
  id: 'a',
  name: 'Alpha',
  apr: 24,
  dueDay: 10,
  minimum: 50,
  fullBalance: 1000,
  statementBalance: 800,
  plan: 'minimum',
  active: true,
};
it.each(['expected', 'arrived'] as const)('counts early pay once across New Year in %s mode', (mode) => {
  const d = setup();
  d.settings.countPaychecks = mode;
  d.incomes.push({ name: 'Pay', id: 'pay', amount: 500, weekend: 'none', cadence: { kind: 'monthly', day: 1 }, changes: [] });
  const check = upcomingChecks(d, day)[0];
  expect(check.due).toBe('2028-01-01');
  const paid = markPaid(d, {
    targetType: 'income',
    targetId: check.refId,
    dueDate: check.due,
    amount: 480,
    paidOn: day,
    cleared: true,
    label: check.label,
  });
  expect(buildForecast(paid, day).daily[1].balance).toBe(1000);
  const row = balanceChecklist(paid, buildForecast(paid, day))[0];
  expect(row).toMatchObject({ included: true, amount: 480 });
  expect(upcomingChecks(uncheck(paid, row), day)[0].due).toBe('2028-01-01');
  expect(upcomingChecks(paid, day)[0].due).toBe('2028-02-01');
  expect(buildForecast(rollForward(schema.parse(paid), '2028-01-02'), '2028-01-02').start).toBe(1000);
});
it('applies each card charge once and models interest without withdrawing it from checking', () => {
  const d = setup();
  d.cards = [card];
  d.bills = [
    {
      id: 'bill',
      name: 'Music',
      cadence: { kind: 'monthly', day: 2 },
      amount: 12,
      cardSource: 'Alpha',
      autopay: false,
      estimate: false,
      weekend: 'none',
    },
  ];
  const f = buildForecast(d, day);
  expect(f.events.map((e) => e.amount)).toEqual([-50]);
  expect(cardBudget(d, f).projected).toBe(977);
  const rolled = rollForward(d, '2028-01-03');
  expect(rollForward(rolled, '2028-01-03').cards[0].fullBalance).toBe(1012);
  const linked = upsert(d, 'cards', card);
  const renamed = upsert(linked, 'cards', { ...card, name: 'Blue' });
  expect(linkedCard(schema.parse(renamed).bills[0], renamed.cards)?.name).toBe('Blue');
  expect(linkedCard(d.bills[0], [card, { ...card, id: 'b' }])).toBeUndefined();
});
it('protects all minimums, then shares one extra budget by effective APR', () => {
  const d = setup();
  d.cards = [
    { ...card, id: 'b', apr: 27, promoUntil: '2028-02-01', promoApr: 0 },
    card,
    { ...card, id: 'c', apr: 30, fullBalance: 150, statementBalance: 150, plan: 'custom', planAmount: 1 },
  ];
  const f = buildForecast(d, day);
  expect(f.safeToUse).toBe(350);
  const result = cardBudget(d, f);
  expect(result.cards.map((r) => [r.card.id, r.extra])).toEqual([
    ['c', 100],
    ['a', 250],
    ['b', 0],
  ]);
  expect(result.available).toBe(500);
  d.balance.amount = 550;
  expect(cardBudget(d, buildForecast(d, day)).extra).toBe(0);
});
it('reserves partial card payments until included in checking without another ledger', () => {
  const d = setup();
  d.cards = [card];
  const paid = markPaid(d, {
    targetId: 'a',
    targetType: 'card',
    dueDate: '2028-01-10',
    amount: 20,
    paidOn: day,
    cleared: false,
    label: 'Alpha',
  });
  expect(buildForecast(paid, day)).toMatchObject({ pending: 20, safeToUse: 450, events: [{ amount: -30 }] });
  const cleared = setBalance(paid, 980, day, [paid.payments[0].id]);
  expect(buildForecast(cleared, day)).toMatchObject({ pending: 0, safeToUse: 450 });
  expect(cleared.ledger).toHaveLength(0);
  expect(projectCard(cleared, cleared.cards[0], day, '2028-01-30').balance).toBe(965);
});
it('leaves overdue payments due once even with a full payoff plan next month', () => {
  const d = setup();
  d.cards = [{ ...card, plan: 'full' }];
  const late = rollForward(d, '2028-01-11');
  expect(buildForecast(late, '2028-01-11').events.map((e) => e.amount)).toEqual([-1000]);
});
it.each([132, 175])('settles one utility bill for %i without changing next month', (actual) => {
  const d = setup();
  d.settings.horizonDays = 60;
  d.bills = [
    {
      id: 'power',
      category: 'Utilities',
      amount: 150,
      cadence: { kind: 'monthly', day: 5 },
      name: 'Power',
      weekend: 'none',
      autopay: false,
      estimate: true,
    },
  ];
  const paid = markPaid(d, {
    targetType: 'bill',
    targetId: 'power',
    dueDate: '2028-01-05',
    paidOn: day,
    amount: actual,
    settled: true,
    cleared: false,
    label: 'Power',
  });
  const saved = schema.parse(paid);
  expect(buildForecast(saved, day).events.map((e) => e.amount)).toEqual([-150]);
  expect(saved.actuals).toMatchObject([{ category: 'Utilities', budget: 150, amount: actual }]);
  expect(buildForecast(saved, day).safeToUse).toBe(350 - actual);
});
it('keeps the original estimate across a partial payment and a lower final invoice', () => {
  const d = setup();
  d.bills = [
    {
      id: 'power',
      amount: 150,
      cadence: { kind: 'monthly', day: 5 },
      name: 'Power',
      weekend: 'none',
      autopay: false,
      estimate: true,
    },
  ];
  const p = {
    targetType: 'bill' as const,
    targetId: 'power',
    dueDate: '2028-01-05',
    paidOn: day,
    amount: 100,
    cleared: false,
    label: 'Power',
  };
  const partial = markPaid(d, p);
  expect(buildForecast(partial, day).events[0].amount).toBe(-50);
  const final = markPaid(partial, { ...p, amount: 32, settled: true });
  expect(buildForecast(final, day).events).toHaveLength(0);
  expect(final.actuals).toMatchObject([{ amount: 132, budget: 150 }]);
});
it('corrects an amount and keeps its category and original estimate', () => {
  const d = setup();
  d.bills = [
    {
      id: 'b',
      name: 'Heat',
      category: 'Utilities',
      amount: 80,
      cadence: { kind: 'monthly', day: 8 },
      autopay: false,
      estimate: true,
      weekend: 'none',
    },
  ];
  const paid = markPaid(d, {
    targetType: 'bill',
    targetId: 'b',
    amount: 80,
    paidOn: day,
    dueDate: '2028-01-08',
    cleared: false,
    label: 'Heat',
  });
  const corrected = correctBill(paid, paid.actuals![0], 70);
  expect(buildForecast(corrected, day)).toMatchObject({ pending: 70, safeToUse: 430, events: [] });
  expect(monthlyActuals(corrected, '2028-01')).toMatchObject([{ category: 'Utilities', budget: 80, amount: 70 }]);
});
it('uses an actual card charge only for that occurrence and rolls it into debt once', () => {
  const d = setup();
  d.cards = [card];
  d.bills = [
    {
      id: 'b',
      name: 'Heat',
      amount: 80,
      cardSource: 'Alpha',
      cadence: { kind: 'monthly', day: 8 },
      autopay: false,
      estimate: true,
      weekend: 'none',
    },
  ];
  const actual = withActual(d, {
    key: 'charge:b:2028-01-08',
    label: 'Heat',
    group: 'expense',
    budget: 80,
    amount: 91,
    category: 'Home',
    date: '2028-01-08',
  });
  expect(projectCard(actual, card, day, '2028-02-10').charges.map((x) => x.amount)).toEqual([91, 80]);
  const rolled = rollForward(actual, '2028-01-09');
  expect(rolled.cards[0].fullBalance).toBe(1091);
  expect(buildForecast(rolled, '2028-01-09').events.map((e) => e.amount)).toEqual([-50]);
});
it('checks a bill without subtracting it from checking twice and restores its estimate on uncheck', () => {
  const d = setup();
  d.bills = [
    {
      id: 'b',
      name: 'Heat',
      amount: 80,
      cadence: { kind: 'monthly', day: 8 },
      autopay: false,
      estimate: true,
      weekend: 'none',
    },
  ];
  const paid = markPaid(d, {
    targetType: 'bill',
    targetId: 'b',
    amount: 67,
    paidOn: day,
    dueDate: '2028-01-08',
    cleared: true,
    settled: true,
    label: 'Heat',
  });
  const saved = schema.parse(paid);
  const f = buildForecast(saved, day);
  expect(f).toMatchObject({ start: 1000, bankBalance: 1000, pending: 0, safeToUse: 500 });
  const row = balanceChecklist(saved, f)[0];
  expect(row).toMatchObject({ included: true, amount: -67 });
  const visible = (today: string) =>
    balanceChecklist(saved, buildForecast(saved, today)).some((e) => e.key === row.key && e.included);
  expect(visible('2028-01-09')).toBe(true);
  expect(visible('2028-01-10')).toBe(true);
  expect(visible('2028-01-11')).toBe(false);
  saved.settings.checkedDays = 2;
  expect(visible('2028-01-01')).toBe(true);
  expect(visible('2028-01-02')).toBe(true);
  expect(visible('2028-01-03')).toBe(false);
  expect(buildForecast(saved, '2028-01-02').events.some((e) => e.key === row.key)).toBe(false);
  expect(buildForecast(uncheck(saved, row), day)).toMatchObject({ start: 1000, events: [{ amount: -80 }] });
});
it('projects future payday first but keeps today’s unchecked bill reserved', () => {
  const d = setup();
  d.settings.countPaychecks = 'arrived';
  d.incomes = [{ id: 'pay', name: 'Pay', amount: 250, cadence: { kind: 'monthly', day: 1 }, changes: [], weekend: 'none' }];
  d.bills = [
    {
      id: 'b',
      name: 'Heat',
      amount: 80,
      cadence: { kind: 'monthly', day: 1 },
      autopay: false,
      estimate: true,
      weekend: 'none',
    },
  ];
  const f = buildForecast(d, day);
  expect(balanceChecklist(d, f).map((e) => e.amount)).toEqual([250, -80]);
  expect(f.safeToUse).toBe(500);
  expect(buildForecast(d, '2028-01-01').safeToUse).toBe(420);
});
it('keeps same-day rows in place through check and uncheck, including overdue bills', () => {
  const d = setup();
  d.incomes = [{ id: 'pay', name: 'Salary', amount: 600, weekend: 'none', cadence: { kind: 'monthly', day: 31 }, changes: [] }];
  d.bills = ['Water', 'Rent', 'Rent', 'Gas'].map((name, i) => ({
    id: String(i),
    name,
    amount: 10 + i,
    weekend: 'none',
    cadence: { kind: 'once', date: i === 3 ? '2027-12-30' : day },
    autopay: false,
    estimate: false,
  }));
  d.trackedFrom = '2027-12-30';
  let plan = rollForward(d, day);
  const list = () => balanceChecklist(plan, buildForecast(plan, day));
  const order = () => list().map((e) => e.key);
  const before = order();
  expect(list().map((e) => e.label)).toEqual(['Gas', 'Salary', 'Rent', 'Rent', 'Water']);
  for (const e of list()) {
    if (e.type === 'spending') throw Error();
    plan = markPaid(plan, {
      targetType: e.type,
      targetId: e.refId,
      dueDate: e.due,
      amount: Math.abs(e.amount),
      paidOn: day,
      cleared: true,
      label: e.label,
    });
    expect(order()).toEqual(before);
  }
  for (const e of list()) {
    expect(e.included).toBe(true);
    plan = uncheck(plan, e);
    expect(order()).toEqual(before);
  }
});
it('reserves the known amount for one date without paying or replacing the recurring estimate', () => {
  const d = setup();
  d.settings.horizonDays = 65;
  d.bills = [
    {
      id: 'power',
      name: 'Electric',
      amount: 150,
      estimate: true,
      autopay: false,
      weekend: 'none',
      cadence: { kind: 'monthly', day: 8 },
    },
  ];
  const first = buildForecast(d, day).events[0];
  const updated = schema.parse(setDateAmount(d, first, 112));
  expect(updated.payments).toHaveLength(0);
  expect(updated.actuals).toBeUndefined();
  expect(updated.balance).toEqual(d.balance);
  const f = buildForecast(updated, day);
  expect(f.events.map((e) => [e.amount, e.estimate])).toEqual([
    [-112, false],
    [-150, true],
  ]);
  expect(f.safeToUse).toBe(238);
  const late = rollForward(updated, '2028-01-09');
  const revised = setDateAmount(late, buildForecast(late, '2028-01-09').events[0], 118);
  expect(buildForecast(revised, '2028-01-09').events[0]).toMatchObject({ amount: -118, overdue: true });
  const paid = markPaid(revised, {
    targetType: 'bill',
    targetId: 'power',
    amount: 118,
    cleared: true,
    paidOn: '2028-01-09',
    dueDate: first.due,
    label: 'Electric',
  });
  expect(paid.actuals?.[0]).toMatchObject({ budget: 150, amount: 118 });
  const row = balanceChecklist(paid, buildForecast(paid, '2028-01-09'))[0];
  expect(row.included).toBe(true);
  expect(buildForecast(uncheck(paid, row), '2028-01-09').events[0].amount).toBe(-118);
});
it('edits incoming pay and a card installment without changing debt or recording a payment', () => {
  const d = setup();
  d.cards = [card];
  d.incomes = [{ name: 'Pay', id: 'pay', amount: 500, weekend: 'none', cadence: { kind: 'monthly', day: 1 }, changes: [] }];
  d.settings.countPaychecks = 'arrived';
  const revised = setDateAmount(
    d,
    buildForecast(d, day).events.find((e) => e.type === 'card')!,
    75,
  );
  const result = setDateAmount(revised, upcomingChecks(revised, day)[0], 650);
  expect(upcomingChecks(result, day)[0].amount).toBe(650);
  expect(result.cards[0].fullBalance).toBe(1000);
  expect(result.payments).toHaveLength(0);
  expect(buildForecast(result, day).events.map((e) => e.amount)).toEqual([650, -75]);
  expect(projectCard(result, card, day, '2028-01-12').payments[0].amount).toBe(75);
});
