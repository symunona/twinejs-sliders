/** Keyword search of the library: name, tags and group. In the browser only. */

import {groupName} from './story-group';

/** Lower case, no accents: `Émile` and `emile` are the same word. */
function fold(text: string): string {
	return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export interface SearchableStory {
	group?: string | null;
	name: string;
	tags?: string[] | null;
}

/**
 * Does a story match what was typed? Every word has to be somewhere in it, in any order.
 * Nothing typed = everything matches.
 */
export function storySearch(query: string): (story: SearchableStory) => boolean {
	const words = fold(query).split(/\s+/).filter(Boolean);

	return ({group, name, tags}) => {
		if (words.length === 0) {
			return true;
		}

		// Newlines, so no word matches across two fields.
		const text = fold([name, groupName(group), ...(tags ?? [])].join('\n'));

		return words.every(word => text.includes(word));
	};
}
