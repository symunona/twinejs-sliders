import {catalogFromManifest} from '@sliders/story-map';
import {liveProblems} from '../use-story-problems';

const row = (name: string, mb: number) => ({
	animated: true,
	bytes: mb * 1_000_000,
	h: 1,
	hash: name,
	id: `a_${name}`,
	kind: 'object' as const,
	mime: 'image/webp',
	name,
	tags: [],
	w: 1
});
const SOUND = {level: 'red' as const, text: 'Slide 1: a sound is missing.'};
const HEAVY = {heavy: 'big', level: 'red' as const, text: 'big is 14.0 MB'};

async function left(ref: string, assets = [row('big', 14), row('light', 1)]) {
	const catalog = await catalogFromManifest({
		assets,
		characters: [],
		missing: [],
		rev: 0,
		version: 1
	});

	return liveProblems(
		{
			id: 's',
			passages: [
				{name: 'One', text: `[scene]\nprops:\n  a: {ref: ${ref}, at: 0}\n`}
			],
			problems: [HEAVY, SOUND]
		} as never,
		catalog,
		({name}) => `${name} is heavy`
	);
}

describe('liveProblems', () => {
	it('keeps the line while the picture is there', async () =>
		expect(await left('big')).toEqual([HEAVY, SOUND]));

	it('drops only that line once the scene has a light one', async () =>
		expect(await left('light')).toEqual([SOUND]));

	it('drops it when the file behind the name is light now', async () =>
		expect(await left('big', [row('big', 3)])).toEqual([SOUND]));

	it('names the heavy one that came instead', async () =>
		expect(await left('huge', [row('huge', 20)])).toEqual([
			SOUND,
			{heavy: 'huge', level: 'red', text: 'huge is heavy'}
		]));

	it('keeps it while the library is not here', async () =>
		expect(await left('big', [])).toEqual([HEAVY, SOUND]));

	it('leaves a list with no picture in it as it is', async () => {
		const catalog = await catalogFromManifest({
			assets: [],
			characters: [],
			missing: [],
			rev: 0,
			version: 1
		});

		expect(
			liveProblems(
				{id: 's', passages: [], problems: [SOUND]} as never,
				catalog,
				() => ''
			)
		).toEqual([SOUND]);
	});
});
