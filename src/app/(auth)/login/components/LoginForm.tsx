"use client";

import { useState, useSyncExternalStore } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { message } from "antd";
import Image from "next/image";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { FormInput, FormOtp } from "@/components/form";
import { Button } from "@/components/ui/Button";
import {
  beginApplicantTotpEnrollment,
  beginLogin,
  verifyApplicantTotp,
} from "../actions";
import {
  loginOtpSchema,
  loginSchema,
  type LoginValues,
} from "../schema";
import { AuthPageFrame } from "../../components/AuthPageFrame";

type ApplicantSession = {
  accessToken: string;
  refreshToken: string;
  userId: string;
};
type LoginStep = "LOGIN" | "SETUP" | "TOTP";

const subscribeToHydration = () => () => {};

export function LoginForm() {
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const [step, setStep] = useState<LoginStep>("LOGIN");
  const [session, setSession] = useState<ApplicantSession | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [messageApi, contextHolder] = message.useMessage();
  const [isWorking, setIsWorking] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState("Logging you in…");
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<LoginValues>({
    resolver: yupResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const codeForm = useForm<{ code: string }>({
    resolver: yupResolver(loginOtpSchema),
    defaultValues: { code: "" },
  });

  const busy = !hydrated || isWorking || isSubmitting || redirecting;
  const pendingLabel = redirecting ? "Opening dashboard…" : loadingMessage;

  function showError(content: string) {
    void messageApi.error({ key: "login-error", content, duration: 5 });
  }

  async function startLogin(email: string, password: string) {
    setLoadingMessage("Logging you in…");
    setIsWorking(true);
    try {
      const result = await beginLogin(email, password);
      if (!result.success) {
        showError(result.message);
        return;
      }
      if (result.step === "STAFF") {
        setRedirecting(true);
        window.location.replace(result.redirectTo);
        return;
      }

      setSession({
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        userId: result.userId,
      });
      setFactorId(result.step === "TOTP" ? result.factorId : null);
      setQrCode(null);
      setSecret(null);
      codeForm.reset({ code: "" });
      setStep(result.step);
    } catch {
      setRedirecting(false);
      showError("We could not complete this request. Please try again.");
    } finally {
      setIsWorking(false);
    }
  }

  const submitLogin = handleSubmit(async ({ email, password }) =>
    startLogin(email, password),
  );

  async function startAuthenticatorSetup() {
    if (!session) return;
    setLoadingMessage("Preparing authenticator setup…");
    setIsWorking(true);
    try {
      const result = await beginApplicantTotpEnrollment(session);
      if (!result.success) {
        showError(result.message);
        return;
      }
      setFactorId(result.factorId);
      if (result.step === "TOTP") {
        setQrCode(null);
        setSecret(null);
        codeForm.reset({ code: "" });
        setStep("TOTP");
        return;
      }
      setQrCode(result.qrCode);
      setSecret(result.secret);
      codeForm.reset({ code: "" });
    } catch {
      showError("We could not prepare authenticator setup. Please try again.");
    } finally {
      setIsWorking(false);
    }
  }

  async function submitAuthenticatorCode() {
    const valid = await codeForm.trigger();
    if (!valid || !session || !factorId) return;
    setLoadingMessage("Verifying authenticator code…");
    setIsWorking(true);
    try {
      const result = await verifyApplicantTotp({
        ...session,
        factorId,
        code: codeForm.getValues("code"),
      });
      if (!result.success) {
        showError(result.message);
        return;
      }
      setSession(null);
      setFactorId(null);
      setQrCode(null);
      setSecret(null);
      setRedirecting(true);
      window.location.replace(result.redirectTo);
    } catch {
      setRedirecting(false);
      showError("We could not complete this request. Please try again.");
    } finally {
      setIsWorking(false);
    }
  }

  const title =
    step === "LOGIN"
      ? "Welcome back"
      : step === "SETUP"
        ? "Set up Google Authenticator"
        : "Verify your authenticator";
  const description =
    step === "LOGIN"
      ? "Sign in to access your dashboard, staff tools, and school services."
      : step === "SETUP"
        ? "Scan the QR code with Google Authenticator, then enter the six-digit code it generates to finish setup."
        : "Enter the six-digit code from your Google Authenticator app.";

  return (
    <AuthPageFrame title={title} description={description} mode="login">
      {contextHolder}
      <section aria-busy={busy}>
        {step === "LOGIN" && (
          <form className="space-y-5" method="post" onSubmit={submitLogin}>
            <div className="space-y-5">
              <FormInput
                autoComplete="email"
                control={control}
                placeholder="you@example.com"
                label="Email address"
                name="email"
                required
                type="email"
                size="small"
                disabled={busy}
              />
              <FormInput
                autoComplete="current-password"
                control={control}
                placeholder="Enter your password"
                label="Password"
                name="password"
                required
                type="password"
                size="small"
                disabled={busy}
              />
              <Button
                block
                className="mt-2"
                type="submit"
                disabled={busy}
                aria-busy={busy}
                variant="filled"
              >
                {busy ? pendingLabel : "Sign in"}
              </Button>
            </div>
          </form>
        )}

        {step === "SETUP" && (
          <div className="space-y-5">
            {!qrCode ? (
              <>
                <p className="text-sm leading-6 text-muted">
                  Use Google Authenticator to scan a one-time QR code. You will need
                  the app whenever you sign in.
                </p>
                <Button
                  block
                  type="button"
                  disabled={busy}
                  aria-busy={busy}
                  onClick={(event) => {
                    event.preventDefault();
                    void startAuthenticatorSetup();
                  }}
                  variant="filled"
                >
                  {busy ? pendingLabel : "Set up Google Authenticator"}
                </Button>
              </>
            ) : (
              <>
                <p className="text-sm leading-6 text-muted">
                  Scan this QR code for the current setup. If you restarted setup,
                  scan it again; codes from an older setup will not work.
                </p>
                <div className="mx-auto grid size-56 place-items-center rounded-xl border border-line bg-white p-3">
                  <Image
                    alt="QR code for setting up Google Authenticator"
                    height={208}
                    src={qrCode}
                    unoptimized
                    width={208}
                  />
                </div>
                {secret && (
                  <details className="rounded-lg border border-line px-4 py-3 text-sm">
                    <summary className="cursor-pointer font-semibold text-ink">
                      Can’t scan the QR code?
                    </summary>
                    <p className="mt-2 text-muted">
                      Add this setup key manually in Google Authenticator.
                    </p>
                    <code className="mt-2 block break-all rounded bg-panel-muted p-2 text-xs text-ink">
                      {secret}
                    </code>
                  </details>
                )}
                <form
                  className="space-y-5"
                  method="post"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submitAuthenticatorCode();
                  }}
                >
                  <FormOtp
                    key={factorId}
                    control={codeForm.control}
                    label="Authenticator code"
                    name="code"
                    required
                    disabled={busy}
                  />
                  <Button
                    block
                    type="submit"
                    aria-busy={busy}
                    disabled={busy}
                    variant="filled"
                  >
                    {busy ? pendingLabel : "Verify and finish setup"}
                  </Button>
                </form>
              </>
            )}
          </div>
        )}

        {step === "TOTP" && (
          <form
            className="space-y-5"
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              void submitAuthenticatorCode();
            }}
          >
            <FormOtp
              key={factorId}
              control={codeForm.control}
              label="Authenticator code"
              name="code"
              required
              disabled={busy}
            />
            <Button
              block
              type="submit"
              aria-busy={busy}
              disabled={busy}
              variant="filled"
            >
              {busy ? pendingLabel : "Verify and sign in"}
            </Button>
          </form>
        )}

        {step === "LOGIN" && (
          <p className="mt-5 text-center text-sm text-muted">
            New applicant?{" "}
            {busy ? (
              <span className="inline-flex min-h-11 items-center px-2 text-sm text-muted">
                Create an account
              </span>
            ) : (
              <Link
                className="inline-flex min-h-11 items-center rounded-sm px-2 text-sm font-semibold text-primary hover:underline hover:text-primary-dark"
                href="/register"
                prefetch={true}
              >
                Create an account
              </Link>
            )}
          </p>
        )}
      </section>
      <p className="sr-only" role="status">
        {busy ? pendingLabel : ""}
      </p>
    </AuthPageFrame>
  );
}
