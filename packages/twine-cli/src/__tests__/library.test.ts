/** @jest-environment node */

import type {LibRecord} from '@sliders/asset-library';
import {catalogFromManifest, unusedAssets} from '../assets';
import {run} from '../cmd/assets';
import {Http, HttpSource} from '../source/http';
import {libraryManifest} from '../source/library';

const envelope = {at: '', by: '', deleted: false, rev: 1};
const collection = (id: string, name: string, kind: string) =>
	({...envelope, id, kind, name, type: 'collection'} as LibRecord);
const asset = (id: string, name: string, home: string, blob = `sha-${id}`) =>
	({...envelope, blob, collection: home, id, kind: 'object', name, type: 'asset'} as LibRecord);

const records: LibRecord[] = [
	collection('c1', 'Story', 'story'),
	collection('c2', 'Season', 'shared'),
	collection('c3', 'Other', 'shared'),
	asset('a1', 'door', 'c1'),
	asset('a2', 'door', 'c2'),
	asset('a3', 'night', 'c2'),
	asset('a4', 'elsewhere', 'c3'),
	{...envelope, collections: ['c2'], id: 's1', own: 'c1', type: 'binding'} as LibRecord
];

function source(routes: Record<string, unknown>) {
	const asked: string[] = [];
	const fetch = (async (url: string) => {
		const path = url.replace('http://x/api/v1', '');

		asked.push(path);

		return path in routes
			? new Response(JSON.stringify(routes[path]))
			: new Response('{}', {status: 404});
	}) as unknown as typeof globalThis.fetch;

	return {
		asked,
		source: new HttpSource(
			new Http({clientId: 'c', clientName: 'c', fetch, server: 'http://x', token: 't'})
		)
	};
}

it('is the view the editor has: own first, then attached, the rest shadowed', () => {
	const manifest = libraryManifest(records, 's1')!;

	expect(manifest.assets.map(row => row.id)).toEqual(['a1', 'a3']);
	expect(manifest.shadowed?.map(row => row.id)).toEqual(['a2']);
	expect(manifest.qualified?.assets?.['Season/door']).toBe('a2');
	expect(manifest.missing).toEqual([]);
	expect(libraryManifest(records, 'nobody')).toBeUndefined();
});

it('calls only the story\'s own art unused', async () => {
	const catalog = await catalogFromManifest(libraryManifest(records, 's1')!);

	expect(unusedAssets([], catalog).map(row => row.id)).toEqual(['a1']);
});

it('reads the library, and assets.json where there is none', async () => {
	const changes = {items: records.map((record, i) => ({record, seq: i + 1})), more: false, seq: 8};
	const lib = source({
		'/lib/bindings/s1': records[7],
		'/lib/changes?since=0&limit=2000': changes
	});

	expect((await lib.source.manifest('s1')).library).toBe(true);
	expect(lib.asked).not.toContain('/stories/s1/assets');

	const old = source({'/stories/s1/assets': {assets: [{id: 'a_1'}], rev: 3}});

	expect(await old.source.manifest('s1')).toMatchObject({assets: [{id: 'a_1'}], rev: 3});
});

it('takes the bytes from the library by hash', async () => {
	const {asked, source: http} = source({
		'/lib/assets/a3': records[5],
		'/lib/blobs/sha-a3': 'bytes'
	});

	expect((await http.assetBytes('s1', 'a3')).toString()).toBe('"bytes"');
	expect(asked).toEqual(['/lib/assets/a3', '/lib/blobs/sha-a3']);
});

it('lists a pack\'s art as shared, never as unused', async () => {
	const out: string[] = [];
	const ctx = (flags: object) =>
		({
			flags,
			out: (line: string) => out.push(line),
			source: {
				assetPath: async () => undefined,
				body: async () => ({passages: []}),
				list: async () => [{id: 's1', name: 'S'}],
				manifest: async () => libraryManifest(records, 's1'),
				meta: async () => ({id: 's1', name: 'S'})
			}
		}) as never;

	await run(ctx({}), ['s1']);
	expect(out.map(line => line.split(' ').pop())).toEqual(['unused', 'shared']);
	out.length = 0;
	await run(ctx({unused: true}), ['s1']);
	expect(out).toHaveLength(1);
});
