# Research Desk design system

The rules every page of the app follows. Tokens live at the top of `index.html` (`:root`); the Features
page (`reports/index.html`, built by the private pipeline's `features.py`) copies the same values.
The report pages use `reports/rd-theme.css`; the private pipeline's `theme/apply.py` runs after every
rebuild, links it and rewrites each page's old colours, fonts and corner sizes to these tokens.

## Direction

A research desk, not a startup landing page: warm paper and ink, one brass accent, numbers set like a
terminal. Colour carries meaning (up, down, caution), never decoration. No emoji in the interface, no
gradients, no glow.

## Colour

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#f7f5f0` | `#12110f` | page |
| `--card` | `#fffdf8` | `#191816` | cards, panels, menus |
| `--soft` | `#efebe2` | `#1e1d1a` | inputs, hover rows, bar tracks |
| `--line` | `#e1dbcf` | `#2c2a26` | borders and rules |
| `--ink` | `#1c1b18` | `#ece8df` | text, strong borders, focus |
| `--mute` | `#6c675d` | `#9d978b` | secondary text |
| `--acc` | `#8c5f14` | `#d9a957` | the one accent: brand dot, links, active tab, selected segment |
| `--bull` | `#1b7a45` | `#4fc489` | price up, strong trend, long |
| `--bear` | `#b3352c` | `#ef7a6f` | price down, weak trend, short |
| `--watch` | `#b45309` | `#f0a04b` | caution: fading or recovering, yellow weather |

The market strip and the pivot panel stay dark in both themes (`#0f0e0c`, `#171612`). Chart series
(pivot timeframes, indicator lines) may use extra categorical hues; the interface chrome may not.

## Type

- `--sans`: IBM Plex Sans, with IBM Plex Sans Thai for Thai. Body 15.5px / 1.55. Headings 600, tracking −0.015em, `text-wrap: balance`.
- `--mono`: IBM Plex Mono for prices, percentages, tickers and times (all tabular).
- `--serif`: Spectral, only for long-form reading (research notes) and the stock-page lead.
- Section labels: 11px, 600, uppercase, tracking 0.08em, `--mute`.

## Shape and space

- Radius scale: 2, 4, 6, 8px; 999px only for dots. Buttons and inputs 6px, cards 8px, chips 4px.
- Borders 1px `--line`; a 1px `--ink` rule under table headers; 3px coloured left edge for status cards (weather, pick).
- Content width 1240px; page padding `max(5vw, 16px)`.

## Motion (Emil Kowalski's rules)

- Easing `--ease-out: cubic-bezier(.23,1,.32,1)`; never `ease-in`, never `transition: all`.
- Press feedback `scale(.97)` in 160ms on buttons and chips.
- Menus and dialogs enter from `scale(.98)` + fade in 150–220ms with `@starting-style`; nothing animates from `scale(0)`.
- Hover styles only where a mouse exists (`@media (hover:none)` resets them).
- `prefers-reduced-motion`: colour and opacity changes only, no movement.

## Interaction and accessibility (Vercel Web Interface Guidelines, UI UX Pro Max checklist)

- Visible focus on everything (`:focus-visible` 3px `--acc` outline; the search box gets a soft ring).
- Skip link to the content; toasts are `role="status"`.
- Touch targets at least 44px on touch screens; `touch-action: manipulation`.
- Links navigate, buttons act (no `href="#"` buttons).
- Placeholders and loading text end with "…".
- `theme-color` matches the page in light and dark.
- Every data view has loading, empty and error text.

## Components

Header (logo mark, search, plain nav), market strip, chips, tool row, weather card, clock card, market
table, signal cards, indicator toggles, pivot panel, what-moves bars, dialogs, toast. See `index.html`
for each one's CSS; class names start with the component (`.mk-`, `.wx-`, `.drv-`, `.pv-`).
