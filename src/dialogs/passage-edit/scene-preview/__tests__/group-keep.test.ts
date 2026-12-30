/** A group is edited as one object: what the editor writes must leave its pictures alone. */

import {extractSceneBlock} from '@sliders/scene-index';
import {resolveStage} from '@sliders/scene-core';
import {parseSceneText} from '../use-scene-parse';
import {buildWriteEdits, previewEdits} from '../use-scene-writer';
import {copyClip, pasteWrites} from '../scene-clipboard';

const GROUP =
	"group: {logo: {ref: kahoot-logo, at: [0, 0]}, hand: {at: [0.1, -0.05], scale: 0.5, stretch: [1.2, 1], crop: {x: 0, y: 0, w: 0.5, h: 1}, rot: 12, flip: true, opacity: 0.5, grade: {warmth: 30, map: {0: '#000000', 1: '#ffffff'}}}}";
const text = ['[scene]', 'props:', `  quiz: {at: [0.4, 0.1], ${GROUP}}`].join('\n');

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
		{id: 'quiz', key: 'at', kind: 'prop', ref: 'quiz', value: {x: -0.2, y: 0.3}},
		{id: 'quiz', key: 'scale', kind: 'prop', ref: 'quiz', value: 0.7}
	]);

	expect(next).toContain(GROUP);
	expect(parseSceneText(next).states[0].entities.quiz).toMatchObject({
		at: {x: -0.2, y: 0.3},
		scale: 0.7
	});
});

it('is copied and pasted with all of its pictures', () => {
	const {result, states} = parseSceneText(text);
	const clip = copyClip(states[0], resolveStage(states[0]), ['quiz'], result!.scene, {
		passageId: 'p',
		storyId: 's'
	})!;
	const {ids, writes} = pasteWrites(clip, ['quiz'], 0);
	const pasted = parseSceneText(write(writes));

	expect(pasted.result!.errors).toEqual([]);
	expect(pasted.states[0].entities[ids[0]].group).toEqual(states[0].entities.quiz.group);
});
