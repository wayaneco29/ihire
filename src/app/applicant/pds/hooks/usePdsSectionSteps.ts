"use client";

import { useState } from "react";
import type { Json } from "@/types/database";
import type { StepperStep } from "@/components/ui/SectionStepper";
import { PDS_STEP_TITLES } from "../components/pds-step-titles";
import { createStepSixDefaults } from "../components/steps/step-six-defaults";
import { pdsStepOneSchema, pdsStepTwoSchema, pdsStepThreeSchema, pdsStepFourSchema, pdsStepFiveSchema, pdsStepSixSchema, pdsStepSevenSchema, pdsStepEightSchema, pdsStepNineSchema, pdsStepTenSchema } from "../schema";

const SCHEMAS = [pdsStepOneSchema, pdsStepTwoSchema, pdsStepThreeSchema, pdsStepFourSchema, pdsStepFiveSchema, pdsStepSixSchema, pdsStepSevenSchema, pdsStepEightSchema, pdsStepNineSchema, pdsStepTenSchema];

export function usePdsSectionSteps(draftData: Json, completed: number[], current: number) {
  const [visited, setVisited] = useState<number[]>([current]);
  const data = draftData && typeof draftData === "object" && !Array.isArray(draftData) ? draftData : {};
  const steps: StepperStep[] = PDS_STEP_TITLES.map((label, index) => {
    const step = index + 1;
    const snapshot = data[String(step)];
    const started = snapshot !== undefined || visited.includes(step) || completed.includes(step);
    const validationSnapshot = step === 6 && snapshot !== undefined
      ? createStepSixDefaults(draftData) : snapshot;
    const valid = snapshot !== undefined && index < SCHEMAS.length && SCHEMAS[index].isValidSync(validationSnapshot);
    return {
      id: String(step),
      label,
      status: step === 11
        ? completed.includes(11) ? "complete" : visited.includes(11) ? "attention" : "not_started"
        : !started ? "not_started" : valid || (snapshot === undefined && completed.includes(step)) ? "complete" : "attention",
      ...(step === 11 && visited.includes(11) && !completed.includes(11) ? { statusLabel: "Review and submit your PDS" } : {}),
    };
  });
  function visit(step: number) {
    setVisited((previous) => previous.includes(step) ? previous : [...previous, step]);
  }
  return { steps, visit };
}
