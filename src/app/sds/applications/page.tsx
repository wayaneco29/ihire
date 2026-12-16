import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";

export const metadata = createPageMetadata(
  "SDS applications",
  "Access job postings and their submitted applications.",
);

export default async function SdsApplicationsPage() {
  redirect("/sds/postings");
}
