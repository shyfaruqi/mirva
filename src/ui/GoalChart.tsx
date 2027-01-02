import { useState, useMemo } from 'react';
import { Platform, View } from 'react-native';
import Svg, { Path, Circle, Line, Text as Label } from 'react-native-svg';
import { allocate, orderedGoals, growth, savingsBalance } from '../core/goals';
import { fmtMonthYear, addMonths } from '../core/dates';
import { useStore } from '../state/store';
import { usePalette, money, light } from './theme';
import { T, H2 } from './kit';

const tone = (i: number, C: ReturnType<typeof usePalette>) =>
  [C.green, C.gold, C === light ? '#265ca1' : '#7399de', '#be6595', '#749641'][i % 5];
export function useGoals() {
  const C = usePalette();
  const { data, todayISO } = useStore();
  return useMemo(() => {
    const balance = savingsBalance(data),
      goals = orderedGoals(data),
      { rate, months } = growth(data, todayISO);
    const plan = allocate(goals, balance).map((g, i) => {
      const eta = !g.remaining ? 0 : rate > 0 ? Math.max(1, Math.ceil(g.needed / rate - 1e-9)) : Infinity;
      const date = !eta
        ? 'Goal reached'
        : !isFinite(eta)
          ? 'Awaiting growth'
          : eta > 1200
            ? 'Over 100 years'
            : fmtMonthYear(addMonths(todayISO, eta));
      return { ...g, eta, date, color: tone(i, C) };
    });
    const next = plan.filter((g) => g.remaining > 0).sort((a, b) => a.needed - b.needed)[0];
    const end = Math.min(120, Math.max(0, ...plan.map((g) => (isFinite(g.eta) ? g.eta : 0))));
    const series = Array.from({ length: end + 1 }, (_, m) => allocate(goals, balance + m * rate));
    return { balance, plan, rate, months, next, end, series, todayISO };
  }, [data, todayISO, C]);
}
export function GoalChart({ model }: { model: ReturnType<typeof useGoals> }) {
  const C = usePalette();
  const { end, months, rate, plan, series, todayISO } = model;
  const [width, setWidth] = useState(0),
    [index, setIndex] = useState(0);
  const m = Math.min(index, end);
  const x = (j: number) => 40 + ((width - 52) * j) / Math.max(1, end);
  const y = (v: number) => 195 - v * 178;
  function inspect(px: number) {
    setIndex(Math.max(0, Math.min(end, Math.round(((px - 40) * end) / Math.max(1, width - 52)))));
  }
  return (
    <View style={{ gap: 8, minWidth: 0, overflow: 'hidden' }}>
      <H2>Goal forecast</H2>
      <T muted size={13}>
        {months
          ? money(rate, { sign: true }) + ' / month · ' + months + '-month average'
          : 'Record balances in two different months to see your pace.'}
      </T>
      {end > 0 && (
        <View
          style={{ height: 230, width: '100%', overflow: 'hidden' }}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          onPointerMove={(e) => {
            if (Platform.OS === 'web' && typeof e.currentTarget !== 'number')
              inspect(e.nativeEvent.clientX - e.currentTarget.getBoundingClientRect().left);
          }}
          onPointerLeave={() => setIndex(0)}
          onTouchStart={(e) => inspect(e.nativeEvent.locationX)}
          onTouchMove={(e) => inspect(e.nativeEvent.locationX)}
        >
          {width > 70 && (
            <Svg width={width} height={230} pointerEvents="none">
              {[0, 25, 50, 75, 100].map((v) => (
                <Line key={v} x1={40} x2={width - 12} y1={y(v / 100)} y2={y(v / 100)} stroke={C.line} />
              ))}
              {[0, 25, 50, 75, 100].map((v) => (
                <Label key={v} x={0} y={y(v / 100) + 4} fill={C.muted} fontSize={11}>
                  {v + '%'}
                </Label>
              ))}
              {plan.map(
                (g, i) =>
                  g.eta > 0 && (
                    <Path
                      key={g.id}
                      d={series
                        .slice(0, g.eta + 1)
                        .map((s, j) => (j ? 'L' : 'M') + x(j) + ' ' + y(g.target ? s[i].saved / g.target : 1))
                        .join(' ')}
                      stroke={g.color}
                      strokeWidth={2.5}
                      fill="none"
                    />
                  ),
              )}
              <Line x1={x(m)} x2={x(m)} y1={17} y2={195} stroke={C.muted} strokeDasharray="3 4" />
              {plan.map(
                (g) => g.eta > 0 && g.eta <= end && <Circle key={g.id} cx={x(g.eta)} cy={17} r={7} fill={g.color} />,
              )}
              {plan.map(
                (g) =>
                  g.eta > 0 &&
                  g.eta <= end && (
                    <Label key={g.id} x={x(g.eta)} y={21} fontSize={11} textAnchor="middle" fill={C.bg}>
                      ✓
                    </Label>
                  ),
              )}
              <Label x={35} y={219} fill={C.muted} fontSize={11}>
                Today
              </Label>
              <Label x={width - 2} y={219} textAnchor="end" fill={C.muted} fontSize={11}>
                {fmtMonthYear(addMonths(todayISO, end))}
              </Label>
            </Svg>
          )}
        </View>
      )}
      {m > 0 && (
        <View style={{ gap: 4 }}>
          <T weight="semibold">{fmtMonthYear(addMonths(todayISO, m))}</T>
          {series[m].map((g, i) => (
            <T key={g.id} size={13} color={tone(i, C)}>
              {g.name + ' · ' + money(g.saved) + ' of ' + money(g.target)}
            </T>
          ))}
        </View>
      )}
    </View>
  );
}
