import { it, expect } from 'vitest';
import { balanceChecklist, uncheck } from '../paychecks';
import { emptyData, type CreditCard } from '../types';
import { markPaid, rollForward } from '../actions';
import { buildForecast } from '../forecast';
import { cardSeries, reviseCharge, debtHistory, recordDebt, expectedDebt, projectCard } from '../cards';
import { decode } from '../schema';

const date = '2028-01-31';
function setup() {
  const d = emptyData();
  const c: CreditCard = {
    id: 'cc',
    name: 'Everyday',
    fullBalance: 2000,
    statementBalance: 1000,
    minimum: 100,
    plan: 'minimum',
    active: true,
    apr: 18,
    dueDay: 31,
  };
  d.trackedFrom = date;
  d.cards = [c];
  d.bills = [
    {
      id: 'charge',
      cardId: c.id,
      cardSource: c.name,
      name: 'Services',
      amount: 1000,
      cadence: { kind: 'monthly', day: 31 },
      weekend: 'none',
      autopay: false,
      estimate: true,
    },
  ];
  return d;
}
it('counts a scheduled card charge once and attributes the gap to the update month', () => {
  const d = setup();
  expect(expectedDebt(d, d.cards[0], date)).toBe(3000);
  d.cards[0] = recordDebt(d, d.cards[0], 3500, date);
  expect(debtHistory(d.cards[0])[0].difference).toBe(500);
  expect(projectCard(d, d.cards[0], date, date).charges).toHaveLength(0);
  const next = rollForward(d, '2028-02-01');
  expect(next.cards[0].fullBalance).toBe(3500);
  next.cards[0] = recordDebt(next, next.cards[0], 3450, '2028-02-01');
  const saved = decode(JSON.stringify(next)).accounts[0];
  expect(debtHistory(saved.cards[0]).map((r) => r.difference)).toEqual([-50, 500]);
});
it('compares against confirmed payments and supports same-day corrections', () => {
  const d = markPaid(setup(), {
    targetType: 'card',
    targetId: 'cc',
    dueDate: date,
    paidOn: date,
    amount: 100,
    label: 'Everyday',
    cleared: true,
  });
  expect(expectedDebt(d, d.cards[0], date)).toBe(2900);
  d.cards[0] = recordDebt(d, d.cards[0], 3300, date);
  d.cards[0] = recordDebt(d, d.cards[0], 3400, date);
  expect(debtHistory(d.cards[0])).toEqual([{ date, actual: 3400, difference: 500 }]);
  expect(d.cards[0].readings).toHaveLength(1);
  const row = balanceChecklist(d, buildForecast(d, date)).find((e) => e.included)!;
  const corrected = uncheck(d, row);
  expect(corrected.cards[0].fullBalance).toBe(3400);
  expect(debtHistory(corrected.cards[0])[0].difference).toBe(400);
});
it('revises the expected amount without replacing the entered card balance', () => {
  const d = setup();
  const reading = recordDebt(d, d.cards[0], 3500, date);
  const corrected = reviseCharge(reading, date, 150);
  expect(corrected.fullBalance).toBe(3500);
  expect(debtHistory(corrected)[0].difference).toBe(350);
});
it('keeps card charges out of checking and matches the graph to the projection', () => {
  const d = setup();
  expect(buildForecast(d, date).events.map((e) => e.amount)).toEqual([-100, -100]); // Jan 31 and Feb 29 are both within 30 days.
  const chart = cardSeries(d, d.cards[0], date, '2028-03-31');
  expect(chart.daily.at(-1)?.balance).toBe(chart.projection.balance);
  expect(chart.daily[0].balance).toBe(2913.5);
});
