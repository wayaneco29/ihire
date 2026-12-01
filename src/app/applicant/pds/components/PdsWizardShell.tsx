"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ConfigProvider, Modal } from "antd";
import { Button } from "@/components/ui/Button";
import { FormUppercaseContext } from "@/components/form/FormUppercaseContext";
import { SectionStepper } from "@/components/ui/SectionStepper";
import { usePdsSectionSteps } from "../hooks/usePdsSectionSteps";
import { useRouter } from "next/navigation";
import type { Json } from "@/types/database";
import { setPdsWizardStep } from "../actions/navigation";
import { PDS_STEP_TITLES } from "./pds-step-titles";
import { PersonalInformationStep } from "./steps/PersonalInformationStep";
import { FamilyBackgroundStep } from "./steps/FamilyBackgroundStep";
import { EducationStep } from "./steps/EducationStep";
import { EligibilityStep } from "./steps/EligibilityStep";
import { WorkExperienceStep } from "./steps/WorkExperienceStep";
import { VoluntaryWorkStep } from "./steps/VoluntaryWorkStep";
import { LearningDevelopmentStep } from "./steps/LearningDevelopmentStep";
import { OtherInformationStep } from "./steps/OtherInformationStep";
import { QuestionnaireStep } from "./steps/QuestionnaireStep";
import { ReferencesStep } from "./steps/ReferencesStep";
import { ReviewSubmitStep } from "./steps/ReviewSubmitStep";

import { PdsFormNavigationContext, PdsNextSectionContext, type PdsNavigationGuard } from "./PdsForm";
import { useAuth } from "@/context/AuthContext";
import { useAppShell } from "@/context/AppShellContext";

const STEPS = PDS_STEP_TITLES;

type Props = {
  completedSteps: number[];
  currentStep: number;
  draftData: Json;
  pdsVersionId: string | null;
  versionNo: number;
  previousSubmittedVersion: number | null;
};

export function PdsWizardShell({
  completedSteps: initialCompletedSteps,
  currentStep: initialStep,
  draftData,
  pdsVersionId,
  versionNo,
  previousSubmittedVersion,
}: Props) {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const { setMobileHeaderContent } = useAppShell();
  const [currentStep, setCurrentStep] = useState(initialStep);
  const [completedSteps, setCompletedSteps] = useState(initialCompletedSteps);
  const [currentDraftData, setCurrentDraftData] = useState(draftData);
  const [message, setMessage] = useState<string | null>(null);
  const [isUnsavedModalOpen, setIsUnsavedModalOpen] = useState(false);
  const [pendingStep, setPendingStep] = useState<number | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const navigationGuard = useRef<PdsNavigationGuard | null>(null);
  const registerNavigationGuard = useCallback(
    (guard: PdsNavigationGuard | null) => {
      navigationGuard.current = guard;
    },
    [],
  );
  const nextAvailableStep = Math.min(11, Math.max(0, ...completedSteps) + 1);
  const isUpdate = previousSubmittedVersion !== null;
  const { steps: sectionSteps, visit } = usePdsSectionSteps(currentDraftData, completedSteps, currentStep);

  useEffect(() => {
    setMobileHeaderContent({
      title: "Personal Data Sheet",
      subtitle: `Version ${versionNo} draft`,
    });
    return () => setMobileHeaderContent(null);
  }, [setMobileHeaderContent, versionNo]);

  function openStep(step: number) {
    if (
      !pdsVersionId ||
      step === currentStep ||
      (!isUpdate &&
        !completedSteps.includes(step) &&
        step !== nextAvailableStep) ||
      isPending
    )
      return;
    setMessage(null);

    if (navigationGuard.current?.hasUnsavedChanges()) {
      setPendingStep(step);
      setModalError(null);
      setIsUnsavedModalOpen(true);
      return;
    }

    navigateToStep(step);
  }

  function navigateToStep(step: number) {
    if (!pdsVersionId) return;

    startTransition(async () => {
      const snapshot = await navigationGuard.current?.saveBeforeLeaving();
      if (snapshot === false) {
        setMessage("Your changes could not be saved. Please try again.");
        return;
      }
      if (snapshot) rememberSnapshot(snapshot);
      const result = await setPdsWizardStep(pdsVersionId, step);
      if (result.success) {
        setCurrentStep(result.currentStep);
        visit(result.currentStep);
      } else {
        setMessage(result.message);
      }
    });
  }

  function dismissUnsavedModal() {
    setIsUnsavedModalOpen(false);
    setPendingStep(null);
    setModalError(null);
  }

  function confirmStepChange() {
    const step = pendingStep;
    if (!pdsVersionId || step === null || isPending) return;

    setModalError(null);
    startTransition(async () => {
      const snapshot = await navigationGuard.current?.saveBeforeLeaving();
      if (snapshot === false) {
        setModalError(
          "Your changes could not be saved. Please try again or keep editing.",
        );
        return;
      }

      if (snapshot) rememberSnapshot(snapshot);

      const result = await setPdsWizardStep(pdsVersionId, step);
      if (!result.success) {
        dismissUnsavedModal();
        setMessage(result.message);
        return;
      }

      setCurrentStep(result.currentStep);
      visit(result.currentStep);
      dismissUnsavedModal();
    });
  }

  function rememberSnapshot(snapshot: Json) {
    setCurrentDraftData((data) => ({
      ...(data && typeof data === "object" && !Array.isArray(data) ? data : {}),
      [String(currentStep)]: snapshot,
    }));
  }

  function completeStep(nextStep: number, stepData: Json) {
    visit(nextStep);
    setCompletedSteps((steps) =>
      steps.includes(currentStep)
        ? steps
        : [...steps, currentStep].sort((left, right) => left - right),
    );
    setCurrentDraftData((value) => {
      const entries =
        value && typeof value === "object" && !Array.isArray(value)
          ? value
          : {};
      return { ...entries, [String(currentStep)]: stepData };
    });
    setCurrentStep(nextStep);
  }

  const savedSteps =
    currentDraftData &&
    typeof currentDraftData === "object" &&
    !Array.isArray(currentDraftData)
      ? Object.keys(currentDraftData)
      : [];

  return (
    <ConfigProvider componentSize="medium" componentDisabled={isPending}>
      <PdsFormNavigationContext.Provider value={registerNavigationGuard}>
        <PdsNextSectionContext.Provider value={STEPS[currentStep] ?? null}>
        <section className="relative -mt-6 min-h-[calc(100vh-12rem)] pt-3 pb-28 sm:mt-0 sm:pt-6 sm:pb-36">
          <SectionStepper
            activeId={String(currentStep)}
            label="Personal Data Sheet sections"
            onSelect={(id) => openStep(Number(id))}
            steps={sectionSteps.map((step, index) => {
              const number = index + 1;
              const locked = !isUpdate && !completedSteps.includes(number) && number !== nextAvailableStep && number !== currentStep;
              return { ...step, disabled: isPending || !pdsVersionId || locked, ...(locked ? { statusLabel: "Not started. Complete earlier sections to unlock." } : {}) };
            })}
          />
          <div className="min-w-0">
              {message && (
                <p
                  className="mb-4 rounded-lg border border-danger/20 bg-danger/10 px-4 py-3 text-sm text-danger"
                  role="alert"
                >
                  {message}
                </p>
              )}
              <Modal
                centered
                closable={!isPending}
                footer={
                  <div className="flex justify-end gap-3">
                    <Button
                      disabled={isPending}
                      onClick={dismissUnsavedModal}
                      variant="ghost"
                    >
                      Keep editing
                    </Button>
                    <Button
                      disabled={isPending || pendingStep === null}
                      loading={isPending}
                      onClick={confirmStepChange}
                      variant="filled"
                    >
                      Save and switch
                    </Button>
                  </div>
                }
                keyboard={!isPending}
                maskClosable={!isPending}
                onCancel={dismissUnsavedModal}
                open={isUnsavedModalOpen}
                title="Unsaved changes"
              >
                <p className="text-sm leading-6 text-ink">
                  You have unsaved changes in this section. Save them before
                  switching to another step?
                </p>
                {modalError && (
                  <p className="mt-3 text-sm text-danger" role="alert">
                    {modalError}
                  </p>
                )}
              </Modal>
              <FormUppercaseContext.Provider value={true}>
                <div aria-live="polite" className="min-w-0">
                  {currentStep === 1 && pdsVersionId ? (
                    <PersonalInformationStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 2 && pdsVersionId ? (
                    <FamilyBackgroundStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 3 && pdsVersionId ? (
                    <EducationStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 4 && pdsVersionId ? (
                    <EligibilityStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 5 && pdsVersionId ? (
                    <WorkExperienceStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 6 && pdsVersionId ? (
                    <VoluntaryWorkStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 7 && pdsVersionId ? (
                    <LearningDevelopmentStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 8 && pdsVersionId ? (
                    <OtherInformationStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 9 && pdsVersionId ? (
                    <QuestionnaireStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 10 && pdsVersionId ? (
                    <ReferencesStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onCompleted={completeStep}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : currentStep === 11 && pdsVersionId ? (
                    <ReviewSubmitStep
                      draftData={currentDraftData}
                      onBack={() => openStep(currentStep - 1)}
                      onEditSection={openStep}
                      onSubmitted={async () => {
                        setCompletedSteps((steps) =>
                          steps.includes(11)
                            ? steps
                            : [...steps, 11].sort((a, b) => a - b),
                        );
                        await refreshProfile();
                        router.push("/applicant/dashboard");
                      }}
                      pdsVersionId={pdsVersionId}
                    />
                  ) : (
                    <p className="text-sm leading-6 text-muted">
                      {savedSteps.includes(String(currentStep))
                        ? "Your latest changes for this section are saved."
                        : "Your changes for this section will be saved as you work."}
                    </p>
                  )}
                </div>
              </FormUppercaseContext.Provider>
          </div>
        </section>
        </PdsNextSectionContext.Provider>
      </PdsFormNavigationContext.Provider>
    </ConfigProvider>
  );
}
