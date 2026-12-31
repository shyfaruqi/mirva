import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { daysBetween, toISO, fmtDay, fmtLong, fmtShort } from '../../core/dates';
import { useState } from 'react';
import { BalanceEditor } from '../../ui/BalanceEditor';
import { MonthlyBudget } from '../../ui/MonthlyBudget';
import { CardBudget } from '../../ui/CardBudget';
import { BillDue, UndoCheck, Payday } from '../../ui/CheckOff';
import { linkedCard } from '../../core/cards';

import { total } from '../../core/money';
import { useStore } from '../../state/store';
import { BalanceChart, ChartLegend } from '../../ui/BalanceChart';
import { Icon, Logo } from '../../ui/icons';
import { Btn, Card, H2, IconBtn, Note, Row, Screen, T, useWide } from '../../ui/kit';
import { C, money } from '../../ui/theme';

export default function Today() {
  const { data, forecast: f, toggleDemo, update, todayISO, demo, portfolio } = useStore();
  const wide = useWide();

  const share = () => router.push('/share');
  const addBill = () => router.push({ pathname: '/edit', params: { kind: 'bill' } });
  const stale = daysBetween(toISO(new Date(data.balance.asOf)), todayISO) > 0;
  const horizon = data.settings.horizonDays;
  const reserved = total([f.start, -f.lowest.amount]);
  const held = total([f.floor, f.pending]);
  const scale = Math.max(1, f.safeToUse + reserved + held);
  const [editing, setEditing] = useState(false);
  const editor = editing ? <BalanceEditor key={portfolio.active} close={() => setEditing(false)} /> : null;
  const incomplete = data.bills.some((b) => b.cardSource && !linkedCard(b, data.cards));
  const hasBalance = data.balanceEntered || data.ledger.some((e) => e.kind === 'balance') || data.balance.amount !== 0;
  const count = data.bills.length + data.cards.length + data.loans.length + data.oneTimes.length;
  const pendingCount = data.payments.filter((p) => !p.cleared).length;
  const overdue = f.events.filter((e) => e.overdue);
  const attention = !!(pendingCount || overdue.length) && (
    <Card pad={12}>
      <H2>Needs attention</H2>
      {!!pendingCount && (
        <Row label={'Awaiting clearance · ' + pendingCount} amount={money(f.pending)} onPress={() => setEditing(true)} />
      )}
      {overdue.map((e) => (
        <BillDue key={e.key} event={e} when={e.overdue ? e.sub : fmtDay(e.due) + (e.autopay ? ' · autopay' : '')} />
      ))}
    </Card>
  );
  const header = wide ? (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <View>
        <T size={26} weight="bold">
          Today
        </T>
        <T muted size={14}>
          {fmtLong(todayISO)}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn kind="secondary" title="Add bill" icon="plus" onPress={addBill} />
        <Btn kind="secondary" title="Share" icon="share" onPress={share} />
      </View>
    </View>
  ) : (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Logo size={34} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <IconBtn icon="plus" label="Add bill" onPress={addBill} />
        <IconBtn icon="share" label="Share today's number" onPress={share} />
      </View>
    </View>
  );

  if (!data.reviewed) {
    return (
      <Screen maxWidth={560}>
        {header}
        {portfolio.accounts.length > 1 && (
          <Btn
            kind="secondary"
            title={(data.accountName ?? 'Checking') + ' · Switch account'}
            onPress={() => router.push('/accounts')}
          />
        )}
        <T size={28} weight="bold">
          Let’s plan your next payday
        </T>
        <T muted>Start with your balance. Add income and bills to see what’s left after payments.</T>
        <Card>
          <Row
            label="1   Checking balance"
            amount={hasBalance ? money(f.bankBalance) : 'Enter →'}
            onPress={() => setEditing(true)}
          />
          <Row
            label="2   Paychecks"
            amount={data.incomes.length ? String(data.incomes.length) : 'Add →'}
            onPress={() => router.push('/income')}
          />
          <Row
            label="3   Bills, cards and loans"
            amount={count ? String(count) : 'Add →'}
            onPress={() => router.push('/bills')}
          />
          <Row label="4   Safety buffer" amount={money(f.floor)} onPress={() => router.push('/settings')} last />
        </Card>
        <Btn kind="secondary" icon="plus" title="Add bill" onPress={addBill} />
        <Btn
          kind="secondary"
          title="Paste bills from a spreadsheet"
          onPress={() => router.push({ pathname: '/edit', params: { kind: 'bill', paste: '1' } })}
        />
        {editor}
        {hasBalance ? (
          <Card>
            <H2>5 Review estimate</H2>
            <T size={34} weight="bold">
              {money(f.safeToUse)}
            </T>
            <T muted>
              {incomplete
                ? 'Assign card charges in Bills before relying on this estimate.'
                : count
                  ? 'Only the commitments you entered are included.'
                  : 'No commitments entered. Add any bills before relying on this estimate.'}
            </T>
            <T muted>{'Lowest projected balance ' + money(f.lowest.amount) + ' on ' + fmtDay(f.lowest.date)}</T>
            <Btn title="Confirm my plan" onPress={() => update((d) => ({ ...d, reviewed: true }))} />
          </Card>
        ) : (
          <Btn title="Start with my balance" onPress={() => setEditing(true)} />
        )}
        {!demo && <Btn kind="secondary" title="Try it with sample data" onPress={toggleDemo} />}
        <Btn kind="secondary" title="Import a plan" onPress={() => router.push('/share')} />
      </Screen>
    );
  }

  const asOf = new Date(data.balance.asOf);
  const updated = `${asOf.toDateString() === new Date().toDateString() ? 'today' : fmtShort(todayFromDate(asOf))} at ${asOf.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  const safeCard = (
    <Card pad={wide ? 22 : 0} style={wide ? undefined : { backgroundColor: 'transparent', borderWidth: 0 }}>
      <Pressable accessibilityRole="button" onPress={() => router.push('/accounts')}>
        <T color={C.gold} weight="semibold">
          {(data.accountName ?? 'Checking') + '  ⌄'}
        </T>
      </Pressable>
      <T muted size={16} style={{ marginTop: 10 }}>
        {stale || !count || incomplete ? 'Estimated available' : 'Safe to spend'}
      </T>
      <T
        size={wide ? 64 : 56}
        weight="bold"
        style={{ letterSpacing: -1.5, lineHeight: wide ? 70 : 64 }}
        color={f.shortfall ? C.red : C.text}
      >
        {money(f.safeToUse)}
      </T>
      <T size={16}>
        {f.safeUntil ? 'Next payday · ' : 'Over the next ' + horizon + ' days'}
        {f.safeUntil ? (
          <T size={16} weight="semibold" color={C.gold}>
            {fmtDay(f.safeUntil)} · {money(f.nextPayday!.amount, { sign: true })}
          </T>
        ) : null}
      </T>
      <T muted size={13} style={{ marginTop: 4 }}>
        {`Balance ${money(f.bankBalance)}, updated ${updated}`}
        {f.pending > 0 ? ` · ${money(f.pending)} paid, not cleared yet` : ''}
      </T>
      <View style={{ flexDirection: 'row', gap: 3, height: 9, borderRadius: 6, overflow: 'hidden', marginTop: 16 }}>
        {[f.safeToUse, reserved, held].map((n, i) => (
          <View key={i} style={{ flex: n / scale, backgroundColor: [C.green, C.gold, '#9EA8BC'][i] }} />
        ))}
      </View>
      <Line label="Keep for upcoming bills" value={money(reserved)} color={C.gold} />
      <Line label="Safety buffer" value={money(f.floor)} />
      {!!f.assumed && <Line label="Assumed since update" value={money(f.assumed, { sign: true })} />}
      {!!f.pending && <Line label="Pending payments" value={money(-f.pending)} />}
      {stale && <T color={C.gold}>Refresh your balance to confirm expected activity.</T>}
      {incomplete && <T color={C.gold}>Some card charges aren’t included yet. Choose their cards in Bills.</T>}
      {editor ?? <Btn title="Update balance" onPress={() => setEditing(true)} style={{ marginTop: 12 }} />}
      <UndoCheck />
      <Payday />
    </Card>
  );

  const shortfall = f.shortfall ? (
    <Note icon="alert" color={C.red} title={`Short ${money(f.shortfall.amount)} on ${fmtDay(f.shortfall.date)}`}>
      {`Your balance is projected to dip below your ${money(f.floor)} safety floor. Move a payment, add money in, or lower the floor in Settings.`}
    </Note>
  ) : null;

  const keepCard = (
    <Card>
      <H2>{f.safeUntil ? 'Unpaid through ' + fmtShort(f.safeUntil) : 'Upcoming bills'}</H2>
      <T muted size={13}>
        Check a bill when you pay it. Tap the amount if you paid more or less.
      </T>
      {!f.keepItems.some((e) => !e.overdue) ? (
        <T muted size={13} style={{ paddingVertical: 8 }}>
          Nothing due before then.
        </T>
      ) : null}
      {f.keepItems
        .filter((e) => !e.overdue)
        .map((e) => (
          <BillDue key={e.key} event={e} when={e.overdue ? e.sub : fmtDay(e.due) + (e.autopay ? ' · autopay' : '')} />
        ))}
      <Btn title="See all due dates" kind="secondary" onPress={() => router.push('/timeline')} />
    </Card>
  );

  const ahead = (
    <Pressable
      onPress={() => router.push('/timeline')}
      accessibilityRole="link"
      accessibilityLabel={`Next ${horizon} days. Lowest point ${money(f.lowest.amount)} on ${fmtShort(f.lowest.date)}. Open timeline.`}
    >
      <Card pad={14}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Icon name={f.shortfall ? 'alert' : 'check'} size={18} color={f.shortfall ? C.red : C.green} stroke={2.2} />
            <T weight="medium">{f.shortfall ? 'Shortfall ahead' : horizon + '-day forecast'}</T>
          </View>
          <T muted size={13}>
            Open calendar →
          </T>
        </View>
        <View style={{ marginTop: 8 }}>
          <BalanceChart f={f} height={wide ? 220 : 142} axes />
          <ChartLegend f={f} />
        </View>
      </Card>
    </Pressable>
  );

  if (wide) {
    const coming = f.events.slice(0, 6);
    return (
      <Screen maxWidth={1100}>
        {header}
        {shortfall}
        <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
          <View style={{ width: '40%', minWidth: 315, gap: 16 }}>
            {safeCard}
            {attention}
            {keepCard}
            <MonthlyBudget />
          </View>
          <View style={{ flex: 1, gap: 16, minWidth: 0 }}>
            <CardBudget compact />
            {ahead}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {f.periods.slice(0, 3).map((p) => (
                <Card key={p.start} pad={14} style={{ flex: 1, minWidth: 160 }}>
                  <T weight="semibold" size={14}>
                    {p.label}
                  </T>
                  <Line label="In" value={money(p.moneyIn, { sign: true })} color={C.green} />
                  <Line label="Out" value={money(-p.moneyOut)} />
                  <View style={{ borderTopWidth: 1, borderTopColor: C.line, marginTop: 8, paddingTop: 6 }}>
                    <Line label="Ends with" value={money(p.endBalance)} />
                  </View>
                </Card>
              ))}
            </View>
            <Card>
              <H2 right="Amount · balance after">Coming up</H2>
              {coming.map((e, i) => (
                <Row
                  key={e.key}
                  onPress={() => router.push('/timeline')}
                  label={e.label}
                  sub={`${fmtDay(e.date)} · ${e.sub}`}
                  amount={money(e.amount, { sign: true })}
                  amountColor={e.amount > 0 ? C.green : e.date === f.lowest.date ? C.gold : C.text}
                  last={i === coming.length - 1}
                  right={
                    <T muted style={{ width: 80, textAlign: 'right' }}>
                      {money(e.balanceAfter)}
                    </T>
                  }
                />
              ))}
            </Card>
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {header}
      {shortfall}
      {safeCard}
      {attention}
      {keepCard}
      <MonthlyBudget />
      <CardBudget compact />
      {ahead}
    </Screen>
  );
}

function Line({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
      <T muted size={13}>
        {label}
      </T>
      <T size={13} weight="semibold" color={color}>
        {value}
      </T>
    </View>
  );
}

function todayFromDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
