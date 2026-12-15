"use client";

import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

/**
 * TOTP enrolment: password confirmation -> QR scan -> code verification -> backup codes.
 * Secrets are shown once. Better Auth stores the TOTP secret encrypted with the auth secret.
 */
export function TwoFactorPanel({ initialEnabled }: { initialEnabled: boolean }) {
  const t = useTranslations("security");
  const tCommon = useTranslations("common");
  const [enabled, setEnabled] = useState(initialEnabled);
  const [stage, setStage] = useState<"idle" | "password" | "scan" | "backup">("idle");
  const [mode, setMode] = useState<"enable" | "disable">("enable");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const manualKey = totpUri ? new URL(totpUri).searchParams.get("secret") : null;

  function reset() {
    setStage("idle");
    setPassword("");
    setCode("");
    setTotpUri(null);
    setBackupCodes([]);
    setError(null);
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      if (mode === "enable") {
        const result = await authClient.twoFactor.enable({ password });
        if (result.error) {
          setError(t("errorGeneric"));
          return;
        }
        const data = result.data as { totpURI?: string; backupCodes?: string[] } | null;
        setTotpUri(data?.totpURI ?? null);
        setBackupCodes(data?.backupCodes ?? []);
        setStage("scan");
      } else {
        const result = await authClient.twoFactor.disable({ password });
        if (result.error) {
          setError(t("errorGeneric"));
          return;
        }
        setEnabled(false);
        reset();
      }
    } catch {
      setError(t("errorGeneric"));
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await authClient.twoFactor.verifyTotp({ code });
      if (result.error) {
        setError(t("errorGeneric"));
        return;
      }
      setEnabled(true);
      setStage("backup");
    } catch {
      setError(t("errorGeneric"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium">
            {t("twoFactorTitle")}{" "}
            <span className="ml-1 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
              {enabled ? t("enabledLabel") : t("disabledLabel")}
            </span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{t("twoFactorBody")}</p>
        </div>
        {stage === "idle" ? (
          <Button
            variant={enabled ? "outline" : "default"}
            size="sm"
            onClick={() => {
              setMode(enabled ? "disable" : "enable");
              setStage("password");
              setError(null);
            }}
          >
            {enabled ? t("disable") : t("enable")}
          </Button>
        ) : null}
      </div>

      {stage === "password" ? (
        <form onSubmit={submitPassword} className="flex flex-col gap-3 rounded-md border p-4">
          <Label htmlFor="two-factor-password">{t("passwordPrompt")}</Label>
          <Input
            id="two-factor-password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {mode === "disable" ? t("disable") : t("enable")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={reset}>
              {tCommon("cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      {stage === "scan" && totpUri ? (
        <div className="flex flex-col gap-4 rounded-md border p-4">
          <div>
            <p className="text-sm font-medium">{t("scanTitle")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("scanBody")}</p>
          </div>
          <div className="flex flex-col items-start gap-4 sm:flex-row">
            <div className="rounded-md bg-white p-3">
              <QRCodeSVG value={totpUri} size={148} includeMargin />
            </div>
            {manualKey ? (
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("manualKey")}</p>
                <code className="mt-1 block break-all rounded bg-secondary px-2 py-1 text-xs">
                  {manualKey}
                </code>
              </div>
            ) : null}
          </div>
          <form onSubmit={verifyCode} className="flex flex-col gap-2">
            <Label htmlFor="totp-code">{t("codeLabel")}</Label>
            <div className="flex gap-2">
              <Input
                id="totp-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
                className="max-w-32"
              />
              <Button type="submit" size="sm" disabled={pending || code.length < 6}>
                {t("verify")}
              </Button>
            </div>
          </form>
        </div>
      ) : null}

      {stage === "backup" ? (
        <div className="flex flex-col gap-3 rounded-md border p-4">
          <div>
            <p className="text-sm font-medium">{t("backupCodesTitle")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("backupCodesBody")}</p>
          </div>
          <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
            {backupCodes.map((backupCode) => (
              <li key={backupCode} className="rounded bg-secondary px-2 py-1">
                {backupCode}
              </li>
            ))}
          </ul>
          <Button size="sm" onClick={reset}>
            {t("done")}
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
