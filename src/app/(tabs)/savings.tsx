import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { useStore } from '../../state/store';
import { standalone } from '../../core/goals';
import { incomeAmountOn } from '../../core/forecast';
import { cadenceLabel } from '../../core/schedule';
import { Goals } from '../../ui/Goals';
import { Landscape } from '../../ui/Landscape';
import { InlineBalance } from '../../ui/InlineBalance';
import { CashForecast } from '../../ui/CashForecast';
import { CreditCards } from '../../ui/CardBudget';
import { Card, Screen, Segmented, Row, Pill, H2, useWide } from '../../ui/kit';
import { usePalette, money } from '../../ui/theme';

export default function Accounts() {
  const C = usePalette();
  const { data, portfolio, todayISO, viewOnly } = useStore();
  const wide = useWide();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const only = standalone(data);
  const value = tab ?? (only ? 'saving' : 'checking');
  return (
    <Screen maxWidth={1100}>
      <Landscape compact title="Accounts" label={data.owner || data.accountName || 'Household'} />
      <Segmented
        value={value}
        onChange={(v) => router.setParams({ tab: v })}
        options={[
          { label: only ? 'Income' : 'Checking', value: 'checking' },
          { label: 'Savings', value: 'saving' },
          { label: 'Credit cards', value: 'cards' },
        ]}
      />
      {value === 'saving' ? (
        <Goals key={portfolio.active} />
      ) : value === 'cards' ? (
        <CreditCards key={portfolio.active} />
      ) : (
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 18 }}>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 14 }}>
            <InlineBalance key={portfolio.active} savings={only} />
            <Card>
              <Row label="Minimum balance" amount={money(data.settings.safetyFloor)} compact />
              <Row label="Low balance warning" amount={money(data.settings.warning ?? 0)} compact last />
              <Pill
                title="Change thresholds"
                onPress={() => router.push({ pathname: '/settings', params: { section: 'Budget rules' } })}
              />
            </Card>
            <CashForecast />
          </View>
          <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 10 }}>
            <H2
              right={
                !viewOnly && (
                  <Pill
                    title="+ Add income"
                    onPress={() => router.push({ pathname: '/edit', params: { kind: 'income' } })}
                  />
                )
              }
            >
              Paychecks
            </H2>
            {data.incomes.map((i) => (
              <Row
                compact
                key={i.id}
                label={i.name}
                sub={cadenceLabel(i.cadence)}
                amount={money(incomeAmountOn(i, todayISO), { sign: true })}
                amountColor={C.green}
                onPress={
                  viewOnly ? undefined : () => router.push({ pathname: '/edit', params: { kind: 'income', id: i.id } })
                }
              />
            ))}
            <Pill title="Pay changes" onPress={() => router.push('/income')} />
            <Pill title="Manage budgets" onPress={() => router.push('/accounts')} />
          </View>
        </View>
      )}
    </Screen>
  );
}
