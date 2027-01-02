import { newId } from './actions';
import { total } from './money';
import type { Portfolio } from './schema';
import { emptyData, type MirvaData } from './types';

export function single(data: MirvaData = emptyData()): Portfolio {
  return { version: 2, active: 0, accounts: [data] };
}
export function needsSetup(d: MirvaData) {
  return (
    !d.reviewed &&
    !d.balanceEntered &&
    !d.balance.amount &&
    !d.savings.history.some((h) => h.total !== 0) &&
    !Object.keys(d.dateAmounts ?? {}).length &&
    ![
      d.bills,
      d.cards,
      d.loans,
      d.incomes,
      d.oneTimes,
      d.payments,
      d.ledger,
      d.savings.accounts,
      d.savings.goals,
      d.obligations,
      d.actuals,
    ].some((list) => list?.length)
  );
}
export function backupAccount(p: Portfolio, saved: string): Portfolio {
  return { ...p, snapshots: [{ saved, plan: p.accounts[p.active] }, ...(p.snapshots ?? [])] };
}
export function joinAccount(p: Portfolio, plan: MirvaData, saved: string, replace = false): Portfolio {
  if (!replace && !needsSetup(p.accounts[p.active]))
    return { ...p, active: p.accounts.length, accounts: [...p.accounts, plan] };
  return {
    ...(replace ? backupAccount(p, saved) : p),
    accounts: p.accounts.map((account, i) => (i === p.active ? plan : account)),
  };
}
export function transfer(p: Portfolio, to: number, amount: number, date: string): Portfolio {
  if (!p.accounts[to] || to === p.active || !Number.isFinite(amount) || amount <= 0) return p;
  const id = newId('transfer');
  return {
    ...p,
    accounts: p.accounts.map((a, i) => {
      if (i !== to && i !== p.active) return a;
      const other = p.accounts[i === to ? p.active : to];
      const label = (i === to ? 'From ' : 'To ') + (other.accountName ?? 'Checking');
      const delta = i === to ? amount : -amount;
      return {
        ...a,
        balance: { ...a.balance, amount: total([a.balance.amount, delta]) },
        ledger: [...a.ledger, { id, date, label, amount: delta, kind: 'oneTime' as const, putToWork: 0 }],
      };
    }),
  };
}
