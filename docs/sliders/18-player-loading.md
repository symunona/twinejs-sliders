# 18 — Player loading

Player downloads art in priority order. Reader never outruns it.

Code: `format/src/runtime/sliders/` — `preload-plan.ts` (tree), `asset-loader.ts` (queue),
`preload.ts` (glue, bar, boot, nav stop), `autoplay.ts`, `preload-debug.ts`.
Tests: `__tests__/preload*.test.ts`, `asset-loader.test.ts`. Manual browser matrix: `test-sound.md`.

## Priority tree

| tier | holds |
|---|---|
| 0 | art of the passage the reader opens on (start, or restored save) |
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
- Player only takes it down (`cover.ts`). Not painted at reveal → gone. Exception: 500 ms from
  player start to decode, so an all-local story (editor Play) still shows it.
- Painted → stays 900 ms from paint, then 350 ms fade. No flash on cached art. Reduced
  motion: no fade.
- Opening scene's own `transition:` is skipped under a cover: it would fade the cover.
- Fails to load → removed, plain loading screen.
- Not in Test / Test from here. Not written when the format has no `sliders-cover` (nothing
  would take it down).
- `object-fit: cover`: a phone held upright crops the sides. Keep the subject in the middle.
- Play button low, off the subject. Progress label top LEFT: top right corner = free, for the
  language flags (`20-i18n.md`).
- Counts as used art (sync, bundle, rename, lint). Not a second copy in `SlidersAssets`
  unless a scene draws it too.
- Also the picture on the story's card in the library (`useStoryCover`).
- gslides exporter has its own page writer: calls `insertCover` from here. Keep it importable
  without the app.

## Reveal

1. Page hidden under top bar. Bar = tier 0 + urgent bytes.
2. Tier 0 settled → first stage drawn + imgs decoded (5 s cap).
3. Opening scene has `music:`/`sfx:` (incl. `from:`), or a saved place → start screen, see below.
4. Bar gone, all tiers open. Stage starts beats only now (`whenRevealed`) — a timed beat
   never runs out unseen.

## Start screen (`boot.ts`)

Up when the reader has something to say first. Hint under the buttons: Tab shows the controls
(`17-keyboard.md`); hidden without a mouse-like pointer (phone).

| why | buttons |
|---|---|
| sound on first scene, browser blocks it | Play |
| several languages, none picked yet (`20-i18n.md`) | Play, always waits |
| saved place past the opening (`saved.ts`) | Continue, Restart, always waits. Also in a story with no art |
| Home (button, Shift+R) | Continue, Restart. Still at the very start: Play |

- No reason → no start screen, so no hint either.
- **Continue after a reload** = start of the saved passage, as before: beats are not saved, and
  the passage's vars run again.
- **Restart** = state reset and first passage rendered in this page, its art first. Language
  stays. Story has JavaScript of its own → real reload, only that runs it from the top.
- Saved passage gone (exported again) → save ignored. One gone further back → dropped from the
  trail.
- **Home** (`goHome`) clears nothing, renders nothing, downloads nothing. Stage is held
  (`suspend`): move finished, timer, music, videos stop. Continue → `resume`, same beat, a
  timed beat gets its whole time again. YouTube / Drive video starts over.
- Test play: none of this.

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

- Allowed → no button, auto reveal, stages unmute without a gesture.
- Blocked → centred `▶ Play` (disabled `Loading…` until ready). Click = gesture, deck unmutes.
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
