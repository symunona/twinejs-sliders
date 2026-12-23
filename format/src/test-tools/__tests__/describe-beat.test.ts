import {runBeats, sceneTimeline} from '@sliders/scene-core';
import {parseScene} from '@sliders/scene-schema';
import {applyScene} from '@sliders/scene-core';
import {emptyStage} from '@sliders/scene-types';
import {describeBeat, musicElapsed, plainWords} from '../describe-beat';

function scene(yaml: string) {
	const {scene, errors} = parseScene(yaml);

	expect(errors.filter(error => error.severity === 'error')).toEqual([]);

	const beats = scene!.beats;
	const states = runBeats(applyScene(emptyStage(), scene!), beats);
	const timeline = sceneTimeline(states, beats, {readerSec: 0}).beats;

	return {
		states,
		summaries: timeline.map(({beat, timing}, i) =>
			describeBeat(beat, states[i], states[i + 1], timing)
		),
		timeline
	};
}

const SCENE = `
bg: day
music: {hum: {id: hum, loop: true}}
cast:
  ana: {at: -0.5}
props:
  ball: {at: 0.5}
  gear: {at: 0, opacity: 0}
  star: {at: 0.2, opacity: 0}
beats:
  - ana: "Hello, *you* ==there==. [[Go on->Next]]"
  - ball: {at: 0, rot: 90, dur: 1.5, sfx: ding}
  - gear: {opacity: 1, dur: 1}
    star: {opacity: 1, dur: 1}
    ball: {scale: 0.5, dur: 0.25}
  - wait: click
  - music: {tune: {id: song}}
  - wait: 2
  - box: "The end."
  - ball: {spin: -1, dur: 1}
`;

describe('describeBeat', () => {
	const {summaries} = scene(SCENE);

	it('says who says what, without the markup', () => {
		expect(summaries[0]).toEqual({
			does: [],
			says: [{text: 'Hello, you there. Go on', who: 'ana'}],
			time: 'click'
		});
		expect(summaries[6].says).toEqual([{text: 'The end.', who: undefined}]);
	});

	it('names what moves, sounds and how long it takes', () => {
		expect(summaries[1]).toEqual({
			does: ['ball: moves, turns', '♪ ding'],
			says: [],
			time: '1.5s'
		});
	});

	it('puts props doing the same thing on one line, a shorter move with its own time', () => {
		expect(summaries[2].does).toEqual([
			'ball: shrinks (0.25s)',
			'gear, star: appears'
		]);
	});

	it('tells a click from a pause', () => {
		expect(summaries[3]).toMatchObject({does: ['waits for a click'], time: 'click'});
		expect(summaries[5]).toMatchObject({does: ['waits'], time: '2s'});
	});

	it('names a spin, which changes no stage', () => {
		expect(summaries[7].does).toEqual(['ball: spins -1×']);
	});

	it('names music', () => {
		expect(summaries[4].does).toEqual(['♫ song']);
	});
});

describe('musicElapsed', () => {
	const {states, timeline} = scene(SCENE);

	it('counts from the beat a track began on, clicks as nothing', () => {
		expect(musicElapsed(states, timeline, 0)).toEqual({hum: 0});
		expect(musicElapsed(states, timeline, 4)).toEqual({hum: 2.5});
		expect(musicElapsed(states, timeline, 6)).toEqual({hum: 4.5, tune: 2});
	});
});

describe('plainWords', () => {
	it('keeps signs that are no markup', () => {
		expect(plainWords('snake_case and 2*3')).toBe('snake_case and 2*3');
	});
});
