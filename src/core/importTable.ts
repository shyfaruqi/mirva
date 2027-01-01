import { fromISO, toISO } from './dates';
import { nextDueDate } from './forecast';
import { validMoney } from './money';
import type { Bill, Income, CreditCard, Cadence } from './types';

export const fields = {
  ignore: 'Ignore',
  name: 'Name',
  day: 'Due day or date',
  amount: 'Amount',
  cash: 'Checking amount',
  fund: 'Card amount (heading is card name)',
  source: 'Paid from',
  category: 'Category',
  frequency: 'How often',
  estimate: 'Actual or estimate',
  kind: 'Item type',
  balance: 'Card balance',
  minimum: 'Minimum payment',
  apr: 'APR',
};
export type Field = keyof typeof fields;
export type Kind = 'bill' | 'income' | 'card';
export type Mapping = { columns: Field[]; kind: Kind; header: boolean };
export type Table = { rows: string[][]; mapping: Mapping; error?: string };
const aliases: Partial<Record<Field, string>> = {
  name: 'name|title|item|item name|description|bill|bill name|expense|expense name|vendor|merchant|company|payee|provider|service|card name|employer|paycheck|income source|account name|credit card name|biller',
  day: 'day|date|when|due|due day|due date|day due|day of month|payment date|payment day|next due|next due date|payday|pay date|billing day|bill date|date due|payment due date|start date',
  amount:
    'amount|amt|cost|price|payment|value|amount due|monthly amount|monthly cost|bill amount|payment amount|monthly payment|total|planned|net pay|salary|take home pay|pay amount|debit',
  source: 'paid from|paid with|pays with|payment method|method|source|funding source|pay from|payment source|account|pay with',
  category: 'category|group|budget category|expense category',
  frequency: 'frequency|how often|repeat|recurrence|schedule|cadence|interval|billing cycle',
  kind: 'type|kind|item type|transaction type',
  estimate: 'estimate|estimated|amount type',
  cash: 'cash|checking|cash amount|checking amount',
  balance: 'balance|current balance|card balance|outstanding balance|owed|amount owed|full balance',
  minimum: 'minimum|minimum payment|min payment|min due|minimum due',
  apr: 'apr|interest rate|annual percentage rate',
};
const norm = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
function guess(s: string): Field {
  const n = norm(s).replace(/ (usd|cad|gbp)$/, '');
  return (Object.keys(aliases) as Field[]).find((k) => aliases[k]?.split('|').includes(n)) ?? 'ignore';
}

// Quoted fields can contain delimiters, doubled quotes and line breaks.
function split(text: string, delimiter: string) {
  const rows: string[][] = [];
  let cell = '',
    quoted = false,
    row: string[] = [];
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n';
    if (c === '"' && quoted && text[i + 1] === '"') {
      cell += '"';
      i++;
    } else if (c === '"' && (quoted || !cell.trim())) quoted = !quoted;
    else if (!quoted && (c === delimiter || c === '\n')) {
      row.push(cell.trim());
      cell = '';
      if (c === '\n') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  return { rows, quoted };
}
export function detectTable(text: string, force = false): Table | undefined {
  const clean = text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trimEnd();
  const line = clean.trimStart().split('\n')[0];
  const delimiter = ['\t', ';', '|', ','].find((c) => line.includes(c));
  if (!delimiter) return;
  const { rows, quoted } = split(clean, delimiter);
  const first = rows[0] ?? []; // Keep blank headings aligned with their columns.
  const labels = first.map(norm);
  const columns = first.map(guess);
  const kind: Kind =
    columns.includes('balance') && labels.some((x) => /card|^minimum/.test(x))
      ? 'card'
      : labels.some((x) => /^(paycheck|net pay|employer|salary|income source)$/.test(x))
        ? 'income'
        : 'bill';
  const card = labels.findIndex((x) => x === 'card' || x === 'credit card');
  if (card >= 0) columns[card] = kind === 'card' ? 'name' : 'source';
  const cash = columns.indexOf('cash');
  if (cash >= 0 && columns.includes('day') && columns.includes('name')) {
    for (let i = cash + 1; i < columns.length; i++) {
      if (columns[i] !== 'ignore' || !first[i] || /^(notes?|memo|status|on expenses|paid|comments?)$/.test(labels[i])) break;
      if (rows.slice(1).some((r) => r[i] && validMoney(r[i]))) columns[i] = 'fund';
    }
  }
  const recognized = columns.some((x) => x !== 'ignore');
  const header = first.every((v) => !/^\$?-?\d/.test(v)) && (recognized || first.every((v) => !/\d/.test(v)));
  const regularGrid = first.length >= 3 && rows.length > 1 && rows.every((row) => row.length === first.length);
  if (
    !force &&
    !regularGrid &&
    (!header || (!recognized && (rows.length < 2 || first.length < 2 || rows[1].length !== first.length)))
  )
    return;
  return {
    rows,
    mapping: { columns, kind, header },
    error: quoted ? 'Close the quoted field before importing.' : first.length > 32 ? 'Use up to 32 columns.' : undefined,
  };
}
export function mappingIssue({ columns, kind }: Mapping) {
  const assigned = columns.filter((x) => x !== 'ignore' && x !== 'fund');
  if (new Set(assigned).size !== assigned.length) return 'Choose just one column for each field.';
  if (!columns.includes('name') || !columns.includes('day')) return 'Choose a name and a due day or date.';
  if (kind === 'card' && !columns.includes('balance')) return 'Choose the card balance column.';
  if (kind !== 'card' && !columns.some((x) => ['amount', 'cash', 'fund'].includes(x))) return 'Choose the amount column.';
  if (kind !== 'card' && !columns.includes('kind') && columns.some((x) => ['balance', 'minimum', 'apr'].includes(x)))
    return 'Choose Credit cards or ignore the card details.';
}
export type TableItem = Omit<Bill, 'id'> | Omit<Income, 'id'> | Omit<CreditCard, 'id'>;
export function mappedItem(cells: string[], head: string[], map: Mapping, today: string): TableItem | string {
  const { columns } = map;
  if (cells.slice(columns.length).some(Boolean)) return 'More values than headings. Check commas and quotes.';
  const get = (field: Field) => cells[columns.indexOf(field)] ?? '';
  const name = get('name');
  if (!name || name.length > 200 || /^(sub)?total$/i.test(name) || cells.some((c) => c.length > 4096))
    return 'Check the item name and field lengths.';
  const type = norm(get('kind') || map.kind);
  const raw = get('day').replace(/(st|nd|rd|th)( of each month)?$/i, '');
  const us = raw.match(/^(\d\d?)\/(\d\d?)\/(\d{4})$/);
  const date = us
    ? us[3] + '-' + us[1].padStart(2, '0') + '-' + us[2].padStart(2, '0')
    : /^(19|20|21)\d\d-\d\d-\d\d$/.test(raw)
      ? raw
      : undefined;
  const day = date ? Number(date.slice(-2)) : /^\d{1,2}$/.test(raw) ? Number(raw) : 0;
  if (!day || day > 31 || (date && (!/^(19|20|21)/.test(date) || toISO(fromISO(date)) !== date)))
    return 'Use a day (1–31), YYYY-MM-DD or MM/DD/YYYY.';
  const money = (v: string) => (validMoney(v) ? Number(v.replace(/[$,]/g, '')) : NaN);
  if (/^(card|credit card)$/.test(type)) {
    const fullBalance = money(get('balance')),
      minimum = money(get('minimum') || '0'),
      apr = Number((get('apr') || '0').replace(/%$/, ''));
    if (![fullBalance, minimum, apr].every((x) => Number.isFinite(x) && x >= 0 && x <= 1e10))
      return 'Check the balance, minimum and APR.';
    return { name, fullBalance, minimum, apr, statementBalance: 0, dueDay: day, active: true, plan: 'minimum' };
  }
  let source = get('source'),
    amount = money(get('amount'));
  if (columns.includes('cash') || columns.includes('fund')) {
    const payments = columns.flatMap((col, i) => {
      if (!['cash', 'fund'].includes(col) || !cells[i] || /^\$?[-–—]$/.test(cells[i])) return [];
      const value = money(cells[i].replace(/\s/g, ''));
      return value === 0 ? [] : [{ value, account: col === 'cash' ? 'Checking' : head[i] }];
    });
    if (payments.length !== 1 || !payments[0].account) return 'Use one positive payment amount per row.';
    amount = payments[0].value;
    source = payments[0].account;
    if (get('amount') && money(get('amount')) !== amount) return 'Payment and total disagree.';
  }
  if (!(amount > 0)) return 'Enter a positive amount with up to two decimals.';
  const freq = norm(get('frequency') || 'monthly');
  let cadence: Cadence;
  if (/^(monthly|every month|month|mo)$/.test(freq)) cadence = { kind: 'monthly', day };
  else if (!date) return 'Use a full date for this schedule.';
  else if (/^(once|one time)$/.test(freq)) cadence = { kind: 'once', date };
  else if (/^(biweekly|bi weekly|every 2 weeks|fortnightly)$/.test(freq)) cadence = { kind: 'biweekly', anchor: date };
  else if (freq === 'every week') cadence = { kind: 'weekly', anchor: date };
  else if (freq === 'annually' || freq === 'annual') cadence = { kind: 'yearly', anchor: date };
  else if (freq === 'weekly' || freq === 'quarterly' || freq === 'yearly') cadence = { kind: freq, anchor: date };
  else return 'Check how often this repeats.';
  const base = { name, amount, cadence, weekend: 'none' as const };
  if (/^(income|deposit|paycheck|pay|salary)$/.test(type)) {
    if (cadence.kind === 'monthly' && date && date > nextDueDate(day, today))
      return 'A monthly paycheck starts at the next matching day. Check the start date.';
    return { ...base, changes: [] };
  }
  if (!/^(bill|expense|debit|payment)$/.test(type)) return 'Choose bill, income or card as the item type.';
  if (date && date < today && cadence.kind === 'once') return 'Use today or a future date for a one-time bill.';
  const style = norm(get('estimate'));
  if (style && !/^(actual|fixed|no|false|0|yes|true|1|estimate|estimated|variable)$/.test(style))
    return 'Use Actual or Estimate.';
  return {
    ...base,
    category: get('category') || undefined,
    startDate: date ?? nextDueDate(day, today),
    autopay: false,
    estimate: /^(estimate|estimated|yes|true|1|variable)$/.test(style),
    cardSource: /^(cash|checking|bank|debit|bank account|checking account)$/i.test(source) ? undefined : source || undefined,
  };
}
