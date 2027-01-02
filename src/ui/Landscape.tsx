import { ShareStatus } from './ShareStatus';
import { useState } from 'react';
import { Pressable, Text, View, Platform } from 'react-native';
import Svg, { Defs, G, Path, Circle, Use, LinearGradient, Stop, Rect } from 'react-native-svg';
import { T, useWide } from './kit';
import { usePalette } from './theme';
export function Landscape({ title, label, compact = false }: { title: string; label: string; compact?: boolean }) {
  const wide = useWide();
  return (
    <View
      style={{
        overflow: 'hidden',
        borderRadius: 16,
        backgroundColor: '#223331',
        minHeight: compact ? 90 : wide ? 126 : 98,
        justifyContent: 'center',
        padding: compact ? 14 : wide ? 26 : 16,
      }}
    >
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 0,
          width: compact && wide ? '45%' : '62%',
        }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 590 150" preserveAspectRatio="xMaxYMid slice">
          <Defs>
            <G id="mrv-tree">
              <Path d="M0 0L-6 15 -3 14 -9 25 -5 24 -12 36 -7 34 -14 47 14 47 7 34 12 36 5 24 9 25 3 14 6 15Z" />
              <Path d="M-1 43H1V55H-1Z" />
            </G>
          </Defs>
          <Circle fill="#f3c37b" cx="374" cy="64" r="36" />
          <Path
            d="M131 67h60m40-29h53m-32 6h57m68 1h61m-33-5h50m-66 24h47"
            fill="none"
            stroke="#223331"
            strokeWidth="2"
          />
          <Path
            d="M212 46q6-2 10 4 2-6 9-7m21-17q5 0 8 4 3-6 9-6m37 30q4-1 7 2 2-4 6-4"
            fill="none"
            stroke="#2d4942"
            strokeWidth="1.7"
          />
          <Path
            fill="#3e6059"
            d="M0 112L120 98 201 65 252 80 302 58 349 81 401 69 440 47 463 60 526 27 590 54V150H0Z"
          />
          <Path fill="#2d4942" d="M0 108Q92 66 176 91T343 95Q386 80 438 80L590 41V150H0Z" />
          <Path fill="#223331" d="M88 108Q200 102 314 100T535 97L542 150H100Z" />
          <G stroke="#f3c37b" strokeWidth="2" strokeLinecap="round">
            <Path d="M341 104h54m-42 5h28m-42 6h65m-70 7h44m-20 6h38m-48 7h24" />
          </G>
          <G fill="#162a25">
            <Path d="M10 93Q124 77 209 101T318 112Q210 109 202 119T277 134L320 150H0Z" />
            <Use href="#mrv-tree" transform="translate(192 68) scale(.7)" />
            <Use href="#mrv-tree" transform="translate(171 46) scale(1.16)" />
            <Use href="#mrv-tree" transform="translate(150 61) scale(.82)" />
            <Use href="#mrv-tree" transform="translate(227 90) scale(.45)" />
            <Path d="M321 150Q388 133 447 125L389 120Q474 111 438 105L402 101Q475 101 590 72V150Z" />
            <Use href="#mrv-tree" transform="translate(431 70) scale(.65)" />
            <Use href="#mrv-tree" transform="translate(422 80) scale(.48)" />
            <Use href="#mrv-tree" transform="translate(517 54) scale(.97)" />
            <Use href="#mrv-tree" transform="translate(535 38) scale(1.25)" />
            <Use href="#mrv-tree" transform="translate(561 17) scale(1.68)" />
            <Use href="#mrv-tree" transform="translate(584 36) scale(1.34)" />
          </G>
          <Path d="M445 102V83L461 66H489L505 84V100Z" fill="#f3c37b" />
          <Path
            fill="#162a25"
            d="M438 85L460 62H490L512 85H474L460 70 446 85ZM476 85H506V101H476ZM453 88H461V102H453Z"
          />
          <Path fill="#f3c37b" d="M482 88H489V95H482ZM494 88H501V95H494Z" />
          <Path
            d="M401 140q68-14 112-21m-64 28q79-25 126-24M123 117l44 3m-60 5l102 9"
            stroke="#3e6059"
            strokeWidth="1"
            opacity=".6"
            fill="none"
          />

          <Defs>
            <LinearGradient id="fade">
              <Stop offset="0" stopColor="#223331" />
              <Stop offset="1" stopColor="#223331" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect width={wide ? 190 : 405} height={150} fill="url(#fade)" />
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ flex: 1 }}>
          <T numberOfLines={1} size={11} weight="bold" color="#edc58b" style={{ letterSpacing: 1.4 }}>
            {label.toUpperCase()}
          </T>
          <Text
            style={{
              fontFamily: Platform.OS === 'android' ? 'serif' : 'Georgia',
              color: '#faf6ed',
              fontSize: wide ? 38 : 28,
            }}
          >
            {title}
          </Text>
        </View>
        {compact && (!wide || Platform.OS !== 'web') && <ShareStatus compact />}
      </View>
    </View>
  );
}
export function Help({ label, children }: { label: string; children: string }) {
  const C = usePalette();
  const [hover, setHover] = useState(false),
    [focus, setFocus] = useState(false),
    [open, setOpen] = useState(false);
  const shown = hover || focus || open;
  return (
    <View style={{ zIndex: shown ? 20 : 0 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'About ' + label}
        accessibilityState={{ expanded: shown }}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        onFocus={() => setFocus(true)}
        onBlur={() => {
          setFocus(false);
          setOpen(false);
        }}
        onPress={() => {
          setFocus(false);
          setOpen(!open);
        }}
        style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 36 }}
      >
        <T muted size={14}>
          {label}
        </T>
        <T
          size={12}
          color={C.gold}
          style={{ borderRadius: 9, borderWidth: 1, borderColor: C.gold, width: 18, height: 18, textAlign: 'center' }}
        >
          i
        </T>
      </Pressable>
      {shown && (
        <View
          testID="info-tooltip"
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: 36,
            left: 0,
            right: 0,
            maxWidth: 320,
            padding: 12,
            backgroundColor: C.bg,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: C.line,
            elevation: 8,
          }}
        >
          <T size={13}>{children}</T>
        </View>
      )}
    </View>
  );
}
