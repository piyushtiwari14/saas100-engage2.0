# Design System

A small, utility-first system: Tailwind 4 + a few shared components in `packages/ui/src/index.tsx`. Keep screens dense, calm and readable; this is a tool people use for hours.

## Principles
1. **Content first.** Neutral surfaces, one accent color, no decorative gradients.
2. **Dense but legible.** 14px body, generous line height, 8px spacing grid.
3. **States are part of the design.** Every list and form has loading, empty, error and success states.
4. **Accessible by default.** Visible focus, labels on inputs, 4.5:1 contrast, no meaning by color alone.

## Tokens

| Token | Value | Use |
|---|---|---|
| Accent | indigo-600 (hover indigo-700) | Primary buttons, links, active nav |
| Surface | white, page `slate-50` | Cards, background |
| Border | `slate-200` | Dividers, inputs |
| Text | `slate-900` / `slate-600` / `slate-400` | Primary / secondary / disabled |
| Success | emerald-600 | Resolved, healthy |
| Warning | amber-500 | 80% quota, SLA at risk |
| Danger | red-600 | Errors, 95% quota, breaches |
| Radius | `rounded-md` (6px), cards `rounded-lg` | Controls, cards |
| Font | system UI stack | All text; monospace only for IDs and code |
| Scale | 12 / 14 / 16 / 20 / 24 px | Caption, body, lead, heading, page title |

## Components (`@engage/ui`)

| Component | Notes |
|---|---|
| `Button` | Variants `primary`, `secondary`, `ghost`, `danger`; disabled and loading states |
| `Input`, `Textarea`, `Select` | Always paired with a label or `aria-label` |
| `Card` | White surface, border, padding; groups related content |
| `Badge` | Status chips (open, resolved, breached, plan tier) |
| `PageHeader` | Title, optional description and right-aligned actions |
| `cn()` | Class-name merge helper |

Add a component only when two screens need it.

## Layout
- App shell: left navigation (Inbox, CRM, Broadcasts, Google, AI Studio, Help Center, Settings) + workspace switcher + content area.
- Content max width 1200px for forms, full width for inbox and boards.
- Inbox: three panes (list, thread, contact) collapsing to one pane under 768px.
- Tables and boards scroll inside their container; the page itself does not scroll sideways.

## Patterns
- **Feedback**: inline message near the action (`role="alert"` for errors); toast only for background results.
- **Destructive actions** ask for confirmation and name the target.
- **Quota meters**: bar with amber at 80% and red at 95%, text always shows `used / limit`.
- **Real-time**: new items fade in; never reorder the list under the cursor.
- **Forms**: submit disabled until valid; errors under the field; keep user input on failure.
- **Public pages** (help center, CSAT, login) use the same tokens with a centered single column.

## Accessibility checklist
- Tab order follows visual order; every control reachable by keyboard.
- Custom controls expose roles (`radiogroup` for star rating) and `aria-checked`.
- Icons that carry meaning have text or `aria-label`.
- Respect `prefers-reduced-motion`.

## Embeddable widget
`public/widget.js` renders a floating live-chat button and panel in an isolated container; it uses its own minimal CSS and must not depend on app styles.
