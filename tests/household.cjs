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
        if(id==='viewer'){
          const query=FileSystemHandle.prototype.queryPermission;
          FileSystemHandle.prototype.queryPermission=function(options){
            return options?.mode==='readwrite'?Promise.resolve('denied'):query.call(this,options);
          };
        }
        if (id === 'native') {
          Object.defineProperty(navigator, 'userAgent', {value:'Windows WebView'});
          window.__TAURI_INTERNALS__ = {async invoke(cmd,args) {
            if (cmd === 'drive_configured') return false;
            if (cmd === 'select_folder') {
              window.initial=args.initial;
              return {grant:'local-only',name:'Family'};
            }
            if (args.grant !== 'local-only') throw Error('Wrong grant');
            if (cmd === 'share_folder') { window.sharedRoot = args.root; return; }
            if (cmd !== 'folder_io') throw Error('Unexpected command');
            if (args.action === 'probe') return !window.readOnly;
            if (args.action === 'location') return 'C:/OneDrive/Family';
            if (args.action === 'list') return Object.keys(localStorage).filter(k=>k.startsWith('MirvaSync-'));
            if (args.action === 'write') return localStorage.setItem(args.name,args.body);
            if (args.action === 'read') return localStorage.getItem(args.name);
            throw Error('Unexpected action');
          }};
        }
        window.showDirectoryPicker = async () =>
          (await navigator.storage.getDirectory()).getDirectoryHandle('family', { create: true });
      }, profile);
      await p.goto(url);
      await btn(p, 'Continue').waitFor();
      return p;
    }
    async function set(p, s) {
      await p.getByLabel('Checking balance', { exact: true }).fill(s);
      await click(p, 'Save balance');
    }
    async function join(p) {
      await click(p, 'Share');
      await click(p, 'Open shared folder');
      await click(p, 'Join household');
      await btn(p, 'Sync now').waitFor();
      await p.goto(url);
    }
    const owner = await setup('owner');
    await click(owner,'Continue');
    await owner.getByLabel('Account name',{exact:true}).fill('Checking');
    await owner.getByLabel('Checking balance',{exact:true}).fill('3456');
    for(let i=0;i<4;i++) await click(owner,'Continue');
    await click(owner,'Save and open Today');
    await owner.getByText(/Local only/).first().waitFor();
    await click(owner, 'Share');
    await click(owner, 'Choose empty folder');
    await click(owner, 'Start sharing this account');
    await btn(owner, 'Sync now').waitFor();
    console.log('created household');
    await owner.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async text => { window.invite = text; } }
    }));
    const link = 'https://1drv.ms/f/example';
    await owner.getByLabel('Folder link', {exact:true}).fill(link);
    await click(owner, 'Copy invitation');
    await owner.getByText('Invitation copied.').waitFor();
    const invitation = await owner.evaluate(() => window.invite);
    expect(invitation).toContain(link);
    expect(invitation).toContain('Join household');
    expect(invitation).not.toMatch(/3,?456|Balance|Checking/i);
    await owner.goto(url);
    await owner.getByText(/● Connected/).first().waitFor();
    const editor = await setup('second');
    await join(editor);
    await expect(editor.getByText(/3,456/).first()).toBeVisible();
    console.log('joined independent account');
    await click(editor, 'Update Checking balance');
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
    await expect(owner.getByText(/3,678/).first()).toBeVisible({ timeout: 7000 });
    console.log('automatic save, restart and pull passed');
    const viewer = await setup('viewer');
    await join(viewer);
    await expect(viewer.getByText(/3,678/).first()).toBeVisible();
    await expect(btn(viewer, 'Update Checking balance')).toBeDisabled();
    await viewer.getByText(/● Read only/).first().waitFor();
    await click(viewer, 'Share');
    await click(viewer, 'Disconnect');
    await click(viewer, 'Stop syncing');
    await btn(viewer, 'Open shared folder').waitFor();
    console.log('viewer joined and disconnected');
    const desktop = await setup('native');
    await click(desktop,'Continue');
    await desktop.getByLabel('Account name',{exact:true}).fill('Checking');
    await desktop.getByLabel('Checking balance',{exact:true}).fill('1000');
    for(let i=0;i<4;i++) await click(desktop,'Continue');
    await click(desktop,'Save and open Today');
    await click(desktop,'Share');
    await desktop.getByLabel('Folder path (optional)').fill('C:/OneDrive/Family');
    await click(desktop,'Verify folder');
    await desktop.getByText(/No Mirva budget here/).waitFor();
    await click(desktop,'Choose empty folder');
    await click(desktop,'Start sharing this account');
    await btn(desktop,'Share folder').waitFor();
    await desktop.getByText('C:/OneDrive/Family').waitFor();
    await desktop.reload();
    await click(desktop,'Share folder');
    await expect.poll(()=>desktop.evaluate(()=>!!window.sharedRoot &&
      !!localStorage.getItem('MirvaSync-'+window.sharedRoot+'.json'))).toBe(true);
    await expect(btn(desktop,'OneDrive')).toHaveCount(0);
    await click(desktop,'Disconnect');
    await click(desktop,'Stop syncing');
    await desktop.getByLabel('Folder path (optional)').fill('C:/OneDrive/Family');
    await click(desktop,'Choose empty folder');
    await desktop.getByText(/already has a budget/).waitFor();
    await click(desktop,'Verify folder');
    await desktop.getByText(/Folder verified/).waitFor();
    await desktop.getByText(/No local entries will be uploaded/).waitFor();
    expect(await desktop.evaluate(()=>window.initial)).toBe('C:/OneDrive/Family');
    await desktop.evaluate(()=>{
      const k=Object.keys(localStorage).find(n=>n.startsWith('MirvaSync-'));
      const revision=JSON.parse(localStorage.getItem(k));
      revision.plan.balance.amount=1350;
      localStorage.setItem(k,JSON.stringify(revision));
    });
    await click(desktop,'Join household');
    await desktop.getByText(/folder budget changed/).waitFor();
    await click(desktop,'Cancel');
    await click(desktop,'Verify folder');
    await desktop.getByText(/Folder verified/).waitFor();
    await desktop.evaluate(()=>{window.readOnly=true});
    await click(desktop,'Join household');
    await desktop.getByText(/budget or your access changed/).waitFor();
    await click(desktop,'Cancel');
    await desktop.evaluate(()=>{window.readOnly=false});
    await click(desktop,'Verify folder');
    await click(desktop,'Join household');
    await btn(desktop,'Sync now').waitFor();
    const portfolio=await desktop.evaluate(()=>new Promise(resolve=>{
      const db=indexedDB.open('keepwise');
      db.onsuccess=()=>{const row=db.result.transaction('plans').objectStore('plans').get(1);
        row.onsuccess=()=>resolve(JSON.parse(row.result.body))};
    }));
    expect(portfolio.accounts).toHaveLength(2);
    expect(portfolio.active).toBe(1);
    expect(portfolio.accounts[1].balance.amount).toBe(1350);
    expect(portfolio.accounts[0].balance.amount).toBe(1000);
    console.log('native folder grant, restart, share and local preservation passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
