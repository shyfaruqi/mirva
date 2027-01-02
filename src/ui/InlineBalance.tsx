import { useState } from 'react';
import { View, Pressable } from 'react-native';
import { newId, setBalance } from '../core/actions';
import { validMoney } from '../core/money';
import { standalone } from '../core/goals';
import { useStore } from '../state/store';
import { Field, Pill, T } from './kit';
import { usePalette, money, parseMoney } from './theme';

export function InlineBalance({ savings = false, id }: { savings?: boolean; id?: string }) {
  const C = usePalette();
  const { data, update, viewOnly } = useStore();
  const [entry, set] = useState<string>();
  const bank = !savings || (!id && standalone(data));
  const account = data.savings.accounts.find((a) => a.id === id);
  const amount = bank ? data.balance.amount : (account?.balance ?? 0);
  const name = bank ? data.accountName || (savings ? 'Savings' : 'Checking') : account?.name || 'Savings';
  function save() {
    if (!entry || !validMoney(entry, bank && !savings)) return;
    const balance = parseMoney(entry);
    update((d, t) =>
      bank
        ? setBalance(d, balance, t, [])
        : {
            ...d,
            savings: {
              ...d.savings,
              accounts: id
                ? d.savings.accounts.map((a) => (a.id === id ? { ...a, balance } : a))
                : [...d.savings.accounts, { name, id: newId('s'), balance, apr: 0 }],
            },
          },
    );
    set(undefined);
  }
  return entry === undefined ? (
    <Pressable
      disabled={viewOnly}
      accessibilityRole="button"
      accessibilityLabel={'Update ' + name + ' balance'}
      onPress={() => set(String(amount))}
      style={{ minHeight: 54, justifyContent: 'center' }}
    >
      <T muted size={13}>
        {name}
      </T>
      <T size={26} weight="semibold">
        {money(amount)}
        {!viewOnly && (
          <T color={C.gold} size={16}>
            {' '}
            ✎
          </T>
        )}
      </T>
    </Pressable>
  ) : (
    <View style={{ gap: 6 }}>
      <Field
        label={name + ' balance'}
        currency={bank && !savings ? 'signed' : 'positive'}
        keyboard="decimal-pad"
        autoFocus
        value={entry}
        onChangeText={set}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {validMoney(entry, bank && !savings) && <Pill title="Save balance" onPress={save} />}
        <Pill title="Cancel" onPress={() => set(undefined)} />
      </View>
    </View>
  );
}
