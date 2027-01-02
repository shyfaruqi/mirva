import { ShareStatus } from '../../ui/ShareStatus';
import { NativeTabs } from 'expo-router/native-tabs';
import { Tabs, router } from 'expo-router';
import { Platform, Pressable, View } from 'react-native';
import { useStore } from '../../state/store';
import { Dropdown } from '../../ui/Dropdown';
import { Icon, Logo, type IconName } from '../../ui/icons';
import { T, useWide } from '../../ui/kit';
import { usePalette, F } from '../../ui/theme';

const TABS: { name: string; title: string; wideTitle?: string; icon: IconName }[] = [
  { name: 'index', title: 'Today', icon: 'today' },
  { name: 'timeline', title: 'Calendar', icon: 'calendar' },
  { name: 'bills', title: 'Bills', icon: 'bills' },
  { name: 'savings', title: 'Accounts', icon: 'savings' },
  { name: 'settings', title: 'Settings', icon: 'settings' },
];

type BarProps = {
  state: { index: number; routes: { key: string; name: string }[] };
  navigation: { navigate: (name: string) => void };
};

function TopBar({ state }: BarProps) {
  const C = usePalette();
  const { portfolio: p, change, household } = useStore();
  return (
    <View style={{ backgroundColor: C.bg, borderBottomColor: C.line, borderBottomWidth: 1 }}>
      <View
        style={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: 1156,
          paddingHorizontal: 28,
          height: 64,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 15,
        }}
      >
        <Logo size={32} />
        {state.routes.map((r, i) => {
          const tab = TABS.find((t) => t.name === r.name);
          const on = i === state.index;
          return tab ? (
            <Pressable
              key={r.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => router.navigate(r.name === 'index' ? '/' : '/' + r.name)}
              style={{
                height: '100%',
                justifyContent: 'center',
                borderBottomWidth: 3,
                borderBottomColor: on ? C.gold : 'transparent',
              }}
            >
              <T size={14} color={on ? C.text : C.muted} weight={on ? 'semibold' : 'regular'}>
                {tab.title}
              </T>
            </Pressable>
          ) : null;
        })}
        <View style={{ flex: 1 }} />
        <ShareStatus />
        <View style={{ width: 176 }}>
          <Dropdown
            label="Budget"
            compact
            value={String(p.active)}
            onChange={(v) => {
              if (v === 'manage') router.push('/accounts');
              else {
                change((x) => ({ ...x, active: +v }));
                router.navigate('/');
              }
            }}
            options={[
              ...p.accounts.map((a, i) => ({
                value: String(i),
                label:
                  (a.owner || a.accountName || 'Household') +
                  (p.accounts.length > 1 && household.link?.account === i ? ' · Shared' : ''),
              })),
              { value: 'manage', label: 'Manage budgets' },
            ]}
          />
        </View>
      </View>
    </View>
  );
}
export default function TabLayout() {
  const C = usePalette();
  const wide = useWide();
  if (Platform.OS !== 'web')
    return (
      <NativeTabs tintColor={C.gold} backgroundColor={C.surface}>
        {TABS.map((t, i) => (
          <NativeTabs.Trigger name={t.name} key={t.name}>
            <NativeTabs.Trigger.Label>{t.title}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon
              sf={
                (
                  ['house.fill', 'calendar', 'list.bullet.rectangle', 'chart.line.uptrend.xyaxis', 'gearshape'] as const
                )[i]
              }
              md={(['home', 'calendar_month', 'receipt_long', 'trending_up', 'settings'] as const)[i]}
            />
          </NativeTabs.Trigger>
        ))}
      </NativeTabs>
    );
  return (
    <Tabs
      tabBar={wide ? (p) => <TopBar {...(p as unknown as BarProps)} /> : undefined}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: C.bg },
        tabBarPosition: wide ? 'top' : 'bottom',
        tabBarActiveTintColor: C.gold,
        tabBarInactiveTintColor: C.muted,
        tabBarStyle: {
          backgroundColor: C.surface,
          borderTopColor: C.line,
          ...(Platform.OS === 'web' ? { height: 64, paddingBottom: 8, paddingTop: 6 } : null),
        },
        tabBarLabelStyle: { fontFamily: F.medium, fontSize: 11 },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarIcon: ({ color }) => <Icon name={t.icon} size={22} color={String(color)} />,
          }}
        />
      ))}
    </Tabs>
  );
}
