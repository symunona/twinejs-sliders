import {fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import {StoryCardMenu} from '../story-card-menu';

describe('<StoryCardMenu>', () => {
	const button = () =>
		screen.getByRole('button', {name: 'components.storyCard.menu'});

	it('asks to purge, and does nothing before that', () => {
		const onPurge = jest.fn();

		render(<StoryCardMenu name="Harbour" onPurge={onPurge} />);
		fireEvent.click(button());
		expect(onPurge).not.toHaveBeenCalled();
		fireEvent.click(screen.getByText('components.storyCard.purge'));
		expect(onPurge).toHaveBeenCalledTimes(1);
	});

	it('moves focus into the menu, and back on Escape', () => {
		render(<StoryCardMenu name="Harbour" onPurge={jest.fn()} />);
		fireEvent.click(button());
		expect(screen.getByText('components.storyCard.purge')).toHaveFocus();
		fireEvent.keyDown(document.activeElement!, {key: 'Escape'});
		expect(button()).toHaveFocus();
	});
});
