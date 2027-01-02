const { chromium,expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

(async () => {
  const browser = await chromium.launch(process.platform === 'win32' ? { channel: 'msedge' } : {});
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  p.setDefaultTimeout(6000);
  const text = (s) => p.getByText(s, { exact: true }).and(p.locator(':not([inert] *)')).last();
  const shot = async (name) => {
    if (process.env.CAPTURE) await p.screenshot({ path: '.expo/' + name + '.png' });
  };
  try {
    await p.goto(pathToFileURL(path.resolve('docs/mockups.html')).href);
    await p.locator('nav').getByText('Try a purchase').click();
    await p.locator('#price').fill('750');
    assert.match(await p.locator('#result').innerText(), /590/);
    await p.locator('#when').selectOption({ index: 1 });
    assert.match(await p.locator('#result').innerText(), /1,340/);
    await p.locator('#os').selectOption('Android');
    assert.equal(await p.locator('.android').count(), 3);
    const url = 'http://localhost:58232/';
    await p.context().route(url + '**', (r) => {
      const file = path.resolve('dist', '.' + decodeURIComponent(new URL(r.request().url()).pathname));
      return r.fulfill({
        path:
          file.startsWith(path.resolve('dist') + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()
            ? file
            : 'dist/index.html',
      });
    });
    await p.goto(url);
    await text('Try it with sample data').click();
    await p.getByLabel('Update Checking balance').waitFor();
    await shot('demo');
    await p.getByLabel('Previous checklist month').click();
    await text('Back to today').click();
    const paycheck=p.getByRole('checkbox',{name:'Your paycheck included in balance'}).first();
    await paycheck.click();
    await expect(paycheck).toBeChecked();
    await p.getByLabel('Update Checking balance').getByText(/4,200/).waitFor();
    await paycheck.click();
    await expect(paycheck).not.toBeChecked();
    await text('Savings').click();
    await text('View account').click();
    await text('+ Add goal').waitFor();
    await p.getByRole('button',{name:'Update High-yield savings balance'}).last().click();
    await p.getByLabel('High-yield savings balance',{exact:true}).fill('2680');
    await text('Save balance').click();
    await p.getByText(/2,680 of/).last().waitFor();
    await p.getByRole('tab',{name:'Today'}).click();
    await p.getByRole('radio',{name:'Checking',exact:true}).first().click();
    await p.getByLabel('Update Checking balance').getByText(/4,200/).waitFor();
    await p.goto(url);
    await text('Continue').click();
    await p.getByLabel('Account name',{exact:true}).fill('Checking');
    const amountField = p.getByLabel('Checking balance', { exact: true });
    await amountField.fill('abc');
    await expect(amountField).toHaveValue('');
    await amountField.fill('$2,000.00');
    await expect(amountField).toHaveValue('2000.00');
    await text('Continue').click();
    await text('Continue').click();
    await text('Continue').click();
    const bill=p.getByLabel('Bill name',{exact:true});
    await expect(bill).toHaveCount(1);
    const date=p.getByRole('button',{name:'Next due date',exact:true});
    await date.click();
    const calendar=p.getByRole('dialog',{name:'Next due date'});
    await calendar.getByLabel('Next month').click();
    await calendar.getByText('15',{exact:true}).click();
    await expect(date).toContainText('15');
    await date.click();
    await calendar.getByText('Today',{exact:true}).click();
    for (const name of ['Water','Power']){
      await bill.fill(name);
      await p.getByLabel('Amount',{exact:true}).fill('20');
      await text('Add bill').click();
      await expect(bill).toHaveValue('');
    }
    await text('Bills added · 2').waitFor();
    await shot('setup-two');
    await text('Edit').click();
    await bill.fill('Energy');
    await text('Save changes').click();
    await text('Energy').waitFor();
    await text('Remove').click();
    await text('Remove').click();
    await text('Continue').click();
    await text('Save and open Today').click();
    assert.equal(await text('Safe to spend').count(), 0);
    await p.getByRole('button',{name:'+ Add bill',exact:true}).click();
    await p.getByLabel('Name',{exact:true}).fill('Internet');
    const choose=async(label,option)=>{
      await p.getByRole('button',{name:label,exact:true}).and(p.locator(':not([inert] *)')).click();
      await p.getByRole('button',{name:option,exact:true}).click();
    };
    await choose('Category','Utilities');
    await choose('Amount type','Estimate');
    assert.equal(await text('Autopay').count(),0);
    await p.getByLabel('Amount', { exact: true }).fill('400');
    await choose('How often','Once');
    await text('Add bill').click();
    await text('$1,100').waitFor();
    await p.getByLabel('Internet included in balance').last().click();
    assert.equal(await text('Undo').count(),0);
    await p.getByLabel('Internet included in balance').last().click();
    await p.getByLabel('Change payment for Internet').click();
    await p.getByLabel('Actual amount',{exact:true}).fill('350');
    assert.equal(await text('Paid in full').count(),0);
    assert.equal(await text('Sent, not cleared').count(),0);
    await text('Save').click();
    await text('$1,150').waitFor();
    const internet=p.getByLabel('Internet included in balance').last();
    assert.equal(await internet.isChecked(),false);
    await internet.click();
    await p.getByRole('tab',{name:'Bills',exact:true}).click();
    await p.getByRole('radio',{name:'Budget vs actual'}).click();
    await p.getByText(/50 under/).last().waitFor();
    await text('$400 planned').waitFor();
    await p.getByRole('button',{name:'Details for Utilities'}).click();
    await text('Internet').waitFor();
    await shot('actuals');
    await p.getByRole('radio',{name:'Cash'}).click();
    await p.getByRole('tab',{name:'Today'}).click();
    assert.equal(await text('Undo').count(),0);
    await p.getByLabel('Internet included in balance').last().click();
    await p.getByLabel('Change payment for Internet').click();
    await p.getByLabel('Actual amount',{exact:true}).fill('100');
    await text('Save').click();
    await text('−$100').waitFor();
    await p.reload();
    await text('−$100').waitFor();
    assert.equal(await internet.isChecked(),false);
    await text('$1,400').waitFor();
    await internet.click();
    await internet.click();
    await text('−$100').waitFor();
    await p.getByLabel('Change payment for Internet').click();
    await p.getByLabel('Actual amount',{exact:true}).fill('400');
    await text('Save').click();
    await text('$1,100').waitFor();
    await text('−$400').waitFor();
    await shot('daily');
    await p.setViewportSize({ width: 1280, height: 850 });
    await p
      .getByText(/coming up/i)
      .last()
      .waitFor();
    await shot('desktop');
    const tip = p.getByRole('button',{name:/About Available to spend/});
    const balanceBtn = p.getByRole('button',{name:'Update Checking balance',exact:true});
    const before = await balanceBtn.boundingBox();
    await tip.hover();
    await p.getByTestId('info-tooltip').waitFor();
    assert.deepEqual(await balanceBtn.boundingBox(),before);
    await balanceBtn.hover();
    await p.getByTestId('info-tooltip').waitFor({state:'hidden'});
    await p.getByRole('radio',{name:'7 days'}).click();
    await p.getByRole('radio',{name:'30 days'}).click();
    const chart = p.getByRole('img', { name: /Projected balance/ }).last();
    await chart.hover({ position: { x: 40, y: 60 } });
    await p.getByTestId('balance-tooltip').getByText('Internet').waitFor();
    await shot('hover');
    await balanceBtn.hover();
    await p.getByTestId('balance-tooltip').waitFor({state:'hidden'});
    await p.getByRole('tab',{name:'Settings'}).click();
    await p.getByRole('button',{name:'Backups'}).click();
    await text('Share plan').click();
    await text('Import or export a copy').click();
    assert.equal(await p.title(), 'Mirva');
    const [download] = await Promise.all([p.waitForEvent('download'), text('Export this plan').click()]);
    assert.match(download.suggestedFilename(), /^Mirva-/);
    const copy = await download.path();
    assert.equal(JSON.parse(fs.readFileSync(copy, 'utf8')).data.payments.length, 0);
    await text('Back').click();
    await p.getByRole('tab', { name: 'Calendar' }).click();
    await p.getByText(/Choose a date/).waitFor();
    await shot('calendar');
    await p.getByLabel('Previous month').click();
    await shot('previous-month');
    await p.getByLabel('Next month').click();
    await p.getByRole('radio',{name:'Forecast'}).click();
    await p.getByRole('slider').and(p.locator(':not([inert] *)')).click();
    await p.getByText(/Choose a date/).waitFor();
    await p.getByRole('tab', { name: 'Today' }).click();
    await p.getByRole('tab',{name:'Settings'}).click();
    await p.getByRole('button',{name:'Backups'}).click();
    await text('Share plan').click();
    await text('Import or export a copy').click();
    const [picker] = await Promise.all([p.waitForEvent('filechooser'), text('Import a copy').click()]);
    await picker.setFiles({ name: 'plan.json', mimeType: 'application/json', buffer: fs.readFileSync(copy) });
    await text('Import account').click();
    await p.getByText('Checking (copy)').last().waitFor();
    await p.getByText(/Available to spend/).last().waitFor();
    await p.reload();
    await text('$1,100').waitFor();
    // Use two independent windows sharing the same test database.
    const another = await p.context().newPage();
    await another.goto(url);
    await another.getByLabel('Update Checking (copy) balance', { exact: true }).waitFor();
    async function setBalance(page, value) {
      await page.getByLabel('Update Checking (copy) balance', { exact: true }).click();
      await page.getByLabel('Checking (copy) balance', { exact: true }).fill(value);
      await page.getByText('Save balance', { exact: true }).click();
    }
    await setBalance(p, '2100');
    await text('$1,200').waitFor();
    await setBalance(another, '2200');
    await another.getByText(/Plan changed in another window/).waitFor({ timeout: 6000 });
    await another.close();
    await p.reload();
    await text('$1,200').waitFor();
    // Tamper only with the isolated browser profile to simulate a damaged disk record.
    await p.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('keepwise');
          open.onsuccess = () => {
            const db = open.result;
            const tx = db.transaction('plans', 'readwrite');
            const store = tx.objectStore('plans');
            const read = store.get(1);
            read.onsuccess = () => store.put({ ...read.result, body: 'broken json' }, 1);
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => reject(tx.error);
          };
        }),
    );
    await p.reload();
    await text('Storage unavailable').waitFor();
    await text('Retry').click();
    await text('Recover previous snapshot').click();
    await text('$1,100').waitFor();
    await p.reload();
    await text('$1,100').waitFor();
    await p.getByRole('tab', { name: 'Settings' }).click();
    if(await p.getByRole('button',{name:'Settings section'}).count())await p.getByRole('button',{name:'Settings section'}).click();
    await p.getByRole('button',{name:'Backups'}).click();
    p.once('dialog', (d) => d.accept());
    await text('Erase everything').click();
    await text('Get started').waitFor();
    await p.reload();
    await text('Get started').waitFor();
    const afterErase = await p.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open('keepwise');
          open.onsuccess = () => {
            const db = open.result;
            const read = db.transaction('plans').objectStore('plans').get(1);
            read.onsuccess = () => {
              db.close();
              resolve(read.result);
            };
            read.onerror = () => reject(read.error);
          };
        }),
    );
    assert.equal(afterErase.previous, null);
    assert.equal(JSON.parse(afterErase.body).accounts.length, 1);
    await p.getByRole('tab', {name:'Bills'}).click();
    await text('Add bill').click();
    await p.getByLabel('Name',{exact:true}).fill('Electricity');
    await p.getByLabel('Amount', { exact: true }).fill('180');
    await p.getByText(/live preview/i).waitFor();
    await text('Back').click();
    await p.getByRole('tab',{name:'Today'}).click();
    await text('Get started').waitFor();
    await p.getByRole('tab', {name:'Bills'}).click();
    await text('Import').click();
    const [csvPicker] = await Promise.all([p.waitForEvent('filechooser'),text('Open Excel, CSV or TSV').click()]);
    await csvPicker.setFiles({name:'bills.csv',mimeType:'text/csv',buffer:Buffer.from('Who,Due day,Cost\nTest Store,15,200')});
    await p.getByRole('button',{name:'Who · Test Store',exact:true}).click();
    await p.getByRole('button',{name:'Name',exact:true}).click();
    await text('Import 1 bill').waitFor();
    await p.getByLabel('Bill list').fill('Bill\tDay\tCash\tCredit\nRent\t1\t1200\t\nMusic\t9\t\t12\nRent\t1\t1200\t');
    await p.getByText(/1 skipped/).waitFor();
    await shot('paste');
    await text('Import 2 bills').click();
    await p.getByRole('radio',{name:'Credit'}).click();
    await text('Music').waitFor();
    await p.getByRole('radio',{name:'Cash'}).click();
    await text('Rent').click();
    await p.getByRole('radio',{name:'Loan'}).click();
    assert.equal(await p.getByLabel('Monthly payment',{exact:true}).inputValue(),'1200');
    await p.getByLabel('Balance',{exact:true}).fill('12000');
    await p.getByLabel('Payments left',{exact:true}).fill('10');
    await text('Save as loan').click();
    await text('$1,200 / mo').waitFor();
    await text('Add bill').click();
    await p.getByRole('radio', {name:'Loan'}).click();
    for (const [label,value] of [['Name','Bike'],['Balance','500'],['Monthly payment','50'],['Due day of month','18'],['Payments left','10']]) {
      await p.getByLabel(label,{exact:true}).fill(value);
    }
    await text('Add loan').click();
    await text('$1,250 / mo').waitFor();
    await shot('bills');
    await text('Credit').click();
    await p.getByRole('tab',{name:'Accounts'}).click();
    await text('Credit cards').click();
    await text('+ Add card').click();
    for (const [label,value] of [['Name','Everyday'],['Statement balance','250'],['Full balance','350'],['Minimum due','20'],['Due day of month','12'],['Interest rate (APR %)','18']]) {
      await p.getByLabel(label,{exact:true}).fill(value);
    }
    await choose('Monthly payment','Minimum');
    await text('Save').click();
    await p.getByRole('tab',{name:'Bills'}).click();
    await text('Credit').click();
    await choose('Filter by card','Everyday');
    await text('No bills on this card yet.').waitFor();
    await choose('Filter by card','Unassigned');
    await choose('Card for Music','Everyday');
    await text('No unassigned charges.').waitFor();
    await choose('Filter by card','All cards');
    await p.getByRole('tab',{name:'Accounts'}).click();
    await text('Credit cards').click();
    await choose('Credit card','Everyday');
    await expect(p.getByRole('button',{name:'Credit card'})).toContainText('Everyday');
    await p.getByText(/estimated interest through/).waitFor();
    await shot('cards');
    await p.getByRole('tab',{name:'Today'}).click();
    await p.getByLabel('Change payment for Everyday').first().click();
    await p.getByLabel('Actual amount',{exact:true}).fill('10');
    await p.getByText('Save',{exact:true}).and(p.locator(':not([inert] *)')).click();
    await p.getByLabel('Everyday included in balance').first().click();
    await expect(p.getByLabel('Everyday included in balance').first()).toBeChecked();
    await p.getByRole('tab',{name:'Accounts'}).click();
    await text('Credit cards').click();
    await choose('Credit card','Everyday');
    await p.getByRole('button',{name:'Change charge for Music'}).and(p.locator(':not([inert] *)')).click();
    await p.getByLabel('Actual amount').fill('9');
    await text('Save amount').click();
    await expect(p.getByRole('button',{name:'Change charge for Music'}).and(p.locator(':not([inert] *)'))).toContainText('$9');
    await text('Update card balance').click();
    await p.getByLabel('Current card balance',{exact:true}).fill('840');
    await text('Save card balance').click();
    await text('Monthly differences').waitFor();
    await p.reload();
    await p.getByRole('tab',{name:'Bills'}).click();
    await text('Credit').click();
    await p.getByRole('tab',{name:'Accounts'}).click();
    await text('Credit cards').click();
    await choose('Credit card','Everyday');
    await text('Monthly differences').waitFor();
    await p.getByRole('tab',{name:'Today'}).click();
    await expect(p.getByLabel('Everyday included in balance').first()).toBeChecked();
    await p.getByText('−$10',{exact:true}).first().waitFor();
    await p.setViewportSize({width:390,height:844});
    await p.getByRole('tab',{name:'Calendar'}).click();
    await p.getByText(/Choose a date/).waitFor();
    await shot('month-mobile');
    await p.getByLabel('Next month').click();
    await shot('mobile-activity');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
    await p.setViewportSize({width:1280,height:860});
    await shot('calendar-activity');
    assert.deepEqual(errors, []);
    console.log('Mockups, demo isolation, setup, bill, checkoff, payments, restart, desktop, sharing and calendar passed.');
  } catch (e) {
    console.error(e.message.slice(0,350));
    console.error((await p.locator('body').innerText().catch(()=> '')).slice(-550));
    throw e;
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
