# Southern Leyte Recruitment Portal — UI Design Guide

Apply this guide to **every page** (applicant, HR/admin, auth, error and empty states). Any new component or page must follow it. If something is not covered, choose the option closest to the principles below.

Reference: the "Applicant dashboard" mockup built from the Division of Southern Leyte seal.

---

## 1. Principles

1. **The seal is the source of every color.** Nothing outside the palette below.
2. **Crimson is identity, green is action.** Crimson never appears on buttons or in error states. Green is for primary actions and success.
3. **Gold marks "where you are."** Active nav item, current step, in-progress states.
4. **Color never works alone.** Every status has a label and an icon, not just a color.
5. **Quiet surfaces, one memorable moment.** White cards on a soft white page. Decoration (the gold sunburst) appears once per page, at most.
6. **Plain, active-voice copy.** Sentence case. Buttons say exactly what happens ("Save changes", not "Submit").

---

## 2. Color tokens

### Brand and action

| Token | Hex | Use |
|---|---|---|
| `--brand-crimson` | `#B3141C` | Sidebar header block, top identity bar, logo area. **Not** for buttons or errors |
| `--brand-gold` | `#F5B800` | Fills only: active-nav indicator, current progress step, small dots, sunburst |
| `--action-green` | `#1F7A2E` | Primary buttons, links, completed steps, success |
| `--info-blue` | `#1F4FB5` | Informational and "Submitted" status |

### Neutrals

| Token | Hex | Use |
|---|---|---|
| `--ink` | `#171717` | Headings and body text |
| `--ink-muted` | `#5A5656` | Secondary text |
| `--ink-subtle` | `#6B6767` | Labels, captions, meta |
| `--surface-page` | `#FAFAF8` | Page background |
| `--surface-card` | `#FFFFFF` | Cards, sidebar, header |
| `--surface-sunken` | `#F3F2EE` | Profile tile, inset areas |
| `--border` | `#E6E4DE` | Card and header borders |
| `--divider` | `#EEECE6` | Row dividers inside cards |
| `--track` | `#E6E4DE` | Empty progress segments |

### Status colors (always paired with an icon and label)

| Status | Background | Text | Icon |
|---|---|---|---|
| Submitted / Info | `#E8EEFB` | `#173F94` | paper plane |
| Draft / For Review / In progress | `#FFF3CC` | `#7A5600` | pencil or clock |
| Verified / Qualified / Hired / Success | `#E4F2E6` | `#17601F` | check |
| Not Qualified / Rejected / Error | `#FBE6E6` | `#8E1017` | cross |

Active nav background: `#FFF6D6`.
Destructive text (e.g. Sign out): `#9B1118`.

### Contrast rules

- Gold `#F5B800` is a **fill color only**. Never use it for text on white. For gold-family text use `#7A5600`.
- Body text must be at least 4.5:1 against its background. Large text (24px+) at least 3:1.
- Do not distinguish states by hue alone. Pair with icon, label, or position.

---

## 3. CSS variables (copy into the global stylesheet)

```css
:root {
  --brand-crimson: #B3141C;
  --brand-gold: #F5B800;
  --action-green: #1F7A2E;
  --info-blue: #1F4FB5;

  --ink: #171717;
  --ink-muted: #5A5656;
  --ink-subtle: #6B6767;

  --surface-page: #FAFAF8;
  --surface-card: #FFFFFF;
  --surface-sunken: #F3F2EE;
  --border: #E6E4DE;
  --divider: #EEECE6;
  --track: #E6E4DE;

  --nav-active-bg: #FFF6D6;

  --status-info-bg: #E8EEFB;     --status-info-fg: #173F94;
  --status-warn-bg: #FFF3CC;     --status-warn-fg: #7A5600;
  --status-ok-bg:   #E4F2E6;     --status-ok-fg:   #17601F;
  --status-bad-bg:  #FBE6E6;     --status-bad-fg:  #8E1017;

  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 10px;
  --radius-pill: 999px;
}
```

### Tailwind (if used)

```js
// tailwind.config.js
theme: {
  extend: {
    colors: {
      crimson: '#B3141C',
      gold:    { DEFAULT: '#F5B800', soft: '#FFF6D6', text: '#7A5600', chip: '#FFF3CC' },
      leaf:    { DEFAULT: '#1F7A2E', soft: '#E4F2E6', text: '#17601F' },
      book:    { DEFAULT: '#1F4FB5', soft: '#E8EEFB', text: '#173F94' },
      danger:  { soft: '#FBE6E6', text: '#8E1017', fg: '#9B1118' },
      ink:     { DEFAULT: '#171717', muted: '#5A5656', subtle: '#6B6767' },
      paper:   { DEFAULT: '#FAFAF8', sunken: '#F3F2EE' },
      line:    { DEFAULT: '#E6E4DE', soft: '#EEECE6' },
    },
    fontFamily: { sans: ['"Public Sans"', 'system-ui', 'sans-serif'] },
  },
}
```

---

## 4. Typography

**Typeface:** Public Sans (Google Fonts), weights 400, 500, 600, 700. Fallback: `system-ui, sans-serif`.

```html
<link href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
```

| Role | Size | Weight | Notes |
|---|---|---|---|
| Page title (h1) | 34px | 700 | Letter-spacing −0.01em |
| Card headline (h2) | 26px | 700 | Hero cards only |
| Section title (h3) | 18px | 700 | Card headings |
| Item title | 17px | 600 | Job or application names |
| Body | 15–16px | 400–500 | Line-height 1.5 |
| Label / meta | 13–14px | 400–600 | `--ink-subtle` |
| Chip text | 13px | 600 | |

Rules:
- Sentence case everywhere. **No ALL-CAPS labels.**
- Keep lines under about 80 characters.
- Do not accent a single word in a headline with color or italics.

---

## 5. Layout

- **Shell:** fixed left sidebar (264px) plus a main column. Main column has a 64px top header.
- **Content:** padding `36px 40px`, max-width about 1240px, 20px gap between sections.
- **Cards:** white, 1px `--border`, radius 10px, padding `24px 26px`. No drop shadows.
- **Two-column sections** wrap to one column under about 960px.
- **Responsive:** at phone width, the sidebar collapses to a menu, toolbars wrap, wide tables scroll inside their own container.
- Align content left. Do not center-align body content.

### Sidebar

- Header block: crimson `#B3141C`, white text, seal at 48px in a white circle, 4px gold bottom border.
- Group labels ("Workspace", "My profile") in `--ink-subtle`, 13px, 600.
- Nav item: 11px/14px padding, radius 6px, 4px transparent left border.
- **Active item:** background `#FFF6D6`, left border `#F5B800`, text `--ink`, weight 600.
- Footer: Change password, Sign out (`#9B1118`), profile tile on `--surface-sunken`.

---

## 6. Components

### Buttons
- **Primary:** background `--action-green`, white text, radius 8px, padding `14px 22px`, weight 600.
- **Secondary:** white background, 1px `--border`, `--ink` text.
- **Text link / tertiary:** `--action-green`, weight 600, underline on hover.
- **Destructive:** `#9B1118` text or outline. Fill only for a confirmed delete.
- Never use crimson or gold as a button fill.
- Minimum touch target 44px.

### Status chips
Pill shape, 5px/11px padding, 13px 600, icon at 12px before the label. Use the status table in section 2. One chip style, used identically on every page.

### Progress stepper (application pipeline)
Five segments: Submitted, Under evaluation, Assessment, Qualified, Hired. Segment height 6px, radius 3px, 8px gap.
- Completed: `--action-green`
- Current: `--brand-gold`, label in weight 600
- Upcoming: `--track`
- Rejected step: `--brand-crimson` bar with label "Rejected" in `#8E1017`

> Crimson is allowed on this bar only because it is paired with the "Rejected" label. Do not reuse it elsewhere for errors.

### Cards and list rows
- Row padding `13px 0`, 1px `--divider` between rows, none after the last.
- Title weight 500, meta line in `--ink-subtle`.
- Status chip right-aligned.

### Forms
- Labels above inputs, 14px 600.
- Inputs: white, 1px `--border`, radius 8px, 44px tall.
- Focus: 2px outline `--action-green` with 2px offset. Always visible.
- Error: message below the field in `#8E1017` with a cross icon. Say what went wrong and how to fix it.
- Required fields marked in the label text ("Required"), not by color alone.

### Tables
- Header row on `--surface-sunken`, 13px 600.
- Row divider `--divider`. Wide tables scroll horizontally inside their own container.

### Tabs and filters
- Active tab: 3px gold bottom border, `--ink` text, weight 600.
- Inactive: `--ink-muted`.

### Modals and toasts
- Modal: white, radius 10px, 1px `--border`, dimmed backdrop.
- Toast uses status colors with icon. The wording matches the button that triggered it ("Save changes" becomes "Changes saved").

### Icons
- Inline stroke icons, 1.8px stroke, `currentColor`, 20px in nav and 12px in chips.
- No emoji. Decorative icons get `aria-hidden="true"`. Icon-only buttons need `aria-label`.

---

## 7. Signature element: the sunburst

A faint gold ray fan that echoes the seal. Use it **once per page**, on the top hero card only.

```css
.sunburst {
  position: absolute; right: -40px; top: -120px;
  width: 520px; height: 520px;
  background: repeating-conic-gradient(from 180deg at 100% 0%,
              #F5B800 0 5deg, transparent 5deg 10deg);
  opacity: .28;
  -webkit-mask-image: radial-gradient(circle at 100% 0%, #000 0, transparent 70%);
          mask-image: radial-gradient(circle at 100% 0%, #000 0, transparent 70%);
}
```

The parent card needs `position: relative; overflow: hidden`, and its content needs `position: relative`.

---

## 8. Page patterns

- **Dashboard / list pages:** page title and one-line description, hero card with one primary action, then a grid of cards.
- **Detail pages:** back link, title, status chip beside the title, stepper beneath.
- **Forms (e.g. Personal Data Sheet):** one card per section, sticky save bar, saved state shown as a Draft chip with "Last saved" time.
- **Auth pages:** centered card on `--surface-page`, seal at the top, a crimson accent strip above the card.
- **Empty states:** one sentence on what is missing, plus one primary action ("Browse jobs").
- **Errors:** say what happened and what to do. No apologies, no vague wording.

---

## 9. Motion

- No decorative page-load animation.
- Motion only responds to a user action: expand, open, confirm.
- Transitions 150–200ms. Respect `prefers-reduced-motion`.

---

## 10. Do and don't

| Do | Don't |
|---|---|
| Crimson for the sidebar header and identity | Crimson on buttons or generic error text |
| Gold for current-step fills and nav indicator | Gold text on white |
| Green for primary actions and success | Green for every accent |
| Status chip with icon and label | A colored dot with no label |
| White cards on `#FAFAF8` | Shadows, gradients, colored card borders |
| Sentence case | ALL-CAPS labels |
| One sunburst per page | Sunburst on every card |

---

## 11. Checklist before shipping any page

- [ ] Only palette tokens used (no stray hex values)
- [ ] Primary action is green; crimson appears only in identity areas
- [ ] Every status has label plus icon, using the standard chip
- [ ] Text meets contrast; no gold text on white
- [ ] Visible keyboard focus on all interactive elements
- [ ] Layout works at phone width
- [ ] Copy is sentence case, active voice, and consistent with the button that triggered it
- [ ] Seal appears in the sidebar header (or auth card)
