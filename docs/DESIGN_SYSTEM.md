# Archify design system

The rules every screen and component follows. The product requirements are in `docs/UI_VISION.md`; this file says how to meet them in code. When the two disagree, `UI_VISION.md` wins.

## Sources of truth

| What | Where |
| --- | --- |
| Colour, type, space, radii, shadows, motion, z-index tokens; Dark Red and Light themes; S/M/L and density presets | `src/styles/tokens.css` |
| Element defaults, focus ring, scrollbars, shared classes, keyframes, reduced motion, print rules | `src/styles/base.css` |
| Theme, font size, density and motion preferences (persisted, applied to `<html data-*>`) | `src/lib/appearance.ts` |
| Keyboard shortcuts (one list, read by the handler, the palette and Help) | `src/lib/shortcuts.ts` |
| Resizable panels and persisted layout state | `src/lib/layout.tsx` (`ResizeHandle`, `usePersistentState`) |
| Icons (stroke set, no emoji) | `src/components/Icon.tsx` |
| Logo | `src/components/Logo.tsx`, `src-tauri/icons/app-icon.svg`, `public/archify.svg` |
| Segmented control with a sliding indicator | `src/components/Segmented.tsx` |
| Command palette | `src/components/CommandPalette.tsx` |

Components use semantic tokens only (`--bg-*`, `--surface-*`, `--border-*`, `--text-*`, `--accent*`, `--highlight*`, `--success`/`--warning`/`--danger` and their `-soft`, `--space-*`, `--text-*` sizes, `--radius-*`, `--shadow-*`, `--dur-*`, `--ease-*`). No raw hex values, no inline `style={{...}}` for anything but genuinely dynamic values (a computed position, a CSS variable such as `--progress` or `--i`). Each component's styles live in a CSS file next to it.

## Colour

- **Black (≈60%)** is the foundation: `--bg-app` (window), `--bg-chrome` (sidebar, status bar), `--bg-panel` (panels), then `--surface-1` to `--surface-4` for cards, inputs, hover and pressed layers. Depth comes from these steps and hairline borders, not from glows or gradients.
- **Crimson (≈25%)** marks identity and intent: the primary button of a view (one per region), the selected navigation item, the active tab indicator, focus rings, the active agent, live progress. Never as large background fills, never on every card.
- **Champagne gold (≈5%)** is rare: pinned projects, the "needs your attention / awaiting approval" state, and a few signature details (the primary button's 1px top edge is the only gold on a button). Never as a button fill or for body text.
- **Off-white and grays (≈10%)**: `--text-primary`, `--text-secondary` (descriptions, labels), `--text-tertiary` (metadata), `--text-disabled`.
- **Status colours are not brand colours.** Errors use `--danger` (coral), warnings `--warning` (amber), success `--success` (green). A status is always shown with an icon and a word as well as a colour (spec 163).
- The Light theme is a warm paper canvas with deeper crimson and bronze-gold. It is a separate palette in `tokens.css`, not an inversion. Check every new screen in both themes.

## Type

| Role | Token | Weight | Colour |
| --- | --- | --- | --- |
| Page title | `--text-xl` (`--text-2xl` on Dashboard), `--font-display` | semibold | primary |
| Section heading | `--text-lg` | semibold | primary |
| Card or row title | `--text-md` | semibold | primary |
| Body | `--text-base` | regular | primary |
| Description | `--text-base` / `--text-sm` | regular | secondary |
| Label | `--text-sm` | medium | secondary |
| Metadata | `--text-xs` | regular | tertiary |
| Eyebrow (`.eyebrow`) | `--text-xs`, uppercase, tracked | semibold | tertiary |
| Technical (paths, ids, logs, commands) | `--font-mono` (`.mono`) | regular | secondary |

All sizes are `rem`, so the S/M/L preset scales the whole interface. Sentence case everywhere. Numbers that update live use `font-variant-numeric: tabular-nums`.

## Space, size and shape

- Spacing uses `--space-*` only; these scale with the density preset (Compact 0.75, Comfortable 1, Focus 1.15). Controls use `--control-h-sm`, `--control-h`, `--control-h-lg`; list rows use `--row-h`.
- **Focus** density also hides anything marked `.focus-hide` (secondary metadata, helper text, decorative headers) so active work dominates.
- Radii: controls `--radius-md`, cards and panels `--radius-lg`, dialogs `--radius-xl`, chips and badges `--radius-pill`.
- Elevation: cards sit flat with a hairline border (`--hairline-highlight`); popovers and menus use `--shadow-md`; dialogs and the palette use `--shadow-lg` over `--overlay`.
- Readable measure: long text is limited to `--measure`; dashboards and settings content to `--content-max`, centred.

## Motion

Motion explains change; it never decorates.

| Change | Duration | Easing |
| --- | --- | --- |
| Press feedback | `--dur-instant` | `--ease-out` |
| Hover, colour, border | `--dur-fast` | `--ease-out` |
| Tabs, toggles, segmented indicator, list items, toasts out | `--dur-base` | `--ease-out` |
| Panels opening or collapsing, dialogs, screen changes | `--dur-slow` | `--ease-out` in, `--ease-in` out |
| Large layout moves, progress fills | `--dur-slower` | `--ease-out` |

- Arrivals are slightly slower than departures. Lists enter with `.ax-stagger` (set `style={{ "--i": index }}` on each child, capped at 10). Single blocks use `.ax-enter`.
- Animate `transform` and `opacity`. The only layout animations are panel tracks (switched off while dragging via `.is-resizing`) and `<details>` (built into `base.css`).
- Screen changes use the View Transitions API (`document.startViewTransition`) on the main view (`view-transition-name: main-view`), with a CSS entrance fallback.
- Reduced motion: the tokens collapse every duration when the OS asks for reduced motion or the user picks "Reduced" in Settings. JavaScript-driven motion must check `matchMedia("(prefers-reduced-motion: reduce)")` and `document.documentElement.dataset.motion === "reduced"`.
- Live work uses `.live-dot.pulsing` or `.spinner`; never fake progress. Progress bars show real ratios (steps completed / steps total) and are labelled with the counts.

## Buttons

`base.css` is the only file that styles buttons; component CSS may set layout (margin, width, a fixed square size such as `.ax-send`) but never colour, border, radius or states.

| Class | Use | Look |
| --- | --- | --- |
| `.primary-button` | the one main action of a region | crimson fill, 1px gold-tinted top edge, small shadow |
| `.secondary-button` | every other action | `--surface-2`, `--border-default`, hairline top highlight |
| `.ghost-button` | low-emphasis actions in toolbars and rows | transparent until hover |
| `.danger-button` | destructive actions, named ("Remove project") | `--danger-soft` fill, `--danger` text and border |
| `.icon-button` | icon-only actions (`aria-label` and `title` required) | square ghost |

- Sizes: default `--control-h`; `.small` (or `.compact`) uses `--control-h-sm` and `--radius-sm`.
- States: hover one surface step up (`--dur-fast`, `--ease-out`); press one step down, shadow off, `translateY(0.5px)` (`--dur-instant`); selected toggles use `aria-pressed="true"` (crimson tint, crimson text on icon buttons); keyboard focus is the global 2px `--focus-ring` outline with a 2px offset, never removed; disabled is 45% opacity with `not-allowed`; `aria-busy="true"` while working, with a `.spinner` inside.
- Each variant only sets `--btn-bg`, `--btn-bg-hover`, `--btn-bg-active`, `--btn-fg`, `--btn-fg-hover`, `--btn-border`, `--btn-border-hover` and `--btn-shadow`; a new variant does the same.
- Tabs: `.tabs` (`role="tablist"`) holding `.tab` buttons (`role="tab"`, `aria-selected`) with a crimson underline that grows in; counts use `.tab-count`. Option groups use `Segmented`. List rows that select something (sessions, profiles, history, sidebar items) use `--surface-3` on hover and `--accent-soft` with `--accent-border` when selected.

## Shared classes (`base.css`)

Buttons (see above): `.primary-button`, `.secondary-button`, `.ghost-button`, `.danger-button`, `.icon-button` (add `.small` or `.compact`), `.tabs` + `.tab`. Surfaces: `.card`, `.card.interactive`, `.card.selected`, `.divider`. Text: `.eyebrow`, `.muted-note`, `.mono`, `.truncate`. Indicators: `.chip` (`.accent`, `.success`, `.warning`, `.danger`, `.highlight`), `.badge`, `.kbd`, `.live-dot`, `.spinner`, `.skeleton`, `.progress-track` + `.progress-fill` (`--progress: 0..1`). Messages: `.inline-error`, `.inline-success`, `.empty-state` (`.empty-state-icon`, `h3`, `p`, `.empty-state-actions`), `.toast-stack` + `.toast`. Controls: `Segmented`, `input.switch`. Dialogs: `.config-modal-backdrop` > `.config-modal` > `.config-modal-header` / `.config-modal-body` / `.config-modal-footer`. Motion: `.ax-enter`, `.ax-fade`, `.ax-stagger`. Print: `.print-target`, `.no-print`.

## States (spec section L)

Every region that loads data has all four:

- **Loading**: skeletons shaped like the content (`.skeleton`), or a spinner with a short label for actions. No blank flashes.
- **Empty**: `.empty-state` with an icon, a one-line title, one sentence on why it is empty, and the next action.
- **Error**: `.inline-error` (`role="alert"`) saying what failed and what to do, with a Retry where one makes sense.
- **Success**: a toast or `.inline-success` for completed actions.

Destructive actions open a confirmation that names the object and the consequence; the danger button states the action ("Remove project"), and Cancel takes initial focus. Disabled controls stay visible with a tooltip or helper text saying why. A placeholder that does nothing ("coming soon") is not allowed: build it or leave it out.

## Task states and agents

| State | Label | Icon | Tone | Active role |
| --- | --- | --- | --- | --- |
| queued | Queued | `clock` | neutral | — |
| planning | Planning | `sparkle` | accent, pulsing | Prompt Agent |
| awaiting_approval | Needs your approval | `alert-circle` | gold | You |
| executing | Executing | `code` | accent, pulsing | Coding Agent |
| verifying | Verifying | `check-circle` | neutral, pulsing | Archify (runs your verification command) |
| reviewing | Reviewing | `eye` | accent, pulsing | Prompt Agent |
| retrying | Correcting | `refresh` | warning | Prompt Agent |
| completed | Completed | `check-circle` | success | — |
| failed | Failed | `x-circle` | danger | — |
| cancelled | Cancelled | `stop` | neutral | — |
| interrupted (cancelled by a restart) | Interrupted | `alert` | warning | — |

- **Prompt Agent** plans, reviews and corrects (icon `sparkle`). **Coding Agent** writes the code (icon `code`). Wherever a task is shown, the active role is named and highlighted.
- The loop is drawn as Execute → Report → Review → Correct → Execute, with the current stage highlighted: executing = Execute, verifying = Report, reviewing = Review, retrying = Correct.
- Failed, cancelled and interrupted tasks never use success colours, icons or wording. What Archify observed (verification results, exit codes, detected file changes) is labelled separately from what an agent claims (summaries, verdicts).

## Layout and scrolling

The window is a fixed frame: sidebar (left), main view (centre), agent panel (right), terminal panel (bottom of the centre column), status bar. Panels resize from their inner edge and collapse; they never move. Each region scrolls on its own (`min-height: 0` on flex and grid children, `overflow: auto` only on the region's scroll container); nothing scrolls the whole window.

## Accessibility (spec section M)

Icon-only buttons have `aria-label` and `title`. Everything is reachable and operable by keyboard with a visible focus ring. Dialogs and drawers move focus in, close on Escape and return focus. Task state changes are announced through a polite live region. Hit targets are at least `--control-h-sm` (26px). Information is never conveyed by colour alone.

## Out of scope (spec section O)

No code editor, no file explorer, no Git interface, no drag-and-drop panel arrangement, no cost dashboard or spending limits, no decorative widgets.
