# Design rules

Read this before building or changing UI.

## Surfaces

- **Everything has square corners (`--radius: 0px` in `src/styles.css`), including
  thin color lines, bars and status labels. Only what stands for a point is
  round: pins, the GPS dot, color dots and color choices, spinners. Never use
  `rounded-full` for anything else.** `tests/corners.test.ts` lists every round
  shape with its reason.
  Why: campaigns are paper posters. The dashboard draws them as boxes with square
  corners, and everything else in the app follows, so the dashboard and the map
  look like one app. Color choices stand for pins.
  <!-- 2026-12-30: "The dashboard is more edged while the map is more rounded" / "the colored lines in the menu are still rounded" -->

- **Controls on the map, side panels and dialogs are calm white sheets:
  `bg-background shadow-md`, `font-bold` at most, titles up to `text-xl`. Never
  give them thick borders or fill the controls on the map with black.** The
  dashboard is exempt: its posters and headings keep `border-4` and
  `font-extrabold`. So is the border of the dialog for creating and editing
  a campaign, which previews the poster on the dashboard.
  Why: the heavier version was "too brutalism".
  <!-- 2026-12-30: "For me it's a bit too brutalism. Please reduce it" / "this is better" -->

## Color

- **On the map, the campaign's color (`bg-primary`) marks only the title bar and
  what is switched on. "Plakat hängen" and the color button have the selected
  color of the posters or drawings. All other controls stay white.**
  Why: with color on every control, nothing stands out and the map disappears
  behind it.
  <!-- 2026-12-30: "For me it's a bit too brutalism. Please reduce it" / "this is better" -->

- **Shared looks are tokens or an `@utility` in `src/styles.css`, never class
  names in a `.ts` file. Colors that are only known at runtime set `--primary`
  through `getPrimaryStyle` in `src/colors.tsx`.**
  Why: styling stays in one place, and normal components pick it up by
  themselves.
  <!-- 2026-12-30: "instead of map-chrome.ts should we put this in the style.css for tailwind?" -->

## Interaction

- **The icon of a button always says what the button does. The current value is
  only an addition and never replaces the icon.** Example: the color button is a
  palette icon on a button filled with the selected color, not just a dot in that
  color.
  Why: a plain dot "doesn't really tell what it is".
  <!-- 2026-12-30: "Now the circle doesn't really tell what it is" / "keep Poster with Palette" / "color the entire button not only the line below" -->
