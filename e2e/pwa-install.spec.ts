import { expect, test, type Page } from "@playwright/test";

/**
 * PWA install button.
 *
 * The header shows "Install app" only after the browser fires `beforeinstallprompt`. A real
 * install prompt depends on browser UI and an HTTPS origin, so these tests dispatch the event by
 * hand. The page is hydrated first: a synthetic event sent before hydration would be lost because
 * the install-prompt listener lives in the client bundle. The retry loop around the dispatch
 * closes that race without a fixed sleep.
 *
 * The UI is Turkish: the Playwright config sets locale tr-TR and the tests open /tr.
 */
const INSTALL_LABEL = "Uygulamayı yükle";

type PromptWindow = Window & { __installPromptCalls?: number };

async function openLanding(page: Page): Promise<void> {
  await page.goto("/tr", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

async function dispatchBeforeInstallPrompt(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as PromptWindow;
    w.__installPromptCalls = 0;

    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        w.__installPromptCalls = (w.__installPromptCalls ?? 0) + 1;
      },
      userChoice: Promise.resolve({ outcome: "accepted", platform: "web" }),
    });
    window.dispatchEvent(event);
  });
}

/** Dispatches the event until the hydrated page shows the button (the store keeps it). */
async function showInstallButton(page: Page) {
  const button = page.getByRole("button", { name: INSTALL_LABEL, exact: true });

  await expect(async () => {
    await dispatchBeforeInstallPrompt(page);
    await expect(button).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });

  return button;
}

test("install button stays absent when the browser sends no install prompt", async ({ page }) => {
  await openLanding(page);

  await expect(page.getByRole("button", { name: INSTALL_LABEL, exact: true })).toHaveCount(0);
});

test("install button appears on beforeinstallprompt and calls prompt once on click", async ({
  page,
}) => {
  await openLanding(page);
  const button = await showInstallButton(page);

  await button.click();

  await expect
    .poll(() => page.evaluate(() => (window as PromptWindow).__installPromptCalls ?? 0))
    .toBe(1);

  // One captured event can be prompted once, so the button goes away after the click.
  await expect(button).toHaveCount(0);
  expect(await page.evaluate(() => (window as PromptWindow).__installPromptCalls)).toBe(1);
});

test("appinstalled hides the install button", async ({ page }) => {
  await openLanding(page);
  const button = await showInstallButton(page);

  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));

  await expect(button).toHaveCount(0);
});
