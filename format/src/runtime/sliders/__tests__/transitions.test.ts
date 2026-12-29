/** An animation the browser gives up on must not become the error screen. */

jest.mock('../../logger', () => ({
	createLoggers: () => ({log: () => undefined, warn: () => undefined})
}));
jest.mock('../../state', () => ({
	get: (name: string) => (name === 'trail' ? ['Start'] : undefined)
}));
jest.mock('../cover', () => ({coverUp: () => false}));
jest.mock('../history', () => ({
	currentPassage: () => 'Start',
	resumeAtEnd: () => false
}));
const mockPage = {preloading: false};

jest.mock('../preload', () => ({preloading: () => mockPage.preloading}));

import {startSlidersTransition} from '../transitions';

const doc = document as unknown as {startViewTransition?: unknown};

beforeEach(() => {
	mockPage.preloading = false;
	window.scrollTo = () => undefined;
});

afterEach(() => {
	delete doc.startViewTransition;
});

it('swaps, and takes a dropped animation for no error', async () => {
	const ready = Promise.reject(
		new DOMException('Transition was aborted because of invalid state', 'InvalidStateError')
	);
	const handled = jest.spyOn(ready, 'catch');
	const swap = jest.fn();

	doc.startViewTransition = (update: () => Promise<void>) => ({
		finished: update(),
		ready
	});
	await startSlidersTransition(document.createElement('div'), swap);
	expect(swap).toHaveBeenCalledTimes(1);
	expect(handled).toHaveBeenCalledTimes(1);
});

it('animates nothing behind the start screen', async () => {
	const swap = jest.fn();

	mockPage.preloading = true;
	doc.startViewTransition = jest.fn();
	await startSlidersTransition(document.createElement('div'), swap);
	expect(swap).toHaveBeenCalledTimes(1);
	expect(doc.startViewTransition).not.toHaveBeenCalled();
});
