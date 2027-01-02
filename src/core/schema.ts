import { z } from 'zod';
import { fromISO, toISO } from './dates';
import type { MirvaData } from './types';

const date = z
  .string()
  .regex(/^(19|20|21)\d\d-\d\d-\d\d$/)
  .refine((s) => toISO(fromISO(s)) === s);
const amount = z.number().min(-1e10).max(1e10);
const positive = amount.nonnegative();
const day = z.int().min(1).max(31);
const text = z.string().max(4096);
const id = text.min(1);
const flag = z.boolean();
const named = { id, name: text };
const cadence = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('once'), date }),
  z.object({ kind: z.enum(['weekly', 'biweekly', 'quarterly', 'yearly']), anchor: date }),
  z.object({ kind: z.literal('monthly'), day }),
  z.object({ kind: z.literal('semimonthly'), days: z.tuple([day, day]) }),
]);
const recurring = { ...named, amount: positive, cadence, weekend: z.enum(['before', 'after', 'none']) };
const target = z.enum(['bill', 'card', 'income', 'oneTime', 'loan']);
const plan = z.enum(['minimum', 'full', 'statement', 'custom']);
const list = <T extends { id: string }>(item: z.ZodType<T>) =>
  z.array(item).refine((xs) => new Set(xs.map((x) => x.id)).size === xs.length);
export const schema: z.ZodType<MirvaData> = z.object({
  version: z.literal(1),
  reviewed: flag.optional(),
  balanceEntered: flag.optional(),
  actuals: z
    .array(
      z.object({
        key: id,
        date,
        label: text,
        category: text,
        budget: positive,
        amount: positive,
        group: z.enum(['expense', 'income', 'payment']),
      }),
    )
    .optional(),
  accountName: text.optional(),
  owner: text.optional(),
  trackedFrom: date.optional(),
  balance: z.object({
    amount,
    asOf: text.refine((s) => date.safeParse(s.slice(0, 10)).success && Number.isFinite(Date.parse(s))),
  }),
  incomes: list(
    z.object({
      ...recurring,
      startDate: date.optional(),
      changes: z.array(z.object({ from: date, amount: positive, note: text.optional() })),
    }),
  ),
  bills: list(
    z.object({
      ...recurring,
      category: text.optional(),
      cardSource: text.min(1).optional(),
      cardId: id.optional(),
      startDate: date.optional(),
      estimate: flag,
      autopay: flag,
      endDate: date.optional(),
    }),
  ),
  cards: list(
    z.object({
      ...named,
      apr: positive,
      promoApr: positive.optional(),
      promoUntil: date.optional(),
      statementBalance: positive,
      fullBalance: positive,
      readings: z
        .array(z.object({ lastPayment: id.optional(), date, expected: positive, actual: positive }))
        .optional(),
      minimum: positive,
      dueDay: day,
      plan,
      planAmount: positive.optional(),
      active: flag,
    }),
  ),
  loans: list(
    z.object({
      ...named,
      apr: positive,
      balance: positive,
      category: text.optional(),
      payment: positive,
      dueDay: day,
      paymentsLeft: z.int().nonnegative(),
      totalPayments: z.int().optional(),
      countedThrough: date.optional(),
    }),
  ),
  oneTimes: list(z.object({ ...named, amount, date })),
  payments: list(
    z.object({
      id,
      targetType: target,
      targetId: id,
      dueDate: date,
      amount: positive,
      paidOn: date,
      cleared: flag,
      kind: z.union([plan, z.literal('regular')]),
      label: text.optional(),
      incoming: flag.optional(),
      priorDebt: z.object({ balance: positive, other: positive }).optional(),
    }),
  ),
  dateAmounts: z.record(id, z.object({ amount: positive.positive(), budget: positive })).optional(),
  obligations: z
    .array(
      z.object({
        key: id,
        date,
        due: date,
        type: z.union([target, z.literal('spending')]),
        refId: id,
        label: text,
        sub: text,
        amount,
        overdue: flag,
        autopay: flag,
        estimate: flag,
      }),
    )
    .optional(),
  savings: z.object({
    accounts: list(z.object({ ...named, balance: amount, apr: positive })),
    goals: list(z.object({ ...named, target: positive, saved: positive, monthly: positive })),
    history: z.array(z.object({ month: text.regex(/^\d{4}-(0[1-9]|1[012])$/), total: amount })),
  }),
  ledger: list(
    z.object({
      id,
      date,
      kind: z.union([target, z.enum(['balance', 'savings'])]),
      label: text,
      amount,
      putToWork: positive,
      note: text.optional(),
    }),
  ),
  settings: z.object({
    appearance: z.enum(['System', 'Light', 'Dark']).optional(),
    funding: z.object({ split: flag, order: z.array(id), percentages: z.array(z.int().min(0).max(100)) }).optional(),
    accountType: z.enum(['Checking', 'Savings']).optional(),
    paysBills: flag.optional(),
    warning: positive.optional(),
    goalName: text.optional(),
    goalTarget: positive.optional(),
    roomy: flag.optional(),
    safetyFloor: positive,
    checkedDays: z.int().min(1).max(30).optional(),
    horizonDays: z.int().min(1).max(366),
    groupBy: z.enum(['half', 'month', 'paycheck']),
    splitDay: z.int().min(1).max(27),
    countPaychecks: z.enum(['expected', 'arrived']),
    weeklySpending: positive,
    emergencyGoal: positive,
    reminders: z.object({ billsDue: flag, payday: flag, shortfall: flag }),
    appLock: flag,
    strategy: z.enum(['interest', 'smallest', 'emergency', 'balanced', 'custom']).optional(),
    priority: z.array(id).optional(),
    notifications: flag.optional(),
  }),
});
export const portfolioSchema = z
  .object({
    version: z.literal(2),
    active: z.int().nonnegative(),
    accounts: z.array(schema).min(1),
    snapshots: z.array(z.object({ saved: date, plan: schema })).optional(),
  })
  .refine((p) => p.active < p.accounts.length);
export type Portfolio = z.infer<typeof portfolioSchema>;
export function unwrapBackup(raw: string): unknown {
  const parsed = JSON.parse(raw);
  return parsed?.app === 'mirva' || parsed?.app === 'keepwise' ? parsed.data : parsed;
}

export function decode(raw: string): Portfolio {
  const data = unwrapBackup(raw);
  const legacy = typeof data === 'object' && data !== null && 'version' in data && data.version === 1;
  return portfolioSchema.parse(legacy ? { version: 2, active: 0, accounts: [data] } : data);
}
