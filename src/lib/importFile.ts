import { pickTextFile } from './files';
export const formats = 'CSV or TSV';
export async function pickTable() {
  const text = await pickTextFile();
  if (!text) return [];
  if (text.startsWith('PK')) throw Error('Save the sheet as CSV first.');
  return [{ name: 'File', text }];
}
