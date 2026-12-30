/** The pictures of a group are art like any other: collected, or they are never pushed. */

import {parseScene, sceneRefSpans} from '@sliders/scene-schema';
import {assetlessEntityIds, groupRefs} from '@sliders/scene-types';
import {collectPassageRefs} from '../sliders-bundle/collect-asset-refs';
import {renameSceneRefs} from '../rename-scene-refs';

const text = [
	'[scene]',
	'props:',
	'  quiz: {at: 0, group: {logo: {ref: candle}, hand: {at: 0.1}}}',
	'  board:',
	'    group:',
	'      candle: {at: 0}',
	'beats:',
	'  - quiz: {at: 0.3}'
].join('\n');
const block = text.slice(text.indexOf('\n') + 1);

it('collects every picture and never the group itself', () => {
	const {assetRefs, autoRefs} = collectPassageRefs(text);

	expect([...assetRefs].sort()).toEqual(['candle', 'hand']);
	expect([...(autoRefs ?? [])]).toEqual([]);
});

it('follows a rename into both spellings', () => {
	const next = renameSceneRefs(text, 'candle', 'lantern');

	expect(next).toContain('logo: {ref: lantern}');
	expect([...collectPassageRefs(next).assetRefs].sort()).toEqual(['hand', 'lantern']);
});

it('makes the pictures clickable in the text', () => {
	expect(sceneRefSpans(block).map(span => span.ref)).toEqual(
		expect.arrayContaining(['candle', 'hand'])
	);
});

it('says so in the shared helpers', () => {
	const {scene} = parseScene(block);

	expect(groupRefs(scene.entities.quiz)).toEqual(['candle', 'hand']);
	expect([...assetlessEntityIds(scene)].sort()).toEqual(['board', 'quiz']);
});
