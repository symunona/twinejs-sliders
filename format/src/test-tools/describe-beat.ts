/**
 * A beat in a few plain words: who says what, what moves, how it ends.
 *
 * Read off the two stages around the beat, not off the YAML: "appears" is what an author
 * sees, `opacity: 1` is only how it was written.
 */

import {parseLinkText, parseMarkup, type MarkupNode} from '@sliders/render-dom';
import type {BeatTiming, TimelineBeat} from '@sliders/scene-core';
import {beatParts} from '@sliders/scene-types';
import type {Beat, MusicSpec, Stage, StageEntity} from '@sliders/scene-types';

export interface BeatSummary {
	/** The words, without their markup. No `who`: narration. */
	says: {text: string; who?: string}[];
	/** What changes, one entry per thing that happens. */
	does: string[];
	/** How long it moves and what ends it: `1.5s`, `2s, click`. */
	time: string;
}

const NAME_LENGTH = 24;

function words(nodes: MarkupNode[]): string {
	return nodes
		.map(node =>
			node.kind === 'text'
				? node.value
				: node.kind === 'link'
				? node.name
				: words(node.children)
		)
		.join('');
}

export function plainWords(text: string): string {
	return words(parseMarkup(parseLinkText(text))).replace(/\s+/g, ' ').trim();
}

export function seconds(value: number): string {
	return `${Math.round(value * 100) / 100}s`;
}

function nameOf(entity: StageEntity): string {
	const said = plainWords(entity.text?.say ?? '');

	if (!said) {
		return entity.id;
	}

	return said.length > NAME_LENGTH
		? `“${said.slice(0, NAME_LENGTH).trim()}…”`
		: `“${said}”`;
}

/** `was` to `is`, through nothing at one end. */
function change(
	was: number,
	is: number,
	say: {from: string; to: string; up: string; down: string}
): string | undefined {
	if (was === is) {
		return undefined;
	}

	return was === 0 ? say.from : is === 0 ? say.to : is > was ? say.up : say.down;
}

/** Keys with words of their own. Any other key that changed is named as it is written. */
const WORDED = new Set(['at', 'flip', 'motion', 'opacity', 'pose', 'rot', 'scale', 'steps']);
/** Follow from another key, or mean nothing on their own. */
const SILENT = new Set(['id', 'kind', 'poseLoop', 'ref']);

function verbs(was: StageEntity, is: StageEntity, spin = 0): string[] {
	const same = (key: keyof StageEntity) =>
		JSON.stringify(was[key]) === JSON.stringify(is[key]);
	const out = [
		change(was.opacity ?? 1, is.opacity ?? 1, {
			down: 'fades down',
			from: 'appears',
			to: 'disappears',
			up: 'fades up'
		}),
		same('at') ? undefined : 'moves',
		change(was.scale ?? 1, is.scale ?? 1, {
			down: 'shrinks',
			from: 'grows in',
			to: 'shrinks away',
			up: 'grows'
		}),
		same('rot') ? undefined : 'turns',
		spin ? `spins ${spin}×` : undefined,
		same('flip') ? undefined : 'flips',
		same('steps') && same('pose')
			? undefined
			: is.steps
			? `plays ${is.steps.length} poses`
			: `pose ${is.pose ?? 'idle'}`,
		same('motion')
			? undefined
			: is.motion
			? `motion ${is.motion.id}`
			: 'motion stops'
	];
	const keys = new Set([...Object.keys(was), ...Object.keys(is)]);

	for (const key of keys) {
		if (!WORDED.has(key) && !SILENT.has(key) && !same(key as keyof StageEntity)) {
			out.push(key);
		}
	}

	return out.filter((verb): verb is string => verb !== undefined);
}

function musicWords(spec: MusicSpec | null): string {
	return spec
		? Object.entries(spec.tracks)
				.map(([key, track]) =>
					track === null ? `${key} stops` : track.id ?? key
				)
				.join(', ')
		: 'stops';
}

function endWords(timing: BeatTiming): string {
	switch (timing.advance) {
		case 'reader':
			return timing.animSec > 0 ? `${seconds(timing.animSec)}, click` : 'click';
		case 'auto':
			return `auto ${seconds(timing.holdSec ?? 0)}`;
		default:
			return seconds(timing.holdSec ?? 0);
	}
}

export function describeBeat(
	beat: Beat,
	before: Stage,
	after: Stage,
	timing: BeatTiming
): BeatSummary {
	const does: string[] = [];
	// Several props doing the same thing at once are one thing that happens.
	const groups = new Map<string, string[]>();
	// A spin leaves no trace in the stages.
	const spins = new Map(beatParts(beat).map(({spin, who}) => [who, spin]));

	for (const [id, is] of Object.entries(after.entities)) {
		const was = before.entities[id];
		const what = was ? verbs(was, is, spins.get(id)) : [];

		if (what.length === 0) {
			continue;
		}

		const length = Math.max(
			0,
			...timing.tracks
				.filter(track => track.entityId === id)
				.map(track => track.duration)
		);
		// Only what takes less time than the beat says how long: the beat's own is in `time`.
		const own = length < timing.animSec ? ` (${seconds(length)})` : '';
		const key = `${what.join(', ')}${own}`;

		groups.set(key, [...(groups.get(key) ?? []), nameOf(is)]);
	}

	for (const [what, names] of groups) {
		does.push(`${names.join(', ')}: ${what}`);
	}

	if (beat.bg !== undefined) {
		does.push(beat.bg ? `backdrop ${beat.bg}` : 'backdrop goes');
	}

	if (beat.kind === 'fx') {
		does.push(`fx ${beat.fx.id}`);
	}

	if (beat.sfx) {
		does.push(`♪ ${beat.sfx.id}`);
	}

	if (beat.music !== undefined) {
		does.push(`♫ ${musicWords(beat.music)}`);
	}

	if (beat.kind === 'mark') {
		does.push(`mark ${beat.name}`);
	}

	if (beat.kind === 'wait') {
		does.push(beat.click ? 'waits for a click' : 'waits');
	}

	return {
		does,
		says: timing.lines
			.map(line => ({text: plainWords(line.text), who: line.who}))
			.filter(line => line.text !== ''),
		time: endWords(timing)
	};
}

/**
 * How long each track that sounds just before beat `index` has been playing by then, in
 * seconds. Waits for a click count as no time: nobody knows how long a reader looks.
 *
 * `timeline`: `sceneTimeline(…, {readerSec: 0})`.
 */
export function musicElapsed(
	states: Stage[],
	timeline: TimelineBeat[],
	index: number
): Record<string, number> {
	const out: Record<string, number> = {};

	for (const [key, track] of Object.entries(states[index]?.music ?? {})) {
		let since = index;

		while (since > 0) {
			const earlier = states[since - 1].music?.[key];

			if (earlier?.id !== track.id || earlier.take !== track.take) {
				break;
			}

			since--;
		}

		// State `since` came from beat `since - 1`, and its music started with that beat.
		out[key] =
			(timeline[index]?.start ?? 0) - (timeline[Math.max(0, since - 1)]?.start ?? 0);
	}

	return out;
}
