/**
 * The mirror of `sole-way-out.ts`, for Left at the bottom of the trail.
 *
 * The trail is empty when the reader did not WALK here: "Test from here" opens on the
 * passage under test. If exactly one passage links to it there is no question what "back"
 * means, so Left goes there. Two or more ways in: no answer, and the key does nothing.
 *
 * The story's own start passage has nothing behind it, even when a last page links round
 * to it ("Play again"): back from the title would otherwise open the ending.
 */

import {linksOf} from '@sliders/story-map';
import {matchPassageName} from '@sliders/scene-types';
import {passages, passageWithId, startPassage} from '../story';

/** The real start passage, also when a test play opened elsewhere (`story-start-vars.ts`). */
function frontDoor(): string | undefined {
	const pid = Number.parseInt(
		document
			.querySelector('tw-storydata')
			?.getAttribute('data-sliders-story-start') ?? '',
		10
	);

	return (Number.isFinite(pid) ? passageWithId(pid) : startPassage())?.name;
}

export function soleWayIn(passage: string | undefined): string | undefined {
	if (passage === undefined || passage === frontDoor()) {
		return undefined;
	}

	const all = passages().filter(p => p.name !== undefined);
	const names = all.map(p => p.name!);
	const from = all.filter(
		p =>
			p.name !== passage &&
			linksOf({id: p.name!, name: p.name!, tags: [], text: p.source}).some(
				target => matchPassageName(names, target) === passage
			)
	);

	return from.length === 1 ? from[0].name : undefined;
}
