import { useState } from 'react';
import { View } from 'react-native';
import { history } from '../core/household';
import { available, pickHouse, type Selected } from '../lib/folder';
import { useStore } from '../state/store';
import { Btn, Card, H2, T } from './kit';
import { C, money } from './theme';

type Preview = { folder: Selected; root?: string; label: string };
export function Household() {
  const { household: h, data, portfolio, saving, demo } = useStore();
  const { link, running, status, checkedAt, conflicts } = h;
  const [preview, setPreview] = useState<Preview>();
  const [message, setMessage] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [working, setWorking] = useState(false);
  const disabled = demo || saving || running || working;
  async function run(task: () => Promise<void>) {
    setWorking(true);
    setMessage('');
    try {
      await task();
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError'))
        setMessage(
          e instanceof Error && e.name === 'Error' && e.message
            ? e.message
            : 'Cannot access this folder. Check permissions or select a different one.',
        );
    } finally {
      setWorking(false);
    }
  }
  async function choose() {
    const folder = await pickHouse();
    const tree = await history(folder);
    if (link) return h.connectHouse(folder, link.provider, 'reconnect', data, tree.root);
    if (!tree.root) {
      if ((await folder.list()).length)
        throw Error('No Mirva budget found. Choose the family folder or an empty folder for a new budget.');
      setPreview({ folder, label: data.accountName ?? 'Checking' });
    } else {
      const plan = await tree.latest();
      setPreview({ folder, root: tree.root, label: (plan.accountName ?? 'Checking') + ' · ' + plan.bills.length + ' bills' });
    }
  }
  async function connect(mode: 'create' | 'join') {
    if (!preview) return;
    await h.connectHouse(preview.folder, 'Shared folder', mode, data, preview.root);
    setPreview(undefined);
  }
  return (
    <Card>
      <H2 right={link?.viewer ? 'Read only' : undefined}>Household sync</H2>
      <View style={{ gap: 12 }}>
        {link ? (
          <>
            <T weight="semibold">{link.folder}</T>
            <T size={13} muted>
              {portfolio.accounts[link.account]?.accountName ?? 'Checking'} ·{' '}
              {running ? 'Checking folder…' : status || 'Waiting for drive'}
              {checkedAt && status === 'Folder checked' ? ' at ' + checkedAt : ''}
            </T>
            {!!conflicts.length && (
              <>
                <T color={C.gold}>
                  Both copies changed. Choose which values to keep for the items below. Other edits are combined.
                </T>
                {conflicts.map((c) => (
                  <View key={c.key}>
                    <T weight="semibold">{c.description}</T>
                    <T size={13}>This device · {c.device}</T>
                    <T size={13}>Folder · {c.folder}</T>
                  </View>
                ))}
                <Btn disabled={disabled} title="Keep device values" onPress={() => void h.sync('device')} />
                <Btn disabled={disabled} title="Keep folder values" kind="secondary" onPress={() => void h.sync('folder')} />
              </>
            )}
            {!conflicts.length && <Btn kind="secondary" title="Check now" disabled={disabled} onPress={() => void h.sync()} />}
            {!link.viewer && (
              <T muted size={13}>
                Share this folder with family through your drive. On each device, open Share plan and choose the same folder.
              </T>
            )}
            <T muted size={13}>
              Mirva checks for changes after edits and every 15 seconds while open.
            </T>
            <Btn title="Reconnect folder" kind="secondary" disabled={disabled} onPress={() => void run(choose)} />
            {leaving ? (
              <>
                <T>Stop syncing and keep a local copy? Files in the folder stay shared. Unsent edits stay on this device.</T>
                <Btn
                  title="Stop syncing"
                  kind="danger"
                  disabled={disabled}
                  onPress={() => {
                    h.disconnect();
                    setLeaving(false);
                    setMessage('');
                  }}
                />
                <Btn title="Cancel" kind="secondary" onPress={() => setLeaving(false)} />
              </>
            ) : (
              <Btn title="Disconnect" kind="secondary" disabled={disabled} onPress={() => setLeaving(true)} />
            )}
          </>
        ) : !available ? (
          <T muted>This browser cannot open folders. Use desktop Edge or Chrome, or exchange copies below.</T>
        ) : demo ? (
          <T muted>Exit the demo to connect a folder.</T>
        ) : !preview ? (
          <>
            <T>Choose your family’s shared folder to join. To start a new budget, choose an empty folder.</T>
            <Btn title="Choose folder" disabled={disabled} onPress={() => void run(choose)} />
            <T muted size={13}>
              Use any folder your device can open, including OneDrive, Google Drive or iCloud Drive. Your drive handles sharing
              and permissions.
            </T>
          </>
        ) : (
          <>
            <T weight="semibold">
              {preview.folder.name} · {preview.label}
            </T>
            {preview.root ? (
              <>
                <T>Join this household as a separate account on this device? Your other budgets stay private.</T>
                <Btn title="Join household" disabled={disabled} onPress={() => void run(() => connect('join'))} />
              </>
            ) : (
              <>
                <T>
                  This folder is empty. Save your {money(data.balance.amount)} balance, bills, cards and history here? Anyone
                  with access can read the budget.
                </T>
                <T muted size={13}>
                  Joining family? Wait for the budget to sync, then choose the folder again.
                </T>
                <Btn title="Start sharing this account" disabled={disabled} onPress={() => void run(() => connect('create'))} />
              </>
            )}
            <Btn
              title="Cancel"
              kind="secondary"
              disabled={working}
              onPress={() => {
                setPreview(undefined);
                setMessage('');
              }}
            />
          </>
        )}
        {!!message && <T color={C.gold}>{message}</T>}
      </View>
    </Card>
  );
}
