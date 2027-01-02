import { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View, useWindowDimensions, StyleSheet, Keyboard } from 'react-native';
import { Icon, type IconName } from './icons';
import { T } from './kit';
import { usePalette } from './theme';

const categoryIcons = new Map<string, IconName>([
  ['Housing', 'today'],
  ['Utilities', 'bolt'],
  ['Food', 'cart'],
  ['Transport', 'car'],
  ['Insurance', 'shield'],
  ['Subscriptions', 'repeat'],
  ['Health', 'health'],
  ['Family', 'family'],
  ['Loans', 'bills'],
]);
export const categoryIcon = (label?: string) => categoryIcons.get(label ?? '') ?? 'tag';

type Option = { value: string; label: string; icon?: IconName };
export function Dropdown({
  label,
  compact,
  value,
  options,
  onChange,
}: {
  label: string;
  compact?: boolean;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) {
  const C = usePalette();
  const anchor = useRef<React.ComponentRef<typeof Pressable>>(null);
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number }>();
  const { width, height } = useWindowDimensions();
  const selected = options.find((o) => o.value === value) ?? options[0];
  const close = () => setRect(undefined);
  const open = () => {
    Keyboard.dismiss();
    anchor.current?.measureInWindow((x, y, w, h) => setRect({ x, y, w, h }));
  };
  const above = (rect?.y ?? 0) - 16;
  const below = height - (rect?.y ?? 0) - (rect?.h ?? 0) - 16;
  const up = below < Math.min(340, options.length * 48 + 2) && above > below;
  const w = Math.min(width - 24, Math.max(rect?.w ?? 0, 190));
  const content = (o: Option) => (
    <>
      {o.icon && <Icon name={o.icon} color={C.gold} size={18} />}
      <T style={{ flex: 1 }}>{o.label}</T>
    </>
  );
  return (
    <View style={{ gap: 6 }}>
      {!compact && (
        <T muted size={13}>
          {label}
        </T>
      )}
      <Pressable
        ref={anchor}
        onPress={open}
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityValue={{ text: selected.label }}
        accessibilityState={{ expanded: !!rect }}
        aria-expanded={!!rect}
        style={[
          s.row,
          { borderWidth: 1, borderRadius: 12, borderColor: rect ? C.gold : C.line, backgroundColor: C.surface },
        ]}
      >
        {content(selected)}
        <Icon name="down" size={18} color={C.muted} />
      </Pressable>
      {rect && (
        <Modal transparent visible onRequestClose={close}>
          <Pressable
            accessible={false}
            onPress={close}
            style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.22)' }]}
          />
          <View
            style={{
              position: 'absolute',
              left: Math.max(12, Math.min(width - w - 12, rect.x)),
              width: w,
              ...(up ? { bottom: height - rect.y + 5 } : { top: rect.y + rect.h + 5 }),
              maxHeight: Math.min(386, up ? above : below),
              borderRadius: 12,
              borderWidth: 1,
              borderColor: '#484946',
              backgroundColor: '#242525',
              overflow: 'hidden',
            }}
          >
            <ScrollView keyboardShouldPersistTaps="handled">
              {options.map((o) => (
                <Pressable
                  key={o.value}
                  accessibilityRole="button"
                  accessibilityLabel={o.label}
                  accessibilityState={{ selected: o.value === value }}
                  onPress={() => {
                    close();
                    onChange(o.value);
                  }}
                  style={({ pressed }) => [
                    s.row,
                    { backgroundColor: pressed || o.value === value ? C.goldSoft : 'transparent' },
                  ]}
                >
                  {content(o)}
                  {o.value === value && <Icon name="check" size={18} color={C.gold} />}
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Modal>
      )}
    </View>
  );
}
const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
});
