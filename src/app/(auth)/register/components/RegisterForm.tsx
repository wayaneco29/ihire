"use client";

import { useEffect, useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { Alert, message } from "antd";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import {
  FormInput,
  FormOtp,
  FormRadioYesNo,
  FormSelect,
} from "@/components/form";
import { Button } from "@/components/ui/Button";
import { FormLoading } from "@/components/ui/FormLoading";
import { AuthPageFrame } from "../../components/AuthPageFrame";
import { createApplicantAccount, requestApplicantSignupOtp } from "../actions";
import {
  registerSchema,
  signupCodeSchema,
  type RegisterValues,
} from "../schema";

type Challenge = {
  challengeId: string;
  phoneNumber: string;
  expiresAt: number;
  resendAt: number;
};

type SchoolOption = { label: string; value: string };
type PositionOption = { label: string; value: string };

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
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [now, setNow] = useState(0);
  const [resending, setResending] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [messageApi, contextHolder] = message.useMessage();
  const [accountReady, setAccountReady] = useState<string | null>(null);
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

  useEffect(() => {
    if (!challenge) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  const expiresIn = challenge
    ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000))
    : 0;
  const resendIn = challenge
    ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000))
    : 0;
  const busy =
    form.formState.isSubmitting ||
    codeForm.formState.isSubmitting ||
    resending ||
    redirecting;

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

  function showCodeScreen(next: Challenge) {
    codeForm.reset({ code: "" });
    // This reads the event time after the signup request, not during render.
    // eslint-disable-next-line react-hooks/purity
    setNow(Date.now());
    setFormError(null);
    setChallenge(next);
  }

  const sendCode = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      const result = await requestApplicantSignupOtp(values);

      if (!result.success) return showError(result.message);
      showCodeScreen(result);
    } catch {
      showError("We could not send the code. Please try again.");
    }
  });

  const verifyCode = codeForm.handleSubmit(async ({ code }) => {
    // Validate expiry at submission time, independently of the display timer.
    // eslint-disable-next-line react-hooks/purity
    if (!challenge || resending || Date.now() >= challenge.expiresAt) return;
    setFormError(null);

    try {
      const result = await createApplicantAccount({
        ...form.getValues(),
        challengeId: challenge.challengeId,
        code,
      });
      if (!result.success) return showError(result.message);
      // Clear the password once account creation has succeeded.
      form.reset();
      codeForm.reset();
      setAccountReady(result.message);
      if (result.redirectTo) {
        setRedirecting(true);
        // Recreate the browser auth client from the session cookies written by
        // the server action, including the sidebar's persistent auth provider.
        window.location.replace(result.redirectTo);
      }
    } catch {
      setRedirecting(false);
      showError(
        "Verification could not finish. If your account was created, use Sign in below; otherwise request a new code.",
      );
    }
  });

  async function resendCode() {
    if (busy || resendIn > 0) return;
    setResending(true);

    try {
      const result = await requestApplicantSignupOtp(form.getValues());
      if (!result.success) return showError(result.message);
      showCodeScreen(result);
    } catch {
      showError("We could not resend the code. Please try again.");
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthPageFrame title={accountReady
            ? "Your account is ready"
            : challenge
              ? "Verify your mobile number"
              : "Create your account"} description={accountReady
            ? accountReady
            : challenge
              ? `Enter the six-digit code sent to ${challenge.phoneNumber}. Once verified, you will be signed in automatically.`
              : "Set up your applicant account, then verify your mobile number to get started."} mode="signup">
      {contextHolder}
      {!accountReady && <ol aria-label="Signup progress" className="mb-6 grid grid-cols-2 gap-4 border-b border-line pb-5 text-sm">
        <li aria-current={!challenge ? "step" : undefined} className="flex items-center gap-3"><span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full font-semibold ${!challenge ? "bg-primary text-on-primary" : "bg-primary-light text-primary"}`}>1</span><span className={!challenge ? "font-semibold text-ink" : "text-muted"}>Account details</span></li>
        <li aria-current={challenge ? "step" : undefined} className="flex items-center gap-3"><span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full font-semibold ${challenge ? "bg-primary text-on-primary" : "bg-panel-muted text-muted"}`}>2</span><span className={challenge ? "font-semibold text-ink" : "text-muted"}>Verify mobile</span></li>
      </ol>}
      {busy && (
        <FormLoading
          message={
            redirecting
              ? "Opening your dashboard…"
              : codeForm.formState.isSubmitting
                ? "Signing you up…"
                : "Sending verification code…"
          }
        />
      )}
      <section hidden={busy}>
        {formError && <Alert className="mb-5" title={formError} type="error" showIcon role="alert" />}
        {!accountReady &&
          (!challenge ? (
            <form className="space-y-6" onSubmit={sendCode}>
              <fieldset className="min-w-0">
                <legend className="text-base font-semibold text-ink">Account and contact details</legend>
                <p className="mb-4 mt-1 text-sm leading-6 text-muted">Use an email and mobile number you can access. All fields are required.</p>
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
                addonBefore={
                  <span aria-label="Philippines country code">+63</span>
                }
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
                <h2 className="mb-4 text-base font-semibold text-ink">Employment information</h2>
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
                  <p className="text-sm leading-6 text-muted">Select your current assignment. HR manages school evaluator access separately.</p>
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
                <p className="mb-4 text-sm leading-6 text-muted">Next, we will send a six-digit verification code to your mobile number.</p>
              <Button
                block
                type="submit"
                loading={form.formState.isSubmitting}
                variant="filled"
              >
                Send verification code
              </Button>
              </div>
            </form>
          ) : (
            <form className="space-y-5" onSubmit={verifyCode}>
              <FormOtp
                key={challenge.challengeId}
                control={codeForm.control}
                name="code"
                label="Verification code"
                required
                disabled={busy || expiresIn === 0}
              />
              <p
                className="text-center text-sm text-muted"
                role="timer"
                aria-live="off"
              >
                {expiresIn > 0
                  ? `Code expires in ${Math.floor(expiresIn / 60)}:${String(expiresIn % 60).padStart(2, "0")}`
                  : "This code has expired. Request a new code below."}
              </p>
              <Button
                block
                type="submit"
                loading={codeForm.formState.isSubmitting}
                disabled={busy || expiresIn === 0}
                variant="filled"
              >
                Verify and sign in
              </Button>
              <Button
                block
                type="button"
                loading={resending}
                disabled={busy || resendIn > 0}
                onClick={resendCode}
                variant="bordered"
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
              </Button>
              <Button
                block
                type="button"
                disabled={busy}
                variant="bordered"
                onClick={() => {
                  setChallenge(null);
                  setFormError(null);
                  codeForm.reset();
                }}
              >
                Change signup details
              </Button>
            </form>
          ))}
        <p className="mt-5 text-center text-sm text-muted">
          Already registered?{" "}
          <Link
            className="inline-flex min-h-11 items-center rounded-sm px-2 text-sm font-semibold text-primary hover:underline hover:text-primary-dark"
            href="/"
            prefetch={true}
          >
            Sign in
          </Link>
        </p>
      </section>
    </AuthPageFrame>
  );
}
