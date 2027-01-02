import { router } from 'expo-router';
import { useState } from 'react';
import { CardForecast } from './CardForecast';
import { cadenceLabel } from '../core/schedule';
import { Dropdown, categoryIcon } from './Dropdown';
import { Icon } from './icons';
import { Pressable, View } from 'react-native';
import { ActualField } from './MonthlyBudget';
import { chargesFor, cardBudget, linkedCard } from '../core/cards';
import { fmtShort } from '../core/dates';
import { nextDueDate } from '../core/forecast';
import { total } from '../core/money';
import { useStore } from '../state/store';
import { Btn, Card, H2, Pill, Row, T, useWide } from './kit';
import { CheckOff, PaymentEntry } from './CheckOff';
import { money, C } from './theme';

export function CreditCards() {
  const { data, viewOnly } = useStore();
  const wide = useWide();
  const [choice, setChoice] = useState('all');
  const [expanded, setExpanded] = useState<string>();
  const selected = data.cards.find((c) => 'card:' + c.id === choice);
  const filter = selected || choice === 'unassigned' ? choice : 'all';
  function expand(id?: string) {
    setExpanded(id);
    setChoice(id ? 'card:' + id : 'all');
  }
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14 }}>
      <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>
        <CardBudget expanded={expanded} setExpanded={expand} />
      </View>
      <View style={{ flex: wide ? 1 : undefined, gap: 10, minWidth: 0 }}>
        <Dropdown
          label="Filter transactions"
          value={filter}
          onChange={(v) => {
            setChoice(v);
            if (v !== 'card:' + expanded) setExpanded(undefined);
          }}
          options={[
            { value: 'all', label: 'All cards' },
            ...data.cards.map((c) => ({ value: 'card:' + c.id, label: c.name })),
            { value: 'unassigned', label: 'Unassigned' },
          ]}
        />
        {!viewOnly && (
          <Btn
            title="Add bill"
            icon="plus"
            onPress={() =>
              router.push({
                pathname: '/edit',
                params: { kind: 'bill', charge: '1', card: selected?.id ?? (filter === 'unassigned' ? '' : undefined) },
              })
            }
          />
        )}
        <CardBills key={filter} filter={filter} />
      </View>
    </View>
  );
}
function CardBudget({ expanded, setExpanded }: { expanded?: string; setExpanded: (id?: string) => void }) {
  const { data, forecast: f, todayISO } = useStore();
  const budget = cardBudget(data, f);
  const { cards, unlinked, owed, projected, end, beforePay, extra } = budget;
  const open = (id?: string) => router.push({ pathname: '/edit', params: { kind: 'card', id } });
  return (
    <Card>
      <H2 right={<Pill title="Add card" onPress={() => open()} />}>Credit cards</H2>
      {unlinked.length > 0 && (
        <T color={C.gold}>
          {unlinked.length} {unlinked.length === 1 ? 'bill needs' : 'bills need'} a card.
        </T>
      )}
      {!cards.length && <T muted>No cards yet.</T>}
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
          <>
            {cards.map(({ card: c, apr, next, extra: more }) => {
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
                        ? (next?.overdue ? 'Overdue · ' : '') + money(planned) + ' on ' + fmtShort(due) + ' · ' + apr + '% APR'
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
                      <CardForecast card={c} />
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
        </>
      )}
    </Card>
  );
}
function CardBills({ filter }: { filter: string }) {
  const { data, todayISO, update, forecast, viewOnly } = useStore();
  const [editing, setEditing] = useState<string>();
  const end = forecast.daily[forecast.daily.length - 1].date;
  const bills = data.bills.filter((b) => {
    if (!b.cardSource) return false;
    const card = linkedCard(b, data.cards);
    return filter === 'all' || (card ? 'card:' + card.id : 'unassigned') === filter;
  });
  return (
    <Card pad={12}>
      <H2 right={String(bills.length)}>Bills charged to cards</H2>
      {!bills.length && (
        <T muted>
          {filter === 'unassigned'
            ? 'No unassigned charges.'
            : filter === 'all'
              ? 'No bills charged to cards yet.'
              : 'No bills on this card yet.'}
        </T>
      )}
      {bills.length > 0 && (
        <View style={{ gap: 10, marginTop: 8 }}>
          {bills
            .sort(
              (a, b) =>
                (a.cadence.kind === 'monthly' ? a.cadence.day : 32) - (b.cadence.kind === 'monthly' ? b.cadence.day : 32),
            )
            .map((b) => {
              const linked = linkedCard(b, data.cards);
              const dates = linked
                ? chargesFor(data, linked, todayISO.slice(0, 8) + '01', end).filter((x) => x.id === b.id)
                : [];
              const thisMonth = dates.filter((x) => x.date.slice(0, 7) === todayISO.slice(0, 7));
              return (
                <View key={b.id} style={{ gap: 4, borderBottomColor: C.line, borderBottomWidth: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Row
                        compact
                        label={b.name}
                        left={<Icon name={categoryIcon(b.category)} color={C.gold} size={17} />}
                        sub={[linked?.name ?? b.cardSource, cadenceLabel(b.cadence), b.estimate && 'Estimate']
                          .filter(Boolean)
                          .join(' · ')}
                        onPress={() => router.push({ pathname: '/edit', params: { kind: 'bill', id: b.id } })}
                        last
                      />
                    </View>
                    <Pressable
                      disabled={!dates.length || viewOnly}
                      accessibilityRole="button"
                      accessibilityLabel={'Change charge for ' + b.name}
                      onPress={() => setEditing(editing === b.id ? undefined : b.id)}
                      style={{ minHeight: 44, justifyContent: 'center' }}
                    >
                      <T size={13} color={C.debit} weight="semibold">
                        {money((thisMonth[0] ?? dates[0])?.amount ?? b.amount)}
                      </T>
                    </Pressable>
                  </View>
                  {editing === b.id &&
                    (thisMonth.length ? thisMonth : dates.slice(0, 1)).map((x) => (
                      <ActualField
                        key={x.due}
                        cardId={linked?.id}
                        inline={thisMonth.length <= 1}
                        close={() => setEditing(undefined)}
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
                  {!linked && !viewOnly && data.cards.length > 0 && (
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
