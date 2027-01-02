import { useState } from 'react';
import { View } from 'react-native';
import { useStore } from '../state/store';
import type { CreditCard } from '../core/types';
import { cardSeries, expectedDebt, debtHistory, recordDebt } from '../core/cards';
import { addDays, addMonths, fmtMonthYear, fmtShort } from '../core/dates';
import { total, validMoney } from '../core/money';
import { BalanceChart } from './BalanceChart';
import { Btn, Field, Row, T, Segmented } from './kit';
import { usePalette, money, parseMoney } from './theme';
export function CardForecast({ card }: { card?: CreditCard }) {
  const C = usePalette();
  const { data, update, todayISO, viewOnly } = useStore();
  const [range, setRange] = useState('30');
  const [entry, setEntry] = useState<string>();
  const [day, setDay] = useState('');
  const end =
    range === 'end' ? addDays(addMonths(todayISO.slice(0, 7) + '-01', 1), -1) : addDays(todayISO, Number(range) - 1);
  const series = (() => {
    if (card) return cardSeries(data, card, todayISO, end);
    const all = data.cards.map((c) => cardSeries(data, c, todayISO, end));
    if (!all.length) return null;
    const daily = all[0].daily.map((p, i) => {
      const balance = total(all.map((a) => a.daily[i].balance));
      return { ...p, low: balance, balance };
    });
    return {
      ...all[0],
      daily,
      start: total(all.map((a) => a.start)),
      events: all.flatMap((a) => a.events).sort((a, b) => a.date.localeCompare(b.date)),
      projection: {
        charges: all.flatMap((a) => a.projection.charges),
        interest: total(all.map((a) => a.projection.interest)),
      },
    };
  })();
  if (!series) return null;
  const point = series.daily.find((p) => p.date === day) ?? series.daily[series.daily.length - 1];
  const increase = total([point.balance, -series.start]);
  const expected = card ? expectedDebt(data, card, todayISO) : 0;
  const history = card ? debtHistory(card) : [];
  const save = () => {
    if (!card || entry === undefined || !validMoney(entry)) return;
    const amount = parseMoney(entry);
    update((d, t) => ({ ...d, cards: d.cards.map((c) => (c.id === card.id ? recordDebt(d, c, amount, t) : c)) }));
    setEntry(undefined);
  };
  return (
    <View style={{ gap: 10 }}>
      <Segmented
        label="Card projection range"
        value={range}
        onChange={(v) => {
          setRange(v);
          setDay('');
        }}
        options={[
          { label: 'Month end', value: 'end' },
          { label: '30 days', value: '30' },
          { label: '90 days', value: '90' },
        ]}
      />
      <Row
        compact
        label={'Owed on ' + fmtShort(point.date)}
        sub={money(increase, { sign: true }) + ' from now'}
        amount={money(point.balance)}
        amountColor={increase > 0 ? C.debit : C.green}
      />
      {series.daily.length >= 1 && <BalanceChart key={range} f={series} debt onSelect={setDay} selected={point.date} />}
      <T muted size={12}>
        {money(total(series.projection.charges.map((c) => c.amount)))} in bills · {money(series.projection.interest)}{' '}
        estimated interest through {fmtShort(end)}
      </T>
      {card &&
        !viewOnly &&
        (entry === undefined ? (
          <Btn kind="secondary" title="Update card balance" onPress={() => setEntry(String(card.fullBalance))} />
        ) : (
          <>
            <Field
              label="Current card balance"
              value={entry}
              onChangeText={setEntry}
              keyboard="decimal-pad"
              currency="positive"
              placeholder={String(expected)}
            />
            <T size={13}>
              Expected today · {money(expected)}
              {validMoney(entry) ? '   Difference ' + money(total([parseMoney(entry), -expected]), { sign: true }) : ''}
            </T>
            <T size={12} muted>
              Includes bills through today and payments you recorded. Check off posted payments first.
            </T>
            <Btn title="Save card balance" disabled={!validMoney(entry)} onPress={save} />
            <Btn kind="secondary" title="Cancel" onPress={() => setEntry(undefined)} />
          </>
        ))}
      {!!history.length && (
        <>
          <T weight="semibold" size={14}>
            Monthly differences
          </T>
          {history.map((h) => (
            <Row
              compact
              key={h.date}
              label={fmtMonthYear(h.date)}
              sub={fmtShort(h.date) + ' · ' + money(h.actual) + ' owed'}
              amount={money(h.difference, { sign: true })}
              amountColor={h.difference > 0 ? C.debit : C.green}
            />
          ))}
          <T muted size={12}>
            Differences from scheduled bills and recorded payments are grouped by update month. They can include other
            spending, interest, fees or refunds.
          </T>
        </>
      )}
    </View>
  );
}
