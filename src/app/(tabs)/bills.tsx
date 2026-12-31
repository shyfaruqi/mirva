import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { total } from '../../core/money';
import { loanEndDate } from '../../core/advice';
import { fmtMonthYear, fmtShort } from '../../core/dates';
import { nextDueDate, plannedCardPayment } from '../../core/forecast';
import { cadenceLabel, ordinal } from '../../core/schedule';
import { useStore } from '../../state/store';
import { Btn, Card, Chip, H2, Progress, Row, Screen, T } from '../../ui/kit';
import { C, money } from '../../ui/theme';

const edit = (kind: string, id?: string) => router.push({ pathname: '/edit', params: id ? { kind, id } : { kind } });

function AddLink({ kind, label }: { kind: string; label: string }) {
  return (
    <Pressable onPress={() => edit(kind)} accessibilityRole="button" hitSlop={8}>
      <T size={13} weight="semibold" color={C.gold}>
        {label}
      </T>
    </Pressable>
  );
}

export default function Bills() {
  const { data, todayISO } = useStore();
  const charges = data.bills.filter((b) => b.cardSource);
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
      {charges.length > 0 && (
        <Card>
          <H2>Paid by card</H2>
          <T size={13} muted>
            These charges don’t come out of checking directly. Update the card balances below to include them in your payments.
          </T>
          {charges.map((b, i) => (
            <Row
              key={b.id}
              label={b.name}
              sub={b.cardSource + ' · ' + cadenceLabel(b.cadence)}
              amount={money(b.amount)}
              last={i === charges.length - 1}
              onPress={() => edit('bill', b.id)}
            />
          ))}
        </Card>
      )}

      <Card pad={14}>
        <H2 right={<AddLink kind="card" label="Add card" />}>Credit cards</H2>
        {data.cards.length === 0 ? (
          <T muted size={13} style={{ paddingVertical: 8 }}>
            Add cards to plan payments and see interest costs.
          </T>
        ) : null}
        {data.cards.map((c, i) => {
          const promo = c.promoUntil && todayISO <= c.promoUntil;
          const due = nextDueDate(c.dueDay, todayISO);
          return (
            <View
              key={c.id}
              style={[
                { paddingVertical: 10, gap: 4 },
                i < data.cards.length - 1 && { borderBottomWidth: 1, borderBottomColor: C.line },
              ]}
            >
              <Pressable
                onPress={() => edit('card', c.id)}
                accessibilityRole="button"
                accessibilityLabel={`${c.name}, full balance ${money(c.fullBalance)}. Edit.`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <T weight="medium">{c.name}</T>
                    {promo ? (
                      <Chip text={`${c.promoApr ?? 0}% until ${fmtMonthYear(c.promoUntil!)}`} gold />
                    ) : (
                      <Chip text={`${c.apr}% APR`} />
                    )}
                    {!c.active ? <Chip text="Paused" /> : null}
                  </View>
                  <T
                    muted
                    size={13}
                  >{`Statement ${money(c.statementBalance)} · min ${money(c.minimum)} · due ${fmtShort(due)}`}</T>
                  <T
                    muted
                    size={13}
                  >{`Plan: ${c.plan === 'statement' ? 'pay the statement' : c.plan === 'full' ? 'pay it all' : c.plan === 'minimum' ? 'minimum' : money(plannedCardPayment(c))}`}</T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T weight="semibold">{money(c.fullBalance)}</T>
                  <T muted size={11}>
                    full balance
                  </T>
                </View>
              </Pressable>
              <Pressable
                onPress={() => router.push({ pathname: '/card-payment', params: { id: c.id } })}
                accessibilityRole="button"
                accessibilityLabel={`Record a ${c.name} payment`}
                style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}
              >
                <T size={13} weight="semibold" color={C.gold}>
                  Record payment
                </T>
              </Pressable>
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
