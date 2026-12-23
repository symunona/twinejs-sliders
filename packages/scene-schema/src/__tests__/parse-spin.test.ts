/** `spin:` — whole turns during a beat. An event: never in a patch, never on an entry. */

import {beatParts} from '@sliders/scene-types';
import {parseScene} from '../parse-scene';

const BEATS = (body: string) =>
	`props:\n  portal: {at: [0, 0], scale: 0}\n  door: {at: 0.4}\nbeats:\n${body}\n`;

describe('spin: on a beat', () => {
	it('is a whole beat by itself, outside the patch', () => {
		const {errors, scene} = parseScene(BEATS('  - portal: {spin: -1, dur: 1}'));

		expect(errors).toEqual([]);
		expect(scene.beats[0]).toMatchObject({dur: 1, kind: 'set', patch: {}, spin: -1});
	});

	it('rides beside a zoom, a line, and in a second entity', () => {
		const {errors, scene} = parseScene(
			BEATS('  - portal: {say: "Hi", scale: 1, spin: 1}\n    door: {spin: 2}')
		);

		expect(errors).toEqual([]);
		expect(beatParts(scene.beats[0]).map(part => [part.who, part.spin])).toEqual([
			['portal', 1],
			['door', 2]
		]);
	});

	it('refuses a part turn', () => {
		const {errors, scene} = parseScene(BEATS('  - portal: {scale: 1, spin: 0.5}'));

		expect(errors).toMatchObject([{code: 'bad-value', severity: 'error'}]);
		expect(scene.beats[0]).not.toHaveProperty('spin');
	});

	it('warns about degrees', () => {
		expect(parseScene(BEATS('  - portal: {spin: 360}')).errors).toMatchObject([
			{severity: 'warning'}
		]);
	});

	it('is an unknown key on an entry', () => {
		expect(parseScene('props:\n  portal: {at: 0, spin: 1}').errors).toMatchObject([
			{code: 'unknown-key'}
		]);
	});

	it('does nothing on a plane, and says so', () => {
		const {errors} = parseScene(
			'props:\n  sky: {fit: cover}\nbeats:\n  - sky: {spin: 1}'
		);

		expect(errors).toMatchObject([{severity: 'warning'}]);
	});

	it('leaves a sprite called spin alone', () => {
		const {errors, scene} = parseScene(
			'props:\n  door: {at: 0}\n  spin: {at: 0}\nbeats:\n  - door: {at: 0.2}\n    spin: {at: 0.4}'
		);

		expect(errors).toEqual([]);
		expect(scene.beats[0].with).toMatchObject([{who: 'spin'}]);
	});
});
