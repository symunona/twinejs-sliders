/** @jest-environment node */

import {parseScene} from '@sliders/scene-schema';
import type {Scene} from '@sliders/scene-types';
import {
	ASSET_SIZE_LIMITS,
	catalogFromManifest,
	lintStory,
	oversizedAsset,
	sceneWeight
} from '..';
import type {AssetMetaRow} from '..';

const MB = 1_000_000;

function asset(name: string, mb: number, extra: Partial<AssetMetaRow> = {}): AssetMetaRow {
	return {
		bytes: mb * MB,
		h: 1,
		hash: name,
		id: `a_${name}`,
		kind: 'object',
		mime: 'image/webp',
		name,
		tags: [],
		w: 1,
		...extra
	};
}

const catalogOf = (assets: AssetMetaRow[]) =>
	catalogFromManifest({assets, characters: [], missing: [], rev: 0, version: 1});
const sceneOf = (text: string): Scene => parseScene(text).scene;

describe('oversizedAsset', () => {
	it.each([
		['still', {}, 'still'],
		['animated webp', {animated: true}, 'animated'],
		['gif without the flag', {mime: 'image/gif'}, 'animated'],
		['sound', {kind: 'sound', mime: 'audio/mpeg'}, 'sound']
	] as const)('%s: fine at its limit, flagged past it', (_, extra, sizeClass) => {
		const limit = ASSET_SIZE_LIMITS[sizeClass];

		expect(oversizedAsset(asset('x', limit / MB, extra))).toBeUndefined();
		expect(oversizedAsset({...asset('x', 0, extra), bytes: limit + 1})).toEqual({
			bytes: limit + 1,
			limit,
			sizeClass
		});
	});

	it('does not judge a video', () => {
		expect(
			oversizedAsset(asset('x', 90, {kind: 'video', mime: 'video/mp4'}))
		).toBeUndefined();
	});
});

describe('sceneWeight', () => {
	it('sums distinct art, from: included, and lists the oversized heaviest first', async () => {
		const catalog = await catalogOf([
			asset('back', 2.5),
			asset('loop', 11, {animated: true}),
			asset('small', 0.5),
			asset('elsewhere', 50)
		]);
		const weight = sceneWeight(
			sceneOf('from: Base\nprops:\n  a: {ref: loop}\n  b: {ref: loop}\n  c: {ref: small}\n'),
			catalog,
			{scenes: name => (name === 'Base' ? sceneOf('bg: back\n') : undefined)}
		);

		expect(weight.totalBytes).toBe(14 * MB);
		expect(weight.totalOver).toBe(false);
		expect(weight.oversized.map(one => one.name)).toEqual(['loop', 'back']);
	});

	it('flags a slide of many fine assets', async () => {
		const names = Array.from({length: 9}, (_, i) => `p${i}`);
		const weight = sceneWeight(
			sceneOf(`props:\n${names.map(name => `  ${name}: {at: 0}`).join('\n')}\n`),
			await catalogOf(names.map(name => asset(name, 1.8)))
		);

		expect(weight.oversized).toEqual([]);
		expect(weight.totalOver).toBe(true);
	});
});

it('lint: one warning per asset, one per heavy slide, never an error', async () => {
	const text = '[scene]\nbg: big\n';
	const findings = lintStory({
		body: {
			id: 's',
			name: 'S',
			passages: ['One', 'Two'].map(name => ({id: name, name, tags: [], text})),
			startPassage: 'One'
		},
		catalog: await catalogOf([asset('big', 16)]),
		ref: 's'
	}).filter(finding => /loads slowly/.test(finding.message));

	expect(findings.map(finding => [finding.file, finding.level])).toEqual([
		['s/assets.json', 'warn'],
		['s/One', 'warn'],
		['s/Two', 'warn']
	]);
	expect(findings[0].message).toContain('16.0 MB');
});
