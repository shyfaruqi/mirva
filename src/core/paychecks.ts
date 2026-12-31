import { addDays } from './dates';
import { paymentKey, scheduledEvents, type Forecast, type ForecastEvent } from './forecast';
import type { MirvaData } from './types';

export function upcomingChecks(data: MirvaData, today: string) {
  return scheduledEvents({ ...data, bills: [], cards: [], loans: [], oneTimes: [] }, today, addDays(today, 35))
    .filter(
      (e) =>
        e.type === 'income' &&
        e.amount > 0 &&
        !data.payments.some((p) => p.targetType === 'income' && p.targetId === e.refId && p.dueDate === e.due),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type ChecklistRow = ForecastEvent & { included?: boolean };
export function balanceChecklist(data: MirvaData, f: Forecast) {
  const through = addDays(f.today, Math.min(30, data.settings.horizonDays) - 1);
  const rows = new Map<string, ChecklistRow>();
  for (const e of f.events) if (e.date <= through) rows.set(e.key, e);
  // In arrived-only mode deposits still need a checkbox, without adding forecast cash.
  for (const e of upcomingChecks(data, f.today))
    if (e.date <= through && !rows.has(e.key)) rows.set(e.key, { ...e, balanceAfter: 0 });
  for (const e of recentlyChecked(data, f)) if (!rows.has(e.key)) rows.set(e.key, e);
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || Math.sign(b.amount) - Math.sign(a.amount));
}

export function recentlyChecked(data: MirvaData, f: Forecast) {
  const from = addDays(f.today, 1 - (data.settings.checkedDays ?? 10));
  const rows = new Map<string, ChecklistRow>();
  const obligations = new Map(data.obligations?.map((e) => [e.key, e]));
  const confirmed = new Set<string>();
  const pending = new Set<string>();
  for (const p of data.payments) {
    const key = paymentKey(p.targetType, p.targetId, p.dueDate);
    if (!p.cleared) pending.add(key);
    else if (p.paidOn >= from && p.paidOn <= f.today) confirmed.add(key);
  }
  for (const a of data.actuals ?? []) {
    const e = obligations.get(a.key);
    if (!e || !confirmed.has(a.key) || pending.has(a.key)) continue;
    rows.set(e.key, { ...e, balanceAfter: 0, amount: e.amount > 0 ? a.amount : -a.amount, included: true });
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || Math.sign(b.amount) - Math.sign(a.amount));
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
  const budget = data.actuals?.find((a) => a.key === e.key)?.budget ?? Math.abs(e.amount);
  d.obligations = data.obligations?.map((x) => (x.key === e.key ? { ...x, amount: Math.sign(e.amount) * budget } : x));
  if (e.type === 'loan' || e.type === 'card') {
    const last = data.payments.filter((p) => p.targetId === e.refId && p.targetType === e.type).at(-1);
    const prior = payments[0].priorDebt;
    if (!last || !match(last) || !prior) return data;
    if (e.type === 'loan')
      d.loans = data.loans.map((l) => (l.id === e.refId ? { ...l, balance: prior.balance, paymentsLeft: prior.other } : l));
    else
      d.cards = data.cards.map((c) =>
        c.id === e.refId ? { ...c, fullBalance: prior.balance, statementBalance: prior.other } : c,
      );
  }
  return d;
}
