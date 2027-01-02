import { syncSavings, standalone } from '../core/goals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useSyncExternalStoreWithSelector } from 'use-sync-external-store/with-selector';
import { single, joinAccount } from '../core/accounts';
import { rollForward } from '../core/actions';
import { today } from '../core/dates';
import { buildForecast } from '../core/forecast';
import { decode, portfolioSchema, type Portfolio } from '../core/schema';
import { sampleData } from '../core/sample';
import type { MirvaData } from '../core/types';
import { commit, readPlan } from './database';
import { schedule } from './reminders';

import { uuid } from 'expo';
import {
  bindingSchema,
  exchange,
  history,
  onDevice,
  publish,
  sharedPlan,
  same,
  type Choice,
  type Conflict,
  type Provider,
  type DriveRef,
  type Binding,
} from '../core/household';
import { cloud, forgetCloud } from '../lib/cloud';
import { reopenHouse, forgetHouse, type Selected } from '../lib/folder';

function createStore() {
  const listeners = new Set<() => void>();
  let revision = 0;
  let purge = false;
  let cleanupLegacy = false;
  let actual = single();
  let previous: string | null = null;
  let busy = false;
  let loaded = false;
  let draft: Portfolio | undefined;
  let failure = '';
  let reminderError = '';
  let date = today();
  let demo: Portfolio | undefined;
  let cached: MirvaData | undefined;
  let cachedDate = '';
  let forecast = buildForecast(actual.accounts[0], date);
  let link: Binding | undefined;
  let directory: Selected | undefined;
  let status = '';
  let checkedAt = '';
  let running = false;
  let conflicts: Conflict[] = [];
  let conflictHead = '';
  let conflictPlan: MirvaData | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const fresh = () => uuid.v4().replaceAll('-', '').slice(0, 24);
  function queueSync() {
    clearTimeout(timer);
    if (link && !demo && !disposed && !conflicts.length) timer = setTimeout(() => void sync(), 700);
  }
  function resetLink() {
    clearTimeout(timer);
    if (link?.cloud)
      void forgetCloud(link.cloud.service).catch(() => {
        status = 'Sign out in your drive settings.';
        notify();
      });
    link = directory = undefined;
    conflicts = [];
    conflictPlan = undefined;
    checkedAt = status = '';
    void forgetHouse().catch(() => {});
  }
  function disconnect() {
    if (busy || running || demo || failure || !link) return;
    resetLink();
    change((p) => ({ ...p }));
  }
  function explain(error: unknown) {
    return error instanceof Error && error.name === 'Error' && error.message
      ? error.message
      : 'Folder unavailable. Check your drive or choose the folder again.';
  }
  async function connectHouse(
    selected: Selected,
    provider: Provider,
    mode: 'create' | 'join' | 'reconnect',
    expected: MirvaData,
    root?: string,
    ref?: DriveRef,
    replace = false,
    preview?: { heads: string[]; viewer: boolean; plan?: MirvaData },
  ) {
    if (!loaded || demo || busy || failure || running || actual.accounts[actual.active] !== expected)
      throw Error('Wait for changes to save and try again.');
    const start = actual;
    const valid = () => !disposed && !demo && !busy && !draft && !failure && start === actual;
    running = true;
    notify();
    try {
      if (
        mode === 'reconnect' &&
        (link?.cloud?.id !== ref?.id || link?.cloud?.service !== ref?.service || link?.cloud?.drive !== ref?.drive)
      )
        throw Error('Reconnect the same household.');
      if (mode === 'reconnect' && (!link || root !== link.root)) throw Error('Choose the original household folder.');
      const viewer = !(await selected.canWrite('MirvaAccess-' + fresh() + '.txt'));
      if (viewer && mode === 'create') throw Error('This folder is read-only. Choose a folder you can write to.');
      const tree = await history(selected);
      if (preview && (!same(preview.heads, tree.heads) || preview.viewer !== viewer))
        throw Error('The budget or your access changed. Cancel and verify the folder again.');
      if (tree.root !== root || !valid()) throw Error('The folder or plan changed. Choose it again.');
      if (mode === 'reconnect') {
        if (!link || root !== link.root) throw Error('Choose the original household folder.');
        if (viewer && !link.viewer && !same(sharedPlan(start.accounts[link.account]), await tree.read(link.cursor)))
          throw Error('This folder is now read-only. Restore write access to sync your unsaved changes.');
        if (!valid()) throw Error('Plan changed. Try connecting again.');
        await selected.keep();
        if (!valid()) throw Error('Plan changed. Try connecting again.');
        directory = selected;
        link = { ...link, viewer, folder: selected.name };
        change((p) => ({ ...p }), true);
        checkedAt = status = '';
        return;
      }
      if (link) throw Error('Disconnect the current folder first.');
      let next: Portfolio = start;
      let id: string;
      if (mode === 'create') {
        if (root || (await selected.list()).length) throw Error('Choose a new, empty folder just for this household.');
        if (!valid()) throw Error('Select the folder again.');
        id = fresh();
        await publish(selected, id, [], expected);
      } else {
        if (!root) throw Error('Wait for the household owner to finish syncing.');
        id = tree.heads[0];
        const latest = await tree.latest();
        if (preview && !same(latest, preview.plan))
          throw Error('The folder budget changed. Cancel and verify the folder again.');
        const plan = onDevice(latest);
        next = joinAccount(start, rollForward(plan, date), date, replace);
      }
      if (!valid()) throw Error('Plan changed. Join the saved folder to continue.');
      await selected.keep();
      if (!valid()) throw Error('Plan changed. Try joining again.');
      link = {
        provider,
        cloud: ref,
        root: root ?? id,
        cursor: id,
        account: next.active,
        folder: selected.name,
        viewer,
      };
      directory = selected;
      status = 'Folder connected';
      change(() => ({ ...next }), true);
    } finally {
      running = false;
      notify();
      queueSync();
    }
  }
  async function sync(choice?: Choice) {
    if (!link || !loaded || demo || busy || failure || running || disposed || (conflicts.length && !choice)) return;
    const binding = link;
    const start = actual;
    const local = start.accounts[binding.account];
    if (choice && conflictPlan !== local) {
      conflicts = [];
      queueSync();
      return;
    }
    const valid = () => !disposed && !demo && binding === link && !busy && !failure && !draft && actual === start;
    running = true;
    notify();
    try {
      if (!directory && binding.cloud) {
        const client = await cloud(binding.cloud.service);
        const location = await client.lookup(binding.cloud);
        if (!valid()) return;
        directory = client.directory(location);
      }
      directory ??= await reopenHouse(binding.viewer);
      if (!directory) {
        status = 'Choose the folder again to resume sync.';
        return;
      }
      const row = await readPlan();
      if (!valid()) return;
      if (row.revision !== revision) {
        status = 'Reload this window to use the latest changes.';
        return;
      }
      const result = await exchange(
        directory,
        binding,
        local,
        fresh,
        valid,
        choice ? { choice, head: conflictHead, cursor: binding.cursor } : undefined,
      );
      if (!valid()) return;
      if (result.conflicts && result.head) {
        conflicts = result.conflicts;
        conflictPlan = local;
        conflictHead = result.head;
        status = 'Review conflicting changes';
        return;
      }
      conflictPlan = undefined;
      conflicts = [];
      checkedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      status = result.again ? 'Changes waiting to sync' : 'Folder checked';
      if (binding.cursor !== result.cursor) {
        link = { ...binding, cursor: result.cursor };
        const updated = rollForward(onDevice(result.plan, local), date);
        change((p) => ({ ...p, accounts: p.accounts.map((a, i) => (i === binding.account ? updated : a)) }), true);
      }
      if (result.again) queueSync();
    } catch (error) {
      status = explain(error);
    } finally {
      running = false;
      notify();
    }
  }

  function snapshot() {
    // Only surface a new balance after the database acknowledges its revision.
    // Keep the draft private for retries and for composing queued edits.
    const portfolio = demo ?? actual;
    const data = portfolio.accounts[portfolio.active];
    if (cached !== data || cachedDate !== date) {
      forecast = buildForecast(data, date);
      cached = data;
      cachedDate = date;
    }
    return {
      household: {
        link: demo ? undefined : link,
        status,
        checkedAt,
        running,
        conflicts,
        checkAccess: (folder: Selected) => folder.canWrite('MirvaAccess-' + fresh() + '.txt'),
        connectHouse,
        disconnect,
        sync,
      },
      viewOnly: !demo && !!link?.viewer && link.account === portfolio.active,
      ready: loaded,
      saving: busy,
      failure,
      unsaved: !!draft,
      reminderError,
      recoverable: !!previous,
      recoverFile,
      portfolio,
      data,
      forecast,
      todayISO: date,
      update,
      erase,
      change,
      restore,
      retry,
      recover,
      demo: !!demo,
      toggleDemo,
    };
  }
  let state = snapshot();
  function notify() {
    state = snapshot();
    listeners.forEach((fn) => fn());
  }
  function toggleDemo() {
    demo = demo ? undefined : single(sampleData(date));
    notify();
  }
  function refresh(p: Portfolio): Portfolio {
    const accounts = p.accounts.map((a) => rollForward(a, date));
    return accounts.some((a, i) => p.accounts[i] !== a) ? { ...p, accounts } : p;
  }
  async function load() {
    if (busy || loaded) return;
    busy = true;
    failure = '';
    notify();
    try {
      const row = await readPlan();
      revision = row.revision;
      previous = row.previous;
      const raw = row.body ?? (await AsyncStorage.getItem('keepwise:data:v1'));
      const original = raw === null ? single() : decode(raw);
      if (row.body) {
        const meta = bindingSchema.safeParse(JSON.parse(row.body)._household);
        if (meta.success && original.accounts[meta.data.account]) link = meta.data;
      }
      actual = refresh(original);
      loaded = true;
      if (original !== actual || row.body === null) draft = actual;
      cleanupLegacy = row.body === null && raw !== null;
    } catch {
      failure = 'Could not read your plan. Your stored data has been left intact.';
    } finally {
      busy = false;
      notify();
    }
    if (loaded) {
      void save();
      queueSync();
    }
  }
  // One writer. Edits during an in-flight write are included in the next revision.
  async function save() {
    if (busy || !loaded || failure) return;
    busy = true;
    notify();
    try {
      while (draft) {
        const next = draft;
        const body = JSON.stringify({ ...portfolioSchema.parse(next), _household: link });
        const clearPrevious = purge;
        await commit(revision, body, clearPrevious);
        if (clearPrevious) {
          purge = false;
          cleanupLegacy = true;
        }
        previous = clearPrevious || !revision ? null : JSON.stringify(actual);
        actual = next;
        queueSync();
        revision++;
        if (draft === next) draft = undefined;
      }
      if (cleanupLegacy) {
        try {
          await AsyncStorage.removeItem('keepwise:data:v1');
          cleanupLegacy = false;
        } catch {
          failure = 'Plan saved. Could not remove the older local copy. Retry cleanup.';
        }
      }
      void schedule(actual, date)
        .then(() => {
          reminderError = '';
          notify();
        })
        .catch(() => {
          reminderError = 'Check notification permissions. Reminders could not be scheduled.';
          notify();
        });
    } catch (error) {
      failure =
        error instanceof Error && error.message.startsWith('Plan changed')
          ? error.message
          : 'Changes are not saved. Keep this window open and retry.';
    } finally {
      busy = false;
      notify();
      if (draft && !failure) void save();
    }
  }
  function change(fn: (p: Portfolio) => Portfolio, fromSync = false) {
    if (!loaded || failure) return;
    const current = demo ?? draft ?? actual;
    const next = fn(current);
    if (next === current) return;
    if (!demo && link?.viewer && !fromSync && !same(current.accounts[link.account], next.accounts[link.account])) {
      status = 'View only. Ask the owner for edit access.';
      notify();
      return;
    }
    if (!demo && link && !fromSync && next.accounts[link.account] !== current.accounts[link.account]) {
      status = 'Changes waiting to sync';
      conflicts = [];
    }
    if (demo) demo = next;
    else draft = next;
    notify();
    if (!demo) void save();
  }
  function restore(p: Portfolio) {
    if (!demo && link) resetLink();
    change(() => refresh(p));
  }
  function erase() {
    if (failure) return;
    if (!demo) purge = true;
    restore(single());
  }
  function update(fn: (d: MirvaData, t: string) => MirvaData) {
    function updateAccount(a: MirvaData) {
      const next = fn(a, date);
      if (
        same(next.savings, a.savings) &&
        same(next.settings.funding, a.settings.funding) &&
        next.settings.paysBills === a.settings.paysBills &&
        (!standalone(next) || next.balance.amount === a.balance.amount)
      )
        return next;
      return syncSavings(rollForward(next, date));
    }
    change((p) => ({ ...p, accounts: p.accounts.map((a, i) => (i === p.active ? updateAccount(a) : a)) }));
  }
  function retry() {
    failure = '';
    if (loaded) void save();
    else void load();
  }
  function recoverFile(portfolio: Portfolio) {
    if (loaded || busy) return;
    loaded = true;
    failure = '';
    restore(portfolio);
  }
  function recover() {
    if (!previous || busy) return;
    try {
      const recovered = decode(previous);
      if (link) resetLink();
      loaded = true;
      failure = '';
      restore(recovered);
    } catch {
      failure = 'Previous data could not be read. No changes made.';
      notify();
    }
  }
  function tick() {
    if (!loaded || date === today()) return;
    date = today();
    change(refresh, true);
  }
  return {
    load,
    start: () => {
      disposed = false;
      queueSync();
    },
    stop: () => {
      disposed = true;
      clearTimeout(timer);
    },
    sync,
    tick,
    get: () => state,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
type Engine = ReturnType<typeof createStore>;
type State = ReturnType<Engine['get']>;
const Ctx = createContext<Engine | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) {
  const [store] = useState(createStore);
  useEffect(() => {
    store.start();
    void store.load();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        store.tick();
        void store.sync();
      }
    });
    const timer = setInterval(store.tick, 30000);
    const polling = setInterval(() => {
      if (AppState.currentState === 'active') void store.sync();
    }, 15000);
    return () => {
      store.stop();
      clearInterval(polling);
      sub.remove();
      clearInterval(timer);
    };
  }, [store]);
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
export function usePlan<T>(select: (state: State) => T) {
  const store = useContext(Ctx);
  if (!store) throw new Error('Missing store');
  return useSyncExternalStoreWithSelector(store.subscribe, store.get, store.get, select);
}
export function useStore() {
  return usePlan((s) => s);
}
