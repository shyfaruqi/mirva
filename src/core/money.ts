/** Decimal amounts cross the UI / v1 file boundary. Accumulate only integer cents. */
export const cents = (amount: number) => Math.round(amount * 100);
export const dollars = (minor: number) => minor / 100;
export const total = (values: number[]) => dollars(values.reduce((sum, n) => sum + cents(n), 0));
// Keep intermediate edits like 12. and - while rejecting malformed amounts.
export function currencyInput(previous: string, raw: string, signed = false) {
  const input = raw
    .trim()
    .replace('−', '-')
    .replace(/^(-?)\$/, '$1');
  if (input.includes(',') && !/^-?\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(input)) return previous;
  const value = input.replaceAll(',', '').replace(/^(-?)\./, (_, sign) => sign + '0.');
  return /^-?\d{0,10}(\.\d{0,2})?$/.test(value) && (signed || !value.startsWith('-')) ? value : previous;
}
export function validMoney(text: string, negative = false) {
  const value = text.trim().replace(/^\$/, '');
  return (
    /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/.test(value) &&
    (negative || !value.startsWith('-')) &&
    Math.abs(Number(value.replaceAll(',', ''))) < 1e10
  );
}
