import { router } from 'expo-router';
import { View } from 'react-native';
import { ActualField } from './MonthlyBudget';
import { chargesFor, cardBudget, linkedCard } from '../core/cards';
import { fmtShort } from '../core/dates';
import { nextDueDate } from '../core/forecast';
import { total } from '../core/money';
import { useStore } from '../state/store';
import { Card, H2, Pill, Row, T } from './kit';
import { CheckOff, PaymentEntry, UndoCheck } from './CheckOff';
import { money, C } from './theme';

export function CardBudget({ compact = false }: { compact?: boolean }) {
  const { data, forecast: f, todayISO, update } = useStore();
  const budget = cardBudget(data, f);
  const { cards, unlinked, owed, projected, end, beforePay, extra } = budget;
  const open = (id?: string) => router.push({ pathname: '/edit', params: { kind: 'card', id } });
  if (compact && !cards.length && !unlinked.length) return null;
  return (
    <Card>
      <H2
        right={
          compact ? (
            <Pill title="Details" onPress={() => router.push('/bills')} />
          ) : (
            <Pill title="Add card" onPress={() => open()} />
          )
        }
      >
        Credit cards
      </H2>
      {unlinked.length > 0 && (
        <T color={C.gold}>
          {unlinked.length} {unlinked.length === 1 ? 'bill needs' : 'bills need'} a card. These charges are missing from your
          forecast.
        </T>
      )}
      {!cards.length && !compact && <T muted>Add a card to plan its payment. Choose which bills go on it below.</T>}
      {!!cards.length && (
        <>
          <View style={{ flexDirection: 'row', gap: 10, marginVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <T muted size={13}>
                Owed now
              </T>
              <T size={21} weight="bold">
                {money(owed)}
              </T>
            </View>
            <View style={{ flex: 1 }}>
              <T muted size={13}>
                Est. {fmtShort(end)}
              </T>
              <T size={21} weight="bold" color={projected > owed ? C.red : C.green}>
                {money(projected)}
              </T>
            </View>
          </View>
          <T weight="semibold">Available for cards · {money(budget.available)}</T>
          <T>
            {money(beforePay)} planned {f.nextPayday ? 'before ' + fmtShort(f.nextPayday.date) : 'through ' + fmtShort(end)}.
          </T>
          {extra > 0 ? (
            <T color={C.gold}>
              {money(extra)} more could go toward cards from your spending money. {cards.find((r) => r.extra)?.card.name} first.
            </T>
          ) : (
            <T muted size={13}>
              Extra payments use available spending money after bills and your buffer.
            </T>
          )}
          {!compact && (
            <>
              <T muted size={13}>
                Highest current APR first. Estimates include linked charges, planned payments and monthly interest on unpaid
                statements. Update balances when statements arrive.
              </T>
              <UndoCheck />
              {cards.map(({ card: c, projection: p, apr, next, extra: more }) => {
                const due = next?.due ?? nextDueDate(c.dueDay, todayISO);
                const recent = data.payments.filter(
                  (x) => x.targetType === 'card' && x.targetId === c.id && (x.dueDate === due || !x.cleared),
                );
                const pending = total(recent.filter((x) => !x.cleared).map((x) => x.amount));
                const cleared = total(recent.filter((x) => x.cleared).map((x) => x.amount));
                const planned = next ? -next.amount : 0;
                const suggested = Math.min(c.fullBalance, total([planned, more]));
                const event = next ?? {
                  key: 'card:' + c.id + ':' + due,
                  type: 'card' as const,
                  refId: c.id,
                  due,
                  date: due,
                  label: c.name,
                  amount: 0,
                  estimate: false,
                  sub: 'Card',
                  balanceAfter: 0,
                  overdue: false,
                  autopay: false,
                };
                return (
                  <View key={c.id} style={{ gap: 6, borderTopWidth: 1, borderColor: C.line, marginTop: 12, paddingTop: 8 }}>
                    <Row
                      label={c.name}
                      sub={
                        c.active ? (next?.overdue ? 'Overdue · ' : 'Due ') + fmtShort(due) + ' · ' + apr + '% APR' : 'Paused'
                      }
                      amount={money(c.fullBalance)}
                      onPress={() => open(c.id)}
                      last
                    />
                    <T muted size={13}>
                      {money(total(p.charges.map((x) => x.amount)))} in charges · {money(p.interest)} est. interest ·{' '}
                      {money(p.balance)} left by {fmtShort(end)}
                    </T>
                    {c.active && (
                      <>
                        <T>
                          Minimum {money(c.minimum)} · Planned {money(planned)}
                        </T>
                        {more > 0 && (
                          <T color={C.gold}>
                            Suggested {money(suggested)} including {money(more)} extra
                          </T>
                        )}
                        <T color={pending ? C.gold : C.muted} size={13}>
                          Sent {money(pending)} awaiting bank · Cleared {money(cleared)}
                        </T>
                        {next && planned <= c.fullBalance && (
                          <Row
                            label={'Mark ' + money(planned) + ' paid'}
                            sub="Check when included in your balance"
                            left={<CheckOff event={next} />}
                            last
                          />
                        )}
                        {c.fullBalance > 0 && (
                          <PaymentEntry key={event.key} event={event} limit={c.fullBalance} initial={suggested} />
                        )}
                      </>
                    )}
                  </View>
                );
              })}
            </>
          )}
        </>
      )}
      {!compact && data.bills.some((b) => b.cardSource) && (
        <View style={{ gap: 10, marginTop: 12 }}>
          <H2>Bills charged to cards</H2>
          <T muted size={13}>
            Choose the card for each bill. Only the card payment comes from checking.
          </T>
          {data.bills
            .filter((b) => b.cardSource)
            .map((b) => {
              const linked = linkedCard(b, data.cards);
              const dates = linked
                ? chargesFor(data, linked, todayISO.slice(0, 8) + '01', end).filter((x) => x.id === b.id)
                : [];
              const thisMonth = dates.filter((x) => x.date.slice(0, 7) === todayISO.slice(0, 7));
              return (
                <View key={b.id} style={{ gap: 4 }}>
                  <Row
                    label={b.name}
                    amount={money(b.amount)}
                    sub={linked?.name ?? 'Choose a card · ' + b.cardSource}
                    onPress={() => router.push({ pathname: '/edit', params: { kind: 'bill', id: b.id } })}
                    last
                  />
                  {(thisMonth.length ? thisMonth : dates.slice(0, 1)).map((x) => (
                    <ActualField
                      key={x.due}
                      cardId={linked?.id}
                      item={{
                        key: 'charge:' + b.id + ':' + x.due,
                        label: b.name,
                        group: 'expense',
                        category: b.category || 'Other',
                        date: x.date,
                        amount: x.amount,
                        budget: b.amount,
                      }}
                    />
                  ))}
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {data.cards.map((c) => (
                      <Pill
                        key={c.id}
                        title={c.name}
                        on={linked?.id === c.id}
                        onPress={() =>
                          update((d) => ({
                            ...d,
                            bills: d.bills.map((x) => (x.id === b.id ? { ...x, cardId: c.id, cardSource: c.name } : x)),
                          }))
                        }
                      />
                    ))}
                  </View>
                </View>
              );
            })}
        </View>
      )}
    </Card>
  );
}
