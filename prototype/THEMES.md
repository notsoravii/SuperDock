# SuperDock themes

Five looks share one set of components. Open them from Settings, Appearance.

| File | Holds |
| --- | --- |
| `themes/tokens.js` | The values of each theme, light and dark |
| `themes/engine.js` | Turns values into CSS variables, saves the choice, draws the lens and the Appearance page |
| `themes/themes.css` | The panel material, movement and the Appearance page. It never names a theme |

## How it works

- `themeVars(look)` returns CSS variables such as `--panel`, `--rim`, `--s1`, `--text` and `--accent`. The page and each gallery preview set the same variables, so a preview is the real Nook.
- The choice is kept in `localStorage` under `superdock.appearance`. `cleanLook` checks it on load, and anything invalid falls back to the default.
- Transparency has a limit. The engine assumes the worst desktop, pure white behind dark panels and pure black behind light ones, and stops where text would fall below 4.5 to 1.
- Liquid Glass bends the desktop at the rim with an SVG displacement map drawn for the panel's size. The highlight follows the pointer and nothing runs when idle.

## Fallbacks

Panels turn solid when blur is unsupported, Windows transparency is off, high contrast is on, Effects is set to Low power, or Automatic finds two cores or no graphics driver. Animations follow the Windows setting and can be reduced or turned off.

## Rules for new components

- Use the variables, never a fixed colour, and write corners as `calc(16px*var(--rk))`.
- Keep one blurred layer per panel. Do not put `backdrop-filter` on anything inside it.

## Activity colours

`HUES` in `tokens.js` holds one colour per kind of activity. Use `--h-orange` and the others for text (4.5 to 1) and `--g-orange` for rings, bars and lines (3 to 1). The engine adjusts both for every panel. Habit cards use `--d-*` (deep card) with `--b-*` (bright ink), which stay the same in every theme.

## To add a theme

Add an entry to `THEMES` in `tokens.js`. A new kind of material also needs a line in `panel` and `rim` in `engine.js`.

## For the Rust app

The values and the contrast limit carry over. The effects do not: they need Windows' own acrylic or a shader in the chosen toolkit.
