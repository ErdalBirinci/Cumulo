import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  parseDropboxNotification,
  parseGraphNotifications,
  safeEqualString,
  verifyDropboxSignature,
  verifyGraphClientState,
} from "./webhook-verify";

describe("Dropbox signature", () => {
  const secret = "dropbox-app-secret";
  const body = JSON.stringify({ list_folder: { accounts: ["dbid:abc"] } });
  const signature = createHmac("sha256", secret).update(body, "utf8").digest("hex");

  it("accepts the HMAC-SHA256 of the raw body", () => {
    expect(verifyDropboxSignature(body, signature, secret)).toBe(true);
    expect(verifyDropboxSignature(body, signature.toUpperCase(), secret)).toBe(true);
  });

  it("rejects a wrong secret, a changed body and an empty signature", () => {
    expect(verifyDropboxSignature(body, signature, "other-secret")).toBe(false);
    expect(verifyDropboxSignature(`${body} `, signature, secret)).toBe(false);
    expect(verifyDropboxSignature(body, null, secret)).toBe(false);
    expect(verifyDropboxSignature(body, "", secret)).toBe(false);
  });
});

describe("Graph client state", () => {
  it("accepts only the exact configured value", () => {
    expect(verifyGraphClientState("shared-state", "shared-state")).toBe(true);
    expect(verifyGraphClientState("shared-statf", "shared-state")).toBe(false);
    expect(verifyGraphClientState("", "shared-state")).toBe(false);
    expect(verifyGraphClientState(undefined, "shared-state")).toBe(false);
    expect(verifyGraphClientState("shared-state", "")).toBe(false);
  });
});

describe("notification bodies", () => {
  it("reads Dropbox account ids from list_folder and delta", () => {
    expect(
      parseDropboxNotification(
        JSON.stringify({ list_folder: { accounts: ["dbid:one", "dbid:two"] } }),
      ),
    ).toEqual({ accountIds: ["dbid:one", "dbid:two"] });
    expect(parseDropboxNotification(JSON.stringify({ delta: { users: [123] } }))).toEqual({
      accountIds: ["123"],
    });
    expect(parseDropboxNotification(JSON.stringify({ list_folder: {} }))).toEqual({
      accountIds: [],
    });
  });

  it("returns null for a body that is not a Dropbox notification", () => {
    expect(parseDropboxNotification("not json")).toBeNull();
    expect(parseDropboxNotification(JSON.stringify({ hello: "world" }))).toBeNull();
  });

  it("reads Graph notifications", () => {
    const body = JSON.stringify({
      value: [
        { subscriptionId: "sub-1", clientState: "shared", changeType: "updated" },
        { subscriptionId: "sub-2" },
      ],
    });
    expect(parseGraphNotifications(body)).toEqual([
      { subscriptionId: "sub-1", clientState: "shared", changeType: "updated" },
      { subscriptionId: "sub-2" },
    ]);
  });

  it("returns null for a body that is not a Graph notification", () => {
    expect(parseGraphNotifications("not json")).toBeNull();
    expect(parseGraphNotifications(JSON.stringify({ value: [{}] }))).toBeNull();
  });
});

describe("safeEqualString", () => {
  it("compares equal and different strings", () => {
    expect(safeEqualString("abc", "abc")).toBe(true);
    expect(safeEqualString("abc", "abd")).toBe(false);
    expect(safeEqualString("abc", "abcd")).toBe(false);
  });
});
