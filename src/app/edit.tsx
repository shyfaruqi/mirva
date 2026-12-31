import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { commonCategories } from '../core/budget';
import { newId, remove, upsert } from '../core/actions';
import { PasteBills } from '../ui/PasteBills';
import { DateField } from '../ui/DateField';
import { BalanceChart, ChartLegend } from '../ui/BalanceChart';
import { buildForecast } from '../core/forecast';
import { validMoney } from '../core/money';
import { occurrences } from '../core/schedule';
import { addDays } from '../core/dates';
import type { Bill, Cadence, CardPlan, CreditCard, Income, MirvaData, Loan, SavingsAccount, SavingsGoal } from '../core/types';
import { useStore } from '../state/store';
import { Btn, Card, Field, Pill, Screen, Segmented, T, Toggle, useWide, H2, Row } from '../ui/kit';
import { money, parseMoney } from '../ui/theme';

type Kind = 'bill' | 'card' | 'loan' | 'income' | 'goal' | 'account';
const TITLES: Record<Kind, string> = {
  bill: 'bill',
  card: 'credit card',
  loan: 'loan',
  income: 'paycheck',
  goal: 'savings goal',
  account: 'savings account',
};

export default function Edit() {
  const { kind, id, paste } = useLocalSearchParams<{ kind: Kind; id?: string; paste?: string }>();
  const { data, update, todayISO, forecast } = useStore();
  const wide = useWide();
  const [mode, setMode] = useState<'bill' | 'loan' | 'paste'>(paste ? 'paste' : kind === 'loan' ? 'loan' : 'bill');
  const [list, setList] = useState('');
  const adding = !id && (!kind || kind === 'bill' || kind === 'loan');
  const original = data.bills.find((b) => kind === 'bill' && b.id === id);
  const convertible =
    original?.cadence.kind === 'monthly' &&
    !original.cardSource &&
    !original.endDate &&
    original.weekend === 'none' &&
    !data.payments.some((p) => p.targetId === id) &&
    !data.obligations?.some((e) => e.refId === id) &&
    !data.loans.some((l) => l.id === id);
  const converting = convertible && mode === 'loan';
  const k = adding || convertible ? (mode === 'loan' ? 'loan' : 'bill') : (kind ?? 'bill');
  const existing = findExisting(data, kind ?? 'bill', id);
  const [v, setV] = useState<Record<string, string>>(() => toForm(kind ?? 'bill', existing, todayISO));
  const [flags, setFlags] = useState<Record<string, boolean>>(() => ({
    autopay: (existing as Bill | undefined)?.autopay ?? false,
    estimate: (existing as Bill | undefined)?.estimate ?? false,
    active: (existing as CreditCard | undefined)?.active ?? true,
    promo: !!(existing as CreditCard | undefined)?.promoUntil,
  }));
  const f = (name: string) => ({ value: v[name] ?? '', onChangeText: (s: string) => setV((o) => ({ ...o, [name]: s })) });
  const num = (name: string) => parseMoney(v[name] ?? '');

  const numeric = [
    'amount',
    'balance',
    'minimum',
    'statement',
    'full',
    'apr',
    'monthly',
    'saved',
    'target',
    'planAmount',
    'promoApr',
    'totalPayments',
    'paymentsLeft',
  ];
  const validDay = (key: string) => Number.isInteger(num(key)) && num(key) >= 1 && num(key) <= 31;
  const valid =
    !!v.name?.trim() &&
    (v.cardSource === undefined || !!v.cardSource.trim()) &&
    (k === 'bill' ? ['amount'] : numeric).every((key) => !v[key] || validMoney(v[key])) &&
    (!['bill', 'income'].includes(k) ||
      (num('amount') > 0 &&
        (v.cadence !== 'monthly' || validDay('day')) &&
        (v.cadence !== 'semimonthly' || (validDay('day') && validDay('day2') && v.day !== v.day2)))) &&
    (k !== 'card' || validDay('dueDay')) &&
    (k !== 'loan' ||
      (validDay('day') &&
        num('amount') > 0 &&
        Number.isInteger(num('paymentsLeft')) &&
        num('paymentsLeft') > 0 &&
        num('balance') > 0 &&
        (!v.totalPayments || (Number.isInteger(num('totalPayments')) && num('totalPayments') >= num('paymentsLeft'))))) &&
    (k !== 'goal' || num('target') > 0) &&
    (v.plan !== 'custom' || num('planAmount') > 0);
  const bill: Bill = {
    ...(existing as Bill | undefined),
    id: id ?? 'preview',
    name: v.name || 'Bill',
    category: v.category?.trim() || undefined,
    amount: num('amount'),
    cadence: cadence(v),
    autopay: flags.autopay,
    estimate: flags.estimate,
    weekend: (existing as Bill | undefined)?.weekend ?? 'none',
    startDate: v.startDate,
    cardSource: v.cardSource?.trim() || undefined,
    cardId: v.cardSource ? v.cardId || undefined : undefined,
  };
  const loan: Loan = {
    id: id ?? 'preview',
    name: v.name || 'Loan',
    category: v.category?.trim() || undefined,
    apr: num('apr'),
    balance: num('balance'),
    payment: num('amount'),
    dueDay: clampDay(num('day')),
    paymentsLeft: num('paymentsLeft'),
    totalPayments: num('totalPayments') || undefined,
    countedThrough:
      (existing as Loan | undefined)?.countedThrough ?? addDays(v.startDate > todayISO ? v.startDate : todayISO, -1),
  };
  const saveLoan = (d: MirvaData, itemId: string) =>
    upsert(converting ? remove(d, 'bills', itemId) : d, 'loans', { ...loan, id: itemId });
  const preview = !valid
    ? null
    : k === 'loan'
      ? buildForecast(saveLoan(data, loan.id), todayISO)
      : k === 'bill' && !bill.cardSource
        ? buildForecast(upsert(data, 'bills', bill), todayISO)
        : null;
  const save = () => {
    const itemId = id ?? newId(k);
    update((d) => {
      switch (k) {
        case 'bill':
          return upsert(d, 'bills', { ...bill, id: itemId });
        case 'income': {
          const prev = existing as Income | undefined;
          return upsert(d, 'incomes', {
            id: itemId,
            name: v.name || 'Paycheck',
            amount: num('amount'),
            cadence: cadence(v),
            changes: prev?.changes ?? [],
            weekend: 'before',
          } satisfies Income);
        }
        case 'card':
          return upsert(d, 'cards', {
            id: itemId,
            name: v.name || 'Card',
            apr: num('apr'),
            statementBalance: num('statement'),
            fullBalance: Math.max(num('full'), num('statement')),
            minimum: num('minimum'),
            dueDay: clampDay(num('dueDay')),
            plan: (v.plan as CardPlan) || 'statement',
            planAmount: v.plan === 'custom' ? num('planAmount') : undefined,
            promoApr: flags.promo ? num('promoApr') : undefined,
            promoUntil: flags.promo ? v.promoUntil || todayISO : undefined,
            active: flags.active,
          } satisfies CreditCard);
        case 'loan':
          return saveLoan(d, itemId);
        case 'goal': {
          const g: SavingsGoal = {
            id: itemId,
            name: v.name || 'Goal',
            target: num('target'),
            saved: num('saved'),
            monthly: num('monthly'),
          };
          const goals = d.savings.goals.some((x) => x.id === itemId)
            ? d.savings.goals.map((x) => (x.id === itemId ? g : x))
            : [...d.savings.goals, g];
          return { ...d, savings: { ...d.savings, goals } };
        }
        case 'account': {
          const a: SavingsAccount = { id: itemId, name: v.name || 'Savings', balance: num('balance'), apr: num('apr') };
          const accounts = d.savings.accounts.some((x) => x.id === itemId)
            ? d.savings.accounts.map((x) => (x.id === itemId ? a : x))
            : [...d.savings.accounts, a];
          return { ...d, savings: { ...d.savings, accounts } };
        }
      }
    });
    router.back();
  };

  const del = () => {
    const doIt = () => {
      update((d) => {
        if (k === 'goal') return { ...d, savings: { ...d.savings, goals: d.savings.goals.filter((g) => g.id !== id) } };
        if (k === 'account')
          return { ...d, savings: { ...d.savings, accounts: d.savings.accounts.filter((g) => g.id !== id) } };
        return remove(d, k === 'bill' ? 'bills' : k === 'card' ? 'cards' : k === 'loan' ? 'loans' : 'incomes', id!);
      });
      router.back();
    };
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete this ${TITLES[k]}?`)) doIt();
    } else
      Alert.alert(`Delete this ${TITLES[k]}?`, undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doIt },
      ]);
  };

  const selector =
    adding || convertible ? (
      <Segmented
        label="Add to bills"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'bill', label: 'Bill' },
          { value: 'loan', label: 'Loan' },
          ...(adding ? [{ value: 'paste' as const, label: 'Paste list' }] : []),
        ]}
      />
    ) : null;
  if (adding && mode === 'paste') return <PasteBills selector={selector} text={list} onChange={setList} />;
  const editor = (
    <Screen
      back="Back"
      title={`${existing ? 'Edit' : 'Add'} ${TITLES[k]}`}
      footer={
        <Btn
          title={converting ? 'Save as loan' : adding ? (k === 'loan' ? 'Add loan' : 'Add bill') : 'Save'}
          onPress={save}
          disabled={!valid}
        />
      }
    >
      {selector}
      {k === 'bill' && !id && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {['Rent', 'Electricity', 'Internet', 'Water', 'Phone', 'Insurance'].map((name) => (
            <Pill key={name} title={name} on={v.name === name} onPress={() => setV((old) => ({ ...old, name }))} />
          ))}
        </View>
      )}
      <Field
        label="Name"
        {...f('name')}
        placeholder={
          k === 'bill'
            ? 'Mortgage'
            : k === 'card'
              ? 'Visa'
              : k === 'loan'
                ? 'Car loan'
                : k === 'income'
                  ? 'Your paycheck'
                  : k === 'goal'
                    ? 'Emergency fund'
                    : 'High-yield savings'
        }
        autoFocus={!existing}
      />

      {(k === 'bill' || k === 'loan') && (
        <View style={{ gap: 8 }}>
          <Field label="Category" {...f('category')} placeholder="Choose or type a category" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {[
              ...new Set([...commonCategories, ...data.bills.map((b) => b.category), ...data.loans.map((l) => l.category)]),
            ].map((cat) =>
              cat ? (
                <Pill key={cat} title={cat} on={v.category === cat} onPress={() => setV((o) => ({ ...o, category: cat }))} />
              ) : null,
            )}
          </View>
        </View>
      )}
      {k === 'bill' || k === 'income' ? (
        <>
          <Field label={k === 'income' ? 'Take-home amount' : 'Amount'} {...f('amount')} keyboard="decimal-pad" big />
          {k === 'bill' && (
            <DateField
              label="Next due"
              min={todayISO}
              value={v.anchor || todayISO}
              onChange={(date) =>
                setV((old) => ({ ...old, anchor: date, startDate: date, day: String(Number(date.slice(-2))) }))
              }
            />
          )}
          <CadenceFields v={v} setV={setV} bill={k === 'bill'} />
          {preview && <T weight="semibold">{'Estimated available after this bill · ' + money(preview.safeToUse)}</T>}
          {k === 'bill' && (
            <>
              <Segmented
                label="Paid from"
                value={v.cardSource !== undefined ? 'card' : 'cash'}
                options={[
                  { value: 'cash', label: 'Checking' },
                  { value: 'card', label: 'Credit card' },
                ]}
                onChange={(source) =>
                  setV((old) => {
                    const next = { ...old };
                    if (source === 'cash') {
                      delete next.cardSource;
                      delete next.cardId;
                    } else next.cardSource = 'Credit';
                    return next;
                  })
                }
              />
              {v.cardSource !== undefined && (
                <View style={{ gap: 8 }}>
                  <T muted>Which card pays this bill?</T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {data.cards.map((c) => (
                      <Pill
                        key={c.id}
                        title={c.name}
                        on={v.cardId === c.id}
                        onPress={() => setV((o) => ({ ...o, cardId: c.id, cardSource: c.name }))}
                      />
                    ))}
                  </View>
                  {!v.cardId && (
                    <Field label="Card name" {...f('cardSource')} hint="Use the same name when adding this card in Bills." />
                  )}
                </View>
              )}
            </>
          )}
          {k === 'bill' ? (
            <Card pad={4}>
              <Toggle
                label="Autopay"
                sub="Marks itself paid on the due date"
                value={flags.autopay}
                onChange={(b) => setFlags((o) => ({ ...o, autopay: b }))}
              />
              <Toggle
                label="Amount changes"
                sub="Power, water: use your best estimate"
                value={flags.estimate}
                onChange={(b) => setFlags((o) => ({ ...o, estimate: b }))}
                last
              />
            </Card>
          ) : (
            <T muted size={13}>
              Paydays on a weekend count on the Friday before. Add dated pay changes, like after the Social Security cap, on the
              Income screen.
            </T>
          )}
        </>
      ) : null}

      {k === 'card' ? (
        <>
          <Row2>
            <Field label="Statement balance" hint="Still due on this statement" {...f('statement')} keyboard="decimal-pad" />
            <Field
              label="Full balance"
              hint="Total owed before today’s scheduled charges"
              {...f('full')}
              keyboard="decimal-pad"
            />
          </Row2>
          <Row2>
            <Field label="Minimum due" {...f('minimum')} keyboard="decimal-pad" />
            <Field label="Due day of month" {...f('dueDay')} keyboard="number-pad" />
          </Row2>
          <Field
            label="Interest rate (APR %)"
            hint="Optional. Leave blank to estimate without interest."
            {...f('apr')}
            keyboard="decimal-pad"
          />
          <T muted size={13}>
            Your plan each month
          </T>
          <Segmented
            label="Your plan each month"
            value={(v.plan as CardPlan) || 'statement'}
            onChange={(p) => setV((o) => ({ ...o, plan: p }))}
            options={[
              { value: 'minimum', label: 'Minimum' },
              { value: 'statement', label: 'Statement' },
              { value: 'full', label: 'All' },
              { value: 'custom', label: 'Set' },
            ]}
          />
          {v.plan === 'custom' ? <Field label="Planned payment" {...f('planAmount')} keyboard="decimal-pad" /> : null}
          <Card pad={4}>
            <Toggle
              label="Promo rate"
              sub="Like 0% until a date"
              value={flags.promo}
              onChange={(b) => setFlags((o) => ({ ...o, promo: b }))}
            />
            <Toggle
              label="Active"
              sub="Paused cards keep their history"
              value={flags.active}
              onChange={(b) => setFlags((o) => ({ ...o, active: b }))}
              last
            />
          </Card>
          {flags.promo ? (
            <Row2>
              <Field label="Promo APR %" {...f('promoApr')} keyboard="decimal-pad" />
              <DateField label="Promo ends" value={v.promoUntil || todayISO} onChange={f('promoUntil').onChangeText} />
            </Row2>
          ) : null}
        </>
      ) : null}

      {k === 'loan' ? (
        <>
          {converting && <T>This replaces the bill. Your payment will only count once.</T>}
          <T muted>Enter this once. The monthly payment is an automatic cash bill until the loan is paid off.</T>
          <Row2>
            <Field label="Balance" {...f('balance')} keyboard="decimal-pad" />
            <Field label="Interest rate (APR %)" {...f('apr')} keyboard="decimal-pad" />
          </Row2>
          <Row2>
            <Field label="Monthly payment" {...f('amount')} keyboard="decimal-pad" />
            <Field label="Due day of month" {...f('day')} keyboard="number-pad" />
          </Row2>
          <Row2>
            <Field label="Payments left" {...f('paymentsLeft')} keyboard="number-pad" />
            <Field label="Total payments (optional)" {...f('totalPayments')} keyboard="number-pad" />
          </Row2>
        </>
      ) : null}

      {k === 'goal' ? (
        <>
          <Row2>
            <Field label="Target" {...f('target')} keyboard="decimal-pad" />
            <Field label="Saved so far" {...f('saved')} keyboard="decimal-pad" />
          </Row2>
          <Field label="Monthly amount" {...f('monthly')} keyboard="decimal-pad" hint="Used to show when you'll reach it." />
        </>
      ) : null}

      {k === 'account' ? (
        <Row2>
          <Field label="Balance" {...f('balance')} keyboard="decimal-pad" />
          <Field label="Interest rate %" {...f('apr')} keyboard="decimal-pad" />
        </Row2>
      ) : null}

      {existing && !converting ? <Btn kind="danger" title={`Delete ${TITLES[k]}`} onPress={del} /> : null}
    </Screen>
  );
  if (!wide) return editor;
  const plan = preview ?? forecast;
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <Screen title={data.accountName ?? 'Checking'} maxWidth={720}>
        <Card>
          <H2>{preview ? 'Live preview' : 'Current plan'}</H2>
          <T size={36} weight="bold">
            {money(plan.safeToUse)}
          </T>
          <T muted>{preview ? 'Before editing · ' + money(forecast.safeToUse) : 'Estimated available'}</T>
          <BalanceChart f={plan} baseline={preview ? forecast : undefined} height={210} />
          <ChartLegend f={plan} />
        </Card>
        <Card>
          <H2>Upcoming</H2>
          {plan.events.slice(0, 6).map((e) => (
            <Row key={e.key} label={e.label} sub={e.date} amount={money(e.amount, { sign: true })} />
          ))}
        </Card>
      </Screen>
      <View style={{ width: '47%', maxWidth: 620, borderLeftWidth: 1, borderColor: '#333' }}>{editor}</View>
    </View>
  );
}

function Row2({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      {Array.isArray(children)
        ? children.map((c, i) => (
            <View key={i} style={{ flex: 1 }}>
              {c}
            </View>
          ))
        : children}
    </View>
  );
}

function CadenceFields({
  v,
  setV,
  bill,
}: {
  bill: boolean;
  v: Record<string, string>;
  setV: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}) {
  const kind = v.cadence || 'monthly';
  return (
    <View style={{ gap: 10 }}>
      <T muted size={13}>
        How often
      </T>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {Object.entries({
          monthly: 'Monthly',
          semimonthly: 'Twice a month',
          weekly: 'Weekly',
          biweekly: 'Every 2 weeks',
          quarterly: 'Quarterly',
          yearly: 'Yearly',
          once: 'Once',
        }).map(([key, label]) => (
          <Pill
            key={key}
            title={label}
            on={key === kind}
            onPress={() => setV((o) => ({ ...o, cadence: key, day: o.day || '1', day2: o.day2 || '15' }))}
          />
        ))}
      </View>
      {!bill && kind === 'monthly' ? (
        <Field
          label="Day of month"
          value={v.day ?? ''}
          onChangeText={(s) => setV((o) => ({ ...o, day: s }))}
          keyboard="number-pad"
        />
      ) : null}
      {kind === 'semimonthly' ? (
        <Row2>
          <Field
            label="First day"
            value={v.day ?? '1'}
            onChangeText={(s) => setV((o) => ({ ...o, day: s }))}
            keyboard="number-pad"
          />
          <Field
            label="Second day"
            value={v.day2 ?? '15'}
            onChangeText={(s) => setV((o) => ({ ...o, day2: s }))}
            keyboard="number-pad"
          />
        </Row2>
      ) : null}
      {!bill && !['monthly', 'semimonthly'].includes(kind) && (
        <DateField label="Schedule date" value={v.anchor} onChange={(anchor) => setV((o) => ({ ...o, anchor }))} />
      )}
    </View>
  );
}

function cadence(v: Record<string, string>): Cadence {
  const kind = v.cadence || 'monthly';
  if (kind === 'semimonthly') return { kind, days: [clampDay(Number(v.day) || 1), clampDay(Number(v.day2) || 15)] };
  if (kind === 'once') return { kind, date: v.anchor };
  if (kind === 'quarterly') return { kind, anchor: v.anchor };
  if (kind === 'weekly' || kind === 'biweekly' || kind === 'yearly')
    return { kind, anchor: /^\d{4}-\d{2}-\d{2}$/.test(v.anchor ?? '') ? v.anchor : new Date().toISOString().slice(0, 10) };
  return { kind: 'monthly', day: clampDay(Number(v.day) || 1) };
}

const clampDay = (n: number) => Math.max(1, Math.min(31, Math.round(n) || 1));

function findExisting(d: MirvaData, k: Kind, id?: string) {
  if (!id) return undefined;
  const list = {
    bill: d.bills,
    card: d.cards,
    loan: d.loans,
    income: d.incomes,
    goal: d.savings.goals,
    account: d.savings.accounts,
  }[k] as { id: string }[];
  return list.find((x) => x.id === id);
}

function toForm(k: Kind, e: unknown, todayISO: string): Record<string, string> {
  const s = (n: number | undefined) => (n === undefined || n === null ? '' : String(n));
  if (!e)
    return {
      day: String(Number(todayISO.slice(-2))),
      startDate: todayISO,
      cadence: k === 'income' ? 'biweekly' : 'monthly',
      anchor: todayISO,
      plan: 'statement',
    };
  const any = e as Record<string, never>;
  const out: Record<string, string> = { name: any.name ?? '', category: any.category ?? '' };
  if (k === 'bill' || k === 'income') {
    const x = e as Bill | Income;
    out.anchor = occurrences(x.cadence, todayISO, addDays(todayISO, 370))[0] ?? todayISO;
    if ('startDate' in x && x.startDate) {
      out.startDate = x.startDate;
      if (x.startDate > todayISO) out.anchor = x.startDate;
    }
    if ('cardSource' in x && x.cardSource) {
      out.cardSource = x.cardSource;
      out.cardId = x.cardId ?? '';
    }
    out.amount = s(x.amount);
    out.cadence = x.cadence.kind;
    if (x.cadence.kind === 'monthly') out.day = s(x.cadence.day);
    if (x.cadence.kind === 'semimonthly') {
      out.day = s(x.cadence.days[0]);
      out.day2 = s(x.cadence.days[1]);
    }
    if (k === 'income' && 'anchor' in x.cadence) out.anchor = x.cadence.anchor;
  }
  if (k === 'card') {
    const c = e as CreditCard;
    Object.assign(out, {
      statement: s(c.statementBalance),
      full: s(c.fullBalance),
      minimum: s(c.minimum),
      dueDay: s(c.dueDay),
      apr: s(c.apr),
      plan: c.plan,
      planAmount: s(c.planAmount),
      promoApr: s(c.promoApr),
      promoUntil: c.promoUntil ?? '',
    });
  }
  if (k === 'loan') {
    const l = e as Loan;
    Object.assign(out, {
      balance: s(l.balance),
      apr: s(l.apr),
      amount: s(l.payment),
      day: s(l.dueDay),
      paymentsLeft: s(l.paymentsLeft),
      totalPayments: s(l.totalPayments),
    });
  }
  if (k === 'goal') {
    const g = e as SavingsGoal;
    Object.assign(out, { target: s(g.target), saved: s(g.saved), monthly: s(g.monthly) });
  }
  if (k === 'account') {
    const a = e as SavingsAccount;
    Object.assign(out, { balance: s(a.balance), apr: s(a.apr) });
  }
  return out;
}
