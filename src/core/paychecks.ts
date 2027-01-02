import { total } from './money';
import { addDays, addMonths, fmtShort } from './dates';
import { compareSchedule, paymentKey, scheduledEvents, type Forecast, type ForecastEvent } from './forecast';
import type { MirvaData } from './types';

export function upcomingChecks(data: MirvaData, today: string, through = addDays(today, 35)) {
  return scheduledEvents({ ...data, bills: [], cards: [], loans: [], oneTimes: [] }, today, through)
    .filter(
      (e) =>
        e.type === 'income' &&
        e.amount > 0 &&
        !data.payments.some((p) => p.targetType === 'income' && p.targetId === e.refId && p.dueDate === e.due),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type ChecklistRow = ForecastEvent & { included?: boolean; paidOn?: string };
export function activityDate(e: ChecklistRow) {
  return e.paidOn ?? e.overdueFrom ?? e.date;
}
export function compareActivity(a: ChecklistRow, b: ChecklistRow) {
  return activityDate(a).localeCompare(activityDate(b)) || compareSchedule(a, b);
}
export function checkedSince(data: MirvaData, today: string) {
  return addDays(today, -(data.settings.checkedDays ?? 10));
}

export function paymentDates(e: ChecklistRow) {
  const paid = e.amount > 0 ? 'Received ' : 'Paid ';
  return e.paidOn && e.paidOn !== e.due
    ? paid + fmtShort(e.paidOn) + ' · Due ' + fmtShort(e.due)
    : paid + fmtShort(e.paidOn ?? e.date);
}

export function firstHistoryMonth(data: MirvaData, today: string) {
  const previous = addMonths(today, -1).slice(0, 7);
  return data.payments.reduce(
    (first, p) => (p.cleared && p.paidOn.slice(0, 7) < first ? p.paidOn.slice(0, 7) : first),
    previous,
  );
}

export function balanceChecklist(data: MirvaData, f: Forecast, month?: string) {
  const through = month ? addDays(addMonths(month + '-01', 1), -1) : addDays(f.today, 29);
  const end = f.daily[f.daily.length - 1].date;
  const inRange = (e: Omit<ChecklistRow, 'balanceAfter'>) =>
    month
      ? (e.overdueFrom ?? e.date).startsWith(month) || e.paidOn?.startsWith(month) || e.due.startsWith(month)
      : e.date <= through;
  const rows = new Map<string, ChecklistRow>();
  for (const e of f.events) if (inRange(e)) rows.set(e.key, e);
  // In arrived-only mode deposits still need a checkbox, without adding forecast cash.
  for (const e of through >= f.today ? upcomingChecks(data, f.today, through < end ? through : end) : [])
    if (inRange(e) && !rows.has(e.key)) rows.set(e.key, { ...e, balanceAfter: 0 });
  for (const e of recentlyChecked(data, f, month ? undefined : checkedSince(data, f.today)))
    if ((!month || inRange(e)) && !rows.has(e.key)) rows.set(e.key, e);
  return [...rows.values()].sort(compareActivity);
}

export function recentlyChecked(data: MirvaData, f: Forecast, from?: string) {
  const rows = new Map<string, ChecklistRow>();
  const obligations = new Map(data.obligations?.map((e) => [e.key, e]));
  const confirmed = new Map<string, string>();
  const pending = new Set<string>();
  for (const p of data.payments) {
    const key = paymentKey(p.targetType, p.targetId, p.dueDate);
    if (!p.cleared) pending.add(key);
    else if ((!from || p.paidOn >= from) && p.paidOn <= f.today && p.paidOn > (confirmed.get(key) ?? ''))
      confirmed.set(key, p.paidOn);
  }
  for (const a of data.actuals ?? []) {
    const e = obligations.get(a.key);
    if (!e || !confirmed.has(a.key) || pending.has(a.key)) continue;
    rows.set(e.key, {
      ...e,
      paidOn: confirmed.get(a.key),
      estimate: false,
      balanceAfter: 0,
      amount: e.amount > 0 ? a.amount : -a.amount,
      included: true,
    });
  }
  return [...rows.values()].sort(compareActivity);
}

export function uncheck(data: MirvaData, e: ChecklistRow) {
  if (!e.included) return data;
  const match = (p: MirvaData['payments'][number]) => paymentKey(p.targetType, p.targetId, p.dueDate) === e.key;
  const payments = data.payments.filter(match);
  if (!payments.length || payments.some((p) => !p.cleared)) return data;
  const d = {
    ...data,
    payments: data.payments.filter((p) => !match(p)),
    actuals: data.actuals?.filter((a) => a.key !== e.key),
  };
  const budget = data.dateAmounts?.[e.key]?.amount ?? data.actuals?.find((a) => a.key === e.key)?.budget ?? Math.abs(e.amount);
  d.obligations = data.obligations?.map((x) => (x.key === e.key ? { ...x, amount: Math.sign(e.amount) * budget } : x));
  if (e.type === 'loan' || e.type === 'card') {
    const last = data.payments.filter((p) => p.targetId === e.refId && p.targetType === e.type).at(-1);
    const prior = payments[0].priorDebt;
    if (!last || !match(last) || !prior) return data;
    if (e.type === 'loan')
      d.loans = data.loans.map((l) => (l.id === e.refId ? { ...l, balance: prior.balance, paymentsLeft: prior.other } : l));
    else
      d.cards = data.cards.map((c) => {
        if (c.id !== e.refId) return c;
        if (!c.readings?.length) return { ...c, fullBalance: prior.balance, statementBalance: prior.other };
        const readings = c.readings.slice();
        let restore = 0;
        for (const payment of payments) {
          const index = readings.findIndex(
            (r) =>
              r.date > payment.paidOn ||
              (r.date === payment.paidOn &&
                data.payments.findIndex((p) => p.id === r.lastPayment) >= data.payments.indexOf(payment)),
          );
          if (index < 0) restore = total([restore, payment.amount]);
          else {
            const r = readings[index];
            readings[index] = { ...r, expected: total([r.expected, payment.amount]) };
          }
        }
        return {
          ...c,
          readings,
          fullBalance: total([c.fullBalance, restore]),
          statementBalance: restore ? Math.min(total([c.fullBalance, restore]), prior.other) : c.statementBalance,
        };
      });
  }
  return d;
}
