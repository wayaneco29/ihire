"use server";

import { getAdminContext } from "@/lib/auth/server";

export async function reassignApplication(_input: unknown): Promise<{ success: false; message: string }> {
  const admin = await getAdminContext();
  if (!admin) return { success: false, message: "Super Administrator access is required." };
  return {
    success: false,
    message: "Evaluator assignments are retired. HR assigns School Heads, who manage their school review rosters.",
  };
}
