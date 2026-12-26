/**
 * The visual editor's pointer surface and markers (spec 10, phases 1-3).
 *
 * This component IS the stage frame: it renders `<SceneStage>` as its child so that its own
 * box and the renderer's mount element are the same rectangle. That is not tidiness — every
 * number here is in MOUNT px (see `stage-geometry.ts`), so "the box the pointer is measured
 * against" and "the box the renderer reports rects in" have to be one element, or the
 * handles sit a few pixels off the sprite and nothing says why.
 *
 * Hit testing is by RECT, never by DOM event: `.sliders-entity` is `pointer-events: none`
 * and a rect test survives the camera transform without the renderer knowing the editor
 * exists. The marker layer is `pointer-events: none` too, so a click on a bubble link still
 * reaches the link and a guide line never eats a drag.
 */

import classNames from 'classnames';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import type {
	Camera,
	EntityId,
	Stage,
	StageEntity,
	Vec2
} from '@sliders/scene-types';
import {rotatePoint, sortByZ} from '@sliders/render-dom';
import type {DomRenderer, Rect, StageBox} from '@sliders/render-dom';
import {HeavyMark} from '../../sliders-assets/heavy-mark';
import {
	isAssetDrag,
	isFileDrag,
	readAssetDragData,
	stageFilesFrom
} from './asset-drag';
import type {AssetDragPayload} from './asset-drag';
import {cameraWrite, panCamera, wheelZoomFactor, zoomCamera} from './scene-gestures';
import {
	boxRotation,
	displaySize,
	dragTo,
	edgePoints,
	gridCentre,
	gridLines,
	handlePoints,
	hitTest,
	mountToScene,
	nearestSnap,
	rotFrom,
	rotateHandlePoint,
	roundCoord,
	rulerMarks,
	scaleFrom,
	sceneToMount,
	sceneTolerance,
	snapTargetsX,
	snapTargetsY,
	stretchFrom
} from './stage-geometry';
import type {
	EdgeId,
	HandleId,
	HitTarget,
	SnapTarget
} from './stage-geometry';
import {entityTraces} from './stage-history';
import {StageTraceLayer} from './stage-trace-layer';
import type {TracePreview} from './stage-trace-layer';
import type {HeavyArt} from './use-heavy-art';
import {CAMERA_ORIGIN} from './use-scene-writer';
import type {EntityKeyWrite, SceneWrite, StagePatch} from './use-scene-writer';
import './stage-editor-overlay.css';

/** Height of the bottom ruler's strip: y numbers inside it would sit on the x ones. */
const RULER_BAND_PX = 16;

/** A y number's height plus its gap below the line, px — the CSS's line-height + margin. */
const RULER_LABEL_PX = 14;

/** Nothing scrolled away: the stage box's own edges are the rulers' edges. */
const UNCLIPPED: Vec2 = {x: 0, y: Infinity};

/**
 * The scrolling viewport's bottom-left corner in the frame, MOUNT px: x floored at 0, y
 * Infinity while the frame's bottom is on screen.
 *
 * Only moves once the view is zoomed in and scrolled: then the stage box's bottom and left
 * edges are off screen and the rulers follow this corner instead. `box` undefined = not
 * wanted (grid off), so nothing listens while nobody looks.
 */
function useVisibleCorner(
	frameRef: React.RefObject<HTMLDivElement>,
	box: StageBox | undefined
): Vec2 {
	const [corner, setCorner] = React.useState<Vec2>(UNCLIPPED);

	React.useEffect(() => {
		const frame = frameRef.current;
		const viewport = frame?.closest?.('.scene-stage-viewport');

		if (!box || !frame || !viewport) {
			setCorner(UNCLIPPED);

			return;
		}

		const measure = () => {
			const f = frame.getBoundingClientRect();
			const v = viewport.getBoundingClientRect();
			const x = Math.max(0, v.left - f.left);
			const y = v.bottom < f.bottom ? v.bottom - f.top : Infinity;

			setCorner(c => (c.x === x && c.y === y ? c : {x, y}));
		};

		measure();
		viewport.addEventListener('scroll', measure, {passive: true});
		window.addEventListener('resize', measure);

		return () => {
			viewport.removeEventListener('scroll', measure);
			window.removeEventListener('resize', measure);
		};
	}, [box, frameRef]);

	return corner;
}

/**
 * How far the pointer must travel before a press becomes a drag.
 *
 * Without it a plain click would run the whole drag path, and since a drag snaps, clicking
 * a character near the centre line would quietly move it there. A selection gesture that
 * edits the file is not a selection gesture.
 */
const DRAG_THRESHOLD_PX = 3;

/**
 * Snap radius for a DROP, much wider than a drag's.
 *
 * A drag is a continuous adjustment the author can see happening; a drop is one shot from
 * another window entirely, and landing a character three pixels above the floor because the
 * cursor was three pixels high is a worse outcome than snapping a bit eagerly.
 */
const DROP_SNAP_TOLERANCE_PX = 24;

/**
 * How long a wheel-zoom burst waits for the next notch before it commits.
 *
 * A wheel has no pointerup, so the burst has to end on a timer. One write per burst is one
 * undo entry per burst — the same promise a drag makes.
 */
const WHEEL_COMMIT_DELAY_MS = 220;

/**
 * A press that belongs to something else, not to the stage.
 *
 * Links inside bubbles are real anchors (D3) and the marker layer does not cover them, so a
 * click on one is a click on the link. The selection row and the bubble editor sit INSIDE
 * the stage for the same reason and are read the same way: a press on them is theirs, and
 * must not also pan or clear the selection the row is speaking for.
 *
 * `.menu-button-menu` is the odd one, and the reason this is a constant rather than two
 * literals. A `MenuButton`'s popover is portalled to `document.body` — but React bubbles a
 * portal's events up the React TREE, not the DOM one, so a press on a menu opened from the
 * selection row still arrives here. Its DOM ancestors are the body's, so none of the other
 * entries in this list can match it; without its own the pose menu's first pointerdown
 * cleared the very selection whose pose it was about to set, and the click never landed.
 *
 * The trace panel is the same trap without the portal: it hangs off the sprite's rect, so it
 * routinely covers empty ground, and a press there hit tested through to nothing and cleared
 * the selection the panel belongs to — taking the panel with it before the click could land.
 * It only ever worked while the panel happened to overlap its own sprite.
 */
const OWN_PRESS_SELECTOR =
	'a, .scene-preview-selection, .scene-bubble-editor, .scene-bubble-editor-anchor, .menu-button-menu, .preview-select-list, .stage-editor-trace-readout, .scene-sidebar, .scene-stage-tools, .scene-error-badge, .scene-error-panel';

/** Feet, bottom centre — the fallback when there is no rect to invert an origin out of. */
const DEFAULT_ORIGIN_FRAC = {x: 0.5, y: 1};

/** Gap between the sprite rect and the readout pinned to it, in MOUNT px. */
const READOUT_GAP_PX = 8;

/**
 * How much room the readout needs above a sprite before it stops fitting there.
 *
 * Roughly its own height plus the gap. A sprite whose top is higher than this on the mount
 * gets the readout underneath instead, which is the only other side guaranteed to be inside
 * the frame — the stage is always at least as tall as the tallest thing on it.
 */
const READOUT_HEIGHT_PX = 30;

/**
 * How far above the box the rotate dot floats, MOUNT px.
 *
 * The middle of the top edge belongs to the `n` squeeze handle, so the turn moved off it:
 * the same column, a short reach further out.
 */
const ROTATE_HANDLE_GAP_PX = 18;

/**
 * Presses on the selection's own controls: corners, edges, the rotate dot and the move
 * strips along the box. Each of those claims the press itself; the frame's handler must
 * not ALSO read it as a click on whatever sprite happens to lie under it, which is what
 * switched the selection out from under the handle the author had just grabbed.
 */
const CONTROL_SELECTOR = '.stage-editor-handle, .stage-editor-move-edge';

interface Gesture {
	kind: 'move' | 'scale' | 'stretch' | 'pan' | 'rot';
	pointerId: number;
	/** Frame position in client px, read once: a drag must not thrash layout every frame. */
	frame: {left: number; top: number};
	start: Vec2;
	/** Where each entity stood when the gesture began. Read from the stage, never accumulated. */
	startAt: Record<EntityId, Vec2>;
	ids: EntityId[];
	startScale: number;
	/** The tilt the entity already had when a rotate began. Degrees, never accumulated. */
	startRot: number;
	/**
	 * What a rotate turns about, MOUNT px — the entity's origin, read once.
	 *
	 * The pivot is where `at` lands on the mount, so a live patch that moves `at` would move
	 * it mid-gesture and the sprite would chase its own handle. Fixed at pointerdown for the
	 * same reason `startCamera` is.
	 */
	pivot?: Vec2;
	/** The camera a pan started from. Fixed, or the pan would chase itself. */
	startCamera: Camera;
	rect?: Rect;
	origin: Vec2;
	handle?: HandleId;
	/** Which edge a squeeze grabbed. */
	edge?: EdgeId;
	/** The `stretch:` the entity had when a squeeze began. Never accumulated. */
	startStretch: Vec2;
	moved: boolean;
}

export interface StageEditorOverlayProps {
	children: React.ReactNode;
	renderer?: DomRenderer;
	/**
	 * The stage as drawn, drag patch included, `of:` already RESOLVED — every `at` in here is
	 * absolute, which is the only space a pointer can be compared against.
	 */
	stage: Stage;
	/**
	 * Where each `of:` child's `at` is measured from, absolute. Missing id = world space.
	 *
	 * A drag lands on an absolute point; the YAML holds an offset. This is the difference
	 * between the two, and the only place the overlay has to know `of:` exists at all.
	 */
	parentOffsets?: Record<EntityId, Vec2>;
	selection: EntityId[];
	/** False when there is no CodeMirror to write to — selection still works. */
	editable: boolean;
	/** Bumped when a foreign document change must seal any gesture in flight. */
	seal: number;
	onSelect: (ids: EntityId[]) => void;
	onPatch: (patch: StagePatch) => void;
	/** One gesture, one write. `origin` decides how CodeMirror groups it for undo. */
	onCommit: (writes: SceneWrite[], origin?: string) => void;
	onCancel: () => void;
	/** The camera a live pan or zoom is painting with. `undefined` drops it. */
	onCameraPatch?: (camera: Camera | undefined) => void;
	/** A tile from the asset panel landed on the stage, at this scene position. */
	onDropAsset?: (payload: AssetDragPayload, at: Vec2) => void;
	/**
	 * Image or sound FILES landed on the stage — dragged in from the desktop rather than from
	 * the asset panel. They have to be uploaded before anything can be written, which is why
	 * this is a separate door from `onDropAsset` rather than a payload variant.
	 *
	 * `point` is the same place in CLIENT coordinates. It is passed as well as the scene
	 * position because the drop opens a menu asking what the image is, and the menu is a DOM
	 * box that has to be placed where the pointer let go — scene units cannot say that
	 * without the camera, which the handler does not have.
	 */
	onDropFiles?: (files: File[], at: Vec2, point: Vec2) => void;
	/**
	 * Draw the measuring grid — the centre point and the lines a drag snaps to.
	 *
	 * A view aid and nothing else: it is inside the marker layer, so it never takes a
	 * pointer and turning it on cannot change what a click does.
	 */
	grid?: boolean;
	/**
	 * The arrival stage — `states[0]`, `of:` RESOLVED — for the measuring overlay's ghosts.
	 *
	 * Passed in rather than derived here because resolving a stage is `scene-core`'s job and
	 * the overlay only ever speaks absolute coordinates.
	 */
	origStage?: Stage;
	/** The stage the previous beat left behind, resolved. Undefined below beat 2. */
	prevStage?: Stage;
	/**
	 * Put the selected entity back where a ghost says it was.
	 *
	 * Absent when the numbers must not be clickable — the stage is locked, or the scrubber
	 * is parked on a beat this entity has no line in, which is the same rule a drag obeys.
	 * The labels are then plain text, which is still the readout the grid was turned on for.
	 */
	onJumpTo?: (id: EntityId, at: Vec2, scale: number) => void;
	/**
	 * The trace panel's hover preview. Passed straight through to `StageTraceLayer`; the
	 * overlay itself never draws it, because the stage it measures has to stay the stage the
	 * scene describes.
	 */
	onTracePreview?: (preview: TracePreview | null) => void;
	/**
	 * What a write here will do to the file, when it is more than editing the line on
	 * screen — today: it splices a new beat in. The selection controls show the same
	 * sentence; here it is the trace rows' tooltip, so a click that grows the beat list
	 * says so on the spot.
	 */
	beatNote?: string;
	/**
	 * The camera is pinned: no pan, no wheel zoom. Entities stay fully editable — this is
	 * the default, because an accidental pan while staging a cast rewrites `camera:`, a key
	 * nobody looks at afterwards. The bar's camera tool is what lifts it.
	 */
	cameraLocked?: boolean;
	/** Double click landed on this entity: show it in the asset manager. */
	onOpenEntity?: (id: EntityId) => void;
	/**
	 * Ctrl/Cmd-click landed on this entity: follow its `link:`, the same "go to the
	 * definition" gesture a bubble link answers. True when it had one to follow -- then the
	 * press is spent, and does not also extend the selection.
	 */
	onFollowLink?: (id: EntityId) => boolean;
	/**
	 * The view is zoomed out and the renderer draws the stage smaller than the frame, with
	 * the sprites off it still showing. The frame of the shot is then drawn ON TOP of
	 * everything, and the room around it dimmed, so what the reader will see stays obvious.
	 */
	overscan?: boolean;
	/**
	 * Bring this entity into view and flash it — a double click on its line in the
	 * passage text. A new `seq` is a new request.
	 */
	focusRequest?: {id: EntityId; seq: number};
	/**
	 * Entities the layers panel's eye hid from the editor. Drawn at opacity 0, so a press
	 * there must reach whatever stands behind rather than grab a sprite nobody can see.
	 */
	hidden?: ReadonlySet<EntityId>;
	/** Art over the size limit: a triangle on each. Absent while the scene plays. */
	heavy?: HeavyArt;
}

/** The triangle's box, MOUNT px, and how far a second one on the same spot moves over. */
const HEAVY_MARK_PX = 28;

/**
 * Where each triangle goes: the top left of its art, kept inside the stage box. Two on one
 * spot (a plane over the backdrop) stand side by side.
 */
export function heavyMarkPoints(
	art: readonly {key: string; rect: Pick<Rect, 'left' | 'top'>}[],
	box: StageBox
): Map<string, Vec2> {
	const points = new Map<string, Vec2>();
	const clamp = (n: number, from: number, size: number) =>
		Math.max(from, Math.min(n, from + size - HEAVY_MARK_PX));

	for (const {key, rect} of art) {
		const y = clamp(rect.top, box.top, box.height);
		let x = clamp(rect.left, box.left, box.width);

		while (
			[...points.values()].some(
				p =>
					Math.abs(p.x - x) < HEAVY_MARK_PX && Math.abs(p.y - y) < HEAVY_MARK_PX
			)
		) {
			x += HEAVY_MARK_PX;
		}

		points.set(key, {x, y});
	}

	return points;
}

/**
 * Every entity that can be clicked, ranked in draw order.
 *
 * One z space, so this is exactly the renderer's own sort — same `sortByZ`, same
 * insertion-order tie-break off the scene's key order. Recomputed here rather than read off
 * the DOM because the overlay also has to rank sprites the renderer has not laid out yet.
 */
export function hitTargets(
	stage: Stage,
	rectOf: (id: EntityId) => Rect | null | undefined,
	/**
	 * Where a tilted sprite pivots, MOUNT px. Optional: a caller with no stage box has no
	 * pivot to give, and `hitTest` then treats the rect as the axis-aligned box it is.
	 */
	pivotOf?: (entity: StageEntity) => Vec2 | undefined,
	/** Hidden in the editor: no press, hover or double click may land on these. */
	hidden?: ReadonlySet<EntityId>
): HitTarget[] {
	const targets: HitTarget[] = [];
	const ids = Object.keys(stage?.entities ?? {});
	const all = ids
		.map((id, order) => ({entity: stage.entities[id], order}))
		.filter(item => !!item.entity)
		.map(item => ({...item.entity, order: item.order}));

	for (const entity of sortByZ(all)) {
		// A `fit:` plane's rect IS the stage, so it would swallow every press meant for the
		// cast standing in front of it — and there would be nothing to do with the press
		// anyway: a plane has no `at:` to drag, no `scale:` to pull and no `rot:` to turn.
		// Skipped here rather than given a fake rect, so one rule covers the press, the
		// hover cursor and the double click.
		if (entity.fit) {
			continue;
		}

		// `locked:` is the author saying "never pick this up by pointer". The caret still
		// selects it, which is how it gets unlocked again. A sprite hidden in the editor is
		// the same answer for a different reason: it is not there to be pressed. The layers
		// panel still selects both.
		if (entity.locked || hidden?.has(entity.id)) {
			continue;
		}

		const rect = rectOf(entity.id);

		if (rect) {
			targets.push({
				id: entity.id,
				pivot: entity.rot ? pivotOf?.(entity) : undefined,
				rect,
				rot: entity.rot,
				zIndex: targets.length
			});
		}
	}

	return targets;
}

/** The sprite's origin point in MOUNT px — a character's feet. */
function originPoint(box: StageBox, camera: Camera, entity: StageEntity): Vec2 {
	return sceneToMount(box, camera, entity.at);
}

/**
 * The origin as a fraction of the sprite rect, inverted out of where the renderer actually
 * put the thing rather than re-derived from the character manifest. Two sources for one
 * number is how a handle ends up scaling about a point the sprite does not pivot on.
 */
function originFraction(rect: Rect | undefined, point: Vec2): Vec2 {
	if (!rect || !(rect.width > 0) || !(rect.height > 0)) {
		return DEFAULT_ORIGIN_FRAC;
	}

	return {
		x: (point.x - rect.left) / rect.width,
		y: (point.y - rect.top) / rect.height
	};
}

/**
 * Where a dropped sprite lands: the same guides a drag snaps to, with a wider radius.
 *
 * Snapping y to the layer baseline is what makes the written `at:` a bare number rather
 * than a pair — a character dropped near the floor should read `at: -0.4`, not
 * `at: [-0.4, -0.847]`, which pins it to the floor of today's baseline constant forever.
 */
export function snapDropPoint(
	box: StageBox,
	camera: Camera,
	stage: Stage,
	at: Vec2
): Vec2 {
	const tolerance = sceneTolerance(box, camera, DROP_SNAP_TOLERANCE_PX);
	const others = Object.values(stage?.entities ?? {}).filter(Boolean);
	const x = nearestSnap(
		at.x,
		snapTargetsX(others.map(entity => entity.at.x)),
		tolerance.x
	);
	const y = nearestSnap(
		at.y,
		snapTargetsY(others.map(entity => entity.at.y)),
		tolerance.y
	);

	return {x: x ? x.value : at.x, y: y ? y.value : at.y};
}

export const StageEditorOverlay: React.FC<StageEditorOverlayProps> = props => {
	const {
		cameraLocked,
		beatNote,
		children,
		editable,
		focusRequest,
		grid,
		heavy,
		hidden,
		onCameraPatch,
		onCancel,
		onCommit,
		onDropAsset,
		onDropFiles,
		onJumpTo,
		onTracePreview,
		onOpenEntity,
		onFollowLink,
		onPatch,
		onSelect,
		origStage,
		parentOffsets,
		prevStage,
		overscan,
		renderer,
		seal,
		selection,
		stage
	} = props;
	const {t} = useTranslation();
	const frameRef = React.useRef<HTMLDivElement>(null);
	const gestureRef = React.useRef<Gesture>();
	const [rects, setRects] = React.useState<Map<EntityId, Rect>>(new Map());
	const [box, setBox] = React.useState<StageBox>();
	const [guides, setGuides] = React.useState<{x?: number; y?: number}>({});
	const [hover, setHover] = React.useState<EntityId>();
	/**
	 * Which gesture is on screen, once it has passed the drag threshold.
	 *
	 * Also the `dragging` flag the cursor reads — one piece of state rather than two, so a
	 * grabbing cursor and a readout can never disagree about whether a drag is happening.
	 */
	const [active, setActive] = React.useState<Gesture['kind']>();
	/**
	 * Alt is held on a resize, so the pivot is the rect centre and not the sprite's origin.
	 *
	 * A plain boolean rather than part of `active`: it is written on every pointermove, and
	 * React bails out of a re-render when a primitive is set to the value it already has.
	 */
	const [pivotCentre, setPivotCentre] = React.useState(false);
	const [dropActive, setDropActive] = React.useState(false);
	/** The entity a focus request is flashing, until the flash runs out. */
	const [flash, setFlash] = React.useState<EntityId>();
	const dragging = active !== undefined;
	const camera = stage.camera;

	/**
	 * The camera a live gesture is painting with.
	 *
	 * A wheel burst has to compound: the parse is debounced, so two notches in the same
	 * frame would both read the same pre-zoom camera off the stage and the second would
	 * undo the first. Cleared on commit, after which the optimistic camera patch on the
	 * stage is the live value again.
	 */
	const cameraRef = React.useRef<Camera>();
	const wheelTimer = React.useRef<number>();

	// What the window-level pointer handlers need, without re-binding them mid-gesture.
	const latest = React.useRef({
		cameraLocked,
		box,
		editable,
		onCameraPatch,
		onCommit,
		onPatch,
		parentOffsets,
		stage
	});

	latest.current = {
		cameraLocked,
		box,
		editable,
		onCameraPatch,
		onCommit,
		onPatch,
		parentOffsets,
		stage
	};

	// Rects are cached rather than asked for per pointermove: `rectOf` is cheap, but not
	// cheap enough to call once per entity per frame, and `subscribe` already fires after
	// every apply and every resize relayout — exactly when a rect can have moved.
	React.useEffect(() => {
		if (!renderer) {
			setRects(new Map());
			setBox(undefined);

			return;
		}

		const measure = () => {
			const next = new Map<EntityId, Rect>();

			for (const entity of Object.values(stage?.entities ?? {})) {
				const rect = renderer.rectOf(entity.id);

				if (rect) {
					next.set(entity.id, rect);
				}
			}

			setRects(next);
			setBox(renderer.stageBox());
		};

		measure();

		return renderer.subscribe(measure);
	}, [renderer, stage]);

	// A focus request: the stage takes the keyboard (arrows nudge the entity at once), the
	// zoomed view scrolls the sprite into the middle, and its box flashes so the eye finds
	// it. The selection itself was already set by the caller.
	React.useEffect(() => {
		if (!focusRequest) {
			return;
		}

		const frame = frameRef.current;

		frame?.focus({preventScroll: true});
		setFlash(focusRequest.id);

		const rect = renderer?.rectOf(focusRequest.id);
		const viewport = frame?.closest?.('.scene-stage-viewport') as
			| HTMLElement
			| null
			| undefined;

		if (rect && viewport && frame) {
			const frameBox = frame.getBoundingClientRect();
			const viewBox = viewport.getBoundingClientRect();
			const centreX =
				frameBox.left - viewBox.left + viewport.scrollLeft + rect.left + rect.width / 2;
			const centreY =
				frameBox.top - viewBox.top + viewport.scrollTop + rect.top + rect.height / 2;

			viewport.scrollLeft = centreX - viewport.clientWidth / 2;
			viewport.scrollTop = centreY - viewport.clientHeight / 2;
		}

		frame?.scrollIntoView?.({block: 'nearest', inline: 'nearest'});

		const timer = window.setTimeout(() => setFlash(undefined), 900);

		return () => window.clearTimeout(timer);
		// Only a new request may run this; a re-render with the same one must not re-flash.
		// eslint-disable-next-line
	}, [focusRequest?.seq]);

	const targets = React.useMemo(
		() =>
			hitTargets(
				stage,
				id => rects.get(id),
				entity => (box ? originPoint(box, camera, entity) : undefined),
				hidden
			),
		[box, camera, hidden, rects, stage]
	);
	const targetsRef = React.useRef(targets);

	targetsRef.current = targets;

	const endGesture = React.useCallback(() => {
		gestureRef.current = undefined;
		setActive(undefined);
		setPivotCentre(false);
		setGuides({});
	}, []);

	const cancelWheel = React.useCallback(() => {
		if (wheelTimer.current !== undefined) {
			window.clearTimeout(wheelTimer.current);
			wheelTimer.current = undefined;
		}
	}, []);

	React.useEffect(() => cancelWheel, [cancelWheel]);

	// A foreign document change — the author typed, or hit undo — invalidates every offset
	// the gesture is holding. Drop the patch rather than write a position computed against
	// text that no longer exists.
	React.useEffect(() => {
		if (seal > 0 && (gestureRef.current || wheelTimer.current !== undefined)) {
			endGesture();
			cancelWheel();
			cameraRef.current = undefined;
			latest.current.onCameraPatch?.(undefined);
			onCancel();
		}
		// Only a bump of `seal` may cancel. Re-running because `onCancel` got a new
		// identity would kill a live gesture for no reason.
		// eslint-disable-next-line
	}, [seal]);

	const runGesture = React.useCallback(
		(event: PointerEvent, commit: boolean) => {
			const gesture = gestureRef.current;
			const current = latest.current;

			if (!gesture || !box) {
				return;
			}

			const pointer = {
				x: event.clientX - gesture.frame.left,
				y: event.clientY - gesture.frame.top
			};

			if (
				!gesture.moved &&
				Math.hypot(pointer.x - gesture.start.x, pointer.y - gesture.start.y) <
					DRAG_THRESHOLD_PX
			) {
				if (commit) {
					endGesture();
				}

				return;
			}

			if (!gesture.moved) {
				gesture.moved = true;
				setActive(gesture.kind);
			}

			if (gesture.kind === 'scale') {
				setPivotCentre(event.altKey);
			}

			if (gesture.kind === 'pan') {
				// The gesture is still begun with the camera locked. It just moves nothing.
				if (current.cameraLocked) {
					if (commit) {
						endGesture();
					}

					return;
				}

				const next = panCamera(box, gesture.startCamera, gesture.start, pointer);

				cameraRef.current = next;
				current.onCameraPatch?.(next);

				if (commit) {
					endGesture();
					cameraRef.current = undefined;

					if (current.editable) {
						current.onCommit([cameraWrite(next)], CAMERA_ORIGIN);
					} else {
						// `camera:` is part of the scene, not a viewport control: a pan that
						// stayed would look exactly like a scene whose camera had been moved.
						// With nothing to write it into there is no text coming to replace the
						// patch, so the stage snaps back to what the passage actually says.
						current.onCameraPatch?.(undefined);
					}
				}

				return;
			}

			const patch: StagePatch = {};
			const writes: EntityKeyWrite[] = [];
			let snappedX: SnapTarget | undefined;
			let snappedY: SnapTarget | undefined;

			if (gesture.kind === 'rot') {
				const id = gesture.ids[0];
				const entity = current.stage.entities?.[id];

				if (entity && gesture.pivot) {
					const rot = rotFrom(
						gesture.startRot,
						gesture.pivot,
						gesture.start,
						pointer,
						{snap: event.shiftKey}
					);

					patch[id] = {rot};
					writes.push({
						id,
						kind: entity.kind,
						key: 'rot',
						ref: entity.ref,
						// Same bargain `scale` makes: absent and 0 are the same rotation, so
						// coming back to level deletes the key on the entry rather than
						// writing a default out. A beat has to say it, because a beat
						// inherits every key it does not mention.
						reset: 0,
						value: rot === 0 ? undefined : rot
					});
				}
			} else if (gesture.kind === 'stretch') {
				const id = gesture.ids[0];
				const entity = current.stage.entities?.[id];

				if (entity && gesture.rect && gesture.pivot) {
					const result = stretchFrom(
						gesture.edge!,
						gesture.startStretch,
						gesture.rect,
						gesture.origin,
						gesture.start,
						pointer,
						{aboutCentre: event.altKey, pivot: gesture.pivot, rot: entity.rot}
					);
					const stretch = {
						x: roundCoord(result.stretch.x),
						y: roundCoord(result.stretch.y)
					};
					const identity = stretch.x === 1 && stretch.y === 1;
					const moved = mountToScene(box, camera, {
						x: gesture.pivot.x + result.shift.x,
						y: gesture.pivot.y + result.shift.y
					});
					const offset = current.parentOffsets?.[id];
					const startAt = gesture.startAt[id];
					// Only the axis that moved is rewritten: a pure x squeeze leaves `at: 0.4`
					// a bare number instead of pinning the floor into a pair.
					const at = {
						x: roundCoord(
							result.shift.x ? moved.x - (offset?.x ?? 0) : startAt.x - (offset?.x ?? 0)
						),
						y: roundCoord(
							result.shift.y ? moved.y - (offset?.y ?? 0) : startAt.y - (offset?.y ?? 0)
						)
					};

					patch[id] = {at, stretch};
					writes.push({
						id,
						kind: entity.kind,
						key: 'stretch',
						ref: entity.ref,
						// Same bargain as `scale`: the art's own shape is no key at all on the
						// entry, and has to be said on a beat.
						reset: [1, 1],
						value: identity ? undefined : [stretch.x, stretch.y]
					});

					if (result.shift.x || result.shift.y) {
						writes.push({
							id,
							kind: entity.kind,
							key: 'at',
							ref: entity.ref,
							value: at
						});
					}
				}
			} else if (gesture.kind === 'scale') {
				const id = gesture.ids[0];
				const entity = current.stage.entities?.[id];

				if (entity) {
					const scale = roundCoord(
						scaleFrom(
							gesture.handle!,
							gesture.startScale,
							gesture.rect!,
							gesture.origin,
							gesture.start,
							pointer,
							{aboutCentre: event.altKey}
						)
					);

					patch[id] = {scale};
					writes.push({
						id,
						kind: entity.kind,
						key: 'scale',
						ref: entity.ref,
						// A default written out explicitly is noise in a hand-edited file,
						// so coming back to 1 deletes the key instead of writing it -- on
						// the entry. On a beat it has to be said, because a beat inherits
						// every key it does not mention.
						reset: 1,
						value: scale === 1 ? undefined : scale
					});
				}
			} else {
				// Snapping one entity onto a line the author can see is helpful; snapping
				// each member of a multi-select to its own line silently destroys the
				// spacing that made them a group.
				const single = gesture.ids.length === 1;
				const others = Object.values(current.stage.entities ?? {}).filter(
					entity => !gesture.ids.includes(entity.id)
				);
				const axisLock = event.shiftKey
					? Math.abs(pointer.x - gesture.start.x) >=
						Math.abs(pointer.y - gesture.start.y)
						? 'x'
						: 'y'
					: undefined;

				for (const id of gesture.ids) {
					const entity = current.stage.entities?.[id];

					if (!entity) {
						continue;
					}

					const result = dragTo(
						gesture.startAt[id],
						gesture.start,
						pointer,
						box,
						camera,
						{
							axisLock,
							snap: single && !event.altKey,
							snapTargetsX: snapTargetsX(others.map(e => e.at.x)),
							snapTargetsY: snapTargetsY(others.map(e => e.at.y))
						}
					);
					// Back into the space the YAML is written in. The drag, the snap lines and
					// the pointer are all absolute; an `of:` child's `at` is an offset. The
					// SCREEN position is what snapped, so the subtraction happens after it —
					// a child snapped onto the centre line sits on the centre line, whatever
					// that makes its offset read as.
					const offset = current.parentOffsets?.[id];
					const local = offset
						? {x: result.at.x - offset.x, y: result.at.y - offset.y}
						: result.at;
					// Rounded here and not only on write, so the optimistic patch holds
					// exactly the value the text will get and the two can be compared for
					// equality when the parse catches up.
					const at = {x: roundCoord(local.x), y: roundCoord(local.y)};

					snappedX = snappedX ?? result.snappedX;
					snappedY = snappedY ?? result.snappedY;
					patch[id] = {at};
					writes.push({
						id,
						kind: entity.kind,
						key: 'at',
						ref: entity.ref,
						value: at
					});
				}
			}

			current.onPatch(patch);
			setGuides({
				x: snappedX && sceneToMount(box, camera, {x: snappedX.value, y: 0}).x,
				y: snappedY && sceneToMount(box, camera, {x: 0, y: snappedY.value}).y
			});

			if (commit) {
				endGesture();

				if (current.editable) {
					current.onCommit(writes);
				} else {
					// Same bargain as the pan above: nothing to write the move into, so no
					// text is coming to replace the optimistic patch and it must not stay.
					current.onPatch({});
				}
			}
		},
		[box, camera, endGesture]
	);

	// Window listeners rather than pointer capture: a capture set on an element that is
	// then reparented is lost mid-drag.
	React.useEffect(() => {
		const move = (event: PointerEvent) => {
			if (gestureRef.current?.pointerId === event.pointerId) {
				runGesture(event, false);
			}
		};
		const up = (event: PointerEvent) => {
			if (gestureRef.current?.pointerId === event.pointerId) {
				runGesture(event, true);
			}
		};
		const cancel = () => {
			if (gestureRef.current) {
				endGesture();
				onCancel();
			}
		};

		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', cancel);

		return () => {
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
			window.removeEventListener('pointercancel', cancel);
		};
	}, [endGesture, onCancel, runGesture]);

	/**
	 * Scroll-zoom, on Ctrl/Cmd + wheel only.
	 *
	 * A bare wheel has to keep scrolling the passage dialog: the preview sits in the middle
	 * of a scrolling column and the pointer passes over it constantly on the way somewhere
	 * else, so a stage that swallowed plain scroll would make the dialog feel broken. Ctrl +
	 * wheel is also exactly what a trackpad pinch reports, so pinch-to-zoom works for free —
	 * and it is the browser's page-zoom chord, which is why the listener is non-passive and
	 * calls preventDefault: inside an editor, zoom means zoom the thing under the cursor.
	 */
	React.useEffect(() => {
		const frame = frameRef.current;

		if (!frame) {
			return;
		}

		const onWheel = (event: WheelEvent) => {
			const current = latest.current;

			if (
				!(event.ctrlKey || event.metaKey) ||
				!current.box ||
				!current.editable ||
				// The camera lock pins the shot: zoom is a camera write like any other.
				current.cameraLocked
			) {
				return;
			}

			event.preventDefault();

			const rect = frame.getBoundingClientRect();
			const base = cameraRef.current ?? current.stage.camera;
			const next = zoomCamera(
				current.box,
				base,
				{x: event.clientX - rect.left, y: event.clientY - rect.top},
				wheelZoomFactor(event.deltaY, event.deltaMode)
			);

			cameraRef.current = next;
			current.onCameraPatch?.(next);
			cancelWheel();

			wheelTimer.current = window.setTimeout(() => {
				wheelTimer.current = undefined;
				cameraRef.current = undefined;
				latest.current.onCommit([cameraWrite(next)], CAMERA_ORIGIN);
			}, WHEEL_COMMIT_DELAY_MS);
		};

		frame.addEventListener('wheel', onWheel, {passive: false});

		return () => frame.removeEventListener('wheel', onWheel);
	}, [cancelWheel]);

	function frameOffset() {
		const rect = frameRef.current?.getBoundingClientRect();

		return {left: rect?.left ?? 0, top: rect?.top ?? 0};
	}

	function beginGesture(
		event: React.PointerEvent,
		kind: Gesture['kind'],
		ids: EntityId[],
		handle?: HandleId
	) {
		const frame = frameOffset();
		const startAt: Record<EntityId, Vec2> = {};

		for (const id of ids) {
			const entity = stage.entities?.[id];

			if (entity) {
				startAt[id] = {...entity.at};
			}
		}

		const primary = stage.entities?.[ids[0]];
		const rect = rects.get(ids[0]);

		gestureRef.current = {
			frame,
			handle,
			ids,
			kind,
			moved: false,
			origin: originFraction(
				rect,
				primary && box ? originPoint(box, camera, primary) : {x: 0, y: 0}
			),
			pointerId: event.pointerId,
			rect,
			start: {x: event.clientX - frame.left, y: event.clientY - frame.top},
			startAt,
			pivot: primary && box ? originPoint(box, camera, primary) : undefined,
			// A pan mid-burst continues from what the wheel left behind, not from the
			// camera the debounced parse is still holding.
			startCamera: cameraRef.current ?? camera,
			startRot: primary?.rot ?? 0,
			startScale: primary?.scale ?? 1,
			startStretch: primary?.stretch ?? {x: 1, y: 1}
		};
	}

	/**
	 * A press on one of the selection's own controls. Claims the press outright — no
	 * hit test, no selection change — so grabbing a handle that overlaps another sprite
	 * works on the selected one, whatever is drawn on top there.
	 */
	function pressControl(
		event: React.PointerEvent,
		start: () => void
	) {
		if (event.button !== 0) {
			return;
		}

		event.stopPropagation();
		// Same bargain as the frame's own handler: no browser selection, so the next press
		// cannot land inside one.
		event.preventDefault();
		frameRef.current?.focus();
		start();
	}

	function handlePointerDown(event: React.PointerEvent) {
		if (
			(event.button !== 0 && event.button !== 1) ||
			(event.target as HTMLElement).closest?.(OWN_PRESS_SELECTOR) ||
			(event.button === 0 &&
				(event.target as HTMLElement).closest?.(CONTROL_SELECTOR))
		) {
			return;
		}

		// The browser's own press-and-move gestures — text selection, and the native drag
		// that starts when a press lands INSIDE an existing selection — must not run on the
		// stage. A native drag makes the browser take the pointer away and fire
		// `pointercancel`, so the gesture in flight is thrown away and the sprite snaps back
		// to where it started. That is what made a drag right after a resize look broken: the
		// resize left a text selection behind, and the next press landed in it.
		event.preventDefault();

		// preventDefault also cancels the focus that a press would have moved, so the stage
		// takes the keyboard by hand — that is how the arrows nudge instead of moving the
		// caret, and how the `scene-preview` hotkey scope resolves from focus.
		frameRef.current?.focus();

		// Middle drag pans from anywhere, including from on top of a sprite — the escape
		// hatch for a stage so full that there is no empty ground left to grab.
		if (event.button === 1) {
			if (!cameraLocked) {
				beginGesture(event, 'pan', []);
			}

			return;
		}

		const frame = frameOffset();
		const hit = hitTest(targetsRef.current, {
			x: event.clientX - frame.left,
			y: event.clientY - frame.top
		});

		if (!hit) {
			onSelect([]);
			// Empty ground is the discoverable pan handle: the cursor over it is already a
			// grab hand, and a press that never passes the drag threshold is still just the
			// click that cleared the selection.
			beginGesture(event, 'pan', []);

			return;
		}

		// Ctrl/Cmd-click extends the selection. Shift is not free here: it already means
		// axis lock for the drag this same press may turn into. On a clickable object the
		// chord follows its link instead.
		const extend = event.ctrlKey || event.metaKey;

		if (extend && onFollowLink?.(hit)) {
			return;
		}
		let next = selection;

		if (extend) {
			next = selection.includes(hit)
				? selection.filter(id => id !== hit)
				: [...selection, hit];
		} else if (!selection.includes(hit)) {
			next = [hit];
		}

		if (next !== selection) {
			onSelect(next);
		}

		if (next.length > 0) {
			beginGesture(event, 'move', next);
		}
	}

	function handlePointerMove(event: React.PointerEvent) {
		if (gestureRef.current) {
			return;
		}

		const frame = frameOffset();

		setHover(
			hitTest(targetsRef.current, {
				x: event.clientX - frame.left,
				y: event.clientY - frame.top
			})
		);
	}

	/** Does this drag carry something the stage knows how to land? */
	function acceptsDrag(types: readonly string[] | undefined): boolean {
		if (!editable) {
			return false;
		}

		return (
			(!!onDropAsset && isAssetDrag(types)) ||
			(!!onDropFiles && isFileDrag(types))
		);
	}

	function handleDragOver(event: React.DragEvent) {
		if (!acceptsDrag(event.dataTransfer?.types)) {
			return;
		}

		// preventDefault on dragover is what makes an element a drop target at all.
		event.preventDefault();
		event.dataTransfer.dropEffect = 'copy';
		setDropActive(true);
	}

	function handleDragLeave(event: React.DragEvent) {
		// dragleave also fires when the pointer crosses onto a child, and the stage is full
		// of them. Only a leave that actually left the frame counts.
		if (!frameRef.current?.contains(event.relatedTarget as Node | null)) {
			setDropActive(false);
		}
	}

	function handleDrop(event: React.DragEvent) {
		setDropActive(false);

		if (!editable) {
			return;
		}

		const payload = readAssetDragData(event.dataTransfer);
		// Images and sounds dragged in from the desktop, a file manager, or another tab. Read
		// only when the drag is not one of ours: a panel tile also sets `text/plain`, and a
		// browser that decided to synthesize a file out of that would place the wrong thing.
		const files = payload ? [] : stageFilesFrom(event.dataTransfer);

		if (!payload && files.length === 0) {
			return;
		}

		event.preventDefault();

		const frame = frameOffset();
		const point = {
			x: event.clientX - frame.left,
			y: event.clientY - frame.top
		};
		const at = box
			? snapDropPoint(box, camera, stage, mountToScene(box, camera, point))
			: {x: 0, y: 0};

		if (payload) {
			onDropAsset?.(payload, at);
		} else {
			onDropFiles?.(files, at, {x: event.clientX, y: event.clientY});
		}
	}

	function handleDoubleClick(event: React.MouseEvent) {
		if (
			(event.target as HTMLElement).closest?.(OWN_PRESS_SELECTOR) ||
			(event.target as HTMLElement).closest?.(CONTROL_SELECTOR)
		) {
			return;
		}

		// On a sprite, double click means "show me this thing": the same rect hit test the
		// press used, so what opens is what is drawn on top, not what the DOM says.
		const frame = frameOffset();
		const hit = hitTest(targetsRef.current, {
			x: event.clientX - frame.left,
			y: event.clientY - frame.top
		});

		if (hit !== undefined) {
			onOpenEntity?.(hit);
		}
	}

	// Recomputed only when the grid is on: the lines move with the camera and with every
	// relayout, and computing them while they are hidden would be per-keystroke work for
	// nothing.
	const gridMarks = React.useMemo(
		() => (grid && box ? gridLines(box, camera) : []),
		[box, camera, grid]
	);
	const centre = grid && box ? gridCentre(box, camera) : undefined;
	const rulers = React.useMemo(() => rulerMarks(gridMarks), [gridMarks]);
	const rulerCorner = useVisibleCorner(frameRef, grid ? box : undefined);
	// Each ruler rides the stage box's edge, or the viewport's once the view is zoomed in
	// and that edge has scrolled away — a ruler you have to scroll back to is not one.
	// Bottom rather than top: the stage tools float over the top edge.
	const rulerBottom = box
		? Math.max(0, Math.min(box.height, rulerCorner.y - box.top))
		: 0;
	const rulerLeft = box ? Math.max(0, rulerCorner.x - box.left) : 0;

	// Same bargain as the grid lines: the traces move with the camera and with every
	// relayout, and none of this is computed while the grid is off.
	const traces = React.useMemo(
		() =>
			grid
				? entityTraces({
						box,
						camera,
						orig: origStage,
						prev: prevStage,
						rects,
						stage
				  })
				: [],
		[box, camera, grid, origStage, prevStage, rects, stage]
	);

	const single = selection.length === 1 ? selection[0] : undefined;
	const singleRect = single === undefined ? undefined : rects.get(single);
	// A plane can still be SELECTED — the caret landing on its line does that — but there
	// is nothing to resize: `scale:` on a `fit:` entity is a key the parser warns about and
	// the renderer ignores. Handles at the stage corners would be a gesture that writes a
	// no-op into the file.
	const singleIsPlane =
		single !== undefined && !!stage.entities?.[single]?.fit;
	// A tilted sprite's handles ride round with its box. Only their POSITION turns: a
	// resize is a distance from the pivot, and rotating about that pivot leaves every
	// distance alone, so `scaleFrom` needs to know nothing about any of this.
	const singleEntity = single === undefined ? undefined : stage.entities?.[single];
	const singleRot = singleEntity?.rot ?? 0;
	const singlePivot =
		box && singleEntity ? originPoint(box, camera, singleEntity) : undefined;
	// Turned the same way the corners are, so the dot stays on the top edge of the box the
	// author can see rather than on the axis-aligned rect underneath it.
	const rotateAnchor = singleRect && rotateHandlePoint(singleRect);
	const rotateBase = rotateAnchor && {
		x: rotateAnchor.x,
		y: rotateAnchor.y - ROTATE_HANDLE_GAP_PX
	};
	const rotateHandle = rotateBase
		? singlePivot
			? rotatePoint(rotateBase, singlePivot, singleRot)
			: rotateBase
		: undefined;
	// Locked: still drawn as selected (the caret put it there), but nothing to grab.
	const singleLocked = !!singleEntity?.locked;

	// The entity a live move or resize is speaking for. A multi-select move reports the one
	// that was grabbed first rather than four stacked readouts, and a pan reports nothing —
	// the camera moved, the scene did not.
	const readoutId =
		active === 'move' ||
		active === 'scale' ||
		active === 'stretch' ||
		active === 'rot'
			? selection[0]
			: undefined;
	const readoutEntity =
		readoutId === undefined ? undefined : stage.entities?.[readoutId];
	const readoutRect = readoutId === undefined ? undefined : rects.get(readoutId);
	const readoutSize = displaySize(readoutRect, camera);
	// Above the sprite by default: a drag holds the pointer at the sprite, and the numbers
	// are no use underneath the hand that is moving it.
	const heavyArt = [
		...(heavy?.bg && box ? [{asset: heavy.bg, key: 'bg:', rect: box}] : []),
		...[...(heavy?.entities ?? [])].flatMap(([id, asset]) => {
			const rect = rects.get(id);

			return rect && !hidden?.has(id) ? [{asset, key: `on:${id}`, rect}] : [];
		})
	];
	const heavyAt = box ? heavyMarkPoints(heavyArt, box) : undefined;
	const heavyMarks = heavyArt.flatMap(({asset, key}) => {
		const at = heavyAt?.get(key);

		return at ? [{asset, at, key}] : [];
	});
	const readoutAbove = (readoutRect?.top ?? 0) > READOUT_HEIGHT_PX;

	return (
		<div
			className={classNames('stage-editor', {
				'camera-locked': cameraLocked,
				dragging,
				'drop-active': dropActive,
				'over-entity': !!hover,
				// A drag leaves the handle behind on its first pixel, and the frame's own
				// `grabbing` would take the cursor over from there. Turning is not grabbing.
				rotating: active === 'rot'
			})}
			data-testid="stage-editor"
			onDoubleClick={handleDoubleClick}
			onDragLeave={handleDragLeave}
			onDragOver={handleDragOver}
			onDrop={handleDrop}
			onPointerDown={handlePointerDown}
			onPointerLeave={() => setHover(undefined)}
			onPointerMove={handlePointerMove}
			ref={frameRef}
			tabIndex={0}
		>
			{children}
			<div className="stage-editor-markers">
				{/* Clipped to the stage box: zoomed in, the lines run past the letterbox,
				    and a grid drawn over the black bars claims stage where there is none. */}
				{grid && box && (
					<div
						className="stage-editor-grid"
						data-testid="stage-editor-grid"
						style={{
							height: box.height,
							left: box.left,
							top: box.top,
							width: box.width
						}}
					>
						{gridMarks.map(line => (
							<div
								className={`stage-editor-grid-line ${line.axis} ${line.kind}`}
								data-kind={line.kind}
								data-scene={line.scene}
								key={`${line.axis}:${line.scene}`}
								style={
									line.axis === 'x'
										? {left: line.at - box.left}
										: {top: line.at - box.top}
								}
							/>
						))}
						<div
							className="stage-editor-ruler x"
							data-testid="stage-editor-ruler-x"
							style={{top: rulerBottom}}
						>
							{rulers
								.filter(mark => mark.axis === 'x')
								.map(mark => (
									<span
										className={`stage-editor-ruler-label ${mark.kind}`}
										data-scene={mark.scene}
										key={mark.scene}
										style={{left: mark.at - box.left}}
									>
										{mark.text}
									</span>
								))}
						</div>
						<div
							className="stage-editor-ruler y"
							data-testid="stage-editor-ruler-y"
							style={{left: rulerLeft}}
						>
							{rulers
								.filter(
									mark =>
										mark.axis === 'y' &&
										// Over the bottom ruler is the corner both would claim.
										(mark.kind === 'baseline' ||
											mark.at - box.top + RULER_LABEL_PX <=
												rulerBottom - RULER_BAND_PX)
								)
								.map(mark => (
									<span
										className={`stage-editor-ruler-label ${mark.kind}`}
										data-scene={mark.scene}
										key={`${mark.kind}:${mark.scene}`}
										style={{top: mark.at - box.top}}
									>
										{mark.text}
									</span>
								))}
						</div>
						{centre && (
							<div
								className="stage-editor-grid-centre"
								data-testid="stage-editor-grid-centre"
								style={{left: centre.x - box.left, top: centre.y - box.top}}
							/>
						)}
					</div>
				)}
				{overscan && box && (
					<div
						className="stage-editor-frame"
						data-testid="stage-editor-frame"
						style={{
							height: box.height,
							left: box.left,
							top: box.top,
							width: box.width
						}}
					/>
				)}
				{/* Above the grid, below the selection: the ruler's outlines and ghosts are
				    what the grid lines are for, and the selection box still has to win. */}
				{grid && (
					<StageTraceLayer
						beatNote={beatNote}
						bounds={box}
						onJumpTo={onJumpTo}
						onPreview={onJumpTo ? onTracePreview : undefined}
						quiet={dragging}
						selection={selection}
						traces={traces}
					/>
				)}
				{guides.x !== undefined && (
					<div
						className="stage-editor-guide vertical"
						style={{left: guides.x}}
					/>
				)}
				{guides.y !== undefined && (
					<div
						className="stage-editor-guide horizontal"
						style={{top: guides.y}}
					/>
				)}
				{selection.map(id => {
					const rect = rects.get(id);
					const entity = stage.entities?.[id];

					if (!rect || !entity) {
						return null;
					}

					// No origin cross on a plane: `at:` is the one thing it does not have, so
					// a marker at the default baseline would name a coordinate nothing reads.
					const origin =
						box && !entity.fit ? originPoint(box, camera, entity) : undefined;
					// Read-only markers. A character's anchors are global — dragging one
					// here would silently move every other scene's bubbles, and that is
					// the character editor's business, not this one's.
					const anchor = renderer?.measure(id, 'bubble') ?? undefined;

					return (
						<React.Fragment key={id}>
							<div
								className={classNames('stage-editor-selection', {
									flash: flash === id,
									locked: entity.locked
								})}
								data-entity-id={id}
								style={{
									height: rect.height,
									left: rect.left,
									top: rect.top,
									width: rect.width,
									...boxRotation(rect, origin, entity.rot)
								}}
							>
								{/* The box's own outline is a move handle: a press on it drags
								    the selection even where another sprite is drawn on top,
								    which is the only way to grab something buried under a
								    bigger thing standing in front of it. */}
								{editable &&
									!entity.locked &&
									!entity.fit &&
									(['n', 'e', 's', 'w'] as const).map(side => (
										<div
											className={`stage-editor-move-edge ${side}`}
											data-testid={`stage-editor-move-edge-${side}`}
											key={side}
											onPointerDown={event =>
												pressControl(event, () =>
													beginGesture(event, 'move', selection)
												)
											}
										/>
									))}
							</div>
							{origin && (
								<div
									className={classNames('stage-editor-origin', {
										// The ref point of the thing being dragged: where its
										// `at:` is measured from, and what a resize pivots on.
										// Lit up only for the entity the gesture is about, so a
										// group move does not turn into a field of crosses.
										active:
											id === readoutId && !(active === 'scale' && pivotCentre)
									})}
									data-testid={
										id === readoutId ? 'stage-editor-origin-active' : undefined
									}
									style={{left: origin.x, top: origin.y}}
								/>
							)}
							{/* Alt-resize pivots on the rect centre instead, so that is where
							    the highlight goes — the marker follows the maths, it does not
							    describe an intention. */}
							{id === readoutId && active === 'scale' && pivotCentre && (
								<div
									className="stage-editor-origin active centre"
									data-testid="stage-editor-pivot-centre"
									style={{
										left: rect.left + rect.width / 2,
										top: rect.top + rect.height / 2
									}}
								/>
							)}
							{anchor && (
								<div
									className="stage-editor-anchor"
									style={{left: anchor.x, top: anchor.y}}
								/>
							)}
						</React.Fragment>
					);
				})}
				{/* The press goes through to the frame: a triangle is no hole in its sprite. */}
				{heavyMarks.map(({asset, at, key}) => (
					<HeavyMark
						asset={asset}
						className="stage-editor-heavy"
						key={key}
						style={{left: at.x, top: at.y}}
					/>
				))}
				{/* What the gesture is doing, in numbers: where the ref point now sits, and
				    how big the sprite is drawn. `at` is the ABSOLUTE position — the same
				    space the grid and the snap guides are in — which for an `of:` child is
				    not the offset its YAML line holds. */}
				{readoutEntity && readoutRect && (
					<div
						className="stage-editor-readout"
						data-testid="stage-editor-readout"
						style={{
							left: Math.max(0, readoutRect.left),
							top: readoutAbove
								? readoutRect.top - READOUT_GAP_PX
								: readoutRect.top + readoutRect.height + READOUT_GAP_PX,
							transform: readoutAbove ? 'translateY(-100%)' : undefined
						}}
					>
						{active === 'rot' ? (
							<span className="rot">
								{Math.round(readoutEntity.rot ?? 0)}&deg;
							</span>
						) : active === 'stretch' ? (
							<span className="scale">
								&harr;{roundCoord(readoutEntity.stretch?.x ?? 1)} &varr;
								{roundCoord(readoutEntity.stretch?.y ?? 1)}
							</span>
						) : active === 'scale' ? (
							<span className="scale">
								&times;{roundCoord(readoutEntity.scale ?? 1)}
							</span>
						) : (
							<span className="at">
								x {roundCoord(readoutEntity.at.x)} y{' '}
								{roundCoord(readoutEntity.at.y)}
							</span>
						)}
						<span className="size">
							{readoutSize.width} &times; {readoutSize.height}
						</span>
						{selection.length > 1 && (
							<span className="more">+{selection.length - 1}</span>
						)}
					</div>
				)}
				{/* Handles only for a single selection: a group resize would need an
				    anchor that is nobody's origin. Multi-select gets move only. */}
				{editable &&
					single !== undefined &&
					!singleIsPlane &&
					!singleLocked &&
					singleRect &&
					Object.entries(edgePoints(singleRect)).map(([edge, middle]) => {
						const point = singlePivot
							? rotatePoint(middle, singlePivot, singleRot)
							: middle;

						return (
							<div
								className={`stage-editor-handle edge ${edge}`}
								data-handle={edge}
								data-testid={`stage-editor-edge-${edge}`}
								key={edge}
								onPointerDown={event =>
									pressControl(event, () => {
										beginGesture(event, 'stretch', [single]);

										if (gestureRef.current) {
											gestureRef.current.edge = edge as EdgeId;
										}
									})
								}
								style={{
									left: point.x,
									top: point.y,
									transform: singleRot ? `rotate(${singleRot}deg)` : undefined
								}}
							/>
						);
					})}
				{editable &&
					single !== undefined &&
					!singleIsPlane &&
					!singleLocked &&
					singleRect &&
					Object.entries(handlePoints(singleRect)).map(([handle, corner]) => {
						const point = singlePivot
							? rotatePoint(corner, singlePivot, singleRot)
							: corner;

						return (
						<div
							className={`stage-editor-handle ${handle}`}
							data-handle={handle}
							key={handle}
							onPointerDown={event =>
								pressControl(event, () =>
									beginGesture(event, 'scale', [single], handle as HandleId)
								)
							}
							style={{left: point.x, top: point.y}}
						/>
						);
					})}
				{/* The fifth dot, and the only one that is not a corner: rotation has no
				    direction to be dragged in, so it gets the middle of the top edge and
				    rides round with the box like the corners do. The sprite's ORIGIN is
				    what it turns about — a character's feet, a prop's pinned anchor —
				    which is the point the green cross has always marked and which lights
				    orange for the duration, so the author can see the centre of the turn
				    without a second draggable thing to keep in sync. Moving that centre is
				    the character/asset editor's business; there is no per-scene pivot. */}
				{editable && single !== undefined && !singleLocked && rotateHandle && (
					<div
						aria-label={t('dialogs.passageEdit.scenePreview.rotate')}
						className="stage-editor-handle rot"
						data-handle="rot"
						data-testid="stage-editor-rotate"
						onPointerDown={event =>
							pressControl(event, () => beginGesture(event, 'rot', [single]))
						}
						role="button"
						style={{
							left: rotateHandle.x,
							top: rotateHandle.y
						}}
						title={t('dialogs.passageEdit.scenePreview.rotate')}
					/>
				)}
			</div>
		</div>
	);
};
