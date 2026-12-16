# Researcher 2 — visual verification of the M2/M3 work

Date: 2026-12-15. Source: RESEARCHER-2 (read-only explore role; PM transcribed).
Target: current working tree after the M2 visual-foundation and M3 shell changes.

## Verdict

**Strong M2/M3 foundation.** The visual system is coherent but still not fully craft-tool polished.
**Score: 7.0/10** for "coherent craft-tool visual system" (objective O4).

## Blocking findings

**None** under the requested criteria.

- All **82** referenced CSS variables are defined in the imported token file; no duplicates and no
  contradictions (`src/app/styles/tokens.css:3-106`).
- Control borders pass WCAG 1.4.11: **3.700:1** on inputs, **3.618:1** on surface-1, **3.276:1** on
  surface-2 (`src/app/styles/components.css:1-9`). The original audit measured ~1.34:1.
- Protected splash, assistant and Help contracts remain intact; overlay focus is trapped, restored
  and Escape-closable.
- Dead command-dock CSS is absent; no theme hardcodes remain outside `tokens.css`.

## Top three remaining gaps

1. `src/app/panels/weavePanel.tsx:451-468,921-932` — replace fixed-width inline styling with
   responsive composed sections (this is B2-M4-01, in flight).
2. `src/app/styles/shell.css:168,304-313` — introduce resizable/compact columns and an icon-based
   tool rail (M3 shell work).
3. `src/app/panels/weavePanel.tsx:244,875` — use the amber selection token instead of the teal accent
   for selected Weave states (one colour, one meaning).

## Full evidence

Posted to the shared board as RESULT by the researcher. Summary of what was checked:

- **Token integrity** — every `var(--x)` in `src/app/styles.css` and `src/app/styles/**` resolves;
  no undefined variables, no declarations outside the imported token file, no contradictory values.
- **Legacy aliases** — the pre-round names (`--bg`, `--surface`, `--surface-raised`, `--surface-hover`,
  `--line`, `--text`, `--muted`, `--accent`, `--accent-strong`, `--pink`, `--danger`, `--radius-sm`,
  `--radius`, `--radius-lg`, `--shell-header-h`, `--shell-footer-h`) still resolve and still carry
  their original meaning.
- **Contrast** — control border >= 3:1 on inputs and on both surface levels; text contrast for
  `--muted` / `--color-text-muted` verified on surface-1 and surface-2.
- **Hardcode drift** — remaining hex/rgba literals classified as physical-material colours
  (legitimate, theme-independent) vs theme colours that should be tokens; none of the latter remain
  outside `tokens.css`.
- **Dead contract** — no `--shell-commandbar-h`, no `.commandbar`/`.command-input`, no stale
  command-dock comments.
- **Splash** — the pink "koko" wordmark now renders; protected markup `koko <span>wire works</span>`
  and `aria-live="polite"` unchanged.
- **Overlays** — assistant and Help overlays trap focus, return focus to the opener, close on Escape,
  stay contained, and keep the protected accessible names (`role="dialog"`, `Bench assistant`,
  `Open the assistant wide`, `Close the wide assistant`, heading
  `Learn koko wire works in five minutes`).
