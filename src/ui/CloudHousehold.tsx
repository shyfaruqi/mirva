import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { history, type Service } from '../core/household';
import { createHome, decode, identity, invite, verifyEditor, openCloud, type Cloud } from '../lib/drive';
import { access } from '../lib/cloudAuth';
import { useStore } from '../state/store';
import { Btn, Field, T } from './kit';
import { Dropdown } from './Dropdown';
import { C } from './theme';

export function CloudHousehold({ manual }: { manual?: () => void }) {
  const params = useLocalSearchParams<{ invite?: string }>();
  const incoming = typeof params.invite === 'string' ? params.invite.slice(0, 600) : '';
  const { household: h, data, demo, saving } = useStore();
  const c = h.link?.cloud;
  const [step, set] = useState<'start' | 'create' | 'join' | 'confirm' | 'invite' | 'review' | 'sent'>(
    !c && incoming ? 'join' : 'start',
  );
  const [email, address] = useState('');
  const [role, permission] = useState<'read' | 'write'>('read');
  const [key, code] = useState(incoming);
  const [user, account] = useState({ principal: '', display: '' });
  const [service, provider] = useState<Service>('OneDrive');
  const [preview, show] = useState<{ cloud: Cloud; label: string }>();
  const [problem, error] = useState('');
  const [working, busy] = useState(false);
  const disabled = !!demo || working || saving || h.running;
  function button(title: string, action: () => void | Promise<void>, secondary = false) {
    return (
      <Btn
        title={title}
        disabled={disabled}
        kind={secondary ? 'secondary' : undefined}
        onPress={async () => {
          busy(true);
          error('');
          try {
            await action();
          } catch (e) {
            error(
              e instanceof Error && e.name === 'Error' ? e.message : 'Could not connect. Check your account and try again.',
            );
          } finally {
            busy(false);
          }
        }}
      />
    );
  }
  function reset() {
    set('start');
    address('');
    code('');
    permission('read');
    show(undefined);
    account({ principal: '', display: '' });
  }
  if (demo) return <T muted>Leave sample mode to share a budget.</T>;
  return (
    <View style={{ gap: 12 }}>
      {c ? (
        <>
          {c.owner && step === 'start' && button('Invite family', () => set('invite'))}
          {step === 'start' &&
            button(
              'Sign in again',
              async () => {
                await access(c.service, true);
                await h.sync();
              },
              true,
            )}
          {step === 'invite' && (
            <>
              <Field label="Family member’s email" value={email} onChangeText={address} placeholder="name@example.com" />
              <Dropdown
                label="Access"
                value={role}
                options={[
                  { value: 'read', label: 'View only' },
                  { value: 'write', label: 'Can edit' },
                ]}
                onChange={(v) => permission(v as typeof role)}
              />
              {button('Review invitation', () => {
                if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email.trim())) throw Error('Enter one email address.');
                address(email.trim());
                set('review');
              })}
            </>
          )}
          {step === 'review' && (
            <>
              <T>
                {email} will be able to {role === 'read' ? 'view' : 'view and change'} the full budget, including balances,
                bills, cards and previous versions. They can keep a copy. Existing access may be broader.
              </T>
              {button('Send invitation', async () => {
                const result = await invite(c, h.link!.root, email, role);
                code(result);
                set('sent');
              })}
            </>
          )}
          {step === 'sent' && (
            <>
              <T>
                {c.service} accepted the invitation for {email}. If the email omits the code, share it with them directly.
              </T>
              <Text selectable style={{ color: C.green, fontSize: 14 }}>
                {key}
              </Text>
            </>
          )}
          <T muted size={13}>
            {c.owner
              ? 'Manage access in ' + c.service + '. Disconnecting this device leaves other people’s access unchanged.'
              : 'Only the owner can invite family from Mirva.'}
          </T>
        </>
      ) : (
        <>
          {step === 'start' && (
            <>
              <T muted>Share this budget with family using your own Microsoft or Google accounts.</T>
              {button('Create household', () => set('create'))}
              {button('Join with a code', () => set('join'), true)}
              {manual && button('Use a folder instead', manual, true)}
            </>
          )}
          {step === 'create' && (
            <Dropdown
              label="Keep my budget in"
              value={service}
              options={['OneDrive', 'Google Drive'].map((value) => ({ value, label: value }))}
              onChange={(v) => provider(v as Service)}
            />
          )}
          {step === 'join' && <Field label="Invitation code" value={key} onChangeText={code} />}
          {(step === 'join' || step === 'create') && (
            <>
              <T size={13} muted>
                Use {step === 'join' ? 'the invited account' : 'your own account'}. Mirva requests read and write access to your
                drive to sync shared budgets.
              </T>
              {button('Continue to sign in', async () => {
                const i = step === 'join' ? decode(key) : undefined;
                const s = i?.service ?? service;
                await access(s, true);
                const profile = await identity(s);
                const { principal } = profile;
                account(profile);
                if (i) {
                  const cloud = { service: s, principal, item: i.item, drive: i.drive, owner: false };
                  if (i.role === 'write') await verifyEditor(cloud);
                  const tree = await history(openCloud(cloud, i.role === 'read'));
                  if (tree.root !== i.root) throw Error('This code does not match the shared budget.');
                  const plan = await tree.latest();
                  show({
                    cloud,
                    label:
                      (plan.accountName ?? 'Checking') +
                      ' · ' +
                      plan.bills.length +
                      ' bills · ' +
                      (i.role === 'read' ? 'View only' : 'Can edit'),
                  });
                }
                set('confirm');
              })}
            </>
          )}
          {step === 'confirm' && (
            <>
              <T weight="semibold">
                {user.display} · {preview?.cloud.service ?? service}
              </T>
              <T>
                {preview
                  ? preview.label + '. Join as a separate account on this device? Your current budget stays private.'
                  : 'Save ' +
                    (data.accountName ?? 'Checking') +
                    ', including balances, cards and bills, to your drive? You can invite people next.'}
              </T>
              {button(preview ? 'Join household' : 'Save to my drive', async () => {
                const i = preview ? decode(key) : undefined;
                const cloud = preview?.cloud ?? (await createHome(service, user.principal));
                await h.connectHouse(
                  openCloud(cloud, i?.role === 'read'),
                  cloud.service,
                  i ? (i.role === 'read' ? 'view' : 'join') : 'create',
                  data,
                  i?.root,
                  cloud,
                );
                reset();
              })}
            </>
          )}
        </>
      )}
      {step !== 'start' && button(step === 'sent' ? 'Done' : 'Cancel', reset, true)}
      {working && <T muted>Connecting…</T>}
      {!!problem && <T color={C.gold}>{problem}</T>}
    </View>
  );
}
