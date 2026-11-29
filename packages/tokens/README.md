# @everpure/tokens

Design tokens in the W3C DTCG format, built to CSS variables.

- `tokens/base.tokens.json`: the palette (`--ep-color-*`, `--ep-font-family-*`, `--ep-radius-*`, `--ep-space-*`) on `:root`.
- `tokens/themes/<id>.tokens.json`: four semantic themes, `helix` (default), `command-center` (dark), `pure1` and `proposal`. Each defines the same `--ep-theme-*` variables, scoped to `.ep-theme-<id>` and `[data-ep-theme="<id>"]`. That class also sets the background, text color and body font, so put it on the area that renders surfaces, not on page chrome you style yourself.
- Each theme is mapped onto the upstream `--a2ui-*` variables, and its chart tokens are emitted as `--chart-*`. Typed chart themes: `import { CHART_THEMES } from "@everpure/tokens/chart-themes"`.
- Tokens marked `$extensions.everpure.customizable` may be overridden by an app; all others are locked.

## Build gates

`npm run build` fails and writes nothing when a theme breaks WCAG AA contrast (`scripts/check-contrast.mjs`), or when the themes stop defining an identical set of semantic tokens.

## Files

| Import | Contents |
|---|---|
| `css/<theme>.css` | that theme's fonts, every theme's variables and the 1.x compatibility layer |
| `css/all.css` | all fonts, all themes, compatibility layer |
| `css/themes.css` | variables only |
| `css/fonts.css` | `@font-face` rules only |
| `css/compat-v1.css` | the 1.x variable names (below) |

Fonts are self-hosted in `dist/fonts` (latin subset), each with its OFL licence: Antonio (display), Inter (body), JetBrains Mono (labels and code) and IBM Plex Sans Condensed (command-center). The proposal theme uses installed system serif and sans fonts. Nothing loads fonts from a CDN.

## Compatibility with 1.x variable names

`compat-v1.css` defines the 1.x names from the 2.x semantic tokens, so CSS written for 1.x keeps working inside any themed area.

| 1.x variable | 2.x definition |
|---|---|
| `--ep-color-bg` | `var(--ep-theme-background)` |
| `--ep-color-surface` | `var(--ep-theme-surface)` |
| `--ep-color-surface-2` | `var(--ep-theme-surface-muted)` |
| `--ep-color-text` | `var(--ep-theme-text)` |
| `--ep-color-text-muted` | `var(--ep-theme-text-muted)` |
| `--ep-color-border` | `var(--ep-theme-border)` |
| `--ep-color-accent` | `var(--ep-theme-action-bg)` |
| `--ep-color-accent-contrast` | `var(--ep-theme-action-fg)` |
| `--ep-color-accent-soft` | `color-mix(in srgb, var(--ep-theme-action-bg) 14%, var(--ep-theme-surface))` |
| `--ep-color-success` | `var(--ep-theme-status-positive)` |
| `--ep-color-warning` | `var(--ep-theme-status-warning)` |
| `--ep-color-danger` | `var(--ep-theme-danger)` |
| `--ep-color-focus` | `var(--ep-theme-focus-ring)` |
| `--ep-color-placeholder-bg` | `var(--ep-theme-color-surface-alt)` |
| `--ep-color-placeholder-text` | `var(--ep-theme-status-warning)` |
| `--ep-color-bar` | `var(--ep-theme-header-bg)` |
| `--ep-color-bar-text` | `var(--ep-theme-header-text)` |
| `--ep-font-family-base` | `var(--ep-theme-type-family-body)` |
| `--ep-font-family-mono` | `var(--ep-theme-type-family-mono)` |
| `--ep-font-size-sm` | `var(--ep-theme-type-size-small)` |
| `--ep-font-size-md` | `var(--ep-theme-font-size)` |
| `--ep-font-size-lg` | `calc(var(--ep-theme-font-size) * 1.25)` |
| `--ep-font-size-xl` | `calc(var(--ep-theme-font-size) * 1.7)` |
| `--ep-font-weight-regular` | `400` |
| `--ep-font-weight-bold` | `600` |
| `--ep-radius-sm` | `calc(var(--ep-theme-radius) / 2)` |
| `--ep-radius-md` | `var(--ep-theme-radius)` |
| `--ep-radius-lg` | `var(--ep-theme-corner-card)` |
| `--ep-radius-pill` | `999px` |
| `--ep-space-1` | `calc(var(--ep-theme-density) * 0.5)` |
| `--ep-space-2` | `var(--ep-theme-density)` |
| `--ep-space-3` | `calc(var(--ep-theme-density) * 1.5)` |
| `--ep-space-4` | `calc(var(--ep-theme-density) * 2)` |
| `--ep-space-5` | `calc(var(--ep-theme-density) * 3)` |
| `--ep-space-6` | `calc(var(--ep-theme-density) * 4)` |
| `--ep-density-control-height` | `var(--ep-theme-sizing-control-height)` |
| `--ep-density-row-padding` | `var(--ep-theme-sizing-cell-pad)` |
| `--ep-density-gap` | `calc(var(--ep-theme-density) * 1.5)` |
