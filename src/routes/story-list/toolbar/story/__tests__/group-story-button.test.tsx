import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {testSyncContext} from '../../../../../store/persistence/server/test-fixtures';
import {ServerSyncContext} from '../../../../../store/persistence/server';
import type {StoryIndexEntry} from '../../../../../store/persistence/server/server.types';
import {Story, useStoriesContext} from '../../../../../store/stories';
import {
	FakeStateProvider,
	fakeStory,
	StoryInspector
} from '../../../../../test-util';
import {GroupStoryButton} from '../group-story-button';

const First: React.FC = () => (
	<GroupStoryButton story={useStoriesContext().stories[0]} />
);

describe('<GroupStoryButton>', () => {
	function renderComponent(group?: string, others: Partial<Story>[] = []) {
		return render(
			<ServerSyncContext.Provider
				value={testSyncContext({
					index: [{group: 'On Server', id: 'x'} as StoryIndexEntry]
				})}
			>
				<FakeStateProvider
					stories={[
						{...fakeStory(), group},
						...others.map(props => ({...fakeStory(), ...props}))
					]}
				>
					<First />
					<StoryInspector />
				</FakeStateProvider>
			</ServerSyncContext.Provider>
		);
	}

	const open = () =>
		fireEvent.click(screen.getByText('routes.storyList.toolbar.group.button'));
	const group = () => screen.getByTestId('story-inspector-default').dataset.group;

	it('is disabled without a story', () => {
		render(
			<FakeStateProvider>
				<GroupStoryButton />
			</FakeStateProvider>
		);
		expect(screen.getByRole('button')).toBeDisabled();
	});

	it('sets a new group, trimmed', () => {
		renderComponent();
		open();
		fireEvent.change(screen.getByRole('textbox'), {target: {value: ' Robots '}});
		fireEvent.click(screen.getByText('common.ok'));
		expect(group()).toBe('Robots');
	});

	it('offers the groups in use, here and on the server', () => {
		renderComponent('A', [{group: 'B'}]);
		open();
		expect(
			screen.getAllByRole('checkbox').map(button => button.textContent)
		).toEqual(['A', 'B', 'On Server']);
		fireEvent.click(screen.getByRole('checkbox', {name: 'On Server'}));
		expect(group()).toBe('On Server');
	});

	it('saves what was typed on Enter, not the first group in the list', () => {
		renderComponent('A', [{group: 'B'}]);
		open();
		expect(document.querySelector('form')).toBeNull();
		fireEvent.change(screen.getByRole('textbox'), {target: {value: 'New'}});
		fireEvent.keyDown(screen.getByRole('textbox'), {key: 'Enter'});
		expect(group()).toBe('New');
	});

	it('clears the group', () => {
		renderComponent('A');
		open();
		expect(screen.getByRole('textbox')).toHaveValue('A');
		fireEvent.click(screen.getByText('routes.storyList.toolbar.group.clear'));
		expect(group()).toBe('');
	});

	it('is accessible', async () => {
		const {container} = renderComponent('A');

		open();
		expect(await axe(container)).toHaveNoViolations();
	});
});
