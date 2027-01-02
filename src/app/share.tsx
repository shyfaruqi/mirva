import { useState } from 'react';
import { Landscape } from '../ui/Landscape';

import { View, Platform, Pressable, Share } from 'react-native';
import { folderInvitation } from '../core/folderInvite';
import { backupJson } from '../core/exporter';
import { rollForward } from '../core/actions';
import { decode } from '../core/schema';
import type { MirvaData } from '../core/types';
import { pickTextFile, saveFile } from '../lib/files';
import { readRevision } from '../core/household';
import { DriveHouse } from '../ui/DriveHouse';
import { Household } from '../ui/Household';
import { useStore } from '../state/store';
import { useWide, Btn, Card, Field, H2, Row, Screen, T } from '../ui/kit';
import { Icon } from '../ui/icons';
import { usePalette, money } from '../ui/theme';
import { useLocalSearchParams, router } from 'expo-router';

export default function SharePlan() {
  const wide = useWide();
  const C = usePalette();
  const params = useLocalSearchParams();
  const [copies, setCopies] = useState(params.copies === '1');
  const { data, household, change, todayISO, demo, portfolio } = useStore();
  const [preview, setPreview] = useState<MirvaData>();
  const [status, setStatus] = useState('');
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
    <Screen maxWidth={1024} back="Back">
      <Landscape title="Share" label="Household" />
      <Household key={portfolio.active + ':' + (household.link?.root ?? 'new')} />
      <DriveHouse key={household.link?.root ?? 'new'} />
      {household.link && !household.link.cloud && !demo && (
        <InviteFolder key={household.link.root} folder={household.link.folder} />
      )}
      <Card pad={20}>
        <H2>Your budgets</H2>
        {portfolio.accounts.map((a, i) => (
          <Row
            key={i}
            label={
              (a.owner ? a.owner + ' · ' : '') + (a.accountName ?? 'Checking') + (portfolio.active === i ? ' ✓' : '')
            }
            sub={household.link?.account === i ? 'Shared' : 'On this device'}
            onPress={() => {
              change((p) => ({ ...p, active: i }));
              router.replace('/');
            }}
          />
        ))}
        <View
          style={{ flexDirection: 'row', gap: wide ? 24 : 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 4 }}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/accounts')}
            style={{ minHeight: 42, justifyContent: 'center' }}
          >
            <T size={13} weight="medium" color={C.gold}>
              Manage accounts
            </T>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: copies }}
            onPress={() => {
              setCopies(!copies);
              setPreview(undefined);
              setStatus('');
            }}
            style={{ minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 5 }}
          >
            <T size={13} weight="medium" color={C.gold}>
              Import or export a copy
            </T>
            <View style={{ transform: [{ rotate: copies ? '180deg' : '0deg' }] }}>
              <Icon name="down" size={14} color={C.gold} />
            </View>
          </Pressable>
        </View>
        {copies && (
          <View style={{ gap: 12, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 14 }}>
            <T muted size={13}>
              Import opens a separate budget. Export saves a readable file with this budget’s balances, bills and
              history. Copies don’t sync.
            </T>
            <View style={{ flexDirection: wide ? 'row' : 'column', gap: 10 }}>
              <Btn
                style={wide ? { flex: 1 } : undefined}
                title="Export this plan"
                kind="secondary"
                onPress={() => run(() => saveFile('Mirva-' + todayISO + '.json', backupJson(data), 'application/json'))}
              />
              <Btn
                style={wide ? { flex: 1 } : undefined}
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
            </View>
          </View>
        )}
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
                    reviewed: true,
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
function InviteFolder({ folder }: { folder: string }) {
  const [link, setLink] = useState('');
  const [status, setStatus] = useState('');
  const message = folderInvitation(link);
  const web = Platform.OS === 'web';
  const share = !web || typeof navigator.share === 'function';
  async function send(copy: boolean) {
    setStatus('');
    if (!message) return;
    try {
      if (copy) {
        await navigator.clipboard.writeText(message);
        setStatus('Invitation copied.');
      } else if (web) await navigator.share({ title: 'Mirva household', text: message });
      else await Share.share(Platform.OS === 'ios' ? { url: link.trim() } : { message: link.trim() });
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError'))
        setStatus('Could not share this link. Check your device permissions.');
    }
  }
  return (
    <Card style={{ gap: 12 }}>
      <H2>Send a folder link</H2>
      <T>Already have a sharing link for “{folder}”? Paste it here.</T>
      <Field
        label="Folder link"
        value={link}
        onChangeText={(s) => {
          setLink(s);
          setStatus('');
        }}
        placeholder="https://…"
      />
      {!!link && !message && <T muted>Paste the full HTTPS sharing link, not a local file path.</T>}
      <T muted size={13}>
        Anyone with folder access can see your budget. Check the link permissions before sending.
      </T>
      {share && <Btn title="Share folder link" disabled={!message} icon="share" onPress={() => void send(false)} />}
      {web && (
        <Btn
          title="Copy invitation"
          kind={share ? 'secondary' : undefined}
          disabled={!message}
          onPress={() => void send(true)}
        />
      )}
      {!!status && <T>{status}</T>}
    </Card>
  );
}
