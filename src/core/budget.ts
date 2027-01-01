import { total } from './money';
import type { MirvaData } from './types';
import type { RawEvent } from './forecast';

export type Actual = {
  key: string;
  date: string;
  label: string;
  category: string;
  budget: number;
  amount: number;
  group: 'expense' | 'income' | 'payment';
};
export const commonCategories = ['Housing', 'Utilities', 'Food', 'Transport', 'Insurance', 'Subscriptions', 'Health', 'Family'];
export function categoryOf(data: MirvaData, e: Pick<RawEvent, 'type' | 'refId'>) {
  switch (e.type) {
    case 'income':
      return 'Paychecks';
    case 'card':
      return 'Card payments';
    case 'spending':
      return 'Everyday spending';
    case 'loan':
      return data.loans.find((x) => x.id === e.refId)?.category || 'Loans';
    default:
      return data.bills.find((x) => x.id === e.refId)?.category || 'Other';
  }
}
export function withActual(data: MirvaData, item: Actual): MirvaData {
  const prior = data.actuals?.find((x) => x.key === item.key);
  return {
    ...data,
    actuals: [...(data.actuals ?? []).filter((x) => x.key !== item.key), { ...item, budget: prior?.budget ?? item.budget }],
  };
}
export function monthlyActuals(d: MirvaData, month: string) {
  const groups = new Map<string, Actual[]>();
  for (const item of d.actuals ?? []) {
    if (!item.date.startsWith(month)) continue;
    const id = item.group + ':' + item.category;
    const list = groups.get(id) ?? [];
    list.push(item);
    groups.set(id, list);
  }
  return Array.from(groups, ([key, items]) => ({
    key,
    items,
    category: items[0].category,
    group: items[0].group,
    budget: total(items.map((x) => x.budget)),
    amount: total(items.map((x) => x.amount)),
  }));
}

// Correct a completed cash bill without changing the recurring estimate.
// The bank balance is authoritative once a payment has cleared.
export function correctBill(d: MirvaData, item: Actual, amount: number) {
  const matches = d.payments.filter((p) => p.targetType === 'bill' && 'bill:' + p.targetId + ':' + p.dueDate === item.key);
  const last = matches.at(-1);
  if (!last) return d;
  const revised = total([last.amount, amount, -item.amount]);
  if (revised < 0) return d;
  const next = withActual(d, { ...item, amount });
  next.payments = d.payments.map((p) => (p.id === last.id ? { ...p, amount: revised } : p));
  next.obligations = d.obligations?.map((e) => (e.key === item.key ? { ...e, amount: -amount } : e));
  return next;
}
