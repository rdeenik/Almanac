# @purplestar/tokens

Design tokens in the W3C DTCG format, built to CSS variables.

- `tokens/base.tokens.json`: the palette (`--ps-color-*`, `--ps-font-family-*`, `--ps-radius-*`, `--ps-space-*`) on `:root`.
- `tokens/themes/<id>.tokens.json`: four semantic themes, `helix` (default), `command-center` (dark), `pure1` and `proposal`. Each defines the same `--ps-theme-*` variables, scoped to `.ps-theme-<id>` and `[data-ps-theme="<id>"]`. That class also sets the background, text color and body font, so put it on the area that renders surfaces, not on page chrome you style yourself.
- Each theme is mapped onto the upstream `--a2ui-*` variables, and its chart tokens are emitted as `--chart-*`. Typed chart themes: `import { CHART_THEMES } from "@purplestar/tokens/chart-themes"`.
- Tokens marked `$extensions.purplestar.customizable` may be overridden by an app; all others are locked.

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
| `--ps-color-bg` | `var(--ps-theme-background)` |
| `--ps-color-surface` | `var(--ps-theme-surface)` |
| `--ps-color-surface-2` | `var(--ps-theme-surface-muted)` |
| `--ps-color-text` | `var(--ps-theme-text)` |
| `--ps-color-text-muted` | `var(--ps-theme-text-muted)` |
| `--ps-color-border` | `var(--ps-theme-border)` |
| `--ps-color-accent` | `var(--ps-theme-action-bg)` |
| `--ps-color-accent-contrast` | `var(--ps-theme-action-fg)` |
| `--ps-color-accent-soft` | `color-mix(in srgb, var(--ps-theme-action-bg) 14%, var(--ps-theme-surface))` |
| `--ps-color-success` | `var(--ps-theme-status-positive)` |
| `--ps-color-warning` | `var(--ps-theme-status-warning)` |
| `--ps-color-danger` | `var(--ps-theme-danger)` |
| `--ps-color-focus` | `var(--ps-theme-focus-ring)` |
| `--ps-color-placeholder-bg` | `var(--ps-theme-color-surface-alt)` |
| `--ps-color-placeholder-text` | `var(--ps-theme-status-warning)` |
| `--ps-color-bar` | `var(--ps-theme-header-bg)` |
| `--ps-color-bar-text` | `var(--ps-theme-header-text)` |
| `--ps-font-family-base` | `var(--ps-theme-type-family-body)` |
| `--ps-font-family-mono` | `var(--ps-theme-type-family-mono)` |
| `--ps-font-size-sm` | `var(--ps-theme-type-size-small)` |
| `--ps-font-size-md` | `var(--ps-theme-font-size)` |
| `--ps-font-size-lg` | `calc(var(--ps-theme-font-size) * 1.25)` |
| `--ps-font-size-xl` | `calc(var(--ps-theme-font-size) * 1.7)` |
| `--ps-font-weight-regular` | `400` |
| `--ps-font-weight-bold` | `600` |
| `--ps-radius-sm` | `calc(var(--ps-theme-radius) / 2)` |
| `--ps-radius-md` | `var(--ps-theme-radius)` |
| `--ps-radius-lg` | `var(--ps-theme-corner-card)` |
| `--ps-radius-pill` | `999px` |
| `--ps-space-1` | `calc(var(--ps-theme-density) * 0.5)` |
| `--ps-space-2` | `var(--ps-theme-density)` |
| `--ps-space-3` | `calc(var(--ps-theme-density) * 1.5)` |
| `--ps-space-4` | `calc(var(--ps-theme-density) * 2)` |
| `--ps-space-5` | `calc(var(--ps-theme-density) * 3)` |
| `--ps-space-6` | `calc(var(--ps-theme-density) * 4)` |
| `--ps-density-control-height` | `var(--ps-theme-sizing-control-height)` |
| `--ps-density-row-padding` | `var(--ps-theme-sizing-cell-pad)` |
| `--ps-density-gap` | `calc(var(--ps-theme-density) * 1.5)` |
