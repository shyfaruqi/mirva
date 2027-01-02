import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { addDays, addMonths, fmtMonthYear, daysBetween, toISO, fmtDay, fmtLong, fmtShort } from '../../core/dates';
import { useState } from 'react';
import { Goals } from '../../ui/Goals';
import { InlineBalance } from '../../ui/InlineBalance';
import { BillDue } from '../../ui/CheckOff';
import { balanceChecklist, paymentDates, firstHistoryMonth, checkedSince } from '../../core/paychecks';
import { linkedCard } from '../../core/cards';

import { total } from '../../core/money';
import { useStore } from '../../state/store';
import { CashForecast } from '../../ui/CashForecast';
import { Setup } from '../../ui/Setup';
import { needsSetup } from '../../core/accounts';
import { Landscape, Help } from '../../ui/Landscape';

import { Btn, Segmented, Card, H2, Pill, Note, Row, Screen, T, useWide } from '../../ui/kit';
import { usePalette, money, light } from '../../ui/theme';

export default function Today() {
  const C = usePalette();
  const { data, forecast: f, update, todayISO, portfolio, household, viewOnly } = useStore();
  const wide = useWide();

  const share = () => router.push('/share');
  const addBill = () => router.push({ pathname: '/edit', params: { kind: 'bill' } });
  const stale = daysBetween(toISO(new Date(data.balance.asOf)), todayISO) > 0;
  const horizon = data.settings.horizonDays;
  const reserved = Math.max(total([f.start, -f.lowest.amount]), -total(f.keepItems.map((e) => e.amount)));
  const breakdown = [
    { label: 'Available', value: f.safeToUse, color: C.green },
    { label: 'Keep for upcoming bills', value: reserved, color: C.gold },
    { label: 'Safety buffer', value: f.floor, color: C === light ? '#265ca1' : '#78B7FA' },
    ...(f.pending ? [{ label: 'Pending payments', value: f.pending, color: C === light ? '#77379c' : '#CD9BFC' }] : []),
  ];
  const [account, setAccount] = useState('checking');
  const incomplete = data.bills.some((b) => b.cardSource && !linkedCard(b, data.cards));
  const count = data.bills.length + data.cards.length + data.loans.length + data.oneTimes.length;
  const pending = data.payments.filter((p) => !p.cleared);
  const [month, setMonth] = useState<string>();
  const current = todayISO.slice(0, 7);
  const showing = month ?? current;
  const earlier = addMonths(showing + '-01', -1).slice(0, 7);
  const later = addMonths(showing + '-01', 1).slice(0, 7);
  const checklist = balanceChecklist(data, f, month);
  const attention = pending.length > 0 && (
    <Card>
      <H2>Waiting for bank</H2>
      {pending.map((p) => (
        <Row
          key={p.id}
          label={p.label ?? p.targetId}
          amount={money(p.amount)}
          sub="Included in your bank balance?"
          right={
            viewOnly ? undefined : (
              <Btn
                kind="secondary"
                title="Included"
                onPress={() =>
                  update((d) => ({
                    ...d,
                    payments: d.payments.map((x) => (x.id === p.id ? { ...x, cleared: true } : x)),
                  }))
                }
              />
            )
          }
        />
      ))}
    </Card>
  );
  if (!viewOnly && needsSetup(data)) return <Setup key={portfolio.active} />;
  const savingsOnly = data.settings.paysBills === false;
  const header = (
    <>
      <Landscape compact title="Today" label={fmtLong(todayISO)} />
      {!savingsOnly && (
        <View style={{ maxWidth: 300 }}>
          <Segmented
            value={account}
            onChange={setAccount}
            options={[
              { value: 'checking', label: 'Checking' },
              { value: 'saving', label: 'Savings' },
            ]}
          />
        </View>
      )}
    </>
  );
  if (savingsOnly || account === 'saving')
    return (
      <Screen maxWidth={1100}>
        {header}
        <Goals key={portfolio.active} overview />
      </Screen>
    );
  const summary = (
    <View
      style={{
        flexDirection: wide ? 'row' : 'column',
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: C.line,
        paddingBottom: 12,
      }}
    >
      <View style={{ flex: wide ? 1 : undefined }}>
        <Help label={stale || !count || incomplete ? 'Available to spend · estimate' : 'Available to spend'}>
          Mirva reserves your minimum and bills before the next payday. Today’s bills stay reserved until checked off.
          Future pay is projected only.
        </Help>
        <T
          size={wide ? 52 : 48}
          weight="bold"
          style={{ letterSpacing: -1.5, lineHeight: wide ? 58 : 54 }}
          color={f.shortfall ? C.red : C.text}
        >
          {money(f.safeToUse)}
        </T>
      </View>
      <View style={{ flex: wide ? 1 : undefined }}>
        <InlineBalance key={portfolio.active} />
      </View>
    </View>
  );
  const safeCard = (
    <Card pad={12}>
      <H2>Checking breakdown</H2>
      <T size={14}>
        {f.safeUntil ? 'Next payday · ' : 'Over the next ' + horizon + ' days'}
        {f.safeUntil ? (
          <T size={16} weight="semibold" color={C.gold}>
            {fmtDay(f.safeUntil)} · {money(f.nextPayday!.amount, { sign: true })}
          </T>
        ) : null}
      </T>
      {f.nextChecks.length > 1 &&
        f.nextChecks.map((e) => (
          <View key={e.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <T size={13} muted style={{ flex: 1 }}>
              {e.label} · {fmtShort(e.date)}
            </T>
            <T size={13} weight="semibold" color={C.green}>
              {money(e.amount, { sign: true })}
            </T>
          </View>
        ))}

      <View
        style={{
          flexDirection: 'row',
          gap: 3,
          height: 12,
          borderRadius: 6,
          overflow: 'hidden',
          marginTop: 16,
          marginBottom: 6,
          backgroundColor: C.line,
        }}
      >
        {breakdown
          .filter((x) => x.value > 0)
          .map((x) => (
            <View key={x.label} style={{ flex: x.value, backgroundColor: x.color }} />
          ))}
      </View>
      {breakdown.map((x) => (
        <Line key={x.label} label={x.label} value={money(x.value)} color={x.color} />
      ))}
      {household.link?.account === portfolio.active && (
        <Row
          compact
          last
          label={(household.link.viewer ? 'View only · ' : '') + household.link.folder}
          sub={
            household.status === 'Folder checked'
              ? 'Folder checked ' + household.checkedAt
              : household.status || 'Waiting for drive'
          }
          onPress={share}
        />
      )}
    </Card>
  );

  const shortfall = f.shortfall ? (
    <Note icon="alert" color={C.red} title={`Short ${money(f.shortfall.amount)} on ${fmtDay(f.shortfall.date)}`}>
      {`Your balance is projected to dip below your ${money(f.floor)} safety floor. Move a payment, add money in, or lower the floor in Settings.`}
    </Note>
  ) : null;

  const warning =
    !shortfall && f.lowest.amount < (data.settings.warning ?? 0) ? (
      <Note icon="alert" title="Low balance ahead" color={C.gold}>
        {money(f.lowest.amount) + ' projected on ' + fmtDay(f.lowest.date)}
      </Note>
    ) : null;
  const keepCard = (
    <Card>
      <H2
        right={
          month ? (
            <Pressable accessibilityRole="button" onPress={() => setMonth(undefined)}>
              <T color={C.gold}>Back to today</T>
            </Pressable>
          ) : !viewOnly ? (
            <Pill title="+ Add bill" onPress={addBill} />
          ) : undefined
        }
      >
        {month ? 'Bills & income' : 'Coming up'}
      </H2>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Previous checklist month"
          disabled={earlier < firstHistoryMonth(data, todayISO)}
          onPress={() => setMonth(earlier)}
          style={{
            width: 40,
            height: 44,
            justifyContent: 'center',
            opacity: earlier < firstHistoryMonth(data, todayISO) ? 0.25 : 1,
          }}
        >
          <T size={25} color={C.gold}>
            ‹
          </T>
        </Pressable>
        <T size={15} weight="semibold">
          {month
            ? fmtMonthYear(month + '-01')
            : fmtShort(checkedSince(data, todayISO)) + ' – ' + fmtShort(addDays(todayISO, 29))}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Next checklist month"
          disabled={later > f.daily[f.daily.length - 1].date.slice(0, 7)}
          onPress={() => setMonth(later)}
          style={{
            width: 40,
            height: 44,
            alignItems: 'flex-end',
            justifyContent: 'center',
            opacity: later > f.daily[f.daily.length - 1].date.slice(0, 7) ? 0.25 : 1,
          }}
        >
          <T size={25} color={C.gold}>
            ›
          </T>
        </Pressable>
      </View>
      <Help label="Included in balance">
        Check bills and income only when they’re already in your bank balance. Checking won’t change the balance. Select
        an amount to edit it for that date.
      </Help>
      {!checklist.length && <T muted>No income or bills due.</T>}
      {checklist.map((e) => (
        <BillDue
          key={e.key}
          event={e}
          when={e.included ? paymentDates(e) : e.overdue ? e.sub : fmtDay(e.date) + (e.estimate ? ' · Estimate' : '')}
        />
      ))}
      <Btn title="See all due dates" kind="secondary" onPress={() => router.push('/timeline')} />
    </Card>
  );

  const ahead = <CashForecast />;
  if (wide) {
    return (
      <Screen maxWidth={1100}>
        {header}
        {summary}
        {shortfall}
        {warning}
        <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
          <View style={{ width: '47%', minWidth: 315, gap: 16 }}>
            {safeCard}
            {attention}
            {ahead}
          </View>
          <View style={{ flex: 1, gap: 16, minWidth: 0 }}>{keepCard}</View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {summary}
      {shortfall}
      {warning}
      {safeCard}
      {attention}
      {ahead}
      {keepCard}
    </Screen>
  );
}

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
        <T size={13}>{label}</T>
      </View>
      <T size={13} weight="semibold" color={color}>
        {value}
      </T>
    </View>
  );
}
