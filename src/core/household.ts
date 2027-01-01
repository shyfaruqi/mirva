import { z } from 'zod';
import { schema } from './schema';
import type { MirvaData } from './types';

export type DirectoryAccess = {
  name: string;
  list: () => Promise<string[]>;
  read: (name: string) => Promise<string>;
  write: (name: string, body: string) => Promise<void>;
};
const token = z.string().regex(/^[a-f0-9]{24}$/);
export const cloudId = z.string().regex(/^[a-zA-Z0-9_!-]{1,200}$/);
export const destination = z.object({ service: z.enum(['OneDrive', 'Google Drive']), drive: cloudId, item: cloudId });
export const invitation = destination.extend({ root: token, role: z.enum(['read', 'write']) });
export type Invite = z.infer<typeof invitation>;
export type Service = Invite['service'];
export const bindingSchema = z.object({
  root: token,
  cursor: token,
  account: z.int().nonnegative(),
  folder: z.string(),
  provider: z.enum(['OneDrive', 'Google Drive', 'iCloud Drive', 'Local folder']),
  viewer: z.boolean(),
  cloud: destination.extend({ principal: cloudId, owner: z.boolean() }).optional(),
});
export type Binding = z.infer<typeof bindingSchema>;
export type Provider = Binding['provider'];
export type Choice = 'device' | 'folder';
export type Conflict = { key: string; description: string; device: string; folder: string };
export const prefix = 'MirvaSync-';
export const filePattern = /^MirvaSync-([a-f0-9]{24})(?:-([a-f0-9]{24}))?(?:-([a-f0-9]{24}))?\.json$/;
const revision = z.object({ format: z.literal('mirva-household-1'), id: token, parents: z.array(token).max(2), plan: schema });
export function readRevision(text: string) {
  const value = JSON.parse(text);
  return value?.format === 'mirva-household-1' ? onDevice(revision.parse(value).plan) : undefined;
}
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function sharedPlan(d: MirvaData) {
  // Security and notification preferences belong to the device.
  const settings = {
    ...d.settings,
    appLock: false,
    notifications: false,
    reminders: { billsDue: false, payday: false, shortfall: false },
  };
  return schema.parse({ ...d, settings });
}
export function onDevice(plan: MirvaData, local?: MirvaData): MirvaData {
  const result = sharedPlan(plan);
  if (local) {
    const { appLock, notifications, reminders } = local.settings;
    result.settings = { ...result.settings, appLock, notifications, reminders };
  }
  return result;
}

// Treat each balance or recurring item and its allocations as a unit. A concurrent
// uncheck and amount edit must not leave a payment attached to a deleted bill.

type Part = {
  row?: unknown;
  payments?: MirvaData['payments'];
  actuals?: MirvaData['actuals'];
  obligations?: MirvaData['obligations'];
  amounts?: MirvaData['dateAmounts'];
};
const collections = ['incomes', 'bills', 'loans', 'cards', 'oneTimes', 'ledger'] as const;
function parts(d: MirvaData) {
  const all = new Map<string, Part>();
  function group(k: string) {
    let entry = all.get(k);
    if (!entry) {
      entry = {};
      all.set(k, entry);
    }
    return entry;
  }
  for (const key of collections) for (const row of d[key]) group(key + ':' + row.id).row = row;
  for (const k of ['accounts', 'goals'] as const) for (const row of d.savings[k]) group(k + ':' + row.id).row = row;
  for (const row of d.savings.history) group('history:' + row.month).row = row;
  for (const k of ['balance', 'balanceEntered', 'reviewed', 'accountName', 'owner', 'trackedFrom'] as const)
    if (d[k] !== undefined) group(k).row = d[k];
  for (const [k, v] of Object.entries(d.settings)) group('settings:' + k).row = v;
  function target(type: string, id: string) {
    return group((type === 'charge' ? 'bills' : type + 's') + ':' + id);
  }
  function keyed(key: string) {
    const split = key.indexOf(':');
    return split < 0 ? group('other:' + key) : target(key.slice(0, split), key.slice(split + 1, key.lastIndexOf(':')));
  }
  for (const p of d.payments) (target(p.targetType, p.targetId).payments ??= []).push(p);
  for (const e of d.obligations ?? []) (target(e.type, e.refId).obligations ??= []).push(e);
  for (const a of d.actuals ?? []) (keyed(a.key).actuals ??= []).push(a);
  for (const [key, value] of Object.entries(d.dateAmounts ?? {})) (keyed(key).amounts ??= {})[key] = value;
  return all;
}
function comparable(p?: Part) {
  if (!p) return;
  return { ...p, payments: p.payments?.map((v) => ({ ...v, id: undefined })) };
}
function summary(p?: Part) {
  if (!p) return 'Removed';
  const row = p.row as { amount?: number; asOf?: string; fullBalance?: number; payment?: number } | undefined;
  const amount = row?.amount ?? row?.fullBalance ?? row?.payment;
  const last = p.payments?.at(-1);
  return (
    [
      amount != null ? '$' + amount : undefined,
      row?.asOf?.slice(0, 10),
      last ? 'Paid $' + last.amount + ' · ' + last.dueDate : undefined,
      ...Object.entries(p.amounts ?? {}).map(([k, v]) => '$' + v.amount + ' · ' + k.slice(-10)),
    ]
      .filter(Boolean)
      .join(' · ') || JSON.stringify(p.row ?? p).slice(0, 150)
  );
}
export function reconcile(base: MirvaData, device: MirvaData, folder: MirvaData, choice?: Choice) {
  const b = parts(base),
    l = parts(device),
    r = parts(folder);
  const conflicts: Conflict[] = [];
  const out: Record<string, unknown> = { version: 1, settings: {}, savings: { accounts: [], goals: [], history: [] } };
  for (const key of collections) out[key] = [];
  for (const k of new Set([...l.keys(), ...r.keys(), ...b.keys()])) {
    const old = b.get(k),
      left = l.get(k),
      right = r.get(k);
    let part = left;
    if (same(comparable(left), comparable(right))) part = right;
    else if (same(old, left)) part = right;
    else if (!same(old, right)) {
      const row = (left?.row ?? right?.row ?? old?.row) as { name?: string } | undefined;
      conflicts.push({
        key: k,
        description: row?.name ?? (k === 'balance' ? 'Checking balance' : k.split(':')[0]),
        device: summary(left),
        folder: summary(right),
      });
      if (choice === 'folder') part = right;
    }
    if (!part) continue;
    const kind = k.split(':')[0];
    if (part.row !== undefined) {
      if (kind === 'settings') (out.settings as Record<string, unknown>)[k.slice(9)] = part.row;
      else if (['accounts', 'goals', 'history'].includes(kind)) (out.savings as Record<string, unknown[]>)[kind].push(part.row);
      else if (Array.isArray(out[kind])) out[kind].push(part.row);
      else out[kind] = part.row;
    }
    for (const key of ['payments', 'actuals', 'obligations'] as const) {
      const items = part[key];
      if (items) ((out[key] ??= []) as unknown[]).push(...items);
    }
    if (part.amounts) Object.assign((out.dateAmounts ??= {}), part.amounts);
  }
  return { plan: schema.parse(out), conflicts };
}

type Node = { id: string; parents: string[]; name: string };
export async function history(dir: DirectoryAccess) {
  const nodes = new Map<string, Node>(),
    ancestors = new Set<string>();
  for (const name of await dir.list()) {
    if (!name.startsWith(prefix)) continue;
    const m = filePattern.exec(name);
    if (!m || nodes.has(m[1])) throw Error('Unexpected household file. Check for duplicate or incomplete files.');
    const parents = m.slice(2).filter(Boolean);
    nodes.set(m[1], { id: m[1], parents, name });
    parents.forEach((id) => ancestors.add(id));
  }
  const roots = [...nodes.values()].filter((n) => !n.parents.length);
  const heads = [...nodes.keys()].filter((k) => !ancestors.has(k)).sort();
  if (nodes.size && (roots.length !== 1 || !heads.length || [...ancestors].some((p) => !nodes.has(p))))
    throw Error('Waiting for a complete household folder. Check drive sync.');
  function lineage(id: string) {
    const ids = new Set([id]);
    for (const current of ids) {
      const node = nodes.get(current);
      if (!node) throw Error('The saved revision is missing. Check the shared folder.');
      node.parents.forEach((p) => ids.add(p));
    }
    return ids;
  }
  async function read(id: string) {
    const node = nodes.get(id);
    if (!node) throw Error('Waiting for the saved revision.');
    const raw = await dir.read(node.name);
    const record = revision.safeParse(JSON.parse(raw));
    if (!record.success || record.data.id !== id || !same(record.data.parents, node.parents))
      throw Error('Cannot validate a household revision. Local data is unchanged.');
    return sharedPlan(record.data.plan);
  }
  // Two editors may finish the same merge before their drives exchange files.
  async function latest() {
    if (!heads.length) throw Error('No household here yet.');
    const plan = await read(heads[0]);
    for (const head of heads.slice(1))
      if (!same(await read(head), plan)) throw Error('Waiting for an editor to reconcile changes.');
    return plan;
  }
  return { root: roots[0]?.id, heads, read, lineage, latest };
}

export async function publish(dir: DirectoryAccess, id: string, parents: string[], plan: MirvaData) {
  const record = revision.parse({ format: 'mirva-household-1', id, parents, plan: sharedPlan(plan) });
  const name = prefix + [id, ...parents].join('-') + '.json';
  const text = JSON.stringify(record);
  if (text.length > 4_000_000) throw Error('This plan is too large for folder sync.');
  await dir.write(name, text);
  if ((await dir.read(name)) !== text) throw Error('The drive has not finished saving. Retry after it syncs.');
  return record.plan;
}

export type Resolution = { cursor: string; head: string; choice: Choice };
export async function exchange(
  dir: DirectoryAccess,
  link: Binding,
  local: MirvaData,
  newId: () => string,
  active: () => boolean,
  resolve?: Resolution,
) {
  const graph = await history(dir);
  if (graph.root !== link.root) throw Error('Choose the original household folder.');
  const { cursor } = link;
  const base = await graph.read(cursor);
  const current = sharedPlan(local);
  const heads = graph.heads;
  if (link.viewer) {
    return { plan: await graph.latest(), cursor: heads[0] };
  }
  const other = heads.find((id) => id !== cursor && graph.lineage(id).has(cursor)) ?? heads.find((id) => id !== cursor);
  const dirty = !same(current, base);
  if (!other && !dirty) return { cursor, plan: base };
  let next = current;
  let parents = [cursor];
  if (other) {
    const remote = await graph.read(other);
    if (!dirty && heads.includes(cursor) && same(current, remote) && heads.length === 2) return { cursor, plan: base };
    const remoteIds = graph.lineage(other);
    const common = [...graph.lineage(cursor)].find((id) => remoteIds.has(id));
    if (!common) throw Error('No common budget revision. Reconnect the correct folder.');
    if (!dirty && common === cursor) return { cursor: other, plan: remote, again: heads.length > 1 };
    const choice = resolve?.cursor === cursor && resolve.head === other ? resolve.choice : undefined;
    const merged = reconcile(common === cursor ? base : await graph.read(common), current, remote, choice);
    if (merged.conflicts.length && !choice) return { cursor, plan: current, conflicts: merged.conflicts, head: other };
    next = merged.plan;
    if (common === cursor && same(next, remote)) return { cursor: other, plan: remote, again: heads.length > 1 };
    parents = common === cursor ? [other] : [cursor, other].sort();
  }
  if (!active()) throw Error('Plan changed. Retrying.');
  const id = newId();
  const plan = await publish(dir, id, parents, next);
  return { cursor: id, plan, again: heads.some((h) => !parents.includes(h)) };
}
