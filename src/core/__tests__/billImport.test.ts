import { it, expect } from 'vitest';
import { reviewBills, importBills } from '../billImport';
import { buildForecast } from '../forecast';
import { detectTable, mappingIssue } from '../importTable';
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
it('maps reordered CSV, currencies, escaped quotes and categories', () => {
  const rows = reviewBills(
    'Due_Date,Monthly Cost,Vendor,Category,Amount type\r\n15th,"$1,234.50","Power, ""North""",Utilities,estimate',
    emptyData(),
    today,
  );
  expect(rows[0].item).toMatchObject({
    name: 'Power, "North"',
    amount: 1234.5,
    category: 'Utilities',
    estimate: true,
    cadence: { kind: 'monthly', day: 15 },
  });
});
it('requires ambiguous headings to be mapped, including headerless files', () => {
  const d = emptyData();
  const input = 'Store;Amt;Price;Due\nShop;22;10;19';
  expect(mappingIssue(detectTable(input)!.mapping)).toBeTruthy();
  expect(reviewBills(input, d, today)[0].issue).toBeTruthy();
  const manual = { kind: 'bill' as const, header: true, columns: ['name', 'ignore', 'amount', 'day'] as const };
  expect(reviewBills(input, d, today, { ...manual, columns: [...manual.columns] })[0].item).toMatchObject({
    name: 'Shop',
    amount: 10,
  });
  expect(
    reviewBills('15|Rent|1300', d, today, { kind: 'bill', header: false, columns: ['day', 'name', 'amount'] })[0].item,
  ).toMatchObject({ name: 'Rent', amount: 1300 });
});
it('imports pay schedules and cards and links a matching charge', () => {
  const d = emptyData();
  const pay = reviewBills('Pay Date;Employer;Net Pay;Frequency\n2028-02-03;Work;2200;Every 2 weeks', d, today);
  const cards = reviewBills('Card,Due Day,Current Balance,Minimum payment,APR\nBlue,7,500,35,17.99%', d, today);
  const charges = reviewBills('Name,Amount,Due,Paid from\nMovie,15,6,Blue', d, today);
  const saved = schema.parse(importBills(d, [...charges, ...cards, ...pay]));
  expect(saved.incomes[0]).toMatchObject({ cadence: { kind: 'biweekly', anchor: '2028-02-03' }, amount: 2200 });
  expect(saved.cards[0]).toMatchObject({ name: 'Blue', minimum: 35, apr: 17.99, fullBalance: 500 });
  expect(saved.bills[0].cardId).toBe(saved.cards[0].id);
});
it('rejects invalid quotes, dates and conflicting totals', () => {
  for (const text of ['Name,Due,Cost\nA,5,"1,000', 'Bill,Date,Amt\nGas,2028-02-31,50', 'Bill,Day,Cash,Amount\nHeat,5,21,31']) {
    expect(reviewBills(text, emptyData(), today)[0].issue).toBeTruthy();
  }
});
