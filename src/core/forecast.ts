import { projectCard } from './cards';
import { cents, dollars, total } from './money';
import { addDays, dateInMonth, fromISO, type ISODate, toISO } from './dates';
import { shiftedOccurrences, occurrences } from './schedule';
import type { CreditCard, Income, MirvaData, Payment, TargetType } from './types';

export { plannedCardPayment } from './cards';
export interface ForecastEvent {
  key: string;
  /** The date the money actually moves (after weekend shifts). */
  date: ISODate;
  /** The scheduled due date this belongs to. */
  due: ISODate;
  type: TargetType | 'spending';
  refId: string;
  label: string;
  sub: string;
  /** Signed: positive in, negative out. */
  amount: number;
  overdue: boolean;
  /** Original posting date when the forecast carries an unpaid debit into today. */
  overdueFrom?: ISODate;
  autopay: boolean;
  estimate: boolean;
  balanceAfter: number;
}

export interface Period {
  label: string;
  start: ISODate;
  end: ISODate;
  startBalance: number;
  moneyIn: number;
  moneyOut: number;
  endBalance: number;
  paychecks: number;
  payments: number;
  isCurrent: boolean;
}

export interface Forecast {
  today: ISODate;
  /** Bank balance you entered. */
  bankBalance: number;
  /** Payments you marked paid that haven't cleared yet. */
  pending: number;
  /** What Mirva starts the projection from. */
  start: number;
  events: ForecastEvent[];
  lowest: { amount: number; date: ISODate };
  floor: number;
  safeToUse: number;
  keep: number;
  /** Safe to use holds until this date, usually the next payday. */
  safeUntil: ISODate | null;
  nextPayday: { date: ISODate; amount: number } | null;
  nextChecks: ForecastEvent[];
  keepItems: ForecastEvent[];
  shortfall: { amount: number; date: ISODate } | null;
  periods: Period[];
  daily: { date: ISODate; balance: number; low: number }[];
}

export const paymentKey = (type: TargetType, id: string, due: ISODate) => `${type}:${id}:${due}`;

/** The paycheck amount in effect on a date, honoring dated changes. */
export function incomeAmountOn(inc: Income, date: ISODate): number {
  let amt = inc.amount;
  let best = '';
  for (const c of inc.changes) {
    if (c.from <= date && c.from >= best) {
      best = c.from;
      amt = c.amount;
    }
  }
  return amt;
}

/** Monthly interest you'd pay on what's left of the statement balance. */
export function interestCost(card: CreditCard, paid: number, onDate?: ISODate): number {
  const left = Math.max(0, card.statementBalance - paid);
  const apr = card.promoUntil && onDate && onDate <= card.promoUntil ? (card.promoApr ?? 0) : card.apr;
  return Math.round((left * apr) / 100 / 12);
}

/** The next due date on or after `from` for a day of the month. */
export function nextDueDate(day: number, from: ISODate): ISODate {
  const d = fromISO(from);
  const thisMonth = dateInMonth(d.getFullYear(), d.getMonth(), day);
  if (thisMonth >= from) return thisMonth;
  return dateInMonth(d.getFullYear(), d.getMonth() + 1, day);
}

export type RawEvent = Omit<ForecastEvent, 'balanceAfter'>;

function paidMap(payments: Payment[]) {
  const m = new Map<string, number>();
  for (const p of payments)
    m.set(
      paymentKey(p.targetType, p.targetId, p.dueDate),
      total([m.get(paymentKey(p.targetType, p.targetId, p.dueDate)) ?? 0, p.amount]),
    );
  return m;
}

/** Use the scheduled day and stable ties regardless of checkoff order. */
export function compareSchedule(a: RawEvent, b: RawEvent) {
  return (
    (a.overdueFrom ?? a.date).localeCompare(b.overdueFrom ?? b.date) ||
    Math.sign(b.amount) - Math.sign(a.amount) ||
    a.label.localeCompare(b.label) ||
    a.key.localeCompare(b.key)
  );
}

/** Every scheduled money movement in a window, before paid items are removed. */
export function scheduledEvents(data: MirvaData, from: ISODate, to: ISODate): RawEvent[] {
  if (to < from) return [];
  const ev: RawEvent[] = [];
  const base = { overdue: false, autopay: false, estimate: false };
  for (const inc of data.incomes) {
    for (const o of shiftedOccurrences(inc.cadence, inc.weekend, from, to)) {
      if (inc.startDate && o.due < inc.startDate) continue;
      ev.push({
        ...base,
        key: paymentKey('income', inc.id, o.due),
        date: o.on,
        due: o.due,
        type: 'income',
        refId: inc.id,
        label: inc.name,
        sub: 'Paycheck',
        amount: incomeAmountOn(inc, o.due),
      });
    }
  }
  for (const b of data.bills) {
    if (b.cardSource) continue; // Checking is debited by the card payment, not this charge.
    for (const o of shiftedOccurrences(b.cadence, b.weekend, from, to)) {
      if (b.startDate && o.due < b.startDate) continue;
      if (b.endDate && o.due > b.endDate) continue;
      ev.push({
        ...base,
        estimate: b.estimate,
        key: paymentKey('bill', b.id, o.due),
        date: o.on,
        due: o.due,
        type: 'bill',
        refId: b.id,
        label: b.name,
        sub: 'Bill',
        amount: -b.amount,
      });
    }
  }
  for (const c of data.cards) {
    if (!c.active) continue;
    projectCard(data, c, from, to).payments.forEach(({ due, amount: amt, estimate }) => {
      if (amt <= 0) return;
      const planLabel =
        c.plan === 'minimum'
          ? 'minimum'
          : c.plan === 'full'
            ? 'full balance'
            : c.plan === 'custom'
              ? 'set amount'
              : 'pay statement';
      ev.push({
        ...base,
        estimate,
        key: paymentKey('card', c.id, due),
        date: due,
        due,
        type: 'card',
        refId: c.id,
        label: c.name,
        sub: `Card · ${planLabel}`,
        amount: -amt,
      });
    });
  }
  const allocated = paidMap(data.payments);
  for (const l of data.loans) {
    if (l.paymentsLeft <= 0) continue;
    const carried = (data.obligations ?? []).filter((e) => {
      if (e.type !== 'loan' || e.refId !== l.id || e.date >= from) return false;
      const paid = allocated.get(e.key) ?? 0;
      return paid < Math.abs(e.amount) && (paid > 0 || !l.countedThrough || e.due > l.countedThrough);
    }).length;
    const dues = occurrences({ kind: 'monthly', day: l.dueDay }, from, to)
      .filter((due) => !l.countedThrough || due > l.countedThrough)
      .filter((due) => {
        const key = paymentKey('loan', l.id, due);
        const dueAmount = Math.abs(data.obligations?.find((e) => e.key === key)?.amount ?? l.payment);
        return (allocated.get(key) ?? 0) < dueAmount;
      })
      .slice(0, Math.max(0, l.paymentsLeft - carried));
    dues.forEach((due, i) => {
      const made = l.totalPayments ? l.totalPayments - l.paymentsLeft + carried + i + 1 : null;
      ev.push({
        ...base,
        key: paymentKey('loan', l.id, due),
        date: due,
        due,
        type: 'loan',
        refId: l.id,
        label: l.name,
        sub: made ? `Payment ${made} of ${l.totalPayments}` : 'Loan payment',
        amount: -l.payment,
      });
    });
  }
  for (const o of data.oneTimes) {
    if (o.date >= from && o.date <= to) {
      ev.push({
        ...base,
        key: paymentKey('oneTime', o.id, o.date),
        date: o.date,
        due: o.date,
        type: 'oneTime',
        refId: o.id,
        label: o.name,
        sub: o.amount >= 0 ? 'One-time · money in' : 'One-time',
        amount: o.amount,
      });
    }
  }
  return ev.map((e) => {
    const edit = data.dateAmounts?.[e.key];
    return edit ? { ...e, amount: Math.sign(e.amount) * edit.amount, estimate: false } : e;
  });
}

export function buildForecast(data: MirvaData, todayISO: ISODate): Forecast {
  const s = data.settings;
  const horizonEnd = addDays(todayISO, s.horizonDays - 1);
  const asOfDate = toISO(new Date(data.balance.asOf));
  const paid = paidMap(data.payments);

  const pending = total(
    data.payments.filter((p) => !p.cleared && !p.incoming && p.targetType !== 'income').map((p) => p.amount),
  );
  const raw: RawEvent[] = [];
  const past = scheduledEvents(data, data.trackedFrom ?? addDays(asOfDate, 1), addDays(todayISO, -1));
  const scheduled = scheduledEvents(data, todayISO, horizonEnd);
  // An occurrence frozen on first allocation or rollover takes precedence over a regenerated schedule.
  const byKey = new Map([...past, ...scheduled, ...(data.obligations ?? [])].map((e) => [e.key, e]));
  for (const e of byKey.values()) {
    if (e.date > horizonEnd) continue;
    const left = remaining(e, paid);
    if (!left) continue;
    if (e.date < todayISO) {
      // Passing a due date never confirms a bank transaction.
      if (left < 0)
        raw.push({ ...e, amount: left, date: todayISO, overdueFrom: e.date, overdue: true, sub: 'Overdue · ' + e.due });
    } else raw.push({ ...e, amount: left });
  }
  const start = total([data.balance.amount, -pending]);
  if (s.weeklySpending > 0) {
    for (let d = todayISO; d <= horizonEnd; d = addDays(d, 7)) {
      raw.push({
        key: `spending:${d}`,
        date: d,
        due: d,
        type: 'spending',
        refId: 'spending',
        label: 'Everyday spending',
        sub: 'Groceries, gas and the like',
        amount: -(data.actuals?.find((x) => x.key === 'spending:' + d)?.amount ?? s.weeklySpending),
        overdue: false,
        autopay: false,
        estimate: true,
      });
    }
  }
  // Display scheduled credits first. Only the bank balance funds spending.
  raw.sort((a, b) => a.date.localeCompare(b.date) || Math.sign(b.amount) - Math.sign(a.amount) || compareSchedule(a, b));

  let minor = cents(start);
  let lowest = { amount: start, date: todayISO };
  const events: ForecastEvent[] = raw.map((e) => {
    minor += cents(e.amount);
    const bal = dollars(minor);
    if (bal < lowest.amount) lowest = { amount: bal, date: e.date };
    return { ...e, balanceAfter: bal };
  });

  const floor = s.safetyFloor;
  const paychecks = events.filter((e) => e.type === 'income' && e.amount > 0);
  const firstDate = paychecks[0]?.date;
  const nextPayday = firstDate
    ? { date: firstDate, amount: total(paychecks.filter((e) => e.date === firstDate).map((e) => e.amount)) }
    : null;
  const seen = new Set<string>();
  const nextChecks = paychecks.filter((e) => {
    if (seen.has(e.refId) && e.date !== firstDate) return false;
    seen.add(e.refId);
    return true;
  });
  const safeUntil = nextPayday?.date ?? null;
  const keepUntil = nextPayday && nextPayday.date > todayISO ? addDays(nextPayday.date, -1) : (nextPayday?.date ?? horizonEnd);
  const keepItems = events.filter((e) => e.amount < 0 && e.date <= keepUntil);
  // Reserve today’s bills until confirmed. Future payday bills use that day’s projected cash flow.
  const cashAfterBills = total([start, ...keepItems.map((e) => e.amount)]);
  const safeToUse = Math.max(0, dollars(cents(Math.min(lowest.amount, cashAfterBills)) - cents(floor)));
  const shortfall = lowest.amount < floor ? { amount: round2(floor - lowest.amount), date: lowest.date } : null;

  const daily: Forecast['daily'] = [];
  let i = 0;
  let running = start;
  for (let d = todayISO; d <= horizonEnd; d = addDays(d, 1)) {
    let low = running;
    while (i < events.length && events[i].date === d) {
      running = events[i++].balanceAfter;
      low = Math.min(low, running);
    }
    daily.push({ date: d, balance: running, low });
  }

  return {
    today: todayISO,
    bankBalance: data.balance.amount,
    pending,
    start,
    events,
    lowest,
    floor,
    safeToUse,
    keep: Math.max(0, round2(start - safeToUse)),
    safeUntil,
    nextPayday,
    nextChecks,
    keepItems,
    shortfall,
    periods: buildPeriods(events, start, todayISO, horizonEnd, s.splitDay, s.groupBy),
    daily,
  };
}

function remaining(e: RawEvent, paid: Map<string, number>): number {
  const p = paid.get(e.key) ?? 0;
  if (p === 0) return e.amount;
  if (e.amount > 0) return 0;
  const left = dollars(cents(Math.abs(e.amount)) - cents(p));
  return left <= 0.005 ? 0 : Math.sign(e.amount) * round2(left);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Split the look-ahead into half-months (1st to split day, then to month end), or whole months. */
export function periodBounds(
  d: ISODate,
  splitDay: number,
  groupBy: 'half' | 'paycheck' | 'month',
): { start: ISODate; end: ISODate } {
  const x = fromISO(d);
  const y = x.getFullYear();
  const m = x.getMonth();
  const last = dateInMonth(y, m, 31);
  if (groupBy === 'month') return { start: dateInMonth(y, m, 1), end: last };
  if (x.getDate() <= splitDay) return { start: dateInMonth(y, m, 1), end: dateInMonth(y, m, splitDay) };
  return { start: dateInMonth(y, m, splitDay + 1), end: last };
}

function buildPeriods(
  events: ForecastEvent[],
  start: number,
  from: ISODate,
  to: ISODate,
  splitDay: number,
  groupBy: 'half' | 'paycheck' | 'month',
): Period[] {
  const periods: Period[] = [];
  if (groupBy === 'paycheck') {
    const paydays = events.filter((e) => e.type === 'income').map((e) => e.date);
    const cuts = [from, ...Array.from(new Set(paydays)).filter((d) => d > from)];
    let bal = start;
    cuts.forEach((c, idx) => {
      const end = idx + 1 < cuts.length ? addDays(cuts[idx + 1], -1) : to;
      const p = summarize(events, c, end, bal, idx === 0);
      p.label = idx === 0 ? `Now to ${short(end)}` : `Payday ${short(c)}`;
      periods.push(p);
      bal = p.endBalance;
    });
    return periods;
  }
  let bal = start;
  let cursor = from;
  let first = true;
  while (cursor <= to) {
    const b = periodBounds(cursor, splitDay, groupBy);
    const end = b.end < to ? b.end : to;
    const p = summarize(events, cursor, end, bal, first);
    p.start = cursor;
    p.end = end;
    p.label = groupBy === 'month' ? monthLabel(b.start) : `${short(cursor)} to ${fromISO(end).getDate()}`;
    periods.push(p);
    bal = p.endBalance;
    cursor = addDays(b.end, 1);
    first = false;
  }
  return periods;
}

function summarize(events: ForecastEvent[], from: ISODate, to: ISODate, startBalance: number, isCurrent: boolean): Period {
  const inRange = events.filter((e) => e.date >= from && e.date <= to);
  const moneyIn = total(inRange.filter((e) => e.amount > 0).map((e) => e.amount));
  const moneyOut = -total(inRange.filter((e) => e.amount < 0).map((e) => e.amount));
  return {
    label: '',
    start: from,
    end: to,
    startBalance,
    moneyIn: round2(moneyIn),
    moneyOut: round2(moneyOut),
    endBalance: round2(startBalance + moneyIn - moneyOut),
    paychecks: inRange.filter((e) => e.type === 'income').length,
    payments: inRange.filter((e) => e.amount < 0).length,
    isCurrent,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (d: ISODate) => `${MONTHS[fromISO(d).getMonth()]} ${fromISO(d).getDate()}`;
const monthLabel = (d: ISODate) => `${MONTHS[fromISO(d).getMonth()]} ${fromISO(d).getFullYear()}`;
