import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { fmtShort } from '../core/dates';
import type { Forecast } from '../core/forecast';
import { T } from './kit';
import { usePalette, money } from './theme';

/** Step chart of the projected balance, with the low point, safety floor and paydays marked. */
export function BalanceChart({
  f,
  height = 176,
  axes = true,
  baseline,
  debt = false,
  onSelect,
  selected,
}: {
  f: Pick<Forecast, 'daily' | 'start' | 'floor' | 'lowest'> & {
    events: Pick<Forecast['events'][number], 'date' | 'label' | 'amount' | 'key' | 'type'>[];
  };
  debt?: boolean;
  baseline?: Forecast;
  onSelect?: (date: string) => void;
  selected?: string;
  height?: number;
  axes?: boolean;
}) {
  const C = usePalette();
  const [w, setW] = useState(0);
  const pl = axes ? 40 : 0;
  const pr = 4;
  const pt = 10;
  const pb = axes ? 20 : 4;
  const pts = f.daily;
  const max = Math.max(
    ...(baseline?.daily.map((p) => p.balance) ?? []),
    f.start,
    f.floor * 2,
    ...pts.map((p) => p.balance),
    1,
  );
  const step = niceStep(max);
  const ymax = Math.ceil(max / step) * step;
  const ymin = Math.min(0, ...(baseline?.daily.map((p) => p.low) ?? []), ...pts.map((p) => p.low));
  const x = (i: number) => pl + ((w - pl - pr) * i) / Math.max(1, pts.length - 1);
  const y = (v: number) => pt + (height - pt - pb) * (1 - (v - ymin) / (ymax - ymin));

  let path = '';
  pts.forEach((p, i) => {
    path += (i === 0 ? 'M' + x(0) + ' ' + y(f.start) : ' H' + x(i)) + ' V' + y(p.low) + ' V' + y(p.balance);
  });
  const area = `${path} V${y(Math.max(0, ymin))} H${x(0)} Z`;
  const [hover, setHover] = useState<number | null>(null);
  const hovered = hover === null ? undefined : pts[hover];
  const movements = hovered ? f.events.filter((e) => e.date === hovered.date) : [];
  const tooltipWidth = Math.min(252, w);
  const cursor = pts.findIndex((p) => p.date === selected);
  const indexAt = (position: number) =>
    Math.round(Math.max(0, Math.min(1, (position - pl) / (w - pl - pr))) * (pts.length - 1));
  const lowIdx = pts.findIndex((p) => p.date === f.lowest.date);
  const paydays = f.events
    .filter((e) => e.type === 'income')
    .map((e) => pts.findIndex((p) => p.date === e.date))
    .filter((i) => i >= 0);
  const label = debt
    ? 'Projected card debt through ' + fmtShort(pts[pts.length - 1].date)
    : `Projected balance for the next ${pts.length} days. Lowest point ${money(f.lowest.amount)} on ${fmtShort(f.lowest.date)}, safety floor ${money(f.floor)}.`;

  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      accessible={Platform.OS === 'web' || !onSelect}
      accessibilityRole="image"
      accessibilityLabel={label}
      onPointerMove={
        Platform.OS === 'web'
          ? (e) => {
              if (e.nativeEvent.pointerType === 'touch' || w <= pl + pr) return;
              if (typeof e.currentTarget === 'number') return;
              const bounds = e.currentTarget.getBoundingClientRect();
              setHover(indexAt(e.nativeEvent.clientX - bounds.left));
            }
          : undefined
      }
      onPointerLeave={Platform.OS === 'web' ? () => setHover(null) : undefined}
      style={{ height }}
    >
      {w > 0 && pts.length > 1 ? (
        <Svg width={w} height={height}>
          {axes
            ? Array.from({ length: Math.round(ymax / step) }, (_, i) => i + 1).map((k) => {
                const v = step * k;
                return <Line key={k} x1={pl} x2={w - pr} y1={y(v)} y2={y(v)} stroke={C.line} strokeWidth={1} />;
              })
            : null}
          {axes
            ? Array.from({ length: Math.round(ymax / step) }, (_, i) => i + 1).map((k) => {
                const v = step * k;
                return (
                  <SvgText
                    fontFamily="Inter_400Regular"
                    key={`t${k}`}
                    x={pl - 6}
                    y={y(v) + 4}
                    fontSize={11}
                    fill={C.muted}
                    textAnchor="end"
                  >
                    {v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${Math.round(v)}`}
                  </SvgText>
                );
              })
            : null}
          <Path d={area} fill={C.gold} fillOpacity={0.1} />
          {!debt && (
            <Line
              x1={pl}
              x2={w - pr}
              y1={y(f.floor)}
              y2={y(f.floor)}
              stroke={C.red}
              strokeWidth={1.25}
              strokeDasharray="4 4"
            />
          )}
          {baseline && (
            <Path
              d={baseline.daily
                .map(
                  (p, i) =>
                    (i ? ' H' + x(i) : 'M' + x(0) + ' ' + y(baseline.start)) + ' V' + y(p.low) + ' V' + y(p.balance),
                )
                .join('')}
              fill="none"
              stroke={C.muted}
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          )}
          <Path d={path} fill="none" stroke={C.gold} strokeWidth={2} strokeLinejoin="round" />
          {[...new Set(paydays)].map((i) => (
            <Circle key={`p${i}`} cx={x(i)} cy={y(pts[i].balance)} r={3} fill={C.green} />
          ))}
          {cursor >= 0 && !hovered && (
            <Line x1={x(cursor)} x2={x(cursor)} y1={pt} y2={height - pb} stroke={C.gold} strokeDasharray="3 4" />
          )}
          {hovered && hover !== null && (
            <>
              <Line x1={x(hover)} x2={x(hover)} y1={pt} y2={height - pb} stroke={C.gold} strokeDasharray="3 4" />
              <Circle cx={x(hover)} cy={y(hovered.balance)} r={5} fill={C.text} stroke={C.bg} strokeWidth={2} />
            </>
          )}
          {!debt && lowIdx >= 0 ? (
            <Circle cx={x(lowIdx)} cy={y(f.lowest.amount)} r={5} fill={C.gold} stroke={C.bg} strokeWidth={2} />
          ) : null}
          {axes
            ? (pts.length === 2 ? [0, 1] : [0, Math.floor((pts.length - 1) / 2), pts.length - 1]).map((i, k) => (
                <SvgText
                  fontFamily="Inter_400Regular"
                  key={`d${i}`}
                  x={x(i)}
                  y={height - 4}
                  fontSize={11}
                  fill={C.muted}
                  textAnchor={k === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}
                >
                  {fmtShort(pts[i].date)}
                </SvgText>
              ))
            : null}
        </Svg>
      ) : null}
      {onSelect && w > pl + pr && (
        <Pressable
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{
            min: 1,
            max: pts.length,
            now: Math.max(0, cursor) + 1,
            text: fmtShort(pts[Math.max(0, cursor)].date),
          }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) =>
            onSelect(
              pts[Math.min(pts.length - 1, Math.max(0, cursor + (e.nativeEvent.actionName === 'increment' ? 1 : -1)))]
                .date,
            )
          }
          onPress={(e) => {
            // Web Pressable forwards a mouse event without native locationX.
            const position =
              Platform.OS === 'web' && typeof e.currentTarget !== 'number'
                ? e.nativeEvent.pageX - e.currentTarget.getBoundingClientRect().left
                : e.nativeEvent.locationX;
            const index = Number.isFinite(position) ? indexAt(position) : Math.max(0, cursor);
            onSelect(pts[index].date);
          }}
          style={{ position: 'absolute', inset: 0 }}
        />
      )}
      {hovered && hover !== null && (
        <View
          pointerEvents="none"
          testID="balance-tooltip"
          style={{
            position: 'absolute',
            top: 0,
            width: tooltipWidth,
            padding: 10,
            gap: 4,
            left: Math.max(
              0,
              Math.min(w - tooltipWidth, x(hover) > w / 2 ? x(hover) - tooltipWidth - 12 : x(hover) + 12),
            ),
            backgroundColor: C.bg,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: C.line,
          }}
        >
          <T weight="semibold" size={13}>
            {fmtShort(hovered.date)} · Close {money(hovered.balance)}
          </T>
          {movements.length === 0 && (
            <T muted size={12}>
              No scheduled activity
            </T>
          )}
          {movements.slice(0, 4).map((e) => (
            <View key={e.key} style={{ flexDirection: 'row', gap: 6 }}>
              <T style={{ flex: 1 }} numberOfLines={1} size={12}>
                {e.label}
              </T>
              <T size={12} color={debt ? (e.amount > 0 ? C.debit : C.green) : e.amount > 0 ? C.green : C.gold}>
                {money(e.amount, { sign: true })}
              </T>
            </View>
          ))}
          {movements.length > 4 && (
            <T muted size={12}>
              +{movements.length - 4} more
            </T>
          )}
        </View>
      )}
    </View>
  );
}

function niceStep(max: number) {
  const raw = max / 3;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

const Dot = ({ color, dash }: { color: string; dash?: boolean }) => (
  <View
    style={
      dash
        ? { width: 14, borderTopWidth: 2, borderStyle: 'dashed', borderColor: color }
        : { width: 9, height: 9, borderRadius: 5, backgroundColor: color }
    }
  />
);
export function ChartLegend({ f }: { f: Forecast }) {
  const C = usePalette();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Dot color={C.gold} />
        <T muted size={12}>{`Lowest ${money(f.lowest.amount)}, ${fmtShort(f.lowest.date)}`}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Dot color={C.red} dash />
        <T muted size={12}>{`Floor ${money(f.floor)}`}</T>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Dot color={C.green} />
        <T muted size={12}>
          Payday
        </T>
      </View>
    </View>
  );
}
