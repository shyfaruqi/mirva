import { driveRef, filePattern, type DriveRef } from './household';
import type { Selected } from '../lib/folder';

export type Service = DriveRef['service'];
export type RequestDrive = (
  url: string,
  method: string,
  body?: string,
  content?: string,
) => Promise<{ status: number; text: string }>;
export const graph = 'https://graph.microsoft.com/v1.0';
export const google = 'https://www.googleapis.com/drive/v3';
const mime = 'application/vnd.google-apps.folder';
const folderName = 'Mirva Household';
const encode = encodeURIComponent;
type Item = {
  id: string;
  name: string;
  size?: string | number;
  folder?: object;
  parentReference?: { driveId: string };
  mimeType?: string;
  capabilities?: { canAddChildren?: boolean };
  remoteItem?: Item;
  webUrl?: string;
  trashed?: boolean;
};
type Page = { files?: Item[]; value?: Item[]; nextPageToken?: string; '@odata.nextLink'?: string };
export type Location = { ref: DriveRef; name: string; writable?: boolean; url?: string };
export class AccessError extends Error {
  constructor(public status: number) {
    super(
      status === 401
        ? 'Sign in again to resume sync.'
        : status === 403
          ? 'Access denied. Check the account and sharing permissions.'
          : status === 404
            ? 'Household not found. Check the invitation and account.'
            : status === 429
              ? 'Drive is busy. Mirva will retry later.'
              : 'Drive request failed. Check the connection and try again.',
    );
  }
}
function sharedId(link: string) {
  // Graph requires a base64url-encoded sharing URL. Drive links are ASCII after URL normalization.
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = 'u!',
    bits = 0,
    n = 0;
  for (const ch of link) {
    bits = (bits << 8) | ch.charCodeAt(0);
    n += 8;
    while (n >= 6) {
      n -= 6;
      out += chars[(bits >> n) & 63];
    }
  }
  if (n) out += chars[(bits << (6 - n)) & 63];
  return out;
}
export function invitationPath(service: Service, input: string) {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw Error('Paste the folder link from the invitation.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw Error('Invalid folder link.');
  if (service === 'OneDrive' && ['1drv.ms', 'onedrive.live.com'].includes(url.hostname))
    return graph + '/shares/' + sharedId(url.href) + '/driveItem';
  const match = /^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)/.exec(url.pathname);
  if (service === 'Google Drive' && url.hostname === 'drive.google.com' && match)
    return google + '/files/' + match[1] + '?fields=' + fields;
  throw Error('Use a ' + service + ' folder link.');
}
const fields = 'id,name,mimeType,trashed,capabilities(canAddChildren)';
export function driveClient(service: Service, request: RequestDrive) {
  const ms = service === 'OneDrive';
  async function raw(url: string, method = 'GET', body?: string, content = 'application/json') {
    if (
      !url.startsWith(ms ? graph + '/' : google + '/') &&
      !(!ms && url.startsWith('https://www.googleapis.com/upload/drive/v3/'))
    )
      throw Error('Unexpected drive address.');
    const r = await request(url, method, body, content);
    if (r.status < 200 || r.status >= 300) throw new AccessError(r.status);
    if (r.text.length > 16000000) throw Error('Drive response too large.');
    return r.text;
  }
  async function api<T>(url: string, method = 'GET', payload?: unknown): Promise<T> {
    const text = await raw(url, method, payload === undefined ? undefined : JSON.stringify(payload));
    if (!text) throw Error('Incomplete drive response.');
    return JSON.parse(text);
  }
  const item = (ref: DriveRef) => {
    const checked = driveRef.parse(ref);
    if (checked.service !== service || (ms && !checked.drive)) throw Error('Wrong drive.');
    return ms ? graph + '/drives/' + checked.drive + '/items/' + checked.id : google + '/files/' + checked.id;
  };
  function location(entry: Item): Location {
    const x = entry.remoteItem ?? entry;
    if (x.trashed || !(ms ? x.folder : x.mimeType === mime)) throw Error('Choose the household folder.');
    const ref = driveRef.parse({ service, id: x.id, drive: x.parentReference?.driveId });
    item(ref);
    return {
      name: x.name,
      ref,
      writable: x.capabilities?.canAddChildren,
      url: ms ? x.webUrl : 'https://drive.google.com/drive/folders/' + x.id,
    };
  }
  async function pages(first: string) {
    const list: Item[] = [];
    let url: string | undefined = first;
    const seen = new Set<string>();
    while (url) {
      if (seen.has(url) || seen.size >= 200) throw Error('Incomplete drive listing.');
      seen.add(url);
      const page: Page = await api<Page>(url);
      const entries = ms ? page.value : page.files;
      if (!entries) throw Error('Missing drive listing.');
      list.push(...entries);
      url = ms ? page['@odata.nextLink'] : page.nextPageToken ? first + '&pageToken=' + encode(page.nextPageToken) : undefined;
    }
    return list;
  }
  async function lookup(ref: DriveRef) {
    return location(await api<Item>(item(ref) + (ms ? '' : '?fields=' + fields)));
  }
  async function discover() {
    const entries = await pages(
      ms
        ? graph + '/me/drive/root/children?$select=id,name,folder,parentReference,webUrl,remoteItem&$top=200'
        : google +
            '/files?q=' +
            encode("trashed = false and mimeType = '" + mime + "' and name contains 'Mirva Household'") +
            '&fields=nextPageToken,files(' +
            fields +
            ')&pageSize=100',
    );
    return entries
      .filter((x) => (x.remoteItem ?? x).name.startsWith(folderName) && (!ms || (x.remoteItem ?? x).folder))
      .map(location);
  }
  async function create() {
    const name = folderName + ' ' + new Date().toISOString().slice(0, 10);
    return location(
      await api<Item>(
        ms ? graph + '/me/drive/root/children' : google + '/files?fields=' + fields,
        'POST',
        ms ? { name, folder: {}, '@microsoft.graph.conflictBehavior': 'rename' } : { name, mimeType: mime },
      ),
    );
  }
  async function invite(ref: DriveRef, email: string, edit: boolean) {
    const address = email.trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(address)) throw Error('Enter one email address.');
    const base = item(ref);
    const message =
      'Open the shared folder, then in Mirva choose Share → ' + service + ' and join the household using the folder link.';
    if (ms) {
      const response = await api<{ value?: { error?: unknown }[] }>(base + '/invite', 'POST', {
        recipients: [{ email: address }],
        roles: [edit ? 'write' : 'read'],
        sendInvitation: true,
        requireSignIn: true,
        message,
      });
      if (!response.value?.length || response.value.some((x) => x.error))
        throw Error('OneDrive could not confirm the invitation.');
    } else
      await api(base + '/permissions?sendNotificationEmail=true&emailMessage=' + encode(message), 'POST', {
        type: 'user',
        role: edit ? 'writer' : 'reader',
        emailAddress: address,
      });
  }
  function directory(house: Location): Selected {
    const base = item(house.ref);
    const map = new Map<string, Item>();
    const put = (name: string) => base + ':/' + encode(name) + ':/content?@microsoft.graph.conflictBehavior=fail';
    return {
      name: house.name,
      keep: async () => {},
      async canWrite(probe) {
        if (!ms) return !!house.writable;
        if (!/^MirvaAccess-[a-f0-9]{24}\.txt$/.test(probe)) throw Error('Invalid access check.');
        let file: Item;
        try {
          file = JSON.parse(await raw(put(probe), 'PUT', 'Mirva write check', 'text/plain'));
        } catch (e) {
          if (e instanceof AccessError && e.status === 403) return false;
          throw e;
        }
        if (file.name !== probe || !file.id) throw Error('Could not verify drive access.');
        await raw(item({ ...house.ref, id: file.id }), 'DELETE');
        return true;
      },
      async list() {
        const files = await pages(
          ms
            ? base + '/children?$select=id,name,size&$top=200'
            : google +
                '/files?q=' +
                encode("'" + house.ref.id + "' in parents and trashed = false") +
                '&fields=nextPageToken,files(id,name,size)&pageSize=1000',
        );
        map.clear();
        for (const file of files) map.set(file.name, file);
        return files.map((f) => f.name);
      },
      async read(name) {
        const file = map.get(name);
        if (!filePattern.test(name) || !file || Number(file.size) > 16000000) throw Error('Invalid household file.');
        return raw(item({ ...house.ref, id: file.id }) + (ms ? '/content' : '?alt=media'));
      },
      async write(name, body) {
        if (!filePattern.test(name) || map.has(name) || house.writable === false) throw Error('Cannot write that revision.');
        const boundary = 'Mirva_' + name.slice(10, 34);
        const part = (v: string) => '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + v + '\r\n';
        const file: Item = JSON.parse(
          ms
            ? await raw(put(name), 'PUT', body, 'application/octet-stream')
            : await raw(
                'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size',
                'POST',
                part(JSON.stringify({ name, parents: [house.ref.id] })) + part(body) + '--' + boundary + '--\r\n',
                'multipart/related; boundary=' + boundary,
              ),
        );
        if (!file.id || file.name !== name) throw Error('Upload could not be verified.');
        map.set(name, file);
      },
    };
  }
  return {
    create,
    discover,
    lookup,
    invite,
    directory,
    fromLink: async (link: string) => location(await api<Item>(invitationPath(service, link))),
  };
}
