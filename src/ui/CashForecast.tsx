import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { buildForecast } from '../core/forecast';
import { fmtShort } from '../core/dates';
import { useStore } from '../state/store';
import { BalanceChart } from './BalanceChart';
import { Card, H2, Segmented, T } from './kit';
import { usePalette, money } from './theme';

export function CashForecast({ onSelect }: { onSelect?: (day: string) => void }) {
  const C = usePalette();
  const { data, todayISO } = useStore();
  const [range, setRange] = useState('30');
  const forecast = useMemo(
    () => buildForecast({ ...data, settings: { ...data.settings, horizonDays: Number(range) } }, todayISO),
    [data, todayISO, range],
  );
  const end = forecast.daily[forecast.daily.length - 1];
  const [selection, select] = useState('');
  const point = forecast.daily.find((p) => p.date === selection) ?? end;
  return (
    <Card pad={14} style={{ gap: 10 }}>
      <H2>Cash forecast</H2>
      <Segmented
        label="Forecast range"
        value={range}
        onChange={(v) => {
          select('');
          setRange(v);
        }}
        options={[
          { label: '7 days', value: '7' },
          { label: '30 days', value: '30' },
          { label: '90 days', value: '90' },
        ]}
      />
      <BalanceChart key={range} f={forecast} height={178} selected={point.date} onSelect={onSelect ?? select} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <T size={12} muted>
            Lowest · {fmtShort(forecast.lowest.date)}
          </T>
          <T weight="semibold" color={forecast.lowest.amount < forecast.floor ? C.red : C.text}>
            {money(forecast.lowest.amount)}
          </T>
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <T size={12} muted>
            Balance · {fmtShort(point.date)}
          </T>
          <T weight="semibold">{money(point.balance)}</T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        {forecast.nextPayday && (
          <T size={12} color={C.green}>
            ● Payday
          </T>
        )}
        <T size={12} color={C.red}>
          – – Minimum {money(forecast.floor)}
        </T>
      </View>
    </Card>
  );
}
