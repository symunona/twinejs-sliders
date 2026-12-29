/**
 * Where the place in the story is kept.
 *
 * A reader's: localStorage, under Chapbook's own key. A test play's: this tab only, and per
 * passage it was started at. So a reload can go on, a new test starts fresh, and the author's
 * tests never replace the place of their own play of the same story.
 */

import {ifid, name, startPassage, testPlay} from '../story/story';

export interface SaveSlot {
	key: string;
	/** Asked for each time: reading it throws where the browser blocks storage. */
	storage: () => Storage;
}

export function saveSlot(): SaveSlot {
	const story = `${name()}-${ifid()}`;

	return testPlay()
		? {
				key: `chapbook-test-${story}-${startPassage()?.name}`,
				storage: () => window.sessionStorage
		  }
		: {key: `chapbook-${story}`, storage: () => window.localStorage};
}
