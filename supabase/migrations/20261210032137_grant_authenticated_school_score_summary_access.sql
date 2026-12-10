-- Public score views are filtered by applicant, HR, and school access rules.
-- Grant authenticated callers permission to evaluate their view expressions.
-- The private schema is intentionally not exposed through the Supabase API.
grant execute on function private.application_score_summary(uuid)
  to authenticated;
