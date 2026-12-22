/**
 * The story's cover: one picture, shown full-bleed while the player loads.
 *
 * A Chapbook variable, `sliders.cover: 'dock-night'`, for the reasons `story-bubble.ts`
 * gives. Read by the publisher, the asset scanner, the linter and the editor dialog, and
 * never by the player: by the time it could run a vars section the cover has to be on
 * screen already, so publishing writes it into the page (`src/util/story-cover.ts`).
 */

import {scanVarsLines, splitVarsSection} from './vars-section';

export const STORY_COVER_VAR = 'sliders.cover';

export interface CoverRef {
	/** Asset name, unquoted. */
	name: string;
	/** 1-indexed line within the passage. */
	line: number;
}

/** The cover one passage's vars section names. */
export function passageCover(text: string): CoverRef | undefined {
	const split = splitVarsSection(text);

	if (!split) {
		return undefined;
	}

	let found: CoverRef | undefined;

	for (const {line, name, value} of scanVarsLines(split.vars).declarations) {
		if (name !== STORY_COVER_VAR) {
			continue;
		}

		const raw = value.trim();
		const asset = (/^(['"])(.*)\1$/.exec(raw)?.[2] ?? raw).trim();

		// Last line wins, as in the player. An empty one takes the cover back.
		found = asset === '' ? undefined : {line, name: asset};
	}

	return found;
}

/** The story's cover. Two passages naming one: the last, as for every story default. */
export function storyCover(passages: {text: string}[]): string | undefined {
	let found: string | undefined;

	for (const passage of passages) {
		found = passageCover(passage.text)?.name ?? found;
	}

	return found;
}
