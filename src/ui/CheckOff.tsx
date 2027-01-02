import { categoryIcon } from './Dropdown';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { upcomingChecks, uncheck, type ChecklistRow } from '../core/paychecks';
import { Icon } from './icons';
import { ActualField } from './MonthlyBudget';
import { markPaid, setDateAmount } from '../core/actions';
import { buildForecast, type ForecastEvent } from '../core/forecast';
import { validMoney } from '../core/money';
import { useStore } from '../state/store';
import { Btn, Field, Pill, Row, T } from './kit';
import { usePalette, cashColor, money, parseMoney } from './theme';

function useCheckOff() {
  const { update } = useStore();
  return (e: ForecastEvent, amount = Math.abs(e.amount), settled = false) =>
    update((d, t) => {
      const current =
        buildForecast(d, t).events.find((x) => x.key === e.key) ??
        upcomingChecks(d, t).find((x) => x.key === e.key) ??
        (e.type === 'card' &&
        e.amount === 0 &&
        d.cards.some((c) => c.id === e.refId && c.active && c.fullBalance >= amount)
          ? e
          : undefined);
      if (!current || current.type === 'spending' || amount <= 0 || current.amount !== e.amount) return d;
      if (e.type === 'card' && amount > (d.cards.find((c) => c.id === e.refId)?.fullBalance ?? 0)) return d;
      return markPaid(d, {
        targetType: current.type,
        settled,
        targetId: e.refId,
        dueDate: e.due,
        amount,
        paidOn: t,
        cleared: true,
        label: e.label,
      });
    });
}
export function CheckOff({ event: e }: { event: ChecklistRow }) {
  const C = usePalette();
  const pay = useCheckOff();
  const { forecast, data, update, viewOnly } = useStore();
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
      disabled={viewOnly}
      accessibilityState={{ checked: !!e.included, disabled: viewOnly }}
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
          borderColor: e.overdue && !e.included ? C.red : cashColor(e.amount, C),
          backgroundColor: e.included ? cashColor(e.amount, C) : 'transparent',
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
  const { data, update } = useStore();
  const budget = data.dateAmounts?.[e.key]?.budget ?? initial;
  const editingDate = !!close;
  const invalid = !validMoney(value ?? '') || amount <= 0;
  if (value === undefined) return <Pill title="Enter amount paid" onPress={() => setValue(String(initial))} />;
  return (
    <View style={{ gap: 8 }}>
      <Field
        label={editingDate ? 'Actual amount' : 'Amount paid'}
        value={value}
        onChangeText={setValue}
        keyboard="decimal-pad"
        hint={
          editingDate
            ? 'Planned ' + money(budget) + ' · Only this date changes. Check it off separately.'
            : 'Up to ' + money(limit) + ' · Any remainder stays due.'
        }
      />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn
          title="Save"
          style={{ flex: 1 }}
          disabled={invalid || (e.type === 'card' && amount > limit)}
          onPress={() => {
            if (editingDate)
              update((d, t) => {
                const current =
                  buildForecast(d, t).events.find((x) => x.key === e.key) ??
                  upcomingChecks(d, t).find((x) => x.key === e.key);
                return current?.amount === e.amount ? setDateAmount(d, current, amount) : d;
              });
            else pay(e, amount);
            cancel();
          }}
        />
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
  const C = usePalette();
  const [editing, setEditing] = useState(false);
  const { viewOnly, data } = useStore();
  const editable = !viewOnly && !e.included && (!e.estimate || e.type !== 'card');
  return (
    <View>
      <Row
        compact={!data.settings.roomy}
        label={e.label}
        struck={e.included}
        sub={when}
        left={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <CheckOff event={e} />
            <Icon
              size={16}
              color={e.amount > 0 ? C.green : C.gold}
              name={
                e.amount > 0
                  ? 'savings'
                  : e.type === 'card' || e.type === 'loan'
                    ? 'bills'
                    : categoryIcon(data.bills.find((b) => b.id === e.refId)?.category)
              }
            />
          </View>
        }
        right={
          <Pressable
            hitSlop={10}
            disabled={!editable}
            accessibilityLabel={'Change payment for ' + e.label}
            onPress={() => setEditing(!editing)}
          >
            <T
              style={e.included ? { textDecorationLine: 'line-through' } : undefined}
              size={data.settings.roomy ? 15 : 13}
              weight="semibold"
              color={cashColor(e.amount, C)}
            >
              {money(e.amount, { sign: true })}
            </T>
          </Pressable>
        }
      />
      {editing && !e.included && <ActualEntry event={e} close={() => setEditing(false)} />}
    </View>
  );
}
