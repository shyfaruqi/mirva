import { useState, useEffect } from 'react';
import { Platform, View } from 'react-native';
import { history } from '../core/household';
import type { Location, Service } from '../core/drive';
import { cloud, configured, forgetCloud, supported } from '../lib/cloud';
import { useStore } from '../state/store';
import { Btn, Card, Field, H2, T } from './kit';
import { usePalette } from './theme';

export function DriveHouse() {
  const C = usePalette();
  const { data, portfolio, household: h, saving, demo } = useStore();
  const ref = h.link?.cloud;
  const [choice, choose] = useState<Service>();
  const [places, setPlaces] = useState<Location[]>();
  const [selected, select] = useState<Location>();
  const [input, setInput] = useState('');
  const [edit, setEdit] = useState(false);
  const [sending, confirm] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, say] = useState('');
  const [registered, setRegistered] = useState<Service[]>([]);
  useEffect(() => {
    if (!supported || h.link || demo) return;
    let active = true;
    const providers: Service[] = ['OneDrive', 'Google Drive'];
    void Promise.all(providers.map(async (p) => await configured(p).catch(() => false))).then((ok) => {
      if (active) setRegistered(providers.filter((_, i) => ok[i]));
    });
    return () => {
      active = false;
    };
  }, [demo, h.link]);
  const service = ref?.service ?? choice;
  if (!ref && !registered.length) return null;
  if (!supported || demo || (h.link && !ref)) return null;
  const disabled = working || saving || h.running;
  const button = (title: string, task: () => Promise<void>, secondary = false) => (
    <Btn title={title} disabled={disabled} kind={secondary ? 'secondary' : undefined} onPress={() => void run(task)} />
  );
  async function run(task: () => Promise<void>) {
    setWorking(true);
    say('');
    try {
      await task();
    } catch (e) {
      say(e instanceof Error && e.name === 'Error' ? e.message : 'Could not connect. Check your drive permissions.');
    } finally {
      setWorking(false);
    }
  }
  function reset() {
    setPlaces(undefined);
    choose(undefined);
    select(undefined);
    setInput('');
    confirm(false);
    setEdit(false);
    say('');
  }
  if (!service)
    return (
      <Card style={{ gap: 12 }}>
        <H2>Direct sign-in · private test</H2>
        <T muted>Sign in to create or join a household. Everyone uses the same drive provider.</T>
        {registered.map((s) => (
          <Btn
            key={s}
            title={s}
            kind="secondary"
            disabled={disabled}
            onPress={() => {
              reset();
              choose(s);
            }}
          />
        ))}
      </Card>
    );
  const provider = service;
  async function login() {
    if (!(await configured(provider)))
      throw Error(
        Platform.OS === 'web'
          ? 'Windows setup needed. In %LOCALAPPDATA%\\app.mirva.desktop, add ' +
              (provider === 'OneDrive' ? 'microsoft-client-id.txt' : 'google-desktop.json') +
              ' and retry.'
          : 'Install a Mirva build configured for ' + provider + '.',
      );
    const api = await cloud(provider, true);
    if (ref) {
      const location = await api.lookup(ref);
      await h.connectHouse(api.directory(location), provider, 'reconnect', data, h.link?.root, ref);
      reset();
      say('Signed in again.');
    } else {
      setPlaces([]);
      setPlaces(await api.discover());
    }
  }
  async function connect(location: Location, create: boolean) {
    const api = await cloud(provider);
    const folder = api.directory(location);
    const tree = await history(folder);
    if (!create && !tree.root) throw Error('This folder does not contain a Mirva household.');
    await h.connectHouse(folder, provider, create ? 'create' : 'join', data, tree.root, location.ref);
    reset();
  }
  async function invite() {
    if (!ref) return;
    const api = await cloud(provider);
    await api.invite(ref, input, edit);
    setInput('');
    confirm(false);
    setEdit(false);
    say('Invitation sent by ' + provider + '.');
  }
  return (
    <Card style={{ gap: 12 }}>
      <H2>{ref ? 'Family · ' + provider : provider}</H2>
      {ref ? (
        <>
          <T>
            {portfolio.accounts[h.link!.account]?.accountName ?? 'Checking'} · {h.link!.folder}
          </T>
          {!h.link?.viewer &&
            (sending ? (
              <>
                <T>
                  Give {input.trim()} {edit ? 'editing' : 'read-only'} access to this household, including balances,
                  bills and history?
                </T>
                {button('Send invitation', invite)}
                <Btn title="Cancel" disabled={working} kind="secondary" onPress={() => confirm(false)} />
              </>
            ) : (
              <>
                <Field
                  label="Family member’s email"
                  value={input}
                  onChangeText={setInput}
                  placeholder="name@example.com"
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[false, true].map((v) => (
                    <View key={String(v)} style={{ flex: 1 }}>
                      <Btn
                        title={v ? 'Can edit' : 'Can view'}
                        kind={edit === v ? undefined : 'secondary'}
                        onPress={() => setEdit(v)}
                      />
                    </View>
                  ))}
                </View>
                <Btn
                  title="Review invitation"
                  disabled={disabled || !input.trim()}
                  onPress={() => {
                    say('');
                    confirm(true);
                  }}
                />
                <T muted size={13}>
                  Manage or revoke access in {provider}. Only invite people you trust.
                </T>
              </>
            ))}
          {button('Sign in again', login, true)}
        </>
      ) : !places ? (
        <>
          <T>
            {provider === 'OneDrive'
              ? 'Microsoft asks for read and write access to your files.'
              : 'Private test · Google requests full Drive access, including permission to change or delete files.'}
          </T>
          <T muted>
            Mirva looks for household folders and syncs budget files. Use a test account or choose a local folder below
            for narrower access.
          </T>
          {button('Sign in to ' + provider, login)}
        </>
      ) : selected ? (
        <>
          <T>Join “{selected.name}” as a separate account? Your current budget stays on this device.</T>
          {button('Join household', () => connect(selected, false))}
          <Btn title="Back" kind="secondary" disabled={working} onPress={() => select(undefined)} />
        </>
      ) : (
        <>
          {places.length > 0 && <T>Choose a household</T>}
          {places.map((x) => (
            <Btn
              key={(x.ref.drive ?? '') + x.ref.id}
              title={x.name}
              kind="secondary"
              disabled={disabled}
              onPress={() => select(x)}
            />
          ))}
          <Field
            label="Invited by family?"
            placeholder="Paste the shared folder link"
            value={input}
            onChangeText={setInput}
          />
          {!!input.trim() &&
            button('Find household', async () => select(await (await cloud(provider)).fromLink(input)), true)}
          <T muted>
            Create a new private folder with this account’s balance, bills, cards and history. You can invite family
            after it saves.
          </T>
          {button('Create household', async () => connect(await (await cloud(provider)).create(), true))}
        </>
      )}
      {!ref &&
        button(
          'Cancel',
          async () => {
            try {
              await forgetCloud(provider);
            } finally {
              reset();
            }
          },
          true,
        )}
      {working && <T muted>Connecting to {provider}…</T>}
      {!!message && <T color={C.gold}>{message}</T>}
    </Card>
  );
}
