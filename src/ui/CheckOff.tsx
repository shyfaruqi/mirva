import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { upcomingChecks, landPaycheck } from '../core/paychecks';
import { fmtDay } from '../core/dates';
import { ActualField } from './MonthlyBudget';
import { markPaid } from '../core/actions';
import { buildForecast, type ForecastEvent } from '../core/forecast';
import type { MirvaData } from '../core/types';
import { validMoney } from '../core/money';
import { useStore } from '../state/store';
import { Btn, Field, Pill, Row, T } from './kit';
import { C, money, parseMoney } from './theme';

// One reversible checkoff, only until the next change. No bank history.
const previous = new WeakMap<MirvaData, { before: MirvaData; label: string; income?: boolean }>();
export function useCheckOff() {
  const { update } = useStore();
  return (e: ForecastEvent, amount = -e.amount, settled = false) =>
    update((d, t) => {
      const current =
        buildForecast(d, t).events.find((x) => x.key === e.key) ??
        (e.type === 'card' && e.amount === 0 && d.cards.some((c) => c.id === e.refId && c.active && c.fullBalance >= amount)
          ? e
          : undefined);
      if (!current || current.type === 'spending' || current.amount > 0 || amount <= 0 || current.amount !== e.amount) return d;
      if (e.type === 'card' && amount > (d.cards.find((c) => c.id === e.refId)?.fullBalance ?? 0)) return d;
      const next = markPaid(d, {
        targetType: current.type,
        settled,
        targetId: e.refId,
        dueDate: e.due,
        amount,
        paidOn: t,
        cleared: false,
        label: e.label,
      });
      previous.delete(d);
      previous.set(next, { before: d, label: e.label + ' · ' + money(amount) });
      return next;
    });
}
export function UndoCheck() {
  const { data, update } = useStore();
  const undo = previous.get(data);
  if (!undo) return null;
  return (
    <Row
      label={undo.label}
      sub={undo.income ? 'Paycheck counted' : 'Paid · waiting for bank'}
      right={<Pill title="Undo" onPress={() => update((d) => (d === data ? undo.before : d))} />}
      last
    />
  );
}
export function Payday() {
  const { data, todayISO, update } = useStore();
  const [key, select] = useState('');
  const [value, setValue] = useState('');
  const checks = upcomingChecks(data, todayISO);
  if (!checks.length) return null;
  return (
    <View style={{ gap: 4 }}>
      {checks.map((e) => {
        const save = (already: boolean) => {
          update((d, t) => {
            const next = landPaycheck(d, t, e, parseMoney(value), already);
            if (next !== d) {
              previous.delete(d);
              previous.set(next, { before: d, label: e.label + ' · ' + money(parseMoney(value)), income: true });
            }
            return next;
          });
          select('');
        };
        const invalid = !validMoney(value) || parseMoney(value) <= 0;
        return (
          <View key={e.key} style={{ gap: 8 }}>
            <Row
              last
              label={e.label}
              sub={fmtDay(e.date) + ' · ' + money(e.amount)}
              right={
                <Pill
                  title={key === e.key ? 'Cancel' : 'Paycheck landed'}
                  onPress={() => {
                    select(key === e.key ? '' : e.key);
                    setValue(String(e.amount));
                  }}
                />
              }
            />
            {key === e.key && (
              <>
                <Field label="Deposit received" value={value} keyboard="decimal-pad" onChangeText={setValue} />
                <T muted size={13}>
                  Is this deposit already in your {money(data.balance.amount)} checking balance? Mirva will skip the{' '}
                  {fmtDay(e.due)} paycheck.
                </T>
                <Btn title="Already in my balance" onPress={() => save(true)} disabled={invalid} />
                <Btn title="Add to my balance" kind="secondary" onPress={() => save(false)} disabled={invalid} />
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}
export function CheckOff({ event: e }: { event: ForecastEvent }) {
  const pay = useCheckOff();
  const { forecast, data } = useStore();
  if (e.amount >= 0 || e.type === 'spending') return null;
  if (
    e.type === 'card' &&
    (forecast.events.find((x) => x.type === 'card' && x.refId === e.refId)?.key !== e.key ||
      (e.estimate && !e.overdue) ||
      !data.cards.some((c) => c.id === e.refId && c.fullBalance >= -e.amount))
  )
    return null;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: false }}
      accessibilityLabel={'Mark ' + e.label + ' as paid'}
      onPress={() => pay(e)}
      style={{ width: 38, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: e.overdue ? C.red : C.gold }} />
    </Pressable>
  );
}
export function PaymentEntry({
  event: e,
  limit,
  initial,
  close,
}: {
  event: ForecastEvent;
  limit: number;
  initial: number;
  close?: () => void;
}) {
  const [value, setValue] = useState<string | undefined>(close ? String(initial) : undefined);
  const cancel = () => {
    setValue(undefined);
    close?.();
  };
  const pay = useCheckOff();
  const amount = parseMoney(value ?? '');
  const adjustable = e.type === 'bill' || e.type === 'loan' || e.type === 'oneTime';
  const invalid = !validMoney(value ?? '') || amount <= 0;
  if (value === undefined) return <Pill title="Enter amount paid" onPress={() => setValue(String(initial))} />;
  return (
    <View style={{ gap: 8 }}>
      <Field
        label="Amount paid"
        value={value}
        onChangeText={setValue}
        keyboard="decimal-pad"
        hint={
          adjustable
            ? 'Planned ' + money(initial) + '. Only this payment changes.'
            : 'Up to ' + money(limit) + '. Any unpaid amount stays due.'
        }
      />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn
          title={adjustable ? 'Paid in full' : 'Mark as paid'}
          style={{ flex: 1 }}
          disabled={invalid || (!adjustable && amount > limit)}
          onPress={() => {
            pay(e, amount, adjustable);
            cancel();
          }}
        />
        {adjustable && amount < initial && (
          <Pill
            title="Partial payment"
            onPress={() => {
              if (!invalid) {
                pay(e, amount);
                cancel();
              }
            }}
          />
        )}
        <Pill title="Cancel" onPress={cancel} />
      </View>
    </View>
  );
}
export function ActualEntry({ event: e, close }: { event: ForecastEvent; close: () => void }) {
  const { data } = useStore();
  if (e.type === 'spending')
    return (
      <ActualField
        item={{
          key: e.key,
          label: e.label,
          category: e.label,
          group: 'expense',
          amount: -e.amount,
          budget: data.settings.weeklySpending,
          date: e.date,
        }}
      />
    );
  if (e.amount >= 0) return null;
  const card = data.cards.find((c) => e.type === 'card' && c.id === e.refId);
  if (card && (!card.fullBalance || e.estimate)) return null;
  return (
    <PaymentEntry
      event={e}
      close={close}
      limit={card?.fullBalance ?? -e.amount}
      initial={Math.min(-e.amount, card?.fullBalance ?? Infinity)}
    />
  );
}
export function BillDue({ event: e, when }: { event: ForecastEvent; when: string }) {
  const [editing, setEditing] = useState(false);
  const editable = !e.estimate || e.type !== 'card';
  return (
    <View>
      <Row
        label={e.label}
        sub={when}
        left={<CheckOff event={e} />}
        right={
          <Pressable
            disabled={!editable}
            accessibilityLabel={'Change payment for ' + e.label}
            onPress={() => setEditing(!editing)}
          >
            <T weight="semibold" color={e.overdue ? C.red : C.text}>
              {money(-e.amount)}
            </T>
          </Pressable>
        }
      />
      {editing && <ActualEntry event={e} close={() => setEditing(false)} />}
    </View>
  );
}
