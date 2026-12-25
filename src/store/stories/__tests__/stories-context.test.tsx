import {act, render} from '@testing-library/react';
import * as React from 'react';
import {fakePassage, fakeStory} from '../../../test-util';
import {savePassage, saveStory, doUpdateTransaction} from '../../persistence/local-storage/stories';
import {StoriesContextProvider, useStoriesContext} from '../stories-context';
import type {StoriesContextProps} from '../stories.types';

const mockReportError = jest.fn();

jest.mock('../../use-store-error-reporter', () => ({
	useStoreErrorReporter: () => ({reportError: mockReportError})
}));

describe('a story deleted in another tab', () => {
	let context: StoriesContextProps;
	const Probe = () => {
		context = useStoriesContext();

		return null;
	};
	const story = fakeStory(2);
	const key = `twine-stories-${story.id}`;

	beforeEach(() => {
		mockReportError.mockReset();
		window.localStorage.clear();
		doUpdateTransaction(transaction => {
			saveStory(transaction, story);
			story.passages.forEach(passage => savePassage(transaction, passage));
		});
		render(
			<StoriesContextProvider>
				<Probe />
			</StoriesContextProvider>
		);
		act(() => context.dispatch({state: [story], type: 'init'}));
	});

	const storageEvent = (newValue: string | null) =>
		act(() => {
			window.dispatchEvent(new StorageEvent('storage', {key, newValue}));
		});
	const deletedElsewhere = () => {
		// What the other tab does to storage. This one has not heard yet.
		window.localStorage.setItem('twine-stories', '');
		window.localStorage.setItem('twine-passages', '');
		window.localStorage.removeItem(key);
	};

	it('goes here too, and a late change does not write it back', () => {
		deletedElsewhere();
		storageEvent(null);
		expect(context.stories).toEqual([]);
		act(() =>
			context.dispatch({
				props: {sync: false},
				storyId: story.id,
				type: 'updateStory'
			})
		);
		expect(window.localStorage.getItem(key)).toBeNull();
		expect(window.localStorage.getItem('twine-stories')).toBe('');
		expect(mockReportError).not.toHaveBeenCalled();
	});

	it('stays when it was only saved, or was written again since', () => {
		storageEvent('{}');
		storageEvent(null);
		expect(context.stories).toHaveLength(1);
	});

	it('leaves no passages behind that only the other tab knew', () => {
		const extra = {...fakePassage(), story: story.id};
		const foreign = {...fakePassage(), story: 'another'};

		doUpdateTransaction(transaction => {
			savePassage(transaction, extra);
			savePassage(transaction, foreign);
		});
		act(() => context.dispatch({storyId: story.id, type: 'deleteStory'}));
		expect(window.localStorage.getItem('twine-passages')).toBe(foreign.id);
		expect(
			window.localStorage.getItem(`twine-passages-${extra.id}`)
		).toBeNull();
	});
});
