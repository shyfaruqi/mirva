import { useState } from 'react';
import { View } from 'react-native';
import { reviseCharge } from '../core/cards';
import { correctBill, monthlyActuals, withActual, type Actual } from '../core/budget';
import { addMonths, fmtMonthYear, fmtShort } from '../core/dates';
import { total, validMoney } from '../core/money';
import { useStore } from '../state/store';
import { Btn, Card, Field, H2, Pill, Row, T } from './kit';
import { C, money, parseMoney } from './theme';

export function ActualField({
  item,
  cardId,
  inline = false,
  close,
}: {
  item: Actual;
  cardId?: string;
  inline?: boolean;
  close?: () => void;
}) {
  const { update, data } = useStore();
  const bill = item.key.startsWith('bill:');
  const last = bill
    ? data.payments.filter((p) => 'bill:' + p.targetId + ':' + p.dueDate === item.key && p.targetType === 'bill').at(-1)
    : undefined;
  const minimum = last ? total([item.amount, -last.amount]) : 0;
  const [value, setValue] = useState<string | undefined>(inline ? String(item.amount) : undefined);
  const done = () => {
    setValue(undefined);
    if (inline) close?.();
  };
  if (value === undefined)
    return (
      <Pill
        title={fmtShort(item.date) + ' · ' + money(item.amount) + ' · Edit amount'}
        onPress={() => setValue(String(item.amount))}
      />
    );
  const amount = parseMoney(value);
  return (
    <View style={{ gap: 8 }}>
      <Field
        label="Actual amount"
        currency="positive"
        keyboard="decimal-pad"
        value={value}
        onChangeText={setValue}
        hint={
          'Budgeted ' +
          money(item.budget) +
          ' · only ' +
          fmtShort(item.date) +
          (minimum ? ' · minimum ' + money(minimum) : '') +
          (last?.cleared ? ' · cleared balance stays unchanged' : '')
        }
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn
          title="Save amount"
          disabled={!validMoney(value) || amount < minimum}
          onPress={() => {
            update((d, t) => {
              if (bill) return correctBill(d, item, amount);
              const next = withActual(d, { ...item, amount });
              if (cardId)
                next.cards = d.cards.map((c) =>
                  c.id === cardId && (item.date < t || item.date <= (c.readings?.at(-1)?.date ?? ''))
                    ? reviseCharge(c, item.date, total([amount, -item.amount]))
                    : c,
                );
              return next;
            });
            done();
          }}
        />
        <Pill title="Cancel" onPress={done} />
      </View>
    </View>
  );
}

export function MonthlyBudget() {
  const { data, todayISO } = useStore();
  const [offset, setOffset] = useState(0);
  const [expanded, toggle] = useState('');
  const date = addMonths(todayISO, offset);
  const groups = monthlyActuals(data, date.slice(0, 7));
  const expenses = groups.filter((g) => g.group === 'expense');
  const delta = total(expenses.map((g) => g.amount - g.budget));
  if (!data.actuals?.length) return null;
  return (
    <Card>
      <H2>Budget vs. actual</H2>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pill title="Earlier" onPress={() => setOffset(offset - 1)} />
        <T weight="medium">{fmtMonthYear(date)}</T>
        <Pill title="Later" onPress={() => setOffset(offset + 1)} />
      </View>
      <T muted size={13}>
        By due month. Paid expenses and confirmed charges count toward spending. Card payments and paychecks are separate.
      </T>
      {expenses.length > 0 && (
        <T weight="semibold" color={delta > 0 ? C.gold : C.green}>
          {money(total(expenses.map((g) => g.amount)))} spent ·{' '}
          {delta ? money(Math.abs(delta)) + (delta > 0 ? ' over' : ' under') : 'on budget'}
        </T>
      )}
      {!groups.length && <T muted>No actual amounts for this month.</T>}
      {groups.map((g) => {
        const diff = total([g.amount, -g.budget]);
        return (
          <View key={g.key}>
            <Row
              label={g.category + '  ' + (expanded === g.key ? '−' : '+')}
              sub={money(g.budget) + ' budget · ' + money(g.amount) + ' actual'}
              amount={diff ? money(Math.abs(diff)) + (diff > 0 ? ' over' : ' under') : 'On budget'}
              onPress={() => toggle(expanded === g.key ? '' : g.key)}
            />
            {expanded === g.key &&
              g.items.map((item) => (
                <View key={item.key}>
                  <Row
                    label={item.label}
                    sub={fmtShort(item.date) + ' · ' + money(item.budget) + ' budget'}
                    amount={money(item.amount)}
                  />
                  {item.key.startsWith('bill:') && <ActualField item={item} />}
                </View>
              ))}
          </View>
        );
      })}
    </Card>
  );
}
