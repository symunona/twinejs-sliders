/**
 * `video` through the parser and the merge: booleans only, per key, `null` resets.
 */

import {emptyStage, parseSceneTransition} from '@sliders/scene-types';
import {parseScene} from '@sliders/scene-schema';
import {applyScene} from '../apply-scene';
import {runBeats} from '../run-beats';

describe('video across beats', () => {
	it('merges per key: autoplay off on the entry, play on a later beat', () => {
		const {scene, errors} = parseScene(
			[
				'props:',
				'  film: {at: 0, video: {autoplay: false, controls: true}}',
				'beats:',
				'  - box: ""',
				'  - film: {video: {play: true}}',
				'  - film: {video: ~}'
			].join('\n')
		);

		expect(errors).toEqual([]);

		const states = runBeats(applyScene(emptyStage(), scene), scene.beats);

		expect(states.map(state => state.entities.film.video)).toEqual([
			{autoplay: false, controls: true},
			{autoplay: false, controls: true},
			{autoplay: false, controls: true, play: true},
			undefined
		]);
	});

	it('warns on an unknown key and a non-boolean, keeps the rest', () => {
		const {scene, errors} = parseScene(
			'props:\n  film: {video: {play: true, volume: 3, loop: maybe}}\n'
		);

		expect(errors.map(e => e.code).sort()).toEqual([
			'bad-value',
			'unknown-key'
		]);
		expect(scene.entities.film?.video).toEqual({play: true});
	});
});

describe('scene transition duration', () => {
	it('has no cap: 5s stays 5s, no warning', () => {
		const {transition, warnings} = parseSceneTransition('fade-dark 5s linear');

		expect(warnings).toEqual([]);
		expect(transition?.dur).toBe(5);
	});
});
