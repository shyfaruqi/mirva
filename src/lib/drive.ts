import { cloudId, destination, filePattern, invitation, type Binding, type Invite, type Service } from '../core/household';
import type { Selected } from './folder';
import { access } from './cloudAuth';

export type Cloud = NonNullable<Binding['cloud']>;
export function code(i: Invite) {
  return ['MV1', i.service === 'OneDrive' ? 'M' : 'G', i.drive, i.item, i.root, i.role].join('.');
}
export function decode(input: string) {
  const [version, s, drive, item, root, role, ...extra] = input.replace(/\s/g, '').split('.');
  const result = invitation.safeParse({
    service: s === 'M' ? 'OneDrive' : s === 'G' ? 'Google Drive' : null,
    drive,
    item,
    root,
    role,
  });
  if (version !== 'MV1' || extra.length || !result.success) throw Error('Paste the complete Mirva code from your invitation.');
  return result.data;
}
const graph = 'https://graph.microsoft.com/v1.0';
const google = 'https://www.googleapis.com';
const files = '/drive/v3/files';
const json = (value: unknown) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(value),
});
function client(service: Service) {
  const origin = service === 'OneDrive' ? graph : google;
  return async (path: string, init?: RequestInit) => {
    const key = (await access(service)).token;
    const res = await fetch(origin + path, {
      ...init,
      redirect: 'error',
      headers: { ...init?.headers, Authorization: 'Bearer ' + key },
    });
    if (!res.ok || res.status === 207)
      throw Error(
        res.status === 401
          ? 'Sign in again to continue.'
          : res.status === 403 || res.status === 404
            ? 'Access denied. Check the invited account and permissions.'
            : 'Drive request failed. Check your connection and try again.',
      );
    return res.json();
  };
}
export async function identity(service: Service) {
  const call = client(service);
  const result =
    service === 'OneDrive'
      ? await call('/me/drive?$select=id,owner')
      : (await call('/drive/v3/about?fields=user(permissionId,emailAddress)')).user;
  return {
    principal: cloudId.parse(service === 'OneDrive' ? result.id : result.permissionId),
    display: result.owner?.user?.displayName ?? result.emailAddress ?? 'Signed in',
  };
}
async function identify(service: Service) {
  return (await identity(service)).principal;
}
export async function createHome(service: Service, principal: string) {
  const ms = service === 'OneDrive';
  const call = client(service);
  const name = 'Mirva household ' + Date.now();
  if ((await identify(service)) !== principal) throw Error('Account changed. Sign in again.');
  const result = ms
    ? await call('/me/drive/root/children', json({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }))
    : await call(files, json({ name, mimeType: 'application/vnd.google-apps.folder', writersCanShare: false }));
  return { ...destination.parse({ service, item: result.id, drive: ms ? principal : 'mydrive' }), principal, owner: true };
}
function pathOf(c: Cloud) {
  return c.service === 'OneDrive' ? '/drives/' + c.drive + '/items/' + c.item : files + '/' + c.item;
}
export async function invite(c: Cloud, root: string, email: string, role: Invite['role']) {
  if (
    !c.owner ||
    !/^\S+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.length > 254 ||
    /[,;<>]/.test(email) ||
    email.split('@').length !== 2
  )
    throw Error('Enter one valid email address.');
  if ((await identify(c.service)) !== c.principal) throw Error('Sign in as the household owner.');
  const key = code({ ...c, root, role });
  const message =
    'Join my household in Mirva: mirva://share?invite=' +
    key +
    '\nOr open Settings > Share plan > Join with a code. Sign in with the invited account and paste this code:\n' +
    key;
  const call = client(c.service),
    path = pathOf(c);
  if (c.service === 'OneDrive') {
    const result = await call(
      path + '/invite',
      json({ recipients: [{ email }], roles: [role], requireSignIn: true, sendInvitation: true, message }),
    );
    if (!result.value?.length || result.value.some((v: { error?: unknown; id?: string }) => v.error || !v.id))
      throw Error('OneDrive did not confirm the invitation.');
  } else {
    const result = await call(
      path + '/permissions?sendNotificationEmail=true&emailMessage=' + encodeURIComponent(message),
      json({ type: 'user', role: role === 'read' ? 'reader' : 'writer', emailAddress: email }),
    );
    if (!result.id) throw Error('Google did not confirm the invitation.');
  }
  return key;
}
// The invitation describes the requested role. Only Drive can grant it.
export async function verifyEditor(c: Cloud) {
  const call = client(c.service);
  const path = pathOf(c);
  const canEdit =
    c.service === 'Google Drive'
      ? (await call(path + '?fields=capabilities(canAddChildren)')).capabilities?.canAddChildren
      : c.drive === c.principal ||
        (await call(path + '/permissions')).value?.some((p: { roles?: string[] }) =>
          p.roles?.some((r) => r === 'write' || r === 'owner'),
        );
  if (!canEdit) throw Error('Your account does not have edit access. Ask the owner for a new invitation.');
}
export function openCloud(c: Cloud, viewer: boolean): Selected {
  const ms = c.service === 'OneDrive',
    call = client(c.service),
    path = pathOf(c);
  const ids = new Map<string, string>();
  let cache: { id: string; body: string } | undefined;
  async function download(id: string) {
    if (!ms) return JSON.stringify(await call(files + '/' + id + '?alt=media'));
    const meta = await call('/drives/' + c.drive + '/items/' + id + '?$select=id,@microsoft.graph.downloadUrl');
    const source = meta['@microsoft.graph.downloadUrl'];
    if (typeof source !== 'string' || !source.startsWith('https://')) throw Error('Missing OneDrive download.');
    const data = await fetch(source, { credentials: 'omit' });
    if (!data.ok) throw Error('Could not read OneDrive budget.');
    return data.text();
  }
  const remember = (entry: { name: string; id: string }) => {
    if (filePattern.test(entry.name)) {
      if (ids.has(entry.name)) throw Error('Duplicate household revision.');
      ids.set(entry.name, cloudId.parse(entry.id));
    }
  };
  return {
    name: 'Family budget',
    keep: async () => {},
    async list() {
      if ((await identify(c.service)) !== c.principal) throw Error('Sign in with the original account.');
      ids.clear();
      const first = ms
        ? path + '/children?$select=id,name'
        : files +
          '?fields=nextPageToken,files(id,name)&q=' +
          encodeURIComponent("'" + c.item + "' in parents and trashed=false");
      let url = first;
      do {
        const page = await call(url);
        (ms ? page.value : page.files).forEach(remember);
        const next = page['@odata.nextLink'];
        if (ms && next && !next.startsWith(graph + '/')) throw Error('Invalid OneDrive page.');
        url = ms
          ? next?.slice(graph.length)
          : page.nextPageToken
            ? first + '&pageToken=' + encodeURIComponent(page.nextPageToken)
            : '';
      } while (url);
      return [...ids.keys()];
    },
    async read(name) {
      const id = ids.get(name);
      if (!id) throw Error('Missing household revision.');
      // Revision IDs are immutable. Listing still checks provider access on each sync.
      if (cache?.id !== id) cache = { id, body: await download(id) };
      return cache.body;
    },
    async write(name, body) {
      if (viewer || !filePattern.test(name) || ids.has(name)) throw Error('Cannot write this revision.');
      const boundary = 'mirva_' + name;
      const file = ms
        ? await call(path + ':/' + name + ':/content?@microsoft.graph.conflictBehavior=fail', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body,
          })
        : await call('/upload' + files + '?uploadType=multipart&fields=id,name', {
            method: 'POST',
            headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
            body: [
              '--' + boundary,
              'Content-Type: application/json; charset=UTF-8',
              '',
              JSON.stringify({ name, parents: [c.item] }),
              '--' + boundary,
              'Content-Type: application/json',
              '',
              body,
              '--' + boundary + '--',
              '',
            ].join('\r\n'),
          });
      if (file.name !== name) throw Error('Drive did not save this revision.');
      remember(file);
    },
  };
}
