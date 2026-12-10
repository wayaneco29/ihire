import { redirect } from "next/navigation";
import { getAdminContext } from "@/lib/auth/server";

export default async function AssignmentsPage() {
  const admin = await getAdminContext();
  if (!admin) redirect("/");
  redirect("/admin/roles");
}
