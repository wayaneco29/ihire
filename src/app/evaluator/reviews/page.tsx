import { createPageMetadata } from "@/lib/metadata";
﻿import { redirect } from "next/navigation";

export const metadata = createPageMetadata(
  "Evaluator reviews",
  "Access applicants assigned to you for evaluation.",
);

export default function EvaluatorReviewsRedirect() {
  redirect("/evaluator/evaluation-schedules");
}
