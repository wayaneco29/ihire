import "server-only";

export function getSessionIdFromAccessToken(accessToken: string) {
  try {
    const payload = accessToken.split(".")[1];
    if (!payload) return null;
    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as {
      session_id?: unknown;
      sub?: unknown;
      exp?: unknown;
    };
    if (
      typeof claims.session_id !== "string" ||
      typeof claims.sub !== "string" ||
      typeof claims.exp !== "number" ||
      claims.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { sessionId: claims.session_id, userId: claims.sub };
  } catch {
    return null;
  }
}
