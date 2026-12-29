# Sliders story format

The player. Chapbook 2.3.1 with a scene layer bolted on, built into
`public/story-formats/sliders-<version>/format.js`.

```sh
npm run build:format    # from the repo root
```

## Layout

- `src/runtime`, `src/twine-extensions` — Chapbook 2.3.1, vendored verbatim except for the
  edits listed below. Keeping the fork this thin is the point: a Chapbook upgrade is a
  re-copy plus those edits.
- `src/runtime/sliders` — everything Sliders adds to the player.
- `src/twine-extensions/sliders` — everything Sliders adds to the editor.
- `src/test-tools` — the beat list beside a test play (`docs/sliders/21-beat-list.md`). A script of
  its own (`testTools` in `format.js`), so published stories do not carry it.

The edits into Chapbook's own files, runtime half:

| File | Edit |
| --- | --- |
| `runtime/index.ts` | calls `initSliders()` after `initStory()` |
| `runtime/index.ts` | calls `applyStoryStartVars()` before `initStory()` — story vars when `startnode=` is not the real start |
| `runtime/index.ts` | save and story JavaScript wait for Play (`onStoryStart()`). Save goes through `restoreSaved()` — one whose passage is gone is left alone |
| `runtime/index.html` | classes on `<html>` + one style first in `<head>`: start screen black from the first paint |
| `runtime/index.html` | `<link rel="icon">`: `sliders/favicon.svg`, inlined by `vite.runtime.config.js` |
| `runtime/display/events.ts` | renders nothing while the story is held (`sliders/story-gate.ts`) |
| `runtime/state/state.ts` | saves nothing while the story is held, or the reader's save is gone before Continue. Where: `sliders/save-slot.ts`, a test play apart from the reader |
| `runtime/state/state.ts` | `purgeFromStorage()` removes the save. Chapbook's put it back |
| `runtime/story/story.ts` | `testPlay()`, out of `initStory()` |
| `runtime/actions.ts` | `restart()` leaves a note: the load after it starts by itself |
| `runtime/sound/sound-bank.ts` | adds `pauseAll()`, for the start screen. A `play()` cut off by it is no error |
| `runtime/index.css` | imports `sliders/sliders.css` |
| `runtime/template/modifiers/index.ts` | adds `sceneModifier` to the builtins |
| `runtime/template/render-parsed.ts` | filters blocks through `sceneOnlyBlocks()` |
| `runtime/template/parse.ts` | `varsSep` comes from `@sliders/scene-schema`, not a local regexp |
| `runtime/story/story.ts` | `passageNamed()` falls back to a case-insensitive match (`matchPassageName`) |
| `runtime/template/custom-elements/passage-link.ts` | a link to a passage that does not exist warns and does nothing, instead of throwing out of `go()` onto the error screen |
| `runtime/display/custom-elements/error-handler.ts` | the error message always shows; only the stack waits for `config.testing` |
| `runtime/logger/logger.ts` | `warn()` is never muted — `unmuted` is `{inserts: true}` in a production build, so warnings reached nobody |
| `runtime/backstage/` | REMOVED, with its `initBackstage()` in `runtime/index.ts` and its events in `custom-events.d.ts`. `src/test-tools` took its place. Do not re-vendor it |
| `runtime/display/custom-elements/page-transition.ts` | `startTransition()` hands the swap to `sliders/transitions.ts` — scene transitions (link / scene / story default), readiness wait for `<sliders-stage>`. Chapbook's `crossfade`/`fadeInOut` live on there as aliases |

And the editor half — these are the ones 0.2.0 shipped without:

| File | Edit |
| --- | --- |
| `twine-extensions/codemirror-mode.ts` | hands a `[scene]` block to `sceneToken()` |
| `twine-extensions/codemirror-commands.ts` | spreads in `sceneCommands` and `sceneInsertText` |
| `twine-extensions/codemirror-toolbar.ts` | puts `sceneMenu()` first in the toolbar |
| `twine-extensions/parse-references.ts` | adds `sceneLinkTargets()` to the passages found |

## Do not lose the Sliders half

**When you change anything under `format/`, check that the Sliders behaviour is still
there — especially the CodeMirror ones.** They are easy to drop and invisible when
dropped: a format missing them builds, loads and plays. The passage editor just quietly
turns back into Chapbook's, and nobody notices until an author opens a scene.

That is not hypothetical. Version 0.2.0 moved the format into this repo, re-vendored
Chapbook, and shipped `src/twine-extensions` unmodified. Every story pinned to it lost the
Scene toolbar menu, scene syntax highlighting, the Scene Help button and the story-map
arrows drawn from a scene's `links:` — for a day, in production.

What holds the line now:

- `format/sliders-markers.json` lists a string per feature that must survive into
  `format.js`. `scripts/format-guard.mjs` asserts them and **the build fails** if one is
  gone; `src/twine-extensions/__tests__/built-format.test.ts` asserts the same list
  against the committed bundle, so a stale `format.js` fails too.
- The unit tests in `src/twine-extensions/__tests__` run the mode, the toolbar and the
  commands for real.

Deleting a marker is allowed — features do get retired — but do it in the same commit as
the removal, and say why here. Never delete one to make a red build go green.

Three couplings with the editor that no test in this directory can see:

- The editor appends its **Scene Help** item to whatever toolbar menu is labelled `Scene`
  (`src/dialogs/passage-edit/story-format-toolbar.tsx`). Renaming the menu removes that
  button from the app.
- **Insert Scene** is re-pointed at the passage's real links as it lands
  (`src/dialogs/passage-edit/scene-preview/prefill-links.ts`), which finds the skeleton's
  `links:` at column 0 with its entries indented under it. Keep that shape.
- The **last-scene handoff** goes through `localStorage`, written by
  `src/dialogs/passage-edit/scene-preview/use-last-scene.ts` and read by
  `src/twine-extensions/sliders/last-scene.ts`. Both sides must agree on the keys.

## Scene semantics live in `packages/`

`@sliders/scene-schema`, `scene-core`, `scene-index`, `render-dom` and `scene-types` are
aliased straight to `../packages/*/src` by `vite.runtime.config.js` and
`vite.extensions.config.js`. The editor imports the same files, so the preview, the syntax
highlighting and the player cannot drift: a parser or renderer change reaches all of them,
and the only step is rebuilding the format.

This is why the format is in this repo at all. It used to be a separate project whose
source was not checked out anywhere, so every renderer fix had to be hand-patched into the
minified bundle — the reason old notes mention patching `bgD`/`bgIm` by hand.

## Which player is it

Bottom left in the player: `sha: <sha8>` + commit time (`sliders/version.ts`). Last commit that
touched `format/` or `packages/`. So: commit code, `npm run build:format`, commit `format.js`.
`+` after the sha = built before the commit.

A published story keeps the player it was published with. All exported decks onto the deployed one:
`npm run republish` in g-slides-to-sliders-exporter.

## Versioning

The version in `format.js` comes from `format/package.json`. Bumping it writes a NEW
directory under `public/story-formats/`; the editor's format list
(`src/store/story-formats/defaults.ts`) and the default in `src/store/prefs/defaults.ts`
both name a version explicitly, so bump those in the same commit.

Stories that pin a version no longer installed are repaired onto the newest version of the
same format (`src/store/stories/reducer/repair/repair-story.ts`). Note that semver alone
cannot do this below 1.0.0: `^0.1.0` does not admit `0.2.0`, which is why that repair falls
back to matching on the format's NAME. Without the fallback, every 0.x bump silently moved
stories onto whatever the user's default format happened to be.
