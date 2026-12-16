import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";

export const metadata = createPageMetadata(
  "Evaluator documents",
  "Access assigned applicants and their supporting documents.",
);

export default function EvaluatorDocumentPage() {
  redirect("/evaluator/evaluation-schedules");
}
