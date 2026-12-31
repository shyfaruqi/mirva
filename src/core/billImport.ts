import { linkedCard } from './cards';
import { newId } from './actions';
import { addDays, fromISO, toISO } from './dates';
import { nextDueDate } from './forecast';
import { validMoney } from './money';
import type { Bill, Loan, MirvaData } from './types';

type Entry = Omit<Bill, 'id'> | Omit<Loan, 'id'>;
export type ImportRow = { line: number; source: string } & ({ item: Entry; issue?: never } | { issue: string; item?: never });

// A Bill Plan row has one funding column per payment source. Never add its
// calculated amount a second time, or treat a card charge as a checking debit.
function spreadsheetBill(cells: string[], sources: string[], today: string): Entry | string {
  const [name, day] = cells;
  if (!name || name.length > 200 || !/^\d{1,2}$/.test(day) || Number(day) < 1 || Number(day) > 31)
    return 'Check the bill name and day (1–31).';
  const amounts = sources
    .map((source, i) => ({ source, value: (cells[i + 2] ?? '').replace(/\s/g, '') }))
    .filter((x) => x.value && !/^\$?[-–—]$/.test(x.value));
  if (amounts.some((x) => !validMoney(x.value))) return 'Check the payment columns for a valid amount.';
  const funded = amounts.filter((x) => Number(x.value.replace(/[$,]/g, '')) > 0);
  if (funded.length !== 1) return 'Use one positive payment amount per row.';
  const [{ source, value }] = funded;
  return {
    name,
    amount: Number(value.replace(/[$,]/g, '')),
    cadence: { kind: 'monthly', day: Number(day) },
    startDate: nextDueDate(Number(day), today),
    autopay: /\b(auto[ -]?pay|automatic)\b/i.test(name),
    estimate: false,
    weekend: 'none',
    cardSource: /^(cash|checking)$/i.test(source) ? undefined : source,
  };
}

function parseLine(source: string, today: string): Entry | string {
  if (/-\$?\d/.test(source.replace(/\b\d{4}-\d\d-\d\d\b/g, '')) || /\$-/.test(source)) return 'Use positive amounts.';
  // Protect thousands separators before splitting spreadsheet columns.
  let rest = source
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
    .replace(/[|,;\t"]/g, ' ')
    .replace(/^[•*-]\s+/, '')
    .trim();
  const take = (pattern: RegExp) => {
    const match = rest.match(pattern);
    if (match) rest = rest.replace(pattern, ' ');
    return match;
  };
  const autopay = !!take(/\bauto[ -]?pay\b/i);
  const estimate = !!take(/\bestimate[d]?\b|~/i);
  const frequency =
    take(/\b(monthly|every month|once|one[- ]time|weekly|biweekly|quarterly|yearly)\b/i)?.[0].toLowerCase() ?? 'monthly';
  const balance = take(/\bbalance\s*:?\s*\$?(\d+(?:\.\d{1,2})?)\b/i)?.[1];
  const left = take(/\b(\d+)\s+payments?\s+(?:left|remaining)\b/i)?.[1];
  const apr = take(/\b(\d+(?:\.\d{1,2})?)\s*%(?:\s*apr\b)?/i)?.[1];
  const date = take(/\b(?:19|20|21)\d{2}-\d{2}-\d{2}\b/)?.[0];
  const ordinal = date
    ? undefined
    : (take(/\b(?:due\s+(?:on\s+)?(?:the\s+)?|on\s+(?:the\s+)?)(\d{1,2})(?:st|nd|rd|th)?\b(?![.\/])/i)?.[1] ??
      take(/\b(\d{1,2})(?:st|nd|rd|th)\b/i)?.[1]);
  const amount = (take(/\$\s*\d+(?:\.\d+)?/)?.[0] ?? take(/\b\d+(?:\.\d+)?\b/)?.[0])?.replace(/[$\s]/g, '');
  const day = date ? Number(date.slice(-2)) : Number(ordinal ?? take(/(?<![.\d])\b\d{1,2}\b(?![.\/])/)?.[0]);
  if (!amount || !validMoney(amount) || Number(amount) <= 0) return 'Enter a positive amount with up to two decimals.';
  if (!(day >= 1 && day <= 31)) return 'Include a due day from 1 to 31 or a date like 2028-05-15.';
  if (date && (toISO(fromISO(date)) !== date || date < today)) return 'Use a valid date today or later.';
  const name = rest
    .replace(/\b(?:due|on|the|of each month|of every month|every month)\b(?=\s*[:–—-]*\s*$)/gi, '')
    .replace(/[\s:–—-]+$/g, '')
    .replace(/^\s*[:–—-]+\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (
    !/\p{L}/u.test(name) ||
    name.length > 200 ||
    /[$%~]|\b\d+\b|\b(?:due|balance|payments|weekly|monthly|once|yearly)\b/i.test(name)
  )
    return 'Check the name, amount and due date. Remove extra numbers or instructions.';
  const startDate = date ?? nextDueDate(day, today);
  const monthly = frequency === 'monthly' || frequency === 'every month';
  if (balance || left || apr) {
    if (
      !monthly ||
      estimate ||
      !balance ||
      !validMoney(balance) ||
      !Number(balance) ||
      !left ||
      !(Number(left) >= 1 && Number(left) <= 1200) ||
      !validMoney(apr ?? '0')
    )
      return 'For a monthly loan include balance and payments left, e.g. balance $6000 20 payments left.';
    return {
      name,
      payment: Number(amount),
      dueDay: day,
      balance: Number(balance),
      paymentsLeft: Number(left),
      apr: Number(apr ?? 0),
      countedThrough: addDays(startDate, -1),
    };
  }
  const bill = { name, amount: Number(amount), autopay, estimate, weekend: 'none' as const, startDate };
  if (monthly) return { ...bill, cadence: { kind: 'monthly', day } };
  if (!date) return 'Include a full YYYY-MM-DD date for this schedule.';
  if (frequency === 'weekly' || frequency === 'biweekly' || frequency === 'quarterly' || frequency === 'yearly')
    return { ...bill, cadence: { kind: frequency, anchor: date } };
  return { ...bill, cadence: { kind: 'once', date } };
}

export function reviewBills(text: string, data: MirvaData, today: string): ImportRow[] {
  const key = (item: Entry) => {
    const when =
      'payment' in item ? item.dueDay : item.cadence.kind === 'monthly' ? item.cadence.day : JSON.stringify(item.cadence);
    return item.name.trim().replace(/\s+/g, ' ').toLowerCase() + '|' + when;
  };
  const seen = new Set([...data.bills, ...data.loans].map(key));
  let sources: string[] | undefined;
  const rows: ImportRow[] = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const source = raw.trim();
    if (!source || (!rows.length && /^(?:bill|name|bill name)[\s,|;]+amount[\s,|;]+due(?: day| date)?$/i.test(source)))
      continue;
    const row = { line: index + 1, source };
    const cells = raw.split('\t').map((s) => s.trim());
    if (/^(bill|name)$/i.test(cells[0]) && /^(day|date|due day)$/i.test(cells[1]) && /^(cash|checking)$/i.test(cells[2])) {
      const end = cells.findIndex((s, i) => i > 2 && /^(pays with|amount|on expenses|)$/i.test(s));
      sources = cells.slice(2, end < 0 ? undefined : end);
      continue;
    }
    if (!sources && cells.length >= 4 && cells.some((c) => !c)) {
      rows.push({ ...row, issue: 'Include the column headings so Mirva can identify cash and card charges.' });
      continue;
    }
    const item = sources ? spreadsheetBill(cells, sources, today) : parseLine(source, today);
    if (typeof item === 'string') rows.push({ ...row, issue: item });
    else if (seen.has(key(item)))
      rows.push({ ...row, issue: 'Already listed for this day. Rename it if this is a different bill.' });
    else {
      rows.push({ ...row, item });
      seen.add(key(item));
    }
  }
  return rows;
}

export function importBills(data: MirvaData, rows: ImportRow[]): MirvaData {
  const bills = [...data.bills],
    loans = [...data.loans];
  for (const { item } of rows) {
    if (!item) continue;
    if ('payment' in item) loans.push({ ...item, id: newId('loan') });
    else {
      const bill = { ...item, id: newId('bill') };
      bills.push({ ...bill, cardId: linkedCard(bill, data.cards)?.id });
    }
  }
  return { ...data, bills, loans };
}
