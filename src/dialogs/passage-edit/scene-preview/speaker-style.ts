/** What a new line of a speaker starts out looking like: their last one. */

import {beatLines, type Beat, type BubbleStyle} from '@sliders/scene-types';

/**
 * The style of `who`'s nearest line before `beats[at]`, else the nearest after. `box` is
 * the narrator. A tail aimed at a stage point stays behind: it was aimed for that line.
 */
export function speakerStyle(
	beats: Beat[],
	at: number,
	who: string
): BubbleStyle | undefined {
	const order = [
		...beats.slice(0, at).reverse(),
		...beats.slice(at)
	];

	for (const beat of order) {
		const line = beatLines(beat).find(
			candidate => (candidate.who ?? 'box') === who && candidate.text.trim() !== ''
		);

		if (line) {
			const {tail, ...style} = line.style ?? {};

			return {...style, ...(typeof tail === 'string' ? {tail} : {})};
		}
	}

	return undefined;
}

/** Everybody with a line in the scene, in order of first line. The narrator is not one. */
export function speakersOf(beats: Beat[]): string[] {
	const out = new Set<string>();

	for (const beat of beats) {
		for (const line of beatLines(beat)) {
			if (line.who && line.who !== 'box' && line.text.trim() !== '') {
				out.add(line.who);
			}
		}
	}

	return [...out];
}
