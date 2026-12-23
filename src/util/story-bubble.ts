/**
 * The story's speech bubble defaults, read out of and written into its vars sections.
 *
 * The player reads them with Chapbook's `get` and needs nothing else; the editor has no
 * state machine to ask, so it reads the passages the way a reader's Chapbook would — the
 * `name: value` lines above a `--` line. Same names either way
 * (`@sliders/scene-schema`'s `storyBubbleVar`), so the dialog, the preview and the player
 * cannot drift.
 *
 * Deliberately NOT in `@sliders/scene-schema`: scanning whole passages is exactly the job
 * `validate-vars.ts` explains does not belong to the one-block parser.
 */

import {
	STORY_BUBBLE_KEYS,
	VARS_SEPARATOR,
	isVarsSeparator,
	scanVarsLines,
	splitVarsSection,
	storyBubbleStyle,
	storyBubbleVar
} from '@sliders/scene-schema';
import {BubbleStyle} from '@sliders/scene-types';

export interface VarsPassage {
	name: string;
	text: string;
}

/**
 * Every variable the story sets in a vars section, last write winning.
 *
 * Passage ORDER is the only ordering there is here — the editor cannot know which passage
 * a reader reaches first — so a story that sets the same default twice gets whichever the
 * list happens to end with. The dialog only ever writes one passage, so that is a story
 * somebody hand-edited, and the preview being one of the two answers is better than it
 * showing neither.
 */
export function scanVars(passages: VarsPassage[]): Record<string, string> {
	const out: Record<string, string> = {};

	for (const passage of passages) {
		const split = splitVarsSection(passage.text);

		if (!split) {
			continue;
		}

		// The RUNTIME rule, not the editor heuristic: this reads what the player will
		// actually have set, and the two do not agree on every line (the player takes any
		// text before the first colon as a name). Reading the story with the stricter rule
		// would show a default the reader never gets.
		for (const {name, value} of scanVarsLines(split.vars).declarations) {
			out[name] = value;
		}
	}

	return out;
}

/**
 * A vars value as the player would see it, near enough for a default.
 *
 * Chapbook values are expressions, and evaluating them is the player's job — but a bubble
 * default is a literal in every story that has one, so a quoted string, a number and a
 * boolean are all that is understood. Anything else comes back as the raw text, which is
 * what an unquoted `font: Bangers` is and what the author meant by it.
 */
export function varValue(raw: string | undefined): string | number | undefined {
	if (raw === undefined) {
		return undefined;
	}

	const text = raw.trim();

	if (text === '') {
		return undefined;
	}

	const quoted = /^(['"])(.*)\1$/.exec(text);

	if (quoted) {
		return quoted[2];
	}

	const number = Number(text);

	return Number.isFinite(number) ? number : text;
}

/** What every line in this story looks like before a scene, character or beat speaks up. */
export function storyBubbleDefaults(
	passages: VarsPassage[]
): BubbleStyle | undefined {
	const vars = scanVars(passages);

	return storyBubbleStyle(name => varValue(vars[name])) as
		| BubbleStyle
		| undefined;
}

/**
 * Rewrite one passage's vars section so it states exactly this style.
 *
 * Only the `sliders.bubble.*` lines are touched: every other variable keeps its place and
 * its spelling, because this passage is the author's and the dialog is a guest in it. A
 * key the style does not carry has its line REMOVED rather than written empty — an absent
 * variable is how "no default" is spelled, and `sliders.bubble.font: ''` would set the
 * font to nothing.
 */
export function writeStoryBubbleVars(
	text: string,
	style: BubbleStyle | undefined
): string {
	const written = STORY_BUBBLE_KEYS.flatMap(key => {
		const value = style?.[key as keyof BubbleStyle];

		if (value === undefined || value === '') {
			return [];
		}

		return [
			`${storyBubbleVar(key)}: ${
				typeof value === 'number' ? value : JSON.stringify(value)
			}`
		];
	});

	return replaceVarsLines(
		text,
		new Set(STORY_BUBBLE_KEYS.map(storyBubbleVar)),
		written
	);
}

/**
 * What the first passage of a brand-new story starts with: bubbles that are simply there
 * (`enter: appear`). Written into the story, not made the player's default: stories that
 * already exist say nothing and must keep playing with the fade and glide.
 *
 * Sliders only. Any other format would print the line to the reader.
 */
export function newStoryText(storyFormat: string): string {
	return storyFormat.toLowerCase() === 'sliders'
		? writeStoryBubbleVars('', {enter: 'appear'})
		: '';
}

/** Nothing in this passage but, at most, the story's bubble defaults. */
export function isBlankButBubbleVars(text: string): boolean {
	return (
		text.trim() === '' || writeStoryBubbleVars(text, undefined).trim() === ''
	);
}

/**
 * Swap the vars lines that set `managed` names for `written`, leaving the rest alone.
 * Creates the section when there is none, drops it when nothing is left in it.
 */
export function replaceVarsLines(
	text: string,
	managed: ReadonlySet<string>,
	written: string[]
): string {
	const lines = text.split(/\r?\n/);
	const end = lines.findIndex(isVarsSeparator);
	const hasSection = end >= 0;
	const head = hasSection ? lines.slice(0, end) : [];
	const body = hasSection ? lines.slice(end + 1) : lines;
	// Which lines are MINE to rewrite is the same question the player answers when it reads
	// them, so it is asked the same way.
	const mine = new Set(
		scanVarsLines(head.join('\n'))
			.declarations.filter(declaration => managed.has(declaration.name))
			.map(declaration => declaration.line)
	);
	const kept = head.filter((_line, index) => !mine.has(index + 1));
	const vars = [...kept, ...written].filter(
		(line, index, all) => line.trim() !== '' || index < all.length - 1
	);

	if (vars.length === 0) {
		// Nothing left to declare: the separator goes too, or the passage opens with a bare
		// `--` that reads as a broken vars section.
		return body.join('\n').replace(/^\n+/, '');
	}

	return [...vars, VARS_SEPARATOR, ...body].join('\n');
}

/**
 * The bubble keys a beat can hand up to the story as its look. Style only: `w`/`h` are
 * the size of ONE bubble, `at`/`tail`/`place` where it hangs, and a story-wide default
 * that parked every line in that spot would be unusable.
 */
export const BEAT_DEFAULT_KEYS = [
	'as',
	'anchor',
	'sizing',
	'align',
	'valign',
	'enter',
	'enterDur',
	'leave',
	'leaveDur',
	'bg',
	'accent',
	'color',
	'font',
	'size'
] as const;

/** What "make this beat's style the story's" would hand up. Undefined when nothing. */
export function beatStyleForDefaults(
	style: BubbleStyle | undefined
): BubbleStyle | undefined {
	const out: Record<string, unknown> = {};

	for (const key of BEAT_DEFAULT_KEYS) {
		const value = style?.[key];

		if (value !== undefined && value !== '') {
			out[key] = value;
		}
	}

	return Object.keys(out).length > 0 ? (out as BubbleStyle) : undefined;
}

/**
 * The story's defaults with a beat's style laid over them, key by key.
 *
 * A key the beat does not state keeps the story's value: the author asked to make what
 * THIS beat says the default, not to forget everything it is silent about.
 */
export function withBeatStyleDefaults(
	current: BubbleStyle | undefined,
	style: BubbleStyle | undefined
): BubbleStyle {
	return {...current, ...beatStyleForDefaults(style)};
}
