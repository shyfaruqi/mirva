import { useState } from 'react';
import { View } from 'react-native';
import { history, type Provider } from '../core/household';
import { available, pickHouse, type Selected } from '../lib/folder';
import { useStore } from '../state/store';
import { CloudHousehold } from './CloudHousehold';
import { Dropdown } from './Dropdown';
import { Btn, Card, H2, T } from './kit';
import { C, money } from './theme';

const help: Record<Provider, string> = {
  OneDrive: 'Sign in to OneDrive. For a shared folder, add a shortcut to My files first.',
  'Google Drive': 'On Windows, sign in to Drive for desktop. Add the shared folder to My Drive.',
  'iCloud Drive': 'Choose a folder under iCloud Drive. Windows needs iCloud for Windows.',
  'Local folder': 'Choose a folder outside your synced drives to test on this computer.',
};
type Mode = 'create' | 'join' | 'view';
type Preview = { folder: Selected; root?: string; label: string };
export function Household() {
  const { household: h, data, portfolio, saving, demo } = useStore();
  const { link, running, status, checkedAt, conflicts } = h;
  const [provider, setProvider] = useState<Provider>('OneDrive');
  const [setup, setSetup] = useState(false);
  const [mode, setMode] = useState<Mode>('create');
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
    const folder = await pickHouse(link?.viewer ?? mode === 'view');
    const tree = await history(folder);
    if (link) return h.connectHouse(folder, link.provider, 'reconnect', data, tree.root);
    if (mode === 'create') {
      if ((await folder.list()).length) throw Error('Choose an empty folder. To open an existing household, choose Join.');
      setPreview({ folder, label: data.accountName ?? 'Checking' });
    } else {
      if (!tree.root) throw Error('No household here yet. Check the folder and let your drive finish syncing.');
      const plan = await tree.latest();
      setPreview({ folder, root: tree.root, label: (plan.accountName ?? 'Checking') + ' · ' + plan.bills.length + ' bills' });
    }
  }
  return (
    <Card>
      <H2 right={link?.viewer ? 'View only' : link ? 'Editor' : undefined}>Household sync</H2>
      <View style={{ gap: 12 }}>
        {link ? (
          <>
            <T weight="semibold">
              {link.provider} · {link.folder}
            </T>
            <T size={13} muted>
              {portfolio.accounts[link.account]?.accountName ?? 'Checking'} ·{' '}
              {running
                ? 'Checking for changes…'
                : link.cloud && status === 'Folder checked'
                  ? 'Last synced'
                  : link.cloud && status === 'Folder connected'
                    ? 'Connected'
                    : status || 'Waiting for drive'}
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
            {!setup && link.cloud && <CloudHousehold />}
            {!link.cloud && link.provider !== 'Local folder' && (
              <T muted size={13}>
                In {link.provider}, share this folder with specific people. Grant view or edit access there. Each person chooses
                Join in Mirva.
              </T>
            )}
            <T muted size={13}>
              Mirva syncs after edits and checks for changes every 15 seconds while open.
            </T>
            {!link.cloud && (
              <Btn title="Reconnect folder" kind="secondary" disabled={disabled} onPress={() => void run(choose)} />
            )}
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
        ) : !setup ? (
          <>
            <CloudHousehold manual={available ? () => setSetup(true) : undefined} />
          </>
        ) : preview ? (
          <>
            <T weight="semibold">
              {preview.label} · {preview.folder.name}
            </T>
            <T>
              {mode === 'create'
                ? 'Share ' +
                  money(data.balance.amount) +
                  ' in checking, all bills, cards and history for this account? Anyone with folder access can read these files.'
                : 'This adds a separate account and stores a local copy. Your existing accounts stay separate.'}
            </T>
            <Btn
              title={mode === 'create' ? 'Start sharing this account' : 'Join household'}
              disabled={disabled}
              onPress={() =>
                void run(async () => {
                  await h.connectHouse(preview.folder, provider, mode, data, preview.root);
                  setPreview(undefined);
                  setSetup(false);
                })
              }
            />
            <Btn kind="secondary" title="Cancel" onPress={() => setPreview(undefined)} />
          </>
        ) : (
          <>
            <Dropdown
              label="Storage"
              value={provider}
              options={Object.keys(help).map((value) => ({ value, label: value }))}
              onChange={(v) => {
                setProvider(v as Provider);
                setMessage('');
              }}
            />
            <T muted size={13}>
              {help[provider]}
            </T>
            <Dropdown
              label="Set up this device"
              value={mode}
              options={[
                { label: 'Create a household', value: 'create' },
                { label: 'Join as editor', value: 'join' },
                { label: 'Join as viewer', value: 'view' },
              ]}
              onChange={(v) => {
                setMode(v as Mode);
                setMessage('');
              }}
            />
            <T size={13}>
              {mode === 'create'
                ? 'Choose a new, empty folder just for this budget.'
                : 'Choose the folder shared with you. Your drive permissions control access.'}
            </T>
            {demo && (
              <T color={C.gold} size={13}>
                Exit the demo before connecting a real folder.
              </T>
            )}
            <Btn
              title={mode === 'create' ? 'Choose empty folder' : 'Choose shared folder'}
              disabled={disabled}
              onPress={() => void run(choose)}
            />
            <Btn
              title="Cancel"
              kind="secondary"
              onPress={() => {
                setSetup(false);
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
