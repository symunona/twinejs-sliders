import {imageEditBlock} from '../image-edit-block';

describe('imageEditBlock', () => {
	it('blocks animations and SVG, nothing else', () => {
		expect(imageEditBlock({mime: 'image/png'})).toBeUndefined();
		expect(imageEditBlock({})).toBeUndefined();
		expect(imageEditBlock({animated: true, mime: 'image/webp'})).toMatch(/Animated$/);
		expect(imageEditBlock({animated: false, mime: 'image/svg+xml'})).toMatch(/Vector$/);
	});
});
