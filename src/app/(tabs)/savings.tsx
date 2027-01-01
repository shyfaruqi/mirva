import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { useState } from 'react';
import { moveToSavings } from '../../core/actions';
import { total as sum, validMoney } from '../../core/money';
import { Dropdown } from '../../ui/Dropdown';
import { savingsTotal } from '../../core/advice';
import { addMonths, fmtMonthYear, monthName } from '../../core/dates';
import { useStore } from '../../state/store';
import { Btn, Card, Field, H2, IconBtn, Progress, Screen, T } from '../../ui/kit';
import { C, money, parseMoney } from '../../ui/theme';

export default function Savings() {
  const { data, todayISO, viewOnly, portfolio } = useStore();
  const total = savingsTotal(data);
  const hist = [...data.savings.history].sort((a, b) => (a.month < b.month ? -1 : 1)).slice(-6);
  const prev = hist.length >= 2 ? hist[hist.length - 2].total : null;
  const change = prev === null ? null : total - prev;

  return (
    <Screen
      title="Goals"
      right={
        <IconBtn
          icon="plus"
          label="Add a savings goal"
          filled
          onPress={() => router.push({ pathname: '/edit', params: { kind: 'goal' } })}
        />
      }
    >
      <View>
        <T muted>In savings</T>
        <T size={44} weight="bold" style={{ letterSpacing: -1, lineHeight: 52 }}>
          {money(total)}
        </T>
        {change !== null ? (
          <T weight="semibold" color={change >= 0 ? C.green : C.red}>{`${money(change, { sign: true })} this month`}</T>
        ) : null}
        <T muted size={13} style={{ marginTop: 2 }}>
          Savings are separate from the amount available to spend in checking.
        </T>
      </View>

      {!viewOnly &&
        (data.savings.accounts.length ? (
          <SavingsTransfer key={portfolio.active} />
        ) : (
          <Btn title="Add savings account" onPress={() => router.push({ pathname: '/edit', params: { kind: 'account' } })} />
        ))}
      {hist.length >= 2 ? (
        <Card pad={14}>
          <H2>{`Growth since ${monthName(Number(hist[0].month.slice(5)) - 1)}`}</H2>
          <GrowthChart points={hist.map((h) => ({ label: monthName(Number(h.month.slice(5)) - 1), value: h.total }))} />
        </Card>
      ) : null}

      <Card pad={14}>
        <H2
          right={
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/edit', params: { kind: 'goal' } })}>
              <T size={13} weight="semibold" color={C.gold}>
                Add goal
              </T>
            </Pressable>
          }
        >
          Savings goals
        </H2>
        {data.savings.goals.length === 0 ? (
          <T muted size={13} style={{ paddingVertical: 8 }}>
            Add a goal, like an emergency fund or a yearly bill.
          </T>
        ) : null}
        {data.savings.goals.map((g, i) => {
          const left = Math.max(0, g.target - g.saved);
          const months = g.monthly > 0 ? Math.ceil(left / g.monthly) : null;
          return (
            <Pressable
              key={g.id}
              onPress={() => router.push({ pathname: '/edit', params: { kind: 'goal', id: g.id } })}
              accessibilityRole="button"
              style={[
                { paddingVertical: 12, gap: 6 },
                i < data.savings.goals.length - 1 && { borderBottomWidth: 1, borderBottomColor: C.line },
              ]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <T weight="medium">{g.name}</T>
                <T weight="semibold">
                  {money(g.saved)} <T muted>{`of ${money(g.target)}`}</T>
                </T>
              </View>
              <Progress
                pct={(g.saved / Math.max(1, g.target)) * 100}
                label={`${g.name}, ${Math.round((g.saved / Math.max(1, g.target)) * 100)}% saved`}
              />
              <T muted size={13}>
                {left === 0
                  ? 'Done!'
                  : months !== null
                    ? `About ${fmtMonthYear(addMonths(todayISO, months))} at ${money(g.monthly)} a month`
                    : 'Set a monthly amount to see when you’ll get there'}
              </T>
            </Pressable>
          );
        })}
      </Card>

      <Card pad={14}>
        <H2
          right={
            <Pressable
              onPress={() => router.push({ pathname: '/edit', params: { kind: 'account' } })}
              accessibilityRole="button"
            >
              <T size={13} weight="semibold" color={C.gold}>
                Add account
              </T>
            </Pressable>
          }
        >
          Savings accounts
        </H2>
        {data.savings.accounts.map((a) => (
          <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <T weight="medium">{a.name}</T>
              <T
                muted
                size={13}
              >{`${money(a.balance)} · ${a.apr}%${a.apr > 0 ? ` · about ${money((a.balance * a.apr) / 100 / 12)} a month in interest` : ''}`}</T>
            </View>
            <Btn
              kind="secondary"
              title="Update"
              onPress={() => router.push({ pathname: '/edit', params: { kind: 'account', id: a.id } })}
              style={{ minHeight: 40 }}
            />
          </View>
        ))}
        {data.savings.accounts.length === 0 ? (
          <T muted size={13}>
            Enter your current savings balance here. It won’t affect checking.
          </T>
        ) : null}
      </Card>
    </Screen>
  );
}

function SavingsTransfer() {
  const { data, update, saving, forecast } = useStore();
  const { accounts, goals } = data.savings;
  const [open, setOpen] = useState(false);
  const [destination, select] = useState(accounts[0].id);
  const [goalId, allocate] = useState('');
  const [raw, enter] = useState('');
  const account = accounts.find((a) => a.id === destination);
  const goal = goals.find((g) => g.id === goalId);
  const amount = parseMoney(raw);
  const remaining = goal ? sum([goal.target, -goal.saved]) : 0;
  const valid =
    validMoney(raw) &&
    amount > 0 &&
    account &&
    amount <= data.balance.amount &&
    sum([account.balance, amount]) <= 1e10 &&
    (!goalId || (goal && amount <= remaining));
  const close = () => {
    setOpen(false);
    enter('');
    allocate('');
  };
  if (!open) return <Btn title="Move to savings" onPress={() => setOpen(true)} />;
  return (
    <Card style={{ gap: 12 }}>
      <H2>Move to savings</H2>
      <T muted size={13}>
        Record a transfer you’ve made at your bank. This changes both balances in Mirva only.
      </T>
      <T>
        {data.accountName ?? 'Checking'} · {money(data.balance.amount)}
      </T>
      <Dropdown
        label="To savings account"
        options={accounts.map((a) => ({ value: a.id, label: a.name + ' · ' + money(a.balance) }))}
        value={destination}
        onChange={select}
      />
      {!!goals.length && (
        <Dropdown
          label="Put toward a goal"
          value={goalId}
          onChange={allocate}
          options={[
            { value: '', label: 'No specific goal' },
            ...goals
              .filter((g) => g.target > g.saved)
              .map((g) => ({ value: g.id, label: g.name + ' · ' + money(sum([g.target, -g.saved])) + ' left' })),
          ]}
        />
      )}
      <Field
        label="Transfer amount"
        value={raw}
        onChangeText={enter}
        currency="positive"
        keyboard="decimal-pad"
        placeholder="0.00"
      />
      {amount > data.balance.amount ? (
        <T color={C.red}>More than your checking balance.</T>
      ) : goal && amount > remaining ? (
        <T color={C.red}>Only {money(remaining)} left on this goal.</T>
      ) : valid && account ? (
        <View style={{ gap: 6 }}>
          <T>Checking after transfer · {money(sum([data.balance.amount, -amount]))}</T>
          <T>
            {account.name} after transfer · {money(sum([account.balance, amount]))}
          </T>
          {amount > forecast.safeToUse && <T color={C.gold}>This uses money set aside for bills or your safety buffer.</T>}
        </View>
      ) : null}
      <Btn
        title="Record transfer"
        disabled={saving || !valid}
        onPress={() => {
          if (!valid) return;
          update((d, t) => moveToSavings(d, destination, goalId, amount, t));
          close();
        }}
      />
      <Btn kind="secondary" title="Cancel" onPress={close} />
    </Card>
  );
}

function GrowthChart({ points }: { points: { label: string; value: number }[] }) {
  const [w, setW] = useState(0);
  const H = 130;
  const pt = 22;
  const pb = 22;
  const max = Math.max(...points.map((p) => p.value)) * 1.15 || 1;
  const x = (i: number) => 4 + ((w - 8) * i) / Math.max(1, points.length - 1);
  const y = (v: number) => pt + (H - pt - pb) * (1 - v / max);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.value)}`).join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <View
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={{ height: H, marginTop: 6 }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Savings grew from ${money(first.value)} in ${first.label} to ${money(last.value)} in ${last.label}.`}
    >
      {w > 0 ? (
        <Svg width={w} height={H}>
          <Path d={`${line} L${x(points.length - 1)} ${H - pb} L${x(0)} ${H - pb} Z`} fill={C.green} fillOpacity={0.1} />
          <Path d={line} fill="none" stroke={C.green} strokeWidth={2} strokeLinejoin="round" />
          {points.map((p, i) => (
            <Circle key={i} cx={x(i)} cy={y(p.value)} r={3} fill={C.green} />
          ))}
          {points.map((p, i) => (
            <SvgText
              fontFamily="Inter_400Regular"
              key={`l${i}`}
              x={x(i)}
              y={H - 4}
              fontSize={11}
              fill={C.muted}
              textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
            >
              {p.label}
            </SvgText>
          ))}
          <SvgText fontFamily="Inter_400Regular" x={x(0)} y={y(first.value) - 10} fontSize={11} fill={C.muted}>
            {money(first.value)}
          </SvgText>
          <SvgText
            fontFamily="Inter_400Regular"
            x={x(points.length - 1)}
            y={y(last.value) - 10}
            fontSize={11}
            fontWeight="600"
            fill={C.text}
            textAnchor="end"
          >
            {money(last.value)}
          </SvgText>
        </Svg>
      ) : null}
    </View>
  );
}
