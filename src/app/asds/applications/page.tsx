import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";

export const metadata = createPageMetadata(
  "ASDS applications",
  "Access job postings and their submitted applications.",
);

export default async function AsdsApplicationsPage() {
  redirect("/asds/postings");
}
