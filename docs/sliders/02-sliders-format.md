# 02 — Sliders (the Chapbook fork)

Fork of **Chapbook 2.3.1**. MIT. Public GitHub. **No upstream PR** (D13).
Adds one modifier: `[scene]`. Everything else is Chapbook.

## Passage shape

```
mood: tense
seen_mira: true
--
[scene]
bg: tavern/night
cast:
  mira: {at: -0.4, pose: arms-crossed}
beats:
  - mira: "You shouldn't have come back."

[note]
Director: she should feel cornered. Not rendered.
```

- Chapbook's vars section (`--`) stays as-is. Flat JS `key: value`. Don't put scene data there.
- `[scene]` is our modifier. `processRaw` hands us the block verbatim, before Markdown.
- `[note]` is Chapbook's existing comment modifier = the director's-notes slot, free.

## How the player draws it (D16)

**A passage with a `[scene]` in it IS the scene.** Both halves are the default:

| | |
|---|---|
| Full screen | The stage fills the viewport, the way the editor's preview does in full screen (D12). `#page`'s column, margin, header and footer step aside; the scene's `links:` overlay the bottom. |
| Scene only | Everything outside the YAML is dropped before render: prose, `[note]`, `[continued]`, any other modifier. The vars section still runs — it sets state, it doesn't draw. |

Consequence worth stating out loud: **every way out of a scene passage must be in
its `links:`.** A `[[link]]` written under the block is not drawn.

### The link list under the stage

The `links:` map is drawn a second time, as a list the reader clicks.

**Where** it draws is the scene's call. No `linkList:` block — the case this section
describes — and it is ordinary Chapbook links under the stage (over the bottom of it in
full screen). A `linkList:` block and the stage draws it inside the stage box instead; see
**`linkList:`** under Links (D3).

**Whether** it draws is `show:`, and its default `auto` is the rule below: **only when the
beats offer the reader nothing to click.**

| The beats hold | List, under `auto` |
|---|---|
| nothing clickable | drawn |
| a `[[…]]` in a `say:`/`box:` line | not drawn |
| a `link:` on an entity, set by a beat | not drawn |
| only a dead link — a `[[name]]` no `links:` entry claims, or a `link:` whose entry lost its `if:` | drawn |
| a `link:` declared in `cast:`/`props:` but never in a beat | drawn |

Why: the list would show the same two choices twice, and show them from beat 1 — the
answer visible before the line that asks the question. A scene with no clickable beats
still needs it, or there is no way out at all.

The rule is `beatsOfferLinks` in `@sliders/scene-schema`, asked after `if:` filtering.
`linkList: {show: always}` / `{show: never}` skip the question outright — see `show:`
precedence under Links (D3).

#### When it appears

**Scene has beats → list appears only once the beats are done.** Not from beat 1.

| Scene | List |
|---|---|
| no beats | drawn at once, as before |
| beats, still running | held back |
| beats, last one on screen | still held back |
| beats done — reader clicked past the last one | revealed, 320ms fade |

The last beat always waits for the reader (never auto-advances). That click used to do
nothing but clear the `▸` marker; now it ends the scene and brings the list up. So the
final line is read before the choices exist.

Nothing moves on without a click (last beat, `autoAdvance: 0`, stepped back) →
`data-waiting="click"`. Timer still
running → `data-waiting="beat"`, the `▸`.

Hand cue, bottom right, half see-through, fades in: scene waits for a click, mid-scene or at the end,
and the move on screen is over. Not while a timer runs, not on a dead end (beats done, no link). Slide decks too.
Beats gently while shown, 1.8 s like `pulse:`. Reduced motion: stands still.
`sliders.handCue: false` (story var) = no hand. Old `sliders.clickCue` not read any more.

Cursor: arrow over the stage, hand only over links (entity `link:`, bubble, list, buttons). A click
anywhere still goes on.

`sliders.showLinks: true` decides **whether**, not **when** — a forced list is still held
until the beats are done. Same spoiler either way, and a second variable for a case nobody
asked for is worse than the rule. A story that truly wants a way out visible from beat 1
writes those links in the passage, outside the `[scene]` block, with
`sliders.sceneOnly: false`. `sliders.showLinks: false` never draws the list at all, so
timing does not apply.

#### Full-stage click

**Beats done + exactly ONE way out → a click anywhere on the stage follows it.** Like a
slide deck. Ways out = `links:` entries (after `if:`) + entity `link:`s on the final stage,
counted by target passage. Two or more = a choice, the stage does nothing — unless
`linkList: {show: never}` leaves one `links:` entry that no entity and no bubble uses: it is
drawn nowhere, so it is the way ON, and the click takes it. `links: {next: Slide 09}` +
`help: {link: Slide 13}` = a slide with a HELP button that still turns on a click.
Not while the last beat still moves (that click snaps it first). Not on a link, a bubble
`<a>` or a video with `controls`. Rule: `sole-way-out.ts`.

So a deck slide needs no click-catcher sprite:

```yaml
links: {next: Slide 04}
linkList: {show: never}
beats:
  - logo: {opacity: 1, dur: 1}
  - box: ""                        # mid-slide click wait, draws nothing
  - logo: {scale: 0, dur: 0.5}
```

`linkList: {show: always}` is the same deal: whether, not when. The hold is about the beats
being read, not about where the list sits, so a list drawn inside the stage box waits too.

The hold is **script**, not CSS alone: `<sliders-stage>` finds its own fork (the element's
paragraph's next sibling — `~` would grab the wrong one when a passage holds several
scenes) and puts `sliders-fork` + `data-pending` on it. Nothing else writes those. So a
browser that never upgrades the custom element, or a scene whose payload fails to decode,
draws the list immediately — a reader stranded in a scene is worse than a spoiled choice.
`visibility`, not `display`: the list keeps its space, so the reveal moves nothing.

`src/runtime/sliders/link-list.ts`, held in `connectedCallback`, released where `play()`
runs out of beats.

Variables, so a passage or a story can opt out:

```
sliders.sceneOnly: false     # draw the text around the scene too
sliders.fullScreen: false    # stage stays a 16:9 box inside the page
sliders.showLinks: true      # always draw the list, clickable beats or not (still after the beats)
sliders.showLinks: false     # never draw it
sliders.cover: 'dock-night'  # picture shown while the player loads, see 18-player-loading.md
sliders.languages: 'ko'      # translations of this story, see 20-i18n.md
```

A passage with no `[scene]` in it is untouched — still an ordinary Chapbook passage.

Where it lives in the fork: `src/runtime/sliders/cinema.ts` (the block filter and the
`sliders-cinema` body class) and `cinema.css`. The filter runs in `renderParsed`, after
vars are dispatched, so a passage can turn it off in its own vars section.

## The one design rule

**Declarative snapshot, not commands.**

- ❌ `show mira; move mira left; hide joren` — behaves differently depending on what ran
  before. Not copy-pasteable.
- ✅ The block states the **complete stage**. Engine **diffs** against the previous stage and
  derives transitions.

Paste a block anywhere → identical stage. React-vs-jQuery, applied to a stage.

## Scene YAML

```yaml
[scene]
from: ~                       # optional. See "Reuse" below.
bg: tavern/night              # asset id, never a path. Omit it = no backdrop.
camera: {at: [0, 0], zoom: 1} # optional. The 3D hook lives here.

cast:
  mira:  {at: -0.4, pose: arms-crossed}
  joren: {at: 0.35, pose: idle, flip: true, layer: back}

props:
  candle: {at: [0.1, -0.2], layer: front}
  table:  {at: 0}

fx: [rain@0.6]

beats:
  - mira: "You shouldn't have come back."
  - joren: "And yet."
  - mira: {pose: angry, at: -0.25, say: "Get out."}
  - wait: 0.5
  - mark: tense
  - box: "The candle gutters."
  - mira: "Will you [[stay]] or [[go]]?"

links:
  stay: {to: Tavern Fight, if: has_weapon, icon: sword}
  go:   {to: Street, transition: fade}
```

### Top-level keys

| Key | Type | Notes |
|---|---|---|
| `from` | ref | inherit a state, from a passage name. Flips merge semantics — see Reuse. |
| `bg` | asset id or map | backdrop. Not a layer. Absent = none (snapshot) / inherited (patch). `~` = none. Map form adds motion. |
| `camera` | map | optional. `{at, zoom}`. |
| `cast` | map of id → entity | characters |
| `props` | map of id → entity | objects |
| `fx` | seq | `name@amount` or `{id, …}` |
| `music` | sound name, map, or `~` | what plays. Single track or keyed parallel tracks. NOT inherited from the previous passage. See Music. |
| `beats` | seq | the timeline |
| `links` | map of name → props | link targets + props |
| `linkList` | map | where the link list draws, and what its entries inherit. Absent = Chapbook links under the stage. |
| `transition` | word(s) or map | how THIS scene arrives. See Scene transitions. NOT inherited through `from:`. |

#### No name of its own

A scene has no `id:`. **Its passage name is its address** — `from:`, the scene index, voice
tools, `twine-cli`. `id:` removed 2026-09-24, no back-compat: now an unknown key (warning,
dropped). It no longer stands in for `bg:` — write the backdrop.

#### Unknown keys

| Rule | |
|---|---|
| Where | every level: top, entity, link, bubble, box, `bg`/sound/`fx`/`ease` maps, `linkList`, `camera`, step, beat. |
| Finding | ONE: code `unknown-key`, severity **warning**, never error. `Unknown key '<k>'.` + did-you-mean hint/fix when close. |
| Effect | key dropped. Scene still parses and plays. |

#### A backdrop that moves

```yaml
bg: {id: cellar, fx: parallax_left, speed: 20}
```

| Key | Meaning |
|---|---|
| `id` | the art, same as the scalar form. `~` = no backdrop. |
| `fx` | motion token. `parallax_left/right/up/down`, `scroll_infinite_left/right/up/down`, `earthquake`, `circling` — or any token your story stylesheet paints. |
| `speed` | seconds one cycle takes. Optional: each preset carries its own pace, since a drift is 24s and a shudder half of one. |

- The motion is spelled `fx:`, NOT `sfx:` — `sfx:` is a sound everywhere else in a scene.
  Writing it here is an `unknown-key` warning with a hint, not a typo fix.
- Motion is read off `bg`, never off its own absence: a scene naming a backdrop states its
  motion in full, so `bg: cellar` under an inherited parallax STOPS it. No `bg:` at all
  asked for nothing, so it leaves an inherited motion alone.
- Unknown tokens are legal. The renderer writes `data-bg-fx` on the backdrop and the stage
  root and stops there, the way `bubble: {as: …}` already works.

**parallax vs scroll_infinite.** A parallax DRIFTS inside the frame: the picture is
oversized by 8% and slides back and forth, so nothing ever leaves. A `scroll_infinite`
LOOPS the picture: it travels a whole frame and starts over, which is the endless-walk
backdrop. The renderer draws a second copy one frame ahead for those four, because an
`<img>` cannot tile — so the restart is invisible, but only if the ART ITSELF tiles. A
backdrop whose left and right edges do not match will show that mismatch once per lap; that
is the picture, not the motion. The asset editor's **Seamless** tool folds those two edges
into one, sideways or up and down — see [16-seamless-loop.md](16-seamless-loop.md).

#### A beat can cut the backdrop

```yaml
beats:
  - mira: "Down here."
  - bg: {id: cellar, fx: earthquake}   # a beat of its own
  - mira: {say: "Not any more.", bg: street}   # or riding on a line
  - bg: ~                              # take it away
```

`bg:` sits on the beat BASE, next to `dur:` and `sfx:`, so it rides on a line, on a stage
move or on a beat of its own. It is stage STATE, not an event like `sfx:` — every later
beat keeps the new backdrop, and the scrubber stepping back shows the old one. Not accepted
inside `cast:`/`props:`/`entities:`: a backdrop belongs to the stage, not to whoever is
standing on it. The three scalar commands (`wait`, `fx`, `mark`) have no body map, so they
cannot carry one.

### Music — `music:`

```yaml
music: rain                    # track 'main', loop: true, volume 1
music: rain@0.4                # same, volume 0.4
music: {id: rain, volume: 0.4, loop: false, fade: 3s, start: 2s, restart: true}
music: ~                       # everything stops
music:                         # keyed = parallel tracks
  mellow: {id: strings, volume: 0.5, loop: {from: 2s, to: 14s}, fade: 2s}
  drums: drum-loop@0.3         # scalar = id@volume
  wind: {volume: 0.2}          # no id = PATCH the running 'wind'
  rain: ~                      # stop that track
  stop-other-tracks: all       # or [a, b], or one name
```

Keys (`MUSIC_KEYS`), same for the single long form and each keyed entry:

| Key | Value | Default |
|---|---|---|
| `id` | sound name | absent = patch running track of that key. None running = no-op. |
| `volume` | 0..1 | 1. `NOT amount:` (parser hints). |
| `loop` | `true` · `false` · N · `{from, to}` | single form `true`, keyed entry `false` |
| `fade` | seconds: `2s`, `500ms`, `2` | 1.5s (`MUSIC_DEFAULT_FADE`). Fade in, out, volume ramp. `0` = cut. |
| `start` | seconds | 0. Where playback begins. |
| `restart` | bool | false. `true` = start over even if same id already plays. |
| `stop-other-tracks` | `all` · `[a, b]` · `a` | — . Map level, beside the tracks. Stops tracks NOT named in this `music:`. |

| Rule | |
|---|---|
| Single vs keyed | map with `id:` = single. No `id:` but a track param (`volume`/`loop`/`fade`/`start`/`restart`) = single missing id → error. Else keyed. |
| Single form | track key `main` (`MUSIC_MAIN_TRACK`). |
| Track names | any key except `stop-other-tracks`. |
| `loop: N` | total plays, positive int. `1` = `false`. `0`/negative = error. |
| `loop: {from, to}` | `from` ≥ 0, `to` > `from`. Intro plays once, `from`..`to` repeats. No `to` = to end of file. |
| Untouched tracks | keep playing. Only named keys change, unless `stop-other-tracks`. |
| Same key + same id | keeps playing (no restart), new volume/loop/fade apply. Different id = crossfade. |
| Inheritance | `from:` patches inherit. Previous PASSAGE does not: no `music:` and no `from:` = silence. Carry happens at playback — same key + same id in the next passage plays straight through. |
| Preview | muted by default. Speaker button. Spec 13. |
| Drop | sound file on the preview stage → uploaded, scene `music: <name>` replaced/added. No menu. |

On beats, like `bg:` — state, scrubber re-derives it:

```yaml
beats:
  - music: {drums: ~}                                  # a beat of its own
  - mira: {say: "Quiet.", music: {mellow: {volume: 0.2}}}   # riding on a line
  - box: {text: "Later.", music: {id: chase, stop-other-tracks: all}}
  - music: ~                                           # all off
```

`sfx:` unchanged: one-shot, `id`/`volume` only.

### Entity keys

| Key | Meaning |
|---|---|
| `at` | position. See Coordinates. |
| `of` | another entity's id. Makes `at` relative to it. See Relative placement. |
| `scale` | uniform size multiplier. 1 = natural size. Scales about the origin, so a character keeps its feet on the floor. ≥ 0. `0` = not drawn: `scale: 0` → `scale: 1` is a zoom in. |
| `rot` | tilt, degrees CLOCKWISE, about the same origin `scale` grows about. Negative leans the other way. Absent = 0. |
| `stretch` | squeeze. `[x, y]` multipliers on top of `scale`, same origin. Absent = `[1, 1]`. Both > 0. See Squeeze. |
| `crop` | show a part of the picture: `{x, y, w, h}` in fractions of it. File stays whole. `crop: ~` clears. See Crop. |
| `group` | several pictures drawn as this one entity. See Group. |
| `motion` | the backdrop's `fx:` presets on any entity. Token or `{id, speed}`. `motion: ~` stops. See Motion. |
| `locked` | editor only. `true` = stage pointer never picks it up. Caret still selects. Player ignores. |
| `pose` | which named pose of the character (D5). A list animates: see Poses. |
| `poseLoop` | `all` (default) / `once`. How a `pose:` list ends. |
| `flip` | mirror horizontally |
| `fit` | `cover` / `contain`. Draw it as a full-bleed PLANE, not a sprite. See Planes. |
| `layer` | `back` / `mid` / `front`. Optional. |
| `z` | numeric escape hatch within a layer |
| `grade` | live colour grade on the art, bytes untouched. Map, merges per key on a beat. See Colour grade. |
| `emit` | particle emitter overrides, on an emitter asset only. Map, merges per key on a beat, `emit: ~` clears. See [19](19-particles.md). |
| `text` | words on the stage: a string, or a map. Merges per key on a beat, `text: ~` clears. See Text, below. |
| `video` | a linked video: `url` + booleans `play` `autoplay` `controls` `muted` `loop`. Merges per key on a beat, `video: ~` resets. See Video, below. |
| `if` | on stage only when the condition holds. Its beats go with it. See Conditions. |

### Text — `text:`

Words that belong to the stage, not to a speaker: a sign, a label, a title card, a log. The
entity needs no asset. It moves, fades and stacks like any prop.

```yaml
props:
  sign: {at: [0, 0.4], text: NO ENTRY}
  card: {at: [0, 0], text: {say: "EPIC 01\nRAMP IT UP", as: title}}
  log: {at: [0.5, 0], text: {say: "Fix the ==truck==", as: terminal, name: "> LOG"}}
beats:
  - sign: {text: OPEN}      # only the words change
  - sign: {text: ~}         # words gone
```

| Key | Does |
|---|---|
| `say` | the words. Same inline marks as a line |
| `as` | look: `caption` (default, no plate), `title`, `terminal`, or any speech style |
| `name` | heading, on looks that have a plate for one |
| `w` `h` | box, fractions of the stage |
| `align` `valign` `bg` `accent` `color` `font` `size` | as in `bubble:` |
| `indent` | one per line of `say`: `[mark, words]` = list item, its number at the first, words (wrapped too) at the second. A number = whole line. `~` = none. In em. `*marks*` then end with their line. |

Type is fitted to the box. `size` caps it. So a longer language gets smaller letters, not a
bigger box.

### Video — `video:`

A video is a LINK, never an asset. `video: {url}` on an entity = that entity is the video.
Not uploaded, not in the library, not preloaded, not exported.

```yaml
props:
  film: {at: [0, 0], scale: 0.5, video: {url: "https://youtu.be/…", autoplay: false}}
beats:
  - box: ""                       # wait for a click
  - film: {video: {play: true}}   # plays from this click
```

- No `ref`. Size = 1920×1080 at `scale: 1` (whole stage), origin = CENTRE. `fit: cover` = plane.
- Other aspect → letterboxed in the box.

| Key | Default | Means |
|---|---|---|
| `url` | — | http(s). Else error. `video:` with no url anywhere = warning (not under `from:`). |
| `play` | = `autoplay` | `true` plays, `false` pauses. State: later beats inherit it. |
| `autoplay` | `true` | plays as soon as drawn |
| `controls` | `false` | player's own bar. On = the video takes the pointer (a click there never advances). |
| `muted` | `false` | Browser refuses sound before a gesture → plays muted (`data-video-muted="policy"`). |
| `loop` | `false` | off = file holds the last frame, YouTube shows its end screen |

| Source | Drawn as | Notes |
|---|---|---|
| YouTube (`watch` `youtu.be` `embed` `shorts` `live`, `t=`/`start=`) | `youtube-nocookie.com` iframe, driven by postMessage | all keys work. Changing `controls`/`loop` reloads it. Not from a `file://` page. |
| Drive (`/file/d/ID/…`, `?id=`) | Drive's `/preview` iframe | NO control API. Loaded once `play` is true, then the reader presses ITS play button. `controls` `muted` `loop` ignored. Always takes the pointer; strip along the bottom lets a click through to the stage. Viewer needs access to the file. |
| anything else | `<video src>` | dead link → label with the address |

| Rule | |
|---|---|
| Editor | never plays (`setVideoPlayback(false)`): first frame / YouTube thumbnail / Drive label. Test play plays. |
| Editor banner | scene has a linked video → needs internet, dies with the source. Drive: access. File > 50 MB: size (when the server allows `HEAD`). |
| Add one | beat bar `+` → Video link… |
| Leaving | exit / passage change unloads it. |
| Story mute | `sliders.mute` mutes file + YouTube. Drive: no. |
| Code | `video-source.ts` (url → source), `video-host.ts` (player), `videoEntityIds` (skipped by asset collectors) |

### Poses — `pose:`

Vocabulary. `frame` is retired.

| term | means |
|---|---|
| **pose** | a named thing a character shows: a still, an animated file, or a list of steps. Lives in the character. |
| **step** | one timed image inside a pose, or one timed pose inside a scene's `pose:` list |

```yaml
cast:
  mira: {at: -0.4, pose: idle}             # one pose. Animates by itself if the pose does.
beats:
  - mira: {pose: [walk_1, walk_2]}          # scene list: steps, each names a pose
  - mira: {pose: [{name: wave, dur: 0.3}, {name: idle, at: 0.2}], poseLoop: once}
```

| Rule | |
|---|---|
| Scene list step | `name` + `dur` (s, default 0.1) + placement `at`/`scale`/`rot`/`flip`/`opacity`/`ease`. |
| `poseLoop` | `all` loops, `once` holds the last step. |
| Pose with steps | the character's own animation. Plays on the renderer clock whatever the beat does. `loop: false` holds the last image. |
| List step naming a stepped pose | shows that pose's FIRST image for its hold. One clock per sprite. |
| Old keys | `frame:`, `frameLoop:`, `ease: {frame: …}` NOT read. Plain `unknown-key` warning, value ignored. Write `pose:`, `poseLoop:`, `ease: {pose: …}`. |

### Rotation — `rot:`

```yaml
props:
  sign: {at: -0.4, rot: -8}          # leaning left
beats:
  - sign: {rot: 40, dur: 1}          # tips over the course of a second
```

| Rule | |
|---|---|
| Unit | degrees, clockwise. |
| Pivot | the entity's **own origin** — a character's feet, a prop's anchor. Pin that anchor in the asset editor or character editor; there is no per-scene pivot key. |
| Editor | rotate dot on the middle of the selection box's top edge. Drag to tilt, Shift snaps to 15°. Whole degrees, one undo per drag. The origin marker lights orange for the turn. |
| Absent vs `rot: 0` | the same rotation. A beat gaining `rot: 0` produces no transition. |
| With `flip` | the mirror is applied FIRST, so a positive `rot` leans the same way on screen whichever way the sprite faces. |
| Past 360 | accepted with a warning — it draws as `rot % 360`. A turn in place is `spin:`. |
| `of:` children | do not inherit it. |
| Pose steps | a step of a `pose:` list may carry its own `rot`, like `at`/`scale`/`flip`. |

### Spin — `spin:`

```yaml
props:
  portal: {at: [0, 0], scale: 0}
beats:
  - portal: {scale: 1, spin: -1, dur: 1, ease: linear}   # zooms in, one turn anticlockwise
  - portal: {spin: 2}                                    # two turns, 1s
```

| Rule | |
|---|---|
| Where | a beat body only. `unknown-key` in `cast:`/`props:`. |
| Unit | whole turns, clockwise. `-1` = anticlockwise. A part turn = error, `rot:` does that. Past 20 = warning (degrees?). `0` = none. |
| Event, not state | like `sfx`. Ends where it began, later beats inherit nothing, repeats freely. Stepping back does not replay it. |
| Time | default 1s. Entity's `dur:`/`ease:` (`ease: {spin: linear}`). Holds the beat like any animation. |
| With `at` `scale` `rot` `opacity` | all at once. The art turns, the box moves and zooms (`DomRenderer.startSpins`). |
| Pivot, `flip`, `of:` | as `rot`: own origin, same way on screen when mirrored, children do not turn. |
| Not `rot: 360` | draws no turn from rest (CSS has no `rotate()` to start from). Left alone, old stories. |
| `fit:` plane, particle emitter | not turned. Plane: warned. |
| Editor | Transform tab, "Spin (turns)", on the beat on screen. |

There is deliberately **no** `transform:` string key. Composition order is the renderer's, so
that `at`, `scale`, `rot` and `flip` each stay one number the differ can time, the beat
writer can patch and the editor can drag.

### Squeeze — `stretch:`

```yaml
props:
  tree: {at: 0.5, stretch: [1.4, 1]}   # 40% wider, same height
```

| | |
|---|---|
| Form | `[x, y]` only. Bare number = error: that is `scale:`. |
| Pivot | the origin, like `scale`. Picture fills the stretched box (`object-fit: fill`). |
| Editor | edge handles (n/e/s/w) write it, opposite edge pinned (`at` moves too). Alt = about centre. Corners still write `scale`, squeeze kept. Selection row: Reset aspect ratio. |
| Beats | inherited. Back to own shape on a beat = `stretch: [1, 1]`. Timed + eased as `scale`. |

### Crop — `crop:`

```yaml
props:
  face: {ref: robo-01, at: [0.4, 0.1], scale: 0.5, crop: {x: 0.39, y: 0.09, w: 0.2, h: 0.21}}
  half: {ref: robo-01, crop: {x: 0.5}}      # right half. w, h left out = all the rest
beats:
  - face: {crop: ~}                         # whole picture again
```

File never changes. One asset, many crops. Replace the asset = replaced in all of them.

| | |
|---|---|
| Form | map `x y w h`, the visible box, FRACTIONS of the picture from its top left. Left out: `x` `y` = 0, `w` `h` = the rest. Same shape of picture in another resolution or SVG = same crop. |
| Box | the visible part IS the entity's box. `at` = its origin, `scale` / `stretch` size it, `rot` / `flip` go about its origin. Pointer, glow, editor handles too. |
| Size | visible px = file px × `w` (`h`) × `scale` × `stretch`. |
| Origin | asset's origin fraction, taken on the visible box (0.5, 0.5 = its middle). |
| Outside | `x: -0.1` or `x + w > 1` fine: empty, see-through edge. All of it outside = warning (pixels typed?). |
| Wrong value | error, picture stays whole. |
| With | `grade`, `motion`, asset effect, poses, video, animated GIF / WebP, SVG: all cropped alike (clip on `.sliders-entity-art`). Anchors stay on their spot of the picture. |
| Not on | `fit:` plane (warned), particle emitter. SVG with `stretch`: the browser keeps the SVG's own shape, with or without crop. |
| Beats | inherited. A new `crop:` replaces the old one whole. `crop: ~` clears. Timed + eased as `scale`, glides. |
| Editor | no control yet. Handles, copy, save keep the key. Match bg samples the whole picture. |
| Not this | asset editor's Crop: bakes a new file, all uses change. |

### Group — `group:`

```yaml
props:
  quiz:
    at: [0.6, -0.4]
    link: https://hoot.tmpx.space/k/123
    group:
      logo: {ref: kahoot-logo, at: [0, 0]}
      hand: {ref: tap-hand, at: [0.1, -0.05], rot: 12}
beats:
  - quiz: {opacity: 0, dur: 1}      # both, as one picture
```

One entity, several pictures. Each stays its own asset: replace `kahoot-logo` = replaced everywhere.

| | |
|---|---|
| Picture takes | `ref` (default = its name) `at` `scale` `stretch` `crop` `rot` `flip` `opacity` `grade`. Other entity key = error. |
| Picture's `at` | offset from the group's `at`, stage units, at the group's `scale: 1`. Bare number = x, y level. |
| Paint order | as written, last on top. No `z` inside. |
| Group takes | all else: `at` `of` `scale` `stretch` `rot` `flip` `opacity` `z` `grade` `motion` `link` `highlight` `pulse` `if` `locked`. |
| Does nothing on it | `ref` `pose` `crop` `fit` `emit` `video` `text`. Warned. |
| Turns, grows about | its own `at`. Put it in the middle for a zoom in place. |
| Fade | flat: overlapping pictures never show through each other. |
| Link, glow, pointer | one, on the box round all pictures. |
| Beats | move, fade, link the group. Can't reach a picture: `group:` on a beat = error. |
| Levels | two: group > pictures. Group in a group = error. |
| `from:` | inherited. Stated again = replaced whole. |
| Not in one | characters, `text:`, videos, particle emitters. |
| `stretch` with turned pictures | approximate: each picture is squeezed along its own axes. |
| Editor | one object: select, drag, resize, turn, fade, link, copy, layers. What is in it: edit in `</>`. |

### Motion — `motion:`

```yaml
props:
  far:  {ref: hills-far,  fit: cover, z: -4, motion: {id: scroll_infinite_left, speed: 40}}
  near: {ref: hills-near, fit: cover, z: -2, motion: {id: scroll_infinite_left, speed: 8}}
```

| | |
|---|---|
| Tokens | `BG_MOTIONS` — same as `bg: {fx:}`. Unknown token → `data-motion` for a story stylesheet. |
| `speed` | seconds per cycle. > 0. Absent = preset default. |
| Drawn by | the ART (`.sliders-entity-art`), not the box. Box keeps position; editor rects unchanged. |
| `scroll_infinite_*` | travels one SPRITE width; trailing twin copy a width ahead. Plane = stage wide = parallax layer. Art must tile. |
| Plane drift | `parallax_*`, `earthquake`, `circling` oversize a plane like the backdrop. A sprite drifts at own size. |
| Beats | state, inherited. `motion: ~` stops it. |
| Demo | `docs/sliders/demos/parallax-hills.md`. |

### Colour grade — `grade:`

Tint a sprite to its backdrop per scene / per beat. Asset file never changes.

```yaml
cast:
  hero: {at: 0.3, grade: {warmth: 30, brightness: -15, saturation: -20}}
beats:
  - hero: {grade: {warmth: 60, hue: -10}}   # -> brightness -15, saturation -20 kept
  - hero: {grade: {warmth: 0}}              # resets warmth only
  - hero: {grade: ~}                        # clears all
```

| Rule | |
|---|---|
| Keys | asset editor colour sliders, same names, same maths: `brightness contrast gamma shadows highlights pop warmth tint saturation hue blur`. Source: `GRADE_KEYS` / `GRADE_RANGES`, `packages/scene-types/src/grade.ts`. |
| `map` | recolour by lightness, before all sliders: `map: {0: '#000000', 0.7: '#1965DF', 1: '#FFFFFF'}`. Stops 0..1, straight lines between, ends held. `#rgb` / `#rrggbb`, quoted. Same picture as Slides "recolour". Beat: replaced whole, `map: ~` takes it off. No editor control yet; sliders keep it. Change = cross-fade. |
| Ranges | -100..100; `gamma` 0.1..3 (rest 1); `pop` 0..100; `hue` -180..180°; `blur` 0..50 px of the art at its own size. |
| Out of range | clamped to the end, warning. |
| Unknown sub-key | warning + near-miss fix, dropped. |
| Beat / `from:` patch | MERGED per key over current grade. Absent key = inherited. |
| Reset one key | write its rest value (`warmth: 0`, `gamma: 1`). |
| Reset all | `grade: ~`. `grade: {}` = no-op, warns. |
| Stage | keys at rest dropped; all at rest = no grade. |
| Transition | own kind `grade`, 0.5 s, `linear`. `dur:` / `ease: {grade: …}` retime it. |
| Pose steps | not a step key. |
| Editor | Grade button in the selection row (single selection). Popover sliders, live on stage, writes the beat under the scrubber (else `cast:`/`props:`). Beat write = only the keys that differ from the stage before it. Reset button. Keys at rest never written. |
| Match bg | popover button. Samples backdrop under the sprite's box (`<img>` rects → `object-fit` source rect, 64 px canvas) vs the sprite's own opaque pixels (alpha ≥ 128). Suggests `brightness warmth tint saturation`, half way (`MATCH_STRENGTH` 0.5), capped ±40/60/50/50, written as the grade. Pure maths: `match-bg.ts`. Off + tooltip: no backdrop under it, or CORS-tainted backdrop. |

Render (`packages/render-dom/src/grade.ts`):

| Grade uses | Drawn as | Beat change |
|---|---|---|
| only `contrast hue saturation blur` | native CSS `contrast() hue-rotate() saturate() blur()`, all four, fixed order | CSS `filter` transition on the wrapper, smooth |
| any other key | `url(#sliders-grade-<hash>)` (+ `blur()`). SVG `feComponentTransfer` tables = `buildChannelLuts`, `feColorMatrix` = `buildColorMatrix`, `sRGB` | `url()` not interpolable → new grade snaps; a clone of the wrapper with the OLD filter fades out on top (cross-fade) |

DOM:

```html
<div class="sliders-entity">            <!-- place: transform, opacity; link glow drop-shadow -->
  <div class="sliders-entity-art">      <!-- grade: filter, inline -->
    <img>  <img class="sliders-ghost">  <div class="sliders-fx">…</div>
  </div>
  <div class="sliders-entity-art-ghost"><!-- only during an SVG grade cross-fade --></div>
</div>
```

**Grade = wrapper-level, never per `<img>`. Why:**

- The picture inside is swapped constantly: pose change, every step of a `pose:` list, animated
  file, pose cross-fade holding two imgs, future multi-layer / canvas poses. A per-img filter
  must be re-applied on every swap and drops out of ghosts. Wrapper survives all of it;
  nothing inside needs to know about the grade.
- Transitions animate one element.
- Glitch overlay is inside → graded composite, like a baked asset. No per-layer rules.
- Link glow `drop-shadow` is on the OUTER `.sliders-entity` → two elements, two filters,
  never clash; glow keeps its highlight colour. Glow keeps its own 0.18 s fade (`boxDurations`).
  Side effect: a glitch with `scanlines`/`noise` glows as its box (those layers fill it).

- One `<filter>` per distinct grade in the shared `#sliders-fx-defs`, ref-counted, removed when last holder lets go (new grade, exit, destroy).
- `blur` scaled by `--sliders-grade-px` (on the box) = CSS px per art px.
- Parity with asset editor, measured in Chromium: SVG path ±1 level. Native path matches unless an intermediate leaves gamut: CSS clamps between `hue-rotate()` and `saturate()`, the editor applies both as one matrix and clamps once (seen: contrast 30 + hue 40 + sat -50, blue 182 vs 196).

## Coordinates

| Rule | |
|---|---|
| `at: -0.4` | bare number = x only. y snaps to the layer baseline. |
| `at: [x, y]` | explicit. |
| Origin | **screen centre.** |
| x | −1 = left edge, +1 = right edge. |
| y | **UP is positive.** |
| Units | normalized, never pixels. Resolution-independent, maps to a 3D camera plane. |
| Character origin | its **feet**. `at: 0` = standing centre, not floating centre. |

## Relative placement — `of:` (D17)

`of:` names another entity. `at:` is then an **offset from it** instead of a stage position.
Move the parent and everything hanging off it comes along.

```yaml
props:
  table:  {at: -0.3}
  candle: {of: table, at: [0.1, 0.2], layer: front}   # 0.1 right of the table, 0.2 above
  plate:  {of: table, at: 0.15}
```

| Rule | |
|---|---|
| Bare `at: 0.4` on a child | x offset only, **y level with the parent**. Not the layer baseline — see below. |
| What inherits | **position only.** |
| What does NOT | `scale`, `rot`, `flip`, `pose`, `layer`, `z` — a child keeps its own. |
| Chains | allowed, any depth. `of:` edges must form a DAG. |
| Id space | `cast:` and `props:` share one, so a prop may hang off a character. |
| Unknown parent | error in a snapshot scene; ignored in a patch scene, where it may be inherited. |
| Cycle | error. At runtime the loop is broken and the entity falls back to world space. |
| `of: ~` | detach. The one key a patch scene can CLEAR — see below. |

Translation only is deliberate. It keeps resolution a vector add with no sprite metrics in
it, which is what lets it live in `scene-core` where the **differ** can see it: a child
glides when its parent moves, rather than teleporting while the parent animates. Attaching a
prop to a character's *hand* is a different feature (an anchor socket), not this one.

### ⚠️ A bare `at:` on a child is measured from ZERO, not from the floor

Everywhere else, `at: 0.4` means "x = 0.4, y at the layer baseline" — the floor. For an
`of:` child that would read *"0.4 across and 0.85 **below** my parent"*, which drops a
candle a stage-height under its table and off the screen entirely.

So on an entity that declares `of:`, a bare number is **x offset only, y level with the
parent**:

```yaml
props:
  table:  {at: -0.3}                  # y = -0.85, the floor
  candle: {of: table, at: 0.4}        # y = 0, i.e. level with the table
  candle: {of: table, at: [0.4, 0.2]} # explicit, 0.2 above it
```

One gap: if `of:` is **inherited** through `from:` and the patch writes a bare `at:`, the
parser cannot see the parent and falls back to the floor. Write an explicit pair in that
case. The editor always does.

### `of: ~`

Under `from:` an absent key means *inherited*, so omitting `of:` keeps the parent. Detaching
needs to be said out loud:

```yaml
from: Tavern Night
props:
  candle: {of: ~}      # back to world space, at whatever `at:` it inherited
```

### Where it resolves

A `Stage` holds what the author wrote — `at` local, `of` intact. Absolute coordinates are
derived at the point of drawing (`resolveStage()`), never before. That is what keeps a beat
patch and a `from:` merge operating on the author's own numbers.

## Layers (D11)

Exactly three, fixed order. Not author-definable.

```
back  →  mid  →  front        (+ ui: DOM bubbles, above all, not addressable)
bg is ONE backdrop, outside the layer stack. For a backdrop inside it, see Planes.
```

- Default for `cast` and `props`: `mid`.
- Within a layer, z derives from y. Lower on screen = nearer = drawn later.
- Override with numeric `z:`.

## Planes — `fit:`

An entity that fills the stage instead of standing on it. The in-stack backdrop.

```yaml
props:
  neon: {fit: cover, z: -2}    # animated gif, backmost
  wall: {fit: cover, z: 1}     # transparent PNG cutout, in FRONT of the cast
cast:
  mira: {at: -0.3}             # derived z in 0..1 -> behind the wall
```

`bg:` is one picture, outside the stack — it cannot have a character in front of it AND a
picture in front of them. A plane is an ordinary entity in the one z space, so any number
of them stack with the cast.

| Rule | |
|---|---|
| Values | `cover` fills the stage and crops. `contain` fits the whole picture in, letterboxed. Nothing else. |
| Where | `cast:`, `props:`, `entities:`, and a beat body — everywhere `scale:` and `z:` are. |
| Honors | `z`, `opacity`, `flip`, enter/exit fades. |
| Ignores | `at`, `of`, `scale`, `stretch`, `crop`, `rot`. **Warned, never silent.** |
| Default `z` | `-1` — same seed as `layer: back`, so a plane with no `z:` sits behind the whole derived 0..1 range. |
| Explicit `z:` | wins, either key order. So does `layer:`. |
| Ties at `-1` | broken by author order, like every other tie. |
| Re-stating `fit:` | in a beat re-seeds the default `z` too. Write `z:` beside it to keep an order. |
| `say:` on one | warned: a bubble hangs off the speaker's rect, and a plane's rect is the whole stage. Use a character, or `box:`. |
| Picture anchor | centred, not the entity origin. A plane has no feet. |
| Still an entity | a beat patches, fades and re-orders it like anything else. |

`bg:` is unchanged and still the right key for one backdrop with `fx:` motion — a plane has
no `bgFx` and no crossfade-on-swap.

Visual editor: a plane is not draggable and takes no clicks — its rect is the whole stage,
so hit-testing it would swallow every press meant for the cast. Select it from its YAML
line.

Ctrl-Space writes one. Two ways in, since a plane is the half of `props:` nobody finds by
reading the key name:

| Where | Pick | Writes |
|---|---|---|
| scene root | `props` | `props:` **and** a plane member under it, two lines |
| under `props:` | `plane {fit: cover}`, pinned above the asset names | the member line alone |

Placeholder id is selected — type over it. Narrows on `plane`, `fit` or `cover`. No `z:`:
the parser seeds `-1`, and the value worth having (art in FRONT of the cast) is the
author's call, not a guess.

No parallax. A plane does not counter-translate with the camera (yet).

## Beats

| Form | Means |
|---|---|
| `- mira: "text"` | mira speaks. Bubble at her `bubble` anchor. |
| `- mira: ""` | empty line: beat plays, no bubble. What "add beat" writes, what deleting a bubble leaves. |
| `- mira: {pose: angry, at: -0.25, say: "…"}` | mutate stage **and** speak, one beat |
| `- box: "text"` | narration box, no speaker |
| `- wait: 0.5` | pause, seconds |
| `- wait: click` | hold for the reader. The words on screen stay up (`box: ""` would clear them) |
| `- fx: thunder` | fire an effect |
| `- mark: tense` | name this state so `from:` can target it. Renders nothing. |
| `- sfx: door` | one-shot sound |
| `- bg: cellar` | cut the backdrop. See above. |
| `- music: …` | change the music from here on. See Music. |
| `- bob: {say: "…", if: x}` / `- wait: 1` + `if: x` on the next line | beat plays only when `x` holds. See Conditions. |

### Several at once

One beat = one moment. Any number of entities in it, each its own key.

```yaml
beats:
  - mira:  {at: 0.3, dur: 2}            # mira walks 2s
    joren: {at: -0.3, pose: wave}       # joren moves at the same time, default 0.3s
    sfx: door                           # beside them = the beat's
  - mira:  "Now!"                       # two speakers, two bubbles, one beat
    joren: "Now!"
  - box: "Later."                       # narration + a bubble together
    mira: "Yawn."
  - wait: 2                             # move during a wait
    joren: {at: 0}
```

| Rule | |
|---|---|
| Model | first entity = `who`/`patch`/`text`. Others = `Beat.with` (`BeatPart`). Read all via `beatParts()` / `beatLines()`. |
| Timing | `dur:`/`ease:` in an entity's body time that entity only (first entity too: `ownDur`/`ownEase`). Beside the keys = every entity without its own. `of:` child = parent's clock. Line hold = the first entity's `dur:`. |
| Beside the keys | `dur` `ease` `sfx` `bg` `music` = the beat's. Twice (also in a body) = error. |
| `id:` | beside the keys, and inside `text: {…}`: names the words for a translation. Tools write it (`20-i18n.md`). |
| Speakers | any number, never the same id twice (YAML refuses a duplicate key). |
| Kind | a speaker is moved first (`say`). `sfx`/`bg`/`music` + an entity → the entity's beat, the command rides on it. |
| `box` | may take speakers and movers. |
| `wait` / `fx` / `mark` | may take movers. A line beside one = error. |
| Two commands | `wait` + `mark` etc. = error, split. A command under a speaker (`- mira: "hi"` / `wait: 1`) = error, the speaker keeps the beat. |
| `if:` in a part body | warning: `if:` gates the whole beat — write it beside the keys. |
| Gating | entity gated out → its part dropped; the beat's first entity gated out → whole beat dropped. |
| Editor | drag on somebody else's beat JOINS it (`insertBeatPart`), no new beat. |

### Inline marks

Say and box text take chat-style marks. Bubble and box alike.

| Write | Get |
|---|---|
| `*bold*` · `**bold**` | **bold** — single `*` is BOLD, not CommonMark italic |
| `_italic_` | *italic* |
| `==highlight==` | `<mark>`, translucent yellow. `--sliders-mark-bg` restyles it. |
| `~strike~` · `~~strike~~` | ~~strike~~ |
| `\*` `\_` `\=` `\~` `\\` | the character itself |

| Rule | |
|---|---|
| Opens | after start, space or punctuation, before a non-space |
| Closes | after a non-space, before end, space or punctuation |
| So | `snake_case`, `2*3*4`, `a==b`, `x == y` stay as written |
| Unclosed | stays literal text |
| Nest | `*very _much_*` works. `*[[go]]*` — a link inside a mark stays a link. |
| Not supported | headings, lists, code, markdown links, LaTeX, HTML (shown as text) |
| YAML | a line STARTING with `*` is a YAML alias — parse error. Quote it: `- mira: "*No.*"`. `\*` is a bad escape inside `"…"`; use `'…'` or plain. |

Renderer: `packages/render-dom/src/markup.ts`. DOM nodes, never HTML strings.

### Timing — `dur:`

**A beat is the animation.** `dur:` = how long its changes take. How a beat ENDS is
derived, one rule, `beatTiming` in `scene-core/src/beat-timing.ts` — player, editor play,
strip and timing overlay all read it.

```yaml
beats:
  - mira: {at: 0.3, dur: 0.8}       # slides 0.8s, then straight on
  - mira: {at: 0}                   # untimed move: on after its 0.3s
  - mira: {pose: [walk_1, walk_2, idle], poseLoop: once}   # on when the walk ends
  - mira: {say: "Over here!"}       # auto-advance, or waits for a click
  - mira: {say: "…", dur: 2}        # bubble up, 2s, next beat
  - wait: 1.5                       # explicit hold
```

| Beat | Ends | `advance` |
|---|---|---|
| has a line, last beat | reader's click | `reader` |
| has a line, `dur:` | after max(`dur`, animation) | `timer` |
| has a line, auto-advance > 0 | after max(auto, animation) | `auto` |
| has a line, auto-advance 0 | reader's click | `reader` |
| `- wait: N` | after max(N, animation) | `timer` |
| no line, `dur:` > 0 | after max(`dur`, animation) | `timer` |
| no line | when its animation ends. Nothing moves (`mark`, `sfx`, `dur: 0`) = straight on | `anim` |

| Rule | |
|---|---|
| Animation length | longest transition of the beat, every entity. `pose:` list with `poseLoop: once` counts its steps. Music fade does not hold. |
| Click mid-move | snaps to the end (`DomRenderer.finishTransitions`). On a line: stays on the line. Else: on to the next beat. |
| Changed 2026-10-18 | untimed stage beats used to fall through in 0s, so chains ran in parallel. Now each holds its animation. Parallel = one beat, several keys (Several at once). |
| Where | inside a beat body, beside `say:`, or beside the beat's keys. `unknown-key` in `cast:`/`props:`. |
| Beats the reader | `dur:` overrides `sliders.autoAdvance`. |
| `dur: 0` | snap, straight on. Warning on a line — nobody can read it. |
| No `dur:` on | `wait` (it *is* a duration), `fx`, `mark` — error beside them. |

## Speech styles

Two keys on a say beat, and the same two inside a `box:` map:

| Form | Means |
|---|---|
| `- mira: {say: "…", as: yell}` | style token, shorthand for `bubble: {as: yell}` |
| `- mira: {say: "…", bubble: {…}}` | the long form: style, placement and geometry |
| `- box: {text: "…", as: narrator}` | narration takes the same tokens |

`bubble:` keys:

| Key | Means |
|---|---|
| `as` | style token — a DRAWN shape, a CSS preset, or your own |
| `place` | `auto` (hang off the speaker) · `top` · `bottom` · `left` · `right` · the four corners · `centre` |
| `anchor` | `speaker` (default) · `scene` — detach from the speaker: no tail, `at:` alone places it |
| `sizing` | `auto` (default, snap to the words) · `absolute` (box is `w` x `h` of the slide, TEXT is fitted to it) · `manual` (same box, text stays normal size) |
| `at` | `[x, y]`, the bubble's centre as fractions of the stage box. Beats `place`. |
| `tail` | `mouth` (character default) · `nearest` (closest edge of the speaker's box, centre if the bubble is over it) · `none` (object default) · `[x, y]` free stage point. `anchor: scene` ignores it. |
| `w` | width, fraction of the stage width. Wrap cap under `auto`, exact width under `absolute` / `manual`. |
| `h` | height, fraction of the stage height. `absolute` / `manual` only. |
| `align` | words across the box: `left` · `centre` · `right`. Unset = left (`narrator` box centres). |
| `valign` | words down the box: `top` (default) · `middle` · `bottom`. Only a fixed box (`absolute` / `manual`) has room. |
| `enter` | how the bubble arrives: `fade` (default) · `appear` · `none` · `pop` · `rise` · `drop` · `zoom`. Slide deck's: `dissolve` · `fly-left` · `fly-right` · `fly-top` · `fly-bottom` · `grow`. Once, on appear. |
| `enterDur` | enter length, seconds. Default `0.2`. `0` = instant. |
| `leave` | how the bubble goes: `none` (default) · `fade` · `fly-left` · `fly-right` · `fly-top` · `fly-bottom` · `shrink`. |
| `leaveDur` | leave length, seconds. Default `0.2`. |
| `under` | id of a prop or character drawn over the bubble, and all that is over it. A fade to black covers the words too. Unset, or not on stage = bubble over all. Goes with the camera. |
| `bg` `accent` `color` `font` `size` | one-off overrides. `bg`/`accent` are the pair a drawn shape paints with. |

### Four layers, widest first

A line's look is merged key by key down this chain, so each layer states only what it cares
about:

| Layer | Written as |
|---|---|
| story | `sliders.bubble.as`, `.font`, `.color`, `.bg`, `.accent`, `.sizing`, `.align`, `.valign`, `.enter`, `.enterDur`, … in a vars section (the editor's Story ▸ Defaults writes them into the start passage) |
| scene | `bubble: {…}` at the top of the scene |
| character | the character's own `bubble:` in the library |
| beat | `as:` / `bubble:` on the line |

### Drawn shapes

`comic`, `shard`, `impact`, `thought` are DRAWN, not styled: the renderer builds an SVG from
the bubble's size, its tail direction and the two colours, and the CSS box behind it is
turned off. They are pure functions of those numbers
(`packages/render-dom/src/bubble-shapes.ts`), so the same bubble always draws the same
outline, and the drawing may reach outside the box — a tail, an ink line, an offset slab —
without moving the text inside it.

| Name | Looks like |
|---|---|
| `comic` | fat squircle balloon, thick ink outline, straight spike |
| `shard` | jagged white panel, black edge, accent line, square in the corner, lightning-bolt tail |
| `impact` | `shard` with a big `!` over its right end |
| `comms` | radio panel: name tab, page counter. Stands at the bottom, off centre |
| `terminal` | dark panel with a heading line |
| `title` | title card |
| `thought` | scalloped cloud, a trail of shrinking puffs instead of a tail |

A shape and a CSS preset cannot be combined — one token, and a shape replaces the box.

Each brings its own font, box and place (`STYLE_DEFAULTS`). A key on the line wins.

- Name on `comms` / `terminal`: `bubble: {name: …}`, else the character's name, else the id.
- Counter on `comms` (`2/4`): counted from the run of lines by one speaker. Never typed.

Korean: each comic font names a Korean one behind it. The player fetches those only when the
story has Hangul, and waits for the fonts (max 5 s) before the first scene. No network = the
system's own Korean font.

### Comic fonts

`font:` takes either a CATALOGUE TOKEN or a raw CSS font stack.

| Token | Face |
|---|---|
| `bangers` | Bangers |
| `luckiest-guy` | Luckiest Guy |
| `bowlby-one` | Bowlby One SC |
| `comic-neue` | Comic Neue |
| `patrick-hand` | Patrick Hand |
| `gloria-hallelujah` | Gloria Hallelujah |
| `shadows-into-light` | Shadows Into Light |
| `architects-daughter` | Architects Daughter |

A token expands to a stack and the face is FETCHED, so the reader sees it whether they own
it or not. `packages/scene-types/src/bubble-fonts.ts` is the list; the editor's dropdown,
the preview and the player all read it, so a face added there reaches all three.

```yaml
bubble: {font: bangers}          # catalogue token — fetched
bubble: {font: "Georgia, serif"} # raw stack — whatever the reader owns
```

Anything that is not a token is passed to CSS untouched, which is what every story written
before the catalogue already does.

One stylesheet fetches all eight, from Google Fonts, on the first scene. Every stack ends
in `'Comic Sans MS', cursive`, so a reader offline, behind a blocked CDN, or opening the
story from a `file://` URL still gets comic lettering — just not the exact face.

### Fixed size

```yaml
bubble: {sizing: absolute, w: 0.42, h: 0.22, as: shard}
```

Every line in that scene is the same rectangle, 42% x 22% of the slide, and the type is
scaled until the words fit it. That is the opposite trade from `auto`, where the type is
fixed and the box grows. Use it when the panel is part of the composition; use `auto` when
the words are.

`sizing: manual` is the third corner: the SAME fixed rectangle, and the type stays the size
it is everywhere else in the scene. Words that do not fit are clipped — you stated the box,
so the box is what you get. It is what the scene editor writes when you drag a bubble's top
or bottom edge, carrying the width the bubble already had across:

```yaml
- mira: {say: "Fixed box, normal type.", bubble: {sizing: manual, w: 0.5, h: 0.45}}
```

| Sizing | Box | Type |
|---|---|---|
| `auto` | follows the words | normal |
| `absolute` | `w` x `h` | fitted to the box |
| `manual` | `w` x `h` | normal, clipped |

### Alignment

```yaml
- mira: {say: "Bottom right.", bubble: {sizing: manual, w: 0.4, h: 0.3, align: right, valign: bottom}}
```

`align:` = `text-align`, any box. `valign:` moves words + name down a box taller than
them; auto box is as tall as its words, so nothing to move. `centre` spelled like
`place: centre`; `center` = error with hint. Editor: Align / V-align icon rows in beat
panel, press lit icon again = back to default.

### Enter animation

```yaml
- mira: {say: "Boo!", bubble: {enter: pop, enterDur: 0.35}}
```

- Plays once, when bubble / narration box appears. Same speaker's next line keeps the
  bubble → no replay.
- CSS animation on `scale` / `translate` + opacity. Layout owns `transform`, no fight.
- Reduced motion → plain fade.
- On top of any `enter:` the bubble GLIDES into place, 0.25 s: CSS transition on
  `transform`. New bubble: from the stage's top left. Kept bubble (same speaker, next line):
  from its last place. Kept as is, old stories count on it.
- `enter: appear` = simply there. No fade, no glide, new or kept bubble. Google Slides'
  "Appear". Speaker walks while talking → bubble is at the end of the walk at once.
- `enter: none` = no fade, glide stays.
- New story in the editor: first passage starts with `sliders.bubble.enter: "appear"`.
  Player default unchanged (fade + glide), so old stories play the same.
- Every line, a story or a character: same four layers (`sliders.bubble.enter: 'appear'`).
- `dissolve`, `fly-*`, `grow` = steady, as Google Slides plays them: constant speed, no glide.
  `dissolve` = fade. `fly-left` = in FROM the left, one stage width, fading in. `grow` = from 0.
  Same speaker, other words → new bubble, enters again. Same words → stays, no replay.
- Leaving: at once, unless the bubble has `leave:`. Then it goes in `leaveDur`, constant speed,
  while the next line comes. `fly-left` = out TO the left. Also when its speaker says other words.
  Not waited for: beat's own `dur:` does that. Narration box: no `leave:`.
- Step back, jump, typing in the editor: no `leave:`, no steady `enter:`.
- A passage transition fades / pushes the whole page, bubble included.
- Editor: beat panel BUBBLE ▸ Enter (dropdown) + Duration (s) under it. Scene settings too.
  Defaults: Story ▸ Defaults ▸ Bubble enter, character editor ▸ Bubble Enter.

### Aimed tail

```yaml
- mira: {say: "It came from in there.", bubble: {tail: [0.85, 0.6]}}
```

`tail:` points the tail at a stage point instead of at the speaker's own `bubble` anchor: a
door, a window, somebody off the side of the frame. Stage fractions, not an offset from the
speaker, because a sprite that walks away would drag an offset with it. It stands in for the
speaker's anchor everywhere, so an unpinned bubble also hangs off the named point. A
detached bubble (`anchor: scene`) grows no tail at all and ignores it.

Dragging the amber cross in the scene editor writes it.

Word forms:

| `tail:` | Tail |
|---|---|
| unset | character → `mouth`, object → `none` |
| `mouth` | back at the speaker's `bubble` anchor (the old default) |
| `nearest` | closest point on the speaker's box edge to the bubble centre; box centre when the bubble centre is inside it. Follows `rot`, `flip`, camera. |
| `none` | no tail. Bubble still hangs off the speaker (unlike `anchor: scene`). |

```yaml
- radio: {say: "…static…", bubble: {tail: nearest}}
- mira: {say: "(thinks)", bubble: {tail: none}}
```

Editor: beat panel BUBBLE ▸ Tail — checkbox (on/off) + dropdown. Character: Mouth · Free.
Object: Nearest · Free. Free writes the current tail point as `[x, y]`; drag the cross.

### Detached

```yaml
- mira: {say: "She walks. The caption does not.", bubble: {anchor: scene, at: [0.3, 0.22]}}
```

`anchor: scene` takes the bubble off its speaker: it grows no tail, it does not follow them,
and `at:` is the whole story. A caption, a voice-over, an off-screen shout.

Presets with CSS in the renderer: `normal`, `bold`, `italic`, `bold-italic`, `yell` (spiky
burst), `whisper`, `narrator`. **Any other token is legal**: it reaches the DOM as
`data-style="token"` on `.sliders-bubble` / `.sliders-box`, and the story's own stylesheet
paints it. That is the extension point — no format change needed for a new look.

```css
/* In the story stylesheet. */
.sliders-bubble[data-style='curse'] {
  background: #200;
  color: #f66;
  font-family: Georgia, serif;
}
```

A character carries defaults in its manifest (`bubble: {as, place}`, set in the character
editor), and a beat's own keys merge over them key by key. A narrator is a character with
`place: top` and no poses: nothing on stage to point at, so the bubble draws no tail.

In the editor, dragging a bubble writes `at:` and the side handles write `w:` — both onto
the beat, since the same character can speak twice and want the bubble somewhere else each
time.

## Links (D3)

Wiki-style. **Always write the target inline**, because Twine's own editor parses `[[…]]`
out of the passage *source* to draw the story map and auto-create passages. A bare
`[[stay]]` makes Twine invent a passage called `stay`.

| Form | Use |
|---|---|
| `[[stay->Tavern Fight]]` | the normal case |
| `[[stay->Tavern Fight]]` + `stay: {icon: sword}` under `links:` | when the link needs props |

⚠️ **No spaces around `->`.** Twine does not trim link targets, so `[[stay -> Tavern Fight]]`
creates a passage named `" Tavern Fight"` with a leading space — which then silently fails
to match the real one.

Link props: `to`, `if`, `icon`, `transition`. `to:` is optional when the target is inline;
the parser fills it in. `transition:` grammar: Scene transitions, below.

**Ctrl-Space under `links:` lists every passage** and writes the whole entry:
`Street: Street`. On `links:` itself it brings the map — `links: {Street: Street}`. The
label starts as the target's own name; retype it when the reader needs other words.

**Targets match case-insensitively.** `to: start` finds the passage `Start`; an exact match
always wins, and case is the only looseness — nothing else about a name is folded. The
player does this in `passageNamed()` (`matchPassageName` in `@sliders/scene-types`), and
the story map, the ghost cards, the editor's link check and `twine-cli lint` all read the
same rule, so an arrow that is drawn is an arrow the reader can follow. Chapbook's `go()`
THROWS on a name it cannot find, and the throw lands on the reader as "An unexpected error
has occurred", so a link that resolves everywhere except the player ends the session.

A target that only matches by case still works, and both the editor and `twine-cli lint`
warn about it with a one-click fix: one room spelled two ways is one rename from a dead
link.

Because bubbles are DOM (D2), a link in bubble text is an `<a>` in a `<div>`. Hover, focus,
keyboard nav, screen readers — free.

### Where the list draws — `linkList:`

A top-level block. It is the one switch:

| `linkList:` | The list |
|---|---|
| absent | ordinary Chapbook links under the stage, as always. Nothing changes. |
| present, any keys | the STAGE draws it, inside the stage box, as a positioned layer |
| `linkList: ~` | absent, the way `links: ~` is |

`linkList: {}` is a legal way to say "on the stage, defaults for everything". Every key is
optional.

```yaml
links:
  stay: Tavern Fight
  leave: {to: Street, if: has_coin}
linkList:
  at: [0.5, 0.86]    # the list's CENTRE, fractions of the stage box from its TOP LEFT
  w: 0.8             # fraction of stage width
  h: 0.18            # fraction of stage height
  as: parchment      # free token → data-style
  show: auto         # auto · always · never
  icon: door         # default for every entry; an entry's own icon: wins
  transition: fade   # same
```

| Key | Means | Default |
|---|---|---|
| `at` | the list's **CENTRE**, `[x, y]` fractions of the stage box from its TOP LEFT | `[0.5, 0.86]` |
| `w` | width, fraction of the stage box's width | `0.8` |
| `h` | height, fraction of the stage box's height | as tall as its entries |
| `as` | style token. Any token. | none |
| `show` | `auto` · `always` · `never` | `auto` |
| `icon` | default `icon:` for every entry. An entry's own wins. | none |
| `transition` | default `transition:` for every entry. An entry's own wins. | none |

⚠️ **`at:` here is a BUBBLE's coordinate, not an entity's.** The list is an overlay ON the
stage, not a thing standing on its floor, so it is measured the way `bubble: {at:}` is:

| | Origin | x | y |
|---|---|---|---|
| entity `at:` (Coordinates, above) | stage CENTRE | −1 left … +1 right | **UP** positive, −1 … +1 |
| `bubble: {at:}`, `linkList: {at:}` | stage box **TOP LEFT** | 0 left … 1 right | **DOWN** positive, 0 … 1 |

So `at: [0.5, 0.86]` is centred, near the bottom. `at: [0, -0.85]` — the entity spelling of
"bottom centre" — puts the list off the top left corner instead. Always the pair, too: a
bare `at: 0.5` is an error here, not "x only" the way it is on an entity.

#### `show:` precedence

| | Beats |
|---|---|
| 1. scene `linkList: {show: always}` / `{show: never}` | everything |
| 2. story `sliders.showLinks: true` / `false` | the `auto` rule |
| 3. `auto` = `beatsOfferLinks`, the rule that has always applied | — |

A scene that placed its own menu is being more specific than a story default, so it wins.
Writing `show: auto` out is the same as omitting it: the story config still decides.

`show:` says **whether**, never **when** — a forced list still waits for the beats to be
done. See "When it appears", above.

#### Styling

Root element `<div class="sliders-linklist" data-style="…">`, one `<a class="sliders-link">`
per entry. `as:` reaches the DOM as `data-style` — the same extension point `bubble: {as:}`
and `bg: {fx:}` have, so a new look is a stylesheet, not a format change:

```css
/* In the story stylesheet. */
.sliders-linklist[data-style='parchment'] {
  background: #e8d9b0;
  border: 2px solid #6b4f1d;
}
```

### Scene transitions — `transition:`

How the next passage arrives. One grammar (`parseSceneTransition`, scene-types) for link `transition:`, `linkList: {transition:}`, scene `transition:`, story `config.body.transition.name`.

```yaml
transition: push-left                     # kind only
transition: push-left 0.6s in_out         # tokens any order
transition: {kind: push-left, dur: 0.6, ease: in_out}
```

| Token | Values |
|---|---|
| kind | `cut` (`none`), `fade` (`crossfade`), `fade-dark`, `fade-light`, `fade-through` (`fadeInOut`), `push-left/right/up/down`, `cover-<dir>`, `uncover-<dir>`, `zoom` |
| dur | `0.6s`, `600ms`, bare number = s. No cap (5s fade-through-black is fine). `0` = cut. |
| ease | beat `ease:` words (`ease_in_out`, `back_out`, …, CSS) + `in`, `out`, `inOut`/`in_out` |

- No kind = `fade`. Unknown token = warning, skipped. Nothing readable = next layer answers.
- Ctrl-Space on the value (or `kind:` in the map) lists the kinds. Picking `transition` from the key list opens it by itself.
- Direction = where content goes. `push`: both move. `cover`: new slides over old. `uncover`: old slides off new.
- Missing dur/ease: story `config.body.transition.duration` / `.ease`, then 300ms / per kind (fades linear, moves `ease_in_out`).

Precedence, first wins:

| # | Source |
|---|---|
| 1 | clicked link's own `transition:` |
| 2 | leaving scene's `linkList: {transition:}` |
| 3 | destination scene's top-level `transition:` |
| — | destination has `from:`, none of 1–3 → `cut` (stage diff IS the transition) |
| 4 | story `config.body.transition.name` / `.duration` / `.ease` (Chapbook vars) |
| 5 | `fade` 300ms |

⚠️ Chapbook vars are JS: **quote** the values. `config.body.transition.name: 'zoom'`, `.duration: '500ms'`, `.ease: 'out'`. Unquoted `500ms` breaks the story start.

⚠️ Known gap: cut into a `from:` scene does not tween the inherited stage (fresh renderer, `from` picture never painted). Pre-existing.

Player:

- View Transitions API. None in browser → cut. `prefers-reduced-motion` → fade.
- Swap waits for the new `<sliders-stage>` first draw (`ready`), capped 800ms. No empty-stage flash.
- Back step (keyboard) plays the arrival reversed: `push-left` ↔ `push-right`, `cover-left` ↔ `uncover-right`.
- Links in the Chapbook list under the stage honour it too (`passage-navigate`).
- Code: `format/src/runtime/sliders/transitions.ts` + `.css`. Hook: Chapbook `page-transition.ts`.

### Clickable objects: `link:`

An entity key. The reader clicks the door, the door takes them somewhere.

```yaml
[scene]
bg: cellar
links:
  escape: {to: Alley, if: has_key}
props:
  door:  {at: 0.3, link: Cellar}              # a passage name
  gate:  {at: 0.7, link: escape}              # a links: entry — inherits its if:
  chest: {at: -0.4, link: Vault, highlight: gold}
cast:
  mira: {at: -0.2}
beats:
  - mira: {say: "Through there.", link: Cellar}   # the SPEAKER becomes clickable
  - door: {link: Hall}                            # same door, new destination
  - door: {link: ~}                               # no longer a way out
```

| Form | Means |
|---|---|
| `link: Cellar` | go to the passage `Cellar` |
| `link: escape` | that entry under `links:`, with its `if:` |
| `link: "https://…"` | that web page, new tab, story stays put. http/https only. Not a way out: a click beside it still goes on. A `lang=` in the url becomes the language being read, else the url goes out as written |
| `link: {to: Cellar, if: has_key}` | a condition of its own |
| `link: ~` | stop being clickable |

**A link is stage STATE.** Every later beat inherits it, exactly like `pose:` — which is
what makes "click the door at beat 3 for A, at beat 7 for B" an ordinary patch and not a
construct of its own. There is no beat-level `link:` key, and none is needed.

`highlight:` tunes the glow. `gold`, `danger`, `cold` and `warm` are built in, any CSS
colour works, and any other token reaches the DOM as `data-highlight` for the story's own
stylesheet — the same extension point `bubble: {as:}` and `bg: {fx:}` have.
Presets: `HIGHLIGHT_PRESETS`, `packages/scene-types`. Editor: selection tab **Highlight** menu
(default + presets + the scene's own token), whole selection; hovering an item glows the
sprite on the stage, writes nothing.

`pulse: true` = a linked entity beats gently (6 % bigger + glow, 1.8 s), so it reads as a button
before a hover, and on a phone. Only while it has a `link:`. Still under the pointer and with the
focus. A group beats as one. Entity with a `motion:`: glow only. Reduced motion: steady glow.
State, like `link:`: `pulse: false` on a beat stops it.

Hovering a clickable entity glows along the sprite's own **alpha edge**, not around its
box: the renderer uses stacked `drop-shadow()` filters, which follow transparency. The
entity is also a tab stop (`role="link"`, Enter or Space follows it).

⚠️ **The hit area is still the box.** A transparent corner of the art is clickable even
though the glow traces the silhouette — the same limit the visual editor's own hit testing
has. Crop art tightly where it matters.

Clicking a linked entity navigates; clicking anywhere else on the stage still advances the
beat. In the **editor** a plain click selects the sprite as usual — following the link
would throw away the beat being staged — and the selection row grows a button that opens
the target passage.

A clickable entity is a real exit: the story map draws an arrow for it, a passage rename
follows it, a missing target gets a ghost card, and `twine-cli lint` counts it when
deciding what is reachable.

## Conditions — `if:`

One grammar, three places. Parsed by `@sliders/scene-schema` `condition.ts` — editor,
`twine-cli`, player all use it. NOT JavaScript, no `eval`.

| Where | Gates | Written |
|---|---|---|
| link | the choice | `links: {buy: {to: Shop, if: coins >= 3}}`, `link: {to: …, if: …}` |
| entity | the entity is on stage at all | `props: {drone: {at: 0.2, if: passage.visits == 1}}` |
| beat | the beat plays | `- bob: {say: "…", if: x}`, `- box: {text: "…", if: x}` or `if:` beside any beat's key |

```yaml
props:
  drone: {at: [0.02, -0.94], if: passage.visits == 1}
beats:
  - drone: {say: ":-["}                          # gone with the drone
  - bob: {say: "Back again.", if: passage.visits > 1}
  - wait: 1
    if: tense
  - {box: "Hush.", if: not tense}
```

### Grammar

| Form | Means |
|---|---|
| `has_key` | truthy. Old bare-name `if:` means exactly this. |
| `not x` / `"!x"` | negation. Bare `!x` is a YAML TAG — quote it or use `not`. |
| `a and b` / `a && b` | both |
| `a or b` / `a \|\| b` | either. `and` binds tighter. `( )` group. |
| `coins >= 3` | `== != < <= > >=`. Strict: `coins == "3"` is false for the number 3. |
| `door == "open"` | strings, either quote. `true false null`. |
| `passage.visits` | dotted names reach Chapbook lookups |

Refused, with a hint: `$name` (bare names, like the vars section), single `=` (a condition
sets nothing), `? :`. Does not parse → **false** at runtime, error in the editor.

### Where state comes from

- **Story-wide.** Chapbook variables. One store for the whole story, saved with it.
- Set in a vars section: `name: value` above `--` at the top of any passage. Runs on entry,
  BEFORE the scene draws — a flag set in this passage already reads true in its own `if:`.
- `passage.visits` — visits to this passage, this one included. `== 1` = first visit. No flag
  needed for "first time here".
- `passage.from`, `passage.name` and the rest of Chapbook's lookups.
- Editor lint flags a name nothing sets (`unknown-variable`). Built-in roots `passage`,
  `config`, `story`, … always pass.

### Rules

| Rule | Why |
|---|---|
| Evaluated in the player only, on render (`scene-modifier.ts` → `gateScene`) | only place holding story state |
| Editor preview ignores conditions, shows everything | editor has no story state |
| Entity gated out → its beats (`who:` it) dropped too | a line from a prop not on stage has nothing to hang off |
| Under `from:` a failed entity `if:` REMOVES (`~`), even inherited | "not here" means not here |
| `from:` inherits the target's stage with every `if:` ignored | the scene index is static text |
| Beats renumbered after gating | `index` is a position; `@mark` reads it |
| `if:` not on `EntityPatch` — `Scene.entityIfs`, `Beat.if` | a condition is not stage state; nothing past the gate sees it |

## Reuse: from, marks

Every scene compiles to a state sequence:

```
S₀ (enter) ─beat1→ S₁ ─beat2→ … ─beatN→ Sₙ (exit)
```

`enter` and `exit` are **derived**, never authored. They cannot drift.

### References

| Ref | Means |
|---|---|
| `Tavern Night` | that scene's **exit** state (default — what continuation wants) |
| `Tavern Night@enter` | state at beat 0 |
| `Tavern Night@tense` | state at the beat marked `tense` |

A ref names a **passage** that has a scene. Nothing else — scenes have no `id:`. Any
passage can be a template:

```
Official Landing Template   [scene] bg: oasis-landing-site
Official Landing            [scene] from: Official Landing Template
```

- Matches like a `[[link]]`: exact first, then case-insensitive (trim + lowercase).
- Rename the passage → fix the `from:` lines that name it.
- Duplicate passage names: index keeps the first.

### Continuing / branching

```yaml
[scene]
from: Tavern Night@tense
cast:
  mira: {pose: angry}      # delta only
beats:
  - mira: "Then draw."
```

The editor writes this for you: **Scene ▸ Overlay on '…'** inserts a patch
`from: <Passage>` of the LAST scene you edited, stub delta on its first cast member.
**Scene ▸ Insert Last Scene** inserts a verbatim copy instead. Inserts carry no comments.

### ⚠️ `from:` flips the merge semantics — the one rule to memorise

| | no `from:` (snapshot) | with `from:` (patch) |
|---|---|---|
| key absent | **removed** from stage | **inherited** unchanged |
| `mira: {pose: angry}` | full definition | shallow-merged onto inherited |
| `mira: ~` | n/a | **explicitly removed** |
| `cast: !only {…}` | n/a | replace whole cast (escape hatch) |

### The safety property

> **`from:` resolves by name, never by "the passage the player came from."**
>
> Naming a PASSAGE is still naming it — the passage the ref spells out, not the one the
> reader walked in from.

A passage renders identically regardless of path taken. A patch scene isn't self-contained,
but it names its own base — that is not the same as depending on runtime history.
Determinism holds. The differ always has one well-defined previous stage.

### Branching needs no special rule

Links go to passages. Branch → passages exist. Idiom:

```
Tavern - Arrival    [scene] bg: tavern/night                  … [[stay]] [[go]]
Tavern - Fight      [scene] from: Tavern - Arrival@tense
Street              [scene] from: Tavern - Arrival
```

`from:` edges must form a **DAG**. Cycle = error.

## Character manifest

Read by the runtime. Authored in the [character editor](04-twinejs-character-editor.md).

```yaml
id: mira
name: Mira
size: {w: 512, h: 1024}       # the character box, uniform across poses
origin: {x: 0.5, y: 1.0}      # feet, as a fraction of the box
faces: right                  # which way the art looks. Default right.
poses:
  idle:                        # a pose with steps: baked image sequence
    steps:
      - {asset: a_8f21, dur: 0.12}
      - {asset: a_8f22, dur: 0.12}
    anchors: {bubble: {x: 0.62, y: 0.18}, mouth: {x: 0.50, y: 0.22}}
  arms-crossed: {asset: a_3c09}             # a still
  wave:         {asset: a_5d14}             # an animated .webp
  bow:          {steps: [{asset: a_6a01}, {asset: a_6a02}], loop: false}
tags: [tavern, main-cast]
```

- A pose is `asset:` (still or animated file) OR `steps:` (image sequence). `loop`
  (default true) is for steps. `fit` per pose, a step's own `fit` wins. `anchors` per pose,
  never per step.
- **Animation = baked images.** An animated file, or steps. No skeletal runtime. (D5)
- Anchors/origins as **box fractions** is the extensibility hinge: uniform sizes today,
  per-pose sizes tomorrow, 3D sockets after — scene YAML never changes.
- Old manifests say `frames:`. Read as `poses:`, written back as `poses:`.
- Stored asset kind of a pose image stays `'frame'` (wire compat). UI says "pose image".
- No `face:` / compositing in v1. Add `slots:` later without touching scene YAML.

Manifests travel as **hidden passages** (`SlidersCast`, `SlidersAssets`) so they survive
into stock Twine and through import/export.

## Renderer contract

```ts
interface Renderer {
  mount(el: HTMLElement, assets: AssetResolver): Promise<void>;
  apply(stage: Stage, transitions: Transition[]): Promise<void>;
  /** Screen-space position of a named anchor. THE critical method. */
  measure(entityId: string, anchor: string): {x: number; y: number} | null;
  destroy(): void;
}
```

`measure()` is the whole 3D story. Bubbles stay DOM (D2) and ask the renderer where the
anchor landed. 2D: a transform. three.js: a camera projection of a socket.
**If `scene-core` computed bubble positions itself, the 3D renderer could never be correct.**
Lock this before `render-dom` ships.

## State and save (D10)

- Store the resolved **`Stage` snapshot** in Chapbook's variable store. Rides along with
  save/load free — Chapbook 2.0 forces all state to be JSON-serializable.
- Never store renderer objects.
- **Save granularity = passage.** No beat index in state. Reload replays the passage's beats
  from the top. Accepted cost: a player who quits mid-conversation re-reads a few lines.

## Runtime validation (tier 3)

The engine sees all passages at boot. Build the scene index there and report:
unknown `from:` target, unknown `@mark`, `from:` cycles. Every scene is checked. Keyed by
passage name; duplicate passage names keep the first.

Report per passage, when that passage plays — not all at boot. Boot only `console.info`s the
count. (Boot-time warn made "Test from here" open under every other scene's typos.)

Surface: test play → Sliders test bar (`sliders/test-bar.ts`), top-left: `↺ Restart` (fresh
vars, same start passage + beat) and `⚠ N`, click to open the list. Replaces Chapbook's
`<warning-list>` banner in test mode only. Messages still go to the console. **This is the
net that still fires in stock Twine**, which is what keeps the fork-independence rule real.
