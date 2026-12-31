import { router } from 'expo-router';
import { View } from 'react-native';
import { total } from '../../core/money';
import { loanEndDate } from '../../core/advice';
import { fmtMonthYear, fmtShort } from '../../core/dates';
import { CardBudget } from '../../ui/CardBudget';
import { cadenceLabel, ordinal } from '../../core/schedule';
import { useStore } from '../../state/store';
import { Btn, Card, H2, Progress, Row, Screen, T } from '../../ui/kit';
import { C, money } from '../../ui/theme';

const edit = (kind: string, id?: string) => router.push({ pathname: '/edit', params: id ? { kind, id } : { kind } });

export default function Bills() {
  const { data, todayISO } = useStore();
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
    <Screen title="Bills & income">
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Btn style={{ flex: 1 }} title="Add bill" icon="plus" onPress={() => edit('bill')} />
        <Btn
          style={{ flex: 1 }}
          kind="secondary"
          title="Paste bills"
          onPress={() => router.push({ pathname: '/edit', params: { kind: 'bill', paste: '1' } })}
        />
      </View>
      <Card>
        <H2>Checking and income</H2>
        <Row
          label={data.accountName ?? 'Checking'}
          sub={(data.owner ?? 'Household') + ' · Accounts and transfers'}
          amount={money(data.balance.amount)}
          onPress={() => router.push('/accounts')}
        />
        <Row
          label="Paychecks"
          sub={data.incomes.map((i) => i.name).join(', ') || 'Add income and pay changes'}
          onPress={() => router.push('/income')}
          last
        />
      </Card>
      <CardBudget />
      <Card pad={14}>
        <H2 right={money(monthly) + ' / mo'}>Cash bills</H2>
        <T muted size={13}>
          Monthly bills and loan payments from checking. Select a row to edit it.
        </T>
        {!cash.length && <T style={{ marginTop: 12 }}>Add rent, utilities or a loan, or paste a list from your spreadsheet.</T>}
        {cash.map((b, i) => {
          const loan = 'payment' in b;
          const detail = loan
            ? b.paymentsLeft
              ? `Loan · ${ordinal(b.dueDay)} · ${b.paymentsLeft} left · ${money(b.balance)} owed · ${b.apr}% APR`
              : 'Loan paid off'
            : [
                b.category,
                cadenceLabel(b.cadence),
                b.cadence.kind === 'once' && fmtShort(b.cadence.date),
                b.autopay && 'autopay',
                b.estimate && 'estimate',
              ]
                .filter(Boolean)
                .join(' · ');
          return (
            <View key={(loan ? 'loan' : 'bill') + b.id}>
              <Row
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
        <Card pad={14}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <T muted size={13}>
                Next loan payoff
              </T>
              <T weight="medium">{`${nextOff.name} ends ${fmtMonthYear(loanEndDate(nextOff, todayISO))}`}</T>
            </View>
            <T weight="semibold" color={C.green}>{`+${money(nextOff.payment)}/mo`}</T>
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}
