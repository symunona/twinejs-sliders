/**
 * How a written value looks. Every number that reaches the text goes through here.
 *
 * Coordinates are normalized floats coming out of pointer math, so an unrounded write
 * produces `at: -0.40000000000000002` — legal YAML, unreadable diff, and it grows a digit
 * every time somebody nudges the sprite (spec 07, "Snapping and guides").
 */

import {stringify} from 'yaml';
import {
	EMIT_KEYS,
	VIDEO_KEYS,
	TEXT_KEYS,
	CROP_KEYS,
	GRADE_KEYS,
	GROUP_MEMBER_KEYS,
	LAYER_BASELINE,
	type EntityLink,
	type GradeMap,
	type GroupMember,
	type Vec2
} from '@sliders/scene-types';

const DECIMALS = 3;

/** Rounded to 3 decimals, trailing zeros stripped: `-0.4`, never `-0.400`. */
export function formatNumber(value: number): string {
	if (!Number.isFinite(value)) {
		return '0';
	}

	const rounded = Number(value.toFixed(DECIMALS));

	// `Number((-0.0001).toFixed(3))` is -0, and `String(-0)` is '0' in JS but '-0' is what
	// a naive template literal on the raw value would give. Normalize it either way.
	return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * `at: -0.4` (bare, y at the layer baseline) or `at: [x, y]`.
 *
 * Bare stays bare. A horizontal drag on `at: -0.4` that wrote `at: [-0.3, -0.85]` would
 * burn the baseline constant into every author's file — the moment LAYER_BASELINE moves,
 * or a character's height changes, those scenes are pinned to the old floor.
 */
export function formatAt(at: Vec2, baseline = LAYER_BASELINE): string {
	const x = formatNumber(at.x);

	if (formatNumber(at.y) === formatNumber(baseline)) {
		return x;
	}

	return `[${x}, ${formatNumber(at.y)}]`;
}

function isEntityLink(value: unknown): value is EntityLink {
	return (
		typeof value === 'object' &&
		value !== null &&
		('to' in (value as EntityLink) || 'name' in (value as EntityLink))
	);
}

function isPlainObject(value: unknown): value is object {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isVec2(value: unknown): value is Vec2 {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as Vec2).x === 'number' &&
		typeof (value as Vec2).y === 'number'
	);
}

/** One scalar, inline. Never a block scalar — the result has to fit inside `{…}`. */
/** `[[0.8, 2.4], ~]`, on one line. */
function formatIndent(value: unknown): string {
	return Array.isArray(value) ? `[${value.map(formatIndent).join(', ')}]` : formatScalar(value);
}

function formatScalar(value: unknown): string {
	if (value === null || value === undefined) {
		return '~';
	}

	if (typeof value === 'number') {
		return formatNumber(value);
	}

	if (typeof value === 'boolean') {
		return value ? 'true' : 'false';
	}

	if (typeof value === 'string') {
		// A multi-line string would come back from `stringify` as a `|-` block, which
		// cannot live in a flow map. Double quotes are the only inline form that survives
		// embedded newlines.
		if (/[\n\r]/.test(value)) {
			return JSON.stringify(value);
		}

		/*
		 * Every caller writes into a FLOW map -- `{say: "…", bubble: {as: yell}}` -- and
		 * `stringify` does not know that. It quotes for BLOCK context, where a comma, a
		 * brace and a bracket are all ordinary characters in a plain scalar, so it hands
		 * back `rgba(0, 0, 0, 0.6)` and `Georgia, serif` bare. Dropped into `{bg: …}` the
		 * commas split the map and the value becomes three more keys: a bubble colour of
		 * `rgba(0` and a parse error on the duplicate `0`.
		 *
		 * Reachable from the beat toolbar's colour and font controls, and from any hand
		 * edit the editor later rewrites. Quoting here rather than at each call site
		 * because flow is the only context this module is ever used in.
		 */
		if (/[,[\]{}]/.test(value)) {
			return JSON.stringify(value);
		}

		// Otherwise let yaml decide about quoting: it knows that `yes`, `1.5` and `~`
		// re-parse as non-strings and need quotes, and that `idle` does not.
		return stringify(value, {lineWidth: 0}).replace(/\n$/, '');
	}

	return stringify(value, {lineWidth: 0}).trim();
}

/**
 * The written form of one entity key's value. `at` is the only key with its own shape.
 *
 * `relative` says this entity has an `of:` parent, which moves the baseline a bare number
 * is measured against from the floor to zero. Without it a child whose y offset happened to
 * be exactly the layer baseline would be written bare and read back as zero — the sprite
 * would jump a stage-height on the next parse.
 */
export function formatValue(
	key: string,
	value: unknown,
	options: {relative?: boolean} = {}
): string {
	if (key === 'at' && isVec2(value)) {
		return formatAt(value, options.relative ? 0 : LAYER_BASELINE);
	}

	// A squeeze reads as the pair the author would type, never as a `{x, y}` map.
	if (key === 'stretch' && isVec2(value)) {
		return `[${formatScalar(value.x)}, ${formatScalar(value.y)}]`;
	}

	// A motion is its token alone unless it was timed.
	if (key === 'motion' && isPlainObject(value)) {
		const motion = value as {id?: unknown; speed?: unknown};

		return motion.speed === undefined
			? formatScalar(motion.id)
			: `{id: ${formatScalar(motion.id)}, speed: ${formatScalar(motion.speed)}}`;
	}

	// A link is written back the way it was written in: the `links:` entry it named, if it
	// named one, and otherwise the passage. The map form survives only where it carries
	// something a scalar cannot say — a condition of its own.
	if (key === 'link' && isEntityLink(value)) {
		if (value.name !== undefined) {
			return formatScalar(value.name);
		}

		if (value.if !== undefined) {
			return `{to: ${formatScalar(value.to)}, if: ${formatScalar(value.if)}}`;
		}

		return formatScalar(value.to);
	}

	// A group is a list in the model and a map by name in the text.
	if (key === 'group' && Array.isArray(value)) {
		const members = (value as GroupMember[]).map(member => {
			const parts = GROUP_MEMBER_KEYS.filter(
				name =>
					member[name] !== undefined &&
					!(name === 'ref' && member.ref === member.id)
			).map(name => `${name}: ${formatValue(name, member[name], {relative: true})}`);

			return `${formatScalar(member.id)}: {${parts.join(', ')}}`;
		});

		return `{${members.join(', ')}}`;
	}

	// Items flowed, not scalar'd: a step list (`pose: [{name: walk_1, dur: 0.1}]`) has maps
	// in it, and `stringify` would hand those back in block style.
	if (Array.isArray(value)) {
		return `[${value.map(formatFlowItem).join(', ')}]`;
	}

	// A grade is a flow map in the asset editor's slider order, whatever order the caller
	// built it in, so two writes of the same grade are the same text.
	if (key === 'grade' && isPlainObject(value)) {
		const grade = value as Record<string, unknown>;
		const parts = GRADE_KEYS.filter(name => grade[name] !== undefined).map(
			name => `${name}: ${formatScalar(grade[name])}`
		);

		if (grade.map !== undefined) {
			const stops = (grade.map as GradeMap | null)?.map(
				([at, color]) => `${formatNumber(at)}: '${color}'`
			);

			parts.unshift(`map: ${stops ? `{${stops.join(', ')}}` : '~'}`);
		}

		return `{${parts.join(', ')}}`;
	}

	// Same for an emitter, in the particle editor's order.
	if (key === 'emit' && isPlainObject(value)) {
		const emit = value as Record<string, unknown>;
		const parts = EMIT_KEYS.filter(name => emit[name] !== undefined).map(
			name => `${name}: ${formatScalar(emit[name])}`
		);

		return `{${parts.join(', ')}}`;
	}

	if (key === 'text' && isPlainObject(value)) {
		const text = value as Record<string, unknown>;
		const parts = TEXT_KEYS.filter(name => text[name] !== undefined).map(
			name => `${name}: ${name === 'indent' ? formatIndent(text[name]) : formatScalar(text[name])}`
		);

		return `{${parts.join(', ')}}`;
	}

	if (key === 'crop' && isPlainObject(value)) {
		const crop = value as Record<string, unknown>;
		const parts = CROP_KEYS.filter(name => crop[name] !== undefined).map(
			name => `${name}: ${formatScalar(crop[name])}`
		);

		return `{${parts.join(', ')}}`;
	}

	if (key === 'video' && isPlainObject(value)) {
		const video = value as Record<string, unknown>;
		const parts = VIDEO_KEYS.filter(name => video[name] !== undefined).map(
			name => `${name}: ${formatScalar(video[name])}`
		);

		return `{${parts.join(', ')}}`;
	}

	if (isPlainObject(value)) {
		return formatFlowMap(value as Record<string, unknown>);
	}

	return formatScalar(value);
}

/**
 * Any other map, as ONE flow map, nested maps and lists flowed too.
 *
 * `formatScalar` hands a map to `stringify`, which writes BLOCK style: `music: {mellow:
 * {id: x}}` came back as `mellow:\n  id: x`, and spliced after `music: ` that is a parse
 * error. Reachable from the voice tools' `patch_scene` (`music:`, `bg:` long forms) and
 * from a beat key holding a map. Keys go out in the caller's order and `undefined` leaves
 * a key out, the same rule every other writer here follows.
 */
function formatFlowMap(value: Record<string, unknown>): string {
	const parts = Object.entries(value)
		.filter(([, item]) => item !== undefined)
		.map(([key, item]) => `${formatScalar(key)}: ${formatFlowItem(item)}`);

	return `{${parts.join(', ')}}`;
}

function formatFlowItem(value: unknown): string {
	if (Array.isArray(value)) {
		return `[${value.map(formatFlowItem).join(', ')}]`;
	}

	return isPlainObject(value)
		? formatFlowMap(value as Record<string, unknown>)
		: formatScalar(value);
}
