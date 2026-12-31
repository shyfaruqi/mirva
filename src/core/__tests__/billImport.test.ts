import { it, expect } from 'vitest';
import { reviewBills, importBills } from '../billImport';
import { buildForecast } from '../forecast';
import { schema } from '../schema';
import { emptyData } from '../types';

const today = '2028-02-01';
it('understands spreadsheet sources, repeat names on different days and calculated columns', () => {
  const d = emptyData();
  d.balance.asOf = today + 'T12:00:00';
  d.settings.horizonDays = 30;
  const text = [
    'Bill\tDay\tCash\tCredit\tBusiness\tPays with\tAmount\tOn Expenses',
    'Sport (Automatic)\t4\t$1,200.50\t\t\tCash\t$1,200.50\t12 months listed',
    'Lessons\t7\t25\t\t\tCash\t25',
    'Lessons\t21\t25\t\t\tCash\t25',
    'Studio 64\t1\t\t\t12\tBusiness\t12',
    'Stream\t5\t\t9\t\tCredit\t9',
    'lessons\t7\t25',
    'Conflict\t10\t50\t40',
  ].join('\n');
  const rows = reviewBills(text, d, today);
  expect(rows.filter((r) => r.issue)).toHaveLength(2);
  const saved = schema.parse(importBills(d, rows));
  expect(d.bills).toHaveLength(0);
  expect(saved.bills).toHaveLength(5);
  expect(saved.bills[0]).toMatchObject({ autopay: false, amount: 1200.5 });
  expect(saved.bills[3].cardSource).toBe('Business');
  expect(buildForecast(saved, today).events.map((e) => e.amount)).toEqual([-1200.5, -25, -25]);
  expect(reviewBills(text, saved, today).every((r) => r.issue)).toBe(true);
});
it('reviews plain text, pasted columns, loans and explicit dates without duplicating payments', () => {
  const d = emptyData();
  d.balance.asOf = today + 'T12:00:00';
  const rows = reviewBills(
    'Rent $1,450 due on the 1st\nInternet, 79.99, 15, autopay\nBike loan $300 20th balance $6000 20 payments left 5% APR\nGas\t40\t13\testimate\nRoof $200 once 2028-02-29',
    d,
    today,
  );
  expect(rows.map((r) => r.issue)).toEqual(Array(5).fill(undefined));
  const saved = schema.parse(importBills(d, rows));
  expect(saved.bills.map((b) => b.name)).toEqual(['Rent', 'Internet', 'Gas', 'Roof']);
  expect(saved.bills[1].autopay).toBe(false);
  expect(saved.bills[2].estimate).toBe(true);
  expect(saved.loans[0]).toMatchObject({ payment: 300, apr: 5, paymentsLeft: 20, dueDay: 20 });
  expect(
    buildForecast(saved, today)
      .events.filter((e) => e.date === '2028-02-20')
      .map((e) => e.amount),
  ).toEqual([-300]);
});
it('leaves incomplete and invalid rows out', () => {
  const d = emptyData();
  const rows = reviewBills(
    'Water\nRent $30\nFee 9 32\nBad $0 10\nBad -12 10\nTest 10 once 2028-02-30\nMystery $10 2nd balance $120\nMusic\t9\t\t12\nRent 1500 12.34',
    d,
    today,
  );
  expect(rows).toHaveLength(9);
  expect(rows.every((r) => r.issue)).toBe(true);
  expect(importBills(d, rows)).toEqual(d);
});
