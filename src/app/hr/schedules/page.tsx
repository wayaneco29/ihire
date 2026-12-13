import { redirect } from "next/navigation";
import { getHrContext } from "@/lib/auth/server";

export default async function HrSchedulesPage() {
  const hr = await getHrContext();
  if (!hr) redirect("/");
  redirect("/hr/postings");
}
