import {ASSET_SIZE_LIMITS} from '@sliders/story-map';
import {act, fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import {HeavyMark, heaviest} from '../heavy-mark';

const LIMIT = ASSET_SIZE_LIMITS.animated;
const art = (name: string, bytes: number, more = {}) => ({
	animated: true,
	bytes,
	kind: 'object',
	mime: 'image/webp',
	name,
	...more
});

describe('heaviest', () => {
	it('is 10 MB, the exporter`s number', () => expect(LIMIT).toBe(10_000_000));

	it('leaves a picture at the limit alone, takes one over it', () => {
		expect(heaviest([art('a', LIMIT)])).toBeUndefined();
		expect(heaviest([art('a', LIMIT + 1)])).toEqual({
			bytes: LIMIT + 1,
			name: 'a'
		});
	});

	it.each(['image/gif', 'image/webp', 'image/png'])('takes animated %s', mime =>
		expect(heaviest([art('a', LIMIT * 2, {mime})])).toBeDefined()
	);

	it.each([
		['a still', {animated: false}],
		['a still gif', {animated: false, mime: 'image/gif'}],
		['a sound', {animated: false, kind: 'sound', mime: 'audio/wav'}],
		['a video', {animated: false, kind: 'video', mime: 'video/mp4'}]
	])('never takes %s', (_, more) =>
		expect(heaviest([art('a', LIMIT * 9, more)])).toBeUndefined()
	);

	it('names the heaviest', () =>
		expect(
			heaviest([art('a', LIMIT * 2), art('b', LIMIT * 3), art('c', LIMIT * 2)])
				?.name
		).toBe('b'));
});

describe('<HeavyMark>', () => {
	beforeEach(() => jest.useFakeTimers());
	afterEach(() => jest.useRealTimers());

	it('says why on keyboard focus', () => {
		render(<HeavyMark asset={{bytes: LIMIT * 2, name: 'a'}} />);
		const mark = screen.getByTestId('heavy-mark');

		expect(mark).toHaveAttribute(
			'aria-label',
			'dialogs.slidersAssets.heavyAnimation'
		);
		expect(document.querySelector('.tooltip')).toBeNull();
		fireEvent.focus(mark);
		act(() => {
			jest.advanceTimersByTime(600);
		});
		expect(document.querySelector('.tooltip')).toHaveTextContent(
			'dialogs.slidersAssets.heavyAnimation'
		);
	});
});
