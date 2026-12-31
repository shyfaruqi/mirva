import { upcomingChecks } from '../core/paychecks';
import { useState } from 'react';
import { setBalance, markPaid } from '../core/actions';
import { validMoney, total } from '../core/money';
import { useStore } from '../state/store';
import { Btn, Field, T, Toggle, Card, H2 } from '../ui/kit';
import { money, parseMoney } from '../ui/theme';

export function BalanceEditor({ close }: { close: () => void }) {
  const { data, forecast, update, todayISO } = useStore();
  const [text, setText] = useState(data.balance.amount ? String(data.balance.amount) : '');
  const [ids, setIds] = useState<string[]>([]);
  const pending = data.payments.filter((p) => !p.cleared);
  const due = [
    ...forecast.events.filter((e) => e.date === todayISO && e.type !== 'spending' && e.type !== 'income'),
    ...upcomingChecks(data, todayISO).filter((e) => e.date === todayISO),
  ];
  const toggle = (id: string) => setIds((old) => (old.includes(id) ? old.filter((k) => k !== id) : [...old, id]));
  const left = total(
    pending.filter((p) => !p.incoming && p.targetType !== 'income' && !ids.includes(p.id)).map((p) => p.amount),
  );
  const save = () => {
    update((d, t) => {
      for (const e of due) {
        if (e.type === 'spending' || !ids.includes(e.key)) continue;
        d = markPaid(d, {
          targetId: e.refId,
          targetType: e.type,
          dueDate: e.due,
          amount: Math.abs(e.amount),
          paidOn: t,
          cleared: true,
          label: e.label,
        });
      }
      return setBalance(d, parseMoney(text), t, ids);
    });
    close();
  };
  return (
    <Card>
      <Field
        label="Checking balance"
        value={text}
        onChangeText={setText}
        keyboard="decimal-pad"
        big
        placeholder="$0"
        autoFocus
      />
      <T muted>Select only the items already included in this bank balance. Leave pending payments unchecked.</T>
      {pending.length > 0 && (
        <Card>
          <H2>Included in this balance?</H2>
          {pending.map((p) => (
            <Toggle
              key={p.id}
              label={p.label ?? p.targetId}
              sub={p.paidOn + ' · ' + money(p.amount)}
              value={ids.includes(p.id)}
              onChange={() => toggle(p.id)}
            />
          ))}
        </Card>
      )}
      {due.length > 0 && (
        <Card>
          <H2>Bills and incoming pay already included?</H2>
          {due.map((e) => (
            <Toggle
              key={e.key}
              label={e.label}
              sub={e.due + ' · ' + money(e.amount, { sign: true })}
              value={ids.includes(e.key)}
              onChange={() => toggle(e.key)}
            />
          ))}
        </Card>
      )}
      <T weight="semibold">{'After pending debits · ' + money(total([parseMoney(text), -left]))}</T>
      <Btn title="Save balance" onPress={save} disabled={!validMoney(text, true)} />
      <Btn kind="secondary" title="Cancel" onPress={close} />
    </Card>
  );
}
