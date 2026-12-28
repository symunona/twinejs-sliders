/**
 * The story's cover (`sliders.cover`), up while the art loads.
 *
 * The publisher writes it into the page (`src/util/story-cover.ts` in the editor), so it
 * is usually painted before this script runs. All that is left to do here is take it down:
 * when the story is ready, except that
 *
 * - a cover which WAS seen stays `MIN_SHOWN_MS`, or a story with its art in the cache
 *   would open on a flash of it;
 * - one still decoding gets `PAINT_GRACE_MS` from the player's START. Only a story that is
 *   ready at once (the editor's Play) can notice; after a real download it is long over.
 */

/** Shortest a painted cover stays, counted from its paint. */
export const MIN_SHOWN_MS = 900;
/** Longest a ready story waits for its cover to paint, counted from the player's start. */
export const PAINT_GRACE_MS = 500;
/** Same as the transition in `sliders.css`. */
export const FADE_MS = 350;

/** The one taken down, for the next visit to the start screen, and its fade. */
let taken: HTMLElement | undefined;
let fade: number | undefined;

function coverElement(): HTMLElement | null {
	return document.querySelector<HTMLElement>('.sliders-cover');
}

/** A cover is in the page. Its fade is the way in, so the opening scene needs no other. */
export function coverUp(): boolean {
	return coverElement() !== null;
}

/** When it was painted, by `performance.now()`. Its `onload` writes it. */
function paintedAt(cover: HTMLElement): number | undefined {
	const at = Number(cover.dataset.at);

	return cover.dataset.at && Number.isFinite(at) ? at : undefined;
}

function pause(ms: number): Promise<void> {
	return new Promise(resolve => window.setTimeout(resolve, ms));
}

/**
 * Settles once the cover may go: up long enough, or not painted within the grace.
 * `started` is when the player began, by `performance.now()`.
 */
export async function coverShown(started: number): Promise<void> {
	const cover = coverElement();

	if (!cover) {
		return;
	}

	const grace = started + PAINT_GRACE_MS - performance.now();
	const image = cover.querySelector('img');

	if (paintedAt(cover) === undefined && image && grace > 0) {
		await Promise.race([
			pause(grace),
			new Promise(resolve => {
				image.addEventListener('load', resolve);
				image.addEventListener('error', resolve);
			})
		]);
	}

	const at = paintedAt(cover);

	if (at === undefined) {
		return;
	}

	const left = Math.min(MIN_SHOWN_MS, at + MIN_SHOWN_MS - performance.now());

	if (left > 0) {
		await pause(left);
	}
}

/** Fades it off the opening scene. One that never painted just goes. */
export function removeCover(): void {
	const cover = coverElement();

	if (!cover) {
		return;
	}

	if (paintedAt(cover) !== undefined) {
		taken = cover;
	}

	if (
		paintedAt(cover) === undefined ||
		window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
	) {
		cover.remove();
		return;
	}

	cover.classList.add('sliders-cover--out');
	fade = window.setTimeout(() => cover.remove(), FADE_MS);
}

/** Up again, the same element: nothing to download, already painted. First, as published. */
export function restoreCover(): void {
	if (!taken) {
		return;
	}

	window.clearTimeout(fade);
	taken.classList.remove('sliders-cover--out');
	document.body.prepend(taken);
}
