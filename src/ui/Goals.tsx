import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View, PanResponder, TextInput, Platform } from 'react-native';
import { adjust, apportion, funding, savingsBalance, standalone } from '../core/goals';
import { useStore } from '../state/store';
import { usePalette, money } from './theme';
import { Btn, H2, Pill, Progress, Row, Segmented, T, useWide } from './kit';
import { GoalChart, useGoals } from './GoalChart';
import { InlineBalance } from './InlineBalance';
import { fmtMonthYear } from '../core/dates';

function Grip({ move, name }: { move: (dy: number) => void; name: string }) {
  const C = usePalette();
  const [offset, set] = useState(0);
  const startY = useRef<number | undefined>(undefined);
  if (Platform.OS === 'web')
    return (
      <button
        type="button"
        aria-label={'Drag to reorder ' + name}
        aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
        style={{
          width: 32,
          background: 'transparent',
          border: 0,
          fontSize: 22,
          cursor: offset ? 'grabbing' : 'grab',
          touchAction: 'none',
          transform: 'translateY(' + offset + 'px)',
          color: offset ? C.gold : C.muted,
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          startY.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (startY.current !== undefined) set(e.clientY - startY.current);
        }}
        onPointerUp={(e) => {
          if (startY.current !== undefined) move(e.clientY - startY.current);
          startY.current = undefined;
          set(0);
        }}
        onLostPointerCapture={() => {
          startY.current = undefined;
          set(0);
        }}
        onKeyDown={(e) => {
          if (e.altKey && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            move(e.key === 'ArrowDown' ? 1 : -1);
          }
        }}
      >
        ⠿
      </button>
    );
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => set(g.dy),
    onPanResponderRelease: (_, g) => {
      move(g.dy);
      set(0);
    },
    onPanResponderTerminate: () => set(0),
  });
  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityLabel={'Drag to reorder ' + name}
      accessibilityRole="adjustable"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={{
        width: 32,
        minHeight: 52,
        justifyContent: 'center',
        transform: [{ translateY: offset }],
      }}
    >
      <T size={23} color={offset ? C.gold : C.muted}>
        ⠿
      </T>
    </View>
  );
}
function Percent({
  value,
  onChange,
  label,
  color,
  onStart,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  color: string;
  onStart: () => void;
}) {
  const C = usePalette();
  const [width, setWidth] = useState(1);
  const [text, set] = useState<string>();
  const slide = (x: number) => onChange(Math.max(0, Math.min(100, Math.round((x * 100) / width))));
  const pan = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: (e) => {
      onStart();
      slide(e.nativeEvent.locationX);
    },
    onPanResponderMove: (e) => slide(e.nativeEvent.locationX),
  });
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
      {Platform.OS === 'web' ? (
        <input
          aria-label={label + ' share'}
          type="range"
          min="0"
          max="100"
          value={value}
          onPointerDown={onStart}
          onFocus={onStart}
          onChange={(e) => onChange(e.target.valueAsNumber)}
          style={{ minWidth: 0, flex: 1, accentColor: color, height: 38 }}
        />
      ) : (
        <View
          {...pan.panHandlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label + ' share'}
          accessibilityValue={{ min: 0, max: 100, now: value }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            onStart();
            onChange(Math.max(0, Math.min(100, value + (e.nativeEvent.actionName === 'increment' ? 1 : -1))));
          }}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ flex: 1, height: 44, justifyContent: 'center' }}
        >
          <View pointerEvents="none" style={{ height: 6, borderRadius: 6, backgroundColor: C.line }}>
            <View
              style={{ height: 6, width: (value + '%') as `${number}%`, backgroundColor: color, borderRadius: 5 }}
            />
            <View
              style={{
                position: 'absolute',
                left: (value + '%') as `${number}%`,
                marginLeft: -8,
                top: -5,
                width: 16,
                height: 16,
                borderRadius: 9,
                backgroundColor: color,
              }}
            />
          </View>
        </View>
      )}
      <TextInput
        accessibilityLabel={label + ' percent'}
        value={text ?? String(value)}
        keyboardType="number-pad"
        selectTextOnFocus
        onFocus={onStart}
        onBlur={() => set(undefined)}
        onChangeText={(s) => {
          if (/^\d{0,3}$/.test(s) && +s <= 100) {
            set(s);
            if (s) onChange(+s);
          }
        }}
        style={{
          width: 48,
          height: 38,
          textAlign: 'center',
          marginLeft: 8,
          color: C.text,
          borderWidth: 1,
          borderColor: C.line,
          borderRadius: 8,
        }}
      />
      <T muted>%</T>
    </View>
  );
}
export function Goals({ overview = false }: { overview?: boolean }) {
  const C = usePalette();
  const { data, update, viewOnly } = useStore(),
    wide = useWide();
  const model = useGoals(),
    { plan, next, balance, rate } = model;
  const config = funding(data),
    base = useRef(config.percentages);
  const [history, setHistory] = useState(false);
  const positions = useRef<number[]>([]);
  const canEdit = !overview && !viewOnly;
  const save = (next: typeof config) => {
    update((d) => ({ ...d, settings: { ...d.settings, funding: next } }));
  };
  const move = (i: number, dy: number) => {
    const order = [...config.order],
      ys = positions.current;
    let to = i;
    if (Math.abs(dy) === 1) to = Math.max(0, Math.min(order.length - 1, i + dy));
    else
      ys.slice(0, order.length).forEach((y, j) => {
        if (Math.abs(y - ys[i] - dy) < Math.abs(ys[to] - ys[i] - dy)) to = j;
      });
    if (i !== to) {
      order.splice(to, 0, order.splice(i, 1)[0]);
      save({ ...config, order });
    }
  };
  const accounts = data.savings.accounts;
  const edit = (kind: string, id?: string) =>
    router.push({ pathname: '/edit', params: { kind, ...(id ? { id } : {}) } });
  const multi = accounts.length + (standalone(data) ? 1 : 0) > 1;
  const shown = config.percentages;
  return (
    <>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14 }}>
        <View style={{ flex: wide ? 1 : undefined }}>
          <T weight="medium">{next ? 'Left for ' + next.name : plan.length ? 'All goals reached' : 'Total saved'}</T>
          <T size={38} weight="semibold">
            {money(next ? next.remaining : balance)}
          </T>
        </View>
        <View style={{ flex: wide ? 1 : undefined }}>
          {multi && <T weight="semibold">Total savings · {money(savingsBalance(data))}</T>}
          {(standalone(data) || !accounts.length) && <InlineBalance savings />}
          {accounts.map((a) => (
            <View key={a.id}>
              <InlineBalance savings id={a.id} />
              {canEdit && <Pill title="Edit account" onPress={() => edit('account', a.id)} />}
            </View>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'stretch', gap: 20 }}>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 10 }}>
          <GoalChart model={model} />
          {!overview && (
            <>
              <Pill title={history ? 'Hide balance history' : 'Balance history'} onPress={() => setHistory(!history)} />
              {history &&
                data.savings.history
                  .slice()
                  .sort((a, b) => b.month.localeCompare(a.month))
                  .map((h) => (
                    <Row key={h.month} compact label={fmtMonthYear(h.month + '-01')} amount={money(h.total)} />
                  ))}
              {canEdit && <Btn kind="secondary" title="Add savings account" onPress={() => edit('account')} />}
            </>
          )}
        </View>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0, gap: 10 }}>
          <H2
            right={
              overview ? (
                <Pill
                  title="View account"
                  onPress={() => router.navigate({ pathname: '/savings', params: { tab: 'saving' } })}
                />
              ) : canEdit ? (
                <Pill title="+ Add goal" onPress={() => edit('goal')} />
              ) : null
            }
          >
            Savings goals
          </H2>
          {!plan.length && <T muted>Add a goal in Accounts to see your progress.</T>}
          {canEdit && plan.length > 1 && (
            <>
              <Segmented
                value={config.split ? 'split' : 'order'}
                options={[
                  { label: 'In order', value: 'order' },
                  { label: 'Split by %', value: 'split' },
                ]}
                onChange={(v) => save({ ...config, split: v === 'split' })}
              />
              {config.split ? (
                <>
                  <View style={{ height: 12, overflow: 'hidden', borderRadius: 7, flexDirection: 'row' }}>
                    {shown.map((n, i) =>
                      n > 0 ? <View key={i} style={{ flex: n, backgroundColor: plan[i].color }} /> : null,
                    )}
                  </View>
                  <T muted size={12}>
                    Goals at 0% wait in order until the split goals are funded.
                  </T>
                  <Pill
                    title="Split evenly"
                    onPress={() => save({ ...config, percentages: apportion(plan.map(() => 1)) })}
                  />
                </>
              ) : (
                <T muted size={12}>
                  Drag goals into priority order.
                </T>
              )}
            </>
          )}
          <View>
            {plan.map((g, i) => (
              <View
                key={g.id}
                onLayout={(e) => (positions.current[i] = e.nativeEvent.layout.y)}
                style={{ flexDirection: 'row', paddingVertical: 9, borderTopColor: C.line, borderTopWidth: 1 }}
              >
                {canEdit && plan.length > 1 && <Grip name={g.name} move={(dy) => move(i, dy)} />}
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <T color={g.color}>●</T>
                    <T weight="semibold" style={{ flex: 1 }}>
                      {g.name}
                    </T>
                    {canEdit ? (
                      <Pill title="Edit" onPress={() => edit('goal', g.id)} />
                    ) : (
                      <T size={13}>{g.remaining ? money(g.remaining) + ' left' : 'Funded'}</T>
                    )}
                  </View>
                  {canEdit && config.split && plan.length > 1 ? (
                    <Percent
                      value={shown[i]}
                      label={g.name}
                      color={g.color}
                      onStart={() => (base.current = config.percentages)}
                      onChange={(v) => {
                        const percentages = adjust(base.current, i, v);
                        save({ ...config, percentages });
                      }}
                    />
                  ) : (
                    <Progress color={g.color} label={g.name} pct={g.target ? (100 * g.saved) / g.target : 100} />
                  )}
                  <T size={13}>
                    {money(g.saved)} of {money(g.target)}
                    {canEdit && rate > 0 && g.share > 0 ? ' · ' + money(rate * g.share) + '/mo' : ''}
                  </T>
                  <T size={13} color={C.muted}>
                    {config.split && !g.weight && !g.share && g.remaining ? 'Queued · ' : ''}
                    {g.remaining && isFinite(g.eta) ? 'Est. ' : ''}
                    {g.date}
                  </T>
                </View>
              </View>
            ))}
          </View>
        </View>
      </View>
    </>
  );
}
