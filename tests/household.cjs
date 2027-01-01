// Separate profiles sharing an Edge origin-private folder. No provider accounts or network.
const { chromium, expect } = require('@playwright/test');
const fs = require('node:fs'),
  path = require('node:path');
(async () => {
  const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {});
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const url = 'http://localhost:58232/';
    await context.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== new URL(url).origin) return r.abort();
      const file = path.resolve('dist', '.' + decodeURIComponent(u.pathname));
      return r.fulfill({
        path:
          file.startsWith(path.resolve('dist') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
            ? file
            : 'dist/index.html',
      });
    });
    const btn = (p, s) => p.getByRole('button', { name: s, exact: true }).last();
    async function click(p, s) {
      await btn(p, s).click();
    }
    async function setup(profile) {
      const p = await context.newPage();
      p.setDefaultTimeout(6000);
      p.on('pageerror', (e) => console.error(e.message));
      await p.addInitScript((id) => {
        const open = indexedDB.open.bind(indexedDB);
        indexedDB.open = (name, ...args) => open(id + '-' + name, ...args);
        window.showDirectoryPicker = async () =>
          (await navigator.storage.getDirectory()).getDirectoryHandle('family', { create: true });
      }, profile);
      await p.goto(url);
      await btn(p, 'Start with my balance').waitFor();
      return p;
    }
    async function set(p, s) {
      await p.getByLabel('Checking balance', { exact: true }).fill(s);
      await click(p, 'Save balance');
    }
    async function join(p, role) {
      await click(p, 'Share');
      await click(p, 'Use a folder instead');
      await click(p, 'Storage');
      await click(p, 'Google Drive');
      await click(p, 'Set up this device');
      await click(p, role);
      await click(p, 'Choose shared folder');
      await click(p, 'Join household');
      await btn(p, 'Check now').waitFor();
      await p.goto(url);
    }
    const owner = await setup('owner');
    await click(owner, 'Start with my balance');
    await set(owner, '3456');
    await click(owner, 'Confirm my plan');
    await click(owner, 'Share');
    await click(owner, 'Use a folder instead');
    await click(owner, 'Choose empty folder');
    await click(owner, 'Start sharing this account');
    await btn(owner, 'Check now').waitFor();
    console.log('created household');
    await owner.goto(url);
    const editor = await setup('second');
    await join(editor, 'Join as editor');
    await expect(editor.getByText(/Balance .3,456/).first()).toBeVisible();
    console.log('joined independent account');
    await click(editor, 'Update balance');
    await set(editor, '3678');
    await expect
      .poll(
        () =>
          owner.evaluate(async () => {
            const folder = await window.showDirectoryPicker();
            let count = 0;
            for await (const name of folder.keys()) if (name.startsWith('MirvaSync-')) count++;
            return count;
          }),
        { timeout: 7000 },
      )
      .toBe(2);
    await owner.reload();
    await expect(owner.getByText(/Balance .3,678/).first()).toBeVisible({ timeout: 7000 });
    console.log('automatic save, restart and pull passed');
    const viewer = await setup('viewer');
    await join(viewer, 'Join as viewer');
    await expect(viewer.getByText(/Balance .3,678/).first()).toBeVisible();
    await expect(btn(viewer, 'Update balance')).toHaveCount(0);
    await click(viewer, 'Share');
    await click(viewer, 'Disconnect');
    await click(viewer, 'Stop syncing');
    await btn(viewer, 'Use a folder instead').waitFor();
    console.log('viewer joined and disconnected');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
