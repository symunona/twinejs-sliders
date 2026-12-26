import {catalogFromManifest} from '@sliders/story-map';
import {heavyMarkPoints} from '../stage-editor-overlay';
import {heavyArt} from '../use-heavy-art';
import {parseSceneText} from '../use-scene-parse';

const MB = 1_000_000;
const row = (name: string, mb: number, animated = true) => ({
	animated,
	bytes: mb * MB,
	h: 1,
	hash: name,
	id: `a_${name}`,
	kind: 'object' as const,
	mime: 'image/webp',
	name,
	tags: [],
	w: 1
});

async function heavy(yaml: string, assets = [row('big', 14), row('light', 9)]) {
	const catalog = await catalogFromManifest({
		assets,
		characters: [
			{
				id: 'mira',
				name: 'Mira',
				origin: {x: 0.5, y: 1},
				poses: {idle: {asset: 'a_light'}, run: {asset: 'a_big'}},
				size: {h: 1, w: 1},
				tags: []
			}
		],
		missing: [],
		rev: 0,
		version: 1
	});

	return heavyArt(parseSceneText(`[scene]\n${yaml}`).states[0], catalog);
}

describe('heavyArt', () => {
	it('names the prop that draws a heavy picture, not the light one', async () => {
		const {bg, entities} = await heavy(
			'props:\n  a: {ref: big, at: 0}\n  b: {ref: light, at: 0}'
		);

		expect(bg).toBeUndefined();
		expect([...entities]).toEqual([['a', {bytes: 14 * MB, name: 'big'}]]);
	});

	it('goes when the scene names a light one, or the file behind it is light', async () => {
		expect(
			(await heavy('props:\n  a: {ref: light, at: 0}')).entities.size
		).toBe(0);
		expect(
			(await heavy('props:\n  a: {ref: big, at: 0}', [row('big', 2)])).entities
				.size
		).toBe(0);
	});

	it('stays when the new file is heavy too', async () =>
		expect(
			(
				await heavy('props:\n  a: {ref: big, at: 0}', [row('big', 12)])
			).entities.get('a')
		).toEqual({bytes: 12 * MB, name: 'big'}));

	it('covers the backdrop', async () =>
		expect((await heavy('bg: big')).bg?.name).toBe('big'));

	it('goes by the pose on screen', async () => {
		expect((await heavy('cast:\n  mira: {at: 0}')).entities.size).toBe(0);
		expect(
			(await heavy('cast:\n  mira: {at: 0, pose: run}')).entities.get('mira')
				?.name
		).toBe('big');
	});
});

describe('heavyMarkPoints', () => {
	const box = {height: 100, left: 10, top: 0, width: 200} as never;

	it('keeps a mark in the stage, and two apart', () => {
		const at = heavyMarkPoints(
			[
				{key: 'bg', rect: {left: 10, top: 0}},
				{key: 'plane', rect: {left: 10, top: 0}},
				{key: 'off', rect: {left: -500, top: 500}}
			],
			box
		);

		expect(at.get('bg')).toEqual({x: 10, y: 0});
		expect(at.get('plane')).toEqual({x: 38, y: 0});
		expect(at.get('off')).toEqual({x: 10, y: 72});
	});
});
