// Screenshots that need no account state: the sign-in page's email-code step, the device-folder
// entry in Settings › Sync signed out. Desktop and phone, light and dark.
// usage: [BASE=http://localhost:5186] [SHOTS=dir] node test/shots.mjs
import { chromium } from "playwright";
const BASE = process.env.BASE ?? "http://localhost:5186";
const SHOTS = process.env.SHOTS ?? "/tmp/claude-501/l6-shots";
const b = await chromium.launch();
for (const [w, h, size] of [[1440, 900, "desktop"], [390, 844, "phone"]]) for (const th of ["light", "dark"]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  await p.goto(`${BASE}/?theme=${th}#sign-in`);
  await p.getByRole("button", { name: "用邮箱验证码登录" }).click();
  await p.locator("#qe").fill(`l6-shot-${Date.now()}@test.local`);
  await p.getByRole("button", { name: "发送验证码" }).click();
  await p.locator("#qc").waitFor({ timeout: 15000 }).catch(() => {});
  await p.screenshot({ path: `${SHOTS}/11-email-code-${size}-${th}.png` });
  await p.goto(`${BASE}/?theme=${th}#settings`);
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${SHOTS}/12-settings-signed-out-${size}-${th}.png`, fullPage: true });
  await ctx.close();
}
await b.close();
