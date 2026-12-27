import {act, render, screen} from '@testing-library/react';
import * as React from 'react';
import {LazyTile} from '../lazy-tile';

/** jsdom has no IntersectionObserver: this one is told by the test what is in view. */
let tell: (el: Element, near: boolean, height?: number) => void;
/** Outside the fake: the one observer of a page lives on from test to test. */
const seen = new Map<Element, (entries: any[]) => void>();

function fakeObserver() {
	(globalThis as any).IntersectionObserver = class {
		constructor(private callback: (entries: any[]) => void) {}
		observe(el: Element) {
			seen.set(el, this.callback);
		}
		unobserve(el: Element) {
			seen.delete(el);
		}
	};
	tell = (el, near, height = 300) =>
		act(() =>
			seen.get(el)?.([
				{boundingClientRect: {height}, isIntersecting: near, target: el}
			])
		);
}

const slot = () => document.querySelector<HTMLElement>('.sliders-tile-slot')!;

describe('<LazyTile>', () => {
	afterEach(() => {
		delete (globalThis as any).IntersectionObserver;
	});

	it('draws at once where nothing can tell what is in view', () => {
		render(<LazyTile label="crab" render={() => <button>Edit</button>} />);
		expect(screen.getByText('Edit')).toBeInTheDocument();
	});

	it('is only a name until it comes near, and again once it is far', () => {
		fakeObserver();
		const draw = jest.fn(() => <button>Edit</button>);

		render(<LazyTile label="crab" render={draw} />);
		expect(draw).not.toHaveBeenCalled();
		expect(screen.getByText('crab')).toBeInTheDocument();

		tell(slot(), true);
		expect(screen.getByText('Edit')).toBeInTheDocument();

		tell(slot(), false, 312);
		expect(screen.queryByText('Edit')).not.toBeInTheDocument();
		// Keeps its place: the list must not jump.
		expect(slot().style.height).toBe('312px');
	});

	it('stays while it is in use', () => {
		fakeObserver();
		render(<LazyTile label="crab" render={() => <button>Edit</button>} />);
		tell(slot(), true);
		screen.getByText('Edit').focus();
		tell(slot(), false);
		expect(screen.getByText('Edit')).toBeInTheDocument();
	});

	it('draws the one asked for, wherever it is', () => {
		fakeObserver();
		render(
			<LazyTile label="crab" pinned render={() => <button>Edit</button>} />
		);
		expect(screen.getByText('Edit')).toBeInTheDocument();
	});
});
