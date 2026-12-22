/**
 * `video` through the parser and the merge: a url and flags, per key, `null` resets.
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
				'  film: {at: 0, video: {url: https://a.test/f.mp4, autoplay: false, controls: true}}',
				'beats:',
				'  - box: ""',
				'  - film: {video: {play: true}}',
				'  - film: {video: ~}'
			].join('\n')
		);

		expect(errors).toEqual([]);

		const states = runBeats(applyScene(emptyStage(), scene), scene.beats);

		expect(states.map(state => state.entities.film.video)).toEqual([
			{autoplay: false, controls: true, url: 'https://a.test/f.mp4'},
			{autoplay: false, controls: true, url: 'https://a.test/f.mp4'},
			{
				autoplay: false,
				controls: true,
				play: true,
				url: 'https://a.test/f.mp4'
			},
			undefined
		]);
	});

	it('warns on an unknown key and a non-boolean, keeps the rest', () => {
		const {scene, errors} = parseScene(
			'props:\n  film: {video: {url: https://a.test/f.mp4, play: true, volume: 3, loop: maybe}}\n'
		);

		expect(errors.map(e => e.code).sort()).toEqual([
			'bad-value',
			'unknown-key'
		]);
		expect(scene.entities.film?.video).toEqual({
			play: true,
			url: 'https://a.test/f.mp4'
		});
	});

	it('refuses an address that is not http(s)', () => {
		const {scene, errors} = parseScene(
			'props:\n  film: {video: {url: film.mp4}}\n'
		);

		expect(errors[0]).toMatchObject({code: 'bad-value', severity: 'error'});
		expect(scene.entities.film?.video).toBeUndefined();
	});

	it('warns when no url is written anywhere, but not under from:', () => {
		const text = 'props:\n  film: {video: {play: true}}\n';

		expect(parseScene(text).errors).toMatchObject([{severity: 'warning'}]);
		expect(parseScene(`from: Before\n${text}`).errors).toEqual([]);
		expect(
			parseScene(
				`${text}beats:\n  - film: {video: {url: https://a.test/f.mp4}}\n`
			).errors
		).toEqual([]);
	});
});

describe('scene transition duration', () => {
	it('has no cap: 5s stays 5s, no warning', () => {
		const {transition, warnings} = parseSceneTransition('fade-dark 5s linear');

		expect(warnings).toEqual([]);
		expect(transition?.dur).toBe(5);
	});
});
