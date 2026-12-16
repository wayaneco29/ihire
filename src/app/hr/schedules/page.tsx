import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { getHrContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "Recruitment schedules",
  "Access job postings to manage recruitment schedules.",
);

export default async function HrSchedulesPage() {
  const hr = await getHrContext();
  if (!hr) redirect("/");
  redirect("/hr/postings");
}
