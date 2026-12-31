# 21 — Beat list beside a test play

Ctrl+Enter (or Alt+T) → stage left, the passage's beats right, top to bottom. For looking at
animations. Took the place of Chapbook's backstage (State / History / Style / Notes).

| | |
|---|---|
| Row | number · who says what · what changes · time + how it ends (`1.5s`, `1s, click`, `auto 3s`) |
| Words | read off the stages around the beat (`runBeats`), not off the YAML: "appears", "moves, turns". A text prop is named by its words. |
| Lit row | the beat on stage. List scrolls along. |
| Click a row | stage goes to just before that beat, then plays THAT beat alone. Any order, any number of times. |
| Then | waits. Click on the stage / → = on from there, as in any play. |
| `↻ Replay beat`, `R` | same beat again |
| `1× 0.5× 0.25×` | speed of beats, from the next beat or replay on |
| `▦ Grid` | measuring grid. Was in the backstage. |
| `→` on the edge | hide. Remembered (`sliders.player.beats`). Closed by default under 800px. |

## Passages, below the beats

Small picture + name, 48px high. Own scroll, at most half of the panel. Lit = being played. Click = go
there (waits for its art).

| | |
|---|---|
| Top | where the STORY starts, also on "Test from here" |
| Straight down | main way: the exit a stage click takes (`linkList: {show: never}`), else the only exit, else the one with the most passages behind it |
| Indented | side way (HELP), under the first passage that leads to it. Main way goes on below |
| Grey, last | no link leads there |
| Picture | scene after its last beat, no bubbles, no effects. Drawn when in view and its art is down: never hurries the preloader |

`if:` on links is not looked at: all ways are shown.

## What a jump restores

`<sliders-stage>.rewind(i)`: `states[i]` applied with no transitions, then
`DomRenderer.settle()`.

- Props, opacity, backdrop, fx, camera, grade: exact.
- Words: last line before the beat stays up, as in a play.
- `pose:` list `once` → last step. Loops, GIFs, motion run on.
- Sounds of skipped beats: never fired. Running ones: cut.
- Music: right tracks, right volume, position = sum of the beats since it started
  (`musicElapsed`). Takes adopted, so replaying a `restart: true` beat restarts.
- Link list: hidden again.

## Not exact

- Waits for a click count 0 s in the music position. Nobody knows how long the reader looked.
- Phase of a loop, GIF, particles, linked video: wherever it is now.
- Slow speed: stage moves, pose steps, CSS loops, bubble entrances. NOT animated files,
  particles, video, sound.
- Story variables: a jump touches none. No beat sets any. `if:` is decided when the passage opens.
- Entrance from the `from:` scene into the opening picture is no beat. `↺ Restart` shows it.

## Published stories

Panel = own script, `testTools` in `format.js`, beside `source`. Editor puts it into the page
for `formatOptions: 'debug'` only (`src/util/test-tools.ts`). Player holds the hook
(`test-hook.ts`) and `rewind`, no panel. `built-format.test.ts` checks it stays out.

## Files

| file | holds |
|---|---|
| `format/src/test-tools/panel.ts` | the list, jumping, speed |
| `format/src/test-tools/describe-beat.ts` | beat → words; `musicElapsed` |
| `format/src/test-tools/passage-map.ts` | the passages: rows, pictures |
| `format/src/test-tools/passage-tree.ts` | their order and indent |
| `sliders/test-story.ts` | what the map asks of the player |
| `format/vite.test-tools.config.js` | its build |
| `sliders/test-hook.ts` | what stage and panel know of each other |
| `sliders/stage-element.ts` | `testInfo()`, `rewind()`, `playOne()` |
| `render-dom` | `DomRenderer.settle/setRate/jumpMusic`, `SoundDeck.jump`, `trackPosition` |
