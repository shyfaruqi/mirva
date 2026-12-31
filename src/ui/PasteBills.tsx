import { router } from 'expo-router';
import { type ReactNode } from 'react';
import { TextInput, View } from 'react-native';
import { importBills, reviewBills } from '../core/billImport';
import { cadenceLabel, ordinal } from '../core/schedule';
import { useStore } from '../state/store';
import { Btn, Card, H2, Row, Screen, T } from './kit';
import { C, F, money } from './theme';

export function PasteBills({ selector, text, onChange }: { selector: ReactNode; text: string; onChange: (s: string) => void }) {
  const { data, update, todayISO } = useStore();
  const tooMany = text.length > 30000 || text.split('\n').length > 200;
  const rows = tooMany ? [] : reviewBills(text, data, todayISO);
  const count = rows.filter((r) => r.item).length;
  const skipped = rows.length - count;
  return (
    <Screen
      back="Back"
      title="Paste bills"
      footer={
        <Btn
          title={count ? `Import ${count} ${count === 1 ? 'bill' : 'bills'}` : 'Import bills'}
          disabled={!count}
          onPress={() => {
            update((d) => importBills(d, rows));
            router.back();
          }}
        />
      }
    >
      {selector}
      <T>
        Paste a name, amount and due day on each line. From Excel, copy the Bill Plan table starting with the Bill, Day and Cash
        headers. Include any card columns too.
      </T>
      <TextInput
        multiline
        accessibilityLabel="Bill list"
        value={text}
        onChangeText={onChange}
        autoCapitalize="none"
        autoCorrect={false}
        textAlignVertical="top"
        placeholder={
          'Rent $1,450 due on the 1st\nInternet, 79.99, 15, autopay\nCar loan $300 20th balance $6000 20 payments left'
        }
        placeholderTextColor={C.muted}
        style={{
          height: 162,
          padding: 14,
          borderRadius: 12,
          borderColor: C.line,
          borderWidth: 1,
          backgroundColor: C.surface,
          color: C.text,
          fontFamily: F.regular,
          fontSize: 15,
          lineHeight: 22,
        }}
      />
      <T size={13} muted>
        Defaults to monthly. Add “autopay” or “estimate”. For once, weekly, biweekly, quarterly or yearly, include YYYY-MM-DD.
      </T>
      <T size={13} muted>
        For a loan, include the balance and payments left. Add an APR like 5% if needed. Loans count as automatic monthly bills.
      </T>
      {tooMany && <T color={C.red}>Paste up to 200 lines and 30,000 characters at a time.</T>}
      {rows.some((r) => r.item && 'cardSource' in r.item && r.item.cardSource) && (
        <T color={C.gold} size={13}>
          Card charges are listed separately. Only planned card payments reduce checking. Update your cards after import.
        </T>
      )}
      {rows.length > 0 && (
        <Card>
          <H2 right={`${count} ready`}>Review</H2>
          {skipped > 0 && (
            <T color={C.gold} size={13}>{`${skipped} skipped. Edit the list above to fix these lines before importing.`}</T>
          )}
          {rows.map(({ line, source, item, issue }, i) => {
            if (!item)
              return (
                <View key={line} style={{ paddingVertical: 10, gap: 4 }}>
                  <T weight="medium" numberOfLines={2}>{`Line ${line} · ${source}`}</T>
                  <T size={13} color={C.gold}>
                    {issue}
                  </T>
                </View>
              );
            const loan = 'payment' in item;
            return (
              <Row
                key={line}
                label={item.name}
                last={i === rows.length - 1}
                sub={
                  loan
                    ? `Loan · ${ordinal(item.dueDay)} · ${item.paymentsLeft} left · ${money(item.balance)} balance · ${item.apr}% APR`
                    : [
                        item.cardSource ? 'Card · ' + item.cardSource : 'Checking',
                        cadenceLabel(item.cadence),
                        item.startDate,
                        item.autopay && 'autopay',
                        item.estimate && 'estimate',
                      ]
                        .filter(Boolean)
                        .join(' · ')
                }
                amount={money(loan ? item.payment : item.amount)}
              />
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
