import { createContext, useContext } from 'react';
export const C = {
  bg: '#151918',
  surface: '#212723',
  line: '#353d38',
  text: '#FAF7EF',
  muted: '#b1bbb5',
  gold: '#edc58b',
  goldSoft: 'rgba(217,183,131,0.14)',
  debit: '#FFAC91',
  green: '#9CCFA4',
  red: '#E8907E',
  onGold: '#1A1B1B',
};

export const light: typeof C = {
  bg: '#fcfaf5',
  surface: '#f1f1e9',
  line: '#d4d9d1',
  text: '#1b302c',
  muted: '#52625c',
  gold: '#805221',
  goldSoft: '#f3e6cf',
  debit: '#a44129',
  green: '#1d7056',
  red: '#aa352c',
  onGold: '#fffdf7',
};
export const Palette = createContext(C);
export const usePalette = () => useContext(Palette);
export const cashColor = (amount: number, palette: typeof C = C) =>
  amount > 0 ? palette.green : amount < 0 ? palette.debit : palette.text;

export const F = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

/** Screens wider than this get the desktop layout (sidebar, two columns). */
export const WIDE = 900;

export function money(n: number, opts: { sign?: boolean; cents?: boolean } = {}): string {
  const abs = Math.abs(n);
  const showCents = opts.cents ?? Math.round(abs * 100) % 100 !== 0;
  const s = abs.toLocaleString('en-US', {
    minimumFractionDigits: showCents ? 2 : 0,
    maximumFractionDigits: showCents ? 2 : 0,
  });
  if (n < 0) return `−$${s}`;
  return `${opts.sign ? '+' : ''}$${s}`;
}

export function parseMoney(s: string): number {
  const n = Number(String(s).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}
