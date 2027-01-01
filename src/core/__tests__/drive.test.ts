import { afterEach, expect, it, vi } from 'vitest';
import { code, decode, invite, openCloud, verifyEditor, type Cloud } from '../../lib/drive';
import type { Service } from '../household';
vi.mock('../../lib/cloudAuth', () => ({ access: async () => ({ token: 'test-secret' }) }));
const root = 'a'.repeat(24);
const owner = (service: Service): Cloud => ({
  service,
  item: 'i_1!a',
  drive: service === 'OneDrive' ? 'home' : 'mydrive',
  principal: 'home',
  owner: true,
});
afterEach(() => vi.unstubAllGlobals());
it('accepts wrapped invitations and rejects malformed IDs, extra fields and unknown providers', () => {
  const key = code({ ...owner('OneDrive'), root, role: 'read' });
  expect(decode(key.replace('.home', '.\nhome')).role).toBe('read');
  for (const x of [
    key + '.write',
    key.replace('home', '../me'),
    key.replace('.M.', '.Z.'),
    key.slice(1),
    key.replace(root, '1'),
  ])
    expect(() => decode(x)).toThrow();
});
for (const service of ['OneDrive', 'Google Drive'] as const) {
  const ms = service === 'OneDrive',
    cloud = owner(service);
  const principal = ms ? { id: 'home' } : { user: { permissionId: 'home' } };
  it(service + ' sends a single scoped invitation with no credentials in the message', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(principal))
      .mockResolvedValueOnce(Response.json(ms ? { value: [{ id: '1' }] } : { id: '1' }));
    vi.stubGlobal('fetch', mock);
    const email = 'reader@example.com';
    const key = await invite(cloud, root, email, 'read');
    const [url, init] = mock.mock.calls[1];
    const params = new URL(url).searchParams,
      body = JSON.parse(init.body);
    expect(ms ? body.message : params.get('emailMessage')).toContain(key);
    expect(url + init.body).not.toContain('test-secret');
    if (ms) expect(body).toMatchObject({ recipients: [{ email }], requireSignIn: true, sendInvitation: true, roles: ['read'] });
    else {
      expect(params.get('sendNotificationEmail')).toBe('true');
      expect(body).toMatchObject({ type: 'user', role: 'reader', emailAddress: email });
    }
  });
  it(service + ' blocks non-owner invites, multiple addresses and viewer uploads before network access', async () => {
    const mock = vi.fn();
    vi.stubGlobal('fetch', mock);
    await expect(invite({ ...cloud, owner: false }, root, 'a@example.com', 'read')).rejects.toThrow();
    await expect(invite(cloud, root, 'a@example.com,b@example.com', 'read')).rejects.toThrow();
    await expect(openCloud(cloud, true).write('MirvaSync-' + root + '.json', '{}')).rejects.toThrow();
    expect(mock).not.toHaveBeenCalled();
  });
  it(service + ' checks actual edit rights when a read code is modified', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(Response.json(ms ? { value: [{ roles: ['read'] }] } : { capabilities: { canAddChildren: false } })),
    );
    await expect(verifyEditor({ ...cloud, principal: 'guest', owner: false })).rejects.toThrow(/edit access/);
  });
  it(service + ' refuses wrong accounts and partial delivery', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json(ms ? { id: 'other' } : { user: { permissionId: 'other' } }))
      .mockResolvedValueOnce(Response.json(principal))
      .mockResolvedValueOnce(Response.json({}, { status: ms ? 207 : 403 }));
    vi.stubGlobal('fetch', mock);
    await expect(openCloud(cloud, false).list()).rejects.toThrow(/original account/);
    await expect(invite(cloud, root, 'a@example.com', 'write')).rejects.toThrow();
  });
}
