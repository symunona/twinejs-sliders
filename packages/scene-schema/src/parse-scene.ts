/**
 * `parseScene` — text in, best-effort Scene + positioned errors out (spec 05).
 *
 * Two rules drive every decision in here:
 *
 *  1. A Scene is ALWAYS returned, however broken the input. The preview keeps rendering
 *     instead of blanking on every half-typed line.
 *  2. Every error carries a 1-indexed line/col derived from the YAML node range, so the
 *     editor can put a dot in the gutter and a squiggle under the range.
 */

import {
	LineCounter,
	YAMLMap,
	isAlias,
	isMap,
	isScalar,
	isSeq,
	parseDocument
} from 'yaml';
import type {Pair, Scalar, YAMLSeq} from 'yaml';
import {parseCondition} from './condition';
import {
	BUBBLE_ALIGNS,
	BUBBLE_ANCHORS,
	BUBBLE_ENTERS,
	BUBBLE_LEAVES,
	BUBBLE_KEYS,
	BUBBLE_PLACES,
	BUBBLE_SIZINGS,
	BUBBLE_TAILS,
	BUBBLE_VALIGNS,
	EASE_KINDS,
	EASE_NAMES,
	ENTITY_FITS,
	CROP_KEYS,
	GROUP_IGNORES,
	GROUP_MEMBER_KEYS,
	GRADE_KEYS,
	GRADE_MAP_KEYS,
	GRADE_RANGES,
	gradeColor,
	clampGradeValue,
	EMIT_BLENDS,
	EMIT_KEYS,
	EMIT_RANGES,
	VIDEO_FLAGS,
	VIDEO_KEYS,
	TEXT_KEYS,
	assetlessEntityIds,
	videoSource,
	type EntityVideo,
	type EntityText,
	type LineIndent,
	clampEmitValue,
	normalizeHex,
	type EmitNumberKey,
	type EmitPatch,
	FIT_Z,
	LAYERS,
	LAYER_BASELINE,
	LAYER_Z,
	MUSIC_MAIN_TRACK,
	POSE_LOOPS,
	SCENE_LOCKS,
	easeValue,
	formatSceneTransition,
	parseSceneTransition,
	SCENE_TRANSITION_KEYS,
	type Beat,
	type BeatEase,
	type BeatPart,
	type BubbleAnchor,
	type BubbleEnter,
	type BubbleLeave,
	type BubblePlace,
	type BubbleSizing,
	type BubbleTailMode,
	type BubbleAlign,
	type BubbleValign,
	type BubbleStyle,
	type Camera,
	type EntityFit,
	type EntityCrop,
	type GroupMember,
	type EntityGrade,
	type EntityKind,
	type GradeKey,
	type GradeMap,
	type EntityPatch,
	type EntityLink,
	type EntityLinkSpan,
	type EntityPatchBody,
	type Frac2,
	type Layer,
	type LinkListShow,
	type LinkListStyle,
	type MusicEntry,
	type MusicLoop,
	type MusicSpec,
	type ParseResult,
	type PoseLoop,
	type Scene,
	type SceneError,
	type SceneErrorCode,
	type SceneFix,
	type SceneLink,
	type SceneLock,
	type SceneSeverity,
	type SceneSpan,
	type SceneStep,
	type StageBgFx,
	type StageFx,
	type StageSound,
	type Vec2
} from '@sliders/scene-types';
import {RaggedBlockLine, raggedBlockLines} from './block-scalar';
import {keyFix, nearestKey} from './levenshtein';
import {scanWikiLinks} from './links';

export const TOP_LEVEL_KEYS = [
	'from',
	'bg',
	'camera',
	'cast',
	'props',
	'entities',
	'fx',
	'music',
	'autoAdvance',
	'ease',
	'transition',
	'bubble',
	'locked',
	'beats',
	'links',
	'linkList'
] as const;

/** Keys accepted inside a `cast:` / `props:` / `entities:` entry. */
export const ENTITY_KEYS = [
	'at',
	'of',
	'scale',
	'stretch',
	'crop',
	'group',
	'rot',
	'pose',
	'poseLoop',
	'flip',
	'fit',
	'layer',
	'z',
	'opacity',
	'grade',
	'emit',
	'video',
	'text',
	'motion',
	'locked',
	'ref',
	'link',
	'highlight',
	'pulse',
	'if'
] as const;

/** Keys inside the long form of an entity's `motion:` — `motion: {id: …, speed: 12}`. */
export const MOTION_KEYS = ['id', 'speed'] as const;

/**
 * Keys inside the long form of an entity's `link:` — `link: {to: Cellar, if: has_key}`.
 *
 * `to` and `if` only: an entity link borrows the `links:` block's grammar, not its
 * presentation. `icon:` and `transition:` belong to a link the reader is shown as a row of
 * choices, and this one is a door.
 */
export const LINK_ENTITY_KEYS = ['to', 'if'] as const;

/**
 * Entity keys a `fit:` plane has no use for.
 *
 * A plane fills the stage box, so there is no sprite box to place (`at`), to hang off
 * another one (`of`), to size (`scale`), to crop or to turn (`rot`). The renderer ignores them;
 * the parser says so out loud, because a key that silently does nothing is the trap this
 * format keeps setting for its authors.
 */
export const FIT_IGNORES = ['at', 'of', 'scale', 'stretch', 'crop', 'rot'] as const;

/**
 * Keys inside one step of a `pose:` list.
 *
 * `name` is the pose; the rest are the entity's own placement keys, meaning what they mean
 * on the entity. `of`, `z`, `ref`, `link` and `highlight` are deliberately NOT here: a step
 * list animates one sprite in place, and a step that could re-parent it, re-point it or
 * change where it leads would be a beat wearing a step's clothes.
 */
export const SCENE_STEP_KEYS = [
	'name',
	'dur',
	'ease',
	'at',
	'scale',
	'rot',
	'flip',
	'opacity'
] as const;

/** Beat map keys that are commands rather than a speaker id. */
export const BEAT_COMMAND_KEYS = [
	'box',
	'wait',
	'fx',
	'sfx',
	'mark',
	'bg',
	'music'
] as const;

/** Keys accepted inside a `box:` map. The scalar form `box: "text"` stays the short way. */
export const BOX_KEYS = [
	'text',
	'as',
	'bubble',
	'dur',
	'ease',
	'sfx',
	'bg',
	'music',
	'if'
] as const;

/** Keys a beat may add to its speaker's entry beyond the entity keys. */
export const SAY_KEYS = ['say', 'as', 'bubble'] as const;

/**
 * Keys a beat body accepts that belong neither to the entity nor to its speech.
 *
 * Kept apart from `SAY_KEYS` because a beat that only stages something (`- mira: {at: 0.3,
 * dur: 0.8}`) takes these and says nothing, and apart from `ENTITY_KEYS` because they must
 * stay an unknown key inside `cast:` / `props:` / `entities:` — timing belongs to a moment,
 * not to a sprite.
 *
 * Not `BEAT_KEYS`: that name is already a local in the format's `scene-mode.ts`.
 */
export const BEAT_BODY_KEYS = ['dur', 'ease', 'spin', 'sfx', 'bg', 'music'] as const;

export const CAMERA_KEYS = ['at', 'zoom'] as const;

/** Keys inside the long form of an `sfx:` entry. */
export const SOUND_KEYS = ['id', 'volume'] as const;

/**
 * Keys inside the long form of a `music:` value, and of one track in a keyed `music:` map.
 *
 * `stop-other-tracks` is the one that belongs to the whole `music:` value rather than to a
 * track, and it is RESERVED as a track name: in a keyed map it is the only key that is not
 * a track. Listed here anyway, because to the author it is one more thing `music:` takes,
 * and Scene Help and the completion hints read this one list.
 */
export const MUSIC_KEYS = [
	'id',
	'volume',
	'loop',
	'fade',
	'start',
	'restart',
	'stop-other-tracks'
] as const;

/** Keys inside a loop section, `loop: {from: 2s, to: 14s}`. */
export const LOOP_KEYS = ['from', 'to'] as const;

/**
 * Keys inside the long form of a `bg:` entry — `bg: {id: cellar, fx: parallax_left}`.
 *
 * The motion is spelled `fx:` because that is what the stage already calls a visual effect
 * (`fx: [rain@0.6]`), and `sfx:` next door is a SOUND. Guessing `sfx:` here is the one
 * wrong guess worth predicting, so it gets a hand-written hint rather than a typo fix.
 */
export const BG_KEYS = ['id', 'fx', 'speed'] as const;

export const LINK_KEYS = ['to', 'if', 'icon', 'transition'] as const;

/**
 * Keys inside the scene's `linkList:` block — where the bottom link list is drawn.
 *
 * `icon` and `transition` repeat two of `LINK_KEYS` on purpose: here they are the DEFAULT
 * every entry inherits, there they are one entry's own answer. The parser keeps them
 * apart — nothing is merged into a `SceneLink` at parse time — because a scene that
 * inherits its links from another one would otherwise carry this scene's defaults baked
 * into them.
 */
export const LINK_LIST_KEYS = [
	'as',
	'at',
	'w',
	'h',
	'show',
	'icon',
	'transition'
] as const;

/**
 * Typed rather than `as const` so a value that is not a `LinkListShow` fails the build
 * here, where the check lives, instead of being reported as an unknown token at runtime.
 */
export const LINK_LIST_SHOWS: readonly LinkListShow[] = ['auto', 'always', 'never'];

/** The single tag the subset permits: `cast: !only {…}`. */
const ONLY_TAG = '!only';

/**
 * Above this a sprite is many stage-heights tall, so the author almost certainly meant a
 * fraction. A warning, not an error — a deliberately huge prop is a legitimate effect.
 */
const MAX_SCALE = 10;

/**
 * Past this a beat sits still for a minute, which is almost always seconds-vs-milliseconds.
 * A warning, not an error — a deliberately long hold is a legitimate effect.
 */
const MAX_DUR = 60;

/**
 * A rotation past a full turn draws exactly as `rot % 360` does, so writing one is almost
 * always a misunderstanding — an author reaching for a spin, which is `spin:` on a beat.
 * A warning, not an error: the drawing is still well defined.
 */
const MAX_ROT = 360;

/** More turns than this in one beat = degrees written by mistake (`spin: 360`). Warned. */
const MAX_SPIN = 20;

interface Ctx {
	errors: SceneError[];
	lineCounter: LineCounter;
	/** `[[name]]` uses awaiting a links: entry, checked once the whole doc is parsed. */
	pendingLinks: {name: string; node: unknown}[];
	/** Inline `[[name -> Target]]` links, applied only where links: is silent. */
	inlineLinks: Map<string, string>;
	/** Where each links: entry was written, so a late error can point at it. */
	linkNodes: Map<string, unknown>;
	/**
	 * Where each link's TARGET was written -- the `to:` value, or the beat text that
	 * carried an inline `[[name -> Target]]`. Reported as `linkSpans` so the editor can
	 * mark a target that names no passage; the parser itself has no story to check against.
	 */
	linkTargetNodes: Map<string, unknown>;
	/**
	 * Where each link's `if:` was written. Reported as `linkIfSpans` for the same reason
	 * the target spans are: a condition names story variables, and the parser has no story.
	 */
	linkIfNodes: Map<string, unknown>;
	/**
	 * Every entity and beat `if:`, with a label for the message and where it was written.
	 * Reported as `conditionSpans`, for the reason `linkIfNodes` is.
	 */
	conditionNodes: {if: string; what: string; node: unknown}[];
	/** Where each beat was written, in `scene.beats` order. Reported as `beatSpans`. */
	beatNodes: unknown[];
	/**
	 * Every entity `link:` value node, paired with the link it produced BY REFERENCE.
	 *
	 * By reference because the named-link post-pass runs later and fills in `to`; holding
	 * the object means the span list reports what the link finally resolved to, with no
	 * second lookup that could disagree with the first.
	 */
	entityLinkNodes: {node: unknown; link: EntityLink}[];
	/** `mira: ~` nodes, legal only once we know whether `from:` was set. */
	pendingRemovals: {id: string; node: unknown}[];
	/** `of:` edges declared in THIS block, with the node to point an error at. */
	ofEdges: {id: string; parent: string; node: unknown}[];
	/** Every id this document declares `fit:` on, wherever it declared it. */
	fitIds: Set<string>;
	/** `at`/`of`/`scale`/`rot` keys, warned about only if their entity turns out to be a plane. */
	fitIgnored: {id: string; key: string; node: unknown}[];
	/** Every `video:` map, to warn about one that never gets a url. */
	videoNodes: {id: string; node: unknown}[];
	/** Every say beat, by speaker — a plane has no sprite for a bubble to hang off. */
	sayBeats: {id: string; node: unknown}[];
}

// ---------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------

interface Span {
	line: number;
	col: number;
	endLine?: number;
	endCol?: number;
}

function rangeOf(node: unknown): [number, number, number] | undefined {
	const range = (node as {range?: [number, number, number]} | null)?.range;

	return Array.isArray(range) ? range : undefined;
}

function spanOf(ctx: Ctx, node: unknown): Span {
	const range = rangeOf(node);

	if (!range) {
		return {col: 1, line: 1};
	}

	const start = ctx.lineCounter.linePos(range[0]);
	const end = ctx.lineCounter.linePos(range[1]);

	return {col: start.col, endCol: end.col, endLine: end.line, line: start.line};
}

function addError(
	ctx: Ctx,
	code: SceneErrorCode,
	message: string,
	node: unknown,
	options: {
		hint?: string;
		severity?: SceneSeverity;
		/**
		 * A mechanical repair, without its span. The span is the node's own — every caller
		 * that can offer a fix already points the error at the exact token to replace.
		 */
		fix?: Omit<SceneFix, keyof SceneSpan>;
	} = {}
): void {
	const span = spanOf(ctx, node);

	// An unrecognized key never fails a scene: it is dropped and the rest still plays.
	ctx.errors.push({
		code,
		fix: options.fix && {...options.fix, ...span},
		hint: options.hint,
		message,
		severity:
			code === 'unknown-key' ? 'warning' : options.severity ?? 'error',
		...span
	});
}

// ---------------------------------------------------------------------------
// Subset enforcement (spec 05, "The subset")
// ---------------------------------------------------------------------------

function checkSubset(ctx: Ctx, node: unknown, depth = 0): void {
	if (node === null || typeof node !== 'object' || depth > 64) {
		return;
	}

	if (isAlias(node)) {
		addError(
			ctx,
			'subset-violation',
			`Aliases ('*${node.source}') are not allowed in a scene block.`,
			node,
			{hint: 'Write the value out in full, or use `from:` to inherit a state.'}
		);
		return;
	}

	const anchor = (node as {anchor?: string}).anchor;

	if (anchor !== undefined) {
		addError(
			ctx,
			'subset-violation',
			`Anchors ('&${anchor}') are not allowed in a scene block.`,
			node,
			{hint: 'Use `from:` to reuse a state instead.'}
		);
	}

	const tag = (node as {tag?: string}).tag;

	if (tag !== undefined && tag !== ONLY_TAG) {
		// `if: !has_key` is the one a reader writes without meaning a tag at all: YAML takes
		// the leading `!` and the condition is gone. Say how to get it back.
		addError(ctx, 'subset-violation', `Tags ('${tag}') are not allowed in a scene block.`, node, {
			hint: `A leading ! starts a YAML tag. For a condition, write "${tag}" in quotes, or not ${tag.replace(/^!+/, '')}.`
		});
	}

	if (isScalar(node) && (node as Scalar).type === 'BLOCK_FOLDED') {
		addError(
			ctx,
			'subset-violation',
			"Folded block scalars ('>') are not allowed in a scene block.",
			node,
			{hint: "Use a literal block scalar ('|') instead."}
		);
	}

	if (isMap(node)) {
		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			checkSubset(ctx, pair.key, depth + 1);
			checkSubset(ctx, pair.value, depth + 1);
		}
	} else if (isSeq(node)) {
		for (const item of (node as YAMLSeq).items) {
			checkSubset(ctx, item, depth + 1);
		}
	}
}

// ---------------------------------------------------------------------------
// Scalar helpers
// ---------------------------------------------------------------------------

function scalarValue(node: unknown): unknown {
	return isScalar(node) ? (node as Scalar).value : undefined;
}

function isNullNode(node: unknown): boolean {
	return node === null || (isScalar(node) && (node as Scalar).value === null);
}

function asString(ctx: Ctx, node: unknown, what: string): string | undefined {
	if (!isScalar(node)) {
		addError(ctx, 'bad-value', `${what} must be a single value.`, node);
		return undefined;
	}

	const value = scalarValue(node);

	if (typeof value === 'string') {
		return value;
	}

	if (typeof value === 'number' || typeof value === 'boolean') {
		return String(value);
	}

	addError(ctx, 'bad-value', `${what} must be text.`, node);
	return undefined;
}

/**
 * `asString`, but for a slot that NAMES something — a passage, a scene, an entity, an
 * asset. Takes the scalar's source text whenever YAML resolved it to a non-string.
 *
 * A passage called `04` is written `to: 04`, and the YAML 1.2 core schema reads that as
 * the NUMBER 4; `String(4)` is `"4"`, so the link quietly pointed at a passage nobody has.
 * The story map disagreed as well — its own line scanner reads raw text and drew the arrow
 * at `04` — so the arrow and the player went to different places. `007`, `1.50` and `True`
 * are all the same trap. Ordinary text (dialogue, `if:` expressions, style tokens) keeps
 * normal scalar resolution: only a name is allowed to ignore what YAML made of it.
 *
 * Only PLAIN scalars are read from source. `.source` on a quoted scalar has its quotes
 * stripped but its escapes still raw, and a plain scalar may fold over several lines, so
 * once YAML has produced a string that string is always the better answer.
 */
function asSourceString(
	ctx: Ctx,
	node: unknown,
	what: string
): string | undefined {
	if (isScalar(node)) {
		const scalar = node as Scalar;

		if (
			scalar.type === 'PLAIN' &&
			typeof scalar.source === 'string' &&
			typeof scalar.value !== 'string' &&
			scalar.value !== null
		) {
			return scalar.source;
		}
	}

	return asString(ctx, node, what);
}

function asNumber(ctx: Ctx, node: unknown, what: string): number | undefined {
	const value = scalarValue(node);

	if (typeof value === 'number' && Number.isFinite(value)) {
		return value;
	}

	addError(ctx, 'bad-value', `${what} must be a number.`, node);
	return undefined;
}

/**
 * An `if:` value: text, and a condition that parses (`condition.ts`).
 *
 * A condition that does not parse is still returned. The player reads a broken condition
 * as false, so the thing it gates stays hidden — which is what the red squiggle says too.
 * Dropping it here would show the thing instead, and the author would see the opposite of
 * what they will get once the typo is fixed.
 */
function parseIf(ctx: Ctx, node: unknown, what: string): string | undefined {
	const text = asString(ctx, node, what);

	if (text === undefined) {
		return undefined;
	}

	const {error} = parseCondition(text);

	if (error) {
		addError(ctx, 'bad-value', `${what}: ${error.message}`, node, {
			hint: error.hint
		});
	}

	return text;
}

/**
 * `rot:` — degrees, clockwise, about the entity's own origin.
 *
 * Shared by the entity body and by one step of a pose list so the two can never disagree
 * about what a rotation is. Negative is anticlockwise and perfectly ordinary, so the only
 * thing worth saying is that a value past a whole turn draws as a smaller one.
 */
function parseRot(ctx: Ctx, node: unknown): number | undefined {
	const rot = asNumber(ctx, node, 'rot');

	if (rot === undefined) {
		return undefined;
	}

	if (Math.abs(rot) > MAX_ROT) {
		addError(
			ctx,
			'bad-value',
			`rot of ${rot} draws the same as ${rot % MAX_ROT}.`,
			node,
			{
				hint: 'rot is degrees clockwise about the entity origin. A turn in place is `spin: 1` on a beat.',
				severity: 'warning'
			}
		);
	}

	return rot;
}

/**
 * `spin:` — whole turns during a beat, clockwise positive. Whole only: the sprite ends
 * where it began, so a part turn would jump back. A turn that stays is `rot:`.
 */
function parseSpin(ctx: Ctx, node: unknown): number | undefined {
	const spin = asNumber(ctx, node, 'spin');

	if (spin === undefined) {
		return undefined;
	}

	if (!Number.isInteger(spin)) {
		addError(ctx, 'bad-value', `spin of ${spin} is not a whole number of turns.`, node, {
			hint: 'spin: 1 is one full turn clockwise, -1 the other way. For a part turn that stays, use rot:.'
		});
		return undefined;
	}

	if (Math.abs(spin) > MAX_SPIN) {
		addError(ctx, 'bad-value', `spin of ${spin} is ${Math.abs(spin)} full turns.`, node, {
			hint: 'spin counts turns, not degrees. spin: 1 is one full turn.',
			severity: 'warning'
		});
	}

	return spin;
}

/**
 * `link:` on an entity — what clicking it does.
 *
 * A scalar is AMBIGUOUS on purpose, and stays that way until the whole document is parsed:
 * `link: escape` may name an entry in this scene's `links:` block, which need not have been
 * read yet. So the scalar is stashed in `name` and `resolveEntityLinks()` decides at the
 * end, when both halves exist. The map form states its target outright and needs no pass.
 */
function parseEntityLink(ctx: Ctx, node: unknown): EntityLink | undefined {
	if (isMap(node)) {
		const link: EntityLink = {};

		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === undefined) {
				addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
				continue;
			}

			switch (key) {
				case 'to': {
					// A passage called `04` is the string "04", not the number 4.
					const to = asSourceString(ctx, pair.value, 'link to');

					if (to !== undefined) {
						link.to = to;
					}

					break;
				}

				case 'if': {
					const cond = parseIf(ctx, pair.value, 'link if');

					if (cond !== undefined) {
						link.if = cond;
					}

					break;
				}

				default:
					addError(
						ctx,
						'unknown-key',
						`Unknown key '${key}'.`,
						pair.key,
						{...keyFix(key, LINK_ENTITY_KEYS)}
					);
			}
		}

		if (link.to === undefined) {
			addError(ctx, 'bad-value', 'A link needs a `to:`.', node, {
				hint: 'link: {to: Cellar} — or write the passage name on its own, `link: Cellar`.'
			});

			return undefined;
		}

		return link;
	}

	const name = asSourceString(ctx, node, 'link');

	return name === undefined ? undefined : {name};
}

function asBoolean(ctx: Ctx, node: unknown, what: string): boolean | undefined {
	const value = scalarValue(node);

	if (typeof value === 'boolean') {
		return value;
	}

	addError(ctx, 'bad-value', `${what} must be true or false.`, node);
	return undefined;
}

function keyName(pair: Pair<unknown, unknown>): string | undefined {
	const key = pair.key;

	if (isScalar(key)) {
		const value = (key as Scalar).value;

		if (typeof value === 'string') {
			return value;
		}

		if (typeof value === 'number' || typeof value === 'boolean') {
			// An entity id or link name of `04:` resolves to the number 4 — the same trap
			// asSourceString exists for. The text the author typed is the name they meant.
			const source = (key as Scalar).source;

			return (key as Scalar).type === 'PLAIN' && typeof source === 'string'
				? source
				: String(value);
		}
	}

	return undefined;
}

// ---------------------------------------------------------------------------
// Coordinates (spec 02, "Coordinates")
// ---------------------------------------------------------------------------

/**
 * How far off the stage a coordinate may sit before it is worth a word.
 *
 * NOT 1. Parking an entity off the stage is the ordinary way to walk one on: `at: -1.6`
 * in the opening beat, then `at: -0.3` in the next, and the character enters from the
 * left. Warning at the stage edge fired on most entrances and painted the player's
 * warning list red for a scene that was doing exactly what it meant to.
 *
 * What survives is the pixel typo: `at: 400` or `at: [120, 80]` from someone who read the
 * numbers as screen coordinates. Nothing legitimate reaches eight stage-widths out, so
 * the bound catches that reading and lets every entrance through.
 */
const OFF_STAGE_LIMIT = 8;

function checkRange(ctx: Ctx, value: number, axis: 'x' | 'y', node: unknown): void {
	if (value < -OFF_STAGE_LIMIT || value > OFF_STAGE_LIMIT) {
		addError(
			ctx,
			'bad-coordinate',
			`${axis} of ${value} is far outside the stage (-1 to 1).`,
			node,
			{
				hint: 'Coordinates are normalized, never pixels: -1 is the left/bottom edge, +1 the right/top. Just off the stage (-1.6, say) is fine — that is how an entity walks on.',
				severity: 'warning'
			}
		);
	}
}

/**
 * `at: -0.4` (bare number, x only) or `at: [x, y]`.
 *
 * A bare number leaves y at `baseline` — the type contract keeps Vec2 fully populated, so
 * "y omitted" has to be materialized as a concrete number here rather than left absent.
 *
 * `baseline` is the layer baseline for an ordinary entity: the floor, not the vertical
 * centre. For an `of:` child it is ZERO, because the number is an OFFSET — "0.4 to my
 * parent's right", not "0.4 across and 0.85 below it". Baking the floor into an offset
 * drops every child a stage-height under its parent, which is off-screen for anything
 * standing on the floor already.
 */
function parseAt(
	ctx: Ctx,
	node: unknown,
	what = 'at',
	baseline = LAYER_BASELINE
): Vec2 | undefined {
	if (isScalar(node)) {
		const value = scalarValue(node);

		if (typeof value === 'number' && Number.isFinite(value)) {
			checkRange(ctx, value, 'x', node);
			// A bare number is x only; y snaps to the layer baseline (spec 02), which is
			// the floor, not the vertical centre.
			return {x: value, y: baseline};
		}

		addError(
			ctx,
			'bad-coordinate',
			`${what} must be a number or [x, y].`,
			node
		);
		return undefined;
	}

	if (isSeq(node)) {
		const items = (node as YAMLSeq).items;

		if (items.length !== 2) {
			addError(
				ctx,
				'bad-coordinate',
				`${what} must have exactly two numbers, [x, y].`,
				node
			);
			return undefined;
		}

		const x = scalarValue(items[0]);
		const y = scalarValue(items[1]);

		if (
			typeof x !== 'number' ||
			typeof y !== 'number' ||
			!Number.isFinite(x) ||
			!Number.isFinite(y)
		) {
			addError(ctx, 'bad-coordinate', `${what} must be two numbers, [x, y].`, node);
			return undefined;
		}

		checkRange(ctx, x, 'x', items[0]);
		checkRange(ctx, y, 'y', items[1]);
		return {x, y};
	}

	addError(ctx, 'bad-coordinate', `${what} must be a number or [x, y].`, node);
	return undefined;
}


/**
 * `stretch: [x, y]` — two positive multipliers on top of `scale`. A bare number is not
 * accepted: one number is what `scale:` already means, and guessing an axis for it would
 * be a second meaning for the same spelling.
 */
function parseStretch(ctx: Ctx, node: unknown): Vec2 | undefined {
	const hint = 'stretch: [x, y] squeezes the art. [1, 1] is its own shape, [1.5, 1] wider.';

	if (!isSeq(node) || (node as YAMLSeq).items.length !== 2) {
		addError(ctx, 'bad-value', 'stretch must be two numbers, [x, y].', node, {hint});
		return undefined;
	}

	const items = (node as YAMLSeq).items;
	const x = asNumber(ctx, items[0], 'stretch x');
	const y = asNumber(ctx, items[1], 'stretch y');

	if (x === undefined || y === undefined) {
		return undefined;
	}

	if (x <= 0 || y <= 0) {
		addError(ctx, 'bad-value', `stretch of [${x}, ${y}] is not a size.`, node, {
			hint
		});
		return undefined;
	}

	return {x, y};
}

/**
 * `crop: {x: 0.1, y: 0, w: 0.5, h: 1}` — the part of the picture that shows, in fractions of
 * it. `x`/`y` left out = 0, `w`/`h` left out = all the rest.
 *
 * All or nothing: with one key wrong the picture stays whole, because a crop missing a side
 * would show a part nobody chose.
 */
function parseCrop(ctx: Ctx, node: unknown): EntityCrop | undefined {
	const hint =
		'crop: {x: 0.25, y: 0, w: 0.5, h: 1} shows the middle half. Fractions of the picture, from its top left. crop: ~ clears it.';

	if (!isMap(node) || (node as YAMLMap).items.length === 0) {
		addError(ctx, 'bad-value', 'crop must be a map of x, y, w, h.', node, {hint});
		return undefined;
	}

	const given: Partial<EntityCrop> = {};
	let bad = false;

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		if (!(CROP_KEYS as readonly string[]).includes(key)) {
			const fix = keyFix(key, CROP_KEYS);

			addError(ctx, 'unknown-key', `Unknown crop key '${key}'.`, pair.key, {
				...fix,
				hint: fix.hint ?? hint
			});
			continue;
		}

		const value = asNumber(ctx, pair.value, `crop ${key}`);

		if (value === undefined) {
			bad = true;
		} else {
			given[key as keyof EntityCrop] = value;
		}
	}

	if (bad) {
		return undefined;
	}

	const x = given.x ?? 0;
	const y = given.y ?? 0;
	const crop = {h: given.h ?? 1 - y, w: given.w ?? 1 - x, x, y};

	if (crop.w <= 0 || crop.h <= 0) {
		addError(ctx, 'bad-value', 'crop leaves nothing of the picture.', node, {hint});
		return undefined;
	}

	// Outside the picture is allowed (an empty edge), missing it altogether is a mistake,
	// nearly always pixels written for fractions.
	if (x >= 1 || y >= 1 || x + crop.w <= 0 || y + crop.h <= 0) {
		addError(ctx, 'bad-value', 'crop lies outside the picture: nothing shows.', node, {
			hint,
			severity: 'warning'
		});
	}

	return crop;
}

/**
 * `motion: scroll_infinite_left`, or `motion: {id: scroll_infinite_left, speed: 12}`.
 *
 * The backdrop's `fx:` grammar, minus the asset: the entity already says what it is.
 */
function parseMotion(ctx: Ctx, node: unknown): StageBgFx | undefined {
	if (isScalar(node)) {
		const id = asString(ctx, node, 'motion');

		return id === undefined ? undefined : {id};
	}

	if (isMap(node)) {
		let id: string | undefined;
		let speed: number | undefined;

		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === 'id') {
				id = asString(ctx, pair.value, 'motion id');
			} else if (key === 'speed') {
				const value = asNumber(ctx, pair.value, 'motion speed');

				if (value !== undefined) {
					if (value <= 0) {
						addError(
							ctx,
							'bad-value',
							`motion speed of ${value} is not a length of time.`,
							pair.value,
							{hint: 'speed: is the seconds one cycle of the motion takes.'}
						);
					} else {
						speed = value;
					}
				}
			} else if (key !== undefined) {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, MOTION_KEYS)
				});
			}
		}

		if (id === undefined) {
			addError(ctx, 'bad-value', 'A motion entry needs an id.', node, {
				hint: 'motion: {id: scroll_infinite_left, speed: 12}'
			});
			return undefined;
		}

		return {id, ...(speed !== undefined ? {speed} : {})};
	}

	addError(
		ctx,
		'bad-value',
		'motion: must be a motion name, e.g. `motion: parallax_left` or `motion: {id: scroll_infinite_left, speed: 12}`.',
		node
	);
	return undefined;
}

// ---------------------------------------------------------------------------
// Bubble style
// ---------------------------------------------------------------------------

/** `at: [0.5, 0.2]` inside a `bubble:` — fractions of the stage box, not scene units. */
function parseFrac2(ctx: Ctx, node: unknown, what: string): Frac2 | undefined {
	if (!isSeq(node) || (node as YAMLSeq).items.length !== 2) {
		addError(ctx, 'bad-coordinate', `${what} must be two numbers, [x, y].`, node, {
			hint: 'Bubble positions are fractions of the stage box: [0, 0] is its top left.'
		});
		return undefined;
	}

	const items = (node as YAMLSeq).items;
	const x = asNumber(ctx, items[0], `${what} x`);
	const y = asNumber(ctx, items[1], `${what} y`);

	if (x === undefined || y === undefined) {
		return undefined;
	}

	return {x, y};
}

/**
 * `as: yell` or the long form `bubble: {as: yell, place: top, w: 0.4}`.
 *
 * An unknown `as:` token is NOT an error. Presets are the styles the renderer ships CSS
 * for, and a story is free to invent its own and paint them in its stylesheet — the token
 * reaches the DOM either way. `place:` is the opposite: it changes where the renderer puts
 * the bubble, so a typo there has to be caught.
 */
function parseBubbleStyle(
	ctx: Ctx,
	node: unknown,
	what: string
): BubbleStyle | undefined {
	if (isScalar(node)) {
		const token = asString(ctx, node, what);

		return token === undefined ? undefined : {as: token};
	}

	if (!isMap(node)) {
		addError(
			ctx,
			'bad-value',
			`${what} must be a style name or a map of style keys.`,
			node
		);
		return undefined;
	}

	const style: BubbleStyle = {};

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		switch (key) {
			case 'as': {
				const token = asString(ctx, pair.value, 'as');

				if (token !== undefined) {
					style.as = token;
				}

				break;
			}

			case 'place': {
				const place = asString(ctx, pair.value, 'place');

				if (place === undefined) {
					break;
				}

				if (!(BUBBLE_PLACES as readonly string[]).includes(place)) {
					addError(ctx, 'bad-value', `Unknown place '${place}'.`, pair.value, {
						hint: `place: is one of ${BUBBLE_PLACES.join(', ')}.`
					});
					break;
				}

				style.place = place as BubblePlace;
				break;
			}

			case 'anchor': {
				const anchor = asString(ctx, pair.value, 'anchor');

				if (anchor === undefined) {
					break;
				}

				if (!(BUBBLE_ANCHORS as readonly string[]).includes(anchor)) {
					addError(ctx, 'bad-value', `Unknown anchor '${anchor}'.`, pair.value, {
						hint: `anchor: is one of ${BUBBLE_ANCHORS.join(
							', '
						)}. 'scene' detaches the bubble from its speaker.`
					});
					break;
				}

				style.anchor = anchor as BubbleAnchor;
				break;
			}

			case 'sizing': {
				const sizing = asString(ctx, pair.value, 'sizing');

				if (sizing === undefined) {
					break;
				}

				if (!(BUBBLE_SIZINGS as readonly string[]).includes(sizing)) {
					addError(ctx, 'bad-value', `Unknown sizing '${sizing}'.`, pair.value, {
						hint:
							`sizing: is one of ${BUBBLE_SIZINGS.join(', ')}. ` +
							"'absolute' fixes the box to w x h of the stage and scales the text; " +
							"'manual' fixes the same box and leaves the text its normal size."
					});
					break;
				}

				style.sizing = sizing as BubbleSizing;
				break;
			}

			case 'align': {
				const align = asString(ctx, pair.value, 'align');

				if (align === undefined) {
					break;
				}

				if (!(BUBBLE_ALIGNS as readonly string[]).includes(align)) {
					addError(ctx, 'bad-value', `Unknown align '${align}'.`, pair.value, {
						hint:
							`align: is one of ${BUBBLE_ALIGNS.join(', ')}` +
							(align === 'center'
								? " — spelled 'centre', like place: centre."
								: '.')
					});
					break;
				}

				style.align = align as BubbleAlign;
				break;
			}

			case 'valign': {
				const valign = asString(ctx, pair.value, 'valign');

				if (valign === undefined) {
					break;
				}

				if (!(BUBBLE_VALIGNS as readonly string[]).includes(valign)) {
					addError(ctx, 'bad-value', `Unknown valign '${valign}'.`, pair.value, {
						hint:
							`valign: is one of ${BUBBLE_VALIGNS.join(', ')}. ` +
							'Only a box taller than its words (sizing: absolute or manual) has room to move them.'
					});
					break;
				}

				style.valign = valign as BubbleValign;
				break;
			}

			case 'enter': {
				const enter = asString(ctx, pair.value, 'enter');

				if (enter === undefined) {
					break;
				}

				if (!(BUBBLE_ENTERS as readonly string[]).includes(enter)) {
					addError(ctx, 'bad-value', `Unknown enter '${enter}'.`, pair.value, {
						hint: `enter: is one of ${BUBBLE_ENTERS.join(', ')}. Default fade.`
					});
					break;
				}

				style.enter = enter as BubbleEnter;
				break;
			}

			case 'leave': {
				const leave = asString(ctx, pair.value, 'leave');

				if (leave === undefined) {
					break;
				}

				if (!(BUBBLE_LEAVES as readonly string[]).includes(leave)) {
					addError(ctx, 'bad-value', `Unknown leave '${leave}'.`, pair.value, {
						hint: `leave: is one of ${BUBBLE_LEAVES.join(', ')}. Default none.`
					});
					break;
				}

				style.leave = leave as BubbleLeave;
				break;
			}

			case 'enterDur':
			case 'leaveDur': {
				const seconds = asNumber(ctx, pair.value, key);

				if (seconds === undefined) {
					break;
				}

				if (seconds < 0) {
					addError(
						ctx,
						'bad-value',
						`${key} of ${seconds} is not a length of time.`,
						pair.value,
						{hint: `${key}: is the seconds the ${key === 'enterDur' ? 'enter' : 'leave'} animation takes, e.g. 0.3.`}
					);
					break;
				}

				style[key] = seconds;
				break;
			}

			case 'under': {
				const under = asString(ctx, pair.value, 'under');

				if (under !== undefined) {
					style.under = under;
				}

				break;
			}

			case 'at': {
				const at = parseFrac2(ctx, pair.value, 'bubble at');

				if (at) {
					style.at = at;
				}

				break;
			}

			case 'tail': {
				// A word (`mouth`, `nearest`, `none`) or a free stage point. A bare number is
				// a point gone wrong, so it goes on to be told it needs two.
				if (
					isScalar(pair.value) &&
					typeof (pair.value as Scalar).value === 'string'
				) {
					const mode = asString(ctx, pair.value, 'tail');

					if (mode === undefined) {
						break;
					}

					if (!(BUBBLE_TAILS as readonly string[]).includes(mode)) {
						addError(ctx, 'bad-value', `Unknown tail '${mode}'.`, pair.value, {
							hint: `tail: is one of ${BUBBLE_TAILS.join(
								', '
							)}, or a stage point [x, y].`
						});
						break;
					}

					style.tail = mode as BubbleTailMode;
					break;
				}

				const tail = parseFrac2(ctx, pair.value, 'bubble tail');

				if (tail) {
					style.tail = tail;
				}

				break;
			}

			case 'w':
			case 'h': {
				const value = asNumber(ctx, pair.value, key);

				if (value === undefined) {
					break;
				}

				if (value <= 0 || value > 1) {
					addError(
						ctx,
						'bad-value',
						`Bubble ${key === 'w' ? 'width' : 'height'} of ${value} is outside 0 to 1.`,
						pair.value,
						{
							hint:
								key === 'w'
									? 'w: is a fraction of the stage width. 0.4 is a wide bubble.'
									: 'h: is a fraction of the stage height, and only sizing: absolute or manual reads it.'
						}
					);
					break;
				}

				style[key] = value;
				break;
			}

			case 'size': {
				const size = asNumber(ctx, pair.value, 'size');

				if (size === undefined) {
					break;
				}

				if (size <= 0) {
					addError(
						ctx,
						'bad-value',
						`Text size of ${size} is not a size.`,
						pair.value,
						{hint: 'size: multiplies the stage text size. 1 is normal.'}
					);
					break;
				}

				style.size = size;
				break;
			}

			case 'name':
			case 'bg':
			case 'accent':
			case 'color':
			case 'font': {
				const value = asString(ctx, pair.value, key);

				if (value !== undefined) {
					style[key] = value;
				}

				break;
			}

			default:
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, BUBBLE_KEYS)
				});
		}
	}

	return Object.keys(style).length > 0 ? style : undefined;
}

/** `as:` and `bubble:` land in the same object; whichever key is written later wins. */
function mergeBubbleStyle(
	base: BubbleStyle | undefined,
	extra: BubbleStyle | undefined
): BubbleStyle | undefined {
	if (!base) {
		return extra;
	}

	return extra ? {...base, ...extra} : base;
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

interface EntityBody {
	patch: EntityPatchBody;
	ref?: string;
	/**
	 * What a legacy `layer:` asked for, held back until the whole map is read.
	 *
	 * `layer:` is sugar for a `z` seed, and an explicit `z:` must beat it whichever order the
	 * author wrote the two keys in — YAML map order is the author's, not a precedence rule.
	 */
	layerZ?: number;
	say?: string;
	sayNode?: unknown;
	/** From `as:` and `bubble:`. Only a beat can carry these. */
	style?: BubbleStyle;
	/**
	 * From `dur:`. Only a beat can carry it.
	 *
	 * Deliberately NOT inside `patch`: `patch` is `Omit<StageEntity, …>`, so a `dur` there
	 * would be merged onto a live entity by `mergePatch`, and would make `hasPatch` true —
	 * turning `- mira: {dur: 1}` into a set beat that stages nothing.
	 */
	dur?: number;
	/** From `ease:`. Only a beat can carry it, for the same reason `dur` can. */
	ease?: BeatEase;
	/** From `spin:`. Only a beat can carry it: an event, so not in `patch` either. */
	spin?: number;
	/** From `sfx:`. Only a beat can carry it, for the same reason `dur` can. */
	sfx?: StageSound;
	/** From `bg:`. Only a beat can carry it: `cast:` names the backdrop at the top. */
	bg?: ParsedBg;
	/** From `music:`. Only a beat can carry it, for the reason `bg` can. `null` = `music: ~`. */
	music?: MusicSpec | null;
	/** Where `of:` was written, so a cycle found after the whole block is read can point at it. */
	ofNode?: unknown;
	/**
	 * From `if:`. Gates the entity (in `cast:`/`props:`) or the beat — never a stage key,
	 * so never in `patch`, for the reason `dur` is not.
	 */
	if?: string;
}

/**
 * A non-negative number of seconds, for the keys that name a length of time.
 *
 * `key` and `zeroHint` are the only things that differ between them: `dur: 0` snaps and
 * plays on, `autoAdvance: 0` waits for a click, and a message that named the wrong one
 * would send the author to the wrong key.
 */
function parseSeconds(
	ctx: Ctx,
	node: unknown,
	key: string,
	zeroHint: string,
	options: {
		/**
		 * Also take CSS's `2s` / `500ms`. Music's keys only, for now: a track's `fade:` and
		 * `start:` are copied out of an audio editor that shows milliseconds, and the unit
		 * in the value is what stops `start: 1500` meaning 25 minutes. `dur:` stays a bare
		 * number until there is a reason to open it up everywhere at once.
		 */
		units?: boolean;
		/**
		 * A position in a file rather than a hold. Four minutes into a track is ordinary, so
		 * the seconds-vs-milliseconds warning would fire on every honest value.
		 */
		long?: boolean;
	} = {}
): number | undefined {
	const seconds = options.units
		? asTime(ctx, node, key)
		: asNumber(ctx, node, key);

	if (seconds === undefined) {
		return undefined;
	}

	if (seconds < 0) {
		addError(ctx, 'bad-value', `${key} of ${seconds} is not a length of time.`, node, {
			hint: `${key}: is seconds. ${zeroHint}`
		});
		return undefined;
	}

	if (!options.long && seconds > MAX_DUR) {
		addError(
			ctx,
			'bad-value',
			`${key} of ${seconds} holds the scene still for over ${MAX_DUR} seconds.`,
			node,
			{hint: `${key}: is seconds, not milliseconds.`, severity: 'warning'}
		);
	}

	return seconds;
}

/** `2s`, `500ms`, `1.5` (seconds) — or `-1s`, which `parseSeconds` then refuses by name. */
const TIME_PATTERN = /^\s*(-?(?:\d+(?:\.\d*)?|\.\d+))\s*(s|ms)\s*$/i;

/**
 * A number of seconds, bare or with a CSS unit. Any sign: `parseSeconds` owns the range, so
 * a negative says "not a length of time" rather than "not a number".
 */
function asTime(ctx: Ctx, node: unknown, what: string): number | undefined {
	const value = scalarValue(node);

	if (typeof value === 'number' && Number.isFinite(value)) {
		return value;
	}

	const match = typeof value === 'string' ? TIME_PATTERN.exec(value) : null;

	if (match) {
		const amount = Number(match[1]);

		return match[2].toLowerCase() === 'ms' ? amount / 1000 : amount;
	}

	addError(ctx, 'bad-value', `${what} must be a length of time.`, node, {
		hint: `${what}: 2s, 500ms, or a bare number of seconds.`
	});
	return undefined;
}

/**
 * `dur:` — how long a beat holds the screen, in seconds.
 *
 * Shared by the beat body and by the `box:` map, which are the only two places that can
 * carry one. Zero is legal and means "snap, then move straight on"; the warning about a
 * `dur: 0` on a line of dialogue is the caller's job, since only it knows whether anything
 * is being read.
 */
function parseDur(ctx: Ctx, node: unknown): number | undefined {
	return parseSeconds(ctx, node, 'dur', 'dur: 0 snaps and moves straight on.');
}

/**
 * `locked:` — what a gesture must not change in this scene.
 *
 * `true` for the whole stage, or a list naming what is pinned. A bare `false` is accepted
 * and dropped rather than stored: it says the same thing as leaving the key out, and
 * carrying it would make "this scene unlocks the stage" look like a thing a scene can do to
 * somebody's preference, which it is not.
 */
function parseSceneLock(
	ctx: Ctx,
	node: unknown
): true | SceneLock[] | undefined {
	if (isScalar(node)) {
		const flag = asBoolean(ctx, node, 'locked');

		return flag === true ? true : undefined;
	}

	if (!isSeq(node)) {
		addError(ctx, 'bad-value', 'locked: takes true, or a list of what to lock.', node, {
			hint: `locked: true, or locked: [${SCENE_LOCKS.join(', ')}]`
		});
		return undefined;
	}

	const out: SceneLock[] = [];

	for (const item of (node as YAMLSeq).items) {
		const name = asString(ctx, item, 'locked');

		if (name === undefined) {
			continue;
		}

		if (!(SCENE_LOCKS as readonly string[]).includes(name)) {
			addError(ctx, 'bad-value', `'${name}' is not something to lock.`, item, {
				...keyFix(name, SCENE_LOCKS)
			});
			continue;
		}

		if (!out.includes(name as SceneLock)) {
			out.push(name as SceneLock);
		}
	}

	// `locked: []` locks nothing, which is what no key already says.
	return out.length > 0 ? out : undefined;
}

/**
 * One ease token, checked but never rejected.
 *
 * An unrecognised word is a WARNING with a typo fix, and the word is KEPT: the renderer
 * falls back to the kind's default (`cssEase`), so a mistyped curve costs the shape of one
 * movement and nothing else, and the text the author is looking at still matches the model
 * the editor is showing them. Unlike `bg: {fx: …}` or `bubble: {as: …}` there is no
 * stylesheet escape hatch to be careful of — a timing function is written inline, so an
 * unknown token can only be a typo or a curve spelled out in full, and `easeValue` already
 * knows the second one when it sees it.
 */
function parseEaseToken(
	ctx: Ctx,
	node: unknown,
	label: string
): string | undefined {
	const token = asString(ctx, node, label);

	if (token === undefined) {
		return undefined;
	}

	if (easeValue(token) === undefined) {
		addError(ctx, 'bad-value', `Unknown ease '${token}'.`, node, {
			...keyFix(token, EASE_NAMES),
			hint: `One of ${EASE_NAMES.join(
				', '
			)}, or a CSS timing function written out, e.g. cubic-bezier(0.34, 1.56, 0.64, 1).`,
			severity: 'warning'
		});
	}

	return token;
}

/**
 * `transition:` — on a link, on `linkList:`, or on the scene. One grammar, in
 * `parseSceneTransition` (scene-types), which the player reads too.
 *
 * Kept as the string the author wrote; the map form is folded into the same one-line
 * string. Every complaint is a WARNING: a transition that cannot be read falls through to
 * the next layer and the scene plays.
 */
function parseTransitionNode(
	ctx: Ctx,
	node: unknown,
	label: string
): string | undefined {
	if (isNullNode(node)) {
		return undefined;
	}

	let spec: string | undefined;
	let raw: unknown;

	if (isScalar(node)) {
		spec = asString(ctx, node, label);
		raw = spec;
	} else if (isMap(node)) {
		const map: Record<string, unknown> = {};

		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === undefined) {
				addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
				continue;
			}

			if (!(SCENE_TRANSITION_KEYS as readonly string[]).includes(key)) {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, SCENE_TRANSITION_KEYS)
				});
				continue;
			}

			map[key] = scalarValue(pair.value);
		}

		raw = map;
		spec = formatSceneTransition(map) || undefined;
	} else {
		addError(ctx, 'bad-value', `${label} must be a word or a map.`, node, {
			hint: `${label}: push-left 0.6s, or {kind: push-left, dur: 0.6, ease: in_out}`,
			severity: 'warning'
		});
		return undefined;
	}

	if (spec === undefined) {
		return undefined;
	}

	for (const message of parseSceneTransition(raw).warnings) {
		addError(ctx, 'bad-value', message, node, {severity: 'warning'});
	}

	return spec;
}

/**
 * `ease:` — one token for everything this beat moves, or one per transition kind.
 *
 * The map's keys are TRANSITION kinds, not entity keys, which is the one thing about this
 * key worth reading twice: `scale` names the transition a size change produces, and there
 * is deliberately no way to ease one entity differently from another in the same beat. A
 * beat is a moment; if two sprites need different curves they are two beats.
 */
function parseEase(
	ctx: Ctx,
	node: unknown,
	label: string
): BeatEase | undefined {
	if (isNullNode(node)) {
		return undefined; // `ease: ~` is "no opinion", same as leaving the key out.
	}

	if (isScalar(node)) {
		return parseEaseToken(ctx, node, label);
	}

	if (!isMap(node)) {
		addError(
			ctx,
			'bad-value',
			`${label}: is one ease, or a map of them by what is moving.`,
			node,
			{hint: `${label}: back_out, or ${label}: {move: back_out, scale: linear}`}
		);
		return undefined;
	}

	const out: Partial<Record<string, string>> = {};

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		if (!EASE_KINDS.includes(key as (typeof EASE_KINDS)[number])) {
			addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
				...keyFix(key, EASE_KINDS),
				hint: `An ease map is keyed by what is moving: ${EASE_KINDS.join(', ')}.`
			});
			continue;
		}

		const token = parseEaseToken(ctx, pair.value, `${label} ${key}`);

		if (token !== undefined) {
			out[key] = token;
		}
	}

	return Object.keys(out).length > 0 ? (out as BeatEase) : undefined;
}

/**
 * `pose:` written as a list — steps the renderer plays on its own clock.
 *
 * A bare scalar item is the short form of `{name: …}`, so a plain pose list stays a list
 * of names. `baseline` is the entity's own: a step's `at` means what the entity's `at`
 * means, which under `of:` is an offset from the parent and otherwise sits on the floor.
 */
function parseSceneSteps(
	ctx: Ctx,
	seq: YAMLSeq,
	baseline: number
): SceneStep[] {
	const out: SceneStep[] = [];

	for (const item of seq.items) {
		if (isScalar(item)) {
			const name = asSourceString(ctx, item, 'pose');

			if (name !== undefined) {
				out.push({name});
			}

			continue;
		}

		if (!isMap(item)) {
			addError(
				ctx,
				'bad-value',
				'A pose step is a name, or a map of properties.',
				item,
				{hint: 'pose: [walk_1, walk_2] or pose: [{name: walk_1, dur: 0.1}]'}
			);
			continue;
		}

		const step: Partial<SceneStep> = {};

		for (const pair of (item as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === undefined) {
				addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
				continue;
			}

			switch (key) {
				case 'name': {
					const name = asSourceString(ctx, pair.value, 'pose name');

					if (name !== undefined) {
						step.name = name;
					}

					break;
				}

				case 'dur': {
					// Its own key name in its own errors: `dur` on a beat and `dur` on a step
					// are different lengths of time and the hint has to point at the right one.
					const dur = parseSeconds(
						ctx,
						pair.value,
						'dur',
						'A step is held for at least one screen refresh.'
					);

					if (dur !== undefined) {
						step.dur = dur;
					}

					break;
				}

				case 'ease': {
					// Scalar only. A step is one change to one sprite over one hold, so
					// there is exactly one thing here to give a curve to; a per-kind map
					// would be asking which of one.
					const ease = parseEaseToken(ctx, pair.value, 'step ease');

					if (ease !== undefined) {
						step.ease = ease;
					}

					break;
				}

				case 'at': {
					const at = parseAt(ctx, pair.value, 'at', baseline);

					if (at) {
						step.at = at;
					}

					break;
				}

				case 'scale': {
					const scale = asNumber(ctx, pair.value, 'scale');

					if (scale !== undefined) {
						if (scale < 0) {
							addError(
								ctx,
								'bad-value',
								`scale of ${scale} is not a size.`,
								pair.value,
								{hint: 'scale multiplies the natural size. 1 is normal, 0 is gone.'}
							);
							break;
						}

						step.scale = scale;
					}

					break;
				}

				case 'rot': {
					const rot = parseRot(ctx, pair.value);

					if (rot !== undefined) {
						step.rot = rot;
					}

					break;
				}

				case 'flip': {
					const flip = asBoolean(ctx, pair.value, 'flip');

					if (flip !== undefined) {
						step.flip = flip;
					}

					break;
				}

				case 'opacity': {
					const opacity = asNumber(ctx, pair.value, 'opacity');

					if (opacity !== undefined) {
						if (opacity < 0 || opacity > 1) {
							addError(
								ctx,
								'bad-value',
								`opacity of ${opacity} is outside 0..1.`,
								pair.value,
								{hint: '0 is invisible, 1 is solid.'}
							);
							break;
						}

						step.opacity = opacity;
					}

					break;
				}

				default:
					addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
						...keyFix(key, SCENE_STEP_KEYS)
					});
			}
		}

		if (step.name === undefined) {
			addError(ctx, 'bad-value', 'A pose step needs a name.', item, {
				hint: 'name: is the pose to draw, e.g. {name: walk_1, dur: 0.1}.'
			});
			continue;
		}

		out.push(step as SceneStep);
	}

	return out;
}

/**
 * `group: {logo: {ref: kahoot-logo, at: [0, 0]}, hand: {at: [0.1, -0.05]}}` — pictures by
 * name, drawn in this order. A name with no `ref:` is the asset's own, as on an entry.
 */
function parseGroup(ctx: Ctx, node: unknown): GroupMember[] | undefined {
	const hint =
		'group: {logo: {ref: kahoot-logo, at: [0, 0]}, hand: {ref: tap-hand, at: [0.1, -0.05]}}. at: is measured from the group.';

	if (!isMap(node) || (node as YAMLMap).items.length === 0) {
		addError(ctx, 'bad-value', 'group must be a map of pictures.', node, {hint});
		return undefined;
	}

	const out: GroupMember[] = [];

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const id = keyName(pair);

		if (id === undefined) {
			addError(ctx, 'bad-value', 'Names in a group must be plain text.', pair.key);
			continue;
		}

		if (!isMap(pair.value)) {
			addError(
				ctx,
				'bad-value',
				`'${id}' must be a map of properties, e.g. {at: [0, 0]}.`,
				pair.value ?? pair.key,
				{hint}
			);
			continue;
		}

		const map = pair.value as YAMLMap;
		const own = new YAMLMap();

		own.range = map.range;
		// What a member cannot have never reaches the shared body: a `link:` read there would
		// be registered as a way out of the scene.
		own.items = (map.items as Pair<unknown, unknown>[]).filter(item => {
			const key = keyName(item);

			if (key === undefined || (GROUP_MEMBER_KEYS as readonly string[]).includes(key)) {
				return true;
			}

			if (key === 'group') {
				addError(ctx, 'bad-value', 'A group cannot hold another group.', item.key, {
					hint: 'Put its pictures straight into this one.'
				});
			} else if ((ENTITY_KEYS as readonly string[]).includes(key)) {
				addError(ctx, 'bad-value', `'${key}' does not work on a picture in a group.`, item.key, {
					hint: `Put ${key}: on the group, or take the picture out of it.`
				});
			} else {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, item.key, {
					...keyFix(key, GROUP_MEMBER_KEYS)
				});
			}

			return false;
		});

		const body = parseEntityBody(ctx, own, false, undefined, true);
		const {at, crop, flip, grade, opacity, rot, scale, stretch} = body.patch;

		out.push({
			at: at ?? {x: 0, y: 0},
			id,
			ref: body.ref ?? id,
			...(scale !== undefined ? {scale} : {}),
			...(stretch ? {stretch} : {}),
			...(crop ? {crop} : {}),
			...(rot !== undefined ? {rot} : {}),
			...(flip !== undefined ? {flip} : {}),
			...(opacity !== undefined ? {opacity} : {}),
			...(grade ? {grade} : {})
		});
	}

	return out.length > 0 ? out : undefined;
}

/**
 * The shared body of `cast:`/`props:` entries and of beat patches. `allowSay` is what
 * separates the two: `say:` is only meaningful inside a beat.
 */
function parseEntityBody(
	ctx: Ctx,
	map: YAMLMap,
	allowSay: boolean,
	selfId?: string,
	inGroup = false
): EntityBody {
	const body: EntityBody = {patch: {}};
	const valid = allowSay
		? [...ENTITY_KEYS, ...SAY_KEYS, ...BEAT_BODY_KEYS]
		: ENTITY_KEYS;
	/**
	 * Scanned up front because YAML map order is the author's, not ours: `{at: 0.4, of: table}`
	 * has to read the same as `{of: table, at: 0.4}`, and `at` is otherwise parsed before the
	 * `of` that changes what it means.
	 */
	const relative = (map.items as Pair<unknown, unknown>[]).some(
		pair =>
			keyName(pair) === 'of' &&
			!isNullNode(pair.value) &&
			// Any non-null scalar, not just a resolved string: `of: 04` is a parent named
			// `04` (see asSourceString), and the baseline has to agree with what `of:` took.
			isScalar(pair.value)
	);
	const baseline = relative || inGroup ? 0 : LAYER_BASELINE;

	for (const pair of map.items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		// Held, not judged: whether one of these is a no-op depends on a `fit:` that may be
		// in another block entirely. `checkFitPlanes` decides once the document is read.
		if (selfId !== undefined && (FIT_IGNORES as readonly string[]).includes(key)) {
			ctx.fitIgnored.push({id: selfId, key, node: pair.key});
		}

		switch (key) {
			case 'at': {
				const at = parseAt(ctx, pair.value, 'at', baseline);

				if (at) {
					body.patch.at = at;
				}

				break;
			}

			case 'of': {
				// `of: ~` detaches. Only a patch scene has anything to detach FROM, but that
				// is `mergePatch`'s business — writing it in a snapshot is harmless and says
				// exactly what is true, so it is not worth an error of its own.
				if (isNullNode(pair.value)) {
					body.patch.of = null;
					break;
				}

				const parent = asSourceString(ctx, pair.value, 'of');

				if (parent === undefined) {
					break;
				}

				if (parent === selfId) {
					addError(
						ctx,
						'of-cycle',
						`'${parent}' cannot be positioned relative to itself.`,
						pair.value,
						{hint: 'of: names a DIFFERENT entity to move with.'}
					);
					break;
				}

				body.patch.of = parent;
				body.ofNode = pair.value;
				break;
			}

			case 'scale': {
				const scale = asNumber(ctx, pair.value, 'scale');

				if (scale !== undefined) {
					// Negative is an error, not a warning: the sprite turns inside out, which reads
					// as a broken renderer rather than as bad input. Zero is legal: not drawn, the
					// start of a zoom in (`scale: 0` → `scale: 1`).
					if (scale < 0) {
						addError(
							ctx,
							'bad-value',
							`scale of ${scale} is not a size.`,
							pair.value,
							{hint: 'scale multiplies the natural size. 1 is normal, 0.5 is half, 0 is gone.'}
						);
						break;
					}

					if (scale > MAX_SCALE) {
						addError(
							ctx,
							'bad-value',
							`scale of ${scale} is far past the stage (up to ${MAX_SCALE}).`,
							pair.value,
							{
								hint: 'scale multiplies the natural size. 1 is normal, 0.5 is half.',
								severity: 'warning'
							}
						);
					}

					body.patch.scale = scale;
				}

				break;
			}

			case 'rot': {
				const rot = parseRot(ctx, pair.value);

				if (rot !== undefined) {
					body.patch.rot = rot;
				}

				break;
			}

			case 'pose': {
				// A list is steps. `pose` still carries the first step's name, so
				// everything that only ever wanted "which pose" — the differ, the pose
				// picker, the asset collectors — is untouched by animation.
				if (isSeq(pair.value)) {
					const steps = parseSceneSteps(
						ctx,
						pair.value as YAMLSeq,
						baseline
					);

					if (steps.length > 0) {
						body.patch.steps = steps;
						body.patch.pose = steps[0].name;
					}

					break;
				}

				const pose = asSourceString(ctx, pair.value, 'pose');

				if (pose !== undefined) {
					// No `steps`, deliberately: `pose:` is ONE key, so a patch that names
					// a single pose is a patch that stops a step list. mergePatch reads
					// the absence, which keeps `steps: null` out of every ordinary patch.
					body.patch.pose = pose;
				}

				break;
			}

			case 'poseLoop': {
				const loop = asString(ctx, pair.value, 'poseLoop');

				if (loop === undefined) {
					break;
				}

				if ((POSE_LOOPS as readonly string[]).includes(loop)) {
					body.patch.poseLoop = loop as PoseLoop;
				} else {
					addError(
						ctx,
						'bad-value',
						`Unknown poseLoop '${loop}'.`,
						pair.value,
						{
							...keyFix(loop, POSE_LOOPS),
							hint: `Must be one of ${POSE_LOOPS.join(', ')}.`
						}
					);
				}

				break;
			}

			case 'flip': {
				const flip = asBoolean(ctx, pair.value, 'flip');

				if (flip !== undefined) {
					body.patch.flip = flip;
				}

				break;
			}

			case 'fit': {
				const fit = asString(ctx, pair.value, 'fit');

				if (fit === undefined) {
					break;
				}

				if ((ENTITY_FITS as readonly string[]).includes(fit)) {
					body.patch.fit = fit as EntityFit;

					if (selfId !== undefined) {
						// Remembered for the whole document, not just this map: `fit:` may be
						// declared in `cast:` while the `at:` or `say:` it makes meaningless
						// lands in a beat, so the warnings are a cross-check run at the end.
						ctx.fitIds.add(selfId);
					}
				} else {
					addError(ctx, 'bad-value', `Unknown fit '${fit}'.`, pair.value, {
						...keyFix(fit, ENTITY_FITS),
						hint: `Must be one of ${ENTITY_FITS.join(', ')}.`
					});
				}

				break;
			}

			case 'layer': {
				const layer = asString(ctx, pair.value, 'layer');

				if (layer !== undefined) {
					if ((LAYERS as readonly string[]).includes(layer)) {
						// Sugar only. `mid` is the y-derived order, so it seeds nothing.
						body.layerZ = LAYER_Z[layer as Layer];
					} else {
						addError(
							ctx,
							'bad-layer',
							`Unknown layer '${layer}'.`,
							pair.value,
							{
								// The fix comes from the edit distance, the hint from the closed
								// set: naming all three is more use than guessing at one, and the
								// button is there for when the guess is right.
								...keyFix(layer, LAYERS),
								hint: `Must be one of ${LAYERS.join(', ')}.`
							}
						);
					}
				}

				break;
			}

			case 'z': {
				const z = asNumber(ctx, pair.value, 'z');

				if (z !== undefined) {
					body.patch.z = z;
				}

				break;
			}

			case 'opacity': {
				const opacity = asNumber(ctx, pair.value, 'opacity');

				if (opacity !== undefined) {
					if (opacity < 0 || opacity > 1) {
						addError(
							ctx,
							'bad-value',
							`opacity of ${opacity} is outside 0 to 1.`,
							pair.value,
							{severity: 'warning'}
						);
					}

					body.patch.opacity = opacity;
				}

				break;
			}

			case 'grade': {
				// `grade: ~` clears, like `link: ~` and `highlight: ~`. Anything else is a
				// map, merged per key over what the entity already has (`mergeGrade`).
				if (isNullNode(pair.value)) {
					body.patch.grade = null;
					break;
				}

				const grade = parseGrade(ctx, pair.value);

				if (grade) {
					body.patch.grade = grade;
				}

				break;
			}

			case 'video': {
				// Like `emit:`: a map merged per key, `video: ~` back to the defaults.
				if (isNullNode(pair.value)) {
					body.patch.video = null;
					break;
				}

				const video = parseVideo(ctx, pair.value);

				if (video) {
					body.patch.video = video;

					if (selfId !== undefined) {
						ctx.videoNodes.push({id: selfId, node: pair.key});
					}
				}

				break;
			}

			case 'text': {
				if (isNullNode(pair.value)) {
					body.patch.text = null;
					break;
				}

				const text = parseEntityText(ctx, pair.value);

				if (text) {
					body.patch.text = text;
				}

				break;
			}

			case 'emit': {
				// Like `grade:`: a map merged per key, `emit: ~` clears.
				if (isNullNode(pair.value)) {
					body.patch.emit = null;
					break;
				}

				const emit = parseEmit(ctx, pair.value);

				if (emit) {
					body.patch.emit = emit;
				}

				break;
			}

			case 'ref': {
				const ref = asSourceString(ctx, pair.value, 'ref');

				if (ref !== undefined) {
					body.ref = ref;
				}

				break;
			}

			case 'link': {
				// `link: ~` is the only way to say "stops being a way out", so an explicit
				// null has to survive as one rather than fall through as "absent".
				if (isNullNode(pair.value)) {
					body.patch.link = null;
					break;
				}

				const link = parseEntityLink(ctx, pair.value);

				if (link) {
					body.patch.link = link;
					ctx.entityLinkNodes.push({link, node: pair.value});
				}

				break;
			}

			case 'stretch': {
				const stretch = parseStretch(ctx, pair.value);

				if (stretch) {
					body.patch.stretch = stretch;
				}

				break;
			}

			case 'crop': {
				if (isNullNode(pair.value)) {
					body.patch.crop = null;
					break;
				}

				const crop = parseCrop(ctx, pair.value);

				if (crop) {
					body.patch.crop = crop;
				}

				break;
			}

			case 'group': {
				if (allowSay) {
					addError(ctx, 'bad-value', 'A beat cannot change what is in a group.', pair.key, {
						hint: 'group: goes on the entry under props:. A beat moves, fades or links the whole group.'
					});
					break;
				}

				const group = parseGroup(ctx, pair.value);

				if (group) {
					body.patch.group = group;
				}

				break;
			}

			case 'motion': {
				if (isNullNode(pair.value)) {
					body.patch.motion = null;
					break;
				}

				const motion = parseMotion(ctx, pair.value);

				if (motion) {
					body.patch.motion = motion;
				}

				break;
			}

			case 'locked': {
				const locked = asBoolean(ctx, pair.value, 'locked');

				if (locked !== undefined) {
					body.patch.locked = locked;
				}

				break;
			}

			case 'pulse': {
				const pulse = asBoolean(ctx, pair.value, 'pulse');

				if (pulse !== undefined) {
					body.patch.pulse = pulse;
				}

				break;
			}

			case 'highlight': {
				if (isNullNode(pair.value)) {
					body.patch.highlight = null;
					break;
				}

				// asString, not asSourceString: this is a style token or a CSS colour, not
				// the name of anything the story has to look up.
				const highlight = asString(ctx, pair.value, 'highlight');

				if (highlight !== undefined) {
					body.patch.highlight = highlight;
				}

				break;
			}

			case 'if': {
				const cond = parseIf(ctx, pair.value, 'if');

				if (cond !== undefined) {
					body.if = cond;
					ctx.conditionNodes.push({
						if: cond,
						node: pair.value,
						what: allowSay ? `Beat for '${selfId}'` : `'${selfId}'`
					});
				}

				break;
			}

			case 'say': {
				if (!allowSay) {
					addError(
						ctx,
						'unknown-key',
						`Unknown key 'say'.`,
						pair.key,
						{hint: 'say: only belongs to a beat, not to cast: or props:.'}
					);
					break;
				}

				const say = asString(ctx, pair.value, 'say');

				if (say !== undefined) {
					body.say = say;
					body.sayNode = pair.value;
				}

				break;
			}

			case 'as':
			case 'bubble': {
				if (!allowSay) {
					addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
						hint: `${key}: styles a line of dialogue, so it only belongs to a beat.`
					});
					break;
				}

				body.style = mergeBubbleStyle(
					body.style,
					parseBubbleStyle(ctx, pair.value, key)
				);
				break;
			}

			case 'dur': {
				if (!allowSay) {
					addError(ctx, 'unknown-key', `Unknown key 'dur'.`, pair.key, {
						hint: 'dur: times one moment, so it only belongs to a beat.'
					});
					break;
				}

				body.dur = parseDur(ctx, pair.value);
				break;
			}

			case 'ease': {
				if (!allowSay) {
					addError(ctx, 'unknown-key', `Unknown key 'ease'.`, pair.key, {
						hint: 'ease: shapes one moment\u2019s movement, so it only belongs to a beat. For the whole scene, put it at the top.'
					});
					break;
				}

				body.ease = parseEase(ctx, pair.value, 'ease');
				break;
			}

			case 'spin': {
				if (!allowSay) {
					addError(ctx, 'unknown-key', `Unknown key 'spin'.`, pair.key, {
						hint: 'spin: happens at a moment, so it only belongs to a beat. To stand tilted, use rot:.'
					});
					break;
				}

				if (selfId !== undefined) {
					ctx.fitIgnored.push({id: selfId, key, node: pair.key});
				}

				body.spin = parseSpin(ctx, pair.value);
				break;
			}

			case 'sfx': {
				if (!allowSay) {
					addError(ctx, 'unknown-key', `Unknown key 'sfx'.`, pair.key, {
						hint: 'sfx: fires at a moment, so it only belongs to a beat.'
					});
					break;
				}

				body.sfx = parseSoundNode(ctx, pair.value, 'sfx');
				break;
			}

			case 'bg': {
				if (!allowSay) {
					addError(ctx, 'unknown-key', `Unknown key 'bg'.`, pair.key, {
						hint: 'bg: is the whole stage\'s, so it belongs at the top of the scene or on a beat.'
					});
					break;
				}

				body.bg = parseBgNode(ctx, pair.value, 'bg');
				break;
			}

			case 'music': {
				if (!allowSay) {
					addError(ctx, 'unknown-key', `Unknown key 'music'.`, pair.key, {
						hint: 'music: is the whole stage\'s, so it belongs at the top of the scene or on a beat.'
					});
					break;
				}

				body.music = parseMusicNode(ctx, pair.value, 'music');
				break;
			}

			default:
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, valid)
				});
		}
	}

	// Desugar `layer:` last, so an explicit `z:` wins no matter which came first.
	if (body.patch.z === undefined && body.layerZ !== undefined) {
		body.patch.z = body.layerZ;
	}

	// And seed a plane's z after that, for the same reason and with the same rule: a `fit:`
	// entity has no `at.y` to derive an order from, so without this it would sort as if it
	// were standing on the default baseline — in front of most of the cast. An explicit
	// `z:` in the same map wins whichever order the two were written in, and so does a
	// `layer:`, which is already sugar for one.
	if (body.patch.fit !== undefined && body.patch.z === undefined) {
		body.patch.z = FIT_Z;
	}

	return body;
}

/** `map: {0: '#000000', 1: '#1965DF'}`, or `~` to take it off. A bad stop is dropped, not the map. */
function parseGradeMap(ctx: Ctx, node: unknown): GradeMap | null | undefined {
	const hint = "Lightness 0..1 to a colour, e.g. map: {0: '#000000', 0.7: '#1965DF', 1: '#FFFFFF'}. Quote the colours.";

	if (isNullNode(node)) {
		return null;
	}

	if (!isMap(node)) {
		addError(ctx, 'bad-value', 'grade map must be a map of colours by lightness.', node, {hint});
		return undefined;
	}

	const map: GradeMap = [];

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const name = keyName(pair);
		const at = name?.trim() ? Number(name) : NaN;
		const text = scalarValue(pair.value);
		const color = typeof text === 'string' ? gradeColor(text) : undefined;

		if (!(at >= 0 && at <= 1)) {
			addError(ctx, 'bad-value', `grade map stop '${name ?? ''}' is not a lightness from 0 to 1.`, pair.key, {hint});
		} else if (!color) {
			addError(ctx, 'bad-value', `grade map colour at ${at} must be #rgb or #rrggbb.`, pair.value ?? pair.key, {hint});
		} else {
			map.push([at, color]);
		}
	}

	if (!map.length) {
		addError(ctx, 'bad-value', 'grade map has no colours: changes nothing.', node, {
			hint,
			severity: 'warning'
		});
		return undefined;
	}

	return map.sort((a, b) => a[0] - b[0]);
}

/**
 * `grade: {warmth: 30, brightness: -15}` — the asset editor's colour sliders, by the same
 * names and over the same ranges (`GRADE_RANGES`).
 *
 * Out of range clamps with a warning rather than dropping the key: the author asked for
 * MORE, and the most the slider goes is the nearest thing to what they meant. Unknown
 * sub-keys warn and are dropped. An empty map parses, and warns, because under merge it
 * changes nothing — `grade: ~` is the reset.
 */
function parseGrade(ctx: Ctx, node: unknown): EntityGrade | undefined {
	if (!isMap(node)) {
		addError(
			ctx,
			'bad-value',
			'grade: must be a map of colour sliders, e.g. `grade: {warmth: 30, brightness: -15}`.',
			node,
			{hint: `Keys: ${GRADE_MAP_KEYS.join(', ')}. grade: ~ clears it.`}
		);
		return undefined;
	}

	const map = node as YAMLMap;
	const grade: EntityGrade = {};

	for (const pair of map.items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		if (key === 'map') {
			const value = parseGradeMap(ctx, pair.value);

			if (value !== undefined) {
				grade.map = value;
			}

			continue;
		}

		if (!(GRADE_KEYS as readonly string[]).includes(key)) {
			const fix = keyFix(key, GRADE_MAP_KEYS);

			addError(ctx, 'unknown-key', `Unknown grade key '${key}'.`, pair.key, {
				...fix,
				hint: fix.hint ?? `A grade takes ${GRADE_MAP_KEYS.join(', ')}.`
			});
			continue;
		}

		const value = asNumber(ctx, pair.value, `grade ${key}`);

		if (value === undefined) {
			continue;
		}

		const gradeKey = key as GradeKey;
		const clamped = clampGradeValue(gradeKey, value);

		if (clamped !== value) {
			const {max, min} = GRADE_RANGES[gradeKey];

			addError(
				ctx,
				'bad-value',
				`grade ${key} of ${value} is outside ${min} to ${max}; drawn as ${clamped}.`,
				pair.value,
				{severity: 'warning'}
			);
		}

		grade[gradeKey] = clamped;
	}

	if (map.items.length === 0) {
		addError(ctx, 'bad-value', 'An empty grade: changes nothing.', node, {
			hint: 'A beat\u2019s grade merges over the one before it. grade: ~ clears it.',
			severity: 'warning'
		});
	}

	return grade;
}

/**
 * `text: HEAVY OBJECT` or `text: {say: HEAVY OBJECT, as: caption, w: 0.2, h: 0.06}`.
 *
 * The style keys are a bubble's, read by the bubble parser so the two cannot drift.
 */
function parseEntityText(ctx: Ctx, node: unknown): EntityText | undefined {
	if (!isMap(node)) {
		const say = asString(ctx, node, 'text');

		return say === undefined ? undefined : {say};
	}

	const style = new YAMLMap();
	let say: string | undefined;
	let id: string | undefined;
	let indent: LineIndent[] | undefined;

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === 'say') {
			say = asString(ctx, pair.value, 'text');
		} else if (key === 'id') {
			id = asSourceString(ctx, pair.value, 'id');
		} else if (key === 'indent') {
			indent = parseIndent(ctx, pair.value);
		} else if (key !== undefined && !(TEXT_KEYS as readonly string[]).includes(key)) {
			const fix = keyFix(key, TEXT_KEYS);

			addError(ctx, 'unknown-key', `Unknown text key '${key}'.`, pair.key, {
				...fix,
				hint: fix.hint ?? `text takes ${TEXT_KEYS.join(', ')}.`
			});
		} else {
			style.items.push(pair as never);
		}
	}

	const text: EntityText = {
		...(say !== undefined ? {say} : {}),
		...(id ? {id} : {}),
		...(indent ? {indent} : {}),
		...(style.items.length > 0 ? parseBubbleStyle(ctx, style, 'text') : {})
	};

	return Object.keys(text).length > 0 ? text : undefined;
}

/** `indent: [[0.8, 2.4], 2.4, ~]`: one per line of the words, see `LineIndent`. */
function parseIndent(ctx: Ctx, node: unknown): LineIndent[] | undefined {
	const raw = isSeq(node) ? (node.toJSON() as unknown[]) : undefined;
	const length = (v: unknown): v is number => typeof v === 'number' && v >= 0;

	if (
		!raw?.every(
			v => v === null || length(v) || (Array.isArray(v) && v.length === 2 && v.every(length))
		)
	) {
		addError(ctx, 'bad-value', 'indent: is a list, one entry per line of the words.', node, {
			hint: 'An entry is [mark, words] for a list item, one number, or ~ for none. In em: 1 = the size of the type.'
		});
		return undefined;
	}

	return raw as LineIndent[];
}

/**
 * `video: {url: https://…, play: true, controls: false, muted: false, loop: false}` — a
 * linked video and how it plays. `url` is http(s), the rest booleans. Unknown keys warn and
 * drop, empty warns.
 */
function parseVideo(ctx: Ctx, node: unknown): EntityVideo | undefined {
	if (!isMap(node)) {
		addError(
			ctx,
			'bad-value',
			'video: must be a map, e.g. `video: {url: https://…, controls: true}`.',
			node,
			{hint: `Keys: ${VIDEO_KEYS.join(', ')}. All but url are true/false. video: ~ resets.`}
		);
		return undefined;
	}

	const video: EntityVideo = {};

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		if (!(VIDEO_KEYS as readonly string[]).includes(key)) {
			const fix = keyFix(key, VIDEO_KEYS);

			addError(ctx, 'unknown-key', `Unknown video key '${key}'.`, pair.key, {
				...fix,
				hint: fix.hint ?? `video takes ${VIDEO_KEYS.join(', ')}.`
			});
			continue;
		}

		if (key === 'url') {
			const url = asSourceString(ctx, pair.value, 'video url')?.trim();

			if (url !== undefined && !videoSource(url)) {
				addError(
					ctx,
					'bad-value',
					`'${url}' is not a video address.`,
					pair.value,
					{
						hint: 'A full link starting with https:// — YouTube, a Google Drive file, or a direct .mp4/.webm. Videos are linked, not uploaded.'
					}
				);
			} else if (url !== undefined) {
				video.url = url;
			}

			continue;
		}

		const value = asBoolean(ctx, pair.value, `video ${key}`);

		if (value !== undefined) {
			video[key as (typeof VIDEO_FLAGS)[number]] = value;
		}
	}

	if (Object.keys(video).length === 0) {
		addError(ctx, 'bad-value', 'An empty video: changes nothing.', node, {
			hint: 'A beat\u2019s video merges over the one before it. video: ~ resets it.',
			severity: 'warning'
		});
		return undefined;
	}

	return video;
}

/**
 * `emit: {rate: 80, color: '#ff8800'}` — a particle emitter's numbers, over the asset's own
 * (`EMIT_RANGES`). Same rules as `grade:`: out of range clamps with a warning, unknown keys
 * warn and drop, empty warns.
 */
function parseEmit(ctx: Ctx, node: unknown): EmitPatch | undefined {
	if (!isMap(node)) {
		addError(
			ctx,
			'bad-value',
			'emit: must be a map of emitter settings, e.g. `emit: {rate: 80, color: "#ff8800"}`.',
			node,
			{hint: `Keys: ${EMIT_KEYS.join(', ')}. emit: ~ clears it.`}
		);
		return undefined;
	}

	const map = node as YAMLMap;
	const emit: EmitPatch = {};

	for (const pair of map.items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		if (!(EMIT_KEYS as readonly string[]).includes(key)) {
			const fix = keyFix(key, EMIT_KEYS);

			addError(ctx, 'unknown-key', `Unknown emit key '${key}'.`, pair.key, {
				...fix,
				hint: fix.hint ?? `emit takes ${EMIT_KEYS.join(', ')}.`
			});
			continue;
		}

		if (key === 'color' || key === 'colorEnd') {
			const raw = asString(ctx, pair.value, `emit ${key}`);
			const hex = normalizeHex(raw);

			if (raw !== undefined && !hex) {
				addError(ctx, 'bad-value', `emit ${key} must be a hex colour like '#ff8800'.`, pair.value);
			} else if (hex) {
				emit[key] = hex;
			}

			continue;
		}

		if (key === 'sprite') {
			const raw = asString(ctx, pair.value, 'emit sprite');

			if (raw) {
				emit.sprite = raw;
			}

			continue;
		}

		if (key === 'blend') {
			const raw = asString(ctx, pair.value, 'emit blend');

			if (raw !== undefined && (EMIT_BLENDS as readonly string[]).includes(raw)) {
				emit.blend = raw as EmitPatch['blend'];
			} else if (raw !== undefined) {
				addError(ctx, 'bad-value', `emit blend must be ${EMIT_BLENDS.join(' or ')}.`, pair.value);
			}

			continue;
		}

		const value = asNumber(ctx, pair.value, `emit ${key}`);

		if (value === undefined) {
			continue;
		}

		const numberKey = key as EmitNumberKey;
		const clamped = clampEmitValue(numberKey, value);

		if (clamped !== value) {
			const {max, min} = EMIT_RANGES[numberKey];

			addError(
				ctx,
				'bad-value',
				`emit ${key} of ${value} is outside ${min} to ${max}; drawn as ${clamped}.`,
				pair.value,
				{severity: 'warning'}
			);
		}

		emit[numberKey] = clamped;
	}

	if (map.items.length === 0) {
		addError(ctx, 'bad-value', 'An empty emit: changes nothing.', node, {
			hint: 'A beat\u2019s emit merges over the one before it. emit: ~ clears it.',
			severity: 'warning'
		});
	}

	return emit;
}

function parseEntityMap(
	ctx: Ctx,
	map: YAMLMap,
	kind: EntityKind,
	scene: Scene
): void {
	for (const pair of map.items as Pair<unknown, unknown>[]) {
		const id = keyName(pair);

		if (id === undefined) {
			addError(ctx, 'bad-value', 'Entity ids must be plain text.', pair.key);
			continue;
		}

		if (isNullNode(pair.value)) {
			// Removal. Only legal with `from:`, which may be declared further down, so the
			// check is deferred to the end of the parse.
			scene.entities[id] = null;
			ctx.pendingRemovals.push({id, node: pair.value ?? pair.key});
			continue;
		}

		if (!isMap(pair.value)) {
			addError(
				ctx,
				'bad-value',
				`'${id}' must be a map of properties, e.g. {at: 0, pose: idle}.`,
				pair.value
			);
			continue;
		}

		const body = parseEntityBody(ctx, pair.value as YAMLMap, false, id);

		if (body.patch.group) {
			for (const own of (pair.value as YAMLMap).items as Pair<unknown, unknown>[]) {
				const key = keyName(own);

				if (key !== undefined && (GROUP_IGNORES as readonly string[]).includes(key)) {
					addError(ctx, 'bad-value', `'${key}' does nothing on a group.`, own.key, {
						hint: 'It belongs to one picture. A group is made of those under group:.',
						severity: 'warning'
					});

					if (key === 'ref') {
						delete body.ref;
					} else {
						delete body.patch[key as keyof typeof body.patch];
					}
				}
			}

			delete body.patch.steps;
		}

		const patch: EntityPatch = {kind, ref: body.ref ?? id, ...body.patch};

		if (typeof body.patch.of === 'string') {
			ctx.ofEdges.push({id, node: body.ofNode, parent: body.patch.of});
		}

		scene.entities[id] = patch;

		if (body.if !== undefined) {
			scene.entityIfs = {...scene.entityIfs, [id]: body.if};
		}
	}
}

// ---------------------------------------------------------------------------
// FX
// ---------------------------------------------------------------------------

/** `rain@0.6` or plain `rain` (amount 1). */
function parseFxToken(token: string): StageFx {
	const at = token.lastIndexOf('@');

	if (at > 0) {
		const amount = Number(token.slice(at + 1));

		if (Number.isFinite(amount)) {
			return {amount, id: token.slice(0, at)};
		}
	}

	return {amount: 1, id: token};
}

function parseFxNode(ctx: Ctx, node: unknown): StageFx | undefined {
	if (isScalar(node)) {
		const token = asString(ctx, node, 'fx');

		return token === undefined ? undefined : parseFxToken(token);
	}

	if (isMap(node)) {
		let id: string | undefined;
		let amount = 1;

		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === 'id') {
				id = asString(ctx, pair.value, 'fx id');
			} else if (key === 'amount') {
				amount = asNumber(ctx, pair.value, 'fx amount') ?? 1;
			} else if (key !== undefined) {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, ['id', 'amount'])
				});
			}
		}

		if (id === undefined) {
			addError(ctx, 'bad-value', 'An fx entry needs an id.', node);
			return undefined;
		}

		return {amount, id};
	}

	addError(ctx, 'bad-value', 'An fx entry must be a name or {id, amount}.', node);
	return undefined;
}

// ---------------------------------------------------------------------------
// Sound
// ---------------------------------------------------------------------------

/**
 * `door-slam`, `rain@0.4`, or the long form `{id: rain, volume: 0.4}`.
 *
 * The `name@amount` half is `fx:`'s token, on purpose — an author who has written
 * `fx: [rain@0.6]` already knows how to turn a sound down. The long form spells the number
 * `volume:` rather than `amount:`, because that is what it is called everywhere a person
 * has ever turned one down, and the two forms never appear in the same line.
 *
 * `label` names the key in errors, so `music:` and `sfx:` each complain about themselves.
 */
function parseSoundNode(
	ctx: Ctx,
	node: unknown,
	label: string
): StageSound | undefined {
	if (isScalar(node)) {
		// asSourceString, not asString: a sound file called `04.mp3` is an asset named `04`,
		// and the YAML core schema would hand back the number 4 (see the `to: 04` note).
		const token = asSourceString(ctx, node, label);

		return token === undefined ? undefined : parseFxToken(token);
	}

	if (isMap(node)) {
		let id: string | undefined;
		let amount = 1;

		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === 'id') {
				id = asSourceString(ctx, pair.value, `${label} id`);
			} else if (key === 'volume') {
				amount = asNumber(ctx, pair.value, `${label} volume`) ?? 1;
			} else if (key === 'amount') {
				// The one wrong guess worth predicting: `fx:` spells this `amount`, and
				// levenshtein is nowhere near close enough to suggest `volume` for it.
				addError(ctx, 'unknown-key', `Unknown key 'amount'.`, pair.key, {
					hint: `A sound's is spelled volume: — ${label}: {id: …, volume: 0.4}.`
				});
			} else if (key !== undefined) {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, SOUND_KEYS)
				});
			}
		}

		if (id === undefined) {
			addError(ctx, 'bad-value', `A ${label} entry needs an id.`, node, {
				hint: `${label}: {id: rain, volume: 0.4}`
			});
			return undefined;
		}

		return {amount, id};
	}

	addError(
		ctx,
		'bad-value',
		`${label}: must be a sound's name, e.g. \`${label}: rain\` or \`${label}: rain@0.4\`.`,
		node
	);
	return undefined;
}

// ---------------------------------------------------------------------------
// Music
// ---------------------------------------------------------------------------

/** Reserved in a keyed map: the one key there that is not a track name. */
const STOP_OTHERS = 'stop-other-tracks';

/** The `music:` keys that belong to one track — everything but `stop-other-tracks`. */
const TRACK_KEYS: readonly string[] = MUSIC_KEYS.filter(key => key !== STOP_OTHERS);

/**
 * `music:` — the single form (`rain`, `rain@0.4`, `{id: rain, …}`), a keyed map of
 * parallel tracks, or `~`. One parser for the scene top, `- music:` and a `music:` riding
 * on a beat body, the way `parseBgNode` is one parser for every `bg:`.
 *
 * `null` is `music: ~` (everything stops), `undefined` is "said nothing usable" — already
 * reported, and the caller leaves its slot empty exactly as it would for an absent key.
 *
 * The single form is the old one-bed grammar, kept to its old meaning: it writes the track
 * `MUSIC_MAIN_TRACK` and LOOPS unless told otherwise, because a bed that stopped after one
 * play would silently change every story written before tracks existed. A keyed entry
 * defaults to playing once instead. `applyMusic` owns both defaults; the parser only marks
 * the single form (`MusicSpec.single`) and leaves an unstated `loop` unstated.
 */
function parseMusicNode(
	ctx: Ctx,
	node: unknown,
	label: string
): MusicSpec | null | undefined {
	if (isNullNode(node)) {
		return null;
	}

	if (isScalar(node)) {
		const entry = parseMusicEntry(ctx, node, label, true);

		return entry ? {single: true, tracks: {[MUSIC_MAIN_TRACK]: entry}} : undefined;
	}

	if (!isMap(node)) {
		addError(
			ctx,
			'bad-value',
			`${label}: must be a sound's name, e.g. \`${label}: rain\` or \`${label}: rain@0.4\`.`,
			node,
			{hint: `Parallel tracks are a map: ${label}: {rain: rain-loop, wind: wind@0.3}`}
		);
		return undefined;
	}

	const pairs = (node as YAMLMap).items as Pair<unknown, unknown>[];
	const names = pairs.map(keyName);

	// The single form is told apart by its keys, not its shape: `{id: rain}` names a sound,
	// and so does `{volume: 0.4}` — a single form that forgot its id, which deserves "needs
	// an id" rather than a silent track called `volume`. `amount` counts too, so `fx:`'s
	// spelling still reaches the hint that sends it to `volume`.
	const single = names.some(
		name =>
			name !== undefined &&
			(TRACK_KEYS.includes(name) || name === 'amount')
	);

	if (single) {
		let stopOthers: MusicSpec['stopOthers'];
		const own = pairs.filter(pair => {
			if (keyName(pair) !== STOP_OTHERS) {
				return true;
			}

			stopOthers = parseStopOthers(ctx, pair.value, label);
			return false;
		});
		const entry = parseMusicMap(ctx, own, node, label, true);

		return entry
			? {
					single: true,
					tracks: {[MUSIC_MAIN_TRACK]: entry},
					...(stopOthers ? {stopOthers} : {})
			  }
			: undefined;
	}

	const spec: MusicSpec = {tracks: {}};

	for (const pair of pairs) {
		const name = keyName(pair);

		if (name === undefined) {
			addError(ctx, 'bad-value', 'A track name must be plain text.', pair.key);
			continue;
		}

		if (name === STOP_OTHERS) {
			const stopOthers = parseStopOthers(ctx, pair.value, label);

			if (stopOthers) {
				spec.stopOthers = stopOthers;
			}

			continue;
		}

		// Any name is a legal track, so a misspelt `stop-other-tracks` would otherwise be a
		// track called `stop-others` playing a sound called `all` — inaudible, and wrong.
		if (/^stop[-_ ]?other/i.test(name) || nearestKey(name, [STOP_OTHERS])) {
			addError(ctx, 'unknown-key', `Unknown key '${name}'.`, pair.key, {
				fix: {label: `Change '${name}' to '${STOP_OTHERS}'`, replaces: name, text: STOP_OTHERS},
				hint: `Did you mean '${STOP_OTHERS}'?`
			});
			continue;
		}

		if (isNullNode(pair.value)) {
			spec.tracks[name] = null;
			continue;
		}

		const entry = parseMusicEntry(ctx, pair.value, `${label} ${name}`, false);

		if (entry) {
			spec.tracks[name] = entry;
		}
	}

	return spec;
}

/**
 * One track: `rain`, `rain@0.4` or `{id: …, volume: …, loop: …}`. `single` is the old
 * one-bed form, which needs an id and loops by default; a keyed entry may leave the id out
 * to PATCH the track already running under its key.
 */
function parseMusicEntry(
	ctx: Ctx,
	node: unknown,
	label: string,
	single: boolean
): MusicEntry | undefined {
	if (isScalar(node)) {
		// asSourceString, not asString: a sound file called `04.mp3` is an asset named `04`,
		// and the YAML core schema would hand back the number 4 (see the `to: 04` note).
		const token = asSourceString(ctx, node, label);

		if (token === undefined) {
			return undefined;
		}

		const value = scalarValue(node);

		// `wind: 0.2` reads as "wind at 0.2" and plays a sound called `0.2`. A whole number
		// stays a name (`04`), a fraction almost never is one.
		if (!single && typeof value === 'number' && !Number.isInteger(value)) {
			addError(ctx, 'bad-value', `${label}: plays a sound named '${token}'.`, node, {
				hint: `For a volume, ${label.split(' ').pop()}: {volume: ${token}}.`,
				severity: 'warning'
			});
		}

		const {amount, id} = parseFxToken(token);

		return {amount, id};
	}

	if (isMap(node)) {
		return parseMusicMap(
			ctx,
			(node as YAMLMap).items as Pair<unknown, unknown>[],
			node,
			label,
			single
		);
	}

	addError(
		ctx,
		'bad-value',
		`${label}: must be a sound's name or a map, e.g. \`rain@0.4\` or \`{id: rain, loop: true}\`.`,
		node
	);
	return undefined;
}

/** The long form of one track. `pairs` rather than the map, so the single form can drop `stop-other-tracks` first. */
function parseMusicMap(
	ctx: Ctx,
	pairs: Pair<unknown, unknown>[],
	node: unknown,
	label: string,
	single: boolean
): MusicEntry | undefined {
	const entry: MusicEntry = {};

	for (const pair of pairs) {
		const key = keyName(pair);

		switch (key) {
			case undefined:
				addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
				break;

			case 'id': {
				const id = asSourceString(ctx, pair.value, `${label} id`);

				if (id !== undefined) {
					entry.id = id;
				}

				break;
			}

			case 'volume': {
				const amount = asNumber(ctx, pair.value, `${label} volume`);

				if (amount !== undefined) {
					entry.amount = amount;
				}

				break;
			}

			case 'amount':
				// The one wrong guess worth predicting: `fx:` spells this `amount`, and
				// levenshtein is nowhere near close enough to suggest `volume` for it.
				addError(ctx, 'unknown-key', `Unknown key 'amount'.`, pair.key, {
					fix: {label: `Change 'amount' to 'volume'`, replaces: 'amount', text: 'volume'},
					hint: `A sound's is spelled volume: — ${label.split(' ')[0]}: {id: …, volume: 0.4}.`
				});
				break;

			case 'loop': {
				const loop = parseLoop(ctx, pair.value, `${label} loop`);

				if (loop !== undefined) {
					entry.loop = loop;
				}

				break;
			}

			case 'fade': {
				const fade = parseSeconds(ctx, pair.value, 'fade', 'fade: 0 cuts.', {
					units: true
				});

				if (fade !== undefined) {
					entry.fade = fade;
				}

				break;
			}

			case 'start': {
				const start = parseSeconds(
					ctx,
					pair.value,
					'start',
					'start: 0 is the top of the file.',
					{long: true, units: true}
				);

				if (start !== undefined) {
					entry.start = start;
				}

				break;
			}

			case 'restart': {
				const restart = asBoolean(ctx, pair.value, `${label} restart`);

				if (restart !== undefined) {
					entry.restart = restart;
				}

				break;
			}

			case STOP_OTHERS:
				// Only reachable inside one track of a keyed map: the single form takes it
				// out before it gets here.
				addError(ctx, 'unknown-key', `Unknown key '${STOP_OTHERS}'.`, pair.key, {
					hint: `${STOP_OTHERS}: belongs to the whole ${label.split(' ')[0]}: map, beside the tracks.`
				});
				break;

			default:
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, MUSIC_KEYS)
				});
		}
	}

	if (single && entry.id === undefined) {
		addError(ctx, 'bad-value', `A ${label} entry needs an id.`, node, {
			hint: `${label}: {id: rain, volume: 0.4}`
		});
		return undefined;
	}

	return entry;
}

/**
 * `loop:` — `true`/`false`, a count of plays, or a section `{from: 2s, to: 14s}`.
 *
 * `1` is accepted and is `false`: "play once" is what it says, and storing it as a number
 * would give the deck two spellings of one behaviour to keep in step.
 */
function parseLoop(ctx: Ctx, node: unknown, what: string): MusicLoop | undefined {
	const hint = 'loop: true, false, a number of plays (3), or a section {from: 2s, to: 14s}.';

	if (isMap(node)) {
		let from: number | undefined;
		let to: number | undefined;
		let toNode: unknown;

		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === 'from') {
				from = parseSeconds(ctx, pair.value, 'from', 'from: 0 is the top of the file.', {
					long: true,
					units: true
				});
			} else if (key === 'to') {
				to = parseSeconds(ctx, pair.value, 'to', 'to: is where the section ends.', {
					long: true,
					units: true
				});
				toNode = pair.value;
			} else if (key !== undefined) {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, LOOP_KEYS)
				});
			}
		}

		// No `from:` loops the whole file after the intro the author did not mark — the
		// same as the top of the file, so 0 is the honest reading rather than an error.
		const start = from ?? 0;

		if (to !== undefined && to <= start) {
			addError(ctx, 'bad-value', `A loop section must end after it starts.`, toNode, {
				hint: `to: ${to}s is not after from: ${start}s.`
			});
			return undefined;
		}

		return to === undefined ? {from: start} : {from: start, to};
	}

	const value = scalarValue(node);

	if (typeof value === 'boolean') {
		return value;
	}

	if (typeof value === 'number') {
		if (!Number.isInteger(value) || value < 1) {
			addError(ctx, 'bad-value', `${what} of ${value} is not a number of plays.`, node, {
				hint
			});
			return undefined;
		}

		return value === 1 ? false : value;
	}

	addError(ctx, 'bad-value', `${what} must be true, false, a count or a section.`, node, {
		hint
	});
	return undefined;
}

/**
 * `stop-other-tracks: all`, a list of track names, or one name. `false` is accepted as "no",
 * since it is what the author would write to turn a copied line off; `true` is the obvious
 * guess at `all` and is pointed at it rather than read as a track called `true`.
 */
function parseStopOthers(
	ctx: Ctx,
	node: unknown,
	label: string
): MusicSpec['stopOthers'] | undefined {
	const value = scalarValue(node);

	if (value === false) {
		return undefined;
	}

	if (value === true) {
		addError(ctx, 'bad-value', `${STOP_OTHERS}: true names no track.`, node, {
			fix: {label: `Change 'true' to 'all'`, replaces: 'true', text: 'all'},
			hint: `${STOP_OTHERS}: all stops every track this ${label}: does not name.`
		});
		return undefined;
	}

	if (isSeq(node)) {
		const names: string[] = [];

		for (const item of (node as YAMLSeq).items) {
			const name = asSourceString(ctx, item, STOP_OTHERS);

			if (name !== undefined) {
				names.push(name);
			}
		}

		return names.length > 0 ? names : undefined;
	}

	const name = asSourceString(ctx, node, STOP_OTHERS);

	if (name === undefined) {
		return undefined;
	}

	return name === 'all' ? 'all' : [name];
}

/**
 * The `music` a beat carries, spread into the beat object. `null` is `music: ~` and must
 * survive, which is why this is not the usual `...(x ? {x} : {})` — see `bgFields`.
 */
function musicFields(
	music: MusicSpec | null | undefined
): {music?: MusicSpec | null} {
	return music === undefined ? {} : {music};
}

// ---------------------------------------------------------------------------
// Backdrop
// ---------------------------------------------------------------------------

/** What a `bg:` line said: the art, and the motion it was given. */
interface ParsedBg {
	/** `null` is `bg: ~`, i.e. no backdrop at all. */
	id: string | null;
	fx?: StageBgFx;
}

/**
 * `cellar`, `~`, or the long form `{id: cellar, fx: parallax_left, speed: 20}`.
 *
 * One parser for all three places a backdrop can be named — the scene's own `bg:`, a beat
 * of its own, and a `bg:` riding on a line — so `- bg: {…}` cannot drift from `bg: {…}`.
 *
 * `label` names the key in errors, the way `parseSoundNode`'s does.
 */
function parseBgNode(
	ctx: Ctx,
	node: unknown,
	label: string
): ParsedBg | undefined {
	if (isNullNode(node)) {
		return {id: null};
	}

	if (isScalar(node)) {
		// asSourceString, not asString: a backdrop called `04.png` is an asset named `04`,
		// and the YAML core schema would hand back the number 4 (see the `to: 04` note).
		const id = asSourceString(ctx, node, label);

		return id === undefined ? undefined : {id};
	}

	if (isMap(node)) {
		let id: string | null | undefined;
		let fxId: string | undefined;
		let speed: number | undefined;

		for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(pair);

			if (key === 'id') {
				id = isNullNode(pair.value)
					? null
					: asSourceString(ctx, pair.value, `${label} id`);
			} else if (key === 'fx') {
				fxId = asSourceString(ctx, pair.value, `${label} fx`);
			} else if (key === 'speed') {
				const value = asNumber(ctx, pair.value, `${label} speed`);

				if (value !== undefined) {
					if (value <= 0) {
						addError(
							ctx,
							'bad-value',
							`${label} speed of ${value} is not a length of time.`,
							pair.value,
							{hint: 'speed: is the seconds one cycle of the motion takes.'}
						);
					} else {
						speed = value;
					}
				}
			} else if (key === 'sfx') {
				// The wrong guess worth predicting: `sfx:` is a SOUND everywhere else in a
				// scene, and levenshtein would happily "fix" it to the `fx:` that means
				// something else, with no word about which is which.
				addError(ctx, 'unknown-key', `Unknown key 'sfx'.`, pair.key, {
					hint: `A backdrop's motion is spelled fx: — ${label}: {id: …, fx: parallax_left}. sfx: is a sound.`
				});
			} else if (key !== undefined) {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, BG_KEYS)
				});
			}
		}

		if (id === undefined) {
			addError(ctx, 'bad-value', `A ${label} entry needs an id.`, node, {
				hint: `${label}: {id: cellar, fx: parallax_left, speed: 20}`
			});
			return undefined;
		}

		if (fxId === undefined && speed !== undefined) {
			addError(
				ctx,
				'bad-value',
				`${label} speed has no motion to time.`,
				node,
				{
					hint: `Add one, e.g. ${label}: {id: …, fx: parallax_left, speed: ${speed}}.`,
					severity: 'warning'
				}
			);
		}

		return {
			id,
			...(fxId !== undefined
				? {fx: {id: fxId, ...(speed !== undefined ? {speed} : {})}}
				: {})
		};
	}

	addError(
		ctx,
		'bad-value',
		`${label}: must be a backdrop's name, e.g. \`${label}: cellar\` or \`${label}: {id: cellar, fx: parallax_left}\`.`,
		node
	);
	return undefined;
}

/**
 * The `bg`/`bgFx` pair a beat carries, spread into the beat object.
 *
 * `bg` may legitimately be `null` (`bg: ~` takes the backdrop away), so this cannot be the
 * usual `...(x ? {x} : {})` — a null would be dropped and the cut would silently not happen.
 */
function bgFields(bg: ParsedBg | undefined): {
	bg?: string | null;
	bgFx?: StageBgFx;
} {
	if (bg === undefined) {
		return {};
	}

	return {bg: bg.id, ...(bg.fx ? {bgFx: bg.fx} : {})};
}

// ---------------------------------------------------------------------------
// Beats
// ---------------------------------------------------------------------------

function collectLinks(ctx: Ctx, text: string, node: unknown): void {
	for (const link of scanWikiLinks(text)) {
		if (link.target !== undefined) {
			if (!ctx.inlineLinks.has(link.name)) {
				ctx.inlineLinks.set(link.name, link.target);
			}

			if (!ctx.linkTargetNodes.has(link.name)) {
				ctx.linkTargetNodes.set(link.name, node);
			}
		} else {
			ctx.pendingLinks.push({name: link.name, node});
		}
	}
}

/**
 * The commonest beat mistake: the speaker's body written one indent short, so YAML makes
 * it the speaker's SIBLINGS instead of the speaker's value.
 *
 *     - mira:
 *       at: [0.1, 0.2]     <- same column as `mira`, so a beat key of its own
 *       pose: idle
 *
 * Told apart from a genuine two-key beat (`- wait: 1` merged into `- mark: x`) by what the
 * extra keys ARE: every one of them belongs to an entity body, and the first key is a
 * speaker id rather than one of the beat commands, which take a value and never a body.
 */
function isExplodedBeat(key: string, extras: Pair<unknown, unknown>[]): boolean {
	if ((BEAT_COMMAND_KEYS as readonly string[]).includes(key)) {
		return false;
	}

	const bodyKeys: readonly string[] = [
		...ENTITY_KEYS,
		...SAY_KEYS,
		...BEAT_BODY_KEYS
	];

	return extras.every(extra => {
		const name = keyName(extra);

		// `spin: {at: 0}` beside a speaker is a sprite called spin, not a missing indent.
		if (name === 'spin' && !(isScalar(extra.value) && typeof extra.value.value === 'number')) {
			return false;
		}

		return name !== undefined && bodyKeys.includes(name);
	});
}

function parseBeats(ctx: Ctx, seq: YAMLSeq, scene: Scene): void {
	for (const item of seq.items) {
		if (!isMap(item)) {
			addError(
				ctx,
				'bad-value',
				'A beat must be a map, e.g. `- mira: "…"` or `- wait: 0.5`.',
				item
			);
			continue;
		}

		const all = (item as YAMLMap).items as Pair<unknown, unknown>[];
		// `if:` beside the beat's own key gates the whole beat, whatever kind it is —
		// `- wait: 1` has no body map to put one in. Taken out first, so the one-key rule
		// below never sees it.
		const gate = all.find(one => keyName(one) === 'if');
		// `id:` names the beat's words for a translation. Not a key of the beat either.
		const idPair = all.find(one => keyName(one) === 'id');
		const pairs = all.filter(one => one !== gate && one !== idPair);

		if (pairs.length === 0) {
			addError(
				ctx,
				'bad-value',
				gate ? 'This if: gates nothing.' : 'Empty beat.',
				item,
				gate ? {hint: 'Put it beside a beat: `- {box: "…", if: has_key}`.'} : {}
			);
			continue;
		}

		const named = pairs.map(one => ({key: keyName(one), pair: one}));
		const unnamed = named.find(one => one.key === undefined);

		if (unnamed) {
			addError(ctx, 'bad-value', 'A beat key must be plain text.', unnamed.pair.key);
			continue;
		}

		const first = named[0] as {key: string; pair: Pair<unknown, unknown>};
		const extras = pairs.slice(1);

		if (extras.length > 0 && isExplodedBeat(first.key, extras)) {
			// One error, naming the real mistake. The three the generic path used to
			// produce ("two keys" twice, then "needs dialogue or a stage change") all
			// describe the SAME missing indent, and none of them says so.
			addError(
				ctx,
				'bad-value',
				`Indent these under \`${first.key}:\` — at this indent they are separate beat keys, not ${first.key}'s.`,
				extras[0].key,
				{
					hint: `Everything '${first.key}' does belongs one level deeper than \`${first.key}:\`.`
				}
			);

			// `mira:` alone is empty, and "needs dialogue or a stage change" is that
			// same indent again, not a second problem. Only the beat that DOES carry
			// something of its own is worth parsing on.
			if (isNullNode(first.pair.value)) {
				continue;
			}

			const index = scene.beats.length;
			const beat = parseBeat(ctx, first.key, first.pair, index);

			if (beat) {
				applyBeatGate(ctx, beat, gate, index);
				applyBeatId(ctx, beat, idPair);
				scene.beats.push(beat);
				ctx.beatNodes.push(item);
			}

			continue;
		}

		const index = scene.beats.length;
		const beat = parseBeatItem(ctx, named as {key: string; pair: Pair<unknown, unknown>}[], index);

		if (beat) {
			applyBeatGate(ctx, beat, gate, index);
			applyBeatId(ctx, beat, idPair);
			scene.beats.push(beat);
			// The whole `- …` item, not just its value: the highlight covers the beat as
			// the author sees it, dash and all.
			ctx.beatNodes.push(item);
		}
	}
}

/** `if:` beside a beat's keys gates the whole beat. */
function applyBeatGate(
	ctx: Ctx,
	beat: Beat,
	gate: Pair<unknown, unknown> | undefined,
	index: number
): void {
	if (!gate) {
		return;
	}

	const cond = parseIf(ctx, gate.value, 'if');

	if (beat.if !== undefined) {
		addError(ctx, 'bad-value', 'This beat has two if: conditions.', gate.key, {
			hint: 'Keep one. Join two tests with and.'
		});
	} else if (cond !== undefined) {
		beat.if = cond;
		ctx.conditionNodes.push({if: cond, node: gate.value, what: `Beat ${index + 1}`});
	}
}

/** `id:` beside a beat's keys. Read from source, so `1e3` stays the id it was written as. */
function applyBeatId(
	ctx: Ctx,
	beat: Beat,
	pair: Pair<unknown, unknown> | undefined
): void {
	const id = pair && asSourceString(ctx, pair.value, 'id');

	if (id) {
		beat.id = id;
	}
}

/** Beat commands that ARE the beat: they cannot ride beside another key. */
const BEAT_ONLY_COMMANDS = ['box', 'wait', 'fx', 'mark'] as const;

/** Commands that are also beat riders: `- sfx: door` alone, or `sfx: door` beside a speaker. */
const RIDER_COMMANDS = ['sfx', 'bg', 'music'] as const;

/** Does this beat value speak? Read off the node: `"words"`, or a map with `say:`. */
function speaks(node: unknown): boolean {
	if (isScalar(node)) {
		return !isNullNode(node) && typeof (node as {value: unknown}).value === 'string';
	}

	return (
		isMap(node) &&
		((node as YAMLMap).items as Pair<unknown, unknown>[]).some(
			one => keyName(one) === 'say'
		)
	);
}

/**
 * One beat item, any number of keys (spec 02, "Several at once").
 *
 *     - mira:  {at: 0.3, dur: 2}      # first entity = the beat's own `who`
 *       joren: "Wait!"                # every other entity = a `with:` part
 *       sfx: door                     # dur / ease / sfx / bg / music = the beat's
 *
 * The first key decides the kind, with two promotions so a beat's kind says what it DOES:
 * a speaker goes first when somebody speaks (a `set` primary would hide the line), and an
 * entity goes before `sfx`/`bg`/`music` (they become riders, the way they already ride on a
 * line). `box`/`wait`/`fx`/`mark` are a beat of their own and keep their place; only
 * `box:` lets others speak beside it.
 */
function parseBeatItem(
	ctx: Ctx,
	named: {key: string; pair: Pair<unknown, unknown>}[],
	index: number
): Beat | undefined {
	let commands = named.filter(one =>
		(BEAT_ONLY_COMMANDS as readonly string[]).includes(one.key)
	);

	// `- mira: "hi"` then `wait: 1` under it: a second beat written one dash short. The
	// first key keeps the beat, the command is refused — only `box:` may join a speaker.
	if (commands.length > 0 && commands[0] !== named[0] && commands[0].key !== 'box') {
		for (const extra of commands) {
			addError(
				ctx,
				'bad-value',
				`${extra.key}: is a beat of its own. Split this into two beats.`,
				extra.pair.key
			);
		}

		commands = [];
	}

	const riders = named.filter(
		one =>
			(RIDER_COMMANDS as readonly string[]).includes(one.key) ||
			one.key === 'dur' ||
			one.key === 'ease'
	);
	const commandKeys = BEAT_ONLY_COMMANDS as readonly string[];
	const entities = named.filter(
		one => !commandKeys.includes(one.key) && !riders.includes(one)
	);

	for (const extra of commands.slice(1)) {
		addError(
			ctx,
			'bad-value',
			`A beat has one ${commands[0].key}:. Split this into two beats.`,
			extra.pair.key
		);
	}

	let primary: {key: string; pair: Pair<unknown, unknown>};
	let rest: {key: string; pair: Pair<unknown, unknown>}[];

	if (commands.length > 0) {
		primary = commands[0];
		rest = entities;
	} else if (entities.length > 0) {
		primary = entities.find(one => speaks(one.pair.value)) ?? entities[0];
		rest = entities.filter(one => one !== primary);
	} else {
		// Riders only: the first one is the beat (`- sfx: door`), any others ride on it.
		primary = riders[0];
		rest = [];
	}

	const extraRiders = riders.filter(one => one !== primary);

	if (commands.length > 0 && commands[0].key !== 'box') {
		for (const one of rest) {
			if (speaks(one.pair.value)) {
				addError(
					ctx,
					'bad-value',
					`A line cannot ride on ${commands[0].key}:. Give it a beat of its own.`,
					one.pair.key
				);
			}
		}
	}

	const beat = parseBeat(ctx, primary.key, primary.pair, index);

	if (!beat) {
		return undefined;
	}

	if (beat.kind === 'mark' || beat.kind === 'fx' || beat.kind === 'wait') {
		for (const one of extraRiders) {
			if (one.key === 'dur' || one.key === 'ease') {
				addError(
					ctx,
					'bad-value',
					`${one.key}: cannot time a ${beat.kind} beat.`,
					one.pair.key,
					beat.kind === 'wait' ? {hint: 'wait: is already a duration.'} : {}
				);
			}
		}
	}

	// Timing the first entity wrote in its own body is its own once others share the beat.
	const bodyDur = beat.dur !== undefined;
	const bodyEase = beat.ease !== undefined;

	for (const one of extraRiders) {
		applyBeatRider(ctx, beat, one.key, one.pair);
	}

	const parts: BeatPart[] = [];

	for (const one of rest) {
		const part = parseBeatPart(ctx, beat, one.key, one.pair);

		if (part && !(commands.length > 0 && commands[0].key !== 'box' && part.text !== undefined)) {
			parts.push(part);
		}
	}

	if (parts.length > 0) {
		beat.with = parts;

		if (bodyDur && 'who' in beat) {
			beat.ownDur = true;
		}

		if (bodyEase && 'who' in beat) {
			beat.ownEase = true;
		}
	}

	return beat;
}

/** `dur`/`ease`/`sfx`/`bg`/`music` beside a beat's keys. Twice = error, never a silent pick. */
function applyBeatRider(
	ctx: Ctx,
	beat: Beat,
	key: string,
	pair: Pair<unknown, unknown>
): void {
	const twice = () =>
		addError(ctx, 'bad-value', `This beat has two ${key}: values.`, pair.key, {
			hint: 'Keep one.'
		});

	switch (key) {
		case 'dur': {
			const dur = parseDur(ctx, pair.value);

			if (beat.dur !== undefined) {
				twice();
			} else if (dur !== undefined) {
				beat.dur = dur;
			}

			return;
		}

		case 'ease': {
			const ease = parseEase(ctx, pair.value, 'ease');

			if (beat.ease !== undefined) {
				twice();
			} else if (ease !== undefined) {
				beat.ease = ease;
			}

			return;
		}

		case 'sfx': {
			const sfx = parseSoundNode(ctx, pair.value, 'sfx');

			if (beat.sfx !== undefined) {
				twice();
			} else if (sfx) {
				beat.sfx = sfx;
			}

			return;
		}

		case 'bg': {
			const bg = parseBgNode(ctx, pair.value, 'bg');

			if (beat.bg !== undefined) {
				twice();
			} else if (bg) {
				Object.assign(beat, bgFields(bg));
			}

			return;
		}

		case 'music': {
			const music = parseMusicNode(ctx, pair.value, 'music');

			if (beat.music !== undefined) {
				twice();
			} else if (music !== undefined) {
				beat.music = music;
			}

			return;
		}
	}
}

/**
 * One more entity in a beat. Its body takes what a beat body takes; `sfx`/`bg`/`music`
 * belong to the moment and are lifted onto the beat, `if:` belongs to the whole beat.
 */
function parseBeatPart(
	ctx: Ctx,
	beat: Beat,
	who: string,
	pair: Pair<unknown, unknown>
): BeatPart | undefined {
	if (isScalar(pair.value)) {
		if (isNullNode(pair.value)) {
			addError(ctx, 'bad-value', `Beat for '${who}' needs dialogue or a stage change.`, pair.value);
			return undefined;
		}

		const text = asString(ctx, pair.value, `dialogue for '${who}'`);

		if (text === undefined) {
			return undefined;
		}

		collectLinks(ctx, text, pair.value);
		ctx.sayBeats.push({id: who, node: pair.value});
		return {text, who};
	}

	if (!isMap(pair.value)) {
		addError(
			ctx,
			'bad-value',
			`Beat for '${who}' must be dialogue or a map of stage changes.`,
			pair.value ?? pair.key
		);
		return undefined;
	}

	const body = parseEntityBody(ctx, pair.value as YAMLMap, true, who);
	const hasPatch = Object.keys(body.patch).length > 0;

	if (body.if !== undefined) {
		addError(ctx, 'bad-value', `if: gates the whole beat, not just '${who}'.`, pair.value, {
			hint: 'Put if: beside the beat\u2019s keys, or give this a beat of its own.',
			severity: 'warning'
		});
	}

	// The moment's, not the sprite's: lifted onto the beat, as if written beside it.
	if (body.sfx) {
		if (beat.sfx) {
			addError(ctx, 'bad-value', 'This beat has two sfx: values.', pair.value);
		} else {
			beat.sfx = body.sfx;
		}
	}

	if (body.bg) {
		if (beat.bg !== undefined) {
			addError(ctx, 'bad-value', 'This beat has two bg: values.', pair.value);
		} else {
			Object.assign(beat, bgFields(body.bg));
		}
	}

	if (body.music !== undefined) {
		if (beat.music !== undefined) {
			addError(ctx, 'bad-value', 'This beat has two music: values.', pair.value);
		} else {
			beat.music = body.music;
		}
	}

	if (body.say !== undefined) {
		if (body.dur === 0) {
			addError(ctx, 'bad-value', 'dur: 0 shows this line for no time at all.', pair.value, {
				hint: 'Leave dur: off to wait for the reader.',
				severity: 'warning'
			});
		}

		collectLinks(ctx, body.say, body.sayNode ?? pair.value);
		ctx.sayBeats.push({id: who, node: body.sayNode ?? pair.value});
	} else if (!hasPatch && body.spin === undefined) {
		addError(
			ctx,
			'bad-value',
			`Beat for '${who}' changes nothing and says nothing.`,
			pair.value
		);
		return undefined;
	}

	return {
		who,
		...(hasPatch ? {patch: body.patch} : {}),
		...(body.say !== undefined ? {text: body.say} : {}),
		...(body.style ? {style: body.style} : {}),
		...(body.spin !== undefined ? {spin: body.spin} : {}),
		...(body.dur !== undefined ? {dur: body.dur} : {}),
		...(body.ease !== undefined ? {ease: body.ease} : {})
	};
}

/**
 * The long form of a narration beat: `box: {text: "…", as: narrator, bubble: {place: top}}`.
 *
 * Same shape as a say beat's map, minus the stage patch — a box has no speaker to move.
 */
function parseBoxMap(ctx: Ctx, map: YAMLMap, index: number): Beat | undefined {
	let text: string | undefined;
	let style: BubbleStyle | undefined;
	let textNode: unknown;
	let dur: number | undefined;
	let ease: BeatEase | undefined;
	let sfx: StageSound | undefined;
	let bg: ParsedBg | undefined;
	let music: MusicSpec | null | undefined;
	let cond: string | undefined;

	for (const pair of map.items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		switch (key) {
			// Same as `if:` beside `box:` — a speaker's map takes it inside, so a box's does.
			case 'if': {
				cond = parseIf(ctx, pair.value, 'if');

				if (cond !== undefined) {
					ctx.conditionNodes.push({if: cond, node: pair.value, what: `Beat ${index + 1}`});
				}

				break;
			}

			case 'text': {
				text = asString(ctx, pair.value, 'text');
				textNode = pair.value;
				break;
			}

			case 'as':
			case 'bubble': {
				style = mergeBubbleStyle(style, parseBubbleStyle(ctx, pair.value, key));
				break;
			}

			case 'dur': {
				dur = parseDur(ctx, pair.value);
				break;
			}

			case 'ease': {
				ease = parseEase(ctx, pair.value, 'ease');
				break;
			}

			case 'sfx': {
				sfx = parseSoundNode(ctx, pair.value, 'sfx');
				break;
			}

			case 'bg': {
				bg = parseBgNode(ctx, pair.value, 'bg');
				break;
			}

			case 'music': {
				music = parseMusicNode(ctx, pair.value, 'music');
				break;
			}

			default:
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, BOX_KEYS)
				});
		}
	}

	if (text === undefined) {
		addError(ctx, 'bad-value', 'A box: map needs text.', map, {
			hint: 'box: {text: "The candle gutters.", as: narrator}'
		});
		return undefined;
	}

	collectLinks(ctx, text, textNode ?? map);
	return {
		index,
		kind: 'box',
		text,
		...(style ? {style} : {}),
		...(dur !== undefined ? {dur} : {}),
		...(ease !== undefined ? {ease} : {}),
		...(sfx ? {sfx} : {}),
		...(cond !== undefined ? {if: cond} : {}),
		...bgFields(bg),
		...musicFields(music)
	};
}

function parseBeat(
	ctx: Ctx,
	key: string,
	pair: Pair<unknown, unknown>,
	index: number
): Beat | undefined {
	switch (key) {
		case 'box': {
			if (isMap(pair.value)) {
				return parseBoxMap(ctx, pair.value as YAMLMap, index);
			}

			const text = asString(ctx, pair.value, 'box');

			if (text === undefined) {
				return undefined;
			}

			collectLinks(ctx, text, pair.value);
			return {index, kind: 'box', text};
		}

		case 'wait': {
			if (isScalar(pair.value) && pair.value.value === 'click') {
				return {click: true, index, kind: 'wait', seconds: 0};
			}

			const seconds = asNumber(ctx, pair.value, 'wait');

			return seconds === undefined
				? undefined
				: {index, kind: 'wait', seconds};
		}

		case 'mark': {
			const name = asSourceString(ctx, pair.value, 'mark');

			return name === undefined ? undefined : {index, kind: 'mark', name};
		}

		case 'fx': {
			const fx = parseFxNode(ctx, pair.value);

			return fx === undefined ? undefined : {fx, index, kind: 'fx'};
		}

		case 'sfx': {
			const sfx = parseSoundNode(ctx, pair.value, 'sfx');

			return sfx === undefined ? undefined : {index, kind: 'sfx', sfx};
		}

		case 'bg': {
			const bg = parseBgNode(ctx, pair.value, 'bg');

			return bg === undefined
				? undefined
				: {index, kind: 'bg', bg: bg.id, ...(bg.fx ? {bgFx: bg.fx} : {})};
		}

		case 'music': {
			const music = parseMusicNode(ctx, pair.value, 'music');

			return music === undefined ? undefined : {index, kind: 'music', music};
		}

		default: {
			// Anything else is a speaker id.
			const who = key;

			if (isScalar(pair.value)) {
				if (isNullNode(pair.value)) {
					addError(
						ctx,
						'bad-value',
						`Beat for '${who}' needs dialogue or a stage change.`,
						pair.value
					);
					return undefined;
				}

				const text = asString(ctx, pair.value, `dialogue for '${who}'`);

				if (text === undefined) {
					return undefined;
				}

				collectLinks(ctx, text, pair.value);
				ctx.sayBeats.push({id: who, node: pair.value});
				return {index, kind: 'say', text, who};
			}

			if (isMap(pair.value)) {
				const body = parseEntityBody(ctx, pair.value as YAMLMap, true, who);
				const hasPatch = Object.keys(body.patch).length > 0;

				if (body.say !== undefined) {
					// A line held for no time is read by nobody. Zero is meaningful on a beat
					// that only stages something -- snap, then straight on -- so the warning
					// belongs here rather than in parseDur.
					if (body.dur === 0) {
						addError(
							ctx,
							'bad-value',
							'dur: 0 shows this line for no time at all.',
							pair.value,
							{
								hint: 'Leave dur: off to wait for the reader.',
								severity: 'warning'
							}
						);
					}

					collectLinks(ctx, body.say, body.sayNode ?? pair.value);
					ctx.sayBeats.push({id: who, node: body.sayNode ?? pair.value});
					return {
						index,
						kind: 'say',
						text: body.say,
						who,
						...(hasPatch ? {patch: body.patch} : {}),
						...(body.style ? {style: body.style} : {}),
						...(body.spin !== undefined ? {spin: body.spin} : {}),
						...(body.dur !== undefined ? {dur: body.dur} : {}),
						...(body.ease !== undefined ? {ease: body.ease} : {}),
						...(body.sfx ? {sfx: body.sfx} : {}),
						...bgFields(body.bg),
						...musicFields(body.music),
						...(body.if !== undefined ? {if: body.if} : {})
					};
				}

				if (!hasPatch && body.spin === undefined) {
					addError(
						ctx,
						'bad-value',
						`Beat for '${who}' changes nothing and says nothing.`,
						pair.value,
						body.style
							? {hint: 'A style needs a line to paint: add say: to this beat.'}
							: body.sfx
							? {
									// A sound belongs to the moment, not to whoever is standing
									// there, so a beat with nothing but `sfx:` has a speaker for
									// no reason. The beat form says the same thing and is shorter.
									hint: `A sound needs no speaker: write \`- sfx: ${body.sfx.id}\` as its own beat.`
							  }
							: body.bg
							? {
									// Same shape as the sfx hint: a backdrop belongs to the
									// stage, not to whoever happens to be standing on it.
									hint: `A backdrop needs no speaker: write \`- bg: ${
										body.bg.id ?? '~'
									}\` as its own beat.`
							  }
							: body.music !== undefined
							? {
									// Music is the stage's too: it plays under whoever stands there.
									hint: 'Music needs no speaker: write `- music: …` as its own beat.'
							  }
							: body.dur !== undefined
							? {hint: 'dur: times a beat, it cannot be the whole of one.'}
							: body.ease !== undefined
							? {
									// Same shape as the dur hint: a curve shapes a movement,
									// so a beat with nothing but a curve shapes nothing.
									hint: 'ease: shapes a beat\u2019s movement, it cannot be the whole of one.'
							  }
							: undefined
					);
					return undefined;
				}

				return {
					index,
					kind: 'set',
					patch: body.patch,
					who,
					...(body.spin !== undefined ? {spin: body.spin} : {}),
					...(body.dur !== undefined ? {dur: body.dur} : {}),
					...(body.ease !== undefined ? {ease: body.ease} : {}),
					...(body.sfx ? {sfx: body.sfx} : {}),
					...bgFields(body.bg),
					...musicFields(body.music),
					...(body.if !== undefined ? {if: body.if} : {})
				};
			}

			addError(
				ctx,
				'bad-value',
				`Beat for '${who}' must be dialogue or a map of stage changes.`,
				pair.value
			);
			return undefined;
		}
	}
}

// ---------------------------------------------------------------------------
// Links + camera
// ---------------------------------------------------------------------------

function parseLinks(ctx: Ctx, map: YAMLMap, scene: Scene): void {
	for (const pair of map.items as Pair<unknown, unknown>[]) {
		const name = keyName(pair);

		if (name === undefined) {
			addError(ctx, 'bad-value', 'Link names must be plain text.', pair.key);
			continue;
		}

		if (isScalar(pair.value) && !isNullNode(pair.value)) {
			// Shorthand: `stay: Tavern Fight`.
			const to = asSourceString(ctx, pair.value, `link '${name}'`);

			if (to !== undefined) {
				scene.links[name] = {name, to};
				ctx.linkTargetNodes.set(name, pair.value);
			}

			continue;
		}

		if (!isMap(pair.value)) {
			addError(
				ctx,
				'bad-value',
				`Link '${name}' must be a target or a map of link properties.`,
				pair.value
			);
			continue;
		}

		const link: SceneLink = {name, to: ''};

		for (const prop of (pair.value as YAMLMap).items as Pair<unknown, unknown>[]) {
			const key = keyName(prop);

			if (key === undefined) {
				addError(ctx, 'bad-value', 'Link property names must be plain text.', prop.key);
				continue;
			}

			if ((LINK_KEYS as readonly string[]).includes(key)) {
				// `to:` names a passage, the other three are text the player reads or an
				// expression it evaluates.
				const value =
					key === 'to'
						? asSourceString(ctx, prop.value, 'link to')
						: key === 'if'
						? parseIf(ctx, prop.value, 'link if')
						: key === 'transition'
						? parseTransitionNode(ctx, prop.value, 'link transition')
						: asString(ctx, prop.value, `link ${key}`);

				if (value !== undefined) {
					link[key as 'to' | 'if' | 'icon' | 'transition'] = value;

					if (key === 'to') {
						ctx.linkTargetNodes.set(name, prop.value);
					} else if (key === 'if') {
						ctx.linkIfNodes.set(name, prop.value);
					}
				}
			} else {
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, prop.key, {
					...keyFix(key, LINK_KEYS)
				});
			}
		}

		// A missing `to:` is not an error yet — an inline `[[name -> Target]]` in beat
		// text may still supply it. Checked once, after the inline merge below.
		ctx.linkNodes.set(name, pair.value);
		scene.links[name] = link;
	}
}

/**
 * `linkList: {at: [0.5, 0.86], w: 0.8, show: auto}` — where the scene draws its link list.
 *
 * The block's PRESENCE is the switch: written at all, the stage draws the list itself as a
 * positioned layer; absent, the player emits Chapbook's ordinary markup under the stage,
 * which is what every scene did before this key existed. So an empty `linkList: {}` comes
 * back as an empty style rather than as `undefined` — unlike `parseBubbleStyle`, which
 * drops a block that said nothing, because there the block is only ever decoration and
 * here it moves the list.
 *
 * Coordinates are a bubble's, not an entity's (`parseFrac2`: fractions of the stage box
 * from its top left), because the list is an overlay ON the stage and not a thing standing
 * on its floor.
 */
function parseLinkList(ctx: Ctx, node: unknown): LinkListStyle | undefined {
	if (!isMap(node)) {
		addError(ctx, 'bad-value', 'linkList must be a map of style keys.', node, {
			hint: 'linkList: {at: [0.5, 0.86], w: 0.8} draws the list inside the stage box.'
		});
		return undefined;
	}

	const style: LinkListStyle = {};

	for (const pair of (node as YAMLMap).items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		switch (key) {
			case 'transition': {
				const value = parseTransitionNode(ctx, pair.value, 'linkList transition');

				if (value !== undefined) {
					style.transition = value;
				}

				break;
			}

			case 'as':
			case 'icon': {
				// Neither is checked against a list. `as:` is a style token a story may
				// invent and paint in its own stylesheet, exactly as a bubble's is, and
				// `icon:` is a default for a key `links:` does not check either — a name
				// the renderer cannot resolve draws no icon, it does not break the scene.
				const value = asString(ctx, pair.value, `linkList ${key}`);

				if (value !== undefined) {
					style[key] = value;
				}

				break;
			}

			case 'at': {
				const at = parseFrac2(ctx, pair.value, 'linkList at');

				if (at) {
					style.at = at;
				}

				break;
			}

			case 'w':
			case 'h': {
				const value = asNumber(ctx, pair.value, `linkList ${key}`);

				if (value === undefined) {
					break;
				}

				// The same guard a bubble's w:/h: gets, for the same reason: these read as
				// percentages to everyone who has not yet been told they are fractions, and
				// `w: 80` silently draws a list eighty stages wide instead of erroring.
				if (value <= 0 || value > 1) {
					addError(
						ctx,
						'bad-value',
						`linkList ${key === 'w' ? 'width' : 'height'} of ${value} is outside 0 to 1.`,
						pair.value,
						{
							hint:
								key === 'w'
									? 'w: is a fraction of the stage width. 0.8 is a list nearly as wide as the stage.'
									: 'h: is a fraction of the stage height. Leave it out and the list is as tall as its entries.'
						}
					);
					break;
				}

				style[key] = value;
				break;
			}

			case 'show': {
				const show = asString(ctx, pair.value, 'linkList show');

				if (show === undefined) {
					break;
				}

				if (!(LINK_LIST_SHOWS as readonly string[]).includes(show)) {
					addError(ctx, 'bad-value', `Unknown show '${show}'.`, pair.value, {
						hint:
							`show: is one of ${LINK_LIST_SHOWS.join(', ')}. ` +
							"'auto' hides the list when the beats already offer the reader a link."
					});
					break;
				}

				style.show = show as LinkListShow;
				break;
			}

			default:
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, LINK_LIST_KEYS)
				});
		}
	}

	return style;
}

function parseCamera(ctx: Ctx, map: YAMLMap): Partial<Camera> {
	const camera: Partial<Camera> = {};

	for (const pair of map.items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === 'at') {
			const at = parseAt(ctx, pair.value, 'camera at');

			if (at) {
				camera.at = at;
			}
		} else if (key === 'zoom') {
			const zoom = asNumber(ctx, pair.value, 'camera zoom');

			if (zoom !== undefined) {
				camera.zoom = zoom;
			}
		} else if (key !== undefined) {
			addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
				...keyFix(key, CAMERA_KEYS)
			});
		}
	}

	return camera;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function emptyScene(): Scene {
	return {beats: [], entities: {}, links: {}};
}

/**
 * What the parser can say about `of:` once the whole block has been read.
 *
 * Both checks are SOUND but INCOMPLETE, on purpose. One block is not the whole graph: with
 * `from:`, an entity's parent may be inherited from another passage entirely, and the
 * parser has no index. So it reports only what is certain from this text alone, and
 * `resolveStage` carries the net for everything else — an unresolvable parent there just
 * leaves the entity in world space rather than breaking the render.
 */
function checkOfEdges(ctx: Ctx, scene: Scene): void {
	// A snapshot scene IS its whole cast, so a parent that is not in it is definitely a typo.
	// A patch scene inherits, so silence is the only correct answer there.
	if (scene.from === undefined) {
		for (const edge of ctx.ofEdges) {
			const parent = scene.entities[edge.parent];

			if (parent === undefined || parent === null) {
				addError(
					ctx,
					'unknown-parent',
					`'${edge.id}' is positioned relative to '${edge.parent}', which is not on stage.`,
					edge.node,
					{
						...keyFix(
							edge.parent,
							Object.keys(scene.entities).filter(id => id !== edge.id)
						)
					}
				);
			}
		}
	}

	// Cycles among the edges written HERE. Following them into inherited entities is not
	// possible without the index, but a loop closed inside one block survives any merge —
	// a patch overrides the key it names — so flagging it is never a false positive.
	const edgeOf = new Map(ctx.ofEdges.map(edge => [edge.id, edge]));

	for (const edge of ctx.ofEdges) {
		const seen = new Set<string>([edge.id]);
		let cursor: string | undefined = edge.parent;

		while (cursor !== undefined) {
			if (seen.has(cursor)) {
				addError(
					ctx,
					'of-cycle',
					`'${edge.id}' is positioned relative to itself, through '${cursor}'.`,
					edge.node,
					{hint: 'of: chains must not loop. One of them has to sit in world space.'}
				);
				break;
			}

			seen.add(cursor);
			cursor = edgeOf.get(cursor)?.parent;
		}
	}
}

/**
 * What a `fit:` plane makes meaningless, once the whole document has been read.
 *
 * Both are WARNINGS, and both are cross-checks rather than single-node ones: `fit:` lives
 * in `cast:`/`props:` while the `at:` or the `say:` it silences may be five beats down, so
 * neither can be decided at the moment it is read. A no-op key is the failure this format
 * keeps producing — the author writes `at:`, nothing moves, and nothing says why.
 *
 * Not errors, because a plane that carries a stale `at:` still draws exactly right, and
 * because `fit:` can be inherited through `from:` — which this cannot see, so silence here
 * never means "that key does something".
 */
function checkFitPlanes(ctx: Ctx): void {
	if (ctx.fitIds.size === 0) {
		return;
	}

	for (const {id, key, node} of ctx.fitIgnored) {
		if (!ctx.fitIds.has(id)) {
			continue;
		}

		addError(
			ctx,
			'bad-value',
			`'${id}' is a fit: plane, so ${key}: does nothing.`,
			node,
			{
				hint: `A plane fills the stage, so it has no sprite box to ${
					key === 'of'
						? 'hang off another entity'
						: key === 'scale'
						? 'size'
						: key === 'rot' || key === 'spin'
						? 'turn'
						: 'place'
				}. Drop fit: to place it, or drop ${key}:. z:, opacity: and flip: still work.`,
				severity: 'warning'
			}
		);
	}

	for (const {id, node} of ctx.sayBeats) {
		if (!ctx.fitIds.has(id)) {
			continue;
		}

		addError(
			ctx,
			'bad-value',
			`'${id}' is a fit: plane, so a bubble has nothing to hang off.`,
			node,
			{
				hint: 'A bubble is placed off the speaker’s rect, and a plane’s rect is the whole stage. Give the line to a character, or use box: for narration.',
				severity: 'warning'
			}
		);
	}
}

/**
 * One error for a line that fell out of the block scalar above it, replacing the three or
 * four YAML complaints it causes. See `block-scalar.ts`.
 */
function raggedBlockError(ragged: RaggedBlockLine): SceneError {
	return {
		code: 'yaml-syntax',
		col: ragged.col,
		endCol: ragged.col + 1,
		fix: {
			col: 1,
			endCol: ragged.col,
			label: 'Indent to match the block',
			line: ragged.line,
			replaces: ragged.indentText,
			text: ' '.repeat(ragged.blockIndent)
		},
		hint: `Every line of a \`|\` block shares one indent — the first line's. Indent this one to column ${
			ragged.blockIndent + 1
		}, or move it out to where \`${ragged.key}:\` sits.`,
		line: ragged.line,
		message: `This line is indented less than the text block above, so it is not part of \`${ragged.key}:\` — and too far in to be anything else.`,
		severity: 'error'
	};
}

export function parseScene(text: string): ParseResult {
	const ragged = raggedBlockLines(text);
	const result = parseSceneDoc(text);

	if (ragged.length === 0) {
		return result;
	}

	// Everything reported on one of these lines is downstream of the indent: the scalar
	// ended early, so the rest of the line was read as structure. Including a beat error
	// about a beat the author never wrote.
	const lines = new Set(ragged.map(entry => entry.line));

	return {
		...result,
		errors: [
			...result.errors.filter(error => !lines.has(error.line)),
			...ragged.map(raggedBlockError)
		].sort((a, b) => a.line - b.line || a.col - b.col)
	};
}

function parseSceneDoc(text: string): ParseResult {
	const scene = emptyScene();
	const lineCounter = new LineCounter();
	const ctx: Ctx = {
		beatNodes: [],
		entityLinkNodes: [],
		errors: [],
		fitIds: new Set(),
		fitIgnored: [],
		inlineLinks: new Map(),
		conditionNodes: [],
		linkIfNodes: new Map(),
		linkNodes: new Map(),
		linkTargetNodes: new Map(),
		lineCounter,
		ofEdges: [],
		pendingLinks: [],
		pendingRemovals: [],
		sayBeats: [],
		videoNodes: []
	};

	let doc;

	try {
		doc = parseDocument(text, {lineCounter, prettyErrors: false, version: '1.2'});
	} catch (error) {
		// parseDocument is not supposed to throw, but a best-effort Scene beats a crash.
		ctx.errors.push({
			code: 'yaml-syntax',
			col: 1,
			line: 1,
			message: error instanceof Error ? error.message : String(error),
			severity: 'error'
		});
		return {errors: ctx.errors, scene};
	}

	for (const error of doc.errors) {
		const start = lineCounter.linePos(error.pos[0]);
		const end = lineCounter.linePos(error.pos[1]);

		ctx.errors.push({
			code: error.code === 'MULTIPLE_DOCS' ? 'subset-violation' : 'yaml-syntax',
			col: start.col,
			endCol: end.col,
			endLine: end.line,
			hint:
				error.code === 'MULTIPLE_DOCS'
					? 'A scene block holds exactly one document. Remove the `---` separator.'
					: undefined,
			line: start.line,
			message: error.message,
			severity: 'error'
		});
	}

	const contents = doc.contents;

	if (contents === null || (isScalar(contents) && scalarValue(contents) === null)) {
		return {errors: ctx.errors, scene}; // Empty block: nothing to say about it.
	}

	if (!isMap(contents)) {
		addError(ctx, 'bad-value', 'A scene block must be a map of keys.', contents);
		return {errors: ctx.errors, scene};
	}

	checkSubset(ctx, contents);

	for (const pair of (contents as YAMLMap).items as Pair<unknown, unknown>[]) {
		const key = keyName(pair);

		if (key === undefined) {
			addError(ctx, 'bad-value', 'Keys must be plain text.', pair.key);
			continue;
		}

		switch (key) {
			case 'from': {
				if (isNullNode(pair.value)) {
					break; // `from: ~` is the documented "no parent" placeholder.
				}

				const from = asSourceString(ctx, pair.value, 'from');

				if (from !== undefined) {
					scene.from = from;
				}

				break;
			}

			case 'bg': {
				const bg = parseBgNode(ctx, pair.value, 'bg');

				if (bg !== undefined) {
					scene.bg = bg.id;
					scene.bgFx = bg.fx;
				}

				break;
			}

			case 'camera': {
				if (isMap(pair.value)) {
					scene.camera = parseCamera(ctx, pair.value as YAMLMap);
				} else if (!isNullNode(pair.value)) {
					addError(
						ctx,
						'bad-value',
						'camera must be a map, e.g. {at: [0, 0], zoom: 1}.',
						pair.value
					);
				}

				break;
			}

			case 'cast':
			case 'props':
			case 'entities': {
				// `entities:` declares no kind. The parser has no asset store, so it cannot
				// tell a character id from an asset name — `auto` defers that to whoever does.
				const kind: EntityKind =
					key === 'cast' ? 'cast' : key === 'props' ? 'prop' : 'auto';

				if (isNullNode(pair.value)) {
					break;
				}

				if (!isMap(pair.value)) {
					addError(ctx, 'bad-value', `${key} must be a map of ids.`, pair.value);
					break;
				}

				if ((pair.value as YAMLMap).tag === ONLY_TAG) {
					if (key === 'cast') {
						scene.replaceCast = true;
					} else if (key === 'props') {
						scene.replaceProps = true;
					} else {
						scene.replaceEntities = true;
					}
				}

				parseEntityMap(ctx, pair.value as YAMLMap, kind, scene);
				break;
			}

			case 'fx': {
				if (isNullNode(pair.value)) {
					scene.fx = [];
					break;
				}

				if (!isSeq(pair.value)) {
					addError(ctx, 'bad-value', 'fx must be a list, e.g. [rain@0.6].', pair.value);
					break;
				}

				const fx: StageFx[] = [];

				for (const item of (pair.value as YAMLSeq).items) {
					const parsed = parseFxNode(ctx, item);

					if (parsed) {
						fx.push(parsed);
					}
				}

				scene.fx = fx;
				break;
			}

			case 'music': {
				// `music: ~` is silence stated out loud, the same shape `bg: ~` has. Under
				// `from:` it is the only way to turn an inherited bed off, since an absent
				// key there means inherit. `parseMusicNode` hands it back as `null`.
				const music = parseMusicNode(ctx, pair.value, 'music');

				if (music !== undefined) {
					scene.music = music;
				}

				break;
			}

			case 'autoAdvance': {
				if (isNullNode(pair.value)) {
					break; // `autoAdvance: ~` is "no opinion", i.e. leave it to the reader.
				}

				const seconds = parseSeconds(
					ctx,
					pair.value,
					'autoAdvance',
					'autoAdvance: 0 waits for a click.'
				);

				if (seconds !== undefined) {
					scene.autoAdvance = seconds;
				}

				break;
			}

			case 'transition': {
				// This scene's own arrival. NOT inherited through `from:` — see
				// `Scene.transition`.
				const transition = parseTransitionNode(ctx, pair.value, 'transition');

				if (transition !== undefined) {
					scene.transition = transition;
				}

				break;
			}

			case 'ease': {
				const ease = parseEase(ctx, pair.value, 'ease');

				if (ease !== undefined) {
					scene.ease = ease;
				}

				break;
			}

			case 'bubble': {
				// Scene-wide defaults for every line. Merged UNDER a character's own
				// `bubble:` and under a beat's keys, so this never takes a look away
				// from a speaker who states one — see `Scene.bubble`.
				const style = parseBubbleStyle(ctx, pair.value, 'bubble');

				if (style) {
					scene.bubble = style;
				}

				break;
			}

			case 'locked': {
				if (isNullNode(pair.value)) {
					break; // `locked: ~` is "no opinion", i.e. leave it to the preference.
				}

				const locked = parseSceneLock(ctx, pair.value);

				if (locked !== undefined) {
					scene.locked = locked;
				}

				break;
			}

			case 'beats': {
				if (isNullNode(pair.value)) {
					break;
				}

				if (!isSeq(pair.value)) {
					addError(ctx, 'bad-value', 'beats must be a list.', pair.value);
					break;
				}

				parseBeats(ctx, pair.value as YAMLSeq, scene);
				break;
			}

			case 'links': {
				if (isNullNode(pair.value)) {
					break;
				}

				if (!isMap(pair.value)) {
					addError(ctx, 'bad-value', 'links must be a map of names.', pair.value);
					break;
				}

				parseLinks(ctx, pair.value as YAMLMap, scene);
				break;
			}

			case 'linkList': {
				if (isNullNode(pair.value)) {
					break; // `linkList: ~` reads as absent, the way `links: ~` does.
				}

				const linkList = parseLinkList(ctx, pair.value);

				if (linkList) {
					scene.linkList = linkList;
				}

				break;
			}

			default:
				addError(ctx, 'unknown-key', `Unknown key '${key}'.`, pair.key, {
					...keyFix(key, TOP_LEVEL_KEYS)
				});
		}
	}

	// Inline `[[name -> Target]]` creates links: entries that don't exist, and supplies
	// the target for entries that carry only presentation props. Writing the target
	// inline is the idiom, because Twine's own editor parses [[...]] out of the passage
	// source to draw the story map and auto-create passages.
	for (const [name, to] of ctx.inlineLinks) {
		const existing = scene.links[name];

		if (existing === undefined) {
			scene.links[name] = {name, to};
		} else if (!existing.to) {
			existing.to = to;
		}
	}

	for (const link of Object.values(scene.links)) {
		if (!link.to) {
			addError(
				ctx,
				'bad-value',
				`Link '${link.name}' has no 'to:' target.`,
				ctx.linkNodes.get(link.name),
				{
					hint: `Add 'to:' under links:, or write [[${link.name} -> Target]] in a beat.`
				}
			);
		}
	}

	for (const pending of ctx.pendingLinks) {
		if (scene.links[pending.name] === undefined) {
			addError(
				ctx,
				'unknown-link',
				`[[${pending.name}]] has no target.`,
				pending.node,
				{
					hint: `Add '${pending.name}: {to: …}' under links:, or write [[${pending.name} -> Target]].`
				}
			);
		}
	}

	checkOfEdges(ctx, scene);
	checkFitPlanes(ctx);

	// Under `from:` the url may be the parent's, which this block cannot see.
	if (scene.from === undefined && ctx.videoNodes.length > 0) {
		const linked = assetlessEntityIds(scene);

		for (const {id, node} of ctx.videoNodes) {
			if (!linked.has(id)) {
				addError(
					ctx,
					'bad-value',
					`'${id}' has video: but no url, so there is no video to play.`,
					node,
					{
						hint: `Add the link on the entity: ${id}: {video: {url: https://…}}.`,
						severity: 'warning'
					}
				);
			}
		}
	}

	if (scene.from === undefined) {
		for (const removal of ctx.pendingRemovals) {
			addError(
				ctx,
				'bad-value',
				`'${removal.id}: ~' removes an entity, which only makes sense with 'from:'.`,
				removal.node,
				{
					hint: 'Without from:, a scene is a complete snapshot — just leave the entity out.'
				}
			);
		}
	}

	// Entity links, resolved now that both halves of the document exist. A scalar `link:`
	// could not be told apart from a passage name at the moment it was read, because the
	// `links:` block it may be naming is allowed to come after the entity that names it.
	const entityLinkSpans: EntityLinkSpan[] = [];

	for (const {link, node} of ctx.entityLinkNodes) {
		if (link.name !== undefined) {
			const named = scene.links[link.name];

			if (named) {
				link.to = named.to;

				if (named.if !== undefined) {
					link.if = named.if;
				}
			} else {
				// Named nothing in this scene, so it was a passage name all along.
				link.to = link.name;
				delete link.name;
			}
		}

		if (link.to !== undefined) {
			entityLinkSpans.push({...spanOf(ctx, node), to: link.to});
		}
	}

	const linkSpans: Record<string, SceneSpan> = {};

	for (const [name, node] of ctx.linkTargetNodes) {
		if (scene.links[name]) {
			linkSpans[name] = spanOf(ctx, node);
		}
	}

	const linkIfSpans: Record<string, SceneSpan> = {};

	for (const [name, node] of ctx.linkIfNodes) {
		if (scene.links[name]) {
			linkIfSpans[name] = spanOf(ctx, node);
		}
	}

	return {
		beatSpans: ctx.beatNodes.map(node => spanOf(ctx, node)),
		conditionSpans: ctx.conditionNodes.map(({if: cond, node, what}) => ({
			...spanOf(ctx, node),
			if: cond,
			what
		})),
		entityLinkSpans,
		errors: ctx.errors,
		linkIfSpans,
		linkSpans,
		scene
	};
}
