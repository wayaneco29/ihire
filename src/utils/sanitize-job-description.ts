import sanitizeHtml from "sanitize-html";

const JOB_DESCRIPTION_TAGS = [
  "a",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h2",
  "h3",
  "hr",
  "i",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "strong",
  "u",
  "ul",
];
const LEGACY_TEXT_BREAKS_PATTERN = /\r?\n/g;
const RICH_TEXT_TAG_PATTERN =
  /<\/?(?:a|blockquote|br|code|del|em|h[23]|hr|i|li|ol|p|pre|s|strong|u|ul)\b/i;

export function sanitizeJobDescriptionHtml(value: string | null | undefined) {
  const source = value ?? "";
  const withLegacyLineBreaks = RICH_TEXT_TAG_PATTERN.test(source)
    ? source
    : source.replace(LEGACY_TEXT_BREAKS_PATTERN, "<br>");

  return sanitizeHtml(withLegacyLineBreaks, {
    allowedTags: JOB_DESCRIPTION_TAGS,
    allowedAttributes: {
      a: ["href", "rel", "target"],
      h2: ["style"],
      h3: ["style"],
      p: ["style"],
    },
    allowedStyles: {
      h2: { "text-align": [/^(left|center|right|justify)$/] },
      h3: { "text-align": [/^(left|center|right|justify)$/] },
      p: { "text-align": [/^(left|center|right|justify)$/] },
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tagName, attributes) => ({
        tagName: "a",
        attribs: {
          ...attributes,
          target: "_blank",
          rel: "noopener noreferrer nofollow",
        },
      }),
    },
  });
}
