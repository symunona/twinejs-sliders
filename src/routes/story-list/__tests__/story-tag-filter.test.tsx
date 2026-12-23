import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {fakePrefs, FakeStateProvider, PrefInspector} from '../../../test-util';
import {StoryTagFilter} from '../story-tag-filter';

describe('<StoryTagFilter>', () => {
	function renderComponent(tagLists: string[][], filter: string[] = []) {
		return render(
			<FakeStateProvider prefs={fakePrefs({storyListTagFilter: filter})}>
				<StoryTagFilter tagLists={tagLists} />
				<PrefInspector name="storyListTagFilter" />
			</FakeStateProvider>
		);
	}

	const filter = () =>
		JSON.parse(
			screen.getByTestId('pref-inspector-storyListTagFilter').textContent!
		);

	it('draws nothing when no story has a tag', () => {
		renderComponent([[], []]);
		expect(screen.queryByTestId('story-tag-filter')).toBeNull();
	});

	it('toggles a tag, and clears', () => {
		renderComponent([['a'], ['b']]);
		fireEvent.click(screen.getByRole('button', {name: /^a/}));
		expect(filter()).toEqual(['a']);
		expect(screen.getByRole('button', {name: /^a/})).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		fireEvent.click(screen.getByText('routes.storyList.tagFilter.clear'));
		expect(filter()).toEqual([]);
	});

	it('gives many versions one button', () => {
		renderComponent(
			Array.from({length: 30}, (_, index) => ['gslides', `ver:${index}`])
		);
		expect(screen.getAllByRole('button')).toHaveLength(2);
		fireEvent.click(screen.getByRole('button', {name: 'ver'}));
		fireEvent.click(screen.getByRole('checkbox', {name: 'ver:7 (1)'}));
		expect(filter()).toEqual(['ver:7']);
	});

	it('folds plain tags past the first dozen', () => {
		renderComponent([Array.from({length: 40}, (_, index) => `t${index}`)]);
		expect(screen.getAllByRole('button')).toHaveLength(13);
	});

	it('is accessible', async () => {
		const {container} = renderComponent([['a', 'ver:1']], ['a']);

		expect(await axe(container)).toHaveNoViolations();
	});
});
