import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

/**
 * First end-to-end smoke test: sign in through the form, then use the settings screens.
 *
 * The test makes one throwaway user through the sign-up API and deletes it again afterwards,
 * so it needs the same DATABASE_URL the running app uses. Field selectors use ids, not labels,
 * so a copy change does not break the test; the visible texts it checks are Turkish UI strings.
 *
 * Two tests: a wrong password first, then a real sign-in. The sign-in endpoint allows five
 * attempts per minute per IP, so keep this file small.
 */
const prisma = new PrismaClient();
const password = "Test1234!Test";
const email = `e2e-${Date.now()}@example.com`;

test.beforeAll(async ({ request, baseURL }) => {
  const response = await request.post("/api/auth/sign-up/email", {
    data: { email, password, name: "E2E" },
    headers: { origin: baseURL ?? "http://localhost:3000" },
  });
  expect(response.ok(), `sign-up failed with ${response.status()}`).toBeTruthy();
});

test.afterAll(async () => {
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    await prisma.auditLog.deleteMany({ where: { userId: user.id } });
    await prisma.authAccount.deleteMany({ where: { userId: user.id } });
    await prisma.session.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
  await prisma.$disconnect();
});

async function signIn(page: Page): Promise<void> {
  await page.goto("/tr/login");
  await expect(page.getByRole("heading", { name: "Tekrar hoş geldiniz" })).toBeVisible();
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.locator('form button[type="submit"]').click();
  // The form signs in on the client and then routes; wait for that before the next step.
  await expect(page).toHaveURL(/\/tr\/files/);
}

test("shows an error for a wrong password and stays on the login page", async ({ page }) => {
  await page.goto("/tr/login");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("WrongPassword!123");
  await page.locator('form button[type="submit"]').click();

  // Next.js also renders an empty role="alert" announcer, so look inside the form.
  await expect(page.locator('form [role="alert"]')).toHaveText("E-posta ve parola eşleşmiyor.");
  await expect(page).toHaveURL(/\/tr\/login/);
  await expect(page.locator("#email")).toBeVisible();

  // No session was created: a protected page still sends the visitor back to the form.
  await page.goto("/tr/files");
  await expect(page).toHaveURL(/\/tr\/login/);
});

test("signs in and uses the settings screens", async ({ page }) => {
  await signIn(page);
  await expect(page.locator("#email")).toHaveCount(0);

  await page.goto("/tr/settings/accounts");
  await expect(page.getByRole("heading", { name: "Bağlı hesaplar", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Yerel dizin" })).toBeVisible();

  await page.locator("summary", { hasText: "Dizini sil" }).click();
  await page.getByRole("button", { name: "Dizini sil", exact: true }).click();

  await expect(page).toHaveURL(/indexDeleted=/);
  await expect(page.getByText("Dizin zaten boş.")).toBeVisible();

  await page.goto("/tr/settings/activity");
  await expect(page.getByRole("heading", { name: "İşlem geçmişi" })).toBeVisible();
  await expect(page.getByText("Dizin silindi")).toBeVisible();

  // The other signed-in screens render for a user with no connected cloud yet.
  await page.goto("/tr/files");
  await expect(page.getByRole("heading", { name: "Tüm dosyalar", level: 1 })).toBeVisible();

  await page.goto("/tr/search?q=dosya");
  await expect(page.getByRole("heading", { name: "Arama", level: 1 })).toBeVisible();
  await expect(page.getByRole("group", { name: "Filtreler" })).toBeVisible();
});
