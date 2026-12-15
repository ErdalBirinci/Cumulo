import { expect, test } from "@playwright/test";

/**
 * Webhook endpoints without secrets in the shell: the handshakes work, and a request that cannot
 * be verified is refused. With secrets configured the refusal is 401; without them it is 503.
 * Either way nothing is queued and no row changes.
 */

test("Dropbox challenge is echoed as plain text", async ({ request }) => {
  const response = await request.get("/api/webhooks/dropbox?challenge=hello-123");
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe("hello-123");
});

test("Dropbox notification with a bad signature is refused", async ({ request }) => {
  const response = await request.post("/api/webhooks/dropbox", {
    data: { list_folder: { accounts: ["dbid:unknown"] } },
    headers: { "x-dropbox-signature": "deadbeef" },
  });
  expect([401, 503]).toContain(response.status());
});

test("Graph validation token is echoed as plain text", async ({ request }) => {
  const response = await request.post("/api/webhooks/microsoft?validationToken=tok-42", {
    headers: { "content-type": "text/plain" },
    data: "",
  });
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe("tok-42");
});

test("Graph notification with a wrong client state is refused", async ({ request }) => {
  const response = await request.post("/api/webhooks/microsoft", {
    data: { value: [{ subscriptionId: "sub-unknown", clientState: "wrong-state" }] },
  });
  expect([401, 503]).toContain(response.status());
});
