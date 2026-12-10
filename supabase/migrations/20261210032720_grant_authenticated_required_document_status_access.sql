-- Filtered score views need this helper to mask document-based points while
-- central verification is pending. The private schema is not API-exposed.
grant execute on function private.application_has_verified_required_documents(uuid)
  to authenticated;
