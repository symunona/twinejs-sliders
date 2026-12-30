/** No crop control in the editor yet: what it writes must leave a `crop:` alone. */

import {extractSceneBlock} from '@sliders/scene-index';
import {resolveStage} from '@sliders/scene-core';
import {parseSceneText} from '../use-scene-parse';
import {buildWriteEdits, previewEdits} from '../use-scene-writer';
import {copyClip, pasteWrites} from '../scene-clipboard';

const CROP = {h: 0.21, w: 0.2, x: 0.39, y: -0.05};
const text = [
	'[scene]',
	'props:',
	'  face: {ref: robo, at: [0.4, 0.1], crop: {x: 0.39, y: -0.05, w: 0.2, h: 0.21}, scale: 0.5}'
].join('\n');

function write(writes: Parameters<typeof buildWriteEdits>[1]) {
	const block = extractSceneBlock(text)!;

	return `[scene]\n${previewEdits(
		block.text,
		buildWriteEdits(
			{
				beat: 0,
				blockOffset: block.offset,
				blockText: block.text,
				scene: parseSceneText(text).result!.scene
			},
			writes
		)
	)}`;
}

it('survives a move and a resize on the stage', () => {
	const next = write([
		{id: 'face', key: 'at', kind: 'prop', ref: 'robo', value: {x: -0.2, y: 0.3}},
		{id: 'face', key: 'scale', kind: 'prop', ref: 'robo', value: 0.7}
	]);

	expect(next).toContain('crop: {x: 0.39, y: -0.05, w: 0.2, h: 0.21}');
	expect(parseSceneText(next).states[0].entities.face).toMatchObject({crop: CROP, scale: 0.7});
});

it('goes along with a copy and its paste', () => {
	const {result, states} = parseSceneText(text);
	const clip = copyClip(states[0], resolveStage(states[0]), ['face'], result!.scene, {
		passageId: 'p',
		storyId: 's'
	})!;
	const {ids, writes} = pasteWrites(clip, ['face'], 0);
	const pasted = parseSceneText(write(writes)).states[0].entities;

	expect(pasted[ids[0]].crop).toEqual(CROP);
});
