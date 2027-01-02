import { useState } from 'react';
import { View } from 'react-native';
import { reviseCharge } from '../core/cards';
import { correctBill, monthlyActuals, withActual, type Actual } from '../core/budget';
import { addMonths, fmtMonthYear, fmtShort } from '../core/dates';
import { total, validMoney } from '../core/money';
import { useStore } from '../state/store';
import { categoryIcon } from './Dropdown';
import { Icon } from './icons';
import { Btn, Card, Field, H2, Pill, Row, T, IconBtn } from './kit';
import { usePalette, money, parseMoney } from './theme';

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

function difference(value: number) {
  return value ? money(Math.abs(value)) + (value > 0 ? ' over' : ' under') : 'On budget';
}

export function MonthlyBudget() {
  const C = usePalette();
  const { data, todayISO, viewOnly } = useStore();
  const [offset, setOffset] = useState(0);
  const [expanded, toggle] = useState('');
  const [editing, edit] = useState('');
  const date = addMonths(todayISO, offset);
  const groups = monthlyActuals(data, date.slice(0, 7));
  const expenses = groups
    .filter((g) => g.group === 'expense')
    .sort((a, b) => Math.abs(b.amount - b.budget) - Math.abs(a.amount - a.budget));
  const other = groups.filter((g) => g.group !== 'expense');
  const spent = total(expenses.map((g) => g.amount));
  const planned = total(expenses.map((g) => g.budget));
  const delta = total([spent, -planned]);
  function move(value: number) {
    setOffset(value);
    toggle('');
    edit('');
  }
  function category(g: (typeof groups)[number]) {
    const diff = total([g.amount, -g.budget]);
    const open = expanded === g.key;
    const expense = g.group === 'expense';
    return (
      <View key={g.key} style={{ borderTopWidth: 1, borderColor: C.line, paddingVertical: 6 }}>
        <Row
          compact
          last
          label={g.category}
          accessibilityLabel={'Details for ' + g.category}
          left={
            <Icon
              name={expense ? categoryIcon(g.category) : g.group === 'income' ? 'savings' : 'bills'}
              size={17}
              color={C.gold}
            />
          }
          sub={expense ? money(g.amount) + ' of ' + money(g.budget) : 'Expected ' + money(g.budget)}
          amount={expense ? difference(diff) : money(g.amount)}
          amountColor={!expense || !diff ? C.muted : diff > 0 ? C.debit : C.green}
          right={<Icon name={open ? 'down' : 'chevron'} size={16} color={C.muted} />}
          onPress={() => {
            edit('');
            toggle(open ? '' : g.key);
          }}
        />
        {open && (
          <View style={{ paddingLeft: 18, gap: 4 }}>
            {[...g.items]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((item) => {
                const editable = !viewOnly && item.key.startsWith('bill:');
                return (
                  <View key={item.key}>
                    <Row
                      compact
                      last
                      label={item.label}
                      sub={fmtShort(item.date) + ' · Planned ' + money(item.budget)}
                      amount={money(item.amount)}
                      right={
                        editable ? (
                          <T color={C.gold} size={12}>
                            Edit
                          </T>
                        ) : undefined
                      }
                      onPress={editable ? () => edit(editing === item.key ? '' : item.key) : undefined}
                    />
                    {editing === item.key && editable && <ActualField item={item} inline close={() => edit('')} />}
                  </View>
                );
              })}
          </View>
        )}
      </View>
    );
  }
  return (
    <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconBtn icon="back" label="Previous month" onPress={() => move(offset - 1)} />
        <T size={18} weight="semibold">
          {fmtMonthYear(date)}
        </T>
        <IconBtn icon="chevron" label="Next month" onPress={() => move(offset + 1)} />
      </View>
      {offset !== 0 && <Pill title="This month" onPress={() => move(0)} />}
      <Card style={{ gap: 6 }}>
        {expenses.length ? (
          <>
            <T muted size={13}>
              Recorded spending
            </T>
            <T size={32} weight="bold">
              {money(spent)}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <T size={14} muted>
                {money(planned)} planned
              </T>
              <T weight="semibold" size={14} color={delta > 0 ? C.debit : C.green}>
                {difference(delta)}
              </T>
            </View>
            {expenses.map(category)}
            <T size={12} muted>
              Includes checked bills and confirmed card charges by due month.
            </T>
          </>
        ) : (
          <T muted>No recorded expenses for this month.</T>
        )}
      </Card>
      {!!other.length && (
        <Card>
          <H2>Income and card payments</H2>
          {other.map(category)}
        </Card>
      )}
    </View>
  );
}
