import type { Tables } from "@/types/database";

export type PostingSchedule = Pick<
  Tables<"job_postings">,
  "id" | "title" | "status" | "evaluation_scheduled_at"
>;
