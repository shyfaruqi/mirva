import type { MirvaData } from '../core/types';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { TextInput, View } from 'react-native';
import { importBills, reviewBills } from '../core/billImport';
import { cadenceLabel, ordinal } from '../core/schedule';
import { useStore } from '../state/store';
import { Btn, Card, H2, Row, Screen, T } from './kit';
import { detectTable, fields, mappingIssue, type Field, type Kind, type Mapping } from '../core/importTable';
import { formats, pickTable } from '../lib/importFile';
import { Dropdown } from './Dropdown';
import { usePalette, F, money } from './theme';

export function PasteBills({
  selector,
  text,
  onChange,
  draft,
  onImport,
}: {
  draft?: MirvaData;
  onImport?: (next: MirvaData) => void;
  selector: ReactNode;
  text: string;
  onChange: (s: string) => void;
}) {
  const C = usePalette();
  const { data, update, todayISO } = useStore();
  const [sheets, setSheets] = useState<{ name: string; text: string }[]>([]);
  const [sheet, setSheet] = useState(0);
  const [err, setErr] = useState('');
  const [manual, setManual] = useState<Mapping>();
  const [expanded, setExpanded] = useState(false);
  const [file, setFile] = useState(false);
  function select(list: typeof sheets, i: number) {
    setSheet(i);
    setManual(undefined);
    setExpanded(false);
    setFile(true);
    const lines = list[i].text.replace(/\r\n?/g, '\n').split('\n');
    const start = lines.slice(0, 30).findIndex((line) => {
      const t = detectTable(line);
      return t && t.mapping.columns.includes('name') && t.mapping.columns.includes('day');
    });
    onChange(lines.slice(Math.max(0, start)).join('\n'));
  }
  async function open() {
    setErr('');
    try {
      const list = await pickTable();
      if (!list.length) return;
      if (!list[0].text.trim()) {
        setErr('This file is empty.');
        return;
      }
      setSheets(list);
      select(list, 0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Try exporting this sheet as CSV.');
    }
  }
  const tooMany = text.length > 30000 || text.split('\n').length > 200;
  const table = tooMany ? undefined : detectTable(text, file || !!manual);
  const map = manual ?? table?.mapping;
  const issue = table?.error ?? (map && mappingIssue(map));
  const rows = tooMany || issue ? [] : reviewBills(text, draft ?? data, todayISO, map);
  const mixed = rows.some(({ item }) => item && ('changes' in item || 'fullBalance' in item));
  const count = rows.filter((r) => r.item).length;
  const skipped = rows.length - count;
  return (
    <Screen
      back={draft ? undefined : 'Back'}
      title="Import"
      footer={
        <Btn
          title={
            count
              ? `Import ${count} ${mixed ? (count === 1 ? 'item' : 'items') : count === 1 ? 'bill' : 'bills'}`
              : 'Import bills'
          }
          disabled={!count}
          onPress={() => {
            if (draft && onImport) {
              onImport(importBills(draft, rows));
              return;
            }
            update((d) => importBills(d, rows));
            router.back();
          }}
        />
      }
    >
      {selector}
      <Btn title={'Open ' + formats} kind="secondary" onPress={open} />
      {err && <T color={C.red}>{err}</T>}
      {sheets.length > 1 && (
        <Dropdown
          label="Worksheet"
          options={sheets.map((s, i) => ({ value: String(i), label: s.name }))}
          value={String(sheet)}
          onChange={(v) => select(sheets, Number(v))}
        />
      )}
      <T muted size={13}>
        Paste a table with headings or type one bill per line.
      </T>
      {map?.kind === 'card' && (!map.columns.includes('apr') || !map.columns.includes('minimum')) && (
        <T size={13} color={C.gold}>
          Missing APRs and minimums start at zero. Update them before relying on card estimates.
        </T>
      )}
      <TextInput
        multiline
        accessibilityLabel="Bill list"
        value={text}
        onChangeText={(s) => {
          if (s.split('\n')[0] !== text.split('\n')[0]) setManual(undefined);
          if (!s) setFile(false);
          onChange(s);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        textAlignVertical="top"
        placeholder={
          'Rent $1,450 due on the 1st\nInternet, 79.99, 15\nCar loan $300 20th balance $6000 20 payments left'
        }
        placeholderTextColor={C.muted}
        style={{
          height: table ? 100 : 150,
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
      {!table && (
        <T muted size={13}>
          Monthly unless specified. Use YYYY-MM-DD for other schedules.
        </T>
      )}
      {!table && !tooMany && text && detectTable(text, true) && (
        <Btn
          kind="secondary"
          title="Map columns"
          onPress={() => {
            setFile(true);
            setExpanded(true);
          }}
        />
      )}
      {table && map && !table.error && (
        <Card pad={12}>
          <Dropdown
            label="Import as"
            value={map.kind}
            options={[
              { value: 'bill', label: 'Bills' },
              { value: 'income', label: 'Paychecks' },
              { value: 'card', label: 'Credit cards' },
            ]}
            onChange={(v) => setManual({ ...map, kind: v as Kind })}
          />
          <Row
            compact
            last
            label={issue ? 'Match your columns' : expanded ? 'Close column mapping' : 'Map columns'}
            sub={map.columns
              .filter((x) => x !== 'ignore')
              .map((k) => fields[k])
              .join(' · ')}
            onPress={issue ? undefined : () => setExpanded(!expanded)}
          />
          {(expanded || issue) && (
            <>
              <Dropdown
                label="First row"
                value={map.header ? 'header' : 'data'}
                options={[
                  { value: 'header', label: 'Column names' },
                  { value: 'data', label: 'First item' },
                ]}
                onChange={(v) => setManual({ ...map, header: v === 'header' })}
              />
              {map.columns.map((field, i) => (
                <View key={i} style={{ marginTop: 8 }}>
                  <Dropdown
                    label={
                      ((map.header && table.rows[0][i]) || 'Column ' + (i + 1)) +
                      ' · ' +
                      (table.rows[map.header ? 1 : 0]?.[i] || 'blank').slice(0, 32)
                    }
                    options={Object.entries(fields).map(([value, label]) => ({ value, label }))}
                    value={field}
                    onChange={(v) =>
                      setManual({ ...map, columns: map.columns.map((c, j) => (j === i ? (v as Field) : c)) })
                    }
                  />
                </View>
              ))}
            </>
          )}
        </Card>
      )}
      {issue && <T color={C.gold}>{issue}</T>}
      {tooMany && <T color={C.red}>Paste up to 200 lines and 30,000 characters at a time.</T>}
      {rows.some((r) => r.item && 'cardSource' in r.item && r.item.cardSource) && (
        <T color={C.gold} size={13}>
          Matching card names link automatically. Assign other charges to a card in Bills after import.
        </T>
      )}
      {rows.length > 0 && (
        <Card>
          <H2 right={`${count} ready`}>Review</H2>
          {skipped > 0 && (
            <T
              color={C.gold}
              size={13}
            >{`${skipped} skipped. Edit the list above to fix these lines before importing.`}</T>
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
            if ('changes' in item)
              return (
                <Row
                  compact
                  key={line}
                  label={item.name}
                  sub={'Paycheck · ' + cadenceLabel(item.cadence)}
                  amount={money(item.amount, { sign: true })}
                />
              );
            if ('fullBalance' in item)
              return (
                <Row
                  compact
                  key={line}
                  label={item.name}
                  sub={
                    'Card · ' + ordinal(item.dueDay) + ' · ' + item.apr + '% APR · ' + money(item.minimum) + ' minimum'
                  }
                  amount={money(item.fullBalance)}
                />
              );
            const loan = 'payment' in item;
            return (
              <Row
                compact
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
