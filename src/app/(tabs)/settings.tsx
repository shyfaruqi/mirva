import { Landscape, Help } from '../../ui/Landscape';
import { Dropdown } from '../../ui/Dropdown';
import { backupAccount } from '../../core/accounts';
import { validMoney } from '../../core/money';
import { useState } from 'react';
import { openURL } from 'expo-linking';
import { request, supported } from '../../state/reminders';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, View } from 'react-native';
import { type Settings as S } from '../../core/types';
import { useStore } from '../../state/store';
import { useWide, Btn, Field, Card, H2, Row, Screen, Segmented, T, Toggle } from '../../ui/kit';
import { Icon } from '../../ui/icons';
import { parseMoney, C, money } from '../../ui/theme';

const chevron = <Icon name="chevron" size={18} color={C.muted} />;

export default function Settings() {
  const { data, update, erase, portfolio, change, todayISO } = useStore();
  const wide = useWide();
  const sections = ['Accounts', 'Budget rules', 'Display', 'Reminders', 'Backups'];
  const [page, select] = useState('Accounts');
  const [notice, setNotice] = useState('');
  const s = data.settings;
  const set = (patch: Partial<S>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const go = (pathname: string, params?: Record<string, string>) => router.push(params ? { pathname, params } : pathname);

  const confirmReset = () => {
    const doIt = () => {
      erase();
      router.replace('/');
    };
    if (Platform.OS === 'web') {
      if (window.confirm('Erase everything in Mirva on this device? Your backup files are not touched.')) doIt();
    } else {
      Alert.alert('Erase everything?', 'This clears Mirva on this device. Your backup files are not touched.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Erase', style: 'destructive', onPress: doIt },
      ]);
    }
  };

  return (
    <Screen maxWidth={1024}>
      <Landscape title="Settings" label={data.accountName ?? 'Mirva'} />
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 18 }}>
        {wide ? (
          <View style={{ width: 220 }}>
            {sections.map((name) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityState={{ selected: page === name }}
                onPress={() => select(name)}
                style={{ padding: 14, borderRadius: 10, backgroundColor: page === name ? C.goldSoft : 'transparent' }}
              >
                <T color={page === name ? C.gold : C.text}>{name}</T>
              </Pressable>
            ))}
          </View>
        ) : (
          <Dropdown
            label="Settings section"
            options={sections.map((value) => ({ value, label: value }))}
            value={page}
            onChange={select}
          />
        )}
        <View style={{ flex: 1, gap: 14 }}>
          {page === 'Accounts' && (
            <>
              <Card pad={14}>
                <H2>Accounts</H2>
                <Row
                  label={data.accountName ?? 'Checking'}
                  sub="Manage accounts and transfers"
                  onPress={() => go('/accounts')}
                  right={chevron}
                />
                <Row label="Share" onPress={() => go('/share')} right={chevron} />
                <Toggle
                  label="Pay bills from this account"
                  value={s.paysBills !== false}
                  onChange={(paysBills) => set({ paysBills })}
                />
                {s.paysBills === false && (
                  <AmountSetting
                    label="Savings target"
                    value={s.goalTarget ?? 0}
                    onSave={(goalTarget) => set({ goalTarget })}
                  />
                )}
                <Row
                  label="Income and paychecks"
                  sub={data.incomes.map((i) => i.name).join(', ') || 'Add your paychecks'}
                  onPress={() => go('/income')}
                  right={chevron}
                />
                <Row
                  label="Savings accounts"
                  sub={data.savings.accounts.map((a) => `${a.name}, ${a.apr}%`).join(' · ') || 'Add an account'}
                  onPress={() => go('/savings')}
                  right={chevron}
                  last
                />
              </Card>
            </>
          )}
          {page === 'Display' && (
            <Card>
              <H2>Display</H2>
              <Dropdown
                label="Checklist spacing"
                value={s.roomy ? 'Roomy' : 'Compact'}
                options={['Compact', 'Roomy'].map((value) => ({ value, label: value }))}
                onChange={(v) => set({ roomy: v === 'Roomy' })}
              />
            </Card>
          )}
          {page === 'Budget rules' && (
            <>
              <Card pad={14}>
                <H2>Budget rules</H2>
                <AmountSetting
                  label="Minimum balance"
                  value={s.safetyFloor}
                  onSave={(safetyFloor) => set({ safetyFloor, warning: Math.max(s.warning ?? 0, safetyFloor) })}
                />
                <Help label="Safety buffer">Money you want to leave untouched after the bills are paid.</Help>
                <AmountSetting
                  label="Low balance warning"
                  min={s.safetyFloor}
                  value={s.warning ?? s.safetyFloor}
                  onSave={(warning) => set({ warning })}
                />
                <Help label="When will I see a warning?">
                  Today will flag a projected balance below this amount. It must be at least your minimum.
                </Help>
                <T muted size={13} style={{ marginBottom: 8 }}>
                  Group the forecast by
                </T>
                <Segmented
                  label="Group the timeline by"
                  value={s.groupBy}
                  onChange={(v) => set({ groupBy: v })}
                  options={[
                    { value: 'paycheck', label: 'Paycheck' },
                    { value: 'half', label: 'Half-month' },
                    { value: 'month', label: 'Month' },
                  ]}
                />
                <View style={{ height: 8 }} />
                <Row
                  label="Split the month on"
                  sub="First half ends on this day"
                  right={<Stepper value={s.splitDay} min={10} max={20} suffix="th" onChange={(v) => set({ splitDay: v })} />}
                />
                <Row
                  label="Keep checked items"
                  sub="Days to look back on Today"
                  right={
                    <Stepper
                      value={s.checkedDays ?? 10}
                      min={1}
                      max={30}
                      step={1}
                      suffix={(s.checkedDays ?? 10) === 1 ? ' day' : ' days'}
                      onChange={(v) => set({ checkedDays: v })}
                    />
                  }
                />
                <Row
                  label="Look ahead"
                  sub="How far the forecast runs"
                  right={
                    <Stepper
                      value={s.horizonDays}
                      min={30}
                      max={120}
                      step={15}
                      suffix=" days"
                      onChange={(v) => set({ horizonDays: v })}
                    />
                  }
                />
                <Row
                  label="Everyday spending"
                  sub="Weekly amount from checking, if cards don't cover it"
                  right={
                    <Stepper
                      value={s.weeklySpending}
                      min={0}
                      max={2000}
                      step={25}
                      money
                      onChange={(v) => set({ weeklySpending: v })}
                    />
                  }
                  last
                />
              </Card>

              <Card pad={14}>
                <H2>Extra money</H2>
                <Row
                  label="Emergency fund goal"
                  sub="Used by the emergency-first strategy"
                  right={
                    <Stepper
                      value={s.emergencyGoal}
                      min={0}
                      max={50000}
                      step={500}
                      money
                      onChange={(v) => set({ emergencyGoal: v })}
                    />
                  }
                  last
                />
              </Card>
            </>
          )}
          {page === 'Reminders' && (
            <Card pad={14}>
              <H2>Reminders</H2>
              {supported ? (
                <Toggle
                  label="Device reminders"
                  value={!!s.notifications}
                  onChange={async (enabled) => {
                    try {
                      if (enabled && !(await request())) {
                        setNotice('Enable notifications in device settings.');
                        return;
                      }
                      setNotice('');
                      set({ notifications: enabled });
                    } catch {
                      setNotice('Could not request notification access.');
                    }
                  }}
                />
              ) : (
                <T muted>Scheduled reminders are available on iOS and Android.</T>
              )}
              {!!notice && <T color={C.gold}>{notice}</T>}
              <Toggle
                label="Bills due soon"
                sub="3 days before"
                value={s.reminders.billsDue}
                onChange={(v) => set({ reminders: { ...s.reminders, billsDue: v } })}
              />
              <Toggle
                label="Update balance on payday"
                value={s.reminders.payday}
                onChange={(v) => set({ reminders: { ...s.reminders, payday: v } })}
              />
              <Toggle
                label="Shortfall warning"
                sub="When the forecast drops below your warning amount"
                value={s.reminders.shortfall}
                onChange={(v) => set({ reminders: { ...s.reminders, shortfall: v } })}
                last
              />
              <T muted size={12} style={{ marginTop: 6 }}>
                Open Mirva to refresh reminders as your forecast advances.
              </T>
            </Card>
          )}
          {page === 'Backups' && (
            <>
              <Card pad={14}>
                <H2>Backups</H2>
                <Btn title="Save a local copy" onPress={() => change((p) => backupAccount(p, todayISO))} />
                {portfolio.snapshots?.map(({ plan, saved }, i) => (
                  <Row
                    key={i}
                    label={plan.accountName ?? 'Checking'}
                    sub={saved + ' · ' + money(plan.balance.amount)}
                    right={
                      <Btn
                        kind="secondary"
                        title="Restore as copy"
                        onPress={() => {
                          change((p) => ({
                            ...p,
                            active: p.accounts.length,
                            accounts: [
                              ...p.accounts,
                              {
                                ...plan,
                                accountName: (plan.accountName ?? 'Checking') + ' (copy)',
                                settings: { ...plan.settings, notifications: false },
                              },
                            ],
                          }));
                          router.replace('/');
                        }}
                      />
                    }
                  />
                ))}
                <Row label="Share plan" sub="Share a folder or import a copy" onPress={() => go('/share')} right={chevron} />
                <Row
                  label="Backup and Excel"
                  sub="Save a backup file and an Excel workbook, or restore"
                  onPress={() => go('/backup')}
                  right={chevron}
                />
              </Card>

              <Card pad={14}>
                <H2>Privacy</H2>
                <T muted size={13}>
                  Mirva saves locally. Optional household sync writes readable copies to your chosen folder. Exports and device
                  backups can also contain your plan.
                </T>

                <Row
                  label="Erase everything"
                  sub="Start over on this device"
                  onPress={confirmReset}
                  last
                  right={
                    <T color={C.red} weight="semibold">
                      Erase
                    </T>
                  }
                />
              </Card>
            </>
          )}
          {(Platform.OS === 'android' || Platform.OS === 'ios') && (
            <Row
              label="Privacy policy"
              onPress={() =>
                openURL(
                  'https://github.com/shyfaruqi/mirva/blob/main/PRIVACY-' + (Platform.OS === 'ios' ? 'IOS' : 'ANDROID') + '.md',
                ).catch(() => Alert.alert('Could not open the privacy policy'))
              }
              right={chevron}
            />
          )}
        </View>
      </View>
    </Screen>
  );
}

function AmountSetting({
  label,
  value,
  onSave,
  min = 0,
}: {
  label: string;
  value: number;
  onSave: (value: number) => void;
  min?: number;
}) {
  const [draft, edit] = useState<string>();
  return (
    <View style={{ gap: 8, paddingVertical: 8 }}>
      <Field label={label} currency="positive" keyboard="decimal-pad" value={draft ?? String(value)} onChangeText={edit} />
      {draft !== undefined && (
        <Btn
          title={'Save ' + label.toLowerCase()}
          disabled={!validMoney(draft) || parseMoney(draft) < min}
          onPress={() => {
            onSave(parseMoney(draft));
            edit(undefined);
          }}
        />
      )}
    </View>
  );
}
function Stepper({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix = '',
  money: isMoney,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  money?: boolean;
}) {
  const btn = (label: string, delta: number) => (
    <Pressable
      onPress={() => onChange(Math.max(min, Math.min(max, value + delta)))}
      accessibilityRole="button"
      accessibilityLabel={label === '−' ? 'Less' : 'More'}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: C.line,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <T size={18}>{label}</T>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {btn('−', -step)}
      <T weight="semibold" style={{ minWidth: 64, textAlign: 'center' }}>
        {isMoney ? money(value) : `${value}${suffix}`}
      </T>
      {btn('+', step)}
    </View>
  );
}
