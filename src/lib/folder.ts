import { Directory, File } from 'expo-file-system';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { filePattern, type DirectoryAccess } from '../core/household';
export type Selected = DirectoryAccess & {
  location?: string;
  keep: () => Promise<void>;
  canWrite: (probe: string) => Promise<boolean>;
};
export const available = true;
export const nativeSharing = false;
export async function shareFolder(_root: string) {
  throw Error('Use a shared link on your phone.');
}
const storageKey = 'mirva:household-directory';
function wrap(dir: Directory, viewer: boolean): Selected {
  const files = new Map<string, File>();
  return {
    name: dir.name,
    location: decodeURIComponent(dir.uri),
    async canWrite(probe) {
      // Directory pickers do not expose the drive's effective permissions.
      let test: File;
      try {
        test = dir.createFile(probe, 'text/plain');
      } catch {
        return false;
      }
      await test.delete();
      return true;
    },
    keep: () => AsyncStorage.setItem(storageKey, dir.uri),
    async list() {
      files.clear();
      const entries = dir.list();
      for (const item of entries) if (item instanceof File && filePattern.test(item.name)) files.set(item.name, item);
      return entries.map((e) => e.name);
    },
    async read(name) {
      const f = files.get(name);
      if (!f || f.size > 16000000) throw Error('Revision unavailable.');
      return f.text();
    },
    async write(name, body) {
      if (viewer || !filePattern.test(name) || files.has(name)) throw Error('Cannot create revision.');
      const file = dir.createFile(name, 'application/json');
      if (file.name !== name) throw Error('This storage provider changed the filename.');
      await file.write(body);
      files.set(name, file);
    },
  };
}
export async function pickHouse(_initial?: string) {
  return wrap(await Directory.pickDirectoryAsync(), false);
}
export async function folderLocation() {
  const uri = await AsyncStorage.getItem(storageKey);
  return uri ? decodeURIComponent(uri) : undefined;
}
export async function reopenHouse(viewer: boolean) {
  const uri = await AsyncStorage.getItem(storageKey);
  if (uri) {
    const directory = new Directory(uri);
    if (directory.exists) return wrap(directory, viewer);
  }
}
export async function forgetHouse() {
  await AsyncStorage.removeItem(storageKey);
}
