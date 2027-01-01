import { addDays, toISO } from './dates';
import { total } from './money';
import { occurrences, shiftedOccurrences } from './schedule';
import type { Bill, CreditCard, MirvaData } from './types';
import type { Forecast } from './forecast';

export function linkedCard(b: Bill, cards: CreditCard[]) {
  if (!b.cardSource) return;
  if (b.cardId) return cards.find((c) => c.id === b.cardId);
  const matches = cards.filter((c) => c.name.trim().toLowerCase() === b.cardSource!.trim().toLowerCase());
  return matches.length === 1 ? matches[0] : undefined;
}
export const activeApr = (c: CreditCard, date: string) => (c.promoUntil && date <= c.promoUntil ? (c.promoApr ?? 0) : c.apr);

export function plannedCardPayment(c: CreditCard) {
  const requested =
    c.plan === 'minimum'
      ? c.minimum
      : c.plan === 'full'
        ? c.fullBalance
        : c.plan === 'statement'
          ? c.statementBalance
          : (c.planAmount ?? 0);
  return Math.min(c.fullBalance, Math.max(requested, c.minimum));
}

export function chargesFor(data: MirvaData, card: CreditCard, from: string, to: string) {
  if (from > to) return [];
  return data.bills
    .flatMap((b) =>
      linkedCard(b, data.cards)?.id !== card.id
        ? []
        : shiftedOccurrences(b.cadence, b.weekend, from, to)
            .filter((o) => (!b.startDate || o.due >= b.startDate) && (!b.endDate || o.due <= b.endDate))
            .map((o) => ({
              date: o.on,
              amount: data.actuals?.find((a) => a.key === 'charge:' + b.id + ':' + o.due)?.amount ?? b.amount,
              name: b.name,
              id: b.id,
              due: o.due,
            })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function outstandingCards(data: MirvaData, id: string, before: string) {
  return total(
    (data.obligations ?? [])
      .filter((e) => e.type === 'card' && e.refId === id && e.due < before)
      .map((e) =>
        Math.max(
          0,
          total([
            -e.amount,
            ...data.payments
              .filter((p) => p.targetType === 'card' && p.targetId === id && p.dueDate === e.due)
              .map((p) => -p.amount),
          ]),
        ),
      ),
  );
}
// Balances already reflect payments sent. Frozen due amounts are gross, so
// subtract only their unpaid portion when modeling the next statement.
export function projectCard(data: MirvaData, card: CreditCard, from: string, to: string) {
  const charges = chargesFor(data, card, from, to);
  let balance = Math.max(0, total([card.fullBalance, -outstandingCards(data, card.id, from)])),
    statement = Math.min(card.statementBalance, balance),
    interest = 0,
    index = 0;
  const post = (through: string) => {
    while (index < charges.length && charges[index].date <= through) balance = total([balance, charges[index++].amount]);
  };
  const dues = occurrences({ kind: 'monthly', day: card.dueDay }, from, to);
  const payments = dues.map((due, i) => {
    post(due);
    const key = 'card:' + card.id + ':' + due;
    const paid = total(
      data.payments.filter((p) => p.targetType === 'card' && p.targetId === card.id && p.dueDate === due).map((p) => p.amount),
    );
    const frozen = data.obligations?.find((e) => e.key === key);
    const amount = card.active
      ? frozen
        ? Math.abs(frozen.amount)
        : (data.dateAmounts?.[key]?.amount ??
          plannedCardPayment({ ...card, fullBalance: balance, statementBalance: statement }))
      : 0;
    const remaining = Math.min(balance, Math.max(0, total([amount, -paid])));
    const cost = (Math.max(0, total([statement, -remaining])) * activeApr(card, due)) / 1200;
    interest = total([interest, cost]);
    balance = total([balance, -remaining, cost]);
    statement = balance;
    return { due, amount, estimate: i > 0 || (card.plan === 'full' && index > 0) };
  });
  post(to);
  return { payments, charges, interest, balance };
}

export function cardBudget(data: MirvaData, f: Forecast) {
  const end = f.daily[f.daily.length - 1].date;
  const cutoff = f.nextPayday?.date ?? addDays(end, 1);
  const due = f.events.filter((e) => e.type === 'card');
  const beforePay = total(due.filter((e) => e.date < cutoff).map((e) => -e.amount));
  const unlinked = data.bills.filter((b) => b.cardSource && !linkedCard(b, data.cards));
  const stale = toISO(new Date(data.balance.asOf)) !== f.today;
  let extra = unlinked.length || stale ? 0 : f.safeToUse;
  const cards = data.cards
    .map((c) => {
      const scheduled = due.filter((e) => e.refId === c.id);
      const projection = projectCard(data, c, f.today, end);
      const next = scheduled.find((e) => e.overdue || e.due === projection.payments[0]?.due);
      const planned = total(scheduled.map((e) => -e.amount));
      const apr = activeApr(c, f.today);
      return { card: c, next, apr, projection, extra: 0, room: Math.max(0, total([c.fullBalance, -planned])) };
    })
    .sort((a, b) => b.apr - a.apr || (a.next?.date ?? 'z').localeCompare(b.next?.date ?? 'z'));
  for (const row of cards) {
    if (!row.card.active || row.apr <= 0) continue;
    row.extra = Math.min(extra, row.room);
    extra = total([extra, -row.extra]);
  }
  return {
    cards,
    unlinked,
    beforePay,
    available: Math.max(0, total([beforePay, unlinked.length || stale ? 0 : f.safeToUse, -(f.shortfall?.amount ?? 0)])),
    end,
    extra: total(cards.map((r) => r.extra)),
    owed: total(cards.map((r) => r.card.fullBalance)),
    projected: total(cards.map((r) => r.projection.balance)),
  };
}
