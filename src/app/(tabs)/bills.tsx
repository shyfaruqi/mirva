import { router } from 'expo-router';
import { View } from 'react-native';
import { total } from '../../core/money';
import { loanEndDate } from '../../core/advice';
import { fmtMonthYear, fmtShort } from '../../core/dates';
import { categoryIcon } from '../../ui/Dropdown';
import { Icon } from '../../ui/icons';
import { useState } from 'react';
import { MonthlyBudget } from '../../ui/MonthlyBudget';
import { CardBills, CardBudget } from '../../ui/CardBudget';
import { cadenceLabel, ordinal } from '../../core/schedule';
import { useStore } from '../../state/store';
import { Btn, Card, H2, Progress, Row, Screen, Segmented, T, useWide } from '../../ui/kit';
import { C, money } from '../../ui/theme';

const edit = (kind: string, id?: string) => router.push({ pathname: '/edit', params: id ? { kind, id } : { kind } });

export default function Bills() {
  const { data, todayISO } = useStore();
  const wide = useWide();
  const [tab, setTab] = useState('cash');
  const cash = [...data.bills.filter((b) => !b.cardSource), ...data.loans];
  const dayOf = (item: (typeof cash)[number]) =>
    'payment' in item ? item.dueDay : item.cadence.kind === 'monthly' ? item.cadence.day : 32;
  cash.sort((a, b) => dayOf(a) - dayOf(b));
  const monthly = total(
    cash.map((item) =>
      'payment' in item
        ? item.paymentsLeft > 0
          ? item.payment
          : 0
        : item.cadence.kind === 'monthly' && (!item.endDate || item.endDate >= todayISO)
          ? item.amount
          : 0,
    ),
  );
  const nextOff = [...data.loans].filter((l) => l.paymentsLeft > 0).sort((a, b) => a.paymentsLeft - b.paymentsLeft)[0];

  return (
    <Screen title="Bills & income" maxWidth={wide ? 1100 : 640}>
      <Segmented
        label="Bills view"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'cash', label: 'Checking' },
          { value: 'cards', label: 'Credit cards' },
          { value: 'actual', label: 'Actuals' },
        ]}
      />
      {tab === 'actual' ? (
        data.actuals?.length ? (
          <MonthlyBudget />
        ) : (
          <T muted>Check off a bill or enter a charge to see your monthly totals.</T>
        )
      ) : tab === 'cards' ? (
        <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'stretch', gap: 14 }}>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
            <CardBudget />
          </View>
          <View style={{ flex: wide ? 1 : undefined, gap: 10, minWidth: 0 }}>
            <Btn
              title="Add bill"
              icon="plus"
              onPress={() => router.push({ pathname: '/edit', params: { kind: 'bill', charge: '1' } })}
            />
            <CardBills />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16 }}>
          <View style={{ flex: wide ? 1 : undefined, gap: 10, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Btn style={{ flex: 1 }} title="Add bill" icon="plus" onPress={() => edit('bill')} />
              <Btn
                style={{ flex: 1 }}
                kind="secondary"
                title="Import"
                onPress={() => router.push({ pathname: '/edit', params: { kind: 'bill', paste: '1' } })}
              />
            </View>
            <Card pad={12}>
              <H2>Accounts</H2>
              <Row
                compact
                label={data.accountName ?? 'Checking'}
                sub={data.owner || undefined}
                left={<Icon name="bills" color={C.gold} size={17} />}
                amount={money(data.balance.amount)}
                onPress={() => router.push('/accounts')}
              />
              <Row
                compact
                label="Paychecks"
                left={<Icon name="savings" color={C.green} size={17} />}
                sub={data.incomes.map((i) => i.name).join(', ') || 'Add income'}
                onPress={() => router.push('/income')}
                last
              />
            </Card>
          </View>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 10 }}>
            <Card pad={12}>
              <H2 right={money(monthly) + ' / mo'}>Cash bills</H2>
              {!cash.length && <T muted>No bills yet.</T>}
              {cash.map((b, i) => {
                const loan = 'payment' in b;
                const detail = loan
                  ? b.paymentsLeft
                    ? `Loan · ${ordinal(b.dueDay)} · ${b.paymentsLeft} left`
                    : 'Loan paid off'
                  : [cadenceLabel(b.cadence), b.cadence.kind === 'once' && fmtShort(b.cadence.date), b.estimate && 'Estimate']
                      .filter(Boolean)
                      .join(' · ');
                return (
                  <View key={(loan ? 'loan' : 'bill') + b.id}>
                    <Row
                      compact
                      left={<Icon name={categoryIcon(b.category ?? (loan ? 'Loans' : undefined))} color={C.gold} size={17} />}
                      label={b.name}
                      sub={detail}
                      amount={loan ? money(b.paymentsLeft ? b.payment : 0) : money(b.amount)}
                      onPress={() => edit(loan ? 'loan' : 'bill', b.id)}
                      last={i === cash.length - 1 || !!(loan && b.totalPayments)}
                    />
                    {loan && b.totalPayments ? (
                      <Progress
                        color={C.gold}
                        pct={100 * (1 - b.paymentsLeft / b.totalPayments)}
                        label={`${b.name}: ${b.totalPayments - b.paymentsLeft} of ${b.totalPayments} payments made`}
                      />
                    ) : null}
                  </View>
                );
              })}
            </Card>
            {nextOff ? (
              <Card pad={12}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View>
                    <T muted size={13}>
                      Next loan payoff
                    </T>
                    <T size={14} weight="medium">{`${nextOff.name} ends ${fmtMonthYear(loanEndDate(nextOff, todayISO))}`}</T>
                  </View>
                  <T size={14} weight="semibold" color={C.green}>{`+${money(nextOff.payment)}/mo`}</T>
                </View>
              </Card>
            ) : null}
          </View>
        </View>
      )}
    </Screen>
  );
}
