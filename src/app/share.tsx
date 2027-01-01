import { useState } from 'react';
import { Platform, Share } from 'react-native';
import { linkedCard } from '../core/cards';
import { backupJson } from '../core/exporter';
import { rollForward } from '../core/actions';
import { decode } from '../core/schema';
import { fmtDay, toISO } from '../core/dates';
import type { MirvaData } from '../core/types';
import { pickTextFile, saveFile } from '../lib/files';
import { readRevision } from '../core/household';
import { Household } from '../ui/Household';
import { useStore } from '../state/store';
import { Btn, Card, H2, Row, Screen, T } from '../ui/kit';
import { money } from '../ui/theme';
import { router } from 'expo-router';

export default function SharePlan() {
  const { data, forecast: f, change, todayISO, demo } = useStore();
  const [preview, setPreview] = useState<MirvaData>();
  const [status, setStatus] = useState('');
  const summary =
    (data.bills.some((b) => b.cardSource && !linkedCard(b, data.cards))
      ? 'Incomplete forecast · unassigned card bills. '
      : '') +
    'Mirva · ' +
    (data.reviewed && toISO(new Date(data.balance.asOf)) === todayISO ? 'Available' : 'Estimate') +
    ' ' +
    money(f.safeToUse) +
    (f.nextPayday ? ' until ' + fmtDay(f.nextPayday.date) : ' over ' + data.settings.horizonDays + ' days') +
    '. Checking ' +
    money(f.bankBalance) +
    '. Keep ' +
    money(f.keep) +
    ' for bills and buffer' +
    (f.pending ? ', plus ' + money(f.pending) + ' waiting to clear.' : '.') +
    (f.shortfall ? ' Short ' + money(f.shortfall.amount) + ' on ' + fmtDay(f.shortfall.date) + '.' : '') +
    '\nUnpaid ' +
    (f.safeUntil ? 'through ' + fmtDay(f.safeUntil) : 'in the forecast') +
    ' · ' +
    (f.keepItems
      .map((e) => e.label + ' ' + money(-e.amount) + ' (' + (e.overdue ? 'overdue' : fmtDay(e.due)) + ')')
      .join(', ') || 'None') +
    '. Balance updated ' +
    toISO(new Date(data.balance.asOf)) +
    '.';
  async function run(task: () => Promise<void>) {
    setStatus('');
    try {
      await task();
    } catch (e) {
      setStatus(
        e instanceof Error && e.name === 'AbortError'
          ? 'Cancelled.'
          : 'Could not complete that action. Check the file and access permissions.',
      );
    }
  }
  function inspect(text: string) {
    const saved = readRevision(text);
    if (saved) {
      setPreview(rollForward(saved, todayISO));
      return;
    }
    const p = decode(text);
    if (p.accounts.length !== 1) throw new Error('Choose a single plan');
    setPreview(rollForward(p.accounts[0], todayISO));
  }
  return (
    <Screen title="Share plan" back="Back">
      <Household />
      <Card>
        <H2>Summary only</H2>
        <T>{summary}</T>
        <Btn
          title={Platform.OS === 'web' ? 'Copy summary' : 'Share summary'}
          icon="share"
          onPress={() =>
            run(async () => {
              if (Platform.OS === 'web') {
                await navigator.clipboard.writeText(summary);
                setStatus('Summary copied.');
              } else await Share.share({ message: summary });
            })
          }
        />
      </Card>
      <Card>
        <H2>Send a copy</H2>
        <T muted>
          Includes the active account’s balances, commitments and full history in plain text. Share only with people you trust.
          Import a backup or an earlier household revision as a separate copy.
        </T>
        <Btn
          title="Export this plan"
          kind="secondary"
          onPress={() => run(() => saveFile('Mirva-' + todayISO + '.json', backupJson(data), 'application/json'))}
        />
        <Btn
          title="Import a copy"
          kind="secondary"
          onPress={() =>
            run(async () => {
              setPreview(undefined);
              const s = await pickTextFile();
              if (s) inspect(s);
            })
          }
        />
      </Card>
      {!!status && <T>{status}</T>}
      {preview && (
        <Card>
          <H2>Import as a separate account?</H2>
          <T>
            {(preview.accountName ?? 'Checking') +
              ' · ' +
              money(preview.balance.amount) +
              ' · ' +
              preview.bills.length +
              ' bills · ' +
              preview.payments.length +
              ' payments'}
          </T>
          <Row label="Balance" amount={money(data.balance.amount) + ' → ' + money(preview.balance.amount)} />
          <Row label="Payments" amount={data.payments.length + ' → ' + preview.payments.length} />
          <Row label="Bills" amount={data.bills.length + ' → ' + preview.bills.length} />
          <Btn
            title="Import account"
            disabled={demo}
            onPress={() => {
              change((p) => ({
                ...p,
                active: p.accounts.length,
                accounts: [
                  ...p.accounts,
                  {
                    ...preview,
                    reviewed: false,
                    settings: { ...preview.settings, notifications: false },
                    accountName: (preview.accountName ?? 'Checking') + ' (copy)',
                  },
                ],
              }));
              router.replace('/');
            }}
          />
          <Btn kind="secondary" title="Cancel" onPress={() => setPreview(undefined)} />
        </Card>
      )}
    </Screen>
  );
}
