import { createPageMetadata } from "@/lib/metadata";
import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/auth/server";

export const metadata = createPageMetadata(
  "Staff assignments",
  "Manage recruitment staff roles and assignments.",
);

export default async function AssignmentsPage() {
  const admin = await getAdminContext();
  if (!admin) redirect("/");
  redirect("/admin/roles");
}
