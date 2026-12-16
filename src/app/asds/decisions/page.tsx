import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { getAsdsContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "ASDS decision history",
  "Review recruitment decisions and hiring outcomes.",
);

export default async function AsdsDecisionHistoryPage() {
  const asds = await getAsdsContext();
  if (!asds) redirect("/");
  redirect("/asds/postings");
}
