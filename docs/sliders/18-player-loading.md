# 18 — Player loading

Player downloads art in priority order. Reader never outruns it.

Code: `format/src/runtime/sliders/` — `preload-plan.ts` (tree), `asset-loader.ts` (queue),
`preload.ts` (glue, bar, boot, nav stop), `autoplay.ts`, `preload-debug.ts`.
Tests: `__tests__/preload*.test.ts`, `asset-loader.test.ts`. Manual browser matrix: `test-sound.md`.

## Priority tree

| tier | holds |
|---|---|
| 0 | art of the passage the reader opens on (start, or the saved one) |
| n | art first needed by passages n clicks away (BFS over `linksOf`: `links:`, entity `link:`, `[[…]]`) |
| last, `unreached` | passages no link reaches, then manifest art no scene names |

- Each url in exactly one tier, lowest wins. `from:` art counts for the inheriting passage.
- Per-scene art = `resolveSceneAssets` (`@sliders/story-map`), same walk as `twine-cli`.
- Conditional links (`if:`) included. Speculative is fine.

## Queue

- 6 at a time. Order: urgent (oldest wait first) → tier → plan order.
- Tiers > 0 CLOSED until reveal. First scene does not share the wire.
- `url()` from a stage = urgent, jumps queue, closed tier or not.
- Failed download → answers remote url. Late picture beats none.
- Held as object urls for the page's life.

## Cover

One picture, whole window, while the story loads. Per story, optional.

- `sliders.cover: 'asset-name'`, vars section of the start passage. Editor: Story → Defaults → Cover.
- **In the page, not in the manifest.** Player = module script, runs when the WHOLE file is
  down. Published file with base64 art: every byte. So the publisher writes `<img>` first in
  `<body>` + a `<link rel=preload>` before the script (`src/util/story-cover.ts`). Ahead of
  tier 0, paints while the rest of the file still arrives.
- Player only takes it down (`cover.ts`), after Play: 350 ms fade. Reduced motion: no fade. A load
  that is a restart: stays 900 ms from paint, no flash.
- Opening scene's own `transition:` is skipped under a cover: it would fade the cover.
- Fails to load → removed, plain loading screen.
- Not in Test / Test from here. Not written when the format has no `sliders-cover` (nothing
  would take it down).
- `object-fit: contain`, whole picture, above the buttons. Progress label top left.
- Counts as used art (sync, bundle, rename, lint). Not a second copy in `SlidersAssets`
  unless a scene draws it too.
- Also the picture on the story's card in the library (`useStoryCover`).
- gslides exporter has its own page writer: calls `insertCover` from here. Keep it importable
  without the app.

## States

    loading -> home -> playing
                ^---------'   Home (button, Esc, Shift+R)

- **loading, home: story does not run.** Not rendered: no stage, sound, timer, animation, no
  passage vars. Save not put back, story's own JavaScript not run, nothing saved
  (`story-gate.ts`). Only art and fonts load.
- Every open and reload ends on home. Sound, cover, languages, save: no matter.
- Press → save back (or reset) → story JavaScript → first render, once → drawn + imgs decoded
  (5 s cap) → screen gone, all tiers open, beats start (`whenRevealed`).
- Was before 2026-12-29: scene drawn BEHIND the screen, muted. Any key or click beside the
  button counted as the gesture → music played behind it.
- By itself, no press: only **a load that is a restart** (`{restart link}`, `↺ Restart` of the test
  bar; note in sessionStorage). Still asks when the first scene has sound and the browser blocks
  it.
- **Test / Test from here: the same**, since 2026-12-29. Its save (`save-slot.ts`) is apart from the
  reader's: sessionStorage, per start passage. Reload → Continue / Restart. New test tab → Play.
  Restart = where the test started, beat and story vars too.
- Page turn behind the screen: no view transition. One the browser drops (tab hidden, window
  resized: `InvalidStateError`) is no error. Was the error screen on reload before 2026-12-29.
- No embed / autoplay parameter. Kiosk browser that allows sound: waits for Play too.

## Start screen (`boot.ts`)

| | buttons |
|---|---|
| nothing saved, or save not past the opening | Play |
| saved place past the opening (`saved.ts`) | Continue, Restart |
| Home | Continue, Restart. Still at the very start: Play |

Esc = the first button.

- Story with sound: speaker + "Turn sounds on for the full experience". On. Press = muted, crossed out
  (`13-sound.md`).
- Under them flags (`20-i18n.md`) and hints: ← → move between slides, Tab shows the
  controls, Esc toggles this screen (`17-keyboard.md`); touch only: just the ⋯ button.
- **Bottom right: the hand** a waiting scene shows, same drawing, same beat, arrow to it: → or click
  anywhere goes on. Touch only: tap. `sliders.handCue: false` = not there.
- **Black, whitish words**, from the first paint: class `sliders-home` is in the page. Not the
  story's colours. Story stylesheet that names `.sliders-boot` / `.sliders-preload` wins.
- **With a cover**: strip at the bottom (`--sliders-boot-strip`: 176px, 72px on a low window),
  picture whole above it. Without: same row, lower part of the window.
- **Continue after a reload** = start of the saved passage, as before: beats are not saved, and
  the passage's vars run again.
- **Restart** = state reset and first passage rendered in this page, its art first. Language
  stays. From Home, story with JavaScript of its own → real reload, only that runs it from the
  top.
- Saved passage gone (exported again) → save ignored. One gone further back → dropped from the
  trail.
- **Home** (`goHome`) clears nothing, renders nothing, downloads nothing. Stage is held
  (`suspend`): move finished, timer, music, videos stop. Rest of the page too: styles that move,
  particles, embeds. Page turn landing late: held as well (`atHome`). Continue → `resume`, same
  beat, a timed beat gets its whole time again. YouTube / Drive video starts over.

### Sound

Browsers block audible autoplay until a gesture. Chrome/Edge (unless high media
engagement, PWA, `--autoplay-policy=no-user-gesture-required` kiosk), Firefox (Block
Audio default), Safari macOS/iOS. Electron, kiosk shells: allowed.

Detect, in order, every step try/catch:

| step | answers |
|---|---|
| `navigator.userActivation.hasBeenActive` | true → allowed |
| `navigator.getAutoplayPolicy('mediaelement')` | Firefox 112+ only. `allowed` → allowed, `allowed-muted`/`disallowed` → blocked |
| silent WAV through unmuted `<audio>` | resolves → allowed. `NotAllowedError`, other throw, no promise + paused, 1.5 s no answer → blocked |

Asked only where the story starts by itself (restart):

- Allowed → no button, stages unmute without a gesture.
- Blocked → Play. Click = gesture, deck unmutes.
- Sound deck still catches a late `play()` refusal (`13-sound.md`).

## Navigation stop

Click toward a passage whose art is not down:

- Every link blocked (document capture `click`), `html.sliders-nav-wait`, links dimmed.
- Clicked element: `.sliders-link-loading` spinner, `aria-busy`.
- Its art made urgent. Down (or 20 s cap) → click goes through.
- Covers Chapbook `<passage-link>` (capture + re-click) and stage links
  (`followLink` → `navigateWhenReady`).
- No plan / prose passage → no wait.

## Debugger

```js
localStorage.getItem('sliders.preload.debug')?localStorage.removeItem('sliders.preload.debug'):localStorage.setItem('sliders.preload.debug','1');location.reload()
```

- Console: `[preload] +123ms start t1 forest — …` per event.
- Panel bottom right: per asset `✓/…/·/✗ tier label size @start dur ⚡urgent-by [passages]`,
  event log under. `–` collapses.
- Events: `plan queue urgent start done fail tier-done autoplay boot-wait boot-click reveal
  open nav-wait nav-go nav-blocked`.
- Fake slow net: `localStorage.setItem('sliders.preload.delay','800')` (ms per download,
  debug on only). Makes the nav stop reachable.
- Always on: `window.slidersPreload.{loader,plan}` — `loader.events`, `loader.entries`.
