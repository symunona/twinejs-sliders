/** `crop` through the merge, the differ and the picture in between. */

import {emptyStage} from '@sliders/scene-types';
import type {Stage, StageEntity} from '@sliders/scene-types';
import {diffStages} from '../diff-stages';
import {cloneEntity, materialize, mergePatch} from '../stage';
import {stageAt} from '../stage-at';

const HALF = {h: 1, w: 0.5, x: 0.5, y: 0};
const WHOLE = {h: 1, w: 1, x: 0, y: 0};

function entity(over: Partial<StageEntity> = {}): StageEntity {
	return {
		at: {x: 0, y: 0},
		flip: false,
		id: 'pic',
		kind: 'prop',
		opacity: 1,
		ref: 'pic',
		scale: 1,
		...over
	};
}

const stage = (pic: StageEntity): Stage => ({...emptyStage(), entities: {pic}});

describe('crop', () => {
	it('is kept by a patch that says nothing about it', () => {
		expect(mergePatch(entity({crop: HALF}), {scale: 2}).crop).toEqual(HALF);
	});

	it('is replaced whole by a later one, and cleared by null', () => {
		const next = {h: 0.5, w: 1, x: 0, y: 0};

		expect(mergePatch(entity({crop: HALF}), {crop: next}).crop).toEqual(next);
		expect(mergePatch(entity({crop: HALF}), {crop: null}).crop).toBeUndefined();
	});

	it('is copied, never shared', () => {
		const one = entity({crop: {...HALF}});

		cloneEntity(one).crop!.x = 0;
		materialize('pic', one).crop!.x = 0;
		expect(one.crop).toEqual(HALF);
	});

	it('changes as a change of size, and whole is the same as none', () => {
		const kinds = (a: Partial<StageEntity>, b: Partial<StageEntity>) =>
			diffStages(stage(entity(a)), stage(entity(b))).map(one => one.kind);

		expect(kinds({}, {crop: HALF})).toEqual(['scale']);
		expect(kinds({crop: HALF}, {crop: {...HALF}})).toEqual([]);
		expect(kinds({}, {crop: WHOLE})).toEqual([]);
	});

	it('glides between two', () => {
		const at = stageAt(
			stage(entity()),
			stage(entity({crop: HALF})),
			[{duration: 1, ease: 'linear', entityId: 'pic', kind: 'scale'}],
			0.5
		);

		expect(at.entities.pic.crop).toEqual({h: 1, w: 0.75, x: 0.25, y: 0});
	});
});
