const guidance: Record<string, { title: string; nextStep: string }> = {
  SUBMITTED: {
    title: "Your application has been received",
    nextStep: "Check your document reviews and watch for evaluation updates. Any requested corrections will appear in Documents.",
  },
  UNDER_EVALUATION: {
    title: "Your application is under evaluation",
    nextStep: "Your qualifications and supporting records are being reviewed. Check your notifications for instructions from the review team.",
  },
  ASSESSMENT_SCORED: {
    title: "Your assessment has been scored",
    nextStep: "The School Head decision is pending. You can review the recorded points below while you wait for the next update.",
  },
  QUALIFIED: {
    title: "You qualified for the next stage",
    nextStep: "Your application is qualified and awaiting a hiring decision. Qualification does not yet confirm an appointment.",
  },
  HIRED: {
    title: "You have been hired",
    nextStep: "Check your notifications for appointment instructions. Your Special Order is available here once it has been saved by SDS.",
  },
  NOT_QUALIFIED: {
    title: "Your application was not qualified",
    nextStep: "Review the decision and any feedback in your application history. You can browse other opportunities when you are ready.",
  },
  NOT_SELECTED: {
    title: "You were not selected for this position",
    nextStep: "Review your recorded outcome below. You can continue tracking other applications or browse available positions.",
  },
  REJECTED: {
    title: "Your application was rejected",
    nextStep: "Read the recorded reason and review history below. If you need clarification about this decision, contact HR.",
  },
};

export function getApplicantApplicationGuidance(status: string, canResubmit: boolean, divisionOffice = false) {
  if (status === "ASSESSMENT_SCORED" && divisionOffice) {
    return {
      title: "Your assessment has been scored",
      nextStep: "The Division Office will review the result before qualification is finalized. Your recorded points will appear below when released.",
    };
  }
  if (status === "REJECTED" && canResubmit) {
    return {
      title: "Your application needs a new submission",
      nextStep: "Check the document corrections first, then return to the job posting to resubmit while applications are still open.",
    };
  }
  return guidance[status] ?? {
    title: "Your application status",
    nextStep: "Review the latest status and history below. Check your notifications for any requested action.",
  };
}
