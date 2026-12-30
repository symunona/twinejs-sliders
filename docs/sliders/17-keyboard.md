# 17 — Keyboard in the player

Read a story without a mouse. Runtime only (`format/src/runtime/sliders/`), every passage,
scene or prose.

## Keys

| key | scene running | scene over / prose |
|---|---|---|
| → | next beat | one way out → follow it. Two or more → nothing, pick first |
| ← | previous line | previous passage, opened at its **last** line |
| ↑ / ↓ | — (links still held) | move between ways out |
| Enter | — | follow the focused way out; or the only one if nothing focused |
| Tab | buttons on screen, on / off | same |
| Esc | start screen; there it is the big button, Continue or Play | same |
| Shift+R | start screen (`18-player-loading.md`) | same |
| R | test play only: replay the beat (`21-beat-list.md`) | same |

Modified arrows (ctrl/alt/cmd) untouched — browser history. Typing in an input untouched.

## Rules

- **Stop = `say` or `box`.** `set`, `fx`, `wait` are machinery. One ← = one line, not one beat.
- **→ never skips the ending.** Last line still needs one → to reveal the link list
  (same step a click does). Only then does → follow a single link.
- **→ asks the stage before the DOM** (`goOn()`, same call as the full-stage click). Way out
  drawn as no link (`linkList: {show: never}`, slide deck) still turns the page.
- **← from the first line leaves the passage.** Scene's opening stage is not a stop —
  reader never stands on it going forward.
- **Back is a snap.** Transitions re-timed to 0. No sfx replay. No auto-advance re-armed —
  reader has the wheel.
- **Back into beats re-hides the link list** (`holdLinkListAgain`). Choices are a spoiler
  again.
- **Linked video player does not keep the keys.** Click inside an iframe → focus comes back
  after 300 ms, arrows still work.
- **Held links are not reachable.** `[data-pending]` filtered out of link collection.
- **Selection is DOM focus.** No highlight state. Agrees with Tab, works for screen
  readers, survives re-render.
- **Esc = there and back.** Held down = once. Typing in a field: not taken. Real full screen (video, F11 in
  some browsers): the browser takes the first Esc. First key on a fresh page: browsers do not count Esc as
  a gesture, sound starts with the next key or click.
- **Shift+R = Home.** Start screen, nothing cleared, Restart is there. Test play the
  same. Ctrl+Shift+R left to the browser. Restart link in the footer
  or in a passage (`{restart link}`) = author's, still restarts at once.

## Buttons on screen

Tab → top right: back, forward, home, speaker (mute, only when the story has sound, `13-sound.md`),
one flag per language. Tab → gone. Esc → start screen.

- Same steps as ← and → (`steering.ts`). Grey = nowhere to go, or a choice to make first.
- On `<body>`, over the stage: moves nothing, a press is no click on the stage.
- Opens with focus on the first live button. Arrows walk the row, Enter / Space press. Focus
  comes back after a page turn. Closes → focus back to the link that had it.
- Mouse press takes no focus: → still turns pages.
- Price of taking Tab: it no longer walks the links. ↑ ↓ and Shift+Tab do. Not taken in a
  text field.
- Test play: the same row, beside the beat list. Also with the focus in the list.
- Touch only (`touch.ts`, no mouse-like pointer): no Tab, so a ⋯ button in the same corner, always
  there in play. Tap = on, tap = off. Row opens to its left. Mouse there =
  no button.

## Passage history

`trail` is the only history. Back = pop it (same as `<error-handler>`).

Nothing on the trail (Test from here) → ← goes to the ONE passage linking here
(`sole-way-in.ts`), opened at its end. Two or more ways in, or the story's start passage →
nothing.

`history.ts` leaves a note — `{passage, depth}` — for the passage landed in, so its scenes
open at the last beat instead of replaying. Note is never cleared; it stops matching
because any move changes name or depth.

## Files

| file | holds |
|---|---|
| `sliders/keyboard.ts` | the key table, focus moves. One `document` listener from `initSliders()`. |
| `sliders/steering.ts` | forward / back, link collection. Keys and buttons share it. |
| `sliders/controls.ts` | the buttons on screen. |
| `sliders/history.ts` | trail pop + the resume-at-end note. |
| `sliders/sole-way-in.ts` | the one passage that leads here, for ← on an empty trail. |
| `sliders/beat-steps.ts` | pure stop math (`stopIndices`, `currentStop`, `previousStop`, `lastStop`). |
| `sliders/stage-element.ts` | `canAdvance()`, `advance()`, `stepBack()`, `goOn()`, `showStop()`. |

Keyboard finds a stage by method names, not by class — an un-upgraded
`<sliders-stage>` falls through to links.

## Not covered

- Editor preview player (`packages/scene-edit`) has its own player. Mouse only still.
- No unit test mounts a real stage: root `tsconfig` does not typecheck `format/src/runtime`,
  so importing `stage-element.ts` in jest drags type errors out of Chapbook files. Stop math
  and the key table are unit tested; the drawing half was verified by hand in Chrome.
