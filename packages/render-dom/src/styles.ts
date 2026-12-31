/**
 * Renderer styles, injected once as a <style> tag.
 *
 * Kept as a TS string rather than a .css import so the package works identically under vite,
 * jest and a plain <script type="module"> harness with no bundler plugin in the way.
 */

import {
	DEFAULT_HIGHLIGHT,
	HIGHLIGHT_PRESETS,
	bubbleFontHref,
	bubbleFontStack,
	hangulFontHref
} from '@sliders/scene-types';

const STYLE_ID = 'sliders-render-dom-styles';

const FONT_LINK_ID = 'sliders-bubble-fonts';

/** The hand itself. Apart, for the player's start screen: it explains the same hand. */
export const WAIT_CUE_CSS = `
.sliders-wait-cue-icon {
	position: absolute;
	right: var(--sliders-wait-cue-right, 12px);
	bottom: var(--sliders-wait-cue-bottom, 12px);
	width: 38px;
	height: 38px;
	color: #fff;
	filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.9));
	/* Fades in, then beats like a pulse: link does. 10 %, not 6: it is only 38 px. */
	animation:
		sliders-wait-cue-in 0.8s ease-out both,
		sliders-wait-cue-pulse 1.8s ease-in-out 0.8s infinite;
}

.sliders-wait-cue-tap { opacity: 0.6; }

@keyframes sliders-wait-cue-in {
	from { opacity: 0; }
	to { opacity: 0.55; }
}

/* The dark edge stays, a light backdrop would swallow the hand. */
@keyframes sliders-wait-cue-pulse {
	0%, 100% {
		scale: 1;
		filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.9)) drop-shadow(0 0 0 transparent);
	}
	50% {
		scale: 1.1;
		filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.9)) drop-shadow(0 0 7px #fff);
	}
}

@media (prefers-reduced-motion: reduce) {
	.sliders-wait-cue-icon {
		animation: sliders-wait-cue-in 0.8s ease-out both;
	}
}
`;

export const RENDER_DOM_CSS = `
.sliders-root {
	position: absolute;
	inset: 0;
	overflow: hidden;
	/* Letterbox bars. */
	background: #05070c;
}

.sliders-stage-box {
	position: absolute;
	overflow: hidden;
	background: #11151f;
	contain: layout paint;
}

/* The editor's zoomed-out view (setViewScale): sprites off the stage are drawn in the room
   around it. The backdrop stays inside the frame — it IS the frame. */
.sliders-root[data-overscan] .sliders-stage-box {
	overflow: visible;
	contain: layout;
}

.sliders-root[data-overscan] .sliders-layer[data-layer='bg'] {
	overflow: hidden;
}

.sliders-camera {
	position: absolute;
	inset: 0;
	transform-origin: 50% 50%;
	transition-property: transform;
	transition-duration: 0s;
	transition-timing-function: cubic-bezier(0.22, 0.61, 0.36, 1);
	will-change: transform;
}

.sliders-layer {
	position: absolute;
	inset: 0;
}

.sliders-layer[data-layer='bg'] { z-index: 0; }
.sliders-layer[data-layer='entities'] { z-index: 10; }

.sliders-bg {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	opacity: 1;
	transition-property: opacity;
	transition-duration: 0s;
	transition-timing-function: ease;
}

/*
 * Backdrop motion — bg: {id: cellar, fx: parallax_left, speed: 20}.
 *
 * Keyed on the token the author wrote, so a story's own stylesheet can define its own the
 * same way it defines a bubble style. Each preset carries its OWN duration, because there
 * is no one sane number for both a twenty-second drift and a half-second shudder;
 * --sliders-bg-speed is set only when the author names one, and an empty custom property
 * falls back to the preset's number.
 *
 * A pan needs somewhere to pan to, so the parallax presets oversize the image and offset it
 * by half the overshoot — the backdrop is object-fit: cover, so it stays covered
 * throughout. alternate is what makes a loop seamless: a drift that jumped back to its
 * start would read as a cut, and the price is that a full there-and-back cycle takes twice
 * speed, which is the honest meaning of "one cycle of the motion".
 */
.sliders-bg[data-bg-fx] {
	will-change: transform;
	/* The player's own stylesheet caps every img at max-width: 100%, which silently
	   undid the oversize a pan needs and let the stage edge show through. Measured in
	   the player: 116% computed back to 100%. */
	max-width: none;
	max-height: none;
	animation-iteration-count: infinite;
	animation-timing-function: ease-in-out;
	animation-direction: alternate;
}

.sliders-bg[data-bg-fx^='parallax_left'],
.sliders-bg[data-bg-fx^='parallax_right'] {
	width: 116%;
	left: -8%;
}

.sliders-bg[data-bg-fx^='parallax_up'],
.sliders-bg[data-bg-fx^='parallax_down'] {
	height: 116%;
	top: -8%;
}

.sliders-bg[data-bg-fx='parallax_left'] {
	animation-name: sliders-bg-parallax-left;
	animation-duration: var(--sliders-bg-speed, 24s);
}

.sliders-bg[data-bg-fx='parallax_right'] {
	animation-name: sliders-bg-parallax-right;
	animation-duration: var(--sliders-bg-speed, 24s);
}

.sliders-bg[data-bg-fx='parallax_up'] {
	animation-name: sliders-bg-parallax-up;
	animation-duration: var(--sliders-bg-speed, 24s);
}

.sliders-bg[data-bg-fx='parallax_down'] {
	animation-name: sliders-bg-parallax-down;
	animation-duration: var(--sliders-bg-speed, 24s);
}

.sliders-bg[data-bg-fx='earthquake'] {
	width: 106%;
	height: 106%;
	left: -3%;
	top: -3%;
	animation-name: sliders-bg-earthquake;
	animation-duration: var(--sliders-bg-speed, 0.5s);
	animation-timing-function: linear;
	animation-direction: normal;
}

.sliders-bg[data-bg-fx='circling'] {
	width: 108%;
	height: 108%;
	left: -4%;
	top: -4%;
	animation-name: sliders-bg-circling;
	animation-duration: var(--sliders-bg-speed, 30s);
	animation-timing-function: linear;
	animation-direction: normal;
}

/*
 * scroll_infinite_* — the picture LOOPS rather than drifting inside the frame.
 *
 * Two copies, one keyframe: each travels a whole frame, and .sliders-bg-tile is parked one
 * frame ahead, so the instant the first copy has left the second is exactly where the first
 * began and the restart is invisible. No oversize here — a copy is a full frame wide, and
 * widening it would break the hand-off by the amount it was widened.
 */
.sliders-bg[data-bg-fx^='scroll_infinite'] {
	animation-direction: normal;
	animation-timing-function: linear;
	animation-duration: var(--sliders-bg-speed, 20s);
}

.sliders-bg[data-bg-fx='scroll_infinite_left'] { animation-name: sliders-bg-scroll-left; }
.sliders-bg[data-bg-fx='scroll_infinite_right'] { animation-name: sliders-bg-scroll-right; }
.sliders-bg[data-bg-fx='scroll_infinite_up'] { animation-name: sliders-bg-scroll-up; }
.sliders-bg[data-bg-fx='scroll_infinite_down'] { animation-name: sliders-bg-scroll-down; }

/*
 * Where the trailing copy waits: the frame the leading one is about to vacate.
 *
 * A pixel short of a whole frame, and that pixel is the whole point. The two copies are
 * separate elements, so each antialiases its own edge; parked at exactly 100% they share
 * one boundary, and a stage box is almost never a whole number of DEVICE pixels wide --
 * computeStageBox divides by an aspect ratio and relayout writes the fraction straight out.
 * Neither copy then covers the column they meet in, and .sliders-stage-box's own background
 * showed through it as a hairline down the middle of the picture: measured at 37% of the
 * backdrop colour on a 1280x700 stage, and on every frame rather than some of them once a
 * display is at 125% or 150%.
 *
 * Overlapping instead of abutting means one copy or the other always covers that column. A
 * WHOLE pixel of it, not half: each copy carries will-change: transform, so it is its own
 * composited layer, rasterized at integer device bounds and then sampled at a fractional
 * offset -- which softens its edge by about a device pixel, more than a half-pixel overlap
 * can hide. Measured on the same stage, a 0.5px overlap still bled 37%, 19% and 6% at three
 * consecutive phases; 1px was clean at every phase at dpr 1, 1.25 and 1.5.
 *
 * The travel below is shortened by the same pixel. Without that the overlap is paid for
 * once a lap: the trailing copy would hand off a pixel away from where the leading one
 * restarts, and the picture would hop. Shortened, the hand-off lands exactly on the restart
 * and the overlap stays a constant -1px at every phase.
 */
.sliders-bg-tile[data-bg-fx='scroll_infinite_left'] { left: calc(100% - 1px); }
.sliders-bg-tile[data-bg-fx='scroll_infinite_right'] { left: calc(-100% + 1px); }
.sliders-bg-tile[data-bg-fx='scroll_infinite_up'] { top: calc(100% - 1px); }
.sliders-bg-tile[data-bg-fx='scroll_infinite_down'] { top: calc(-100% + 1px); }

@keyframes sliders-bg-scroll-left {
	from { transform: translate3d(0, 0, 0); }
	to { transform: translate3d(calc(-100% + 1px), 0, 0); }
}

@keyframes sliders-bg-scroll-right {
	from { transform: translate3d(0, 0, 0); }
	to { transform: translate3d(calc(100% - 1px), 0, 0); }
}

@keyframes sliders-bg-scroll-up {
	from { transform: translate3d(0, 0, 0); }
	to { transform: translate3d(0, calc(-100% + 1px), 0); }
}

@keyframes sliders-bg-scroll-down {
	from { transform: translate3d(0, 0, 0); }
	to { transform: translate3d(0, calc(100% - 1px), 0); }
}

@keyframes sliders-bg-parallax-left {
	from { transform: translate3d(0, 0, 0); }
	to { transform: translate3d(-8%, 0, 0); }
}

@keyframes sliders-bg-parallax-right {
	from { transform: translate3d(-8%, 0, 0); }
	to { transform: translate3d(0, 0, 0); }
}

@keyframes sliders-bg-parallax-up {
	from { transform: translate3d(0, 0, 0); }
	to { transform: translate3d(0, -8%, 0); }
}

@keyframes sliders-bg-parallax-down {
	from { transform: translate3d(0, -8%, 0); }
	to { transform: translate3d(0, 0, 0); }
}

@keyframes sliders-bg-earthquake {
	0% { transform: translate3d(0, 0, 0); }
	10% { transform: translate3d(-1.2%, 0.6%, 0); }
	20% { transform: translate3d(1%, -0.9%, 0); }
	30% { transform: translate3d(-0.8%, -0.5%, 0); }
	40% { transform: translate3d(1.1%, 0.8%, 0); }
	50% { transform: translate3d(-1%, 0.3%, 0); }
	60% { transform: translate3d(0.7%, -1%, 0); }
	70% { transform: translate3d(-0.9%, 0.9%, 0); }
	80% { transform: translate3d(1.2%, -0.4%, 0); }
	90% { transform: translate3d(-0.5%, -0.7%, 0); }
	100% { transform: translate3d(0, 0, 0); }
}

@keyframes sliders-bg-circling {
	0% { transform: translate3d(-2%, 0, 0); }
	25% { transform: translate3d(0, -2%, 0); }
	50% { transform: translate3d(2%, 0, 0); }
	75% { transform: translate3d(0, 2%, 0); }
	100% { transform: translate3d(-2%, 0, 0); }
}

@media (prefers-reduced-motion: reduce) {
	/* A drifting backdrop is decoration; a reader who asked for stillness gets it. */
	.sliders-bg[data-bg-fx] {
		animation: none;
	}

	/* The glow still appears — it is the affordance, not decoration. It just stops easing. */
	.sliders-entity[data-sliders-link] > img {
		transition: none;
	}
}

.sliders-entity {
	position: absolute;
	left: 0;
	top: 0;
	/* Size is width/height, not transform, so scale: has to be listed or a resize snaps
	   while the position glides. */
	transition-property: transform, opacity, width, height;
	transition-duration: 0s;
	transition-timing-function: cubic-bezier(0.22, 0.61, 0.36, 1);
	will-change: transform, opacity;
	pointer-events: none;
}

/* A fit: entity is a PLANE, not a sprite: it fills the stage box, and its picture is
   fitted to that box instead of to a sprite rect. The renderer writes the same geometry
   inline (layoutPlane), because an entity that was a sprite a beat ago still carries that
   sprite's pixel width and height and a stylesheet cannot outrank an inline style. This is
   the readable contract — and what an author's own stylesheet can hook. */
.sliders-entity[data-fit] {
	left: 0;
	top: 0;
	width: 100%;
	height: 100%;
}

/* Centred, unlike a sprite: object-position on a sprite pins the art at the entity's
   origin (a character's feet), which on a backdrop plane would crop the sky instead of the
   edges. */
.sliders-entity[data-fit] > .sliders-entity-art > img {
	object-position: 50% 50%;
}

.sliders-entity[data-fit='cover'] > .sliders-entity-art > img {
	object-fit: cover;
}

.sliders-entity[data-fit='contain'] > .sliders-entity-art > img {
	object-fit: contain;
}

/* The ONE entity that takes the pointer. The default above is load-bearing: the visual
   editor hit-tests by rectangle through an overlay that covers the whole stage, and a
   sprite that swallowed events would break dragging. The overlay still sits on top, so
   this only ever takes effect in the player, where there is no overlay. */
.sliders-entity[data-sliders-link] {
	pointer-events: auto;
	cursor: pointer;
	/* filter joins the box's own list for the glow below. The renderer writes one inline
	   duration per list entry (layout), and the last one is the glow's 0.18s. */
	transition-property: transform, opacity, width, height, filter;
}

/* A glow that follows the ART, not the box.

   drop-shadow() is alpha-aware where box-shadow and outline are not, so a PNG cut out with
   transparent edges lights up along its own silhouette. Three of them at zero offset and
   growing blur read as one faded border rather than as three rings; one shadow alone is
   either too tight to notice or too soft to locate.

   On the OUTER box, and the grade on the art wrapper inside it: two elements, so a graded
   sprite still glows its own highlight colour and neither filter overwrites the other.

   Focus is included because the element is a real tab stop: a reader on a keyboard has no
   hover, and the glow is the only thing that says which object is about to be opened. */
.sliders-entity[data-sliders-link]:hover,
.sliders-entity[data-sliders-link]:focus,
.sliders-entity[data-sliders-link]:focus-visible {
	filter:
		drop-shadow(0 0 2px var(--sliders-highlight, ${DEFAULT_HIGHLIGHT}))
		drop-shadow(0 0 6px var(--sliders-highlight, ${DEFAULT_HIGHLIGHT}))
		drop-shadow(0 0 14px var(--sliders-highlight, ${DEFAULT_HIGHLIGHT}));
}

/* The box is the tab stop, so the browser's own focus ring would draw a rectangle around a
   sprite that is not rectangular. The glow above IS the focus indicator. */
.sliders-entity[data-sliders-link]:focus,
.sliders-entity[data-sliders-link]:focus-visible {
	outline: none;
}

/* pulse: — a way out that shows itself before anyone points at it. The glow is on the box,
   the size on the art: the box's own transform is its place. Art with a motion: keeps that
   one and only glows. Still once the reader is on it, then the full glow above speaks. */
@keyframes sliders-pulse-glow {
	0%, 100% { filter: drop-shadow(0 0 0 transparent) drop-shadow(0 0 0 transparent); }
	50% {
		filter:
			drop-shadow(0 0 3px var(--sliders-highlight, ${DEFAULT_HIGHLIGHT}))
			drop-shadow(0 0 12px var(--sliders-highlight, ${DEFAULT_HIGHLIGHT}));
	}
}

@keyframes sliders-pulse-size {
	0%, 100% { scale: 1; }
	50% { scale: 1.06; }
}

.sliders-entity[data-sliders-link][data-pulse]:not(:hover, :focus) {
	animation: sliders-pulse-glow 1.8s ease-in-out infinite;
}

.sliders-entity[data-sliders-link][data-pulse]:not(:hover, :focus) > .sliders-entity-art:not([data-motion]) {
	animation: sliders-pulse-size 1.8s ease-in-out infinite;
}

@media (prefers-reduced-motion: reduce) {
	/* Says the same without moving. */
	.sliders-entity[data-sliders-link][data-pulse]:not(:hover, :focus) {
		animation: none;
		filter: drop-shadow(0 0 8px var(--sliders-highlight, ${DEFAULT_HIGHLIGHT}));
	}

	.sliders-entity[data-sliders-link][data-pulse]:not(:hover, :focus) > .sliders-entity-art:not([data-motion]) {
		animation: none;
	}
}

/* Tokens the renderer ships a colour for. Any other token still reaches the DOM as
   data-highlight and is the story stylesheet's to paint — the same extension point
   bubble: {as:} and bg: {fx:} have. */
${Object.entries(HIGHLIGHT_PRESETS)
	.map(
		([token, colour]) =>
			`.sliders-entity[data-highlight='${token}'] { --sliders-highlight: ${colour}; }`
	)
	.join('\n')}

/* Everything that DRAWS the sprite, and the one element a grade: filters. The renderer
   writes the filter and its duration inline; a native grade fades on this transition. A
   grade's cross-fade copy of it (-ghost) fades out on top. */
.sliders-entity-art,
.sliders-entity-art-ghost {
	position: absolute;
	inset: 0;
	transition-property: filter;
	transition-duration: 0s;
	transition-timing-function: linear;
}

.sliders-entity-art-ghost {
	transition-property: opacity;
	pointer-events: none;
}

.sliders-entity-art > img,
.sliders-entity-art > .sliders-video,
.sliders-entity-art > .sliders-placeholder {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
}

/* A particle emitter: its <img> is the particle sprite, not something to show. The
   canvas places itself (particle-host.ts). */
.sliders-entity-art[data-particles] > img {
	visibility: hidden;
}

.sliders-entity-art > img {
	/* Box fit, not stretch: a frame whose aspect differs from the character's manifest
	   size keeps its own shape inside the sprite box. Pinned by object-position, which
	   the renderer overwrites with the entity's own origin (feet, by default) so a frame
	   that ends up shorter than the box still stands on the floor instead of floating. */
	object-fit: contain;
	object-position: 50% 100%;
	image-rendering: auto;
	user-select: none;
	-webkit-user-drag: none;
}

/* A picture of a group:. Placed by the renderer in percent of the group's box, so it moves and
   grows with it and has nothing to animate. */
.sliders-member {
	transition: none;
	will-change: auto;
}

/* A linked video (video-host.ts): fills its box like a picture, letterboxed. Takes the
   pointer only when it has controls to press; otherwise a click goes through to the stage. */
.sliders-video {
	object-fit: contain;
	pointer-events: none;
}

.sliders-video > * {
	border: 0;
	box-sizing: border-box;
	height: 100%;
	inset: 0;
	object-fit: inherit;
	object-position: inherit;
	pointer-events: none;
	position: absolute;
	width: 100%;
}

.sliders-video > [data-controls] {
	pointer-events: auto;
}

.sliders-video-label {
	align-items: center;
	background: #16161c;
	color: #c9c9d4;
	display: flex;
	font: 16px/1.4 sans-serif;
	justify-content: center;
	overflow: hidden;
	padding: 1em;
	text-align: center;
	white-space: pre-wrap;
	word-break: break-all;
}

/* Drive's page takes every click on it. The strip below stays the stage's. */
.sliders-video[data-video='drive'] > iframe {
	background: #fff; /* its sign-in page is black text on nothing */
	height: calc(100% - 40px);
}

/* YouTube's 4:3 thumbnail carries black bars; crop them off. */
.sliders-video[data-video='youtube'] > img {
	object-fit: cover;
}

.sliders-video > .sliders-video-strip {
	background: #16161c;
	color: #c9c9d4;
	font: 20px/40px sans-serif;
	height: 40px;
	inset: auto 0 0;
	text-align: center;
}

/* stretch: — the squeeze is the point, so the picture fills the stretched box. */
.sliders-entity[data-stretch] > .sliders-entity-art > img {
	object-fit: fill;
}

/* crop: — the art's box is the visible part, the picture inside it is bigger and moved. The
   numbers are the renderer's (syncCrop), in percent of that box, so a resize or a zoom needs
   none of them again. A placeholder label has nothing to crop and fills the box. */
.sliders-entity[data-crop] > .sliders-entity-art {
	overflow: hidden;
}

.sliders-entity[data-crop] > .sliders-entity-art > :not(.sliders-placeholder) {
	inset: auto;
	left: var(--sliders-crop-x);
	top: var(--sliders-crop-y);
	width: var(--sliders-crop-w);
	height: var(--sliders-crop-h);
	max-width: none;
	max-height: none;
}

.sliders-entity[data-crop] > .sliders-entity-art > :not(.sliders-placeholder):not(.sliders-ghost) {
	transition-property: left, top, width, height;
	transition-duration: var(--sliders-crop-dur, 0s);
	transition-timing-function: var(--sliders-crop-ease, ease);
}

/*
 * An entity's own motion: — the backdrop presets, played by the ART so the sprite's box
 * keeps its transform for position. Percentages are of the sprite, so a scroll travels one
 * sprite width and its twin (.sliders-entity-art-tile) waits one sprite width ahead; a
 * plane is a stage wide, which makes a stack of planes at different speeds a parallax.
 * The 1px overlap is the backdrop's, for the same hairline (see .sliders-bg-tile).
 */
.sliders-entity-art[data-motion] {
	will-change: transform;
	animation-iteration-count: infinite;
	animation-timing-function: ease-in-out;
	animation-direction: alternate;
}

.sliders-entity-art[data-motion='parallax_left'] { animation-name: sliders-bg-parallax-left; animation-duration: var(--sliders-motion-speed, 24s); }
.sliders-entity-art[data-motion='parallax_right'] { animation-name: sliders-bg-parallax-right; animation-duration: var(--sliders-motion-speed, 24s); }
.sliders-entity-art[data-motion='parallax_up'] { animation-name: sliders-bg-parallax-up; animation-duration: var(--sliders-motion-speed, 24s); }
.sliders-entity-art[data-motion='parallax_down'] { animation-name: sliders-bg-parallax-down; animation-duration: var(--sliders-motion-speed, 24s); }

.sliders-entity-art[data-motion='earthquake'] {
	animation-name: sliders-bg-earthquake;
	animation-duration: var(--sliders-motion-speed, 0.5s);
	animation-timing-function: linear;
	animation-direction: normal;
}

.sliders-entity-art[data-motion='circling'] {
	animation-name: sliders-bg-circling;
	animation-duration: var(--sliders-motion-speed, 30s);
	animation-timing-function: linear;
	animation-direction: normal;
}

/* A plane fills the stage, so a drift would show the stage edge: oversized like the
   backdrop. A sprite has stage all round it and drifts at its own size. */
.sliders-entity[data-fit] > .sliders-entity-art[data-motion^='parallax_left'],
.sliders-entity[data-fit] > .sliders-entity-art[data-motion^='parallax_right'] { width: 116%; left: -8%; }
.sliders-entity[data-fit] > .sliders-entity-art[data-motion^='parallax_up'],
.sliders-entity[data-fit] > .sliders-entity-art[data-motion^='parallax_down'] { height: 116%; top: -8%; }
.sliders-entity[data-fit] > .sliders-entity-art[data-motion='earthquake'] { width: 106%; height: 106%; left: -3%; top: -3%; }
.sliders-entity[data-fit] > .sliders-entity-art[data-motion='circling'] { width: 108%; height: 108%; left: -4%; top: -4%; }

.sliders-entity-art[data-motion^='scroll_infinite'] {
	animation-direction: normal;
	animation-timing-function: linear;
	animation-duration: var(--sliders-motion-speed, 20s);
}

.sliders-entity-art[data-motion='scroll_infinite_left'] { animation-name: sliders-bg-scroll-left; }
.sliders-entity-art[data-motion='scroll_infinite_right'] { animation-name: sliders-bg-scroll-right; }
.sliders-entity-art[data-motion='scroll_infinite_up'] { animation-name: sliders-bg-scroll-up; }
.sliders-entity-art[data-motion='scroll_infinite_down'] { animation-name: sliders-bg-scroll-down; }

.sliders-entity-art-tile[data-motion='scroll_infinite_left'] { left: calc(100% - 1px); right: auto; width: 100%; }
.sliders-entity-art-tile[data-motion='scroll_infinite_right'] { left: calc(-100% + 1px); right: auto; width: 100%; }
.sliders-entity-art-tile[data-motion='scroll_infinite_up'] { top: calc(100% - 1px); bottom: auto; height: 100%; }
.sliders-entity-art-tile[data-motion='scroll_infinite_down'] { top: calc(-100% + 1px); bottom: auto; height: 100%; }

.sliders-entity-art > .sliders-ghost {
	transition-property: opacity;
	transition-timing-function: ease;
}

.sliders-placeholder {
	box-sizing: border-box;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 4px;
	border: 2px dashed #ff7ab6;
	border-radius: 6px;
	background: repeating-linear-gradient(
		45deg,
		rgba(255, 122, 182, 0.14) 0 8px,
		rgba(255, 122, 182, 0.04) 8px 16px
	);
	color: #ffd9ea;
	font: 500 13px/1.25 system-ui, sans-serif;
	text-align: center;
	overflow: hidden;
	word-break: break-word;
}

.sliders-fx-stack {
	position: absolute;
	inset: 0;
	z-index: 40;
	pointer-events: none;
}

.sliders-fx {
	position: absolute;
	inset: 0;
	transition: opacity 0.25s ease;
}

.sliders-fx[data-fx='dark'] { background: #000; }
.sliders-fx[data-fx='flash'] { background: #fff; }
.sliders-fx[data-fx='rain'] {
	background: repeating-linear-gradient(
		100deg,
		rgba(190, 220, 255, 0.35) 0 1px,
		transparent 1px 7px
	);
}
.sliders-fx[data-fx='warm'] { background: #ff9a3c; mix-blend-mode: overlay; }
.sliders-fx[data-fx='cold'] { background: #3c8cff; mix-blend-mode: overlay; }

.sliders-guides {
	position: absolute;
	inset: 0;
	z-index: 45;
	pointer-events: none;
	display: none;
}

.sliders-root[data-guides='true'] .sliders-guides { display: block; }

/* "Waiting for you": a faint hand, bottom right of the stage, while the host waits for a
   click (DomRenderer.setWaitingForClick). Laid over the stage box at the box's rect, over
   the dialogue layer (50) and the link list (55). A host moves it with the two custom
   properties -- the editor does, to clear its own badge in that corner. */
.sliders-wait-cue {
	position: absolute;
	z-index: 60;
	pointer-events: none;
	display: none;
}

.sliders-wait-cue[data-shown] { display: block; }

${WAIT_CUE_CSS}

.sliders-guides {
	transform-origin: 50% 50%;
	transition-property: transform;
	transition-duration: 0s;
}

/* The measuring grid, same colours as the editor's (stage-editor-overlay.css). */
.sliders-grid-line {
	position: absolute;
	background: rgba(255, 255, 255, 0.16);
}

.sliders-grid-line.x { top: 0; bottom: 0; width: 1px; }
.sliders-grid-line.y { left: 0; right: 0; height: 1px; }
.sliders-grid-line[data-kind='third'] { background: rgba(255, 255, 255, 0.34); }
.sliders-grid-line[data-kind='centre'] { background: rgba(74, 212, 255, 0.4); }
/* The floor. Warm, so it is never confused with a centre axis. */
.sliders-grid-line[data-kind='baseline'] { background: rgba(255, 216, 74, 0.45); }
`;

const RUSSO = bubbleFontStack('russo-one');
const TITAN = bubbleFontStack('titan-one');

export const DIALOGUE_CSS = `
.sliders-dialogue {
	position: absolute;
	inset: 0;
	z-index: 50;
	pointer-events: none;
	font: 16px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
}

.sliders-bubble {
	position: absolute;
	left: 0;
	top: 0;
	box-sizing: border-box;
	max-width: 42%;
	min-width: 64px;
	padding: 10px 14px;
	border-radius: 14px;
	background: var(--sliders-bubble-bg, #fdfdfb);
	color: var(--sliders-bubble-color, #14161c);
	font-family: var(--sliders-bubble-font, inherit);
	font-size: var(--sliders-bubble-size, 1em);
	box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
	pointer-events: auto;
	white-space: pre-wrap;
	/* Follows the speaker when a move transition slides them across the stage. */
	transition: transform 0.25s cubic-bezier(0.22, 0.61, 0.36, 1);
}

/* \`enter: appear\`: never glides. */
.sliders-bubble[data-still] { transition: none; }

/* Enter animation (\`enter:\` / \`enterDur:\`), set once on creation by applyEnter. Moves
   with scale/translate only: the layout owns transform. */
.sliders-bubble[data-enter],
.sliders-box[data-enter] {
	animation-duration: var(--sliders-enter-dur, 0.2s);
	animation-fill-mode: both;
	animation-timing-function: ease-out;
}

.sliders-bubble[data-enter='fade'],
.sliders-box[data-enter='fade'] { animation-name: sliders-enter-fade; }
.sliders-bubble[data-enter='pop'],
.sliders-box[data-enter='pop'] {
	animation-name: sliders-enter-pop;
	animation-timing-function: linear;
}
.sliders-bubble[data-enter='rise'],
.sliders-box[data-enter='rise'] { animation-name: sliders-enter-rise; }
.sliders-bubble[data-enter='drop'],
.sliders-box[data-enter='drop'] { animation-name: sliders-enter-drop; }
.sliders-bubble[data-enter='zoom'],
.sliders-box[data-enter='zoom'] { animation-name: sliders-enter-zoom; }

@keyframes sliders-enter-fade {
	from { opacity: 0; }
	to { opacity: 1; }
}

@keyframes sliders-enter-pop {
	0% { opacity: 0; scale: 0.4; }
	60% { opacity: 1; scale: 1.08; }
	80% { scale: 0.97; }
	100% { opacity: 1; scale: 1; }
}

@keyframes sliders-enter-rise {
	from { opacity: 0; translate: 0 0.8em; }
	to { opacity: 1; translate: 0 0; }
}

@keyframes sliders-enter-drop {
	from { opacity: 0; translate: 0 -0.8em; }
	to { opacity: 1; translate: 0 0; }
}

@keyframes sliders-enter-zoom {
	from { opacity: 0; scale: 1.3; }
	to { opacity: 1; scale: 1; }
}

/* Steady entrances (BUBBLE_STEADY_ENTERS) and \`leave:\`: a slide deck's, constant speed. */
.sliders-bubble[data-enter='dissolve'],
.sliders-box[data-enter='dissolve'] {
	animation-name: sliders-enter-fade;
	animation-timing-function: linear;
}
.sliders-bubble[data-enter='fly-left'],
.sliders-box[data-enter='fly-left'] {
	animation-name: sliders-enter-fly-left;
	animation-timing-function: linear;
}
.sliders-bubble[data-enter='fly-right'],
.sliders-box[data-enter='fly-right'] {
	animation-name: sliders-enter-fly-right;
	animation-timing-function: linear;
}
.sliders-bubble[data-enter='fly-top'],
.sliders-box[data-enter='fly-top'] {
	animation-name: sliders-enter-fly-top;
	animation-timing-function: linear;
}
.sliders-bubble[data-enter='fly-bottom'],
.sliders-box[data-enter='fly-bottom'] {
	animation-name: sliders-enter-fly-bottom;
	animation-timing-function: linear;
}
.sliders-bubble[data-enter='grow'],
.sliders-box[data-enter='grow'] {
	animation-name: sliders-enter-grow;
	animation-timing-function: linear;
}

.sliders-bubble[data-leave] {
	animation-duration: var(--sliders-leave-dur, 0.2s);
	animation-fill-mode: both;
	animation-timing-function: linear;
	pointer-events: none;
	transition: none;
}

.sliders-bubble[data-leave='fade'] { animation-name: sliders-leave-fade; }
.sliders-bubble[data-leave='fly-left'] { animation-name: sliders-leave-fly-left; }
.sliders-bubble[data-leave='fly-right'] { animation-name: sliders-leave-fly-right; }
.sliders-bubble[data-leave='fly-top'] { animation-name: sliders-leave-fly-top; }
.sliders-bubble[data-leave='fly-bottom'] { animation-name: sliders-leave-fly-bottom; }
.sliders-bubble[data-leave='shrink'] { animation-name: sliders-leave-shrink; }

@keyframes sliders-enter-fly-left {
	from { opacity: 0; translate: calc(-1 * var(--sliders-fly-x, 100vw)) 0; }
	to { opacity: 1; translate: 0 0; }
}

@keyframes sliders-enter-fly-right {
	from { opacity: 0; translate: var(--sliders-fly-x, 100vw) 0; }
	to { opacity: 1; translate: 0 0; }
}

@keyframes sliders-enter-fly-top {
	from { opacity: 0; translate: 0 calc(-1 * var(--sliders-fly-y, 100vh)); }
	to { opacity: 1; translate: 0 0; }
}

@keyframes sliders-enter-fly-bottom {
	from { opacity: 0; translate: 0 var(--sliders-fly-y, 100vh); }
	to { opacity: 1; translate: 0 0; }
}

@keyframes sliders-enter-grow {
	from { scale: 0; }
	to { scale: 1; }
}

@keyframes sliders-leave-fade {
	from { opacity: 1; }
	to { opacity: 0; }
}

@keyframes sliders-leave-fly-left {
	from { opacity: 1; translate: 0 0; }
	to { opacity: 0; translate: calc(-1 * var(--sliders-fly-x, 100vw)) 0; }
}

@keyframes sliders-leave-fly-right {
	from { opacity: 1; translate: 0 0; }
	to { opacity: 0; translate: var(--sliders-fly-x, 100vw) 0; }
}

@keyframes sliders-leave-fly-top {
	from { opacity: 1; translate: 0 0; }
	to { opacity: 0; translate: 0 calc(-1 * var(--sliders-fly-y, 100vh)); }
}

@keyframes sliders-leave-fly-bottom {
	from { opacity: 1; translate: 0 0; }
	to { opacity: 0; translate: 0 var(--sliders-fly-y, 100vh); }
}

@keyframes sliders-leave-shrink {
	from { scale: 1; }
	to { scale: 0; }
}

@media (prefers-reduced-motion: reduce) {
	.sliders-bubble[data-enter],
	.sliders-box[data-enter] { animation-name: sliders-enter-fade; }
	.sliders-bubble[data-leave] { animation-name: sliders-leave-fade; }
}

/* A drawn shape REPLACES the box: no fill, no rounding, no shadow, no CSS tail. The
   padding it needs is written inline by the dialogue layer, because only the shape knows
   how much of its own rectangle is outline, scallop or slab. */
.sliders-bubble[data-shape] {
	background: none;
	border-radius: 0;
	box-shadow: none;
}

.sliders-bubble[data-shape] .sliders-bubble-tail { display: none !important; }

/* sizing: absolute and sizing: manual both state the rectangle, so the width the layout
   writes inline is the whole truth and the stylesheet's cap must not argue with it. The
   clip is on the BODY, never on the bubble: clipping the bubble would cut off the very
   drawing that reaches outside it. */
.sliders-bubble[data-sizing='absolute'],
.sliders-bubble[data-sizing='manual'] {
	max-width: none;
	min-width: 0;
	/* Written by the layout, in stage fractions — see PAD_Y/PAD_X. A drawn shape's own
	   inline padding still wins over this. */
	padding: var(--sliders-bubble-pad-y, 10px) var(--sliders-bubble-pad-x, 14px);
}

/* The clip goes on the bar itself, where it would not on a bubble: nothing draws outside a
   box, so there is no outline to cut off. The body inside is only there to be measured —
   under absolute the fitter shrinks its type until it stops needing this clip, under
   manual the clip is the point. Padding written by the layout in stage fractions, see
   BOX_PAD_Y/BOX_PAD_X. */
.sliders-box[data-sizing='absolute'],
.sliders-box[data-sizing='manual'] {
	overflow: hidden;
	padding: var(--sliders-box-pad-y, 16px) var(--sliders-box-pad-x, 22px);
}

.sliders-bubble[data-sizing='absolute'] .sliders-bubble-body,
.sliders-bubble[data-sizing='manual'] .sliders-bubble-body {
	height: 100%;
	overflow: hidden;
}

/* Sized and offset by the SVG's own inline left/top, so the drawing may reach outside the
   bubble box without moving the text inside it. */
.sliders-bubble-shape {
	position: absolute;
	left: 0;
	top: 0;
	width: 0;
	height: 0;
	pointer-events: none;
}

.sliders-bubble-shape-svg {
	position: absolute;
	overflow: visible;
}

/* The text has to sit above the drawing, and a positioned child is what makes that true
   without giving every bubble a z-index of its own. */
.sliders-bubble-body {
	position: relative;
	z-index: 1;
}

/*
 * The deck looks: drawn panels with a voice of their own. Font, colour and highlight come
 * with the look; \`font:\`, \`color:\` still win.
 */
.sliders-text-plate {
	position: absolute;
	inset: 0;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	background: var(--sliders-bubble-bg, none);
	color: var(--sliders-bubble-color, #ffffff);
	font-family: var(--sliders-bubble-font, inherit);
	line-height: 1.25;
	white-space: pre-wrap;
}

.sliders-text-plate[data-shape] { background: none; }
.sliders-text-plate > .sliders-bubble-body { flex: 0 1 auto; min-height: 0; }
.sliders-text-plate[data-valign='middle'] { justify-content: safe center; }
.sliders-text-plate[data-valign='bottom'] { justify-content: safe flex-end; }
.sliders-text-plate[data-align='left'] { text-align: left; }
.sliders-text-plate[data-align='centre'],
.sliders-text-plate[data-align='center'] { text-align: center; }
.sliders-text-plate[data-align='right'] { text-align: right; }

.sliders-text {
	position: absolute;
	inset: 0;
	container-type: size;
	font: 16px/1.25 system-ui, -apple-system, 'Segoe UI', sans-serif;
	/* Letter widths scale with the type, not rounded to whole pixels: fitted once, drawn at any size. */
	text-rendering: geometricPrecision;
}

.sliders-bubble[data-style='comms'],
.sliders-bubble[data-style='terminal'],
.sliders-text-plate[data-style='comms'],
.sliders-text-plate[data-style='terminal'],
.sliders-text-plate[data-style='title'],
.sliders-bubble[data-style='title'] {
	--sliders-mark-bg: none;
	--sliders-mark-color: #ff9900;
	color: var(--sliders-bubble-color, #00ffff);
	font-family: var(--sliders-bubble-font, ${RUSSO});
	text-shadow: 0 0.05em 0.15em rgba(0, 10, 40, 0.7);
}

.sliders-bubble[data-style='shard'],
.sliders-bubble[data-style='impact'],
.sliders-text-plate[data-style='shard'],
.sliders-text-plate[data-style='impact'] {
	--sliders-mark-bg: none;
	--sliders-mark-color: #ff9900;
	color: var(--sliders-bubble-color, #000000);
	font-family: var(--sliders-bubble-font, ${TITAN});
	line-height: 1.15;
}

.sliders-bubble[data-style='caption'],
.sliders-box[data-style='caption'],
.sliders-text-plate[data-style='caption'] {
	--sliders-mark-bg: none;
	--sliders-mark-color: #ff9900;
	background: var(--sliders-bubble-bg, none);
	box-shadow: none;
	color: var(--sliders-bubble-color, #ffffff);
	font-family: var(--sliders-bubble-font, ${RUSSO});
	text-shadow: 0 0.06em 0.2em rgba(0, 0, 0, 0.7);
}

.sliders-bubble[data-style='caption'] .sliders-bubble-tail { display: none !important; }

.sliders-bubble-tab {
	position: absolute;
	z-index: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	color: #00ffc7;
	line-height: 1;
	text-transform: uppercase;
	white-space: nowrap;
}

[data-style='terminal'] > .sliders-bubble-tab { justify-content: flex-start; }

.sliders-bubble-page {
	position: absolute;
	z-index: 1;
	right: 2.1em; /* clear of the cut corner */
	bottom: 0.38em;
	line-height: 1;
}

.sliders-bubble-tab:empty,
.sliders-bubble-page:empty { display: none; }

/* Korean breaks at spaces, not inside a word. A word wider than the box still breaks. */
.sliders-bubble-body,
.sliders-box-body {
	word-break: keep-all;
	overflow-wrap: break-word;
}

.sliders-bubble-name {
	display: block;
	margin-bottom: 2px;
	font-size: 0.75em;
	font-weight: 700;
	letter-spacing: 0.06em;
	text-transform: uppercase;
	color: #7a6cff;
}

/* data-side names where the BUBBLE sits, so the tail hangs off the opposite edge. */
.sliders-bubble-tail {
	position: absolute;
	width: 0;
	height: 0;
}

.sliders-bubble[data-side='above'] .sliders-bubble-tail {
	bottom: -11px;
	border-left: 9px solid transparent;
	border-right: 9px solid transparent;
	border-top: 12px solid var(--sliders-bubble-bg, #fdfdfb);
}

.sliders-bubble[data-side='below'] .sliders-bubble-tail {
	top: -11px;
	border-left: 9px solid transparent;
	border-right: 9px solid transparent;
	border-bottom: 12px solid var(--sliders-bubble-bg, #fdfdfb);
}

.sliders-bubble[data-side='left'] .sliders-bubble-tail {
	right: -11px;
	border-top: 9px solid transparent;
	border-bottom: 9px solid transparent;
	border-left: 12px solid var(--sliders-bubble-bg, #fdfdfb);
}

.sliders-bubble[data-side='right'] .sliders-bubble-tail {
	left: -11px;
	border-top: 9px solid transparent;
	border-bottom: 9px solid transparent;
	border-right: 12px solid var(--sliders-bubble-bg, #fdfdfb);
}

.sliders-box {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	box-sizing: border-box;
	padding: 16px 22px;
	background: var(
		--sliders-bubble-bg,
		linear-gradient(to top, rgba(4, 6, 12, 0.94), rgba(4, 6, 12, 0.72))
	);
	color: var(--sliders-bubble-color, #eef1f7);
	font-family: var(--sliders-bubble-font, inherit);
	font-size: var(--sliders-bubble-size, 1em);
	pointer-events: auto;
	white-space: pre-wrap;
}

/* -------------------------------------------------------------------------
   Presets — what \`as:\` names. A token with no rule here is not an error: it
   lands on the element as data-style and the story's own stylesheet paints it.
   ------------------------------------------------------------------------- */

.sliders-bubble[data-style='bold'],
.sliders-box[data-style='bold'] { font-weight: 700; }

.sliders-bubble[data-style='italic'],
.sliders-box[data-style='italic'] { font-style: italic; }

.sliders-bubble[data-style='bold-italic'],
.sliders-box[data-style='bold-italic'] {
	font-style: italic;
	font-weight: 700;
}

.sliders-bubble[data-style='whisper'],
.sliders-box[data-style='whisper'] {
	font-size: calc(var(--sliders-bubble-size, 1em) * 0.85);
	font-style: italic;
	opacity: 0.8;
}

/* The shout. A spiky outline needs a real polygon, so the burst is a clip-path on a
   pseudo-element behind the text: clipping the bubble itself would cut the text off at
   the spikes, and the padding here is what keeps words inside the star's body. */
.sliders-bubble[data-style='yell'] {
	background: none;
	box-shadow: none;
	font-weight: 700;
	letter-spacing: 0.02em;
	padding: 22px 30px;
	text-transform: uppercase;
}

.sliders-bubble[data-style='yell']:before {
	background: var(--sliders-bubble-bg, #fff6e8);
	clip-path: polygon(
		50% 0%, 58% 9%, 66% 3%, 70% 13%, 80% 9%, 81% 19%, 92% 18%, 88% 27%,
		99% 30%, 91% 38%, 100% 46%, 90% 51%, 98% 60%, 87% 62%, 92% 72%, 81% 71%,
		82% 81%, 71% 78%, 68% 88%, 59% 83%, 51% 92%, 44% 83%, 35% 89%, 31% 79%,
		20% 82%, 21% 71%, 10% 72%, 15% 62%, 4% 60%, 12% 51%, 2% 46%, 11% 38%,
		3% 30%, 14% 27%, 10% 18%, 21% 19%, 22% 9%, 32% 13%, 36% 3%, 44% 9%
	);
	content: '';
	filter: drop-shadow(0 6px 20px rgba(0, 0, 0, 0.35));
	inset: -14px -18px;
	position: absolute;
	z-index: -1;
}

/* The spikes ARE the outline, so a tail pointing out of one reads as a stray triangle. */
.sliders-bubble[data-style='yell'] .sliders-bubble-tail { display: none !important; }

/* A narrator is not a speaker: a wide plate, no tail, no shoulder to hang off. */
.sliders-bubble[data-style='narrator'] {
	background: var(--sliders-bubble-bg, rgba(6, 8, 14, 0.88));
	color: var(--sliders-bubble-color, #eef1f7);
	font-style: italic;
	max-width: 70%;
	text-align: center;
}

.sliders-bubble[data-style='narrator'] .sliders-bubble-tail { display: none !important; }

.sliders-box[data-style='narrator'] { text-align: center; }

/* Pinned by at:/place:, so the bar is a plate rather than a full-width band. */
.sliders-box[data-pinned='true'] {
	border-radius: 12px;
	box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
	right: auto;
}

/* align: — after the presets, so a narrator told \`align: left\` goes left. \`center\` too,
   for a story var that bypassed the parser's spelling. */
.sliders-bubble[data-align='left'],
.sliders-box[data-align='left'] { text-align: left; }
.sliders-bubble[data-align='centre'],
.sliders-bubble[data-align='center'],
.sliders-box[data-align='centre'],
.sliders-box[data-align='center'] { text-align: center; }
.sliders-bubble[data-align='right'],
.sliders-box[data-align='right'] { text-align: right; }

/* valign: only a fixed box is taller than its words. The bubble becomes a column and its
   body stops filling it, so the words (and the name over them) slide down as one. The body
   keeps its own clip and may still shrink: the fitter reads its scrollHeight, which is the
   words either way. \`safe\` = words that overflow a manual box keep their first line. */
.sliders-bubble[data-sizing='absolute'][data-valign],
.sliders-bubble[data-sizing='manual'][data-valign],
.sliders-box[data-sizing='absolute'][data-valign],
.sliders-box[data-sizing='manual'][data-valign] {
	display: flex;
	flex-direction: column;
}

.sliders-bubble[data-sizing='absolute'][data-valign] .sliders-bubble-body,
.sliders-bubble[data-sizing='manual'][data-valign] .sliders-bubble-body {
	flex: 0 1 auto;
	height: auto;
	min-height: 0;
}

.sliders-bubble[data-valign='middle'],
.sliders-box[data-valign='middle'] {
	justify-content: center;
	justify-content: safe center;
}

.sliders-bubble[data-valign='bottom'],
.sliders-box[data-valign='bottom'] {
	justify-content: flex-end;
	justify-content: safe flex-end;
}

/*
 * ==highlight== in beat text. Translucent so it reads on a light bubble and on the dark
 * narration box alike, and the text keeps its own colour. \`--sliders-mark-bg\` to restyle.
 */
.sliders-bubble mark,
.sliders-text mark,
.sliders-box mark {
	background: var(--sliders-mark-bg, rgba(255, 210, 0, 0.45));
	color: var(--sliders-mark-color, inherit);
	border-radius: 2px;
	padding: 0 0.1em;
}

.sliders-link {
	color: #4a3bd6;
	text-decoration: underline;
	text-underline-offset: 2px;
	cursor: pointer;
	border-radius: 3px;
}

.sliders-box .sliders-link { color: #9fd0ff; }

.sliders-link:hover { text-decoration-thickness: 2px; }

.sliders-link:focus-visible {
	outline: 2px solid #7a6cff;
	outline-offset: 2px;
}
`;

export const LINK_LIST_CSS = `
/*
 * The link list drawn inside the stage box — what a scene's \`linkList:\` asks for.
 *
 * Position, width and a stated height arrive INLINE from the layer, in stage fractions, so
 * everything here is look and nothing here is geometry: a rule that argued with those
 * numbers would move a menu the author placed by hand.
 */
.sliders-linklist {
	position: absolute;
	left: 0;
	top: 0;
	/* Over the dialogue layer's 50. A narration bar spans the bottom of the stage, which
	   is exactly where a default list lands, and the way out of a scene has to stay on
	   top of the words rather than under them. */
	z-index: 55;
	box-sizing: border-box;
	display: flex;
	flex-direction: column;
	gap: 8px;
	/* A stated \`h:\` is the author fixing the box. Spilling out of it would put entries
	   over art they were placed to keep clear of; clipping at least keeps the picture. */
	overflow: hidden;
	font: 16px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
	/* Load-bearing, for the same reason .sliders-entity's default is: the visual editor
	   hit-tests by rectangle through an overlay that covers the whole stage, and this box
	   is 80% of the stage wide by default. Taking the pointer here would swallow every
	   drag that merely crossed the gaps between entries, or the empty room a stated \`h:\`
	   leaves. Only the anchors below are clickable. */
	pointer-events: none;
}

/*
 * An entry is a plate, not a line of ink.
 *
 * The base .sliders-link is written for text inside a bubble, where it sits on a light fill
 * and an underline is enough. This list lies straight on the artwork, which can be
 * anything, so an entry brings its own background — nothing else keeps the words readable
 * over the next scene's backdrop.
 */
.sliders-linklist .sliders-link {
	pointer-events: auto;
	box-sizing: border-box;
	padding: 8px 14px;
	border-radius: 10px;
	background: var(--sliders-linklist-bg, rgba(6, 8, 14, 0.82));
	color: var(--sliders-linklist-color, #eef1f7);
	text-align: center;
	text-decoration: none;
	box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
	transition: background 0.18s ease;
}

/* Focus is here as well as hover because an entry is a real tab stop and a reader on a
   keyboard has no hover: the lit plate is what says which way out is about to be taken.
   The ring itself is .sliders-link:focus-visible's, and it wraps the plate because the
   plate IS the element. */
.sliders-linklist .sliders-link:hover,
.sliders-linklist .sliders-link:focus-visible {
	background: var(--sliders-linklist-hover-bg, rgba(22, 28, 46, 0.94));
	text-decoration: none;
}

/* An icon token reaches the DOM as data-icon and stops there — the same extension point
   \`as:\` and bubble \`font:\` have. The renderer ships no glyph set, so a story that names an
   icon owns the rule that draws it. */
`;

/**
 * Fetch the comic faces `font:` can name, once per document.
 *
 * A `<link>` rather than an `@import` inside the style tag: an `@import` blocks the
 * stylesheet that contains it, which here is the one that positions the whole stage.
 *
 * Failure is silent and harmless by construction — every stack in the catalogue ends in a
 * fallback (`bubble-fonts.ts`), so an offline reader, a blocked CDN or a story opened from
 * a `file://` URL all still get comic lettering, just not the exact face. That is why this
 * is fire-and-forget with no load handler: there is nothing a failure would change.
 */
export function injectBubbleFonts(
	doc: Document | undefined = globalThis.document
): void {
	if (!doc || doc.getElementById(FONT_LINK_ID)) {
		return;
	}

	const head = doc.head ?? doc.documentElement;

	if (!head) {
		return;
	}

	const link = doc.createElement('link');

	link.id = FONT_LINK_ID;
	link.rel = 'stylesheet';
	link.href = bubbleFontHref();
	head.appendChild(link);
}

const HANGUL_LINK_ID = 'sliders-bubble-fonts-hangul';

/** The Korean faces. Asked for by the first Korean words drawn, not by every page. */
export function injectHangulFonts(
	doc: Document | undefined = globalThis.document
): HTMLLinkElement | undefined {
	const known = doc?.getElementById(HANGUL_LINK_ID);

	if (!doc || known) {
		return (known as HTMLLinkElement | null) ?? undefined;
	}

	const link = doc.createElement('link');

	link.id = HANGUL_LINK_ID;
	link.rel = 'stylesheet';
	link.href = hangulFontHref();
	(doc.head ?? doc.documentElement)?.appendChild(link);

	return link;
}

/** Idempotent. Safe to call from every mount. */
export function injectStyles(doc: Document | undefined = globalThis.document): void {
	// Before the early return: the fonts are their own element with their own id, and a
	// second renderer on a page whose styles are already in is exactly the case where the
	// link may still be missing.
	injectBubbleFonts(doc);

	if (!doc || doc.getElementById(STYLE_ID)) {
		return;
	}

	const style = doc.createElement('style');

	style.id = STYLE_ID;
	style.textContent = RENDER_DOM_CSS + DIALOGUE_CSS + LINK_LIST_CSS;
	(doc.head ?? doc.documentElement)?.appendChild(style);
}
