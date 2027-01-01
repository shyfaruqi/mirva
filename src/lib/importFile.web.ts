import { strFromU8, unzipSync } from 'fflate';
export const formats = 'Excel, CSV or TSV';
export async function pickTable(): Promise<{ name: string; text: string }[]> {
  const f = await new Promise<File | undefined>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.tsv,.txt,.xlsx';
    input.oncancel = () => resolve(undefined);
    input.onchange = () => resolve(input.files?.[0]);
    input.click();
  });
  if (!f) return [];
  if (f.size > 5_000_000) throw Error('Choose a file smaller than 5 MB.');
  if (!/\.xlsx$/i.test(f.name)) return [{ name: f.name, text: await f.text() }];
  return readSheets(new Uint8Array(await f.arrayBuffer()));
}

// Only read saved cell values. Never execute workbook formulas or follow external links.
export function readSheets(bytes: Uint8Array) {
  let size = 0;
  const files = unzipSync(bytes, {
    filter: (file) => {
      if (
        !/^xl\/(?:workbook\.xml|styles\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(
          file.name,
        )
      )
        return false;
      size += file.originalSize;
      if (size > 12_000_000) throw Error('This workbook is too large. Export one sheet to CSV.');
      return true;
    },
  });
  const xml = (path: string) => {
    if (!files[path]) throw Error('Missing worksheet.');
    const text = strFromU8(files[path]);
    if (/<!DOCTYPE/i.test(text)) throw Error('Unsupported workbook.');
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw Error('Cannot read worksheet.');
    return doc;
  };
  const strings = files['xl/sharedStrings.xml']
    ? Array.from(xml('xl/sharedStrings.xml').querySelectorAll('si'), (s) => s.textContent ?? '')
    : [];
  const rel = new Map(
    Array.from(xml('xl/_rels/workbook.xml.rels').querySelectorAll('Relationship'), (r) => [
      r.getAttribute('Id'),
      r.getAttribute('Target'),
    ]),
  );
  const workbook = xml('xl/workbook.xml');
  const use1904 = /^(1|true)$/.test(workbook.querySelector('workbookPr')?.getAttribute('date1904') ?? '');
  const styles = files['xl/styles.xml'] ? xml('xl/styles.xml') : undefined;
  const custom = new Map(
    Array.from(styles?.querySelectorAll('numFmt') ?? [], (f) => [
      Number(f.getAttribute('numFmtId')),
      f.getAttribute('formatCode') ?? '',
    ]),
  );
  const formats = Array.from(styles?.querySelectorAll('cellXfs xf') ?? [], (x) => Number(x.getAttribute('numFmtId')));
  function numberValue(value: string, style: number) {
    const n = Number(value);
    if (!Number.isFinite(n)) return value;
    const id = formats[style];
    const code = custom.get(id)?.replace(/"[^"]*"|\\./g, '') ?? '';
    if (id === 9 || id === 10 || code.includes('%')) return String(Number((n * 100).toFixed(6))) + '%';
    if (((id >= 14 && id <= 17) || id === 22 || /[dy]/i.test(code)) && n >= 1 && n < 110000)
      return new Date((Math.floor(n) - (use1904 ? 24107 : 25569)) * 86400000).toISOString().slice(0, 10);
    return value;
  }
  return Array.from(workbook.querySelectorAll('sheet')).flatMap((sheet) => {
    const target = rel.get(sheet.getAttribute('r:id'));
    if (!target || !/^(\/xl\/)?worksheets\/sheet\d+\.xml$/.test(target)) return [];
    const doc = xml(target.startsWith('/') ? target.slice(1) : 'xl/' + target);
    const rows: string[][] = [];
    for (const row of Array.from(doc.querySelectorAll('sheetData row'))) {
      const values: string[] = [];
      for (const cell of Array.from(row.querySelectorAll('c'))) {
        const type = cell.getAttribute('t');
        const v = cell.querySelector('v')?.textContent ?? '';
        const value =
          type === 's'
            ? strings[Number(v)]
            : type === 'inlineStr'
              ? cell.querySelector('is')?.textContent
              : !type || type === 'n'
                ? numberValue(v, Number(cell.getAttribute('s')))
                : v;
        if (!value) continue;
        const col = (cell.getAttribute('r') ?? '').match(/^[A-Z]+/)?.[0];
        if (!col) continue;
        const i = [...col].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
        if (i > 255) throw Error('Too many columns. Copy just the table you need.');
        values[i] = value.replace(/[\t\n\r]/g, ' ').trim();
      }
      if (values.some(Boolean)) rows.push(values);
    }
    if (!rows.length) return [];
    const start = rows.reduce((n, row) => Math.min(n, row.findIndex(Boolean)), 256);
    const text = rows
      .map((row) =>
        Array.from(row.slice(start), (s) => (s?.includes('"') ? '"' + s.replaceAll('"', '""') + '"' : s)).join('\t'),
      )
      .join('\n');
    return [{ name: sheet.getAttribute('name') ?? 'Sheet', text }];
  });
}
