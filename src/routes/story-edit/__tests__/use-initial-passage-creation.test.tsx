import {render, screen} from '@testing-library/react';
import * as React from 'react';
import {Story, useStoriesContext} from '../../../store/stories';
import {fakeStory, FakeStateProvider, StoryInspector} from '../../../test-util';
import {
	isBlankButBubbleVars,
	newStoryText,
	storyBubbleDefaults
} from '../../../util/story-bubble';
import {useInitialPassageCreation} from '../use-initial-passage-creation';

function TestComponent() {
	const {stories} = useStoriesContext();
	useInitialPassageCreation(stories[0], () => ({left: 20, top: 50}));
	return null;
}

describe('useInitialPassageCreation', () => {
	function renderHook(story: Story) {
		return render(
			<FakeStateProvider stories={[story]}>
				<TestComponent />
				<StoryInspector />
			</FakeStateProvider>
		);
	}

	it('creates a passage automatically if the story has none', () => {
		const story = fakeStory(0);

		renderHook(story);
		expect(screen.getByTestId('passage', {exact: false})).toBeInTheDocument();
		expect(screen.getAllByTestId('passage', {exact: false}).length).toBe(1);
	});

	it('makes appear the bubble default of a new Sliders story only', () => {
		const text = newStoryText('Sliders');

		expect(text).toBe('sliders.bubble.enter: "appear"\n--\n');
		expect(storyBubbleDefaults([{name: 'a', text}])).toEqual({enter: 'appear'});
		expect(newStoryText('Harlowe')).toBe('');
		expect(isBlankButBubbleVars(text)).toBe(true);
		expect(isBlankButBubbleVars(`${text}Hi`)).toBe(false);
		expect(isBlankButBubbleVars('gold: 1\n--\n')).toBe(false);
	});

	it('writes that default into the passage it creates', () => {
		renderHook({...fakeStory(0), storyFormat: 'Sliders'});
		expect(document.body.innerHTML).toContain('sliders.bubble.enter');
	});

	it("doesn't create an additional passage if the story already has one", () => {
		const story = fakeStory(1);

		renderHook(story);
		expect(screen.getAllByTestId('passage', {exact: false}).length).toBe(1);
	});
});
