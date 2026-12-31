import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { upcomingChecks, uncheck, type ChecklistRow } from '../core/paychecks';
import { Icon } from './icons';
import { ActualField } from './MonthlyBudget';
import { markPaid } from '../core/actions';
import { buildForecast, type ForecastEvent } from '../core/forecast';
import type { MirvaData } from '../core/types';
import { validMoney } from '../core/money';
import { useStore } from '../state/store';
import { Btn, Field, Pill, Row, T } from './kit';
import { C, money, parseMoney } from './theme';

// Pending transfers have no checked row. Allow reversing one until the next change.
const previous = new WeakMap<MirvaData, { before: MirvaData; label: string }>();
export function useCheckOff() {
  const { update } = useStore();
  return (e: ForecastEvent, amount = Math.abs(e.amount), settled = false, cleared = true) =>
    update((d, t) => {
      const current =
        buildForecast(d, t).events.find((x) => x.key === e.key) ??
        upcomingChecks(d, t).find((x) => x.key === e.key) ??
        (e.type === 'card' && e.amount === 0 && d.cards.some((c) => c.id === e.refId && c.active && c.fullBalance >= amount)
          ? e
          : undefined);
      if (!current || current.type === 'spending' || amount <= 0 || current.amount !== e.amount) return d;
      if (e.type === 'card' && amount > (d.cards.find((c) => c.id === e.refId)?.fullBalance ?? 0)) return d;
      const next = markPaid(d, {
        targetType: current.type,
        settled,
        targetId: e.refId,
        dueDate: e.due,
        amount,
        paidOn: t,
        cleared,
        label: e.label,
      });
      previous.delete(d);
      if (!cleared)
        previous.set(next, {
          before: d,
          label: e.label + ' · ' + money(Math.sign(e.amount) * amount, { sign: true }),
        });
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
      sub="Waiting for bank"
      right={<Pill title="Undo" onPress={() => update((d) => (d === data ? undo.before : d))} />}
      last
    />
  );
}
export function CheckOff({ event: e }: { event: ChecklistRow }) {
  const pay = useCheckOff();
  const { forecast, data, update } = useStore();
  if (e.type === 'spending') return null;
  if (
    !e.included &&
    e.type === 'card' &&
    (forecast.events.find((x) => x.type === 'card' && x.refId === e.refId)?.key !== e.key ||
      (e.estimate && !e.overdue) ||
      !data.cards.some((c) => c.id === e.refId && c.fullBalance >= -e.amount))
  )
    return null;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: !!e.included }}
      aria-checked={!!e.included}
      accessibilityLabel={e.label + ' included in balance'}
      onPress={() => (e.included ? update((d) => uncheck(d, e)) : pay(e))}
      style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 7,
          borderWidth: 2,
          borderColor: e.included ? C.green : e.overdue ? C.red : C.gold,
          backgroundColor: e.included ? C.green : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {e.included && <Icon name="check" size={17} color={C.bg} />}
      </View>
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
  const income = e.amount > 0;
  const adjustable = income || e.type === 'bill' || e.type === 'loan' || e.type === 'oneTime';
  const invalid = !validMoney(value ?? '') || amount <= 0;
  if (value === undefined) return <Pill title="Enter amount paid" onPress={() => setValue(String(initial))} />;
  return (
    <View style={{ gap: 8 }}>
      <Field
        label={income ? 'Amount received' : 'Amount paid'}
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
          title={income ? 'Included in balance' : adjustable ? 'Paid in full' : 'Included in balance'}
          style={{ flex: 1 }}
          disabled={invalid || (!adjustable && amount > limit)}
          onPress={() => {
            pay(e, amount, adjustable);
            cancel();
          }}
        />
        {!income && (
          <Pill
            title="Sent, not cleared"
            onPress={() => {
              if (!invalid && (adjustable || amount <= limit)) {
                pay(e, amount, false, false);
                cancel();
              }
            }}
          />
        )}
        {!income && adjustable && amount < initial && (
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
  if (e.amount === 0) return null;
  const card = data.cards.find((c) => e.type === 'card' && c.id === e.refId);
  if (card && (!card.fullBalance || e.estimate)) return null;
  return (
    <PaymentEntry
      event={e}
      close={close}
      limit={card?.fullBalance ?? -e.amount}
      initial={Math.min(Math.abs(e.amount), card?.fullBalance ?? Infinity)}
    />
  );
}
export function BillDue({ event: e, when }: { event: ChecklistRow; when: string }) {
  const [editing, setEditing] = useState(false);
  const editable = !e.included && (!e.estimate || e.type !== 'card');
  return (
    <View>
      <Row
        compact
        label={e.label}
        struck={e.included}
        sub={when}
        left={<CheckOff event={e} />}
        right={
          <Pressable
            hitSlop={10}
            disabled={!editable}
            accessibilityLabel={'Change payment for ' + e.label}
            onPress={() => setEditing(!editing)}
          >
            <T
              style={e.included ? { textDecorationLine: 'line-through' } : undefined}
              size={14}
              weight="semibold"
              color={e.included ? C.muted : e.amount > 0 ? C.green : e.overdue ? C.red : C.text}
            >
              {money(e.amount, { sign: true })}
            </T>
          </Pressable>
        }
      />
      {editing && <ActualEntry event={e} close={() => setEditing(false)} />}
    </View>
  );
}
