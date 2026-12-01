/**
 * Read the text from either a legacy plain-text description or rich-text HTML.
 * The returned string is always rendered as text, never as HTML.
 */
function decodeEntityCodePoint(value: string, radix: number) {
  const codePoint = Number.parseInt(value, radix);
  return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
    ? String.fromCodePoint(codePoint)
    : " ";
}

export function getJobDescriptionText(value: string | null | undefined) {
  return (value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|h[1-6]|blockquote|pre|div)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_match, decimal: string) =>
      decodeEntityCodePoint(decimal, 10),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) =>
      decodeEntityCodePoint(hex, 16),
    )
    .replace(/\s+/g, " ")
    .trim();
}
