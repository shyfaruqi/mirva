import { router } from 'expo-router';
import { useState } from 'react';
import { Dropdown } from './Dropdown';
import { Icon } from './icons';
import { Pressable, View } from 'react-native';
import { ActualField } from './MonthlyBudget';
import { chargesFor, cardBudget, linkedCard } from '../core/cards';
import { fmtShort } from '../core/dates';
import { nextDueDate } from '../core/forecast';
import { total } from '../core/money';
import { useStore } from '../state/store';
import { Card, H2, Pill, Row, T } from './kit';
import { CheckOff, PaymentEntry } from './CheckOff';
import { money, C } from './theme';

export function CardBudget({ compact = false }: { compact?: boolean }) {
  const { data, forecast: f, todayISO, update } = useStore();
  const [expanded, setExpanded] = useState<string>();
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
          {unlinked.length} {unlinked.length === 1 ? 'bill needs' : 'bills need'} a card.
        </T>
      )}
      {!cards.length && !compact && <T muted>No cards yet.</T>}
      {!!cards.length && (
        <>
          <View style={{ flexDirection: 'row', gap: 10, marginVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <T muted size={13}>
                Owed now
              </T>
              <T size={18} weight="bold">
                {money(owed)}
              </T>
            </View>
            <View style={{ flex: 1 }}>
              <T muted size={13}>
                Est. {fmtShort(end)}
              </T>
              <T size={18} weight="bold" color={projected > owed ? C.red : C.green}>
                {money(projected)}
              </T>
            </View>
          </View>
          <T size={14} weight="semibold">
            Available for cards · {money(budget.available)}
          </T>
          <T size={13} muted>
            {money(beforePay)} planned {f.nextPayday ? 'before ' + fmtShort(f.nextPayday.date) : 'through ' + fmtShort(end)}.
          </T>
          {extra > 0 && (
            <T size={14} color={C.gold}>
              Extra available · {money(extra)} for {cards.find((r) => r.extra)?.card.name} first
            </T>
          )}
          {!compact && (
            <>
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
                  <View key={c.id} style={{ gap: 6, borderTopWidth: 1, borderColor: C.line, marginTop: 6, paddingTop: 2 }}>
                    <Row
                      compact
                      label={c.name}
                      sub={
                        c.active
                          ? (next?.overdue ? 'Overdue · ' : '') +
                            money(planned) +
                            ' on ' +
                            fmtShort(due) +
                            ' · ' +
                            apr +
                            '% APR'
                          : 'Paused'
                      }
                      amount={money(c.fullBalance)}
                      accessibilityLabel={c.name + ' payment details'}
                      right={<Icon name={expanded === c.id ? 'down' : 'chevron'} color={C.muted} size={18} />}
                      onPress={() => setExpanded(expanded === c.id ? undefined : c.id)}
                      last
                    />
                    {expanded === c.id && (
                      <>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => open(c.id)}
                          style={{ alignSelf: 'flex-start', paddingVertical: 6 }}
                        >
                          <T color={C.gold} weight="semibold">
                            Edit card
                          </T>
                        </Pressable>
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
                            {!!(pending || cleared) && (
                              <T color={pending ? C.gold : C.muted} size={13}>
                                {[cleared ? money(cleared) + ' paid' : '', pending ? money(pending) + ' pending' : '']
                                  .filter(Boolean)
                                  .join(' · ')}
                              </T>
                            )}
                            {next && planned <= c.fullBalance && (
                              <Row
                                compact
                                label={money(planned) + ' in balance'}

                                left={<CheckOff event={next} />}
                                last
                              />
                            )}
                            {c.fullBalance > 0 && (
                              <PaymentEntry key={event.key} event={event} limit={c.fullBalance} initial={suggested} />
                            )}
                          </>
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
                    compact
                    label={b.name}
                    amount={money(b.amount)}
                    sub={linked?.name ?? b.cardSource}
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
                  {!linked && data.cards.length > 0 && (
                    <Dropdown
                      label={'Card for ' + b.name}
                      value=""
                      options={[
                        { value: '', label: 'Choose a card' },
                        ...data.cards.map((c) => ({ value: c.id, label: c.name, icon: 'bills' })),
                      ]}
                      onChange={(id) => {
                        const c = data.cards.find((card) => card.id === id);
                        if (c)
                          update((d) => ({
                            ...d,
                            bills: d.bills.map((x) => (x.id === b.id ? { ...x, cardId: c.id, cardSource: c.name } : x)),
                          }));
                      }}
                    />
                  )}
                </View>
              );
            })}
        </View>
      )}
    </Card>
  );
}
