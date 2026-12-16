export function matchesDocumentStatusFilter(status: string, filter: string) {
  if (filter === "ALL") return true;
  if (filter === "NEEDS_CORRECTION") {
    return status === "REJECTED" || status === "FOR_RESUBMISSION";
  }
  return status === filter;
}
