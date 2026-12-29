# Traps — things this codebase does that bite twice

`hits` = times it actually cost a debugging session (counted from the 2026-08..09 log,
`docs/sliders/archive/2026-log.md`). Bump the count when one bites you again.

## React / DOM

| hits | Trap | Answer |
|---|---|---|
| 3 | React 16 bubbles a **portal's** events up the React TREE, not the DOM tree. A menu in `document.body` still reaches the stage's `pointerdown`. | Guard by selector, never by DOM ancestry. `OWN_PRESS_SELECTOR` in `stage-editor-overlay.tsx`. |
| 3 | A press on the editor's own chrome hit-tests through to empty ground, clears the selection that chrome belongs to, and unmounts it before the click lands. | Add the new chrome to `OWN_PRESS_SELECTOR`. Symptom: "the button only works sometimes". |
| 3 | z-index collapse. `transform` and `position: fixed` each open a stacking context, so a child's `z-index: 2000` only sorts against its siblings and the whole subtree paints at ~0. | Portal to body with a real z-index, or `isolation: isolate` on the container. Raising numbers does not work. |
| 2 | Renderer counts z to 50, editor chrome counts to 7, in one stacking context. | `isolation: isolate; z-index: 0` on the renderer's host. The two scales are not comparable. |
| 1 | A layout effect that writes the state that re-renders what it measures → "Maximum update depth exceeded". `t()` from `useTranslation` is not identity-stable. | Bail when nothing changed (`sameMetrics`). |
| 2 | Flex item will not shrink past its content; ellipsis silently does nothing. | `min-width: 0` on the item that may truncate. |
| 1 | Two elements parked edge to edge paint a hairline of whatever is behind them. Each antialiases its own edge over the background, and a stage box is a fraction of a device pixel wide (`computeStageBox` divides by an aspect ratio, `relayout` writes the fraction out), so neither covers the column they share. `scroll_infinite_*` bled 37% of the stage colour down the middle of every backdrop. | Overlap by a WHOLE pixel, and shorten the travel by the same pixel so the lap still hands off. Half a pixel is not enough: `will-change: transform` makes each copy its own layer, rasterized at integer bounds and sampled at a fractional offset, so its edge is soft for about a device pixel. |
| 1 | `<label>` wrapping a number box AND a range gives its name to the FIRST labelable child only. | e2e must target the `spinbutton`, not the slider. |
| 1 | A parent's ref attaches AFTER its children's layout effects run — first measure sees null. | One-tick `mounted` state. |
| 1 | `display: none` and `visibility: hidden` give a subtree NO LAYOUT, so anything that rasterises it draws nothing. An offscreen render host that is "hidden" produces a blank PNG and the model describes it confidently. | Park it at `left: -20000px`, which keeps the box measurable. `voice-screenshot-host`. |
| 1 | Size by `width`/`height` + place by `transform` in one transition = two threads. Busy page: sprite slides off its origin, jumps back (E26 s1, 25 px). | One `scale()` about the origin, box stands still. `startZoom` in `dom-renderer.ts`. |
| 1 | `el.animate({transform})` on an element whose `transform` is in a CSS transition stops that transition: the position jumps to its end, even with `composite: 'add'`. The angle still measures right. | Animate another element (`.sliders-entity-art`) or the separate `rotate` / `scale` / `translate` property. |

## Tests

| hits | Trap | Answer |
|---|---|---|
| 4 | jsdom has no `ResizeObserver`, `CSS.supports`, `document.elementsFromPoint`. | Guard the observer; stub the rest per test. |
| 2 | i18n is not initialised under jest, so `t()` returns its own KEY. | Find controls structurally; assert on keys. Never `t()` a keyword the author typed. |
| 1 | `src/__mocks__/react-i18next.ts` hands back a FRESH `t` every call. A component memoising on `t` re-runs forever — `<PromptButton>` re-validates and sets state on each new identity. Worker climbed to 2 GB and was OOM-killed twice, ~250 s each. Reads as a slow test, is an infinite render. | Mock `react-i18next` locally with a STABLE `t`, as the real hook does. Suspect it when one suite eats the box. |
| 1 | React 16 derives `onPointerEnter/Leave` from the pointerover/out pair. | Fire `pointerOver`/`pointerOut`; a dispatched `pointerenter` does not bubble. |
| 1 | `clientWidth` lives on Element, not HTMLElement — nothing to restore after shadowing. | `delete` the shadow. |
| 1 | `codemirror` resolves to a build whose default export is not the constructor. | Drive `mode()` over a hand-made `StringStream`. |
| 1 | Headless CodeMirror `Doc` fires `change`/`cursorActivity` on a ZERO TIMEOUT (no editor = no operation). One module-level queue: `jest.clearAllTimers()` with it pending leaves the queue set forever, every later test's Doc events silently never fire. | Fake timers: `advanceTimersByTime(0)` to deliver; teardown `runOnlyPendingTimers()` BEFORE clearing. Global mock carries the real `Doc`. |
| 2 | `marqueeable-passage-map.test.tsx` marquee tests are FLAKY, rate rising with box load — clean 6/6 alone on an idle box, ~1 in 3 on a busy one, and two different assertions have failed. Seen on three branches including ones that share no commits, so not yours. | Re-run the one file before believing it. `uptime` first: another agent's jest is usually the reason. |
| 1 | `jest-canvas-mock` is loaded globally, so `getContext('2d')` works and every drawing call is a no-op — `getImageData` returns a BLANK `ImageData` whatever was drawn. A rasteriser tested against it passes while drawing nothing. | Nothing that composites pixels is provable under jest. Test the geometry, stub a real scanline context for the raster, and verify the pixels in a browser. |
| 2 | `pgrep -af 'bin/jest'` matches a peer's `while pgrep -f 'bin/jest'` waiter loop — and Claude Code's own bash wrapper, whose command line holds the pattern. False positive, agent waits forever for itself. `node.*bin/jest` still matches the wrapper. | `pgrep -af '[b]in/jest'`. |
| 1 | `IconButton`'s accessible name is `tooltipLabel` unless `iconOnly` — so a button with a visible label AND a tooltip answers to the HINT key, not the label key. `getByRole(…, {name})` finds nothing. | Query by the hint key, or pass `iconOnly`. |
| 1 | A non-`editable` `AdjustSlider` puts the value readout inside its `<label>`, so the computed name is `label + current number` and never matches. | Find the `.adjust-slider` row by its label text, then its `input[type="range"]`. |
| 1 | `resetMocks: true` in `jest.config.js` strips a mock's IMPLEMENTATION before every test, not just its calls. A `jest.fn(() => stub)` used as a constructor in a `jest.mock` factory hands back an empty object from test one — "renderer.mount is not a function", pointing into the component. | Plain `function` in the factory, and re-arm any `mockResolvedValue` in `beforeEach`. |
| 1 | An i18n key that does not exist does NOT throw — i18next hands back the key, so an undo button reads "Undo undoChange.editPassage" and every test still passes. Three wrong keys shipped through a green suite and a clean build. | Check a new `t()` key against `public/locales/en-US.json`. Only the browser tells you. |
| 1 | A jest pattern matches the whole PATH, worktree folder included: `jest spin` in `…-wt-spin` runs the full suite. | `--runTestsByPath` with files. |

## agent-browser / manual verification

| hits | Trap | Answer |
|---|---|---|
| 2 | `open` with the same URL and a different HASH does not reload. | `location.reload()`. |
| 2 | Chapbook persists story state per story in localStorage (`chapbook-<name>-<ifid>`) — a reload RESUMES mid-story and every sample reads the final pose. | Clear the key before measuring. |
| 2 | A real file drag is not scriptable. A synthetic `DragEvent` exercises React's handler but NOT the browser default (which navigates the tab to `file://…`). | CDP `Input.dispatchDragEvent` for the default; synthetic event for the handler. |
| 1 | `click --at` does not reach this app's pointer handlers. | Dispatch `PointerEvent`s at `elementFromPoint`. |
| 1 | Snapshot refs go stale after a re-snapshot and silently point at a different control. | Query by `aria-label`. |
| 1 | Inline `transitionDuration` is rewritten to `0s` ~300ms after an apply, while the CSS transition keeps running. | Measure the transform matrix and look for the peak, not the inline style. |
| 1 | Player links are `<passage-link>` elements, not `<a>`. | — |
| 1 | `data-sfx-count` in HTML is `dataset.sfxCount` in JS. A lowercase lookup reads undefined. | — |

## Shared working tree

| hits | Trap | Answer |
|---|---|---|
| 2 | `git add <path>` takes the WHOLE file, including a peer's half-written lines. | `git diff --cached` before every commit. For a shared file: `git diff -U0`, drop foreign hunks, `git apply --cached --unidiff-zero`. `-U3` is too coarse. |
| 1 | The git INDEX is shared too — a peer may have things staged. | Private index: `GIT_INDEX_FILE=… git read-tree HEAD`, add own paths, `write-tree` + `commit-tree` + `update-ref`. |
| 2 | Deploy and `build:format` build the WORKING TREE, so they ship a peer's half-finished code — or just fail on it (rollup: "X is not exported by Y" when X plainly is). | Build from a clean `git worktree` at the pushed head. A bare re-run often passes, which is the tell. |
| 1 | `npx prettier --write` on a file you did not create reflows ~53 never-formatted src files and buries your diff. | Re-apply edits by hand. |
| 1 | Worktree `node_modules` SYMLINK is untracked, not ignored — `.gitignore`'s `node_modules/` matches a directory only. A symlinked `packages/*/node_modules` lands in the deploy fingerprint: `sha1sum: …: Is a directory`, deploy stops. | Symlink the root `node_modules` only — `packages/*` needs none. `format/` is the exception: it has its OWN `package.json`, and `build:format` dies without `format/node_modules` (`Cannot find package 'postcss-url'`). Symlink it for the build, delete it before deploying. |
| 1 | `git commit -- <paths>` commits the WORKING TREE at those paths and ignores the index — so the `git apply --cached` hunk split above is silently thrown away and the peer lines you unpicked go in anyway. | `git commit` with no pathspec once the index is right. Pathspec only when the index is untouched. |

## Misc

| hits | Trap | Answer |
|---|---|---|
| 6 | Scene Help `KeyHelp` tripwire fires and the build goes red. | Working as designed. Document the key. |
| 1 | Editing any `.css` under `src/` makes vite-plugin-checker lint it as JS → full-screen "Parsing error", blank app. | Restart the dev server. |
| 1 | `npm run lint` and the build checker both run `eslint src` — `packages/` is NOT linted. Running eslint on a package by hand reports "errors" the build never sees. | Do not "fix" a package file over a rule nothing enforces there. |
| 1 | `npx vite` after a branch switch loads React twice ("Invalid hook call"), app renders blank. | `rm -rf node_modules/.vite`. |
| 3 | Files with a literal NUL are BINARY to git AND to grep — `use-scene-parse.ts`, `src/util/sliders-bundle/apply-bundle.ts`, `packages/render-dom/src/dialogue.ts`. Not a corruption, a join delimiter. | Leave the file. Search it with `grep -a`. |
| 2 | `grep` in a NUL file prints NOTHING — no "binary file matches", no error, exit 1. Reads as "symbol not here" and sends you looking in the wrong place. | `grep -a`. Suspect it when a symbol you can see in the file will not match. |
| 1 | `createPassage` in the REDUCER mints the id when `props.id` is absent, so the id is not on the action you dispatched. Reading it back gives `undefined`, and an `updatePassage` on `undefined` THROWS inside the reducer — through the error boundary, whole story route gone. | Mint the uuid at the call site and pass it in `props`. One dispatch, not create-then-update. |
| 1 | The undoable `dispatch` is memoised on the STORIES STATE, and it computes each change's reverse action against the state it closed over. Anything holding a dispatch across renders undoes against a story that no longer exists: create a passage, write to it, `reverseAction` throws on a passage its snapshot never saw. | Keep `dispatch` in a ref and call `dispatchRef.current(...)`. Hits anything long-lived — `use-voice-tool-env.ts`. |
| 1 | `setBeatKey` promoting a one-line dialogue beat while setting that line's OWN key wrote `{say: "a", say: "b"}` — duplicate key, YAML error, reads back as whichever the parser kept. The visual editor only ever sets `at`/`pose`/`dur`, so it never hit this. | Fixed in `promoteScalarBeat`. Any new caller of a scene-edit writer should ask what it does to the SHORT form. |
| 3 | Right after deploy, a browser asked for the new `assets/index-*.js` before the custom domain had it. Pages answered with the SPA fallback (`index.html`), and the edge CACHED that as the JS: `cf-cache-status: HIT`, `immutable`, 1 year. Only requests with an `Origin` header (module scripts send one) get the bad copy. curl without it gets JS, so a curl check passes while the app is a blank page ("Expected a JavaScript module script… text/html"). The token in `~/.config/cloudflare.env` cannot purge. | The check itself poisons it when sent too early (2026-12-22). First poll WITHOUT `Origin` and with `?probe=N` until `application/javascript`, wait 5 s, only then check `curl -s -o /dev/null -w '%{content_type}' -H 'Origin: https://twine-ig.tmpx.space' …/assets/<hash>.js` before opening a browser. One good probe is not enough (2026-12-25): edges differ, want 8 in a row, then 15 s. Use the path from `dist/web/index.html`. Already poisoned: `npm run deploy-cloudflare rebuild` (new build stamp → new hash). 2026-10-15. |
| 1 | **Copy Public URL** clicked seconds after a check out in a fresh browser: library not synced yet, page goes out with no `SlidersAssets` = every picture a placeholder. No error. 2026-12-23. | Wait for the first `GET /lib/changes` to finish, then publish. Check: the page has a `SlidersAssets` passage. |
| 1 | `eslint-disable-next-line <rule>` for a rule this repo does not configure (`react-hooks/exhaustive-deps`) is an ERROR, not a no-op. `build:web` prints it mid-log between vite's own chunk lines and exits non-zero, so the deploy stops BEFORE the upload and the tail of the log still reads like a clean build. | Only disable rules `.eslintrc.json` actually loads. Read the deploy log for `Deployed. Live at:` -- its absence is the only signal. |
| 1 | A `from:` walk guarded by a `Set<Scene>` never ends: lookups parse a FRESH scene per call, so a scene inheriting from itself is never "seen". 100% CPU + ~10 MB/s on the story list, whole app frozen (2026-12-22). | Guard by passage name. Test with a lookup that re-parses, not one that returns a constant. |
