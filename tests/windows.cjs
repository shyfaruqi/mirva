const { chromium, expect } = require("@playwright/test");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

async function smoke() {
  const exe = path.resolve("src-tauri/target/release/mirva.exe");
  fs.accessSync(exe);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mirva-test-"));
  const app = spawn(exe, [], {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=0",
    },
  });
  let browser;
  try {
    // Only attach to the WebView that wrote its endpoint in this test's profile.
    const port = () => {
      if (app.exitCode !== null) throw new Error("Mirva exited during startup: " + app.exitCode);
      for (const dir of ["EBWebView", ""]) {
        const file = path.join(profile, dir, "DevToolsActivePort");
        if (fs.existsSync(file)) return parseInt(fs.readFileSync(file, "utf8"), 10);
      }
      return 0;
    };
    await expect.poll(port, { timeout: 45000 }).toBeGreaterThan(0);
    browser = await chromium.connectOverCDP("http://127.0.0.1:" + port(), {
      timeout: 15000,
    });
    const context = browser.contexts()[0];
    const page = context.pages()[0] ?? (await context.waitForEvent("page"));
    page.setDefaultTimeout(10000);
    await page.setViewportSize({ width: 1280, height: 860 });
    const today = page.getByRole("tab", { name: "Today" });
    const start = page.getByText("Start with my balance", { exact: true });
    await expect(start).toBeVisible();
    await expect(today).toHaveCSS("display", "flex");
    await expect(today).toHaveCSS("flex-direction", "row");
    const tab = await today.boundingBox();
    expect((await start.boundingBox()).x).toBeGreaterThan(tab.x + tab.width);
    await expect
      .poll(() =>
        page.evaluate(() =>
          Array.from(document.fonts).some(
            (f) => f.family.includes("Inter") && f.status === "loaded",
          ),
        ),
      )
      .toBe(true);
    await start.click();
    await expect(
      page.getByLabel("Checking balance", { exact: true }),
    ).toBeEditable();
    await page.getByRole("link", { name: "Today" }).click();
    await page.getByText("Try it with sample data", { exact: true }).click();
    await expect(
      page.getByText("Can I afford it?", { exact: true }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Calendar" }).click();
    await expect(page.getByText(/Choose a date/)).toBeVisible();
    await page.getByLabel("Next month").click();
    await page.getByRole("tab", { name: "Bills & income" }).click();
    await page.getByText("Paste bills", { exact: true }).click();
    await page.getByLabel("Bill list").fill("Sample utility $55 due on the 8th");
    await expect(page.getByText("Import 1 bill", { exact: true })).toBeVisible();
  } finally {
    await browser?.close();
    if (app.exitCode === null && app.signalCode === null) {
      const exited = new Promise(resolve => app.once("exit", resolve));
      app.kill();
      await exited;
    }
    // WebView2 continues flushing its profile briefly after the host exits.
    await new Promise(resolve => setTimeout(resolve, 2500));
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    });
  }
}

smoke().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
