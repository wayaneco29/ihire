"use client";

import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, message } from "antd";
import Image from "next/image";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import {
  FormInput,
  FormOtp,
  FormRadioYesNo,
  FormSelect,
} from "@/components/form";
import { Button } from "@/components/ui/Button";
import { verifyApplicantTotp } from "../../login/actions";
import { AuthPageFrame } from "../../components/AuthPageFrame";
import { createApplicantAccount } from "../actions";
import {
  registerSchema,
  signupCodeSchema,
  type RegisterValues,
} from "../schema";

type SchoolOption = { label: string; value: string };
type PositionOption = { label: string; value: string };
type TotpSetup = {
  session: { accessToken: string; refreshToken: string; userId: string };
  factorId: string;
  qrCode: string;
  secret: string;
};

export function RegisterForm({
  schoolOptions,
  schoolOptionsUnavailable,
  positionOptions,
  positionOptionsUnavailable,
}: {
  schoolOptions: SchoolOption[];
  schoolOptionsUnavailable: boolean;
  positionOptions: PositionOption[];
  positionOptionsUnavailable: boolean;
}) {
  const [redirecting, setRedirecting] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const [accountReady, setAccountReady] = useState<string | null>(null);
  const [totpSetup, setTotpSetup] = useState<TotpSetup | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<RegisterValues>({
    resolver: yupResolver(registerSchema),
    defaultValues: {
      email: "",
      phoneNumber: "",
      password: "",
      confirmPassword: "",
      isDepedEmployee: undefined,
      workSchoolId: null,
      currentPositionId: null,
    },
  });
  const isDepedEmployee = useWatch({
    control: form.control,
    name: "isDepedEmployee",
  });
  const setValue = form.setValue;
  const codeForm = useForm<{ code: string }>({
    resolver: yupResolver(signupCodeSchema),
    defaultValues: { code: "" },
  });

  const busy =
    form.formState.isSubmitting || codeForm.formState.isSubmitting || redirecting;
  const loadingMessage = redirecting
    ? "Opening your dashboard…"
    : codeForm.formState.isSubmitting
      ? "Verifying code…"
      : form.formState.isSubmitting
        ? "Creating your account…"
        : "";

  useEffect(() => {
    if (isDepedEmployee === false) {
      setValue("workSchoolId", null, { shouldValidate: true });
      setValue("currentPositionId", null, { shouldValidate: true });
    }
  }, [isDepedEmployee, setValue]);

  function showError(content: string) {
    setFormError(content);
    void messageApi.error({ content, key: "signup-error", duration: 5 });
  }

  const createAccount = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await createApplicantAccount(values);
      if (!result.success) return showError(result.message);
      form.reset();
      codeForm.reset();
      setAccountReady(result.message);
      if (result.step === "SETUP") {
        setTotpSetup({
          session: result.session,
          factorId: result.factorId,
          qrCode: result.qrCode,
          secret: result.secret,
        });
        return;
      }
      if (result.redirectTo) {
        setRedirecting(true);
        window.location.replace(result.redirectTo);
      }
    } catch {
      showError("We could not create the account. Please try again.");
    }
  });

  const verifyAuthenticatorSetup = codeForm.handleSubmit(async ({ code }) => {
    if (!totpSetup) return;
    setFormError(null);
    try {
      const result = await verifyApplicantTotp({
        ...totpSetup.session,
        factorId: totpSetup.factorId,
        code,
      });
      if (!result.success) return showError(result.message);
      setRedirecting(true);
      window.location.replace(result.redirectTo);
    } catch {
      setRedirecting(false);
      showError("Authenticator verification could not finish. Please try again.");
    }
  });

  return (
    <AuthPageFrame
      title={
        totpSetup
          ? "Set up Google Authenticator"
          : accountReady
            ? "Your account is ready"
            : "Create your account"
      }
      description={
        accountReady ??
        "Create your applicant account and set up Google Authenticator for sign-in."
      }
      mode="signup"
    >
      {contextHolder}
      <section aria-busy={busy}>
        {formError && (
          <Alert className="mb-5" title={formError} type="error" showIcon role="alert" />
        )}
        {totpSetup && (
          <div className="space-y-5">
            <p className="text-sm leading-6 text-muted">
              Scan this QR code, then enter a fresh code from that entry in Google
              Authenticator. Your phone&apos;s date and time should be set to automatic.
            </p>
            <div className="mx-auto grid size-56 place-items-center rounded-xl border border-line bg-white p-3">
              <Image
                alt="QR code for setting up Google Authenticator"
                height={208}
                src={totpSetup.qrCode}
                unoptimized
                width={208}
              />
            </div>
            <details className="rounded-lg border border-line px-4 py-3 text-sm">
              <summary className="cursor-pointer font-semibold text-ink">
                Can’t scan the QR code?
              </summary>
              <p className="mt-2 text-muted">
                Add this setup key manually in Google Authenticator.
              </p>
              <code className="mt-2 block break-all rounded bg-panel-muted p-2 text-xs text-ink">
                {totpSetup.secret}
              </code>
            </details>
            <form className="space-y-5" method="post" onSubmit={verifyAuthenticatorSetup}>
              <FormOtp
                key={totpSetup.factorId}
                control={codeForm.control}
                name="code"
                label="Authenticator code"
                required
                disabled={busy}
              />
              <Button
                block
                type="submit"
                loading={codeForm.formState.isSubmitting || redirecting}
                disabled={busy}
                variant="filled"
              >
                {codeForm.formState.isSubmitting || redirecting
                  ? loadingMessage
                  : "Verify and finish setup"}
              </Button>
            </form>
          </div>
        )}
        {!accountReady && !totpSetup && (
          <form className="space-y-6" method="post" onSubmit={createAccount}>
            <fieldset className="min-w-0">
              <legend className="text-base font-semibold text-ink">
                Account and contact details
              </legend>
              <p className="mb-4 mt-1 text-sm leading-6 text-muted">
                Use an email and mobile number you can access. All fields are required.
              </p>
              <div className="grid gap-5 min-[1280px]:grid-cols-2">
                <FormInput
                  autoComplete="email"
                  control={form.control}
                  placeholder="you@example.com"
                  label="Email address"
                  name="email"
                  required
                  type="email"
                  disabled={busy}
                />
                <FormInput
                  autoComplete="tel-national"
                  control={form.control}
                  label="Mobile number"
                  name="phoneNumber"
                  required
                  addonBefore={<span aria-label="Philippines country code">+63</span>}
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9XXXXXXXXX"
                  disabled={busy}
                  hint="Enter 9 followed by 9 digits after +63."
                />
              </div>
              <div className="mt-5 grid gap-5 min-[1280px]:grid-cols-2">
                <FormInput
                  autoComplete="new-password"
                  control={form.control}
                  placeholder="Enter your password"
                  label="Password"
                  hint="Use at least 8 characters."
                  name="password"
                  required
                  type="password"
                  disabled={busy}
                />
                <FormInput
                  autoComplete="new-password"
                  control={form.control}
                  label="Confirm password"
                  name="confirmPassword"
                  required
                  type="password"
                  disabled={busy}
                />
              </div>
            </fieldset>
            <fieldset className="min-w-0 border-t border-line pt-5">
              <legend className="sr-only">Employment information</legend>
              <h2 className="mb-4 text-base font-semibold text-ink">
                Employment information
              </h2>
              <FormRadioYesNo
                control={form.control}
                label="Do you currently work for the Department of Education (DepEd)?"
                name="isDepedEmployee"
                required
                disabled={busy}
                hint="This helps us show the right application options for you."
              />
              {isDepedEmployee === true && (
                <div className="mt-4 space-y-5 rounded-lg border border-line bg-panel-muted/40 p-4">
                  <p className="text-sm leading-6 text-muted">
                    Select your current assignment. HR manages school evaluator access separately.
                  </p>
                  <FormSelect
                    control={form.control}
                    label="Which school are you assigned to?"
                    name="workSchoolId"
                    options={schoolOptions}
                    placeholder={schoolOptionsUnavailable
                      ? "School list unavailable"
                      : "Select your school..."}
                    disabled={busy || schoolOptionsUnavailable}
                    required
                    showSearch
                    optionFilterProp="label"
                    hint={schoolOptionsUnavailable
                      ? "The active school directory is unavailable. Refresh this page and try again."
                      : "Choose your current school from the active school directory."}
                  />
                  <FormSelect
                    control={form.control}
                    label="What is your current position?"
                    name="currentPositionId"
                    options={positionOptions}
                    placeholder={positionOptionsUnavailable
                      ? "Position list unavailable"
                      : "Select your current position..."}
                    disabled={busy || positionOptionsUnavailable}
                    required
                    showSearch
                    optionFilterProp="label"
                    hint={positionOptionsUnavailable
                      ? "No active positions are available. Refresh this page or contact HR."
                      : "Choose your current position from the active HR position list."}
                  />
                </div>
              )}
            </fieldset>
            <div className="border-t border-line pt-5">
              <p className="mb-4 text-sm leading-6 text-muted">
                Your mobile number will be saved as contact information. No text message will be sent.
              </p>
              <Button
                block
                type="submit"
                loading={form.formState.isSubmitting}
                disabled={busy}
                variant="filled"
              >
                {form.formState.isSubmitting ? loadingMessage : "Create account"}
              </Button>
            </div>
          </form>
        )}
        <p className="mt-5 text-center text-sm text-muted">
          {accountReady ? "Continue with" : "Already registered?"}{" "}
          {busy ? (
            <span className="inline-flex min-h-11 items-center px-2 text-sm text-muted">
              Sign in
            </span>
          ) : (
            <Link
              className="inline-flex min-h-11 items-center rounded-sm px-2 text-sm font-semibold text-primary hover:underline hover:text-primary-dark"
              href="/"
              prefetch={true}
            >
              Sign in
            </Link>
          )}
        </p>
      </section>
      <p className="sr-only" role="status" aria-live="polite">
        {loadingMessage}
      </p>
    </AuthPageFrame>
  );
}
