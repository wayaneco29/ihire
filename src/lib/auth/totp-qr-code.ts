import "server-only";

export const TOTP_ISSUER = "I-School";

export function toTotpQrCodeDataUrl(qrCode: string): string {
  const prefix = "data:image/svg+xml;utf-8,";
  if (!qrCode.startsWith(prefix)) return qrCode;

  // Supabase embeds raw SVG, including trailing newlines. Encode the payload
  // so Next Image accepts it and SVG characters cannot alter the data URL.
  return `data:image/svg+xml;base64,${Buffer.from(
    qrCode.slice(prefix.length),
    "utf8",
  ).toString("base64")}`;
}
