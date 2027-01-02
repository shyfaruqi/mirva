import { useRef, useState, type CSSProperties } from 'react';
import type { DateProps } from './DateField';
import { addMonths, daysInMonth, fromISO, fmtMonthYear, today, addDays, fmtLong } from '../core/dates';
import { usePalette } from './theme';

export function DateField({ label, value, onChange, min, max }: DateProps) {
  const C = usePalette();
  const dialog = useRef<HTMLDialogElement>(null);
  const [month, setMonth] = useState(value.slice(0, 7) + '-01');
  const first = fromISO(month);
  const count = daysInMonth(first.getFullYear(), first.getMonth());
  const out = (date: string) => !!((min && date < min) || (max && date > max));
  const pick = (date: string) => {
    if (out(date)) return;
    dialog.current?.close();
    onChange(date);
  };
  const button: CSSProperties = {
    border: 0,
    borderRadius: 9,
    padding: 0,
    font: 'inherit',
    color: C.text,
    background: 'transparent',
    minHeight: 40,
    cursor: 'pointer',
  };
  const row: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between' };
  return (
    <div style={{ color: C.muted, fontSize: 13 }}>
      {label}
      <button
        type="button"
        aria-label={label}
        aria-haspopup="dialog"
        style={{
          ...button,
          ...row,
          fontSize: 15,
          width: '100%',
          border: '1px solid ' + C.line,
          padding: '0 12px',
          minHeight: 46,
          marginTop: 6,
        }}
        onClick={() => {
          setMonth(value.slice(0, 7) + '-01');
          dialog.current?.showModal();
        }}
      >
        {fromISO(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          stroke={C.gold}
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <rect x="2" y="4" width="16" height="14" rx="3" />
          <path d="M6 2v5m8-5v5M2 9h16" />
        </svg>
      </button>
      <dialog
        aria-label={label}
        ref={dialog}
        style={{
          background: C.surface,
          color: C.text,
          boxSizing: 'border-box',
          borderRadius: 16,
          border: '1px solid ' + C.line,
          padding: 12,
          width: 'min(332px,96vw)',
          fontSize: 14,
          boxShadow: '0 12px 64px #0008',
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div style={row}>
          {([-1, 0, 1] as const).map((offset) =>
            offset === 0 ? (
              <strong key={0} aria-live="polite">
                {fmtMonthYear(month)}
              </strong>
            ) : (
              <button
                key={offset}
                type="button"
                style={{ ...button, width: 44, fontSize: 24, color: C.gold }}
                aria-label={offset < 0 ? 'Previous month' : 'Next month'}
                onClick={() => setMonth(addMonths(month, offset))}
              >
                {offset < 0 ? '‹' : '›'}
              </button>
            ),
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', textAlign: 'center', gap: 2 }}>
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((day) => (
            <small key={day} style={{ color: C.muted, paddingBlock: 6 }}>
              {day}
            </small>
          ))}
          {Array.from({ length: count }, (_, i) => {
            const date = addDays(month, i);
            return (
              <button
                type="button"
                key={date}
                aria-label={fmtLong(date)}
                aria-pressed={value === date}
                disabled={out(date)}
                onClick={() => pick(date)}
                style={{
                  ...button,
                  gridColumn: i === 0 ? first.getDay() + 1 : undefined,
                  opacity: out(date) ? 0.35 : 1,
                  cursor: out(date) ? 'default' : 'pointer',
                  background: date === value ? C.gold : date === today() ? C.goldSoft : 'transparent',
                  color: date === value ? C.onGold : C.text,
                }}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        <div style={row}>
          <button
            type="button"
            style={{ ...button, color: C.gold, paddingInline: 8 }}
            disabled={out(today())}
            onClick={() => pick(today())}
          >
            Today
          </button>
          <button type="button" style={{ ...button, paddingInline: 8 }} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
        </div>
      </dialog>
    </div>
  );
}
