import { useState } from 'react';
import { router } from 'expo-router';
import { emptyData } from '../core/types';
import { useStore } from '../state/store';
import { Btn, Card, Field, H2, Row, Screen, T } from '../ui/kit';
import { money } from '../ui/theme';

export default function Accounts() {
  const { portfolio: p, change } = useStore();
  const [name, setName] = useState('');
  const [owner, setOwner] = useState('');
  return (
    <Screen title="Budgets" back="Back">
      <T muted>Switch budgets or create a separate plan.</T>
      <Card>
        {p.accounts.map((a, i) => (
          <Row
            key={i}
            label={(a.accountName ?? 'Checking') + (i === p.active ? ' ✓' : '')}
            sub={a.owner ?? 'Household'}
            amount={money(a.balance.amount)}
            onPress={() => {
              change((x) => ({ ...x, active: i }));
              router.replace('/');
            }}
          />
        ))}
      </Card>
      <Card>
        <H2>Savings</H2>
        {p.accounts[p.active].savings.accounts.map((a) => (
          <Row
            key={a.id}
            label={a.name}
            amount={money(a.balance)}
            onPress={() => router.push({ pathname: '/savings', params: { tab: 'saving' } })}
          />
        ))}
        <Btn
          title="Savings and goals"
          kind="secondary"
          onPress={() => router.push({ pathname: '/savings', params: { tab: 'saving' } })}
        />
      </Card>
      <Card>
        <H2>Account details</H2>
        <Field label="Account name" value={name} onChangeText={setName} placeholder="Joint checking" />
        <Field label="Owner or household" value={owner} onChangeText={setOwner} placeholder="Family" />
        <Btn
          title="Add budget"
          disabled={!name.trim()}
          onPress={() => {
            change((x) => ({
              ...x,
              active: x.accounts.length,
              accounts: [...x.accounts, { ...emptyData(), accountName: name.trim(), owner: owner || 'Household' }],
            }));
            router.replace('/');
          }}
        />
        <Btn
          kind="secondary"
          title="Rename current account"
          disabled={!name.trim()}
          onPress={() => {
            change((x) => ({
              ...x,
              accounts: x.accounts.map((a, i) =>
                i === x.active ? { ...a, accountName: name.trim(), owner: owner || a.owner } : a,
              ),
            }));
            router.back();
          }}
        />
      </Card>
    </Screen>
  );
}
