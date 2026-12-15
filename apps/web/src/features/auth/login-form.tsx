"use client";

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

/** `/en`, `/tr`, `/de` … as the first path segment. */
const LOCALE_PREFIX = new RegExp(`^/(${routing.locales.join("|")})(?=/|$)`);

type ProviderFlags = { google: boolean; microsoft: boolean };

/** Only same-site paths are accepted as a post-login destination (no open redirect). */
function safeNextPath(raw: string | null): string {
  if (!raw) return "/files";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/files";
  // The locale-aware router adds the current locale itself. A `next` that already carries one
  // (for example `/tr/settings/accounts`) would otherwise become `/tr/tr/settings/accounts`.
  const withoutLocale = raw.replace(LOCALE_PREFIX, "");
  return withoutLocale || "/files";
}

export function LoginForm({ providers }: { providers: ProviderFlags }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));

  const [step, setStep] = useState<"credentials" | "two-factor">("credentials");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const hasSocial = providers.google || providers.microsoft;

  function messageFor(status: number | undefined): string {
    if (status === 429) return t("rateLimited");
    if (status === 401 || status === 400) return t("invalidCredentials");
    return t("genericError");
  }

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result = await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(messageFor(result.error.status));
        return;
      }
      const data = result.data as { twoFactorRedirect?: boolean } | null;
      if (data?.twoFactorRedirect) {
        setStep("two-factor");
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setError(t("genericError"));
    } finally {
      setPending(false);
    }
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      // A backup code is single use and is checked by Better Auth against the stored code list.
      const result = useBackupCode
        ? await authClient.twoFactor.verifyBackupCode({ code: code.trim() })
        : await authClient.twoFactor.verifyTotp({ code });
      if (result.error) {
        const status = result.error.status;
        if (status === 401 || status === 400) {
          setError(t("invalidCode"));
          return;
        }
        setError(messageFor(status));
        return;
      }
      router.push(nextPath);
      router.refresh();
    } catch {
      setError(t("genericError"));
    } finally {
      setPending(false);
    }
  }

  async function signInWith(provider: "google" | "microsoft") {
    setError(null);
    setPending(true);
    try {
      await authClient.signIn.social({
        provider,
        callbackURL: `${window.location.origin}/${locale}${nextPath}`,
      });
    } catch {
      setError(t("genericError"));
      setPending(false);
    }
  }

  if (step === "two-factor") {
    return (
      <form onSubmit={submitCode} className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold">{t("twoFactorTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("twoFactorSubtitle")}</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="code">{useBackupCode ? t("backupCodeLabel") : t("twoFactorCode")}</Label>
          <Input
            id="code"
            name="code"
            inputMode={useBackupCode ? "text" : "numeric"}
            autoComplete="one-time-code"
            autoCapitalize={useBackupCode ? "characters" : undefined}
            spellCheck={false}
            pattern={useBackupCode ? undefined : "[0-9]*"}
            maxLength={useBackupCode ? 11 : 6}
            required
            value={code}
            onChange={(event) =>
              setCode(
                useBackupCode
                  ? event.target.value.replace(/\s/g, "")
                  : event.target.value.replace(/\D/g, ""),
              )
            }
            aria-describedby={useBackupCode ? "backup-code-hint" : undefined}
            aria-invalid={error ? true : undefined}
          />
          {useBackupCode ? (
            <p id="backup-code-hint" className="text-xs text-muted-foreground">
              {t("backupCodeHint")}
            </p>
          ) : null}
        </div>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          disabled={pending || (useBackupCode ? code.trim().length < 8 : code.length < 6)}
        >
          {t("verifyCode")}
        </Button>
        <Button
          type="button"
          variant="link"
          onClick={() => {
            setUseBackupCode((previous) => !previous);
            setCode("");
            setError(null);
          }}
        >
          {useBackupCode ? t("useAuthenticator") : t("useBackupCode")}
        </Button>
        <Button
          type="button"
          variant="link"
          onClick={() => {
            setStep("credentials");
            setUseBackupCode(false);
            setCode("");
            setError(null);
          }}
        >
          {t("backToLogin")}
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submitCredentials} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor="email">{t("emailLabel")}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={error ? true : undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="password">{t("passwordLabel")}</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={error ? true : undefined}
          />
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button type="submit" disabled={pending}>
          {pending ? t("submitLogin") + "…" : t("submitLogin")}
        </Button>
      </form>

      {hasSocial ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 text-xs uppercase text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("orContinueWith")}
            <span className="h-px flex-1 bg-border" />
          </div>
          {providers.google ? (
            <Button variant="outline" onClick={() => signInWith("google")} disabled={pending}>
              {t("google")}
            </Button>
          ) : null}
          {providers.microsoft ? (
            <Button variant="outline" onClick={() => signInWith("microsoft")} disabled={pending}>
              {t("microsoft")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
