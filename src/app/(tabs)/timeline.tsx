import { firstHistoryMonth, paymentDates, recentlyChecked, checkedSince, type ChecklistRow } from '../../core/paychecks';
import { CheckOff, ActualEntry } from '../../ui/CheckOff';
import { useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { addMonths, addDays, daysInMonth, dayName, fmtDay, fromISO, monthName } from '../../core/dates';
import { buildForecast, compareSchedule, type Period } from '../../core/forecast';
import { useStore } from '../../state/store';
import { BalanceChart, ChartLegend } from '../../ui/BalanceChart';
import { Card, Chip, H2, Row, Pill, Screen, Segmented, T, useWide } from '../../ui/kit';
import { C, cashColor, money } from '../../ui/theme';

export default function Timeline() {
  const { forecast: base, data, update, viewOnly } = useStore();

  const wide = useWide();
  const [mode, setMode] = useState<'period' | 'month' | 'list'>('month');
  // Calendar navigation always covers at least the current and next full month.
  const f = useMemo(
    () =>
      mode === 'month' && data.settings.horizonDays < 62
        ? buildForecast({ ...data, settings: { ...data.settings, horizonDays: 62 } }, base.today)
        : base,
    [data, base, mode],
  );
  const max = Math.max(1, ...f.periods.map((p) => Math.max(p.moneyIn, p.moneyOut)));
  const [editing, setEditing] = useState('');
  const [choice, setSelected] = useState(f.today);
  const earliest = firstHistoryMonth(data, f.today);
  const last = f.daily[f.daily.length - 1].date;
  const selected = choice >= earliest + '-01' && choice <= last ? choice : f.today;
  const day = f.daily.find((d) => d.date === selected);
  const month = selected.slice(0, 7);
  const adjacent = (offset: number) => addMonths(month + '-01', offset);
  const canMove = (offset: number) => adjacent(offset) >= earliest + '-01' && adjacent(offset) <= last;
  const checked = recentlyChecked(data, f, mode === 'month' ? undefined : checkedSince(data, f.today));
  const scheduled = new Set(f.events.map((e) => e.key));
  const visible: ChecklistRow[] = [...f.events, ...checked.filter((e) => !scheduled.has(e.key))].sort(compareSchedule);
  const dates = (e: ChecklistRow) => (e.included ? [e.date, e.due, e.paidOn!] : [e.date]);
  const events =
    mode === 'month'
      ? visible.filter((e) => dates(e).includes(selected))
      : visible.map((e) => (e.overdueFrom ? { ...e, date: e.overdueFrom } : e));
  const first = month + '-01';
  const start = fromISO(first);
  const length = daysInMonth(start.getFullYear(), start.getMonth());
  const byDate = new Map(f.daily.map((d) => [d.date, d]));
  const credits = new Set(visible.filter((e) => e.amount > 0).flatMap(dates));
  const debits = new Set(visible.filter((e) => e.amount < 0).flatMap(dates));
  const calendar = (
    <Card pad={12}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {[-1, 0, 1].map((offset) =>
          offset === 0 ? (
            <Pressable
              key="today"
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              onPress={() => setSelected(f.today)}
            >
              <T weight="semibold" size={18}>
                {start.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
              </T>
              <T size={12} color={C.gold} style={{ textAlign: 'center' }}>
                Go to today
              </T>
            </Pressable>
          ) : (
            <Pressable
              key={offset}
              accessibilityRole="button"
              disabled={!canMove(offset)}
              accessibilityLabel={offset < 0 ? 'Previous month' : 'Next month'}
              onPress={() => setSelected(adjacent(offset))}
              style={{
                width: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: canMove(offset) ? 1 : 0.25,
              }}
            >
              <T size={26} color={C.gold}>
                {offset < 0 ? '‹' : '›'}
              </T>
            </Pressable>
          ),
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10 }}>
        {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
          <T key={d} muted size={12} style={{ width: '14.28%', textAlign: 'center', paddingBottom: 8 }}>
            {d}
          </T>
        ))}
        {Array.from({ length: start.getDay() }, (_, i) => (
          <View key={i} style={{ width: '14.28%' }} />
        ))}
        {Array.from({ length }, (_, i) => {
          const date = addDays(first, i);
          const d = byDate.get(date);
          const active = date === selected;
          const enabled = date <= last;
          const incoming = credits.has(date),
            outgoing = debits.has(date);
          return (
            <Pressable
              key={date}
              disabled={!enabled}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: !enabled }}
              accessibilityLabel={
                fmtDay(date) +
                (d
                  ? ' closes ' + money(d.balance) + (incoming ? ', income' : '') + (outgoing ? ', payments' : '')
                  : enabled
                    ? ', history' + (incoming ? ', income' : '') + (outgoing ? ', payments' : '')
                    : ', outside forecast')
              }
              onPress={() => setSelected(date)}
              style={{
                width: '14.28%',
                minHeight: wide ? 66 : 46,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: enabled ? 1 : 0.33,
                borderRadius: 9,
                borderWidth: 1,
                borderColor: active ? C.gold : C.surface,
                backgroundColor: active ? C.goldSoft : C.surface,
              }}
            >
              <T
                weight={date === f.today || active ? 'bold' : 'regular'}
                color={d && d.low < f.floor ? C.red : date === f.today ? C.gold : C.text}
              >
                {i + 1}
              </T>
              <View style={{ flexDirection: 'row', gap: 3, height: 10, alignItems: 'center' }}>
                {incoming && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.green }} />}
                {outgoing && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.debit }} />}
              </View>
              {wide && d && (
                <T muted size={11} numberOfLines={1}>
                  {money(Math.round(d.balance))}
                </T>
              )}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
        <T color={C.green} size={12}>
          ● Money in
        </T>
        <T color={C.debit} size={12}>
          ● Payments
        </T>
        <T color={C.red} size={12}>
          Below buffer
        </T>
      </View>
      <T muted size={12} style={{ marginTop: 6 }}>
        Choose a date to see activity. Past dates show checked items without estimating past balances.
      </T>
    </Card>
  );
  return (
    <Screen title="Calendar" maxWidth={960}>
      <Segmented
        label="View"
        value={mode}
        onChange={setMode}
        options={[
          { value: 'month', label: 'Calendar' },
          { value: 'list', label: 'List' },
          { value: 'period', label: 'Forecast' },
        ]}
      />
      {mode === 'period' && (
        <Card pad={14}>
          <H2>{`Balance, next ${data.settings.horizonDays} days`}</H2>
          <T muted size={13}>
            {Platform.OS === 'web' ? 'Hover for details or click to select a day.' : 'Tap the graph to inspect a day.'} Same-day
            income is counted before bills.
          </T>
          <View style={{ marginTop: 10 }}>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {[30, 60, 90, 120].map((n) => (
                <Pill
                  key={n}
                  title={n + 'd'}
                  on={data.settings.horizonDays === n}
                  onPress={() => {
                    setSelected(f.today);
                    update((d) => ({ ...d, settings: { ...d.settings, horizonDays: n } }));
                  }}
                />
              ))}
            </View>
            <BalanceChart
              f={f}
              selected={selected}
              onSelect={(date) => {
                setSelected(date);
                setMode('month');
              }}
            />
          </View>
          <ChartLegend f={f} />
        </Card>
      )}
      {mode === 'period' && (
        <>
          <Segmented
            label="Group the timeline by"
            value={data.settings.groupBy}
            onChange={(v) => update((d) => ({ ...d, settings: { ...d.settings, groupBy: v } }))}
            options={[
              { value: 'paycheck', label: 'Paycheck' },
              { value: 'half', label: 'Half-month' },
              { value: 'month', label: 'Month' },
            ]}
          />
          {f.periods.map((p) => (
            <PeriodCard key={p.start + p.label} p={p} max={max} />
          ))}
        </>
      )}
      <View style={{ flexDirection: wide && mode === 'month' ? 'row' : 'column', gap: 14, alignItems: 'stretch' }}>
        {mode === 'month' && <View style={wide ? { flex: 1.5 } : undefined}>{calendar}</View>}
        <View style={wide && mode === 'month' ? { flex: 1 } : undefined}>
          <Card pad={14}>
            <H2>{mode === 'month' ? fmtDay(selected) : 'Recent and upcoming'}</H2>
            {mode === 'month' && day && (
              <View style={{ marginVertical: 10 }}>
                <T muted size={13}>
                  Projected end of day
                </T>
                <T weight="bold" size={26} color={day.balance < f.floor ? C.red : C.text}>
                  {money(day.balance)}
                </T>
                <T muted size={13}>
                  Low {money(day.low)} · Buffer {money(f.floor)}
                </T>
              </View>
            )}
            {events.length === 0 ? (
              <T muted>
                {mode === 'month'
                  ? day
                    ? 'No payments or income scheduled for this day.'
                    : 'No checked items for this day.'
                  : 'Nothing scheduled yet. Add bills or income to get started.'}
              </T>
            ) : (
              <T muted size={12}>
                Checked items are already included in your balance.
              </T>
            )}
            {events.map((e, i) => {
              const m = fromISO(e.date).getMonth();
              const header =
                mode !== 'month' && (i === 0 || m !== fromISO(events[i - 1].date).getMonth()) ? (
                  <T key={`m${e.key}`} muted size={13} weight="semibold" style={{ letterSpacing: 0.8, paddingTop: i ? 14 : 0 }}>
                    {monthName(m).toUpperCase()}
                  </T>
                ) : null;

              const low = !e.included && e.date === f.lowest.date && e.balanceAfter === f.lowest.amount;
              return (
                <View key={e.key}>
                  {header}
                  <View
                    style={
                      low
                        ? {
                            borderWidth: 1,
                            borderColor: C.gold,
                            borderRadius: 10,
                            paddingHorizontal: 8,
                            marginHorizontal: -8,
                            backgroundColor: C.goldSoft,
                          }
                        : undefined
                    }
                  >
                    <Row
                      struck={e.included}
                      label={e.label}
                      sub={
                        e.included
                          ? paymentDates(e)
                          : `${low ? 'Lowest point · ' : ''}${e.sub}${e.estimate ? ' · estimate' : ''}`
                      }
                      left={
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <CheckOff event={e} />
                          <View style={{ width: 40, alignItems: 'center' }}>
                            <T muted size={11}>
                              {dayName(mode === 'month' ? selected : e.date).toUpperCase()}
                            </T>
                            <T weight="semibold" size={16}>
                              {String(fromISO(mode === 'month' ? selected : e.date).getDate())}
                            </T>
                          </View>
                        </View>
                      }
                      right={
                        <Pressable
                          disabled={viewOnly || e.included || e.amount === 0}
                          onPress={() => setEditing(e.key === editing ? '' : e.key)}
                          accessibilityLabel={'Change payment for ' + e.label}
                          style={{ alignItems: 'flex-end' }}
                        >
                          <T
                            weight="semibold"
                            color={cashColor(e.amount)}
                            style={e.included ? { textDecorationLine: 'line-through' } : undefined}
                          >
                            {money(e.amount, { sign: true })}
                          </T>
                          <T muted size={12}>
                            {e.included ? '' : money(e.balanceAfter)}
                          </T>
                        </Pressable>
                      }
                      last={i === events.length - 1}
                      accessibilityLabel={`${fmtDay(mode === 'month' ? selected : e.date)}, ${e.included ? paymentDates(e) + ', ' : ''}${e.label}, ${money(e.amount, { sign: true })}${e.included ? '' : ', balance after ' + money(e.balanceAfter)}`}
                    />
                    {!e.included && editing === e.key && <ActualEntry event={e} close={() => setEditing('')} />}
                  </View>
                </View>
              );
            })}
          </Card>
        </View>
      </View>
    </Screen>
  );
}

function PeriodCard({ p, max }: { p: Period; max: number }) {
  return (
    <Card pad={14}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <T weight="semibold" size={14}>
            {p.label}
          </T>
          {p.isCurrent ? <Chip text="Now" gold /> : null}
        </View>
        <T
          muted
          size={12}
        >{`${p.paychecks} paycheck${p.paychecks === 1 ? '' : 's'}, ${p.payments} payment${p.payments === 1 ? '' : 's'}`}</T>
      </View>
      <Bar label="In" value={p.moneyIn} max={max} color={C.green} text={money(p.moneyIn, { sign: true })} />
      <Bar label="Out" value={p.moneyOut} max={max} color={C.debit} text={money(-p.moneyOut)} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
        <T muted size={12}>{`Starts ${money(p.startBalance)}`}</T>
        <T size={12} weight="semibold">{`Ends with ${money(p.endBalance)}`}</T>
      </View>
    </Card>
  );
}

function Bar({ label, value, max, color, text }: { label: string; value: number; max: number; color: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 }}>
      <T muted size={12} style={{ width: 28 }}>
        {label}
      </T>
      <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: C.line }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: color, width: `${Math.max(2, (value / max) * 100)}%` }} />
      </View>
      <T size={12} weight="semibold" color={color} style={{ width: 72, textAlign: 'right' }}>
        {text}
      </T>
    </View>
  );
}
