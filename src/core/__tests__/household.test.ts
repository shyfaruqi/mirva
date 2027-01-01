import { it, expect } from 'vitest';
import { emptyData, type MirvaData } from '../types';
import { markPaid } from '../actions';
import {
  readRevision,
  exchange,
  history,
  publish,
  reconcile,
  sharedPlan,
  onDevice,
  type Binding,
  type DirectoryAccess,
} from '../household';

const root = 'a'.repeat(24),
  a = 'b'.repeat(24),
  b = 'c'.repeat(24),
  c = 'd'.repeat(24);
const live = () => true;
const link: Binding = { provider: 'OneDrive', viewer: false, folder: 'Home', account: 0, cursor: root, root };
const date = '2027-01-02';
function budget() {
  const d = emptyData();
  d.balance = { amount: 2000, asOf: date };
  d.bills = ['Water', 'Electric'].map((name, i) => ({
    id: 'bill' + i,
    name,
    amount: 100,
    estimate: true,
    weekend: 'none',
    cadence: { kind: 'monthly', day: 2 },
    autopay: false,
  }));
  return d;
}
function pay(d: MirvaData, i: number) {
  return markPaid(d, {
    targetType: 'bill',
    targetId: d.bills[i].id,
    dueDate: date,
    paidOn: date,
    amount: 100,
    cleared: true,
    label: d.bills[i].name,
  });
}
async function fixture() {
  const files = new Map<string, string>();
  const dir: DirectoryAccess = {
    name: 'Home',
    list: async () => [...files.keys()],
    write: async (k, v) => {
      if (files.has(k)) throw Error();
      files.set(k, v);
    },
    read: async (k) => files.get(k)!,
  };
  const base = await publish(dir, root, [], budget());
  return { files, dir, base };
}
it('sends only plan data, never device security or alert choices', async () => {
  const d = budget();
  d.settings.appLock = true;
  expect(sharedPlan(d).settings.appLock).toBe(false);
  expect(onDevice(sharedPlan(d), d).settings.appLock).toBe(true);
});
it('unites independent checks and counts simultaneous checkoffs only once', () => {
  const d = budget();
  const left = pay(d, 0);
  const right = pay(d, 1);
  const result = reconcile(d, left, right);
  expect(result.conflicts).toEqual([]);
  expect(result.plan.payments).toHaveLength(2);
  expect(result.plan.actuals).toHaveLength(2);
  expect(result.plan.obligations).toHaveLength(2);
  expect(reconcile(d, left, pay(d, 0)).plan.payments).toHaveLength(1);
});
it('preserves both offline branches and converges after reconnecting', async () => {
  const { dir, files, base } = await fixture();
  const first = await publish(dir, a, [root], pay(base, 0));
  await publish(dir, b, [root], pay(base, 1));
  const next = await exchange(dir, { ...link, cursor: a }, first, () => c, live);
  expect(next.plan.payments).toHaveLength(2);
  expect(files.size).toBe(4);
  expect(readRevision([...files.values()][0])?.payments).toHaveLength(0);
  expect((await history(dir)).heads).toEqual([c]);
  const other = await exchange(dir, { ...link, cursor: b }, pay(base, 1), () => b, live);
  expect(other.plan.payments).toHaveLength(2);
  expect(files.size).toBe(4);
});
it('pauses a balance conflict, retaining unrelated edits after the choice', async () => {
  const { dir, base, files } = await fixture();
  const local = pay(base, 0);
  local.balance.amount = 1111;
  const remote = pay(base, 1);
  remote.balance.amount = 2222;
  await publish(dir, a, [root], remote);
  const ask = await exchange(dir, link, local, () => b, live);
  expect(ask.conflicts?.map((x) => x.key)).toEqual(['balance']);
  expect(files.size).toBe(2);
  const done = await exchange(dir, link, local, () => b, live, { cursor: root, head: a, choice: 'folder' });
  expect(done.plan.balance.amount).toBe(2222);
  expect(done.plan.payments).toHaveLength(2);
});
it('does not publish viewer edits, stale state, or to the wrong household', async () => {
  const { dir, base, files } = await fixture();
  const next = await exchange(dir, { ...link, viewer: true }, pay(base, 1), () => a, live);
  expect(next.plan.payments).toHaveLength(0);
  await expect(
    exchange(
      dir,
      link,
      pay(base, 1),
      () => a,
      () => false,
    ),
  ).rejects.toThrow();
  await expect(exchange(dir, { ...link, root: b }, pay(base, 1), () => a, live)).rejects.toThrow();
  expect(files.size).toBe(1);
});
it('does not overwrite damaged or incomplete revisions', async () => {
  const { dir, base, files } = await fixture();
  await publish(dir, a, [root], pay(base, 0));
  const second = [...files.keys()][1];
  files.set(second, '{}');
  await expect(exchange(dir, link, base, () => b, live)).rejects.toThrow();
  files.delete([...files.keys()][0]);
  await expect(history(dir)).rejects.toThrow();
});
