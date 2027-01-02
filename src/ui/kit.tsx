import { currencyInput } from '../core/money';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './icons';
import { usePalette, C as dark, light, F, WIDE } from './theme';

export function useWide() {
  return useWindowDimensions().width >= WIDE;
}

/** A scrolling page with the brand background, safe-area padding and a readable max width on desktop. */
export function Screen({
  children,
  title,
  right,
  back,
  maxWidth = 640,
  footer,
}: {
  children: ReactNode;
  title?: string;
  right?: ReactNode;
  back?: string;
  maxWidth?: number;
  footer?: ReactNode;
}) {
  const C = usePalette();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: C.bg }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + (wide ? 28 : 12),
          paddingBottom: 32,
          paddingHorizontal: wide ? 28 : 20,
          alignItems: 'center',
        }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ width: '100%', maxWidth, gap: 14 }}>
          {back ? <BackLink label={back} /> : null}
          {title ? (
            <View style={s.titleRow}>
              <Text style={s.h1} accessibilityRole="header">
                {title}
              </Text>
              {right}
            </View>
          ) : null}
          {children}
        </View>
      </ScrollView>
      {footer ? (
        <View style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 12, paddingTop: 8, alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth }}>{footer}</View>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

export function BackLink({ label }: { label: string }) {
  const C = usePalette();
  const s = useStyles();
  return (
    <Pressable
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      accessibilityRole="link"
      style={s.back}
      hitSlop={8}
    >
      <Icon name="back" size={20} color={C.gold} />
      <Text style={{ color: C.gold, fontFamily: F.medium, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );
}

export function Card({
  children,
  style,
  pad = 16,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  pad?: number;
}) {
  const s = useStyles();
  return <View style={[s.card, { padding: pad }, style]}>{children}</View>;
}

export function H2({ children, right }: { children: string; right?: ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.h2Row}>
      <Text style={s.h2}>{children}</Text>
      {typeof right === 'string' ? <Text style={s.small}>{right}</Text> : right}
    </View>
  );
}

export function T({
  children,
  style,
  muted,
  size = 14,
  weight = 'regular',
  color,
  selectable,
  numberOfLines,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
  muted?: boolean;
  size?: number;
  weight?: keyof typeof F;
  color?: string;
  selectable?: boolean;
  numberOfLines?: number;
}) {
  const C = usePalette();
  return (
    <Text
      selectable={selectable}
      numberOfLines={numberOfLines}
      style={[
        {
          color: color ?? (muted ? C.muted : C.text),
          fontSize: size,
          fontFamily: F[weight],
          lineHeight: Math.round(size * 1.4),
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

/** A list row: label and sub-line on the left, amount on the right. */
export function Row({
  struck = false,
  compact = false,
  label,
  sub,
  amount,
  amountColor,
  last,
  onPress,
  left,
  right,
  accessibilityLabel,
}: {
  struck?: boolean;
  compact?: boolean;
  label: string;
  sub?: string;
  amount?: string;
  amountColor?: string;
  last?: boolean;
  onPress?: () => void;
  left?: ReactNode;
  right?: ReactNode;
  accessibilityLabel?: string;
}) {
  const s = useStyles();
  const body = (
    <View style={[s.row, compact && { paddingVertical: 3, gap: 8 }, !last && s.rowLine]}>
      {left}
      <View style={{ flex: 1, minWidth: 0, gap: compact ? 0 : 2 }}>
        <T
          muted={struck}
          style={struck ? { textDecorationLine: 'line-through' } : undefined}
          size={compact ? 13 : 15}
          weight="medium"
        >
          {label}
        </T>
        {sub ? (
          <T muted size={compact ? 12 : 13}>
            {sub}
          </T>
        ) : null}
      </View>
      {amount ? (
        <T size={compact ? 13 : 15} weight="semibold" color={amountColor}>
          {amount}
        </T>
      ) : null}
      {right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label}${amount ? ', ' + amount : ''}`}
      style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
    >
      {body}
    </Pressable>
  );
}

export function Btn({
  title,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const C = usePalette();
  const s = useStyles();
  const primary = kind === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        s.btn,
        primary ? { backgroundColor: C.gold } : { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line },
        disabled && { opacity: 0.5 },
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} size={18} color={primary ? C.onGold : C.text} /> : null}
      <Text
        style={{
          color: primary ? C.onGold : kind === 'danger' ? C.red : C.text,
          fontFamily: F.semibold,
          fontSize: 16,
          flexShrink: 1,
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export function IconBtn({
  icon,
  label,
  onPress,
  filled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  filled?: boolean;
}) {
  const C = usePalette();
  const s = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        s.iconBtn,
        filled ? { backgroundColor: C.gold, borderWidth: 0 } : null,
        pressed && { opacity: 0.8 },
      ]}
    >
      <Icon name={icon} size={filled ? 22 : 20} color={filled ? C.onGold : C.text} stroke={filled ? 2.2 : 1.8} />
    </Pressable>
  );
}

export function Pill({ title, on, onPress }: { title: string; on?: boolean; onPress: () => void }) {
  const C = usePalette();
  const s = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      style={[s.pill, on && { borderColor: C.gold, backgroundColor: C.goldSoft }]}
    >
      <Text style={{ color: C.text, fontFamily: on ? F.semibold : F.medium, fontSize: 14 }}>{title}</Text>
    </Pressable>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  label?: string;
}) {
  const C = usePalette();
  const s = useStyles();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={s.seg}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[s.segItem, on && { backgroundColor: C.gold }]}
          >
            <Text
              style={{
                color: on ? C.onGold : C.text,
                fontFamily: on ? F.semibold : F.medium,
                fontSize: 14,
                textAlign: 'center',
              }}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboard = 'default',
  big,
  hint,
  autoFocus,
  currency,
}: {
  label: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  keyboard?: 'default' | 'decimal-pad' | 'number-pad';
  big?: boolean;
  hint?: string;
  autoFocus?: boolean;
  currency?: 'signed' | 'positive';
}) {
  const s = useStyles();
  return (
    <View style={{ gap: 6 }}>
      <T muted size={13}>
        {label}
      </T>
      <View
        style={
          currency
            ? [s.input, { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: big ? 56 : 48 }]
            : undefined
        }
      >
        {currency && (
          <T weight="semibold" size={big ? 24 : 16}>
            $
          </T>
        )}
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={(raw) => onChangeText(currency ? currencyInput(value, raw, currency === 'signed') : raw)}
          placeholder={placeholder}
          placeholderTextColor="#6E6A61"
          keyboardType={keyboard}
          autoFocus={autoFocus}
          style={[
            s.input,
            currency && { flex: 1, minWidth: 0, minHeight: 42, paddingHorizontal: 0, borderWidth: 0 },
            big && { fontSize: 24, fontFamily: F.semibold },
          ]}
        />
      </View>
      {hint ? (
        <T muted size={12}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Toggle({
  label,
  sub,
  value,
  onChange,
  last,
}: {
  label: string;
  sub?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) {
  const C = usePalette();
  return (
    <Row
      label={label}
      sub={sub}
      last={last}
      right={
        <Switch
          value={value}
          onValueChange={onChange}
          trackColor={{ true: C.gold, false: C.line }}
          thumbColor={C.text}
          {...({ activeThumbColor: C.text, activeTrackColor: C.gold } as object)}
          accessibilityLabel={label}
        />
      }
    />
  );
}

export function Chip({ text, gold }: { text: string; gold?: boolean }) {
  const C = usePalette();
  const s = useStyles();
  return (
    <View style={[s.chip, gold && { backgroundColor: C.goldSoft }]}>
      <Text style={{ fontSize: 11, fontFamily: F.semibold, color: gold ? C.gold : C.muted }}>{text}</Text>
    </View>
  );
}

export function Progress({ pct, color: customColor, label }: { pct: number; color?: string; label: string }) {
  const C = usePalette();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}
      style={{ height: 6, borderRadius: 3, backgroundColor: C.line }}
    >
      <View
        style={{
          height: 6,
          borderRadius: 3,
          backgroundColor: customColor ?? C.green,
          width: `${Math.max(0, Math.min(100, pct))}%`,
        }}
      />
    </View>
  );
}

export function Note({
  icon = 'check',
  color: customColor,
  title,
  children,
}: {
  icon?: IconName;
  color?: string;
  title: string;
  children?: ReactNode;
}) {
  const C = usePalette();
  return (
    <Card pad={14}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <View style={{ paddingTop: 2 }}>
          <Icon name={icon} size={18} color={customColor ?? C.green} stroke={2.2} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T weight="medium">{title}</T>
          {typeof children === 'string' ? (
            <T muted size={13}>
              {children}
            </T>
          ) : (
            children
          )}
        </View>
      </View>
    </Card>
  );
}

const stylesFor = (C: typeof dark) =>
  StyleSheet.create({
    h1: { color: C.text, fontFamily: F.bold, fontSize: 28, letterSpacing: -0.5 },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
    back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, alignSelf: 'flex-start' },
    card: { backgroundColor: C.surface, borderRadius: 16, borderWidth: 1, borderColor: C.line },
    h2Row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 },
    h2: { color: C.text, fontFamily: F.semibold, fontSize: 16, flexShrink: 1 },
    small: { color: C.muted, fontFamily: F.regular, fontSize: 13 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, minHeight: 48 },
    rowLine: { borderBottomWidth: 1, borderBottomColor: C.line },
    btn: {
      minHeight: 44,
      borderRadius: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 18,
    },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pill: {
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.surface,
      justifyContent: 'center',
    },
    seg: {
      flexDirection: 'row',
      gap: 4,
      padding: 4,
      borderRadius: 12,
      backgroundColor: C.surface,
      borderWidth: 1,
      borderColor: C.line,
    },
    segItem: {
      flex: 1,
      minHeight: 44,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
    },
    input: {
      minHeight: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.line,
      backgroundColor: C.surface,
      color: C.text,
      fontFamily: F.regular,
      fontSize: 16,
      paddingHorizontal: 14,
    },
    chip: { backgroundColor: C.line, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  });
const darkStyles = stylesFor(dark),
  lightStyles = stylesFor(light);
const useStyles = () => (usePalette() === dark ? darkStyles : lightStyles);
