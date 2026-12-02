type DocumentWithStatus = {
  status: string;
};

/** Documents must be ordered newest version first. */
export function getEffectiveDocument<T extends DocumentWithStatus>(
  documents: readonly T[],
  retainVerifiedVersion: boolean,
): T | null {
  const latest = documents[0];
  if (!latest) return null;

  if (retainVerifiedVersion) {
    return documents.find((document) => document.status === "VERIFIED") ?? latest;
  }

  return latest;
}
