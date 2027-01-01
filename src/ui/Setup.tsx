import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useStore } from '../state/store';
import { newId, setBalance } from '../core/actions';
import { fmtShort } from '../core/dates';
import { validMoney } from '../core/money';
import type { Cadence } from '../core/types';
import { Btn, Card, Field, H2, Screen, T, Toggle, useWide } from './kit';
import { Landscape, Help } from './Landscape';
import { DateField } from './DateField';
import { Dropdown, categoryIcon } from './Dropdown';
import { C, money, parseMoney, cashColor } from './theme';

const frequency = {
  monthly: 'Monthly',
  weekly: 'Weekly',
  biweekly: 'Every two weeks',
  once: 'Once',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
};
type Entry = { id: string; name: string; amount: string; date: string; category: string; kind: keyof typeof frequency };
function schedule({ kind, date }: Entry): Cadence {
  if (kind === 'monthly') return { kind, day: Number(date.slice(-2)) };
  if (kind === 'once') return { kind, date };
  return { kind, anchor: date };
}
function item(e: Entry) {
  return {
    id: e.id,
    name: e.name.trim(),
    amount: parseMoney(e.amount),
    startDate: e.date,
    cadence: schedule(e),
    weekend: 'none' as const,
  };
}
const blank = (date: string): Entry => ({ id: '', name: '', amount: '', date, category: 'Housing', kind: 'monthly' });
function valid(e: Entry) {
  return !!e.name.trim() && validMoney(e.amount) && parseMoney(e.amount) > 0 && !!e.date;
}
function put(rows: Entry[], e: Entry) {
  return e.id ? rows.map((r) => (r.id === e.id ? e : r)) : [...rows, { ...e, id: newId('entry') }];
}
export function Setup() {
  const { data, todayISO, update, toggleDemo, portfolio } = useStore();
  const wide = useWide();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(data.accountName ?? '');
  const [type, setType] = useState<'Checking' | 'Savings'>('Checking');
  const [pays, setPays] = useState(true);
  const [balance, setCash] = useState('');
  const [minimum, setMin] = useState('500');
  const [warning, setWarn] = useState('750');
  const [goal, setGoal] = useState('');
  const [target, setTarget] = useState('');
  const [income, setIncome] = useState<Entry[]>([]);
  const [bills, setBills] = useState<Entry[]>([]);
  const [draft, setDraft] = useState(blank(todayISO));
  const steps = ['Account', 'Income', ...(pays ? ['Bills'] : []), pays ? 'Minimum balance' : 'Savings goal'];
  const last = step === steps.length - 1;
  const bill = step === 2 && !last;
  const rows = bill ? bills : income;
  const saveRows = bill ? setBills : setIncome;
  const dirty = !!(draft.id || draft.name.trim() || draft.amount);
  function add() {
    saveRows(put(rows, draft));
    setDraft(blank(todayISO));
  }
  const canContinue =
    step === 0
      ? !!name.trim() && validMoney(balance, true)
      : last
        ? pays
          ? validMoney(minimum) && validMoney(warning) && parseMoney(warning) >= parseMoney(minimum)
          : !target || validMoney(target)
        : !dirty || valid(draft);
  function next() {
    if (!canContinue) return;
    if (!last) {
      if (step > 0 && dirty) add();
      setStep(step + 1);
      return;
    }
    update((d, t) =>
      setBalance(
        {
          ...d,
          accountName: name.trim(),
          reviewed: true,
          incomes: income.map((e) => ({ ...item(e), changes: [] })),
          bills: pays ? bills.map((e) => ({ ...item(e), category: e.category, autopay: false, estimate: false })) : [],
          settings: {
            ...d.settings,
            accountType: type,
            paysBills: pays,
            safetyFloor: pays ? parseMoney(minimum) : 0,
            warning: pays ? parseMoney(warning) : 0,
            goalName: pays ? undefined : goal.trim(),
            goalTarget: pays || !target ? undefined : parseMoney(target),
          },
        },
        parseMoney(balance),
        t,
        [],
      ),
    );
  }
  const line = { flexDirection: wide ? ('row' as const) : ('column' as const), gap: 12 };
  function amount(label: string, value: string, set: (v: string) => void, signed = false) {
    return (
      <Field
        label={label}
        value={value}
        onChangeText={set}
        currency={signed ? 'signed' : 'positive'}
        keyboard="decimal-pad"
        placeholder="0.00"
      />
    );
  }
  return (
    <Screen key={step} maxWidth={1024}>
      <Landscape title="Get started" label={'Step ' + (step + 1) + ' of ' + steps.length} />
      <View style={line}>
        {wide && (
          <View style={{ width: 215, gap: 24, padding: 18 }}>
            {steps.map((s, i) => (
              <T key={s} color={i === step ? C.gold : C.muted} weight="semibold">
                {i < step ? '✓' : i + 1} {s}
              </T>
            ))}
          </View>
        )}
        <View style={{ flex: wide ? 1 : undefined, gap: 14 }}>
          <Card style={{ gap: 14 }}>
            {step === 0 ? (
              <>
                <H2>Your account</H2>
                <Field label="Account name" value={name} onChangeText={setName} placeholder="Household" />
                <Dropdown
                  label="Account type"
                  options={['Checking', 'Savings'].map((value) => ({ value, label: value }))}
                  value={type}
                  onChange={(v) => {
                    setType(v === 'Savings' ? 'Savings' : 'Checking');
                    setPays(v === 'Checking');
                  }}
                />
                {amount(type + ' balance', balance, setCash, true)}
                <Toggle label="I pay bills from this account" value={pays} onChange={setPays} />
              </>
            ) : last ? (
              pays ? (
                <>
                  <H2>Set your minimum balance</H2>
                  {amount('Minimum balance', minimum, setMin)}
                  <Help label="How does this work?">Mirva sets this amount aside before showing what you can spend.</Help>
                  {amount('Low balance warning', warning, setWarn)}
                  <T muted size={13}>
                    Choose a warning amount at or above your minimum.
                  </T>
                </>
              ) : (
                <>
                  <H2>Savings goal</H2>
                  <Field label="Goal name" value={goal} onChangeText={setGoal} placeholder="Optional" />
                  {amount('Target amount', target, setTarget)}
                </>
              )
            ) : (
              <>
                <H2>{bill ? 'Add your bills' : 'Add your income'}</H2>
                <View style={line}>
                  <View style={{ flex: wide ? 1 : undefined }}>
                    <Field
                      label={bill ? 'Bill name' : 'Income name'}
                      value={draft.name}
                      onChangeText={(name) => setDraft({ ...draft, name })}
                    />
                  </View>
                  <View style={{ flex: wide ? 1 : undefined }}>
                    {amount('Amount', draft.amount, (amount) => setDraft({ ...draft, amount }))}
                  </View>
                </View>
                <View style={line}>
                  <View style={{ flex: wide ? 1 : undefined }}>
                    <Dropdown
                      label="How often"
                      value={draft.kind}
                      options={Object.entries(frequency).map(([value, label]) => ({ value, label }))}
                      onChange={(v) => setDraft({ ...draft, kind: v as Entry['kind'] })}
                    />
                  </View>
                  <View style={{ flex: wide ? 1 : undefined }}>
                    <DateField
                      label={bill ? 'Next due date' : 'Next payday'}
                      value={draft.date}
                      min={todayISO}
                      onChange={(date) => setDraft({ ...draft, date })}
                    />
                  </View>
                  {bill && (
                    <View style={{ flex: wide ? 1 : undefined }}>
                      <Dropdown
                        label="Category"
                        value={draft.category}
                        onChange={(category) => setDraft({ ...draft, category })}
                        options={[
                          'Housing',
                          'Utilities',
                          'Food',
                          'Transport',
                          'Insurance',
                          'Subscriptions',
                          'Health',
                          'Family',
                          'Loans',
                          'Other',
                        ].map((value) => ({ value, label: value, icon: categoryIcon(value) }))}
                      />
                    </View>
                  )}
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                  {dirty && <Btn title="Cancel" kind="secondary" onPress={() => setDraft(blank(todayISO))} />}
                  <Btn
                    title={draft.id ? 'Save changes' : bill ? 'Add bill' : 'Add income'}
                    disabled={!valid(draft)}
                    onPress={add}
                  />
                </View>
                {!!rows.length && (
                  <T weight="semibold">
                    {bill ? 'Bills added' : 'Income added'} · {rows.length}
                  </T>
                )}
                {rows.map((r) => (
                  <View
                    key={r.id}
                    style={{
                      borderTopColor: C.line,
                      borderTopWidth: 1,
                      paddingTop: 8,
                      gap: 8,
                      flexDirection: 'row',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 92 }}>
                      <T size={14} weight="semibold">
                        {r.name}
                      </T>
                      <T size={12} muted>
                        {fmtShort(r.date)} · {frequency[r.kind]}
                        {bill ? ' · ' + r.category : ''}
                      </T>
                    </View>
                    <T size={14} color={cashColor(bill ? -1 : 1)}>
                      {money(parseMoney(r.amount) * (bill ? -1 : 1), { sign: true })}
                    </T>
                    <Pressable
                      accessibilityRole="button"
                      disabled={dirty}
                      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
                      onPress={() => setDraft(r)}
                    >
                      <T size={13} color={dirty ? C.muted : C.gold}>
                        Edit
                      </T>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={draft.id === r.id}
                      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
                      onPress={() => saveRows(rows.filter((x) => r.id !== x.id))}
                    >
                      <T size={13} color={draft.id === r.id ? C.muted : C.gold}>
                        Remove
                      </T>
                    </Pressable>
                  </View>
                ))}
              </>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              {step > 0 && (
                <Btn
                  kind="secondary"
                  title="Back"
                  disabled={dirty && !valid(draft)}
                  onPress={() => {
                    if (dirty) add();
                    setStep(step - 1);
                  }}
                />
              )}
              <Btn title={last ? 'Save and open Today' : 'Continue'} disabled={!canContinue} onPress={next} />
            </View>
          </Card>
          {step === 0 && (
            <>
              {portfolio.accounts.length > 1 && (
                <Btn kind="secondary" title="Switch account" onPress={() => router.push('/accounts')} />
              )}
              <Btn kind="secondary" title="Try it with sample data" onPress={toggleDemo} />
              <Btn kind="secondary" title="Share" onPress={() => router.push('/share')} />
              <Btn
                kind="secondary"
                title="Import a plan"
                onPress={() => router.push({ pathname: '/share', params: { copies: '1' } })}
              />
            </>
          )}
        </View>
      </View>
    </Screen>
  );
}
