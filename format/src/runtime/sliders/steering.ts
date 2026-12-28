/**
 * Forward and back, as the reader means them: a beat first, then the page. One pair of
 * steps for the arrow keys (`keyboard.ts`) and the on-screen buttons (`controls.ts`).
 */

import {
	canStepBackPassage,
	currentPassage,
	stepBackPassage,
	stepBackTo
} from './history';
import {soleWayIn} from './sole-way-in';

/**
 * What this file needs of a stage. `<sliders-stage>` implements it.
 *
 * A shape rather than the class, and checked at runtime, because "is there a scene here
 * that can be steered" and "is this an instance of that class" are not the same question.
 * A `<sliders-stage>` whose custom element never upgraded — an old browser, a script that
 * failed to load — is still in the DOM and answers `undefined` here, so the keys fall
 * through to the links under it instead of calling methods that do not exist.
 */
interface Steerable {
	canAdvance(): boolean;
	advance(): void;
	/** Is there a line behind the one on screen? */
	canStepBack(): boolean;
	stepBack(): boolean;
	/** Would `goOn()` go? */
	canGoOn(): boolean;
	/** Take the scene's one way out, drawn as a link or not. `false` = it has no such way. */
	goOn(): boolean;
}

/**
 * Everything the reader can walk to, in reading order.
 *
 * Bubble links come first because they are inside the stage element, then clickable
 * entities, then the list under the stage — document order does that for free, and it is
 * also the order the eye reads them in.
 */
const LINKS = [
	'a.link',
	'a.sliders-link',
	'passage-link',
	'[data-sliders-link]'
].join(',');

/** The passage body, or the whole document for a story whose chrome differs. */
export function readingRoot(): ParentNode {
	return document.querySelector('article') ?? document.body;
}

/**
 * The stage the reader is in front of.
 *
 * The LAST one in the passage, because several `[scene]` blocks in one passage play top to
 * bottom and the last to mount is the one still running. A passage with no scene at all
 * gets `undefined`, and every key falls through to the link half of this file.
 */
function activeStage(): Steerable | undefined {
	const stages = readingRoot().querySelectorAll('sliders-stage');
	const last = stages[stages.length - 1] as Partial<Steerable> | undefined;

	return typeof last?.canAdvance === 'function' &&
		typeof last.advance === 'function' &&
		typeof last.stepBack === 'function' &&
		typeof last.goOn === 'function'
		? (last as Steerable)
		: undefined;
}

/**
 * The ways out that are offered RIGHT NOW.
 *
 * A held link list is not one of them. `<sliders-stage>` hides that list until the beats
 * are done precisely so the choices do not answer the question early, and a keyboard that
 * could tab into the hidden list would hand the reader the same spoiler the stylesheet is
 * busy withholding.
 */
export function links(): HTMLElement[] {
	return [...readingRoot().querySelectorAll<HTMLElement>(LINKS)].filter(
		el => !el.closest('[data-pending], [hidden]')
	);
}

/**
 * Take the only way out, if there is exactly one.
 *
 * The stage is asked first, because a way out need not be a link in the DOM: a slide deck
 * writes `linkList: {show: never}` and turns the page on a click anywhere. Counting links
 * alone left Right dead on every such slide.
 */
export function followOnly(): boolean {
	if (activeStage()?.goOn()) {
		return true;
	}

	const list = links();

	if (list.length !== 1) {
		return false;
	}

	list[0].click();
	return true;
}

/** Out of the passage, backwards: down the trail, else through the only way in. */
function leaveBackwards(): boolean {
	if (stepBackPassage()) {
		return true;
	}

	const before = soleWayIn(currentPassage());

	if (before === undefined) {
		return false;
	}

	stepBackTo(before);
	return true;
}

/** Right, and the Forward button. `false` = nothing there, or a choice to make first. */
export function stepForward(): boolean {
	const stage = activeStage();

	// A beat first, always: a step past the last line is what turns the page, and a
	// scene whose only exit is a single link should not skip its own ending.
	if (stage?.canAdvance()) {
		stage.advance();
		return true;
	}

	return followOnly();
}

export function canStepForward(): boolean {
	const stage = activeStage();

	return Boolean(
		stage?.canAdvance() || stage?.canGoOn() || links().length === 1
	);
}

/**
 * Left, and the Back button. The stage answers `false` at its own first beat, which is
 * exactly when back stops meaning "one line" and starts meaning "one passage".
 */
export function stepBackward(): boolean {
	return Boolean(activeStage()?.stepBack()) || leaveBackwards();
}

export function canStepBackward(): boolean {
	return Boolean(
		activeStage()?.canStepBack() ||
			canStepBackPassage() ||
			soleWayIn(currentPassage()) !== undefined
	);
}
