import { cents, dollars, total } from './money';
import type { MirvaData, SavingsGoal } from './types';
import { savingsTotal } from './advice';

export const standalone = (d: MirvaData) => d.settings.paysBills === false;
export const savingsBalance = (d: MirvaData) => total([savingsTotal(d), standalone(d) ? d.balance.amount : 0]);

// Largest remainder apportionment keeps both percentages and minor currency units exact.
export function apportion(weights: number[], amount = 100) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((x) => (sum ? (amount * x) / sum : amount / weights.length));
  const values = raw.map(Math.floor);
  const remaining = amount - values.reduce((a, b) => a + b, 0);
  raw
    .map((x, i) => ({ i, f: x - values[i] }))
    .sort((a, b) => b.f - a.f)
    .slice(0, remaining)
    .forEach(({ i }) => values[i]++);
  return values;
}
export function adjust(weights: number[], index: number, percent: number) {
  const next = apportion(
    weights.filter((_, i) => index !== i),
    100 - percent,
  );
  next.splice(index, 0, percent);
  return next;
}
export function funding(d: MirvaData) {
  const saved = d.settings.funding;
  const byId = new Map(d.savings.goals.map((g) => [g.id, g]));
  const order: string[] = [],
    weights: number[] = [];
  saved?.order.forEach((id, i) => {
    if (byId.delete(id)) {
      order.push(id);
      weights.push(saved.percentages[i] ?? 0);
    }
  });
  for (const id of byId.keys()) {
    order.push(id);
    weights.push(0);
  }
  if (weights.length && !weights.some(Boolean)) weights[0] = 100;
  return { order, split: saved?.split ?? false, percentages: apportion(weights) };
}
export function growth(d: MirvaData, today: string) {
  const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  const history = d.savings.history
    .map((h) => ({ ...h, age: index(today) - index(h.month) }))
    .filter((h) => h.age > 0 && h.age <= 3)
    .sort((a, b) => b.age - a.age);
  const base = history[0];
  return { months: base?.age ?? 0, rate: base ? total([savingsBalance(d), -base.total]) / base.age : 0 };
}
export function orderedGoals(d: MirvaData) {
  const f = funding(d);
  const byId = new Map(d.savings.goals.map((g) => [g.id, g]));
  return f.order.map((id, i) => ({ ...byId.get(id)!, weight: f.split ? f.percentages[i] : 0 }));
}
// Advance only to the next completion, then redistribute its share. Zero-weight
// goals wait in priority order until every positive-weight goal is complete.
export function allocate(goals: (SavingsGoal & { weight: number })[], balance: number) {
  const pool = Math.max(0, cents(balance));
  const rows = goals.map((g) => ({ ...g, left: cents(g.target), funded: 0, finish: 0, share: 0 }));
  let pending = rows.filter((g) => g.left > 0),
    spent = 0;
  while (pending.length) {
    const weighted = pending.filter((g) => g.weight > 0);
    const active = weighted.length ? weighted : pending.slice(0, 1);
    const sum = active.reduce((n, g) => n + g.weight, 0);
    const fractions = active.map((g) => (sum ? g.weight / sum : 1));
    const cost = Math.min(...active.map((g, i) => g.left / fractions[i]));
    const available = Math.max(0, Math.min(pool - spent, cost));
    active.forEach((g, i) => {
      g.funded += available * fractions[i];
      g.left -= cost * fractions[i];
      if (spent <= pool + 1e-6 && pool + 1e-6 < spent + cost) g.share = fractions[i];
      if (g.left < 1e-6) g.finish = spent + cost;
    });
    spent += cost;
    pending = pending.filter((g) => g.left >= 1e-6);
  }
  const amounts = apportion(
    rows.map((g) => g.funded),
    Math.min(pool, Math.round(spent)),
  );
  return rows.map((g, i) => ({
    ...g,
    saved: dollars(amounts[i]),
    remaining: dollars(cents(g.target) - amounts[i]),
    needed: Math.max(0, (g.finish - pool) / 100),
  }));
}
export function syncSavings(d: MirvaData) {
  const settings = { ...d.settings, funding: funding(d) };
  const { rate } = growth(
    d,
    d.savings.history
      .map((h) => h.month)
      .sort()
      .at(-1) ?? d.balance.asOf,
  );
  const goals = allocate(orderedGoals(d), savingsBalance(d)).map(({ id, name, target, saved, share }) => ({
    id,
    name,
    target,
    saved,
    monthly: dollars(cents(Math.max(0, rate) * share)),
  }));
  return { ...d, settings, savings: { ...d.savings, goals } };
}
