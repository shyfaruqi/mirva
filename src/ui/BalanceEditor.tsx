import { useState } from 'react';
import { setBalance } from '../core/actions';
import { validMoney } from '../core/money';
import { useStore } from '../state/store';
import { Btn, Card, Field } from './kit';
import { parseMoney } from './theme';

export function BalanceEditor({ close }: { close: () => void }) {
  const { data, update } = useStore();
  const [text, setText] = useState(data.balance.amount ? String(data.balance.amount) : '');
  return (
    <Card style={{ gap: 12 }}>
      <Field
        label={(data.settings.accountType ?? 'Checking') + ' balance'}
        currency="signed"
        value={text}
        onChangeText={setText}
        keyboard="decimal-pad"
        big
        placeholder="0.00"
        autoFocus
      />
      <Btn
        title="Save balance"
        disabled={!validMoney(text, true)}
        onPress={() => {
          if (!validMoney(text, true)) return;
          update((d, t) => setBalance(d, parseMoney(text), t, []));
          close();
        }}
      />
      <Btn kind="secondary" title="Cancel" onPress={close} />
    </Card>
  );
}
