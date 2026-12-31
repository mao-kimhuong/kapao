"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { authClient } from "@/lib/auth-client";

type AuthMessageKey =
  | "tooMany"
  | "invalidCredentials"
  | "emailNotVerified"
  | "userExists"
  | "weakPassword"
  | "resetBadLink";

/** Maps Neon Auth / Better Auth errors to our own words. Never shows raw server text. */
function errorKey(error: unknown): AuthMessageKey | null {
  const e = error as { code?: string; message?: string; status?: number } | null;
  const code = `${e?.code ?? ""} ${e?.message ?? ""}`.toLowerCase();
  if (e?.status === 429 || code.includes("rate_limited") || code.includes("too many")) return "tooMany";
  if (code.includes("not_verified") || code.includes("not verified")) return "emailNotVerified";
  if (code.includes("exist")) return "userExists";
  if (code.includes("password_too_short") || code.includes("too short") || code.includes("weak")) return "weakPassword";
  if (code.includes("token")) return "resetBadLink";
  if (code.includes("invalid") || code.includes("credential") || e?.status === 401) return "invalidCredentials";
  return null;
}

/** Runs an auth client call. The client may return { error } or throw. */
async function call<T>(fn: () => Promise<T>): Promise<{ data: T | null; error: unknown }> {
  try {
    const result = (await fn()) as T & { error?: unknown };
    if (result && typeof result === "object" && "error" in result && result.error) {
      return { data: null, error: result.error };
    }
    return { data: result, error: null };
  } catch (error) {
    return { data: null, error };
  }
}

function useAuthForm() {
  const t = useTranslations();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const fail = (e: unknown) => {
    const key = errorKey(e);
    setError(key ? t(`auth.${key}`) : t("errors.generic"));
    return key;
  };
  return { t, error, setError, notice, setNotice, pending, start, fail };
}

function Messages({ error, notice }: { error: string | null; notice: string | null }) {
  return (
    <>
      {error ? (
        <p role="alert" className="text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-success">
          {notice}
        </p>
      ) : null}
    </>
  );
}

function Field(props: { label: string; name: string; type?: string; autoComplete?: string; hint?: string; minLength?: number; defaultValue?: string }) {
  const t = useTranslations("auth");
  const id = useId();
  const [visible, setVisible] = useState(false);
  const password = props.type === "password";
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {props.label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={props.name}
          type={password && visible ? "text" : (props.type ?? "text")}
          required
          autoComplete={props.autoComplete}
          minLength={props.minLength}
          maxLength={200}
          defaultValue={props.defaultValue}
          aria-describedby={props.hint ? `${id}-hint` : undefined}
          className={`field ${password ? "pr-12" : ""}`}
        />
        {password ? (
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={t(visible ? "hidePassword" : "showPassword")}
            aria-pressed={visible}
            aria-controls={id}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-muted hover:text-text"
          >
            {visible ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
          </button>
        ) : null}
      </div>
      {props.hint ? (
        <span id={`${id}-hint`} className="text-sm text-muted">
          {props.hint}
        </span>
      ) : null}
    </div>
  );
}

function GoogleButton() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-outline w-full"
      onClick={() =>
        start(async () => {
          await call(() =>
            authClient.signIn.social({
              provider: "google",
              callbackURL: `${window.location.origin}/${locale}`,
              errorCallbackURL: `${window.location.origin}/${locale}/sign-in`,
            }),
          );
        })
      }
    >
      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
      {t("google")}
    </button>
  );
}

function Or() {
  const t = useTranslations("auth");
  return (
    <div className="flex items-center gap-3 text-sm text-muted">
      <span className="h-px flex-1 bg-border" />
      {t("or")}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function SignInForm() {
  const { t, error, notice, pending, start, fail } = useAuthForm();
  const router = useRouter();
  const [unverified, setUnverified] = useState<string | null>(null);
  return (
    <>
      <GoogleButton />
      <Or />
      <form
        className="flex flex-col gap-4"
        action={(form) =>
          start(async () => {
            const email = String(form.get("email"));
            const { error } = await call(() =>
              authClient.signIn.email({ email, password: String(form.get("password")) }),
            );
            if (error) {
              if (fail(error) === "emailNotVerified") setUnverified(email);
              return;
            }
            router.replace("/");
            router.refresh();
          })
        }
      >
        <Field label={t("auth.email")} name="email" type="email" autoComplete="email" />
        <Field label={t("auth.password")} name="password" type="password" autoComplete="current-password" />
        <Messages error={error} notice={notice} />
        {unverified ? (
          <Link href={`/verify-email?email=${encodeURIComponent(unverified)}`} className="font-semibold text-primary">
            {t("auth.verify")}
          </Link>
        ) : null}
        <button type="submit" disabled={pending} className="btn btn-primary">
          {t("auth.signIn")}
        </button>
      </form>
      <Link href="/forgot-password" className="min-h-12 content-center font-semibold text-primary">
        {t("auth.forgot")}
      </Link>
      <p>
        {t("auth.noAccount")}{" "}
        <Link href="/sign-up" className="font-semibold text-primary">
          {t("auth.signUp")}
        </Link>
      </p>
    </>
  );
}

export function SignUpForm() {
  const { t, error, notice, pending, start, fail } = useAuthForm();
  const locale = useLocale();
  const router = useRouter();
  return (
    <>
      <GoogleButton />
      <Or />
      <form
        className="flex flex-col gap-4"
        action={(form) =>
          start(async () => {
            const email = String(form.get("email"));
            const { data, error } = await call(() =>
              authClient.signUp.email({
                email,
                password: String(form.get("password")),
                name: String(form.get("name")),
                callbackURL: `${window.location.origin}/${locale}`,
              }),
            );
            if (error) return void fail(error);
            // With email verification on, there is no session until the code is entered
            const signedIn = Boolean((data as { data?: { token?: string | null } } | null)?.data?.token);
            if (signedIn) {
              router.replace("/");
              router.refresh();
            } else {
              router.push(`/verify-email?email=${encodeURIComponent(email)}`);
            }
          })
        }
      >
        <Field label={t("auth.name")} name="name" autoComplete="name" />
        <Field label={t("auth.email")} name="email" type="email" autoComplete="email" />
        <Field
          label={t("auth.password")}
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          hint={t("auth.passwordHint")}
        />
        <Messages error={error} notice={notice} />
        <p className="text-sm text-muted">
          {t("legal.agree")}{" "}
          <Link href="/terms" className="font-semibold text-primary">
            {t("legal.termsTitle")}
          </Link>{" "}
          {t("legal.and")}{" "}
          <Link href="/privacy" className="font-semibold text-primary">
            {t("legal.privacyTitle")}
          </Link>
          .
        </p>
        <button type="submit" disabled={pending} className="btn btn-primary">
          {t("auth.signUp")}
        </button>
      </form>
      <p>
        {t("auth.haveAccount")}{" "}
        <Link href="/sign-in" className="font-semibold text-primary">
          {t("auth.signIn")}
        </Link>
      </p>
    </>
  );
}

export function ForgotPasswordForm() {
  const { t, error, notice, setNotice, pending, start } = useAuthForm();
  const locale = useLocale();
  return (
    <>
      <p className="text-muted">{t("auth.forgotIntro")}</p>
      <form
        className="flex flex-col gap-4"
        action={(form) =>
          start(async () => {
            // The answer is the same whether or not the email has an account
            await call(() =>
              authClient.requestPasswordReset({
                email: String(form.get("email")),
                redirectTo: `${window.location.origin}/${locale}/reset-password`,
              }),
            );
            setNotice(t("auth.linkSent"));
          })
        }
      >
        <Field label={t("auth.email")} name="email" type="email" autoComplete="email" />
        <Messages error={error} notice={notice} />
        <button type="submit" disabled={pending} className="btn btn-primary">
          {t("auth.sendLink")}
        </button>
      </form>
      <Link href="/sign-in" className="min-h-12 content-center font-semibold text-primary">
        {t("auth.signIn")}
      </Link>
    </>
  );
}

export function ResetPasswordForm({ token }: { token: string | null }) {
  const { t, error, setError, notice, setNotice, pending, start, fail } = useAuthForm();
  if (!token) {
    return (
      <>
        <p role="alert" className="text-danger">
          {t("auth.resetBadLink")}
        </p>
        <Link href="/forgot-password" className="btn btn-primary">
          {t("auth.sendLink")}
        </Link>
      </>
    );
  }
  return (
    <form
      className="flex flex-col gap-4"
      action={(form) =>
        start(async () => {
          setError(null);
          const { error } = await call(() =>
            authClient.resetPassword({ newPassword: String(form.get("password")), token }),
          );
          if (error) return void fail(error);
          setNotice(t("auth.resetDone"));
        })
      }
    >
      <Field
        label={t("auth.newPassword")}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint={t("auth.passwordHint")}
      />
      <Messages error={error} notice={notice} />
      {notice ? (
        <Link href="/sign-in" className="btn btn-primary">
          {t("auth.signIn")}
        </Link>
      ) : (
        <button type="submit" disabled={pending} className="btn btn-primary">
          {t("auth.setPassword")}
        </button>
      )}
    </form>
  );
}

export function VerifyEmailForm({ email }: { email: string }) {
  const { t, error, setError, notice, setNotice, pending, start, fail } = useAuthForm();
  const router = useRouter();
  return (
    <>
      <p className="text-muted">{t("auth.verifyIntro", { email })}</p>
      <form
        className="flex flex-col gap-4"
        action={(form) =>
          start(async () => {
            setError(null);
            const { error } = await call(() =>
              authClient.emailOtp.verifyEmail({ email, otp: String(form.get("code")).trim() }),
            );
            if (error) return void fail(error);
            setNotice(t("auth.verified"));
            router.replace("/");
            router.refresh();
          })
        }
      >
        <label className="flex flex-col gap-1">
          <span className="font-semibold">{t("auth.code")}</span>
          <input name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={12} className="field" />
        </label>
        <Messages error={error} notice={notice} />
        <button type="submit" disabled={pending} className="btn btn-primary">
          {t("auth.verify")}
        </button>
      </form>
      <button
        type="button"
        disabled={pending}
        className="btn btn-outline"
        onClick={() =>
          start(async () => {
            await call(() => authClient.emailOtp.sendVerificationOtp({ email, type: "email-verification" }));
            setNotice(t("auth.resent"));
          })
        }
      >
        {t("auth.resend")}
      </button>
    </>
  );
}
