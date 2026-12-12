import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPositionLabel } from "@/utils/format-position-track";
import { RegisterForm } from "./components/RegisterForm";

export const metadata: Metadata = { title: "Account registration" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  let schoolOptions: Array<{ label: string; value: string }> = [];
  let positionOptions: Array<{ label: string; value: string }> = [];
  let schoolOptionsUnavailable = false;
  let positionOptionsUnavailable = false;

  try {
    const admin = createAdminClient();
    const [schoolsResult, positionsResult] = await Promise.all([
      admin
        .from("schools")
        .select("id, name, district, iad, school_code")
        .eq("is_active", true)
        .order("name"),
      admin
        .from("positions")
        .select("id, title, application_type(name)")
        .eq("is_active", true)
        .order("title"),
    ]);

    schoolOptionsUnavailable = Boolean(schoolsResult.error);
    schoolOptions = (schoolsResult.data ?? []).map((school) => ({
      label: `${school.name} — ${school.district} (IAD ${school.iad})${school.school_code ? ` · ${school.school_code}` : ""}`,
      value: school.id,
    }));
    positionOptionsUnavailable = Boolean(positionsResult.error);
    positionOptions = (positionsResult.data ?? []).map((position) => ({
      label: formatPositionLabel(
        position.title,
        position.application_type?.name ?? "",
      ),
      value: position.id,
    }));
  } catch {
    schoolOptionsUnavailable = true;
    positionOptionsUnavailable = true;
  }

  return (
    <RegisterForm
      schoolOptions={schoolOptions}
      schoolOptionsUnavailable={schoolOptionsUnavailable || schoolOptions.length === 0}
      positionOptions={positionOptions}
      positionOptionsUnavailable={
        positionOptionsUnavailable || positionOptions.length === 0
      }
    />
  );
}
