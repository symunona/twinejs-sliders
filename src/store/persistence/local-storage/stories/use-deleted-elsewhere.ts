import * as React from 'react';
import type {StoriesDispatch} from '../../../stories';
import {isElectronRenderer} from '../../../../util/is-electron';

const STORY_KEY = /^twine-stories-(.+)$/;

/** The story a storage event says another tab has deleted, if it says that. */
export function storyDeletedElsewhere(event: StorageEvent) {
	const id = event.key && STORY_KEY.exec(event.key)?.[1];

	// The event is late by nature: the story may have been written again since.
	return id &&
		event.newValue === null &&
		window.localStorage.getItem(event.key!) === null
		? id
		: undefined;
}

/**
 * Drops a story another tab of this browser has deleted.
 *
 * Every tab keeps the whole library in memory and writes a story back in full when
 * anything about it changes. So a tab that still held a deleted story put it back into
 * local storage the next time it touched it--turning its sync off because the server copy
 * was gone was enough--and the story could not be got rid of.
 */
export function useDeletedElsewhere(dispatch: StoriesDispatch) {
	React.useEffect(() => {
		if (isElectronRenderer()) {
			return;
		}

		function handleStorage(event: StorageEvent) {
			const id = storyDeletedElsewhere(event);

			if (!id) {
				return;
			}

			dispatch((innerDispatch, getState) => {
				if (getState().some(story => story.id === id)) {
					innerDispatch({storyId: id, type: 'deleteStory'});
				}
			});
		}

		window.addEventListener('storage', handleStorage);

		return () => window.removeEventListener('storage', handleStorage);
	}, [dispatch]);
}
