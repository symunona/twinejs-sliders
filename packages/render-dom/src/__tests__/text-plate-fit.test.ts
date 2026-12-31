/**
 * A text plate is fitted once at 1920x1080 and scaled. Fitted to the last pixel, a title
 * lost its last letter to the next line at half of all window sizes ("SIMULATIO / N").
 *
 * jsdom lays nothing out: the body reports a height of two lines of its own type.
 */

import {textPlate} from '../text-plate';

const TEXT = {say: 'THE FIRST\nSIMULATION', as: 'title' as const, w: 0.368, h: 0.267};
const INNER_H = 0.267 * 1080 * (1 - 0.17 - 0.12);

/** Fits with a line this many times the type size; returns the type in reference px. */
function fitted(lineHeight: number) {
	const real = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!;
	// The probe's body keeps its px. The plate's own size is `cqw`, which jsdom drops.
	let probe: HTMLElement | undefined;

	Object.defineProperty(Element.prototype, 'scrollHeight', {
		configurable: true,
		get(this: HTMLElement) {
			probe = this;
			return Math.ceil(parseFloat(this.style.fontSize || '0') * lineHeight * 2);
		}
	});

	try {
		textPlate(document, document.body, TEXT);

		return parseFloat(probe!.style.fontSize);
	} finally {
		Object.defineProperty(Element.prototype, 'scrollHeight', real);
	}
}

describe('text plate fit', () => {
	it('leaves room to spare when the box is what limits the type', () => {
		const used = fitted(1.25) * 1.25 * 2;

		expect(used).toBeLessThan(INNER_H * 0.97);
		expect(used).toBeGreaterThan(INNER_H * 0.9);
	});

	it('does not shrink type that is held by the cap of its look', () => {
		expect(fitted(0.5)).toBeCloseTo(0.09 * 1080, 1);
	});

	it('leaves no probe behind', () => {
		fitted(1.25);
		expect(document.querySelector('.sliders-text')).toBeNull();
	});
});
