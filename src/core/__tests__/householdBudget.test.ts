import { it, expect } from 'vitest';
import { emptyData } from '../types';
import { markPaid, moveToSavings, setBalance, rollForward } from '../actions';
import { buildForecast } from '../forecast';
import { activityDate, balanceChecklist, firstHistoryMonth, paymentDates } from '../paychecks';
import { currencyInput } from '../money';
import { folderInvitation } from '../folderInvite';
const day = '2027-12-31';
function plan() {
  const d = emptyData();
  d.balance = { asOf: day, amount: 2000 };
  d.trackedFrom = day;
  d.bills = [
    {
      id: 'rent',
      name: 'Rent',
      amount: 780,
      cadence: { kind: 'monthly', day: 1 },
      weekend: 'none',
      estimate: false,
      autopay: false,
    },
  ];
  return d;
}
it('places an early card payment before upcoming bills while keeping its due date', () => {
  const d = plan();
  d.cards = [
    {
      id: 'c',
      name: 'Travel',
      fullBalance: 800,
      statementBalance: 600,
      minimum: 50,
      dueDay: 15,
      apr: 12,
      plan: 'minimum',
      active: true,
    },
  ];
  const paid = markPaid(d, {
    targetType: 'card',
    targetId: 'c',
    label: 'Travel',
    dueDate: '2028-01-15',
    paidOn: day,
    cleared: true,
    amount: 50,
  });
  const rows = balanceChecklist(paid, buildForecast(paid, '2028-01-01'));
  expect(rows.map(activityDate)).toEqual([day, '2028-01-01']);
  expect(rows[0]).toMatchObject({ included: true, due: '2028-01-15', paidOn: day });
  expect(paymentDates(rows[0])).toContain('Due Jan 15');
});
it('shows both dates across New Year, retains paid months and does not deduct twice', () => {
  const d = markPaid(plan(), {
    targetType: 'bill',
    targetId: 'rent',
    label: 'Rent',
    dueDate: '2028-01-01',
    paidOn: day,
    cleared: true,
    amount: 780,
  });
  const jan = rollForward(d, '2028-01-03');
  const f = buildForecast(jan, '2028-01-03');
  expect(f.daily[0].balance).toBe(2000);
  const paid = balanceChecklist(jan, f).filter((e) => e.included);
  expect(paid).toHaveLength(1);
  expect(paymentDates(paid[0])).toBe('Paid Dec 31 · Due Jan 1');
  expect(balanceChecklist(jan, f, '2027-12')).toEqual(paid);
  expect(balanceChecklist(jan, f, '2028-01')).toEqual(paid);
  jan.settings.checkedDays = 2;
  expect(balanceChecklist(jan, f).some((e) => e.included)).toBe(false);
  expect(firstHistoryMonth(jan, '2028-04-01')).toBe('2027-12');
  expect(balanceChecklist(jan, buildForecast(jan, '2028-04-01'), '2027-12')).toEqual(paid);
});
it('counts thirty days including today without truncating the configured forecast', () => {
  const d = plan();
  d.settings.horizonDays = 90;
  d.oneTimes = ['2028-01-29', '2028-01-30'].map((date) => ({ id: date, name: date, date, amount: -50 }));
  const f = buildForecast(d, day);
  expect(balanceChecklist(d, f).map((e) => e.label)).toEqual(['Rent', '2028-01-29']);
  expect(f.daily).toHaveLength(90);
});
it('totals the next payday and lists the next check for each income without combining later dates', () => {
  const d = plan();
  d.incomes = [1, 1, 3].map((date, i) => ({
    id: String(i),
    name: 'Job ' + i,
    amount: 100.01 + i,
    changes: [],
    weekend: 'none',
    cadence: { kind: 'monthly', day: date },
  }));
  const f = buildForecast(d, day);
  expect(f.nextPayday).toEqual({ date: '2028-01-01', amount: 201.02 });
  expect(f.nextChecks.map((x) => x.label)).toEqual(['Job 0', 'Job 1', 'Job 2']);
  const paid = markPaid(d, {
    targetType: 'income',
    targetId: '0',
    label: 'Job 0',
    dueDate: '2028-01-01',
    paidOn: day,
    cleared: true,
    amount: 100.01,
  });
  expect(buildForecast(paid, day).nextPayday?.amount).toBe(101.01);
});
it('updates only checking and never confirms a due bill', () => {
  const d = setBalance(plan(), 1300, '2028-01-01', []);
  expect(d.payments).toEqual([]);
  expect(buildForecast(d, '2028-01-01').events[0].amount).toBe(-780);
});
it('accepts dollar amounts, signed balances and cents without accepting malformed edits', () => {
  expect(currencyInput('', '$1,200.45')).toBe('1200.45');
  expect(currencyInput('', '-.5', true)).toBe('-0.5');
  for (const v of ['30a', '1e4', '12.456', '-50', '1,55', '3..0']) expect(currencyInput('30', v)).toBe('30');
});
it('moves cents from checking into one savings account and goal exactly once', () => {
  const d = plan();
  d.settings.horizonDays = 30;
  const safe = buildForecast(d, day).safeToUse;
  expect(safe).toBeGreaterThan(40.15);
  d.savings.accounts = [
    { id: 's', name: 'Bank', balance: 200, apr: 3 },
    { id: 's2', name: 'Home', balance: 100, apr: 0 },
  ];
  d.savings.goals = [{ id: 'g', name: 'Vacation', target: 700, saved: 100, monthly: 0 }];
  expect(buildForecast(d, day).safeToUse).toBe(safe);
  const next = moveToSavings(d, 's2', 'g', 40.15, day);
  expect(next.balance.amount).toBe(1959.85);
  expect(next.savings.accounts.map((a) => a.balance)).toEqual([200, 140.15]);
  expect(next.savings.goals[0].saved).toBe(140.15);
  expect(next.savings.history.at(-1)?.total).toBe(340.15);
  expect(buildForecast(next, day).safeToUse).toBe(safe - 40.15);
  expect(next.payments).toEqual([]);
  expect(next.oneTimes).toEqual([]);
  for (const n of [-1, 0, 700, 2001, 0.005]) expect(moveToSavings(d, 's2', 'g', n, day)).toBe(d);
  expect(moveToSavings(d, 'missing', '', 30, day)).toBe(d);
  expect(moveToSavings(d, 's2', '', 30, day).savings.goals[0].saved).toBe(100);
});
it('shares a folder URL with directions, never a local path or login credentials', () => {
  const link = 'https://1drv.ms/f/example?x=1';
  expect(folderInvitation(link)).toContain(link);
  expect(folderInvitation(link)).toContain('Join household');
  for (const link of [
    'file:///C:/budget',
    'C:/budget',
    'https://name:pass@example.org/test',
    'http://example.org/sharing',
    'https://example.org/path\nhello',
  ])
    expect(folderInvitation(link)).toBe('');
});
