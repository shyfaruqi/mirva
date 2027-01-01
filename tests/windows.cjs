const { chromium, expect } = require("@playwright/test");
const { spawn, execFileSync } = require("node:child_process");
const net = require("node:net");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

async function smoke() {
  const exe = path.resolve("src-tauri/target/release/mirva.exe");
  fs.accessSync(exe);
  // Ask Windows for a free loopback port. Some WebView2 versions don't
  // write DevToolsActivePort when passed --remote-debugging-port=0.
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  await once(server, "close");
  const endpoint = "http://127.0.0.1:" + port;
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "mirva-test-"));
  // Elevated hosted runners use WebView2's per-executable policy because
  // runtime 150+ ignores argument overrides from elevated environments.
  const hosted =
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.RUNNER_ENVIRONMENT === "github-hosted";
  const policy = String.raw`HKLM\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`;
  const args = "--remote-debugging-port=" + port;
  if (hosted) {
    execFileSync("reg.exe", [
      "add",
      policy,
      "/v",
      "mirva.exe",
      "/t",
      "REG_SZ",
      "/d",
      args,
      "/f",
    ]);
  }
  try {
    const app = spawn(exe, [], {
      env: {
        ...process.env,
        WEBVIEW2_USER_DATA_FOLDER: profile,
        WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: args,
      },
    });
    let browser;
    try {
      await expect
        .poll(
          async () => {
            if (app.exitCode !== null)
              throw new Error("Mirva exited during startup: " + app.exitCode);
            try {
              const response = await fetch(endpoint + "/json/list", {
                signal: AbortSignal.timeout(1500),
              });
              const pages = await response.json();
              return pages.some(
                (p) =>
                  p.type === "page" &&
                  /^https?:\/\/tauri\.localhost\//.test(p.url),
              );
            } catch {
              return false;
            }
          },
          {
            timeout: 45000,
            message: "Waiting for the local Mirva release WebView",
          },
        )
        .toBe(true);
      browser = await chromium.connectOverCDP(endpoint, {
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
      await page.getByRole("button",{name:"Share",exact:true}).click();
      await expect(page.getByText("Choose folder",{exact:true})).toBeVisible();
      for (const provider of ["OneDrive", "Google Drive"]) {
        await page.getByRole("button", {name:provider,exact:true}).click();
        await expect(page.getByText("Sign in to "+provider,{exact:true})).toBeVisible();
        if (hosted) {
          await page.getByText("Sign in to "+provider,{exact:true}).click();
          await expect(page.getByText(/Windows setup needed/)).toBeVisible();
        }
        await page.getByRole("button", {name:"Cancel",exact:true}).last().click();
      }
      await page.getByText("Back",{exact:true}).last().click();
      await start.click();
      await expect(
        page.getByLabel("Checking balance", { exact: true }),
      ).toBeEditable();
      await page.getByText("Cancel", {exact:true}).click();
      await page.getByText("Try it with sample data", { exact: true }).click();
      await expect(
        page.getByText("Update balance", { exact: true }),
      ).toBeVisible();
      const paycheck=page.getByRole("checkbox",{name:"Your paycheck included in balance"}).first();
      await paycheck.click();
      await expect(paycheck).toBeChecked();
      await paycheck.click();
      await expect(paycheck).not.toBeChecked();
      await page.getByRole("tab", { name: "Calendar" }).click();
      await expect(page.getByText(/Choose a date/)).toBeVisible();
      await page.getByLabel("Next month").click();
      await page.getByRole("tab", { name: "Bills & income" }).click();
      await page.getByText("Import", { exact: true }).click();
      await page
        .getByLabel("Bill list")
        .fill("Sample utility $55 due on the 8th");
      await expect(
        page.getByText("Import 1 bill", { exact: true }),
      ).toBeVisible();
    } catch (error) {
      console.error("WebView profile folders:", fs.readdirSync(profile));
      throw error;
    } finally {
      await browser?.close();
      if (app.exitCode === null && app.signalCode === null) {
        const exited = new Promise((resolve) => app.once("exit", resolve));
        app.kill();
        await exited;
      }
    }
  } finally {
    if (hosted)
      execFileSync("reg.exe", ["delete", policy, "/v", "mirva.exe", "/f"]);
    // WebView2 continues flushing its profile briefly after the host exits.
    await new Promise((resolve) => setTimeout(resolve, 2500));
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
