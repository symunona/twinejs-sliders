/**
 * `render-dom` — renderer #1. CSS transforms + <img>.
 *
 * Two rules drive the whole design:
 *
 *  1. RECONCILE, NEVER REBUILD. `apply()` diffs its element map against the incoming stage.
 *     Remounting an <img> restarts animated webp/gif playback and flashes, and the twinejs
 *     preview calls `apply()` on every debounced keystroke (spec 06).
 *  2. `measure()` IS THE CONTRACT. Bubbles are DOM in every renderer (D2), so they ask the
 *     renderer where an anchor landed. Everything positional here is derived from the same
 *     pure functions `measure()` uses, so the two can never disagree.
 */

import type {
	AssetMeta,
	AssetResolver,
	Camera,
	Character,
	EntityCrop,
	GroupMember,
	EntityId,
	EntityText,
	Frac2,
	PoseFit,
	PoseLoop,
	Renderer,
	SceneStep,
	Stage,
	StageEntity,
	StageSound,
	Transition,
	TransitionKind,
	Vec2
} from '@sliders/scene-types';
import {
	DEFAULT_STEP_SECONDS,
	FIT_Z,
	VIDEO_SIZE,
	bgMotionTiles,
	cropIsWhole,
	cssEase,
	emitBox,
	resolveEmit,
	splitPoseImage
} from '@sliders/scene-types';
import {
	DEFAULT_ANCHORS,
	DEFAULT_ORIGIN,
	PLACEHOLDER_SIZE,
	PLACEHOLDER_PROP,
	PROP_DESIGN_HEIGHT,
	Rect,
	SpriteMetrics,
	StageBox,
	anchorPointInRect,
	applyCamera,
	boxToMount,
	cameraOffsetPx,
	characterMetrics,
	computeStageBox,
	originPointInRect,
	propMetrics,
	rotatePoint,
	safeZoom,
	sortByZ,
	spriteRect
} from './coords';
import type {LinkHandler} from './dialogue';
import {LAYER_BASELINE} from '@sliders/scene-types';
import {SoundDeck} from './sound-deck';
import {injectStyles} from './styles';
import {injectEffectSupport, syncEffect} from './effect-host';
import {effectIsIdle} from './effects';
import {textBox, textKey, textPlate} from './text-plate';
import {VideoHost} from './video-host';
import {ParticleHost, type ParticleAnchor} from './particle-host';
import {GRADE_PX_VAR, holdGrade, type GradeHandle} from './grade';

/** What a linked video is sized and placed by, in place of an asset's meta. */
const VIDEO_META = {
	h: VIDEO_SIZE.h,
	origin: {x: 0.5, y: 0.5},
	w: VIDEO_SIZE.w
} as AssetMeta;

/** Same for words: the box they state, about its centre. */
function textMeta(text: EntityText): AssetMeta {
	return {...textBox(text), origin: {x: 0.5, y: 0.5}} as AssetMeta;
}

/** How far, as a fraction of stage height, an entering entity rises into place. */
export const ENTER_RISE = 0.03;

/**
 * The kinds that all land on the sprite box's one `transform`, longest first in a tie.
 *
 * `move` leads because when two of these change over the same span it is the travel the
 * reader is watching, and the curve should be the one describing it.
 */
const ENTITY_TRANSFORM_KINDS = ['move', 'scale', 'rot', 'flip'] as const;

/** Fallback when an entity has no `pose` and the manifest has no `idle`. */
const DEFAULT_POSE_NAME = 'idle';

/**
 * Floor on a step's hold — scene step or pose step.
 *
 * A `dur: 0` step is legal YAML and means "as fast as possible"; without a floor it is a
 * `setTimeout(0)` loop that never yields a paint, so the steps would burn the main
 * thread and show nothing. One screen refresh is as fast as possible.
 */
const MIN_STEP_SECONDS = 1 / 60;

export interface DomRendererOptions {
	/**
	 * Draw the measuring grid: sixths, the thirds, the centre axes and the floor. Moves with
	 * the camera. Makes `at:` values and the feet origin legible (spec 06).
	 */
	guides?: boolean;
	/** Stage aspect ratio. 16:9 unless you have a very good reason. */
	aspect?: number;
	/** Injected for tests; defaults to the mount element's document. */
	document?: Document;
	/**
	 * Called when the reader clicks an entity carrying a `link:`.
	 *
	 * Deliberately the SAME `LinkHandler` the dialogue layer takes, with the same
	 * `(name, target, event)` arguments and the same `data-sliders-link` /
	 * `data-sliders-target` attribute contract — a link in a speech bubble and a link on a
	 * door are one thing to a host, and giving them two shapes would mean two ways to
	 * navigate that could drift apart.
	 */
	onLink?: LinkHandler;
	/**
	 * A deck to play through instead of building one. SHARED, not owned: the renderer never
	 * stops it on `destroy()` and never pushes its own muted default into it — only an
	 * explicit `setMuted()` reaches it.
	 *
	 * The player passes one deck to every passage's renderer (`format/src/runtime/sliders/
	 * player-deck.ts`), because a renderer lives exactly as long as one passage and music
	 * has to outlive it: an owned deck stopped on every link click, which is why a chapter
	 * of scenes that all said `music: rain` used to restart the rain on every page.
	 */
	deck?: SoundDeck;
}

/** Everything the renderer remembers about one on-screen entity. */
interface EntityRecord {
	id: EntityId;
	el: HTMLDivElement;
	/**
	 * `.sliders-entity-art`: everything that DRAWS the sprite — the pose `<img>`, a pose
	 * cross-fade's ghost, the effect overlay, a placeholder — and nothing that places it.
	 * The `grade:` filter lives here (see `syncGrade`), so it survives whatever happens to
	 * the picture inside: a pose swap, a step list, an animated file, a future canvas pose.
	 */
	art: HTMLDivElement;
	entity: StageEntity;
	/** Resolved manifest for cast entities. Undefined for props and unknown characters. */
	character?: Character;
	/** Which of that character's poses is on screen. The rig hangs off it, not off the
	    character: anchors are per pose, so a pose change moves the bubble with it. */
	poseName?: string;
	metrics: SpriteMetrics;
	/** Target rect in BOX pixels. */
	rect: Rect;
	/**
	 * What the stage last resolved for this entity, so a step's tick can re-run the
	 * same code an update runs without resolving anything again.
	 */
	res?: ResolvedEntity;
	/** The running steps, if the entity has any. */
	anim?: AnimState;
	/** The art element: a picture, or `video.el` for a linked video. */
	img?: HTMLElement;
	/** The player behind `img`, when the entity is a linked video. */
	video?: VideoHost;
	/**
	 * The effect overlay, when this entity's asset carries one.
	 *
	 * Held on the record rather than looked up, because `setContent` clears the box on every
	 * asset change and this has to go back in afterwards.
	 */
	fx?: HTMLElement;
	/** The particle canvas, when this entity's asset is an emitter. */
	particles?: ParticleHost;
	/** The sprite name the particles were last asked to draw, so a late url is dropped. */
	particleSprite?: string;
	/** Asset currently shown, so we only touch `src` when it actually changes. */
	assetId?: string;
	url?: string;
	placeholderLabel?: string;
	placeholderId?: string;
	exiting: boolean;
	/** The running `spin:`, on `art`. */
	spin?: Animation;
	exitTimer?: ReturnType<typeof setTimeout>;
	/** The `grade:` filter on screen, held so its SVG half stays in the document. */
	grade?: GradeHandle;
	/**
	 * The trailing copy of `art` a `motion: scroll_infinite_*` needs, and what it was cloned
	 * from — the same two-copies trick the backdrop's twin plays (see `syncBgTwin`).
	 */
	motionTwin?: {el: HTMLElement; key: string};
	/** What `layout` last placed: where a zoom starts from. Unset for a plane. */
	placed?: Placement;
	/** The box a running zoom is drawn in, in px. Unset at rest. See `startZoom`. */
	zoomBox?: {width: number; height: number};
	/** A `group:`'s pictures, by their name in it. Each drawn by the code that draws a sprite. */
	members?: Map<string, EntityRecord>;
	/** Takes `data-crop` off once a beat has glided back to the whole picture. */
	cropTimer?: ReturnType<typeof setTimeout>;
	/** The outgoing picture of a grade cross-fade, and the hold on its old filter. */
	gradeGhost?: {
		el: HTMLDivElement;
		handle: GradeHandle;
		timer: ReturnType<typeof setTimeout>;
	};
}

/** A sprite's geometry on the layer, by its origin point. `mirror` is -1 when flipped. */
interface Placement {
	x: number;
	y: number;
	width: number;
	height: number;
	rot: number;
	mirror: number;
}

/** What one entity needs before any DOM is touched. Resolved off the critical path. */
interface ResolvedEntity {
	entity: StageEntity;
	character?: Character;
	assetId?: string;
	url?: string;
	meta?: AssetMeta;
	/** The cast pose's (or step's) registration transform, if it has one. */
	fit?: PoseFit;
	/** The pose being drawn, so its anchors are the ones `measure` reports. */
	poseName?: string;
	/** Set when the entity named ONE image of the pose (`walk#3`), so it does not play. */
	oneImage?: boolean;
	/** Set when we cannot draw the real thing — render a labelled placeholder instead. */
	placeholderLabel?: string;
	/** The id that failed to resolve. Exposed as `data-asset-id` for tests to assert on. */
	placeholderId?: string;
	/**
	 * The resolved steps: the scene's own list (`pose: [a, b]`), or the steps of a pose
	 * that is an image sequence. The scene's list wins; see `resolveCast`.
	 */
	steps?: ResolvedStep[];
	loop?: PoseLoop;
	/** Identity of `steps`. Changes only when the list as written does. */
	animKey?: string;
	/** The pictures of a `group:`, in paint order. Set = it has no picture of its own. */
	members?: ResolvedEntity[];
}

/**
 * The part of the picture this entity shows, or undefined for all of it. An emitter has no
 * picture to crop: its asset is a preset.
 */
function cropOf(res: ResolvedEntity): EntityCrop | undefined {
	const crop = res.entity.crop;

	return !crop || res.members || cropIsWhole(crop) || !(crop.w > 0 && crop.h > 0) || res.meta?.particles
		? undefined
		: crop;
}

/** One step of a resolved list. `res.entity` is the entity as this step stages it. */
interface ResolvedStep {
	res: ResolvedEntity;
	seconds: number;
	moves: boolean;
	/** The step's own curve, already CSS. Only meaningful where `moves` is true. */
	ease?: string;
}

interface AnimState {
	/**
	 * The steps this state is playing, as written. Compared on every apply: a list that did
	 * not change keeps playing, because restarting it on each keystroke would make the
	 * editor's preview stutter and never reach step 2.
	 */
	key: string;
	steps: ResolvedStep[];
	loop: PoseLoop;
	index: number;
	timer?: ReturnType<typeof setTimeout>;
}

/** The entity a step effectively stages: the base, with the step's own keys over it. */
function applySceneStep(entity: StageEntity, step: SceneStep): StageEntity {
	return {
		...entity,
		at: step.at ?? entity.at,
		flip: step.flip ?? entity.flip,
		pose: step.name,
		opacity: step.opacity ?? entity.opacity,
		rot: step.rot ?? entity.rot,
		scale: step.scale ?? entity.scale
	};
}

/** A group's picture as the entity the sprite code draws. */
function memberEntity(member: GroupMember): StageEntity {
	return {
		...member,
		flip: member.flip ?? false,
		kind: 'prop',
		opacity: member.opacity ?? 1,
		scale: member.scale ?? 1
	};
}

/** `#rgb`, `#rrggbb`, `rgb()`, `hsl()` and friends — the spellings that cannot be a token. */
const HIGHLIGHT_COLOUR = /^(?:#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(?:rgb|rgba|hsl|hsla)\(\s*[0-9a-z%.,\s/-]+\))$/i;

/**
 * The glow colour a `highlight:` token asks for, or undefined when it is a story token.
 *
 * The question is genuinely hard to answer with a regexp, because `gold` is both a CSS
 * colour and a plausible name for a look a story paints itself — so the browser is asked.
 * Where `CSS.supports` is missing (jsdom) only the unambiguous spellings are taken, which
 * errs the safe way: an unrecognised token still reaches `data-highlight` and the default
 * glow still draws, whereas writing a non-colour into the custom property would invalidate
 * the whole `filter` and draw NOTHING.
 */
function highlightColour(token: string): string | undefined {
	const value = token.trim();

	if (!value) {
		return undefined;
	}

	const supports = (globalThis as {CSS?: {supports?(p: string, v: string): boolean}})
		.CSS?.supports;

	if (typeof supports === 'function') {
		return supports.call(globalThis.CSS, 'color', value) ? value : undefined;
	}

	return HIGHLIGHT_COLOUR.test(value) ? value : undefined;
}

export class DomRenderer implements Renderer {
	private mountEl?: HTMLElement;
	private doc?: Document;
	private assets?: AssetResolver;
	private opts: DomRendererOptions;

	private rootEl?: HTMLDivElement;
	private boxEl?: HTMLDivElement;
	private cameraEl?: HTMLDivElement;
	/** Over the fx, so a `dark` or `flash` cannot hide it; follows the camera by hand. */
	private guidesEl?: HTMLDivElement;
	private fxStackEl?: HTMLDivElement;
	/** The "click to go on" cue — see `setWaitingForClick`. Laid over the stage box. */
	private waitCueEl?: HTMLDivElement;
	private waitingForClick = false;
	/** Video entities play (player). The editor turns it off — see `setVideoPlayback`. */
	private videoPlayback = true;
	/** Muted with the rest of the sound (`setMuted`). */
	private videoMuted = false;
	/** Two containers, drawn in order: the backdrop, then every entity in one z space. */
	private bgLayerEl?: HTMLDivElement;
	private entityLayerEl?: HTMLDivElement;
	/** Bubbles with `under:`, by the entity drawn over them. */
	private underEls = new Map<EntityId, HTMLDivElement>();

	private entities = new Map<EntityId, EntityRecord>();
	/** Entity id -> its index in the CURRENT stage's `entities` record. Ties break on it. */
	private keyOrder = new Map<EntityId, number>();
	private fxEls = new Map<string, HTMLDivElement>();
	private bgEl?: HTMLElement;
	/**
	 * The trailing copy a `scroll_infinite_*` motion needs.
	 *
	 * An <img> does not tile, so a seamless loop is two copies a whole frame apart, sliding
	 * together: as one leaves, the other is exactly where it started. Built only for those
	 * motions — every other one is a single element and a transform.
	 */
	private bgTwinEl?: HTMLImageElement;
	/** The backdrop's effect overlay, when the bg asset carries one. */
	private bgFxEl?: HTMLElement;
	private bgId?: string;

	private box: StageBox = {left: 0, top: 0, width: 0, height: 0};
	private camera: Camera = {at: {x: 0, y: 0}, zoom: 1};
	/** See `setViewScale`. */
	private viewScale = 1;
	/** See `setRate`. */
	private rate = 1;

	private observer?: ResizeObserver;
	private windowResize?: () => void;
	private resizeWindow?: Window & typeof globalThis;
	private listeners = new Set<() => void>();

	/** Guards against an in-flight `apply()` writing DOM after a newer one started. */
	private applyGen = 0;

	private charCache = new Map<string, Character | undefined>();
	private urlCache = new Map<string, string | undefined>();
	private metaCache = new Map<string, AssetMeta | undefined>();

	/**
	 * Built lazily: a renderer mounted in jsdom, or one that never meets a scene with sound,
	 * should not create audio machinery to hold nothing.
	 */
	private deck?: SoundDeck;
	/** The shared deck's unsubscribe from refusals. Only set while one is in use. */
	private unlistenDeck?: () => void;
	private mutedWanted = true;
	private blockedSound = false;
	private cues = 0;

	constructor(options: DomRendererOptions = {}) {
		this.opts = options;
	}

	// -----------------------------------------------------------------------
	// Renderer contract
	// -----------------------------------------------------------------------

	async mount(el: HTMLElement, assets: AssetResolver): Promise<void> {
		this.destroy();

		this.mountEl = el;
		this.doc = this.opts.document ?? el.ownerDocument ?? globalThis.document;
		this.assets = assets;

		injectStyles(this.doc);
		injectEffectSupport(this.doc);

		// The mount is the coordinate space `measure()` reports in, so it has to be a
		// containing block.
		if (!el.style.position) {
			el.style.position = 'relative';
		}

		const root = this.el('div', 'sliders-root');

		root.dataset.guides = String(!!this.opts.guides);

		if (this.viewScale < 1) {
			root.dataset.overscan = 'true';
		}

		const box = this.el('div', 'sliders-stage-box');
		const camera = this.el('div', 'sliders-camera');

		// The backdrop is not an entity and must never be sorted with them, so it keeps a
		// container of its own. Everything else shares ONE, which is what lets z decide the
		// whole stage instead of only a slice of it.
		const bgLayer = this.el('div', 'sliders-layer');
		const entityLayer = this.el('div', 'sliders-layer');

		bgLayer.dataset.layer = 'bg';
		entityLayer.dataset.layer = 'entities';
		this.bgLayerEl = bgLayer;
		this.entityLayerEl = entityLayer;
		camera.append(bgLayer, entityLayer);

		const fxStack = this.el('div', 'sliders-fx-stack');
		const guides = this.el('div', 'sliders-guides');

		guides.setAttribute('aria-hidden', 'true');
		guides.append(...this.gridLines());
		box.append(camera, fxStack, guides);
		root.appendChild(box);

		// A sibling of the box, not a child: the box clips and contains paint, so anything
		// inside it sorts UNDER the dialogue layer's 50, and a narration bar spanning the
		// bottom of the stage would cover the cue exactly where it sits.
		const waitCue = this.el('div', 'sliders-wait-cue');

		waitCue.setAttribute('aria-hidden', 'true');
		waitCue.innerHTML = WAIT_CUE_SVG;

		if (this.waitingForClick) {
			waitCue.dataset.shown = 'true';
		}

		root.appendChild(waitCue);
		this.waitCueEl = waitCue;
		el.appendChild(root);

		this.rootEl = root;
		// Stated from the start, not only once something flips it: "no attribute" would be
		// indistinguishable from "not muted" to anything reading this from outside.
		root.dataset.muted = String(this.mutedWanted);
		this.boxEl = box;
		this.cameraEl = camera;
		this.guidesEl = guides;
		this.fxStackEl = fxStack;

		// One delegated listener on the root, the way the dialogue layer has one on its own
		// root: entities come and go on every beat, and a listener per sprite would have to
		// be torn down in three places that can each be missed.
		root.addEventListener('click', this.handleLinkClick);
		root.addEventListener('keydown', this.handleLinkKey);
		this.doc.fonts?.addEventListener?.('loadingdone', this.handleFonts);

		this.observeResize(el);
		this.relayout();
	}

	/**
	 * A click on an entity carrying a `link:`.
	 *
	 * `preventDefault` + the same `[data-sliders-link]` lookup the dialogue layer uses, so a
	 * host binds ONE handler and gets bubble links and stage links alike. The host decides
	 * what a click means — the player navigates, the editor opens the passage on ctrl-click
	 * and otherwise does nothing, because following a link there would throw away the beat
	 * being staged.
	 */
	private handleLinkClick = (event: MouseEvent) => {
		if (!this.opts.onLink) {
			return;
		}

		const el = (event.target as HTMLElement | null)?.closest?.(
			'[data-sliders-link]'
		) as HTMLElement | null;

		if (!el) {
			return;
		}

		event.preventDefault();
		this.opts.onLink(
			el.dataset.slidersLink ?? '',
			el.dataset.slidersTarget,
			event
		);
	};

	/**
	 * Enter or Space on a focused entity link.
	 *
	 * The handler wants a MouseEvent (a host reads its modifier keys), and a KeyboardEvent
	 * is not one — so the key press is turned into a real click on the element, which then
	 * arrives through `handleLinkClick` carrying the modifiers the reader actually held.
	 * One path to navigation rather than two that can disagree.
	 */
	private handleLinkKey = (event: KeyboardEvent) => {
		if (event.key !== 'Enter' && event.key !== ' ') {
			return;
		}

		const el = (event.target as HTMLElement | null)?.closest?.(
			'[data-sliders-link]'
		) as HTMLElement | null;

		if (!el) {
			return;
		}

		event.preventDefault();
		el.click();
	};

	/** Words are fitted by measuring them: a face that lands late is measured again. */
	private handleFonts = () => {
		for (const rec of this.entities.values()) {
			if (rec.res?.entity.text?.say !== undefined) {
				rec.assetId = undefined;
				this.setContent(rec, rec.res);
				this.applyPoseFit(rec, rec.res);
			}
		}
	};

	async apply(stage: Stage, transitions: Transition[] = []): Promise<void> {
		if (!this.mountEl || !this.doc) {
			return;
		}

		const gen = ++this.applyGen;
		const durations = indexTransitions(transitions, this.rate);

		// Resolve everything async FIRST. After this awaits, `measure()` must be correct
		// immediately, so nothing below may await.
		const resolved = await this.resolveAll(stage);

		if (gen !== this.applyGen || !this.mountEl) {
			return; // A newer apply() overtook us.
		}

		this.camera = normalizeCamera(stage.camera);

		// Recorded here, not in syncEntities: assignZ() needs the order the author wrote in
		// THIS scene, and the entity Map is keyed by first appearance.
		this.keyOrder = new Map(
			Object.keys(stage.entities ?? {}).map((id, index) => [id, index])
		);

		this.syncBg(
			stage.bg,
			durations.duration('bg'),
			durations.ease('bg')
		);
		// After syncBg, always: the motion rides on whatever element that just decided on,
		// and a backdrop swap builds a new <img> with no animation on it.
		this.syncBgFx(stage.bgFx);
		this.syncEntities(resolved, durations);
		this.startSpins(transitions, durations);
		this.syncFx(stage.fx ?? []);
		// No duration: each track carries its own `fade`, so the music transition is a
		// signal that something changed and nothing more.
		this.syncMusic(stage.music);
		this.syncCamera(durations.duration('camera'), durations.ease('camera'));

		this.notify();
	}

	/**
	 * The character an entity is drawing, if it is drawing one.
	 *
	 * Exposed for the dialogue layer's benefit: a character carries its own `bubble:`
	 * defaults, and whoever builds a bubble spec has to merge those under the beat's own
	 * style. The renderer is the only thing that has already resolved the manifest, so
	 * asking it is cheaper than every caller resolving the cast a second time.
	 */
	characterOf(entityId: EntityId): Character | undefined {
		return this.entities.get(entityId)?.character;
	}

	measure(entityId: EntityId, anchor: string): Vec2 | null {
		const rec = this.entities.get(entityId);

		if (!rec) {
			return null;
		}

		const frac = this.anchorFraction(rec, anchor);
		const crop = rec.res && cropOf(rec.res);

		// An anchor is pinned on the whole picture, the box is only the part that shows.
		return frac
			? this.pointOf(
					rec,
					crop
						? {x: (frac.x - crop.x) / crop.w, y: (frac.y - crop.y) / crop.h}
						: frac
			  )
			: null;
	}

	/**
	 * The entity's box as the eye sees it — four corners in MOUNT px, turned, flipped and
	 * through the camera exactly like `measure()` — and whether it is a character.
	 *
	 * For a tail that reaches for the NEAREST part of an object rather than for an anchor,
	 * and for the default that tells the two apart: a character grows a tail, an object
	 * does not. `cast` is the same test `metricsFor` sizes the sprite by.
	 */
	outline(
		entityId: EntityId
	): {corners: Vec2[]; centre: Vec2; cast: boolean} | null {
		const rec = this.entities.get(entityId);

		if (!rec) {
			return null;
		}

		return {
			cast: !!rec.character || rec.entity.kind === 'cast',
			centre: this.pointOf(rec, {x: 0.5, y: 0.5}),
			corners: [
				{x: 0, y: 0},
				{x: 1, y: 0},
				{x: 1, y: 1},
				{x: 0, y: 1}
			].map(frac => this.pointOf(rec, frac))
		};
	}

	/** A fraction of an entity's sprite box, in MOUNT px. */
	private pointOf(rec: EntityRecord, frac: Frac2): Vec2 {
		// Sprite box -> BOX px, mirrored about the origin when flipped...
		const inBox = anchorPointInRect(
			rec.rect,
			rec.metrics.origin,
			frac,
			!!rec.entity.flip
		);

		// ...turned about the origin the way the element's own `rotate()` turns it, so a
		// bubble stays on the shoulder of a character who is leaning...
		const turned = rotatePoint(
			inBox,
			originPointInRect(rec.rect, rec.metrics.origin),
			rec.entity.rot ?? 0
		);

		// ...then through the camera, then out of the box into MOUNT px.
		return boxToMount(this.box, applyCamera(this.box, this.camera, turned));
	}

	destroy(): void {
		this.applyGen++;
		// A detached <video> keeps playing its sound; stop every one first.
		for (const rec of this.entities.values()) {
			rec.video?.stop();
		}
		// Before anything else: a stage that is going away must not be heard from again, and
		// an <audio> element is not attached to the DOM this tears down, so removing the
		// root would not stop it.
		// A SHARED deck is the exception: it belongs to whoever passed it in and is meant to
		// outlive this renderer (the player's next passage carries the music on).
		if (this.opts.deck) {
			this.unlistenDeck?.();
			this.unlistenDeck = undefined;
		} else {
			this.deck?.stop();
		}

		this.deck = undefined;
		this.blockedSound = false;
		this.observer?.disconnect();
		this.observer = undefined;

		if (this.windowResize) {
			// Whichever window the listener went onto--see `observeResize`.
			(this.resizeWindow ?? globalThis).removeEventListener?.(
				'resize',
				this.windowResize
			);
			this.windowResize = undefined;
			this.resizeWindow = undefined;
		}

		for (const rec of this.entities.values()) {
			if (rec.exitTimer !== undefined) {
				clearTimeout(rec.exitTimer);
			}

			this.stopAnim(rec);
			this.dropGrade(rec);
			this.dropParticles(rec);
		}

		this.rootEl?.removeEventListener('click', this.handleLinkClick);
		this.rootEl?.removeEventListener('keydown', this.handleLinkKey);
		this.doc?.fonts?.removeEventListener?.('loadingdone', this.handleFonts);
		this.rootEl?.remove();
		this.rootEl = undefined;
		this.boxEl = undefined;
		this.cameraEl = undefined;
		this.guidesEl = undefined;
		this.fxStackEl = undefined;
		this.waitCueEl = undefined;
		this.bgFxEl?.remove();
		this.bgFxEl = undefined;
		this.bgLayerEl = undefined;
		this.entityLayerEl = undefined;
		this.underEls.clear();
		this.entities.clear();
		this.fxEls.clear();
		this.bgEl = undefined;
		this.bgTwinEl = undefined;
		this.bgId = undefined;
		this.mountEl = undefined;
		this.listeners.clear();
	}

	// -----------------------------------------------------------------------
	// Extras beyond the Renderer contract, used by DialogueLayer and the preview
	// -----------------------------------------------------------------------

	/** The letterboxed stage rect, in MOUNT px. Bubbles clamp themselves to this. */
	stageBox(): StageBox {
		return {...this.box};
	}

	/**
	 * An entity's on-screen rect in MOUNT px, camera applied. null when it is not on stage.
	 *
	 * The visual editor hit-tests by rectangle rather than by DOM event — `.sliders-entity` is
	 * `pointer-events: none` and the overlay sits above the stage anyway. Built from the same
	 * pure functions `measure()` uses, so a handle can never drift away from the sprite.
	 *
	 * A flip does NOT move this rect: `scaleX(-1)` mirrors the sprite about its own
	 * transform-origin, which is the origin fraction, so the box it occupies is unchanged for
	 * a centred origin and only its CONTENT mirrors for an off-centre one.
	 */
	rectOf(entityId: EntityId): Rect | null {
		const rec = this.entities.get(entityId);

		if (!rec) {
			return null;
		}

		const topLeft = boxToMount(
			this.box,
			applyCamera(this.box, this.camera, {x: rec.rect.left, y: rec.rect.top})
		);
		// The camera zoom scales size as well as position — the layer stack is one
		// `scale(zoom)` transform, so the sprite inside it grows with it.
		const zoom = safeZoom(this.camera.zoom);

		return {
			left: topLeft.x,
			top: topLeft.y,
			width: rec.rect.width * zoom,
			height: rec.rect.height * zoom
		};
	}

	/** Fired after every apply() and every resize relayout. Returns an unsubscribe. */
	subscribe(fn: () => void): () => void {
		this.listeners.add(fn);

		return () => this.listeners.delete(fn);
	}

	/**
	 * Draw the stage smaller than the mount and stop clipping it (editor only).
	 *
	 * The editor's zoomed-out view: the stage box shrinks about the mount's centre and the
	 * mount around it becomes visible off-stage room, so a sprite parked outside the frame
	 * (waiting to walk on, or dragged off by accident) is drawn and can be grabbed. The
	 * player never calls this — off stage is off stage there. 1 is the ordinary letterbox.
	 */
	setViewScale(scale: number): void {
		const next = Number.isFinite(scale) && scale > 0 ? Math.min(scale, 1) : 1;

		if (next === this.viewScale) {
			return;
		}

		this.viewScale = next;

		if (this.rootEl) {
			if (next < 1) {
				this.rootEl.dataset.overscan = 'true';
			} else {
				delete this.rootEl.dataset.overscan;
			}
		}

		this.relayout();
	}

	/**
	 * Jump every running CSS transition on the stage to its end.
	 *
	 * A reader's click while a beat is still moving finishes the move instead of skipping
	 * past it (spec 02, "Timing"). Re-applying the same stage with zero durations cannot do
	 * this: nothing changes value, so a running transition keeps running. Animations (motion
	 * loops, bubble enters) are not transitions and are left alone.
	 */
	finishTransitions(): void {
		const root = this.mountEl;

		if (!root || typeof root.getAnimations !== 'function') {
			return;
		}

		for (const animation of root.getAnimations({subtree: true})) {
			if (typeof CSSTransition !== 'undefined' && animation instanceof CSSTransition) {
				animation.finish();
			}
		}

		for (const rec of this.entities.values()) {
			rec.spin?.finish();
		}
	}

	/**
	 * `spin:` — whole turns in place, on the ART and through the `rotate` property.
	 *
	 * Not on the box: a CSS transition from no `rotate()` to `rotate(360deg)` draws nothing,
	 * and an animation of the box's `transform` stops the move and zoom transition under it.
	 * Nothing is left behind: a whole turn ends where it began.
	 */
	private startSpins(transitions: Transition[], durations: TransitionIndex): void {
		for (const {entityId, kind, to} of transitions) {
			const rec = kind === 'spin' && entityId ? this.entities.get(entityId) : undefined;
			const seconds = rec ? durations.duration('spin', entityId) : 0;
			const turns = Number(to);

			if (
				!rec ||
				rec.exiting ||
				rec.entity.fit ||
				seconds <= 0 ||
				!turns ||
				typeof rec.art.animate !== 'function'
			) {
				continue;
			}

			// The art sits inside the mirror, which would reverse the turn.
			const degrees = 360 * turns * (rec.entity.flip ? -1 : 1);
			// The art fills the box, so the box's origin is the art's.
			const transformOrigin = rec.el.style.transformOrigin;
			const frames = [
				{rotate: '0deg', transformOrigin},
				{rotate: `${degrees}deg`, transformOrigin}
			];
			const duration = seconds * 1000;

			rec.spin?.cancel();

			try {
				rec.spin = rec.art.animate(frames, {
					duration,
					easing: durations.ease('spin', entityId)
				});
			} catch {
				// A curve this browser does not know. A CSS transition ignores it; this throws.
				rec.spin = rec.art.animate(frames, {duration});
			}
		}
	}

	/**
	 * Everything with an end, at its end: transitions, entrances, a `pose:` list that plays
	 * once, whatever is on its way out. Endless loops run on.
	 *
	 * For a jump into the middle of a scene (`SlidersStage.rewind`), after an `apply()` with
	 * no transitions: the stage as it stands when nothing is moving any more.
	 */
	settle(): void {
		for (const rec of [...this.entities.values()]) {
			if (rec.exiting) {
				this.finishExit(rec);
				continue;
			}

			this.finishGradeGhost(rec);

			if (rec.anim?.loop === 'once') {
				clearTimeout(rec.anim.timer);
				rec.anim.index = rec.anim.steps.length - 1;
				this.drawStep(rec);
			}
		}

		for (const ghost of this.rootEl?.querySelectorAll('.sliders-ghost') ?? []) {
			ghost.remove();
		}

		for (const bg of this.bgLayerEl?.querySelectorAll('.sliders-bg') ?? []) {
			if (bg !== this.bgEl && bg !== this.bgTwinEl && bg !== this.bgFxEl) {
				bg.remove();
			}
		}

		for (const animation of this.mountEl?.getAnimations?.({subtree: true}) ?? []) {
			if (animation.effect?.getComputedTiming().endTime !== Infinity) {
				animation.finish();
			}
		}
	}

	/** Music for a jump. Before the `apply()` of the same stage. See `SoundDeck.jump`. */
	jumpMusic(music: Stage['music'], elapsed: Record<string, number>): void {
		this.soundDeck()?.jump(music, elapsed);
	}

	/**
	 * Play the stage's own moves slower: 0.5 takes twice as long. From the next `apply()` on.
	 * CSS loops and animated files keep their pace.
	 */
	setRate(rate: number): void {
		this.rate = rate > 0 ? rate : 1;
	}

	/**
	 * Show or hide the "waiting for you" cue: a hand, bottom right of the stage.
	 *
	 * The host says when — only it knows whether a timer is about to advance the beat. The
	 * player shows it on every wait for a click, the editor while playback
	 * waits on `autoAdvance: 0`. Pointer-transparent: the click that answers it lands on
	 * whatever the host already listens on. Remembered across a remount.
	 */
	setWaitingForClick(on: boolean): void {
		this.waitingForClick = on;

		if (!this.waitCueEl) {
			return;
		}

		if (on) {
			this.waitCueEl.dataset.shown = 'true';
		} else {
			delete this.waitCueEl.dataset.shown;
		}
	}

	setGuides(on: boolean): void {
		this.opts.guides = on;

		if (this.rootEl) {
			this.rootEl.dataset.guides = String(on);
		}
	}

	/**
	 * Drop cached resolver answers. The editor asset store is mutable — a character edited or
	 * an asset added after we cached a miss would otherwise never appear.
	 */
	invalidate(id?: string): void {
		if (id === undefined) {
			this.charCache.clear();
			this.urlCache.clear();
			this.metaCache.clear();
			this.forgetBg();

			return;
		}

		this.charCache.delete(id);
		this.urlCache.delete(id);
		this.metaCache.delete(id);

		if (id === this.bgId) {
			this.forgetBg();
		}
	}

	/**
	 * Make the next `syncBg` rebuild the backdrop even though the scene still asks for the
	 * same asset.
	 *
	 * `syncBg` early-returns on an unchanged id, which is right for every ordinary apply —
	 * rebuilding would remount the `<img>` and restart an animated WebP on every keystroke.
	 * It is wrong after an invalidate, which is the caller saying the bytes behind that id
	 * have moved: the object URL on screen has been revoked, so the backdrop is showing a
	 * broken image and no amount of re-applying the same stage would replace it.
	 *
	 * Only the id is forgotten, not the element. `syncBg` drops whatever the last backdrop
	 * left behind, so handing it a live `bgEl` is what gets the stale picture removed.
	 */
	private forgetBg(): void {
		this.bgId = undefined;
	}

	// -----------------------------------------------------------------------
	// Asset resolution
	// -----------------------------------------------------------------------

	private async resolveAll(stage: Stage): Promise<Map<EntityId, ResolvedEntity>> {
		const out = new Map<EntityId, ResolvedEntity>();
		const list = Object.values(stage.entities ?? {}).filter(Boolean);

		await Promise.all([
			// The background rides along so syncBg() never has to await, and so a whole stage
			// arrives on screen in one frame instead of two. Its META rides along too, for
			// the same reason: `setBackdrop` is synchronous and an effect that had to be
			// awaited would land a frame after the picture it belongs to.
			stage.bg ? this.url(stage.bg) : Promise.resolve(undefined),
			stage.bg ? this.meta(stage.bg) : Promise.resolve(undefined),
			...list.map(async entity => {
				out.set(entity.id, await this.resolveEntity(entity));
			})
		]);

		return out;
	}

	/**
	 * Cast first, asset second — which is the order an `auto` entity (an `entities:` entry,
	 * kind unknown to the parser) has to be tried in. A declared `cast:` still fails loudly
	 * when the character is missing; `auto` only falls through.
	 */
	private async resolveEntity(entity: StageEntity): Promise<ResolvedEntity> {
		if (entity.group?.length) {
			return {
				entity,
				members: await Promise.all(
					entity.group.map(member => this.resolveEntity(memberEntity(member)))
				)
			};
		}

		// Words and linked videos have no asset: the ref is never looked up.
		if (entity.text?.say !== undefined) {
			return {
				assetId: `text:${textKey(entity.text)}`,
				entity,
				meta: textMeta(entity.text)
			};
		}

		if (entity.video?.url) {
			return {
				assetId: `video:${entity.video.url}`,
				entity,
				meta: VIDEO_META,
				url: entity.video.url
			};
		}

		if (entity.kind === 'cast' || entity.kind === 'auto') {
			const character = await this.character(entity.ref);

			if (character) {
				return await this.resolveCast(entity, character);
			}

			if (entity.kind === 'cast') {
				return {
					entity,
					placeholderId: entity.ref,
					placeholderLabel: `? character\n${entity.ref}`
				};
			}
		}

		const url = await this.url(entity.ref);
		const meta = await this.meta(entity.ref);
		const what = entity.kind === 'auto' ? 'entity' : 'asset';

		return {
			entity,
			assetId: entity.ref,
			url,
			meta,
			placeholderId: url ? undefined : entity.ref,
			placeholderLabel: url ? undefined : `? ${what}\n${entity.ref}`
		};
	}

	private async resolveCast(
		entity: StageEntity,
		character: Character
	): Promise<ResolvedEntity> {
		const still = await this.resolvePose(entity, character, entity.pose);

		if (!entity.steps?.length) {
			return this.resolvePoseSteps(still, character);
		}

		// Resolve the whole list up front, so a tick is synchronous DOM work. Each step is
		// a ResolvedEntity of its own, carrying the entity the step effectively stages —
		// which makes a tick exactly the same code path as an ordinary update.
		//
		// A step that names a pose which is itself an image sequence shows that pose's
		// FIRST image for its hold. Two clocks on one sprite is rarely what an author means,
		// and the scene's list is the one they wrote here.
		const steps: ResolvedStep[] = [];

		for (const step of entity.steps) {
			steps.push({
				res: await this.resolvePose(
					applySceneStep(entity, step),
					character,
					step.name
				),
				seconds: Math.max(
					MIN_STEP_SECONDS,
					step.dur ?? DEFAULT_STEP_SECONDS
				),
				/** A step with no `at` of its own must not glide anywhere. */
				moves: step.at !== undefined,
				// Resolved as a `move`, because that is what a step's glide IS: the sprite
				// travels while its poses swap.
				...(step.ease !== undefined
					? {ease: cssEase(step.ease, 'move')}
					: {})
			});
		}

		const loop = entity.poseLoop ?? 'all';

		return {
			...still,
			animKey: `scene\u0000${loop}\u0000${JSON.stringify(entity.steps)}`,
			loop,
			steps
		};
	}

	/**
	 * A pose that is an image sequence, as steps on the same clock a scene's list uses.
	 *
	 * The character owns this animation, so it runs whatever the scene says around it — a
	 * breathing idle breathes through every line. `loop: false` holds the last image.
	 * Steps swap images only: they never move the sprite, so the entity's own placement
	 * (and any glide the beat started) is left alone.
	 */
	private async resolvePoseSteps(
		still: ResolvedEntity,
		character: Character
	): Promise<ResolvedEntity> {
		const pose = still.poseName ? character.poses?.[still.poseName] : undefined;

		// `walk#3` asked for one image of the pose, not for the pose to play.
		if (!pose?.steps?.length || still.oneImage) {
			return still;
		}

		const steps: ResolvedStep[] = [];

		for (const step of pose.steps) {
			const url = await this.url(step.asset);

			steps.push({
				moves: false,
				res: {
					...still,
					assetId: step.asset,
					fit: step.fit ?? pose.fit,
					placeholderId: url ? undefined : step.asset,
					placeholderLabel: url ? undefined : `? asset\n${step.asset}`,
					url
				},
				seconds: Math.max(MIN_STEP_SECONDS, step.dur ?? DEFAULT_STEP_SECONDS)
			});
		}

		const loop: PoseLoop = pose.loop === false ? 'once' : 'all';

		return {
			...still,
			animKey: `pose\u0000${still.poseName}\u0000${loop}\u0000${JSON.stringify(
				pose.steps
			)}`,
			loop,
			steps
		};
	}

	/** One pose of one character, resolved for the entity that is wearing it. */
	private async resolvePose(
		entity: StageEntity,
		character: Character,
		wanted: string | undefined
	): Promise<ResolvedEntity> {
		// `walk#3`: one image of a pose, not the pose. What a compiled walk names, because a
		// step naming a stepped pose only ever shows its first image. An exact pose name
		// wins, so a pose somebody really called `a#1` still resolves to itself.
		const image =
			wanted && !(wanted in (character.poses ?? {}))
				? splitPoseImage(wanted)
				: undefined;
		const poseName = pickPoseName(character, image ? image.pose : wanted);
		const pose = poseName ? character.poses?.[poseName] : undefined;
		// A pose with steps stands on its first image until `resolvePoseSteps` takes over.
		const first = pose?.steps?.[image?.index ?? 0];
		const assetId = first
			? first.asset
			: image && image.index > 0
			? undefined
			: pose?.asset;

		if (!pose || !assetId) {
			const missingPose = `${entity.ref}/${wanted ?? DEFAULT_POSE_NAME}`;

			return {
				entity,
				character,
				placeholderId: missingPose,
				placeholderLabel: `? pose\n${missingPose}`
			};
		}

		const url = await this.url(assetId);

		return {
			entity,
			character,
			assetId,
			url,
			fit: first?.fit ?? pose.fit,
			poseName,
			...(image ? {oneImage: true} : {}),
			placeholderId: url ? undefined : assetId,
			placeholderLabel: url ? undefined : `? asset\n${assetId}`
		};
	}

	/** Every resolver call is wrapped: a throwing resolver must degrade, never blank. */
	private async character(id: string): Promise<Character | undefined> {
		if (this.charCache.has(id)) {
			return this.charCache.get(id);
		}

		let value: Character | undefined;

		try {
			value = await this.assets?.character(id);
		} catch {
			value = undefined;
		}

		this.charCache.set(id, value);

		return value;
	}

	private async url(id: string): Promise<string | undefined> {
		if (this.urlCache.has(id)) {
			return this.urlCache.get(id);
		}

		let value: string | undefined;

		try {
			value = await this.assets?.url(id);
		} catch {
			value = undefined;
		}

		this.urlCache.set(id, value);

		return value;
	}

	private async meta(id: string): Promise<AssetMeta | undefined> {
		if (this.metaCache.has(id)) {
			return this.metaCache.get(id);
		}

		let value: AssetMeta | undefined;

		try {
			value = await this.assets?.meta(id);
		} catch {
			value = undefined;
		}

		this.metaCache.set(id, value);

		return value;
	}

	// -----------------------------------------------------------------------
	// Reconciliation
	// -----------------------------------------------------------------------

	private syncEntities(
		resolved: Map<EntityId, ResolvedEntity>,
		durations: TransitionIndex
	): void {
		// Depart: anything we hold that the new stage does not.
		for (const [id, rec] of this.entities) {
			if (!resolved.has(id) && !rec.exiting) {
				this.exitEntity(
					rec,
					durations.duration('exit', id),
					durations.ease('exit', id)
				);
			}
		}

		for (const [id, res] of resolved) {
			const existing = this.entities.get(id);

			if (existing) {
				this.updateEntity(existing, res, durations);
			} else {
				this.createEntity(
					id,
					res,
					durations.duration('enter', id),
					durations.ease('enter', id)
				);
			}
		}

		this.assignZ();

		// What the stage BELIEVES is clickable, for the same reason `data-music` exists: a
		// link is invisible until somebody hovers it, so without this "is this door a way
		// out" is unanswerable from outside.
		let links = 0;

		for (const res of resolved.values()) {
			if (res.entity.link?.to !== undefined || res.entity.link?.name !== undefined) {
				links++;
			}
		}

		if (this.rootEl) {
			this.rootEl.dataset.linkCount = String(links);
		}
	}

	private createEntity(
		id: EntityId,
		res: ResolvedEntity,
		duration: number,
		ease = cssEase(undefined, 'enter')
	): void {
		const el = this.el('div', 'sliders-entity');
		const art = this.el('div', 'sliders-entity-art');

		el.appendChild(art);

		// Stable hooks the e2e suite selects on. Do not rename.
		el.dataset.entityId = id;
		el.dataset.kind = res.entity.kind;
		this.syncPlane(el, res.entity);
		this.syncLink(el, res.entity);

		const rec: EntityRecord = {
			id,
			el,
			art,
			entity: res.entity,
			character: res.character,
			poseName: res.poseName,
			metrics: this.metricsFor(res),
			rect: {left: 0, top: 0, width: 0, height: 0},
			exiting: false
		};

		this.entities.set(id, rec);
		rec.res = res;
		this.setContent(rec, res);
		this.applyPoseFit(rec, res);
		this.syncVideo(rec, res);
		this.applyEffect(rec, res);
		// Snapped: the enter fade is the arrival, and a grade fading in under it would read
		// as the sprite changing colour on its way in.
		this.syncGrade(rec, res.entity, 0);
		this.entityLayerEl?.appendChild(el);
		// After the box is in the layer: the particle canvas goes right after it.
		this.applyParticles(rec, res);

		const endZoom = (event: TransitionEvent) => {
			if (event.target === el && event.propertyName === 'transform') {
				this.endZoom(rec);
			}
		};

		el.addEventListener('transitionend', endZoom);
		el.addEventListener('transitioncancel', endZoom);

		// Enter: fade + slight rise. Snap into the start pose with transitions off, force a
		// reflow so the browser has something to animate FROM, then transition to the target.
		this.layout(rec, 0, {rise: ENTER_RISE * this.box.height, opacity: 0});
		void el.offsetWidth;
		this.layout(rec, duration, undefined, ease);
		this.syncAnim(rec, res, duration, ease);
	}

	/**
	 * `data-fit` — what the stylesheet hangs the full-bleed rules off, and what the editor
	 * and the e2e suite read to tell a plane from a sprite without re-deriving it.
	 *
	 * Removed rather than emptied when an entity stops being a plane: `[data-fit]` matches
	 * an empty value too, so a stale attribute would keep a sprite stretched across the
	 * stage with nothing in the CSS to say why.
	 */
	private syncPlane(el: HTMLElement, entity: StageEntity): void {
		if (entity.fit) {
			el.dataset.fit = entity.fit;
		} else {
			delete el.dataset.fit;
		}

		// A squeezed sprite's picture has to FILL its box: the default `contain` would keep
		// the art's own shape inside the stretched box and the squeeze would do nothing.
		const stretch = entity.stretch;

		if (stretch && (stretch.x !== 1 || stretch.y !== 1)) {
			el.dataset.stretch = `${stretch.x} ${stretch.y}`;
		} else {
			delete el.dataset.stretch;
		}
	}

	/**
	 * The clickable half of an entity: `link:` and `highlight:`.
	 *
	 * Attribute names are the dialogue layer's, on purpose (`dialogue.ts` renderRichText) —
	 * a bubble link and a door are one contract, so one `closest('[data-sliders-link]')`
	 * serves both and a host cannot wire up one and forget the other.
	 *
	 * `data-sliders-link` carries the NAME when the author named a `links:` entry, because
	 * that is what the player looks up in its already-`if:`-filtered map; `data-sliders-target`
	 * carries the resolved passage, and wins where it is set. An `<a>` would be the obvious
	 * element for this, but an entity is a positioned box holding an <img> and nesting one
	 * would put a second element between the box and the sprite that every geometry function
	 * here measures.
	 */
	private syncLink(el: HTMLElement, entity: StageEntity): void {
		const link = entity.link;

		if (link?.to === undefined && link?.name === undefined) {
			delete el.dataset.slidersLink;
			delete el.dataset.slidersTarget;
			delete el.dataset.highlight;
			delete el.dataset.pulse;
			el.removeAttribute('role');
			el.removeAttribute('tabindex');
			return;
		}

		el.dataset.slidersLink = link.name ?? link.to ?? '';

		if (link.to !== undefined) {
			el.dataset.slidersTarget = link.to;
		} else {
			delete el.dataset.slidersTarget;
		}

		// The token ALWAYS reaches the DOM, so a story stylesheet can paint any word it
		// likes; a word that is also a real CSS colour additionally becomes the custom
		// property the default glow reads, so `highlight: gold` needs no stylesheet at all.
		if (entity.highlight) {
			const colour = highlightColour(entity.highlight);

			el.dataset.highlight = entity.highlight;

			if (colour) {
				el.style.setProperty('--sliders-highlight', colour);
			} else {
				el.style.removeProperty('--sliders-highlight');
			}
		} else {
			delete el.dataset.highlight;
			el.style.removeProperty('--sliders-highlight');
		}

		if (entity.pulse) {
			el.dataset.pulse = '';
		} else {
			delete el.dataset.pulse;
		}

		// Reachable by keyboard, and announced as what it is. The stage is a picture to a
		// screen reader otherwise, and a door that only a mouse can open is a dead end.
		el.setAttribute('role', 'link');
		el.setAttribute('tabindex', '0');
	}

	private updateEntity(
		rec: EntityRecord,
		res: ResolvedEntity,
		durations: TransitionIndex
	): void {
		// Re-entering before its exit finished: cancel the removal, keep the element.
		if (rec.exiting) {
			if (rec.exitTimer !== undefined) {
				clearTimeout(rec.exitTimer);
				rec.exitTimer = undefined;
			}

			rec.exiting = false;
		}

		const prev = rec.entity;

		// ABOVE the syncAnim bail-out below: an entity running steps takes the early
		// return, and a link written after it would never update on a walking sprite.
		this.syncPlane(rec.el, res.entity);
		this.syncLink(rec.el, res.entity);

		rec.entity = res.entity;
		rec.character = res.character;
		rec.poseName = res.poseName;
		rec.metrics = this.metricsFor(res);
		rec.res = res;

		// One element carries position, mirror and size, and CSS gives it one
		// transition-duration AND one timing function, so the longest of the four supplies
		// both. A scale left out here would snap while the move glides, which is exactly
		// what listing width/height in the CSS transition is there to prevent.
		const {duration, ease} = durations.longest(ENTITY_TRANSFORM_KINDS, rec.id);

		// ABOVE the syncAnim bail-out too: a walking sprite still walks into the sunset.
		this.syncGrade(
			rec,
			res.entity,
			durations.duration('grade', rec.id),
			durations.ease('grade', rec.id)
		);

		// Steps still on their feet keep the screen: the stage's own `pose` is the list's
		// FIRST step, so drawing it here would flash step 1 on every keystroke. `syncAnim`
		// redraws the step the list is actually standing on, against the new base.
		if (this.syncAnim(rec, res, duration, ease)) {
			return;
		}

		this.setContent(
			rec,
			res,
			durations.duration('pose', rec.id),
			durations.ease('pose', rec.id)
		);
		this.applyPoseFit(rec, res);
		this.syncVideo(rec, res);
		this.applyEffect(rec, res);
		this.applyParticles(rec, res);
		this.layout(rec, duration, undefined, ease);
	}

	// -----------------------------------------------------------------------
	// Steps
	// -----------------------------------------------------------------------

	/**
	 * Start, keep or stop an entity's steps, and draw the step it stands on. Steps are the
	 * scene's own list or the pose's own sequence — one clock for both.
	 *
	 * Returns true when steps are running and have taken over the drawing, so the caller
	 * must not also paint the stage's single pose over them.
	 *
	 * Steps run on the renderer's own clock, not on the beat's: `dur:` is how long the
	 * reader looks at a moment, a step's `dur` is how fast the sprite's legs move, and a
	 * walk outlives the line that started it. Which is also why an unchanged list is left
	 * alone across applies — the editor re-applies on every keystroke, and a list restarted
	 * each time would never reach its second step.
	 */
	private syncAnim(
		rec: EntityRecord,
		res: ResolvedEntity,
		duration: number,
		ease?: string
	): boolean {
		const key = res.steps?.length ? res.animKey ?? '' : '';

		if (!key) {
			this.stopAnim(rec);
			return false;
		}

		if (rec.anim?.key === key) {
			// Same steps, possibly a moved entity: steps are re-resolved against the new
			// base, and the one on screen is redrawn where the base now puts it.
			rec.anim.steps = res.steps!;
			rec.anim.loop = res.loop ?? 'all';
			rec.anim.index = Math.min(rec.anim.index, res.steps!.length - 1);
			this.drawStep(rec, duration, ease);
			return true;
		}

		this.stopAnim(rec);
		rec.anim = {
			index: 0,
			key,
			loop: res.loop ?? 'all',
			steps: res.steps!
		};
		this.drawStep(rec, duration, ease);
		this.scheduleStep(rec);

		return true;
	}

	private stopAnim(rec: EntityRecord): void {
		if (rec.anim?.timer !== undefined) {
			clearTimeout(rec.anim.timer);
		}

		rec.anim = undefined;
	}

	/**
	 * Draw the step the list is standing on. Everything an ordinary update does, against
	 * the step's own resolved entity — so a step's `at`/`scale`/`flip` need no second code
	 * path to reach the screen.
	 *
	 * Steps swap HARD (`setContent` duration 0): a cross-fade is for a pose change the
	 * reader is meant to notice, and cross-fading ten steps a second is a blur.
	 */
	private drawStep(rec: EntityRecord, duration = 0, ease?: string): void {
		const anim = rec.anim;
		const step = anim?.steps[anim.index];

		if (!anim || !step) {
			return;
		}

		rec.entity = step.res.entity;
		rec.character = step.res.character;
		rec.poseName = step.res.poseName;
		rec.metrics = this.metricsFor(step.res);

		this.setContent(rec, step.res, 0);
		this.applyPoseFit(rec, step.res);
		this.applyEffect(rec, step.res);

		// A step that names an `at` GLIDES over its own hold, so a walk translates smoothly
		// while the poses swap. A step that names none inherits the entity's placement, and
		// must not re-animate a move the beat already finished.
		//
		// The step's own `ease` is the narrowest layer there is, and it applies only to the
		// glide it is about: a step that moves nowhere is still standing in the beat's
		// movement, so the beat's curve is the right one to leave on the element.
		this.layout(
			rec,
			step.moves ? step.seconds / this.rate : duration,
			undefined,
			step.moves ? step.ease ?? ease : ease
		);

		if (step.moves) {
			// The sprite is travelling, so the y that decides draw order is travelling too.
			this.assignZ();
		}
	}

	private scheduleStep(rec: EntityRecord): void {
		const anim = rec.anim;

		if (!anim) {
			return;
		}

		const current = anim.steps[anim.index];
		const last = anim.index >= anim.steps.length - 1;

		if (!current || (last && anim.loop === 'once')) {
			// `once` holds its final pose. Nothing more to schedule, and the state stays put
			// so a later apply with the same steps does not restart it.
			return;
		}

		anim.timer = setTimeout(() => {
			if (rec.anim !== anim || rec.exiting) {
				return;
			}

			anim.index = last ? 0 : anim.index + 1;
			this.drawStep(rec);
			this.scheduleStep(rec);
		}, (current.seconds * 1000) / this.rate);
	}

	private exitEntity(
		rec: EntityRecord,
		duration: number,
		ease = cssEase(undefined, 'exit')
	): void {
		// A departing sprite fades as it is; nothing is gained by cycling its legs into the
		// void, and the timer would outlive the element it draws to.
		this.stopAnim(rec);
		rec.exiting = true;
		rec.el.style.transitionDuration = `${duration}s`;
		rec.el.style.transitionTimingFunction = ease;
		rec.el.style.opacity = '0';

		if (duration <= 0) {
			this.finishExit(rec);
		} else {
			rec.exitTimer = setTimeout(() => this.finishExit(rec), duration * 1000);
		}
	}

	private finishExit(rec: EntityRecord): void {
		// Guard: updateEntity() may have revived it while we waited.
		if (!rec.exiting) {
			return;
		}

		clearTimeout(rec.exitTimer);
		rec.el.remove();
		rec.video?.stop();
		this.entities.delete(rec.id);
		this.dropGrade(rec);
		this.dropParticles(rec);
	}

	/**
	 * Point the element at the right image, or at a labelled placeholder. Only touches `src`
	 * when the asset actually changed — reassigning it restarts an animated webp.
	 */
	private setContent(
		rec: EntityRecord,
		res: ResolvedEntity,
		duration = 0,
		ease = cssEase(undefined, 'pose')
	): void {
		if (res.members) {
			this.syncMembers(rec, res);
			return;
		}

		if (rec.members) {
			this.dropMembers(rec);
		}

		const wantsPlaceholder = !!res.placeholderLabel;

		if (wantsPlaceholder) {
			if (rec.placeholderLabel === res.placeholderLabel) {
				return;
			}

			rec.video?.stop();
			rec.video = undefined;

			rec.art.replaceChildren();
			rec.img = undefined;
			rec.assetId = undefined;
			rec.url = undefined;
			rec.placeholderLabel = res.placeholderLabel;
			rec.placeholderId = res.placeholderId;

			const ph = this.el('div', 'sliders-placeholder');

			ph.dataset.assetId = res.placeholderId ?? res.entity.ref;
			ph.textContent = res.placeholderLabel ?? '?';
			rec.art.appendChild(ph);

			return;
		}

		if (rec.img && rec.assetId === res.assetId && rec.url === res.url) {
			return;
		}

		const previous = rec.img;

		rec.video?.stop();
		rec.video = res.entity.video?.url
			? new VideoHost(this.doc!, res.entity.video.url)
			: undefined;

		rec.placeholderLabel = undefined;
		rec.placeholderId = undefined;

		const img =
			rec.video?.el ??
			(res.entity.text?.say !== undefined
				? textPlate(this.doc!, this.rootEl, res.entity.text)
				: this.makeImage(res.url!));

		rec.art.replaceChildren();

		// Cross-fade pose swaps: the outgoing image rides along on top, fading out.
		if (previous && duration > 0) {
			previous.classList.add('sliders-ghost');
			previous.style.transitionDuration = `${duration}s`;
			previous.style.transitionTimingFunction = ease;
			rec.art.appendChild(img);
			rec.art.appendChild(previous);
			void previous.offsetWidth;
			previous.style.opacity = '0';
			setTimeout(() => previous.remove(), duration * 1000);
		} else {
			rec.art.appendChild(img);
		}

		rec.img = img;
		rec.assetId = res.assetId;
		rec.url = res.url;
	}

	/**
	 * A `group:`'s pictures, inside the group's own art.
	 *
	 * INSIDE is the feature: the box's opacity fades them as one flat picture (overlaps never
	 * show through), its `drop-shadow` glows round all of them, one link covers them, and a
	 * spin, a grade or a motion on the group works because each acts on the art or the box.
	 *
	 * Placed in PERCENT of the box, so a group that moves, grows or is mid-zoom needs none of
	 * this again. Nothing animates here: a beat cannot reach a member.
	 */
	private syncMembers(rec: EntityRecord, res: ResolvedEntity): void {
		if (!rec.members) {
			rec.video?.stop();
			rec.video = undefined;
			rec.art.replaceChildren();
			rec.img = undefined;
			rec.assetId = undefined;
			rec.url = undefined;
			rec.placeholderLabel = undefined;
			rec.placeholderId = undefined;
			rec.members = new Map();
		}

		const members = rec.members;
		const layout = this.groupLayout(res.members!);
		const wanted = new Set(res.members!.map(member => member.entity.id));
		const percent = (part: number, whole: number) =>
			`${whole > 0 ? (part / whole) * 100 : 0}%`;

		for (const [id, member] of members) {
			if (!wanted.has(id)) {
				this.dropGrade(member);
				member.el.remove();
				members.delete(id);
			}
		}

		res.members!.forEach((memberRes, index) => {
			const {entity} = memberRes;
			const {metrics, x, y} = layout.members[index];
			let member = members.get(entity.id);

			if (!member) {
				const el = this.el('div', 'sliders-entity sliders-member');
				const art = this.el('div', 'sliders-entity-art');

				el.dataset.memberId = entity.id;
				// Fills its box: that has the picture's own shape, until the whole group is squeezed.
				el.dataset.stretch = '';
				el.appendChild(art);
				member = {
					art,
					el,
					entity,
					exiting: false,
					id: entity.id,
					metrics,
					rect: {height: 0, left: 0, top: 0, width: 0}
				};
				members.set(entity.id, member);
			}

			const grown = res.entity.scale * (res.entity.stretch?.y ?? 1);

			member.entity = entity;
			member.res = memberRes;
			member.metrics = {
				...metrics,
				height: metrics.height * grown,
				width: metrics.width * grown
			};
			this.setContent(member, memberRes);
			this.applyPoseFit(member, memberRes);
			this.applyEffect(member, memberRes);
			this.syncCrop(member, 0, 'linear');
			this.syncGrade(member, entity, 0);

			const {origin} = metrics;
			const {style} = member.el;

			style.left = percent(x - origin.x * metrics.width - layout.left, layout.width);
			style.top = percent(y - origin.y * metrics.height - layout.top, layout.height);
			style.width = percent(metrics.width, layout.width);
			style.height = percent(metrics.height, layout.height);
			style.transformOrigin = `${origin.x * 100}% ${origin.y * 100}%`;
			style.transform = `rotate(${entity.rot ?? 0}deg) scaleX(${entity.flip ? -1 : 1})`;
			style.opacity = String(clamp01(entity.opacity));

			// DOM order is paint order. Moved only when it is wrong: a moved picture reloads.
			if (rec.art.children[index] !== member.el) {
				rec.art.insertBefore(member.el, rec.art.children[index] ?? null);
			}
		});
	}

	/** No group any more: its pictures go, and `setContent` draws the entity's own. */
	private dropMembers(rec: EntityRecord): void {
		for (const member of rec.members?.values() ?? []) {
			this.dropGrade(member);
		}

		rec.members = undefined;
		rec.art.replaceChildren();
	}

	/**
	 * Where a group's pictures stand at the group's `scale: 1`, in BOX px from its `at`, and the
	 * box round them as they are seen: turned, flipped, cropped.
	 */
	private groupLayout(resolved: ResolvedEntity[]): Rect & {
		members: {metrics: SpriteMetrics; x: number; y: number}[];
	} {
		let left = Infinity;
		let top = Infinity;
		let right = -Infinity;
		let bottom = -Infinity;
		const members = resolved.map(res => {
			const {at, flip, rot} = res.entity;
			const metrics = this.metricsFor(res);
			const {height, origin, width} = metrics;
			const x = (at.x * this.box.width) / 2;
			const y = (-at.y * this.box.height) / 2;
			const rect = {
				height,
				left: x - origin.x * width,
				top: y - origin.y * height,
				width
			};

			for (const corner of [
				{x: 0, y: 0},
				{x: 1, y: 0},
				{x: 1, y: 1},
				{x: 0, y: 1}
			]) {
				const p = rotatePoint(
					anchorPointInRect(rect, origin, corner, flip),
					{x, y},
					rot ?? 0
				);

				left = Math.min(left, p.x);
				top = Math.min(top, p.y);
				right = Math.max(right, p.x);
				bottom = Math.max(bottom, p.y);
			}

			return {metrics, x, y};
		});

		return {height: bottom - top, left, members, top, width: right - left};
	}

	private makeImage(url: string): HTMLImageElement {
		const img = this.doc!.createElement('img');

		img.alt = '';
		img.draggable = false;
		img.decoding = 'async';
		img.src = url;

		return img;
	}

	/** The entity's `video:` settings onto its player. Every apply, so a beat reaches it. */
	private syncVideo(rec: EntityRecord, res: ResolvedEntity): void {
		rec.video?.sync({
			muted: this.videoMuted,
			playback: this.videoPlayback,
			video: res.entity.video ?? {}
		});
	}

	/** Whether video entities may play (player) or hold their first frame (editor). */
	setVideoPlayback(on: boolean): void {
		this.videoPlayback = on;

		for (const rec of this.entities.values()) {
			if (rec.res) {
				this.syncVideo(rec, rec.res);
			}
		}
	}

	/**
	 * The pose's registration transform, written on the <img> rather than the sprite box.
	 * The box's own `transform` is fully occupied by position and the mirror, and its
	 * `transform-origin` has to stay the entity origin for `scaleX(-1)` to mirror about the
	 * feet — so this gets its own element, and the two never fight.
	 *
	 * Scaling about that same origin keeps the feet planted when a pose is resized, and
	 * `translate` reads as a fraction of the sprite box, which is the <img> element's own
	 * size — `object-fit: contain` letterboxes the pixels inside it, it does not resize it.
	 * Written outside `setContent`, which bails early when the asset is unchanged: two
	 * poses can share one asset and differ only in fit.
	 *
	 * `object-position` is the box fit's anchor: the image's origin point lands on the
	 * sprite box's origin point, so an image with a wider aspect than the manifest size
	 * sits bottom centre (feet on the floor) rather than floating mid-box.
	 */
	private applyPoseFit(rec: EntityRecord, res: ResolvedEntity): void {
		if (!rec.img) {
			return;
		}

		const style = rec.img.style;

		// A `fit:` plane's picture fills the stage, so neither of this function's two inputs
		// applies: there is no sprite origin to pin it to and a pose's registration
		// transform would shift a backdrop off the edge. Written inline as well as in the
		// stylesheet because an entity that WAS a sprite still carries that sprite's
		// `object-position`, and a stylesheet cannot outrank it.
		if (res.entity.fit) {
			style.objectFit = res.entity.fit;
			style.objectPosition = '50% 50%';
			style.transform = '';
			style.transformOrigin = '';
			return;
		}

		// Back to the stylesheet's `contain` for an entity that has stopped being a plane.
		style.objectFit = '';

		const originCss = `${rec.metrics.origin.x * 100}% ${
			rec.metrics.origin.y * 100
		}%`;

		style.objectPosition = originCss;

		if (!res.fit) {
			style.transform = '';
			style.transformOrigin = '';
			return;
		}

		const {offset, scale} = res.fit;

		style.transformOrigin = originCss;
		style.transform = `translate(${offset.x * 100}%, ${
			offset.y * 100
		}%) scale(${scale})`;
	}

	/**
	 * The asset's own effect, as an overlay inside the sprite box.
	 *
	 * An overlay rather than a filter on the `<img>`, because a glitch is several displaced
	 * copies of the picture blended together and one element can only be one of them. It goes
	 * INSIDE the box so it inherits the box's position, rotation, mirror and opacity for free —
	 * an effect has no geometry of its own and should follow the sprite everywhere.
	 *
	 * Re-appended on every call. `setContent` clears the box whenever the asset changes, so an
	 * overlay left to look after itself would silently vanish on the first pose swap.
	 *
	 * Nothing about it is read back: the effect is decoration, `pointer-events: none`, and
	 * invisible to `measure()`, to the visual editor's hit tests and to `rectOf`. A tear that
	 * moved an anchor would drag every speech bubble along with it.
	 */
	private applyEffect(rec: EntityRecord, res: ResolvedEntity): void {
		const effect = res.meta?.effect;

		if (!res.url || !effect || effectIsIdle(effect)) {
			rec.fx?.remove();
			rec.fx = undefined;
			return;
		}

		if (!rec.fx) {
			rec.fx = this.el('div', 'sliders-fx');
		}

		// After the <img>, so the layers blend against the picture rather than under it.
		rec.art.appendChild(rec.fx);
		// A plane's layers take the plane's own fit and sit centred; a sprite's take the
		// registration point `applyPoseFit` just wrote, so a layer letterboxes exactly as the
		// art does and a tear reads as a tear rather than as a permanent double image.
		syncEffect(rec.fx, effect, res.url, {
			fit: res.entity.fit ?? 'contain',
			objectPosition: res.entity.fit
				? '50% 50%'
				: rec.img?.style.objectPosition || undefined
		});
	}

	/**
	 * A particle emitter (`meta.particles`): the art's own <img> hidden (an emitter asset
	 * is a preset, not a picture), and a canvas the size of the whole entity layer in the
	 * entity's z slot, so a plume is never clipped by the emitter's box and still sorts
	 * with the cast like any sprite.
	 *
	 * Where to draw is read off the entity box every frame (`particleAnchor`), not off
	 * `rec.rect`: the box GLIDES to a new `at:` on a CSS transition, and particles drawn
	 * at the destination would jump while the box is still on its way.
	 *
	 * The host is kept across applies: the editor re-applies on every keystroke, and a
	 * restarted field would flicker back to its prewarm each time.
	 */
	private applyParticles(rec: EntityRecord, res: ResolvedEntity): void {
		const spec = res.meta?.particles;
		const layer = this.entityLayerEl;

		if (!spec || !this.doc || !layer) {
			if (rec.particles) {
				this.dropParticles(rec);
			}

			return;
		}

		if (!rec.particles) {
			rec.particles = new ParticleHost(this.doc, {
				anchor: () => this.particleAnchor(rec),
				seed: hashSeedOf(rec.id)
			});
		}

		rec.art.dataset.particles = '';

		const host = rec.particles;
		const params = resolveEmit(spec, res.entity.emit);

		// Right after the entity box: same z-index (copied each frame), and DOM order breaks
		// the tie the right way. Before the box is placed, the layer's end will do.
		if (host.el.parentElement !== layer) {
			if (rec.el.parentElement === layer) {
				rec.el.after(host.el);
			} else {
				layer.appendChild(host.el);
			}
		}

		host.set(params);

		// The sprite is any image asset, by name. Absent = the built-in dot.
		const sprite = params.sprite;

		rec.particleSprite = sprite;

		if (!sprite) {
			host.sprite(undefined);
			return;
		}

		void this.url(sprite).then(url => {
			if (rec.particles === host && rec.particleSprite === sprite) {
				host.sprite(url);
			}
		});
	}

	/**
	 * The emitter on the layer this frame: its origin point, box width, turn, mirror and
	 * opacity, as the browser has them mid-transition. The box's `transform-origin` IS the
	 * entity origin, so the origin lands at the matrix's translation plus its own offset.
	 */
	private particleAnchor(rec: EntityRecord): ParticleAnchor | undefined {
		const el = rec.el;
		const view = this.doc?.defaultView;

		if (!el.isConnected || !view) {
			return undefined;
		}

		const style = view.getComputedStyle(el);
		const width = el.offsetWidth || rec.metrics.width;
		const height = el.offsetHeight || rec.metrics.height;
		const origin = rec.metrics.origin;
		let [a, b, c, d, e, f] = [1, 0, 0, 1, rec.rect.left, rec.rect.top];
		const m = /matrix\(([^)]+)\)/.exec(style.transform);
		const m3 = /matrix3d\(([^)]+)\)/.exec(style.transform);

		if (m) {
			[a, b, c, d, e, f] = m[1].split(',').map(Number);
		} else if (m3) {
			const v = m3[1].split(',').map(Number);

			[a, b, c, d, e, f] = [v[0], v[1], v[4], v[5], v[12], v[13]];
		}

		const flip = a * d - b * c < 0;
		// With the mirror taken out, what is left is the turn.
		const rot = Math.atan2(b, flip ? -a : a) * (flip ? -1 : 1);
		const opacity = parseFloat(style.opacity);

		this.syncParticleZ(rec);

		return {
			alpha: Number.isFinite(opacity) ? opacity : 1,
			flip,
			rot,
			// Mid-zoom the box stands still and the matrix carries the size.
			unit: rec.zoomBox ? width * Math.hypot(a, b) : width,
			x: e + origin.x * width,
			y: f + origin.y * height
		};
	}

	private syncParticleZ(rec: EntityRecord): void {
		const canvas = rec.particles?.el;

		if (canvas && canvas.style.zIndex !== rec.el.style.zIndex) {
			canvas.style.zIndex = rec.el.style.zIndex;
		}
	}

	private dropParticles(rec: EntityRecord): void {
		rec.particles?.destroy();
		rec.particles = undefined;
		delete rec.art.dataset.particles;
	}

	/**
	 * The entity's `grade:`, as the `filter` of its art wrapper (`rec.art`).
	 *
	 * WRAPPER-level, never on the `<img>`: the picture inside is swapped all the time — a
	 * pose change, every step of a step list, a cross-fade that holds two of them — and a
	 * grade written per image would have to be re-applied at each swap and would drop out
	 * of the ghost. On the wrapper, nothing inside needs to know a grade exists. It also
	 * grades the effect overlay's composite exactly as a baked asset would look, and keeps
	 * clear of the link glow, which is a `drop-shadow` on the OUTER box.
	 *
	 * Timing: a native grade (contrast, hue, saturation, blur) rides the wrapper's own CSS
	 * `filter` transition. A grade with an SVG half cannot — `url()` does not interpolate —
	 * so the new grade snaps on the wrapper and a COPY of the wrapper wearing the old filter
	 * fades out on top of it.
	 */
	private syncGrade(
		rec: EntityRecord,
		entity: StageEntity,
		duration: number,
		ease = cssEase(undefined, 'grade')
	): void {
		const style = rec.art.style;
		const next = holdGrade(this.doc, entity.grade);
		const prevCss = rec.grade?.css ?? '';

		if (next.css === prevCss) {
			next.release();
			this.syncGradeScale(rec);
			return;
		}

		const prev = rec.grade;
		const svg = prevCss.startsWith('url(') || next.css.startsWith('url(');
		const fade = duration > 0 && svg && rec.art.isConnected;

		// A cross-fade still running is overtaken: its picture is two grades old.
		this.finishGradeGhost(rec);

		style.transitionDuration = duration > 0 && !svg ? `${duration}s` : '0s';
		style.transitionTimingFunction = ease;

		if (fade) {
			const ghost = rec.art.cloneNode(true) as HTMLDivElement;

			ghost.classList.add('sliders-entity-art-ghost');
			ghost.setAttribute('aria-hidden', 'true');
			ghost.style.filter = prevCss;
			ghost.style.transitionProperty = 'opacity';
			ghost.style.transitionDuration = `${duration}s`;
			ghost.style.transitionTimingFunction = ease;
			rec.art.after(ghost);
			void ghost.offsetWidth;
			ghost.style.opacity = '0';
			rec.gradeGhost = {
				el: ghost,
				handle: prev ?? {css: '', release() {}},
				timer: setTimeout(() => this.finishGradeGhost(rec), duration * 1000)
			};
		} else {
			prev?.release();
		}

		style.filter = next.css;
		rec.grade = next.css ? next : undefined;
		this.syncGradeScale(rec);
	}

	private finishGradeGhost(rec: EntityRecord): void {
		const ghost = rec.gradeGhost;

		if (!ghost) {
			return;
		}

		clearTimeout(ghost.timer);
		ghost.el.remove();
		ghost.handle.release();
		rec.gradeGhost = undefined;
	}

	/** Let go of everything a grade holds. For an entity leaving for good. */
	private dropGrade(rec: EntityRecord): void {
		for (const member of rec.members?.values() ?? []) {
			this.dropGrade(member);
		}

		this.finishGradeGhost(rec);
		rec.grade?.release();
		rec.grade = undefined;
	}

	/**
	 * CSS px per pixel of the art, for a grade's `blur` (see `GRADE_PX_VAR`). Written only
	 * while the grade blurs, so an ordinary sprite's inline style carries nothing new.
	 */
	private syncGradeScale(rec: EntityRecord): void {
		const style = rec.el.style;

		if (!rec.entity.grade?.blur) {
			style.removeProperty(GRADE_PX_VAR);
			return;
		}

		const art = rec.character?.size ?? rec.res?.meta;
		let scale = 1;

		// Several files, no pixel size of its own: a design pixel at its scale.
		if (rec.res?.members) {
			scale = (this.box.height / PROP_DESIGN_HEIGHT) * rec.entity.scale;
		}

		if (art && art.w > 0 && art.h > 0) {
			if (rec.entity.fit) {
				const x = this.box.width / art.w;
				const y = this.box.height / art.h;

				scale = rec.entity.fit === 'cover' ? Math.max(x, y) : Math.min(x, y);
			} else {
				// Mid-zoom the filter is drawn in the zoom's box and shrinks with it.
				const crop = rec.res && cropOf(rec.res);

				scale =
					(rec.zoomBox ?? rec.metrics).height / (art.h * (crop?.h ?? 1));
			}
		}

		style.setProperty(
			GRADE_PX_VAR,
			String(Number.isFinite(scale) && scale > 0 ? Math.round(scale * 1e4) / 1e4 : 1)
		);
	}

	private metricsFor(res: ResolvedEntity): SpriteMetrics {
		const whole = this.uniformMetricsFor(res);
		const crop = cropOf(res);
		// The box is the part that shows, so everything after this — `at`, `rot`, the mirror,
		// the glow, the pointer — is about what the reader sees and not about the file.
		const metrics = crop
			? {...whole, width: whole.width * crop.w, height: whole.height * crop.h}
			: whole;
		const stretch = res.entity.stretch;

		// A squeeze widens or flattens the box about the same origin fraction, so the feet
		// stay where `at` puts them whichever way the art was pulled.
		if (!stretch || (stretch.x === 1 && stretch.y === 1)) {
			return metrics;
		}

		return {
			...metrics,
			width: metrics.width * (stretch.x > 0 ? stretch.x : 1),
			height: metrics.height * (stretch.y > 0 ? stretch.y : 1)
		};
	}

	private uniformMetricsFor(res: ResolvedEntity): SpriteMetrics {
		// The box round its pictures. `at` is where the author put it among them, so the
		// origin is a place in that box — or beside it — and not a middle or a floor.
		if (res.members) {
			const {height, left, top, width} = this.groupLayout(res.members);

			return {
				height: height * res.entity.scale,
				origin: {
					x: width > 0 ? -left / width : 0.5,
					y: height > 0 ? -top / height : 0.5
				},
				width: width * res.entity.scale
			};
		}

		// A resolved character decides this, not the declared kind: an `auto` entity that
		// found a character is a character, whatever the parser was able to say about it.
		// A linked video is neither.
		if (
			!res.entity.video?.url &&
			res.entity.text?.say === undefined &&
			(res.character || res.entity.kind === 'cast')
		) {
			return characterMetrics(
				this.box,
				res.character ?? {size: PLACEHOLDER_SIZE, origin: DEFAULT_ORIGIN},
				res.entity.scale
			);
		}

		// A prop's origin is its asset's, so an author pins the art once in the asset
		// editor rather than in every scene that places it. An emitter's size is its box,
		// not its sprite's pixels.
		return propMetrics(
			this.box,
			res.meta?.particles
				? emitBox(res.meta.particles)
				: res.meta && res.meta.w > 0 && res.meta.h > 0
				? res.meta
				: PLACEHOLDER_PROP,
			res.meta?.origin ?? DEFAULT_ORIGIN,
			res.entity.scale
		);
	}

	/**
	 * Write the sprite's geometry. Position lives entirely in `transform` so it is cheap to
	 * animate; `transform-origin` is the entity's own origin so `scaleX(-1)` mirrors about the
	 * feet rather than about the image's corner.
	 */
	private layout(
		rec: EntityRecord,
		duration: number,
		from?: {rise: number; opacity: number},
		ease = cssEase(undefined, 'move')
	): void {
		const {entity, metrics} = rec;

		if (entity.fit) {
			this.layoutPlane(rec, duration, from, ease);
			return;
		}

		this.syncCrop(rec, duration, ease);
		rec.rect = spriteRect(this.box, entity.at ?? {x: 0, y: 0}, metrics);

		const style = rec.el.style;
		const origin = originPointInRect(rec.rect, metrics.origin);
		const to: Placement = {
			x: origin.x,
			y: origin.y + (from?.rise ?? 0),
			width: metrics.width,
			height: metrics.height,
			rot: entity.rot ?? 0,
			mirror: entity.flip ? -1 : 1
		};
		const last = rec.placed;

		style.transformOrigin = `${metrics.origin.x * 100}% ${metrics.origin.y * 100}%`;
		rec.placed = to;

		// The editor applies on every keystroke: a zoom already on its way there runs on.
		const zooming =
			rec.zoomBox !== undefined &&
			last !== undefined &&
			samePlacement(last, to) &&
			transformRuns(rec.el);

		if (
			!zooming &&
			!(duration > 0 && last && this.startZoom(rec, last, to, duration, ease))
		) {
			rec.zoomBox = undefined;
			style.transitionDuration = boxDurations(rec.el, duration);
			style.transitionTimingFunction = ease;
			this.place(rec, to);
		}

		this.syncGradeScale(rec);
		this.syncMotion(rec);
		style.opacity = String(
			from ? from.opacity : clamp01(entity.opacity ?? 1)
		);
	}

	/**
	 * `crop:` — the picture bigger than its box and moved, the wrapper clipping it.
	 *
	 * On the wrapper and not a `clip-path` on the `<img>`: whatever draws the art (a pose
	 * ghost, a glitch layer, a grade's copy, a scroll twin) is cropped by the same rule, and
	 * the pointer and the link glow see only what shows. The numbers go on the BOX, because
	 * those copies are its children and inherit them.
	 */
	private syncCrop(rec: EntityRecord, duration: number, ease: string): void {
		const {el} = rec;
		const crop = rec.entity.fit || !rec.res ? undefined : cropOf(rec.res);

		if (!crop && el.dataset.crop === undefined) {
			return;
		}

		clearTimeout(rec.cropTimer);

		const drop = () => {
			delete el.dataset.crop;

			for (const name of ['x', 'y', 'w', 'h', 'dur', 'ease']) {
				el.style.removeProperty(`--sliders-crop-${name}`);
			}
		};

		if (!crop && duration <= 0) {
			drop();
			return;
		}

		const {x, y, w, h} = crop ?? {h: 1, w: 1, x: 0, y: 0};
		const set = (name: string, value: string) =>
			el.style.setProperty(`--sliders-crop-${name}`, value);

		el.dataset.crop = `${x} ${y} ${w} ${h}`;
		set('x', `${(-x / w) * 100}%`);
		set('y', `${(-y / h) * 100}%`);
		set('w', `${100 / w}%`);
		set('h', `${100 / h}%`);
		set('dur', `${duration}s`);
		set('ease', ease);

		if (!crop) {
			rec.cropTimer = setTimeout(drop, duration * 1000);
		}
	}

	/**
	 * Size and place, as they stand at rest: real width and height, no scale.
	 *
	 * Order is the renderer's to decide, and this is why `rot` is a key rather than a CSS
	 * string the author writes: the mirror has to come LAST so it is applied to the sprite
	 * FIRST, and a positive `rot` therefore leans the same way on screen whether the
	 * character faces left or right. Written the other way round, flipping a tilted sprite
	 * would silently reverse its tilt.
	 */
	private place(rec: EntityRecord, p: Placement): void {
		const {origin} = rec.metrics;
		const style = rec.el.style;

		style.width = `${p.width}px`;
		style.height = `${p.height}px`;
		style.transform = `translate3d(${p.x - origin.x * p.width}px, ${
			p.y - origin.y * p.height
		}px, 0)${p.rot ? ` rotate(${p.rot}deg)` : ''} scaleX(${p.mirror})`;
	}

	/**
	 * A change of size, drawn as `scale()` about the origin in a box that does not change.
	 *
	 * Animating width and height beside `translate3d` puts one movement on two threads:
	 * the browser moves the corner on the compositor while the size waits for layout, so on
	 * a busy page the sprite slides off its origin and jumps back.
	 *
	 * The box is the LARGER of the two sizes, so the art is never drawn enlarged. It is
	 * given back at the end (`endZoom`), so nothing at rest is ever scaled.
	 *
	 * False = not a zoom, and nothing was written.
	 */
	private startZoom(
		rec: EntityRecord,
		last: Placement,
		to: Placement,
		duration: number,
		ease: string
	): boolean {
		const {el} = rec;

		if (typeof el.getAnimations !== 'function') {
			return false;
		}

		if (!rec.zoomBox && last.width === to.width && last.height === to.height) {
			return false;
		}

		const now = transformRuns(el) ? shownPlacement(el, rec.metrics.origin, last) : last;
		const width = Math.max(now.width, to.width);
		const height = Math.max(now.height, to.height);

		// Another shape is another picture or a squeeze: scaled, it would be bent on the way.
		if (
			!(width > 0 && height > 0) ||
			Math.abs(now.width * to.height - to.width * now.height) > 0.01 * width * height
		) {
			return false;
		}

		const {origin} = rec.metrics;
		const {style} = el;
		// `rotate` is always written: two lists of the same functions interpolate one by one,
		// others as a matrix, and a matrix of scale 0 does not interpolate at all.
		const draw = (p: Placement) =>
			`translate3d(${p.x - origin.x * width}px, ${p.y - origin.y * height}px, 0) rotate(${
				p.rot
			}deg) scale(${(p.mirror * p.width) / width}, ${p.height / height})`;

		rec.zoomBox = {width, height};
		style.transitionDuration = boxDurations(el, 0);
		style.width = `${width}px`;
		style.height = `${height}px`;
		style.transform = draw(now);
		void el.offsetWidth;
		style.transitionDuration = boxDurations(el, duration);
		style.transitionTimingFunction = ease;
		style.transform = draw(to);

		if (!transformRuns(el)) {
			// Not rendered, or a stylesheet turned transitions off: no end will be announced.
			this.endZoom(rec);
		}

		return true;
	}

	/** The zoom is over: back to a real size, which looks the same. */
	private endZoom(rec: EntityRecord): void {
		// A cancel is also announced for the movement that a newer one has replaced.
		if (!rec.zoomBox || !rec.placed || transformRuns(rec.el)) {
			return;
		}

		rec.zoomBox = undefined;

		// On its way out the box's duration belongs to the exit fade; only geometry is ours.
		const {style} = rec.el;
		const duration = style.transitionDuration;

		style.transitionDuration = boxDurations(rec.el, 0);
		this.place(rec, rec.placed);
		this.syncGradeScale(rec);

		if (rec.exiting) {
			void rec.el.offsetWidth;
			style.transitionDuration = duration;
		}
	}

	/**
	 * A `fit:` entity: a full-bleed PLANE in the same z space as every sprite.
	 *
	 * None of `spriteRect`'s metrics are consulted, and that is the whole feature — the
	 * element is the stage box, the picture inside it is `object-fit: cover`/`contain`, and
	 * `at`, `of`, `scale` and `rot` have nothing to act on (the parser warns about all
	 * four). What still reaches it is everything that is not geometry: `z` through
	 * `assignZ`, `opacity`, `flip`, and the enter/exit fade.
	 *
	 * `rect` is the stage box rather than nothing, because `rectOf` and `measure` are
	 * contracts other code reads — the honest answer to "where is this plane" is "all of
	 * it". The visual editor skips planes when it hit-tests rather than relying on a rect
	 * that would swallow every click meant for the cast.
	 *
	 * ENTER_RISE is deliberately not applied: a backdrop sliding up 3% shows the stage edge
	 * under it, so a plane's entrance is the fade alone.
	 */
	private layoutPlane(
		rec: EntityRecord,
		duration: number,
		from?: {rise: number; opacity: number},
		ease = cssEase(undefined, 'move')
	): void {
		const {entity} = rec;
		const style = rec.el.style;

		this.syncCrop(rec, 0, ease);
		rec.placed = undefined;
		rec.zoomBox = undefined;
		rec.rect = {
			left: 0,
			top: 0,
			width: this.box.width,
			height: this.box.height
		};

		style.width = '100%';
		style.height = '100%';
		style.transformOrigin = '50% 50%';
		style.transitionDuration = boxDurations(rec.el, duration);
		style.transitionTimingFunction = ease;
		style.transform = `scaleX(${entity.flip ? -1 : 1})`;
		style.opacity = String(
			from ? from.opacity : clamp01(entity.opacity ?? 1)
		);
		this.syncGradeScale(rec);
		this.syncMotion(rec);
	}

	/**
	 * An entity's own `motion:` — the backdrop's presets, played by the sprite's ART rather
	 * than its box, so the box keeps `transform` for position and the hit rect the editor
	 * measures stays where the author put the thing.
	 *
	 * Same contract as `syncBgFx`: a data attribute plus a custom property, never a class or
	 * an inline animation, so an unknown token is a story stylesheet's to paint. A
	 * `scroll_infinite_*` loop needs a second copy of the art a whole sprite ahead, rebuilt
	 * whenever the art inside it changes (a pose swap, a step, a grade).
	 */
	private syncMotion(rec: EntityRecord): void {
		const motion = rec.entity.motion;
		const art = rec.art;

		if (motion) {
			if (art.dataset.motion !== motion.id) {
				art.dataset.motion = motion.id;
			}

			art.style.setProperty(
				'--sliders-motion-speed',
				motion.speed === undefined ? '' : `${motion.speed}s`
			);
		} else if (art.dataset.motion !== undefined) {
			delete art.dataset.motion;
			art.style.removeProperty('--sliders-motion-speed');
		}

		if (!bgMotionTiles(motion?.id)) {
			rec.motionTwin?.el.remove();
			rec.motionTwin = undefined;

			return;
		}

		// The motion id too: it is an attribute, not style, and a twin cloned under the old
		// one would keep scrolling the old way.
		const key = `${motion!.id}\u0000${art.innerHTML}\u0000${
			art.getAttribute('style') ?? ''
		}`;

		if (rec.motionTwin?.key === key && rec.motionTwin.el.parentNode === rec.el) {
			return;
		}

		const twin = art.cloneNode(true) as HTMLElement;

		twin.classList.add('sliders-entity-art-tile');
		// The same picture twice: a reader being told about it should be told once.
		twin.setAttribute('aria-hidden', 'true');
		rec.motionTwin?.el.remove();
		rec.el.appendChild(twin);
		rec.motionTwin = {el: twin, key};
		matchLoopPhase(art, twin);
	}

	/**
	 * Draw order for the whole stage. Explicit z wins, otherwise it derives from y — lower on
	 * screen is nearer, so it paints later. Ties go to whichever id the CURRENT scene lists
	 * first.
	 *
	 * The order comes from `keyOrder`, not from this Map: entities persist across scenes, so
	 * the Map remembers when each one first appeared rather than where the author put it in
	 * the scene now on screen.
	 */
	private assignZ(): void {
		const items = [...this.entities.values()].map(rec => ({
			id: rec.id,
			at: rec.entity.at ?? {x: 0, y: 0},
			// A plane has no y to derive an order from, so it falls back to the same seed
			// the parser writes rather than to whatever `at` a materialized entity was
			// given — a stage built by hand goes through here too. Explicit `z:` still wins.
			z: rec.entity.fit ? rec.entity.z ?? FIT_Z : rec.entity.z,
			// Anything not in the current stage is exiting. Park it after the live ones so a
			// fading sprite cannot jump in front of the scene it is leaving.
			order: this.keyOrder.get(rec.id) ?? Number.MAX_SAFE_INTEGER,
			rec
		}));

		sortByZ(items).forEach((item, i) => {
			item.rec.el.style.zIndex = String(i + 1);
		});
		this.placeUnder();
	}

	/**
	 * Where a bubble goes that `entityId` is drawn over. The same z as the entity and before it
	 * in the DOM: over the next lower one, under this one. Laid out as the dialogue layer's own
	 * root, in MOUNT px. The camera moves it along with the stage.
	 */
	underneath(entityId: EntityId): HTMLElement | null {
		if (!this.entityLayerEl || !this.entities.has(entityId)) {
			return null;
		}

		let el = this.underEls.get(entityId);

		if (!el) {
			el = this.el('div', 'sliders-dialogue');
			el.dataset.under = entityId;
			this.entityLayerEl.prepend(el);
			this.underEls.set(entityId, el);
			this.placeUnder();
		}

		return el;
	}

	private placeUnder(): void {
		for (const [id, el] of this.underEls) {
			const z = this.entities.get(id)?.el.style.zIndex;

			// Its entity is gone: what is left on the way out stays where it was.
			if (z) {
				el.style.zIndex = z;
			}

			el.style.inset = 'auto';
			el.style.left = `${-this.box.left}px`;
			el.style.top = `${-this.box.top}px`;
			el.style.width = `${this.mountEl?.clientWidth ?? 0}px`;
			el.style.height = `${this.mountEl?.clientHeight ?? 0}px`;
		}
	}

	// -----------------------------------------------------------------------
	// Background, fx, camera
	// -----------------------------------------------------------------------

	private syncBg(
		bg: string | undefined,
		duration: number,
		ease = cssEase(undefined, 'bg')
	): void {
		if (bg === this.bgId) {
			return;
		}

		this.bgId = bg;

		const previous = this.bgEl;
		const layer = this.bgLayerEl;

		if (!layer) {
			return;
		}

		// The twin belongs to the image that is going away, and a fade would leave it
		// sliding over the new backdrop. syncBgFx rebuilds it for the new one.
		this.bgTwinEl?.remove();
		this.bgTwinEl = undefined;

		const drop = () => {
			if (!previous) {
				return;
			}

			if (duration > 0) {
				previous.style.transitionDuration = `${duration}s`;
				previous.style.transitionTimingFunction = ease;
				previous.style.opacity = '0';
				setTimeout(() => previous.remove(), duration * 1000);
			} else {
				previous.remove();
			}
		};

		if (!bg) {
			this.bgEl = undefined;
			drop();

			return;
		}

		// resolveAll() primed the cache before we were called, so this is a hit unless the
		// asset genuinely does not resolve.
		const url = this.urlCache.get(bg);

		if (url) {
			this.bgEl = this.makeBgImage(url, layer, duration, ease);
		} else {
			// Missing backdrop: a labelled placeholder, never a blank stage (spec 06).
			const ph = this.el('div', 'sliders-bg sliders-placeholder');

			ph.dataset.assetId = bg;
			ph.textContent = `? bg\n${bg}`;
			layer.appendChild(ph);
			// Held as the current element, not dropped on the floor: `drop()` removes
			// whatever the LAST backdrop left behind, so a placeholder nobody remembers is
			// a placeholder that never leaves. One `? bg` per swap piled up in the layer
			// until the scene ended, which only became visible once a beat could cut the
			// backdrop mid-scene.
			this.bgEl = ph;
		}

		this.syncBgEffect(bg, url, layer);
		drop();
	}

	/**
	 * The backdrop's own asset effect.
	 *
	 * Its own element in the bg layer rather than the entity path's overlay-inside-the-box,
	 * because a backdrop is not a box: it is the stage, `object-fit: cover`, and it has a twin
	 * sliding along behind it for the scrolling motions. An overlay parented to the `<img>` is
	 * not possible at all — a replaced element has no children.
	 *
	 * Deliberately NOT cross-faded with the picture. A tear fading in over a backdrop that is
	 * itself fading in reads as one muddy dissolve, and the effect is cheap to simply cut.
	 */
	private syncBgEffect(
		bg: string | undefined,
		url: string | undefined,
		layer: HTMLElement
	): void {
		const effect = bg ? this.metaCache.get(bg)?.effect : undefined;

		if (!bg || !url || !effect || effectIsIdle(effect)) {
			this.bgFxEl?.remove();
			this.bgFxEl = undefined;
			return;
		}

		if (!this.bgFxEl) {
			this.bgFxEl = this.el('div', 'sliders-fx');
		}

		// Last in the layer, so the layers blend against the backdrop and its twin rather
		// than being painted over by them.
		layer.appendChild(this.bgFxEl);
		syncEffect(this.bgFxEl, effect, url, {
			fit: 'cover',
			objectPosition: '50% 50%'
		});
	}

	/**
	 * The backdrop's own motion — a parallax drift, a shudder — as a data attribute plus a
	 * custom property, never as a class or an inline animation.
	 *
	 * Which means an unknown token is not an error: the preset motions are CSS rules keyed
	 * on `[data-bg-fx='…']`, and a story's own stylesheet can key on its own token exactly
	 * the way `bubble: {as: …}` already works. `speed` is optional for the same reason the
	 * presets differ so much — a parallax drifts for twenty seconds, an earthquake shudders
	 * in half of one — so each preset's CSS carries its own duration and `--sliders-bg-speed`
	 * only overrides it when the author said a number.
	 *
	 * Also on the root, like `data-music`: from outside, an <img>'s running animation is
	 * otherwise unanswerable.
	 */
	private syncBgFx(fx: Stage['bgFx']): void {
		this.syncBgTwin(fx);

		const targets = [this.bgEl, this.bgTwinEl, this.rootEl];

		for (const el of targets) {
			if (!el) {
				continue;
			}

			if (fx) {
				el.dataset.bgFx = fx.id;
			} else {
				delete el.dataset.bgFx;
			}
		}

		for (const el of [this.bgEl, this.bgTwinEl]) {
			el?.style.setProperty(
				'--sliders-bg-speed',
				fx?.speed === undefined ? '' : `${fx.speed}s`
			);
		}

		if (this.bgEl && this.bgTwinEl) {
			matchLoopPhase(this.bgEl, this.bgTwinEl);
		}
	}

	/**
	 * Build or drop the trailing copy that makes a scroll seamless.
	 *
	 * The pair shares one keyframe — a whole frame's travel — and the twin is parked one
	 * frame ahead by CSS (`left: 100%` and friends), so the loop restarts on the exact
	 * picture it ended on. Doing it with one element would mean tiling, which an <img>
	 * cannot do, and a CSS `background-image` tile cannot keep `object-fit: cover`'s
	 * framing, which is what every still backdrop in the story is composed against.
	 *
	 * Only for a real image: a `? bg` placeholder has nothing to loop, and two copies of it
	 * would just be two labels chasing each other.
	 */
	private syncBgTwin(fx: Stage['bgFx']): void {
		const source = this.bgEl;
		const wanted =
			bgMotionTiles(fx?.id) &&
			!!this.doc &&
			source instanceof (this.doc.defaultView?.HTMLImageElement ??
				HTMLImageElement);

		if (!wanted) {
			this.bgTwinEl?.remove();
			this.bgTwinEl = undefined;

			return;
		}

		const img = source as HTMLImageElement;

		if (!this.bgTwinEl) {
			const twin = this.doc!.createElement('img');

			twin.className = 'sliders-bg sliders-bg-tile';
			twin.alt = '';
			twin.draggable = false;
			// Aria-hidden because it is the same picture twice: a reader being told about a
			// backdrop should not be told about it a second time.
			twin.setAttribute('aria-hidden', 'true');
			img.parentElement?.appendChild(twin);
			this.bgTwinEl = twin;
		}

		if (this.bgTwinEl.src !== img.src) {
			this.bgTwinEl.src = img.src;
		}
	}

	private makeBgImage(
		url: string,
		layer: HTMLElement,
		duration: number,
		ease = cssEase(undefined, 'bg')
	): HTMLImageElement {
		const img = this.doc!.createElement('img');

		img.className = 'sliders-bg';
		img.alt = '';
		img.draggable = false;
		img.src = url;

		if (duration > 0) {
			img.style.opacity = '0';
			layer.appendChild(img);
			void img.offsetWidth;
			img.style.transitionDuration = `${duration}s`;
			img.style.transitionTimingFunction = ease;
			img.style.opacity = '1';
		} else {
			layer.appendChild(img);
		}

		return img;
	}

	// -----------------------------------------------------------------------
	// Sound
	// -----------------------------------------------------------------------

	/**
	 * The deck, built on first use and told who resolves names.
	 *
	 * `undefined` where there is no document to build <audio> in — jsdom without the
	 * element, a server render — so every caller treats sound as best-effort.
	 */
	private soundDeck(): SoundDeck | undefined {
		if (!this.doc || typeof this.doc.createElement !== 'function') {
			return undefined;
		}

		if (!this.deck && this.opts.deck) {
			// Shared: listen, but leave its mute alone. The deck may already be unmuted by the
			// previous passage's gesture, and pushing this renderer's muted default into it
			// would silence the music every time the reader turned a page.
			this.deck = this.opts.deck;
			this.unlistenDeck = this.deck.addBlockedListener(this.onDeckBlocked);
		} else if (!this.deck) {
			this.deck = new SoundDeck({
				doc: this.doc,
				onBlocked: this.onDeckBlocked
			});
			this.deck.setMuted(this.mutedWanted);
		}

		this.deck.setResolver(this.assets);
		return this.deck;
	}

	private onDeckBlocked = () => {
		this.blockedSound = true;
		this.notify();
	};

	private syncMusic(music: Stage['music']): void {
		const ids = Object.values(music ?? {})
			.map(track => track?.id)
			.filter(Boolean);

		// What the stage BELIEVES is playing, on the root element. The deck's <audio>
		// elements are deliberately detached, so this attribute is the only thing a test —
		// or a story's own CSS — can see; without it, "is the bed running" is unanswerable
		// from outside. Set even while muted: it says what the scene asks for, not what a
		// speaker is doing. Ids space-joined in key order, so a single track reads as its
		// bare id, as it always has, and `[data-music~=rain]` matches one of several.
		if (this.rootEl) {
			if (ids.length > 0) {
				this.rootEl.dataset.music = ids.join(' ');
			} else {
				delete this.rootEl.dataset.music;
			}
		}

		// Nothing playing and nothing asked for is the common case, and building a deck for
		// it would mean every silent scene in the editor carrying audio machinery. A shared
		// deck always hears it: silence here is how the player fades out the last passage's
		// music.
		if (ids.length === 0 && !this.deck && !this.opts.deck) {
			return;
		}

		void this.soundDeck()?.music(music);
	}

	/**
	 * A new passage starts on this deck: forget held takes, so a scene-top `restart: true`
	 * restarts on every entry (`SoundDeck.newScene`). Call before the first `apply()`.
	 */
	newScene(): void {
		(this.deck ?? this.opts.deck)?.newScene();
	}

	/** Fire a one-shot. See `Renderer.cue` for why this is not part of `apply()`. */
	cue(sound: StageSound): void {
		// Counted, for the same reason `data-music` exists: a one-shot leaves no trace at
		// all otherwise — it is detached, it is brief, and by the time anything looks it has
		// ended. The count is what a test asserts on and what says a cue arrived.
		this.cues++;

		if (this.rootEl) {
			this.rootEl.dataset.sfx = sound.id;
			this.rootEl.dataset.sfxCount = String(this.cues);
		}

		void this.soundDeck()?.cue(sound);
	}

	setMuted(muted: boolean): void {
		this.mutedWanted = muted;
		this.videoMuted = muted;

		for (const rec of this.entities.values()) {
			if (rec.res) {
				this.syncVideo(rec, rec.res);
			}
		}

		// On the root so it is visible from outside, like `data-music`. A story that wants
		// to draw "tap for sound" has nothing else to hang it on — the autoplay refusal
		// happens inside a detached element nobody can see.
		if (this.rootEl) {
			this.rootEl.dataset.muted = String(muted);
		}

		if (!muted) {
			// Unmuting is the gesture that lifts an autoplay refusal, so the flag goes with it.
			this.blockedSound = false;
		}

		// Shared: an explicit call is the only way this renderer touches the deck's mute.
		(this.deck ?? this.opts.deck)?.setMuted(muted);

		// A stage muted before its first apply() has no deck yet; one built later reads
		// `mutedWanted`. Unmuting, though, means the author wants to hear what is already on
		// stage, so the bed has to be started rather than waited for.
		if (!muted && !this.deck && !this.opts.deck) {
			this.soundDeck();
		}
	}

	/** True when a sound was refused for want of a user gesture. */
	soundBlocked(): boolean {
		return this.blockedSound;
	}

	private syncFx(fx: {id: string; amount: number}[]): void {
		const seen = new Set<string>();

		for (const entry of fx) {
			if (!entry?.id) {
				continue;
			}

			seen.add(entry.id);

			let el = this.fxEls.get(entry.id);

			if (!el) {
				el = this.el('div', 'sliders-fx');
				el.dataset.fx = entry.id;
				this.fxEls.set(entry.id, el);
				this.fxStackEl?.appendChild(el);
			}

			el.style.opacity = String(clamp01(entry.amount ?? 1));
		}

		for (const [id, el] of this.fxEls) {
			if (!seen.has(id)) {
				el.remove();
				this.fxEls.delete(id);
			}
		}
	}

	private syncCamera(
		duration: number,
		ease = cssEase(undefined, 'camera')
	): void {
		if (!this.cameraEl) {
			return;
		}

		const offset = cameraOffsetPx(this.box, this.camera);
		const zoom = safeZoom(this.camera.zoom);

		// The grid gets the camera's exact transition, so it rides a pan instead of jumping
		// to the end of it.
		for (const el of [this.cameraEl, this.guidesEl]) {
			if (el) {
				el.style.transitionDuration = `${Math.max(0, duration)}s`;
				el.style.transitionTimingFunction = ease;
				el.style.transform = `scale(${zoom}) translate(${-offset.x}px, ${-offset.y}px)`;
			}
		}
	}

	/**
	 * The grid's lines, in percent of the box, so a resize needs nothing redrawn. Scene
	 * units, as `sceneToBox` lays them: `x` = 50 + 50x %, `y` = 50 - 50y %. Same spacing and
	 * kinds as the editor's grid (`stage-geometry.ts` `gridLines`): sixths, so the thirds a
	 * drag snaps to are lines and not gaps.
	 */
	private gridLines(): HTMLDivElement[] {
		const lines: HTMLDivElement[] = [];
		const line = (axis: 'x' | 'y', at: number, kind: string) => {
			const el = this.el('div', `sliders-grid-line ${axis}`);

			el.dataset.kind = kind;
			el.dataset.scene = String(Math.round(at * 1000) / 1000);
			el.style[axis === 'x' ? 'left' : 'top'] = `${
				axis === 'x' ? 50 + at * 50 : 50 - at * 50
			}%`;
			lines.push(el);
		};

		for (let i = -6; i <= 6; i++) {
			line('x', i / 6, i === 0 ? 'centre' : Math.abs(i) === 2 ? 'third' : 'minor');
			line('y', i / 6, i === 0 ? 'centre' : 'minor');
		}

		line('y', LAYER_BASELINE, 'baseline');
		return lines;
	}

	// -----------------------------------------------------------------------
	// Layout / resize
	// -----------------------------------------------------------------------

	private observeResize(el: HTMLElement): void {
		// The mount can live in another window entirely (the editor's popped-out
		// scene preview), and an observer built from this realm's constructor does
		// not reliably deliver for elements in a different document. Build it from
		// the mount's own window instead, falling back to ours when there isn't one
		// (detached nodes, jsdom).
		const ownerWindow = el.ownerDocument?.defaultView ?? globalThis;
		const Observer = (ownerWindow as typeof globalThis).ResizeObserver;

		if (typeof Observer !== 'undefined') {
			this.observer = new Observer(() => this.relayout());
			this.observer.observe(el);

			return;
		}

		// jsdom and very old browsers.
		this.resizeWindow = ownerWindow as Window & typeof globalThis;
		this.windowResize = () => this.relayout();
		ownerWindow.addEventListener?.('resize', this.windowResize);
	}

	/** Recompute the letterbox and re-place everything. Never animates — a resize is not a beat. */
	private relayout(): void {
		if (!this.mountEl || !this.boxEl) {
			return;
		}

		const width = this.mountEl.clientWidth || this.mountEl.getBoundingClientRect().width;
		const height = this.mountEl.clientHeight || this.mountEl.getBoundingClientRect().height;

		const fitted = computeStageBox(width, height, this.opts.aspect);
		const scale = this.viewScale;

		this.box =
			scale < 1
				? {
						left: fitted.left + (fitted.width * (1 - scale)) / 2,
						top: fitted.top + (fitted.height * (1 - scale)) / 2,
						width: fitted.width * scale,
						height: fitted.height * scale
				  }
				: fitted;

		this.boxEl.style.left = `${this.box.left}px`;
		this.boxEl.style.top = `${this.box.top}px`;
		this.boxEl.style.width = `${this.box.width}px`;
		this.boxEl.style.height = `${this.box.height}px`;

		if (this.waitCueEl) {
			this.waitCueEl.style.left = `${this.box.left}px`;
			this.waitCueEl.style.top = `${this.box.top}px`;
			this.waitCueEl.style.width = `${this.box.width}px`;
			this.waitCueEl.style.height = `${this.box.height}px`;
		}

		for (const rec of this.entities.values()) {
			rec.metrics = this.metricsFor({
				entity: rec.entity,
				members: rec.res?.members,
				character: rec.character,
				meta: rec.entity.text?.say !== undefined
					? textMeta(rec.entity.text)
					: rec.entity.video?.url
					? VIDEO_META
					: rec.character
					? undefined
					: this.metaCache.get(rec.entity.ref)
			});

			if (rec.res?.members) {
				this.syncMembers(rec, {...rec.res, entity: rec.entity});
			}

			this.layout(rec, 0);
		}

		this.placeUnder();
		this.syncCamera(0);
		this.notify();
	}

	/**
	 * Where an anchor sits on the pose currently drawn.
	 *
	 * Read off the POSE: a character who turns away has their mouth somewhere else, and a
	 * rig shared by every pose would leave the bubble pointing at the back of their head.
	 * A pose that was never rigged falls through to `DEFAULT_ANCHORS`, so a bubble is never
	 * homeless.
	 */
	private anchorFraction(rec: EntityRecord, anchor: string): Frac2 | undefined {
		const pose = rec.poseName
			? rec.character?.poses?.[rec.poseName]
			: undefined;

		return pose?.anchors?.[anchor] ?? DEFAULT_ANCHORS[anchor];
	}

	private notify(): void {
		for (const fn of [...this.listeners]) {
			try {
				fn();
			} catch {
				// A misbehaving listener must not break rendering.
			}
		}
	}

	private el(tag: 'div', className: string): HTMLDivElement {
		const node = this.doc!.createElement(tag);

		node.className = className;

		return node;
	}
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A hand, index finger up, tapping. `currentColor`, so CSS picks the colour. */
export const WAIT_CUE_SVG =
	'<svg class="sliders-wait-cue-icon" viewBox="0 0 32 32" fill="none" ' +
	'stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" ' +
	'stroke-width="1.8">' +
	'<path class="sliders-wait-cue-tap" d="M8.6 11.2a5.6 5.6 0 1 1 10.8 0"/>' +
	'<path d="M12 19V9.2a2 2 0 0 1 4 0V15l6.2 1.3a2.6 2.6 0 0 1 2 3l-.9 5.2' +
	'a4 4 0 0 1-4 3.3h-3.6a4 4 0 0 1-3.1-1.5L7.9 20.6a1.8 1.8 0 0 1 2.6-2.4z"/></svg>';

/** How long a change takes and what shape it takes, which always travel together. */
interface TransitionTiming {
	duration: number;
	/** Always a CSS timing function — `cssEase` falls back to the kind's default. */
	ease: string;
}

interface TransitionIndex {
	duration(kind: TransitionKind, entityId?: EntityId): number;
	ease(kind: TransitionKind, entityId?: EntityId): string;
	/**
	 * The timing that wins when several kinds land on ONE element, which is the case for
	 * an entity's move, flip and scale: CSS gives that element a single
	 * `transition-duration` and a single `transition-timing-function`, so the longest
	 * change has to supply both. Taking the duration from one kind and the curve from
	 * another would produce a movement neither of them describes. Ties go to the first
	 * kind listed.
	 */
	longest(kinds: readonly TransitionKind[], entityId?: EntityId): TransitionTiming;
}

/**
 * Transitions arrive as a flat list from the differ. Index them so lookups are O(1) and an
 * absent transition means "snap", which is what the preview wants while typing (spec 06).
 */
function indexTransitions(transitions: Transition[], rate = 1): TransitionIndex {
	const byKey = new Map<string, number>();
	const easeByKey = new Map<string, string>();

	for (const t of transitions ?? []) {
		if (!t) {
			continue;
		}

		const key = `${t.kind}:${t.entityId ?? ''}`;
		const seconds = Number.isFinite(t.duration)
			? Math.max(0, t.duration) / rate
			: 0;

		byKey.set(key, Math.max(byKey.get(key) ?? 0, seconds));

		if (t.ease !== undefined) {
			easeByKey.set(key, t.ease);
		}
	}

	const index: TransitionIndex = {
		duration(kind, entityId) {
			return byKey.get(`${kind}:${entityId ?? ''}`) ?? byKey.get(`${kind}:`) ?? 0;
		},
		ease(kind, entityId) {
			// The entity's own token, then the stage-wide one, then the kind's default.
			const token =
				easeByKey.get(`${kind}:${entityId ?? ''}`) ?? easeByKey.get(`${kind}:`);

			return cssEase(token, kind);
		},
		longest(kinds, entityId) {
			let best: TransitionKind = kinds[0];
			let duration = 0;

			for (const kind of kinds) {
				const seconds = index.duration(kind, entityId);

				if (seconds > duration) {
					duration = seconds;
					best = kind;
				}
			}

			return {duration, ease: index.ease(best, entityId)};
		}
	};

	return index;
}

function pickPoseName(
	character: Character,
	requested: string | undefined
): string | undefined {
	const poses = character.poses ?? {};

	if (requested) {
		return requested in poses ? requested : undefined;
	}

	if (DEFAULT_POSE_NAME in poses) {
		return DEFAULT_POSE_NAME;
	}

	return Object.keys(poses)[0];
}

function normalizeCamera(camera: Camera | undefined): Camera {
	return {
		at: {x: camera?.at?.x ?? 0, y: camera?.at?.y ?? 0},
		zoom: safeZoom(camera?.zoom)
	};
}

function samePlacement(a: Placement, b: Placement): boolean {
	return (
		a.x === b.x &&
		a.y === b.y &&
		a.width === b.width &&
		a.height === b.height &&
		a.rot === b.rot &&
		a.mirror === b.mirror
	);
}

/** Is a transition of the box's own `transform` on its way? */
function transformRuns(el: HTMLElement): boolean {
	return (
		typeof el.getAnimations === 'function' &&
		el
			.getAnimations()
			.some(one => (one as CSSTransition).transitionProperty === 'transform')
	);
}

/** Where a sprite is on screen mid-transition. `last` = where it was heading. */
function shownPlacement(el: HTMLElement, origin: Frac2, last: Placement): Placement {
	const style = el.ownerDocument.defaultView?.getComputedStyle(el);
	const list = /matrix(3d)?\(([^)]+)\)/.exec(style?.transform ?? '');

	if (!style || !list) {
		return last;
	}

	const v = list[2].split(',').map(Number);
	const [a, b, c, d, e, f] = list[1] ? [v[0], v[1], v[4], v[5], v[12], v[13]] : v;
	const width = parseFloat(style.width);
	const height = parseFloat(style.height);
	const scaleY = Math.hypot(c, d);
	// Scale 0 has no angle. Whole turns are not in a matrix: the nearest to `last` it is.
	const turn = scaleY > 0 ? (Math.atan2(-c, d) * 180) / Math.PI : last.rot;
	const rot = turn + 360 * Math.round((last.rot - turn) / 360);
	const rad = (rot * Math.PI) / 180;
	const scaleX = a * Math.cos(rad) + b * Math.sin(rad);
	// Half way through a flip the picture is narrow, not small: that belongs to the mirror.
	const mirror = scaleY > 0 ? scaleX / scaleY : last.mirror;

	return {
		x: e + origin.x * width,
		y: f + origin.y * height,
		width: width * scaleY,
		height: height * scaleY,
		rot,
		mirror
	};
}

/** How long a clickable sprite's hover glow takes to come and go, seconds. */
const GLOW_FADE = 0.18;

/**
 * `transition-duration` for a sprite box. One value, except on a clickable one: its
 * stylesheet lists `filter` fifth for the hover glow (`styles.ts`), and the glow keeps its
 * own short fade whatever the beat's move takes.
 */
function boxDurations(el: HTMLElement, duration: number): string {
	const seconds = `${Math.max(0, duration)}s`;

	return el.dataset.slidersLink === undefined
		? seconds
		: `${seconds}, ${seconds}, ${seconds}, ${seconds}, ${GLOW_FADE}s`;
}

/**
 * Put a scroll twin's loop on the same clock as the copy it trails.
 *
 * The pair are two CSS animations, and a CSS animation starts when its element gets it. A
 * twin rebuilt mid-lap (a grade, a pose, a step changed the art it was cloned from) started
 * at 0 while the original carried on, so the hand-off point drifted off the frame edge and
 * the stage showed through as a stripe the width of the phase difference. Same timeline,
 * same duration: one shared start time keeps them a frame apart for good.
 */
function matchLoopPhase(source: Element, twin: Element): void {
	if (typeof source.getAnimations !== 'function') {
		return; // jsdom
	}

	const loop = (el: Element) =>
		el
			.getAnimations()
			.find(
				a =>
					a instanceof CSSAnimation &&
					a.animationName.startsWith('sliders-bg-scroll-')
			);
	const from = loop(source);
	const to = loop(twin);

	if (!from || !to) {
		return;
	}

	if (from.startTime !== null) {
		to.startTime = from.startTime;
	} else {
		to.currentTime = from.currentTime;
	}
}

function clamp01(n: number): number {
	return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 1;
}

/** A stable seed from an entity id, so one fire does not burn in step with the next. */
function hashSeedOf(id: string): number {
	let h = 2166136261;

	for (let i = 0; i < id.length; i++) {
		h = Math.imul(h ^ id.charCodeAt(i), 16777619);
	}

	return h >>> 0;
}
