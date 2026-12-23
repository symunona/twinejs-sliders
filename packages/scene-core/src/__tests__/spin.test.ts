/** `spin:` — a transition the beat makes, not the differ. */

import {parseScene} from '@sliders/scene-schema';
import {emptyStage} from '@sliders/scene-types';
import {applyScene} from '../apply-scene';
import {beatTiming, beatTransitions} from '../beat-timing';
import {runBeats} from '../run-beats';
import {stageAt} from '../stage-at';

function play(beat: string) {
	const {scene} = parseScene(
		`props:\n  portal: {at: [0, 0], scale: 0, rot: 10}\n  sky: {fit: cover}\nbeats:\n  - ${beat}`
	);
	const states = runBeats(applyScene(emptyStage(), scene), scene.beats);
	const transitions = beatTransitions(states[0], states[1], scene.beats[0], scene.ease);

	return {beat: scene.beats[0], states, transitions};
}

const spins = (beat: string) => play(beat).transitions.filter(one => one.kind === 'spin');

describe('spin:', () => {
	it('takes the entity’s time and curve, next to its zoom', () => {
		const {transitions} = play('portal: {scale: 1, spin: -1, dur: 2, ease: linear}');

		expect(transitions).toMatchObject([
			{duration: 2, ease: 'linear', entityId: 'portal', kind: 'scale'},
			{duration: 2, ease: 'linear', entityId: 'portal', kind: 'spin', to: -1}
		]);
	});

	it('holds an untimed beat for its own second, and leaves the stage as it was', () => {
		const {beat, states, transitions} = play('portal: {spin: 1}');

		expect(beatTiming(beat, transitions, states[1]).holdSec).toBe(1);
		expect(states[1]).toEqual(states[0]);
	});

	it('is nothing for 0 turns, a plane, or somebody not on stage', () => {
		expect(spins('portal: {spin: 0}')).toEqual([]);
		expect(spins('sky: {spin: 1}')).toEqual([]);
		expect(spins('nobody: {spin: 1}')).toEqual([]);
	});

	it('scrubs: turned on the way, exact at both ends', () => {
		const {states, transitions} = play('portal: {spin: -1, dur: 1, ease: linear}');
		const rot = (t: number) =>
			stageAt(states[0], states[1], transitions, t).entities.portal.rot;

		expect(rot(0)).toBe(10);
		expect(rot(0.25)).toBeCloseTo(-80);
		expect(rot(1)).toBe(10);
	});
});
