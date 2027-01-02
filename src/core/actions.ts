// Pure changes to the data. The app's store calls these; tests can too.
import { withActual, categoryOf } from './budget';
import { pendingCharges, linkedCard, outstandingCards } from './cards';
import { paymentKey, scheduledEvents, type RawEvent } from './forecast';
import { total } from './money';
import { toISO, addDays, type ISODate } from './dates';
import { savingsBalance } from './goals';
import { occurrences } from './schedule';
import type { CreditCard, MirvaData, LedgerEntry, Loan, Payment, PaymentKind, TargetType } from './types';

let counter = 0;
export const newId = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${(counter++).toString(36)}`;

const clone = (d: MirvaData): MirvaData => JSON.parse(JSON.stringify(d));

function log(d: MirvaData, e: Omit<LedgerEntry, 'id'>) {
  d.ledger.push({ id: newId('l'), ...e });
}

export function setBalance(data: MirvaData, amount: number, todayISO: ISODate, clearedPending: string[]): MirvaData {
  const d = clone(rollForward(data, todayISO));
  d.balanceEntered = true;
  d.balance = { amount, asOf: toISO(new Date()) === todayISO ? new Date().toISOString() : todayISO + 'T12:00:00' };
  for (const p of d.payments) if (clearedPending.includes(p.id)) p.cleared = true;

  return d;
}

/** Record an already completed transfer. Savings never enter the checking forecast. */
export function moveToSavings(data: MirvaData, accountId: string, goalId: string, amount: number, today: ISODate) {
  const account = data.savings.accounts.find((a) => a.id === accountId);
  const goal = data.savings.goals.find((g) => g.id === goalId);
  if (
    !account ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    total([amount]) !== amount ||
    amount > data.balance.amount ||
    total([account.balance, amount]) > 1e10 ||
    (goalId && (!goal || total([goal.saved, amount]) > goal.target))
  )
    return data;
  const d = clone(data);
  d.balance.amount = total([data.balance.amount, -amount]);
  const target = d.savings.accounts.find((a) => a.id === accountId)!;
  target.balance = total([target.balance, amount]);
  if (goal) {
    const saved = d.savings.goals.find((g) => g.id === goalId)!;
    saved.saved = total([saved.saved, amount]);
  }
  return rollForward(d, today);
}

/** Change just the outstanding amount for this occurrence. No bank or debt movement. */
export function setDateAmount(data: MirvaData, event: RawEvent, amount: number): MirvaData {
  if (event.type === 'spending' || !Number.isFinite(amount) || amount <= 0 || amount >= 1e10) return data;
  const key = event.key;
  const prior = total(
    data.payments.filter((p) => paymentKey(p.targetType, p.targetId, p.dueDate) === key).map((p) => p.amount),
  );
  const budget = data.dateAmounts?.[key]?.budget ?? total([Math.abs(event.amount), prior]);
  const gross = total([prior, amount]);
  const dateAmounts = { ...data.dateAmounts, [key]: { amount: gross, budget } };
  const obligations = data.obligations?.map((e) =>
    e.key === key ? { ...e, amount: Math.sign(e.amount) * gross, estimate: false } : e,
  );
  return { ...data, dateAmounts, obligations };
}

export function markPaid(
  data: MirvaData,
  p: {
    targetType: TargetType;
    targetId: string;
    dueDate: ISODate;
    amount: number;
    paidOn: ISODate;
    cleared: boolean;
    kind?: PaymentKind;
    settled?: boolean;
    label: string;
  },
): MirvaData {
  const d = clone(data);
  const key = paymentKey(p.targetType, p.targetId, p.dueDate);
  const existing = d.obligations?.find((e) => e.key === key);
  const event =
    existing ??
    scheduledEvents(
      d,
      p.targetType === 'card' && p.paidOn < p.dueDate ? p.paidOn : addDays(p.dueDate, -3),
      addDays(p.dueDate, 3),
    ).find((e) => e.key === key);
  if (event && !existing) (d.obligations ??= []).push(event);
  const incoming = p.targetType === 'income' || (event?.amount ?? 0) > 0;
  const prior = total(
    d.payments.filter((x) => paymentKey(x.targetType, x.targetId, x.dueDate) === key).map((x) => x.amount),
  );
  const cumulative = total([prior, p.amount]);
  const dueAmount = Math.abs(event?.amount ?? 0);
  const budget = data.dateAmounts?.[key]?.budget ?? dueAmount;
  const complete = p.settled || incoming || cumulative >= dueAmount;
  if (event && complete && p.settled) event.amount = (incoming ? 1 : -1) * cumulative;
  const pay: Payment = {
    label: p.label,
    incoming,
    id: newId('p'),
    targetType: p.targetType,
    targetId: p.targetId,
    dueDate: p.dueDate,
    amount: p.amount,
    paidOn: p.paidOn,
    cleared: p.cleared,
    kind: p.kind ?? 'regular',
  };
  d.payments.push(pay);

  if (p.targetType === 'card') {
    const c = d.cards.find((x) => x.id === p.targetId);
    if (c) {
      pay.priorDebt = { balance: c.fullBalance, other: c.statementBalance };
      const dueAlreadyReserved = p.dueDate < (d.trackedFrom ?? p.paidOn) && !!existing;
      const statement = c.statementBalance;
      applyCardPayment(c, p.amount);
      if (dueAlreadyReserved) c.statementBalance = Math.min(statement, c.fullBalance);
    }
  }
  if (p.targetType === 'loan') {
    const l = d.loans.find((x) => x.id === p.targetId);
    if (l) {
      pay.priorDebt = { balance: l.balance, other: l.paymentsLeft };
      // Older backups may already have counted a past installment.
      const counted = prior === 0 && l.countedThrough && p.dueDate <= l.countedThrough;
      if (!counted && prior < l.payment && complete) applyLoanPayment(l, cumulative, true);
    }
  }
  if (complete)
    return withActual(d, {
      key,
      date: p.dueDate,
      label: p.label,
      budget,
      amount: cumulative,
      category: categoryOf(d, { type: p.targetType, refId: p.targetId }),
      group: incoming ? 'income' : p.targetType === 'card' ? 'payment' : 'expense',
    });
  return d;
}

export function applyCardPayment(c: CreditCard, amount: number) {
  c.statementBalance = Math.max(0, round(c.statementBalance - amount));
  c.fullBalance = Math.max(0, round(c.fullBalance - amount));
}

export function applyLoanPayment(l: Loan, amount: number, settled = false) {
  const interest = (l.balance * l.apr) / 100 / 12;
  l.balance = Math.max(0, round(l.balance - Math.max(0, amount - interest)));
  if (settled || amount >= l.payment) l.paymentsLeft = Math.max(0, l.paymentsLeft - 1);
  // An extra payment shortens the loan.
  if (l.balance <= 0) l.paymentsLeft = 0;
}

/** Freeze due amounts without treating the passage of time as a payment. */
export function rollForward(data: MirvaData, todayISO: ISODate): MirvaData {
  let changed = false;
  const d = clone(data);
  const start = d.trackedFrom ?? addDays(toISO(new Date(d.balance.asOf)), 1);
  if (start < todayISO) {
    const frozen = new Map((d.obligations ?? []).map((e) => [e.key, e]));
    for (const event of scheduledEvents(d, start, addDays(todayISO, -1))) {
      if (!frozen.has(event.key)) frozen.set(event.key, event);
    }
    d.obligations = [...frozen.values()];
    for (const card of d.cards) {
      const charges = pendingCharges(d, card, start, addDays(todayISO, -1));
      card.fullBalance = total([card.fullBalance, ...charges.map((x) => x.amount)]);
      // Leave unpaid past dues in obligations. Don't reserve them again next month.
      if (occurrences({ kind: 'monthly', day: card.dueDay }, start, addDays(todayISO, -1)).length) {
        const overdue = outstandingCards(d, card.id, todayISO);
        card.statementBalance = Math.max(0, total([card.fullBalance, -overdue]));
      }
    }
    d.trackedFrom = todayISO;
    changed = true;
  } else if (!d.trackedFrom) {
    d.trackedFrom = todayISO;
    changed = true;
  }
  const month = todayISO.slice(0, 7);
  const saved = savingsBalance(d);
  // Older savings-only budgets kept a single goal in settings.
  if (!d.settings.funding && !d.savings.goals.length && d.settings.paysBills === false && d.settings.goalTarget) {
    const id = 'legacy-savings-target',
      target = d.settings.goalTarget;
    d.savings.goals.push({
      id,
      name: d.settings.goalName || 'Savings goal',
      target,
      saved: Math.min(target, Math.max(0, saved)),
      monthly: 0,
    });
    d.settings.funding = { split: false, order: [id], percentages: [100] };
    changed = true;
  }
  const snap = d.savings.history.find((h) => h.month === month);
  if (!snap) {
    d.savings.history.push({ month, total: saved });
    changed = true;
  } else if (snap.total !== saved) {
    snap.total = saved;
    changed = true;
  }
  return changed ? d : data;
}

export function addOneTime(data: MirvaData, name: string, amount: number, date: ISODate): MirvaData {
  const d = clone(data);
  d.oneTimes.push({ id: newId('o'), name, amount, date });
  return d;
}

type Collection = 'bills' | 'cards' | 'loans' | 'incomes' | 'oneTimes';
export function upsert<K extends Collection>(data: MirvaData, key: K, item: MirvaData[K][number]): MirvaData {
  const d = clone(data);
  const list = d[key] as { id: string }[];
  const i = list.findIndex((x) => x.id === (item as { id: string }).id);
  if (i >= 0) list[i] = item as { id: string };
  else list.push(item as { id: string });
  if (key === 'cards') {
    for (const b of d.bills) {
      const card = linkedCard(b, data.cards) ?? linkedCard(b, d.cards);
      if (card) {
        b.cardId = card.id;
        b.cardSource = d.cards.find((x) => x.id === card.id)?.name ?? card.name;
      }
    }
  }
  return d;
}

export function remove(data: MirvaData, key: Collection, id: string): MirvaData {
  const d = clone(data);
  (d[key] as { id: string }[]) = (d[key] as { id: string }[]).filter((x) => x.id !== id);
  // Deleting a schedule must never cancel a pending bank debit.
  return d;
}

/** Record money you moved to cards, loans or savings from Use my free money. */
export function recordUse(
  data: MirvaData,
  items: { targetType: 'card' | 'loan' | 'goal' | 'savings'; targetId: string; name: string; amount: number }[],
  todayISO: ISODate,
): MirvaData {
  const d = clone(data);
  if (!d.savings.accounts.length && items.some((i) => ['goal', 'savings'].includes(i.targetType) && i.amount > 0)) {
    d.savings.accounts.push({ id: newId('s'), name: 'Savings', balance: 0, apr: 0 });
  }
  for (const it of items) {
    if (it.amount <= 0) continue;
    if (it.targetType === 'card') {
      const c = d.cards.find((x) => x.id === it.targetId);
      if (c) applyCardPayment(c, it.amount);
    } else if (it.targetType === 'loan') {
      const l = d.loans.find((x) => x.id === it.targetId);
      if (l) {
        l.balance = total([l.balance, -it.amount]);
        if (l.balance <= 0) {
          l.balance = 0;
          l.paymentsLeft = 0;
        }
      }
    } else if (it.targetType === 'goal') {
      const g = d.savings.goals.find((x) => x.id === it.targetId);
      if (g) g.saved = round(g.saved + it.amount);
      const a = [...d.savings.accounts].sort((x, y) => y.apr - x.apr)[0];
      if (a) a.balance = round(a.balance + it.amount);
    } else {
      const a =
        d.savings.accounts.find((x) => x.id === it.targetId) ??
        [...d.savings.accounts].sort((x, y) => y.apr - x.apr)[0];
      if (a) a.balance = round(a.balance + it.amount);
    }
    // It leaves checking now: a one-time item today, already counted as paid.
    const id = newId('o');
    d.oneTimes.push({ id, name: it.name, amount: -it.amount, date: todayISO });
    d.payments.push({
      id: newId('p'),
      targetType: 'oneTime',
      targetId: id,
      label: it.name,
      dueDate: todayISO,
      amount: it.amount,
      paidOn: todayISO,
      cleared: false,
      kind: 'regular',
    });
    log(d, {
      date: todayISO,
      kind: it.targetType === 'goal' ? 'savings' : it.targetType,
      label: it.name,
      amount: -it.amount,
      putToWork: it.amount,
    });
  }
  return d;
}

const round = (n: number) => Math.round(n * 100) / 100;
