import { expect, test } from "@playwright/test";
import { PROVIDER_CATALOG } from "../apps/web/src/lib/provider-catalog";

/**
 * Landing page check: the "What comes next" section must list exactly the providers whose
 * catalog status is `planned` or `unavailable`, and the subtitle must state the planned count.
 *
 * The expected names are read from provider-catalog.ts, not typed into this test, so the test
 * fails when the catalog and the page drift apart. No database and no login are needed.
 */
const planned = PROVIDER_CATALOG.filter((provider) => provider.status === "planned");
const unavailable = PROVIDER_CATALOG.filter((provider) => provider.status === "unavailable");
const supported = PROVIDER_CATALOG.filter((provider) => provider.status === "supported");

test("lists the planned and unavailable providers from the catalog", async ({ page }) => {
  await page.goto("/tr");

  const section = page.locator("section", {
    has: page.getByRole("heading", { name: "Daha fazla bulut yolda" }),
  });
  await expect(section).toBeVisible();

  const lists = section.getByRole("list");
  await expect(lists).toHaveCount(2);

  const shownPlanned = await lists.nth(0).locator("li > span:first-child").allTextContents();
  const shownUnavailable = await lists.nth(1).locator("li > span:first-child").allTextContents();

  expect(shownPlanned).toEqual(planned.map((provider) => provider.name));
  expect(shownUnavailable).toEqual(unavailable.map((provider) => provider.name));

  // The subtitle states how many planned services have a public API.
  await expect(section).toContainText(`${planned.length} hizmetin genel API'si var`);

  // Services that already work are not part of this section.
  const text = await section.innerText();
  for (const provider of supported) {
    expect(text).not.toContain(provider.name);
  }
});
