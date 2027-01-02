import { Dropdown } from './Dropdown';
import { needsSetup } from '../core/accounts';
import { cloud } from '../lib/cloud';
import type { Provider } from '../core/household';
import { useState, useEffect } from 'react';
import { View } from 'react-native';
import { history } from '../core/household';
import { available, folderLocation, nativeSharing, shareFolder, pickHouse, type Selected } from '../lib/folder';
import { useStore } from '../state/store';
import { Icon } from './icons';
import { Btn, Card, H2, T, Field, useWide } from './kit';
import { usePalette, money } from './theme';

type Preview = {
  heads: string[];
  plan?: ReturnType<typeof useStore>['data'];
  viewer: boolean;
  expected: ReturnType<typeof useStore>['data'];
  folder: Selected;
  root?: string;
  label: string;
};
export function Household() {
  const C = usePalette();
  const wide = useWide();
  const { household: h, data, portfolio, saving, demo } = useStore();
  const { link, running, status, checkedAt, conflicts } = h;
  const [preview, setPreview] = useState<Preview>();
  const [message, setMessage] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [working, setWorking] = useState(false);
  const [provider, setProvider] = useState<Provider>('OneDrive');
  const [location, setLocation] = useState<string>();
  const [path, setPath] = useState('');
  const [replace, setReplace] = useState(false);
  useEffect(() => {
    let current = true;
    if (link) {
      const ref = link.cloud;
      const path = ref
        ? cloud(ref.service)
            .then((api) => api.lookup(ref))
            .then((x) => x.url)
        : folderLocation();
      path
        .then((value) => {
          if (current) setLocation(value ?? undefined);
        })
        .catch(() => {
          if (current) setLocation(undefined);
        });
    }
    return () => {
      current = false;
    };
  }, [link]);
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
  async function choose(initial?: string, create = false) {
    const folder = await pickHouse(initial);
    const tree = await history(folder);
    if (link) return h.connectHouse(folder, link.provider, 'reconnect', data, tree.root);
    const base = { folder, expected: data, heads: tree.heads };
    if (!tree.root) {
      if ((await folder.list()).length)
        throw Error('No Mirva budget found. Choose the family folder or an empty folder for a new budget.');
      if (!create) throw Error('No Mirva budget here yet. Check the folder or wait for the shared files to sync.');
      if (needsSetup(data))
        throw Error('This folder is empty. Set up a budget first or choose a folder with a Mirva budget.');
      if (!(await h.checkAccess(folder)))
        throw Error('This folder is read only. Choose an empty folder you can write to.');
      setPreview({ ...base, viewer: false, label: data.accountName ?? 'Checking' });
    } else {
      if (create)
        throw Error('This folder already has a budget. Use Join a household to open it, or choose an empty folder.');
      const plan = await tree.latest();
      setPreview({
        ...base,
        viewer: !(await h.checkAccess(folder)),
        root: tree.root,
        plan,
        label: [
          plan.owner,
          plan.accountName ?? 'Checking',
          plan.bills.length + ' bills',
          plan.incomes.length + ' income sources',
          plan.cards.length + ' cards',
        ]
          .filter(Boolean)
          .join(' · '),
      });
    }
  }
  async function connect(mode: 'create' | 'join') {
    if (!preview) return;
    await h.connectHouse(
      preview.folder,
      mode === 'create' ? provider : 'Shared folder',
      mode,
      preview.expected,
      preview.root,
      undefined,
      replace,
      preview,
    );
    setPath('');
    setReplace(false);
    setPreview(undefined);
  }
  if (!link && !preview && available && !demo) {
    const empty = needsSetup(data);
    const column = wide && !empty ? { flex: 1 } : undefined;
    const typed = path.trim().replace(/^"|"$/g, '');
    return (
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14 }}>
          <Card pad={22} style={[column, { gap: 14 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="family" color={C.green} />
              <H2>Join a household</H2>
            </View>
            <T>Someone shared a budget with you? Open their Mirva folder on this device.</T>
            {nativeSharing && (
              <Field
                label="Folder path (optional)"
                value={path}
                onChangeText={(v) => {
                  setPath(v);
                  setMessage('');
                }}
                placeholder={'Paste a path from File Explorer'}
              />
            )}
            <T muted size={13}>
              {empty
                ? 'You’ll see the household and your access before you join.'
                : 'Your own budget stays separate unless you choose to replace it.'}
            </T>
            <View style={{ flex: wide ? 1 : undefined }} />
            <Btn
              title={typed ? 'Verify folder' : 'Open shared folder'}
              disabled={disabled}
              onPress={() => void run(() => choose(typed || undefined))}
            />
          </Card>
          {!empty && (
            <Card pad={22} style={[column, { gap: 14 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="share" color={C.gold} />
                <H2>Share my budget</H2>
              </View>
              <T>
                Let your family use your {data.owner || data.accountName || 'current'} budget. Start with an empty
                folder on your drive.
              </T>
              <Dropdown
                label="Where is the folder?"
                value={provider}
                onChange={(v) => setProvider(v as Provider)}
                options={['OneDrive', 'Google Drive', 'iCloud Drive', 'Dropbox', 'Local folder'].map((value) => ({
                  value,
                  label: value,
                }))}
              />
              <T muted size={13}>
                {nativeSharing && (provider === 'OneDrive' || provider === 'Google Drive')
                  ? 'After you confirm, use Share folder to invite your family.'
                  : 'After you confirm, invite your family through your drive app.'}
              </T>
              <View style={{ flex: wide ? 1 : undefined }} />
              <Btn
                title="Choose empty folder"
                kind="secondary"
                disabled={disabled}
                onPress={() => void run(() => choose(undefined, true))}
              />
            </Card>
          )}
        </View>
        {!!message && <T color={C.gold}>{message}</T>}
      </View>
    );
  }
  return (
    <Card>
      <H2 right={link?.viewer ? 'Read only' : undefined}>
        {link ? link.provider : preview?.root ? 'Join this household?' : 'Share this budget?'}
      </H2>
      <View style={{ gap: 12 }}>
        {link ? (
          <>
            {portfolio.active !== link.account && (
              <T color={C.gold}>
                The active budget is local. This connection belongs to{' '}
                {portfolio.accounts[link.account]?.owner ||
                  portfolio.accounts[link.account]?.accountName ||
                  'another budget'}
                .
              </T>
            )}
            <T muted size={12}>
              {link.cloud ? 'Folder URL' : nativeSharing ? 'Local folder path' : 'Folder'}
            </T>
            <T selectable weight="semibold">
              {location || link.folder}
            </T>
            {nativeSharing && !link.cloud && !location && <T muted>Reconnect to verify the local path.</T>}
            <T size={13} muted>
              {portfolio.accounts[link.account]?.accountName ?? 'Checking'} ·{' '}
              {running
                ? 'Checking folder…'
                : status === 'Folder checked'
                  ? 'Connected · Last checked'
                  : status || 'Waiting for drive'}
              {!running && checkedAt && status === 'Folder checked' ? ' at ' + checkedAt : ''}
            </T>
            {nativeSharing &&
              !['Dropbox', 'iCloud Drive', 'Local folder'].includes(link.provider) &&
              !link.cloud &&
              !link.viewer && (
                <Btn
                  title="Share folder"
                  icon="share"
                  disabled={disabled}
                  onPress={() => void run(() => shareFolder(link.root))}
                />
              )}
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
                <Btn
                  disabled={disabled}
                  title="Keep folder values"
                  kind="secondary"
                  onPress={() => void h.sync('folder')}
                />
              </>
            )}
            {!conflicts.length && (
              <Btn kind="secondary" title="Sync now" disabled={disabled} onPress={() => void h.sync()} />
            )}
            <T muted size={13}>
              Mirva checks the folder after edits and every 15 seconds while open. Your drive app handles delivery to
              other devices.
            </T>
            {!link.cloud && (
              <Btn
                title="Reconnect folder"
                kind="secondary"
                disabled={disabled}
                onPress={() => void run(() => choose())}
              />
            )}
            {leaving ? (
              <>
                <T>
                  Stop syncing and keep a local copy? Files in the folder stay shared. Unsent edits stay on this device.
                </T>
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
        ) : (
          preview && (
            <>
              <T weight="semibold" color={C.green}>
                Folder verified · {preview.viewer ? 'Read only' : 'Read and write'}
              </T>
              <T selectable>{preview.folder.location || preview.folder.name}</T>
              <T>{preview.label}</T>
              {preview.root ? (
                <>
                  {!needsSetup(data) && (
                    <Dropdown
                      label="Current budget"
                      value={replace ? 'replace' : 'keep'}
                      onChange={(v) => setReplace(v === 'replace')}
                      options={[
                        { value: 'keep', label: 'Keep as a separate account' },
                        { value: 'replace', label: 'Back up locally and replace' },
                      ]}
                    />
                  )}
                  {!needsSetup(data) && (
                    <T muted>
                      {replace
                        ? 'Mirva will save a local backup in Settings → Backups, then replace the current budget on this device.'
                        : 'Your current budget stays on this device. Switch budgets to view it again.'}{' '}
                      No local entries will be uploaded or merged.
                    </T>
                  )}
                  <Btn title="Join household" disabled={disabled} onPress={() => void run(() => connect('join'))} />
                </>
              ) : (
                <>
                  <T>
                    This folder is empty. Save your {money(data.balance.amount)} balance, bills, cards and history here?
                    Anyone with access can read the budget.
                  </T>
                  <T muted size={13}>
                    You control who can open this folder through your drive app.
                  </T>
                  <Btn
                    title="Start sharing this account"
                    disabled={disabled}
                    onPress={() => void run(() => connect('create'))}
                  />
                </>
              )}
              <Btn
                title="Cancel"
                kind="secondary"
                disabled={working}
                onPress={() => {
                  setReplace(false);
                  setPreview(undefined);
                  setMessage('');
                }}
              />
            </>
          )
        )}
        {!!message && <T color={C.gold}>{message}</T>}
      </View>
    </Card>
  );
}
