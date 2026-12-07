import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { RegisterForm } from "./components/RegisterForm";

export const metadata: Metadata = { title: "Applicant registration" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  let schoolOptions: Array<{ label: string; value: string }> = [];
  let schoolOptionsUnavailable = false;

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("schools")
      .select("id, name, district, iad, school_code")
      .eq("is_active", true)
      .order("name");

    schoolOptionsUnavailable = Boolean(error);
    schoolOptions = (data ?? []).map((school) => ({
      label: `${school.name} — ${school.district} (IAD ${school.iad})${school.school_code ? ` · ${school.school_code}` : ""}`,
      value: school.id,
    }));
  } catch {
    schoolOptionsUnavailable = true;
  }

  return (
    <RegisterForm
      schoolOptions={schoolOptions}
      schoolOptionsUnavailable={schoolOptionsUnavailable || schoolOptions.length === 0}
    />
  );
}
