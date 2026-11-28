# Spec: Personal Data Sheet number stepper (Option C)

Implement a compact horizontal stepper above the Personal Data Sheet (PDS) form, replacing the left sidebar wizard. Visual reference: artboard **"Option C: number stepper"** at https://claude.ai/artifact/MD9oA8xTdvyLquxwWcyMS6

## 1. Goal

The left sidebar with 11 steps costs about 300px of width and makes the form feel long. Replace it with a single row above the form:

- Show **numbers only** for inactive steps.
- Show the **label only for the active step**.
- Show the label (and status) of any other step **on hover or keyboard focus**, in an absolutely positioned label so it takes no layout space.
- The form below becomes **full width**.

## 2. Rules for the agent (read first)

Follow the project's reuse-first rules:

1. **Search before creating.** Look in `components/`, `components/ui/`, `hooks/`, `utils/`, `constants/` for an existing stepper, badge, status map or section list. Extend or compose what exists. Only create a new component if nothing fits, and put it in the shared components folder.
2. **Styling:** Tailwind classes only. No inline `style`, CSS modules or new `.css`. Use existing theme tokens before arbitrary values (the hex values in section 6 are from the mockup; map them to the nearest existing token).
3. **Icons:** `@heroicons/react` only. This design uses no icons inside the stepper (numbers only).
4. **Forms:** keep the existing Ant Design + react-hook-form + yup setup. Do not change field components or validation in this task.
5. Do not add dependencies.
6. End with a short note: what you reused, what you extended, what you created and where.

## 3. Component

Create a generic, reusable `SectionStepper` (name it to match project conventions).

```ts
type StepStatus = "complete" | "attention" | "not_started";

interface StepperStep {
  id: string; // stable key, e.g. 'personal-information'
  label: string; // e.g. 'Personal Information'
  status: StepStatus; // for non-active steps
  statusLabel?: string; // optional override, e.g. '2 required fields missing'
}

interface SectionStepperProps {
  steps: StepperStep[];
  activeId: string;
  onSelect: (id: string) => void;
  className?: string;
}
```

Do not hard-code PDS data inside the component. The page passes the 11 PDS sections as `steps`:

1. Personal Information
2. Family Background
3. Educational Background
4. Civil Service Eligibility
5. Work Experience
6. Voluntary Work
7. Learning & Development
8. Other Information
9. Questionnaire
10. References
11. Review & Submit

Derive each step's `status` from real form/section state (e.g. all required fields valid → `complete`; required fields missing after the user has visited it → `attention`; untouched → `not_started`). If the app has no per-section status yet, add a small hook or util for it rather than inlining logic in the page, and say so in the closing note.

## 4. Layout and behavior

**Placement:** between the page header (title and subtitle) and the first form card. Remove the left sidebar and let the form column take the full content width. Keep the same page side padding as the header.

**Row structure** (flex, items centered, no gap; connectors fill the space):

```
[ (1) Personal Information ]──────(2)──────(3)──────(4)── … ──(11)
   active pill (label shown)      numbered circles joined by lines
```

- **Active step:** a pill, height 40px, fully rounded, primary green background, white text. Inside it a 32px white circle with the step number in primary green (bold), then the label in white (semibold, 16px, no wrapping).
- **Inactive step:** a 40px circle button showing only its number (semibold, 16px).
- **Connectors:** a 2px-high line between steps, `flex-1` with a small minimum width. Primary green for connectors up to the last completed step, light grey for the rest.
- Number only. No check icons and no labels on inactive steps.

**Inactive circle states** (color alone is not enough, so the hover label always states the status in words):

| Status        | Circle                                          |
| ------------- | ----------------------------------------------- |
| `complete`    | soft green fill, green number                   |
| `attention`   | white fill, 2px amber border, dark amber number |
| `not_started` | white fill, 2px grey border, grey number        |

**Hover and focus label** (absolutely positioned, no layout shift):

- Wrap each inactive circle in a `relative` `group` element. The label is `absolute`, centered under the circle (`left-1/2 -translate-x-1/2`, about 8px below it), `z` above the form, `whitespace-nowrap`.
- It is hidden by default and shown on `group-hover` and `group-focus-visible` (or `focus-within`).
- Dark background, white text, 14px, rounded-lg, padding about `px-3 py-2`.
- Line 1: the label (e.g. `Work Experience`). Line 2, lighter and smaller: the status text (`Complete`, `2 required fields missing`, `Not started`).
- Keep it from running off screen: for the last steps, align the label to the right edge (`right-0`) instead of centering if needed.
- Do not use the Ant Design `Tooltip` for this. Use plain Tailwind `group-hover` so it stays absolutely positioned and has no JS.

**Click:** clicking an inactive step calls `onSelect(id)` and loads that section in the form area below. The active step is not clickable.

## 5. Accessibility

- Each inactive circle is a real `<button type="button">` with `aria-label="{label}: {status text}"`.
- The active step has `aria-current="step"`.
- The container has `role="list"` or is a `<nav aria-label="Personal Data Sheet sections">` with a list inside it.
- Visible keyboard focus ring on every circle (for example `focus-visible:ring-2 focus-visible:ring-offset-2`).
- The hover label must also appear on keyboard focus.
- Text contrast of at least 4.5:1 on all numbers and the label.

## 6. Visual tokens (from the mockup)

Use existing theme tokens first. These are the values to match:

| Use                                                               | Value                                           |
| ----------------------------------------------------------------- | ----------------------------------------------- |
| Primary green (active pill, completed connectors, primary button) | `#14591f`                                       |
| Soft green (complete circle fill, section card headers)           | `#dcefdf` / `#e4f2e6`                           |
| Amber (attention border)                                          | `#b45f06`, number `#8a4b00`                     |
| Grey border/connector (not started)                               | `#b9bfb5` / `#d5dad2`                           |
| Text                                                              | `#1b211a`, secondary `#4a514a`                  |
| Hover label background                                            | `#1b211a`                                       |
| Font                                                              | Public Sans (use the project font if different) |

## 7. Related page changes in the same mockup

Apply these on the PDS page as well (they are part of the design):

1. **Remove the left sidebar** and let form cards span the full width in the same 3-column field grid as today.
2. **Download PDS** becomes an **outline** button (primary green border and text). The footer's **Save and continue** is the only solid green button.
3. **Merge the two messages** into one line under the title: "Version 2 draft. Version 1 stays active for your applications until you submit this update." Remove the separate "Version 2" label, the banner, and the duplicate "Your draft saves as you go" text.
4. **Footer:** left side shows "Saved just now. Next: {next section label}". Right side holds the buttons. Add a secondary outline **Back** button before **Save and continue** from section 2 onward (hide Back on section 1).

## 8. Responsive behavior (not in the mockup, assumed)

- Below about 768px, make the stepper row `overflow-x-auto` with hidden scrollbar and scroll the active step into view.
- Hover labels do not exist on touch devices, so tapping a circle just navigates. The active pill still shows its label, so the user always knows where they are.

## 9. Acceptance criteria

- [ ] No sidebar. Form content is full width.
- [ ] Stepper renders 11 steps; only the active step shows its label.
- [ ] Hovering or focusing an inactive circle shows an absolutely positioned label with the section name and status, and nothing else on the page moves.
- [ ] Clicking a circle changes the active section.
- [ ] Complete, attention and not-started states are visually distinct and each is announced in words (hover label and `aria-label`).
- [ ] Connector lines are green up to the last completed step, grey after.
- [ ] Only one solid green button is visible in the viewport (Save and continue).
- [ ] Everything is styled with Tailwind classes; no inline styles, no new icon libraries, no duplicated components.
- [ ] Closing note lists what was reused, extended and created.
