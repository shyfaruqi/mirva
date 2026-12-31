import { markPaid } from './actions';
import { addDays } from './dates';
import { scheduledEvents, type RawEvent } from './forecast';
import { total } from './money';
import type { MirvaData } from './types';

// Match the scheduled occurrence even when a bank posts early or a
// weekend moves the deposit. Show one upcoming check per income stream.
export function upcomingChecks(data: MirvaData, today: string) {
  const seen = new Set<string>();
  return scheduledEvents({ ...data, bills: [], cards: [], loans: [], oneTimes: [] }, today, addDays(today, 35))
    .filter((e) => e.type === 'income' && e.amount > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .filter((e) => {
      if (
        seen.has(e.refId) ||
        data.payments.some((p) => p.targetType === 'income' && p.targetId === e.refId && p.dueDate === e.due)
      )
        return false;
      seen.add(e.refId);
      return true;
    });
}
export function landPaycheck(d: MirvaData, today: string, check: RawEvent, actual: number, inBalance: boolean) {
  if (!(actual > 0) || !upcomingChecks(d, today).some((e) => e.key === check.key)) return d;
  const next = markPaid(d, {
    targetType: 'income',
    targetId: check.refId,
    dueDate: check.due,
    amount: actual,
    paidOn: today,
    cleared: true,
    label: check.label,
  });
  // Do not re-date a stale checking snapshot and lose assumed debits.
  if (!inBalance) next.balance.amount = total([d.balance.amount, actual]);
  return next;
}
