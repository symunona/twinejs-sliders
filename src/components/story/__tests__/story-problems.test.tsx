import {fireEvent, render, screen} from '@testing-library/react';
import {axe} from 'jest-axe';
import * as React from 'react';
import {StoryProblems} from '../story-problems';

describe('<StoryProblems>', () => {
	const problems = [
		{level: 'warn', text: 'guessed'},
		{level: 'red', text: 'too heavy'}
	];

	it('draws nothing without a problem', () => {
		const {container} = render(<StoryProblems problems={[]} />);

		expect(container).toBeEmptyDOMElement();
	});

	it('lists them when clicked, and does not press what is behind', () => {
		const onClick = jest.fn();

		render(
			<div onClick={onClick}>
				<StoryProblems problems={problems} />
			</div>
		);

		const button = screen.getByRole('button');

		expect(button).toHaveClass('red');
		expect(screen.queryByText('too heavy')).not.toBeInTheDocument();
		fireEvent.click(button);
		expect(
			screen.getAllByRole('listitem').map(item => item.textContent)
		).toEqual(['too heavy', 'guessed']);
		fireEvent.click(button);
		expect(screen.queryByText('too heavy')).not.toBeInTheDocument();
		expect(onClick).not.toHaveBeenCalled();
	});

	it('is not red for warnings only', () => {
		render(<StoryProblems problems={problems.slice(0, 1)} />);
		expect(screen.getByRole('button')).not.toHaveClass('red');
	});

	it('says so when they cannot be had', async () => {
		render(<StoryProblems onLoad={() => Promise.reject(new Error())} />);
		fireEvent.click(screen.getByRole('button'));
		expect(await screen.findByRole('alert')).toBeInTheDocument();
	});

	it('is accessible', async () => {
		const {container} = render(<StoryProblems defaultOpen problems={problems} />);

		expect(await axe(container)).toHaveNoViolations();
	});
});
