/** `crop:` — the part of a picture an entity shows. The shapes an author can type. */

import {parseScene} from '../parse-scene';

const PROP = (body: string) => `props:\n  pic: ${body}`;
const cropOf = (body: string) => parseScene(PROP(body)).scene.entities.pic?.crop;
const errorsOf = (body: string) => parseScene(PROP(body)).errors;

describe('crop:', () => {
	it('takes the visible box in fractions', () => {
		expect(errorsOf('{crop: {x: 0.1, y: 0.2, w: 0.5, h: 0.25}}')).toEqual([]);
		expect(cropOf('{crop: {x: 0.1, y: 0.2, w: 0.5, h: 0.25}}')).toEqual({
			h: 0.25,
			w: 0.5,
			x: 0.1,
			y: 0.2
		});
	});

	it('reads a side left out as the edge of the picture', () => {
		expect(cropOf('{crop: {x: 0.25}}')).toEqual({h: 1, w: 0.75, x: 0.25, y: 0});
	});

	it('may reach outside the picture', () => {
		expect(errorsOf('{crop: {x: -0.05, w: 1.1}}')).toEqual([]);
		expect(cropOf('{crop: {x: -0.05, w: 1.1}}')).toEqual({h: 1, w: 1.1, x: -0.05, y: 0});
	});

	it.each(['0.5', '[0, 0, 1, 1]', '{}', '{x: a}', '{w: 0}', '{h: -1}', '{x: 1}'])(
		'refuses %s and leaves the picture whole',
		value => {
			expect(errorsOf(`{crop: ${value}}`)[0]?.code).toBe('bad-value');
			expect(cropOf(`{crop: ${value}}`)).toBeUndefined();
		}
	);

	it('warns when nothing of the picture is left, as pixels for fractions do', () => {
		expect(errorsOf('{crop: {x: 120, y: 0, w: 300, h: 200}}')).toMatchObject([
			{code: 'bad-value', severity: 'warning'}
		]);
	});

	it('names the key a typo meant', () => {
		expect(errorsOf('{crop: {x: 0.1, width: 0.5}}').map(e => e.code)).toEqual([
			'unknown-key'
		]);
	});

	it('is cleared by a beat with ~', () => {
		const {scene, errors} = parseScene(
			`${PROP('{crop: {x: 0.5}}')}\nbeats:\n  - pic: {crop: ~}`
		);

		expect(errors).toEqual([]);
		expect(JSON.stringify(scene.beats)).toContain('"crop":null');
	});

	it('has nothing to do on a fit: plane, and says so', () => {
		expect(errorsOf('{fit: cover, crop: {x: 0.5}}').some(e => e.severity === 'warning')).toBe(
			true
		);
	});
});
