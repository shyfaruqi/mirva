import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useStore } from '../state/store';
import { Icon } from './icons';
import { T } from './kit';
import { usePalette } from './theme';

export function ShareStatus({ compact = false }: { compact?: boolean }) {
  const { household: h, portfolio, demo, failure, unsaved } = useStore();
  const C = usePalette();
  const linked = h.link?.account === portfolio.active;
  const checked = h.status === 'Folder checked' && !unsaved;
  const pending = h.status === 'Changes waiting to sync' || unsaved;
  const message = demo
    ? 'Sample budget'
    : failure
      ? 'Save failed'
      : !linked
        ? 'Local only'
        : h.conflicts.length
          ? 'Sync conflict'
          : h.running
            ? 'Checking…'
            : pending
              ? 'Sync pending'
              : checked
                ? h.link?.viewer
                  ? 'Read only'
                  : 'Connected'
                : !h.status || h.status === 'Folder connected'
                  ? 'Connecting…'
                  : 'Sync paused';
  const color = compact ? '#faf7ef' : failure ? C.red : !linked ? C.muted : checked ? C.green : C.gold;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Share"
      accessibilityHint={message}
      onPress={() => router.push('/share')}
      style={{
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        minHeight: 44,
        ...(compact ? { backgroundColor: '#162522', borderRadius: 10, paddingHorizontal: 10 } : {}),
      }}
    >
      <Icon name="share" size={17} color={compact ? '#edc58b' : C.gold} />
      <View>
        <T size={14} weight="semibold" color={compact ? '#faf7ef' : C.text}>
          Share
        </T>
        <T size={11} color={color}>
          ● {message}
        </T>
      </View>
    </Pressable>
  );
}
