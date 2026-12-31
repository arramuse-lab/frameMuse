# DESIGN.md — frameMuse

## 1. Aesthetic Point of View
- **Archetype**: Nordic — Quiet Consumer & Workspace (`nordic`)
- **Domain Fit**: Productivity apps, scheduling, health, collaborative docs, calm SaaS
- **Reference World**: Matte ceramic architectural model & overcast Nordic daylight
- **Surface Polarity**: Limestone Cool Light
- **Density**: Airy & Calm

## 2. Color Tokens (90% Neutral / 10% Accent)
- `--bg-canvas`: `#f4f5f7` — Primary page background
- `--bg-surface`: `#ffffff` — Elevated panels and sheets
- `--bg-subtle`: `#e8eaee` — Hover rows and recessed wells
- `--fg-primary`: `#11141a` — Primary ink (>= 7:1 AAA contrast on canvas)
- `--fg-secondary`: `#454b54` — Supporting prose (>= 4.5:1 AA contrast on canvas)
- `--fg-muted`: `#5c6470` — Metadata and captions (>= 4.5:1 AA contrast on canvas)
- `--border-hairline`: `rgba(17, 20, 26, 0.10)` — 1px structural dividers
- `--accent`: `#1d4ed8` — Single deliberate primary signal hue (<= 10% viewport)
- `--accent-fg`: `#ffffff` — Foreground ink on `--accent` (>= 4.5:1 AA contrast)

## 3. Typography & Optical Rules
- **Display Font**: `"Plus Jakarta Sans", system-ui, sans-serif` — `line-height: 1.04`, `letter-spacing: -0.03em`, `text-wrap: balance`
- **Body / UI Font**: `"Inter", system-ui, sans-serif` — `max-width: 64ch`, `line-height: 1.6`, `text-wrap: pretty`
- **Monospace Font**: `"JetBrains Mono", ui-monospace, monospace` — `tabular-nums` on all prices, metrics, timestamps, and tables

## 4. Spatial Grid & Geometry
- **Max Container**: `76rem` (`1216px`) with `clamp(1.25rem, 3.5vw, 3rem)` horizontal gutter
- **Primary Layout Motif**: Generous negative space + single focal task canvas with restrained secondary chrome
- **Corner Radius Scale**: 6px controls, 10px workspace cards

## 5. Motion & Affordances
- **Curve & Timing**: `cubic-bezier(0.22, 1, 0.36, 1)` — `150ms` micro-feedback, `220ms` panels
- **Interactive States**: Explicit property transitions only (never `transition-all`), `translateY(1px)` active press, `2px` offset `:focus-visible` ring, and `@media (prefers-reduced-motion: reduce)`

## 6. Anti-Patterns Specific to This Brand
- Never introduce indigo/purple/pink neon gradients, rainbow clipped headings, or floating `blur-3xl` orbs.
- Never scatter decorative 4-point AI sparkle SVGs, tinted icon-box badges, or candy-colored ring gauges.
- Never fabricate unverified social proof, ROI multipliers, or placeholder `Lorem ipsum` copy.
