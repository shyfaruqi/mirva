import { expect, it, vi } from 'vitest';
import { driveClient, graph, google, invitationPath, type RequestDrive } from '../drive';
import { exchange, history, publish, bindingSchema } from '../household';
import { emptyData } from '../types';

for (const service of ['OneDrive', 'Google Drive'] as const) {
  const ms = service === 'OneDrive';
  const home = ms
    ? { name: 'Mirva Household', id: 'abc!d', parentReference: { driveId: 'drive' }, folder: {} }
    : {
        name: 'Mirva Household',
        id: 'abc-d',
        mimeType: 'application/vnd.google-apps.folder',
        capabilities: { canAddChildren: true },
      };
  const link = ms ? 'https://1drv.ms/f/example?e=test' : 'https://drive.google.com/drive/folders/abc-d?usp=sharing';
  it(service + ' creates, reopens and reads revisions from another session without uploading credentials', async () => {
    const files = new Map<string, { id: string; name: string; body: string }>();
    const request = vi.fn<RequestDrive>(async (url, method, body) => {
      function ok(v: unknown) {
        return { status: 200, text: typeof v === 'string' ? v : JSON.stringify(v) };
      }
      if (method === 'POST' && (url.endsWith('/root/children') || url.startsWith(google + '/files?fields='))) return ok(home);
      if (method === 'GET' && (url.includes('/children?') || url.includes('files?q=')))
        return ok({ [ms ? 'value' : 'files']: [...files.values()] });
      if (method === 'PUT' || url.includes('/upload/')) {
        const parts = body!.split('\r\n');
        const name = ms ? url.split(':/')[2].split(':/content')[0].split(':')[0] : JSON.parse(parts[3]).name;
        const file = { name, id: 'revision' + files.size, body: ms ? body! : parts[7] };
        files.set(file.id, file);
        return ok(file);
      }
      if (url.endsWith('/content') || url.endsWith('?alt=media')) {
        const id = url
          .split('/')
          .at(ms ? -2 : -1)!
          .split('?')[0];
        return ok(files.get(id)!.body);
      }
      return ok(home);
    });
    const client = driveClient(service, request);
    const location = await client.create();
    const a = client.directory(location);
    const initial = emptyData();
    const root = 'a'.repeat(24);
    await publish(a, root, [], initial);
    const b = client.directory(await client.fromLink(link));
    expect(await (await history(b)).latest()).toMatchObject({ balance: initial.balance });
    const binding = bindingSchema.parse({
      folder: location.name,
      root,
      cursor: root,
      viewer: false,
      account: 0,
      provider: service,
      cloud: location.ref,
    });
    const update = { ...initial, balance: { ...initial.balance, amount: 456 } };
    await exchange(
      b,
      binding,
      update,
      () => 'b'.repeat(24),
      () => true,
    );
    const reopened = client.directory(await client.lookup(binding.cloud!));
    expect((await (await history(reopened)).latest()).balance.amount).toBe(456);
    expect(files.size).toBe(2);
    for (const file of files.values()) expect(file.body).not.toContain('access_token');
  });
  it(service + ' sends one email with the intended role and never includes the budget', async () => {
    const request = vi.fn<RequestDrive>(async (_url, method) => ({
      status: 200,
      text: JSON.stringify(method === 'GET' ? home : { value: [{}] }),
    }));
    const client = driveClient(service, request);
    const { ref } = await client.fromLink(link);
    for (const edit of [false, true]) {
      await client.invite(ref, 'member@example.org', edit);
      const [url, method, body] = request.mock.calls.at(-1)!;
      expect(method).toBe('POST');
      expect(url).toContain(ms ? '/invite' : '/permissions?sendNotificationEmail=true');
      expect(JSON.parse(body!)).toMatchObject(
        ms
          ? {
              sendInvitation: true,
              requireSignIn: true,
              roles: [edit ? 'write' : 'read'],
              recipients: [{ email: 'member@example.org' }],
            }
          : { type: 'user', role: edit ? 'writer' : 'reader', emailAddress: 'member@example.org' },
      );
      expect(body).not.toMatch(/balance|payments|bills/);
    }
    await expect(client.invite(ref, 'a@b.org,abc@abc.org', true)).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(3);
  });
  it(service + ' does not treat sign-in failure as an empty drive', async () => {
    const client = driveClient(service, async () => ({ status: 401, text: 'sensitive' }));
    await expect(client.discover()).rejects.toThrow('Sign in again');
    for (const url of ['file:///budget', 'https://1drv.ms.evil.com/f/a', 'https://drive.google.com@evil.org/drive/folders/abc'])
      expect(() => invitationPath(service, url)).toThrow();
  });
}
it('encodes a OneDrive invitation and prevents off-provider pagination', async () => {
  const url = 'https://1drv.ms/f/example?e=test';
  expect(invitationPath('OneDrive', url)).toBe(
    graph + '/shares/u!' + btoa(url).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') + '/driveItem',
  );
  const request = vi.fn<RequestDrive>(async () => ({
    status: 200,
    text: JSON.stringify({ value: [], '@odata.nextLink': 'https://example.org' }),
  }));
  await expect(driveClient('OneDrive', request).discover()).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(1);
});
