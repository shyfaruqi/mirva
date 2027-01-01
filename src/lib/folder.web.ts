import { filePattern, type DirectoryAccess } from '../core/household';
type Access = 'read' | 'readwrite';
type Directory = FileSystemDirectoryHandle & {
  keys(): AsyncIterableIterator<string>;
  requestPermission(options: { mode: Access }): Promise<PermissionState>;
  queryPermission(options: { mode: Access }): Promise<PermissionState>;
};
const browser = window as Window & { showDirectoryPicker?: (options: { mode: Access }) => Promise<Directory> };
export const available = !!browser.showDirectoryPicker;
export type Selected = DirectoryAccess & { keep: () => Promise<void>; canWrite: (probe: string) => Promise<boolean> };
function handle(action: 'get' | 'put' | 'delete', dir?: Directory) {
  return new Promise<Directory | undefined>((resolve, reject) => {
    const open = indexedDB.open('mirva-household', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('folders');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('folders', action === 'get' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('folders');
        const req = action === 'get' ? store.get(1) : action === 'put' ? store.put(dir, 1) : store.delete(1);
        tx.oncomplete = () => {
          db.close();
          resolve(req.result as Directory | undefined);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}
function wrap(dir: Directory, viewer: boolean): Selected {
  return {
    name: dir.name,
    async canWrite(probe) {
      const options = { mode: 'readwrite' } as const;
      const permission = await dir.queryPermission(options);
      if (permission === 'denied' || (permission === 'prompt' && (await dir.requestPermission(options)) !== 'granted'))
        return false;
      // The browser grant alone cannot tell us whether the shared drive accepts writes.
      try {
        await dir.getFileHandle(probe, { create: true });
      } catch (e) {
        if (e instanceof DOMException && ['NotAllowedError', 'NoModificationAllowedError', 'SecurityError'].includes(e.name))
          return false;
        throw e;
      }
      await dir.removeEntry(probe);
      return true;
    },
    keep: async () => {
      await handle('put', dir);
    },
    async list() {
      const names: string[] = [];
      for await (const name of dir.keys()) names.push(name);
      return names;
    },
    async read(name) {
      if (!filePattern.test(name)) throw Error();
      const file = await (await dir.getFileHandle(name)).getFile();
      if (file.size > 16000000) throw Error();
      return file.text();
    },
    async write(name, body) {
      if (viewer || !filePattern.test(name)) throw Error();
      const file = await dir.getFileHandle(name, { create: true });
      if ((await file.getFile()).size) throw Error('Revision already exists.');
      const writer = await file.createWritable();
      try {
        await writer.write(body);
        await writer.close();
      } catch (e) {
        await writer.abort().catch(() => {});
        throw e;
      }
    },
  };
}
export async function pickHouse() {
  if (!browser.showDirectoryPicker) throw Error('This device needs a browser with folder access.');
  return wrap(await browser.showDirectoryPicker({ mode: 'read' }), false);
}
export async function reopenHouse(viewer: boolean) {
  const dir = await handle('get');
  if (!dir || (await dir.queryPermission({ mode: viewer ? 'read' : 'readwrite' })) !== 'granted') return;
  return wrap(dir, viewer);
}
export async function forgetHouse() {
  await handle('delete');
}
