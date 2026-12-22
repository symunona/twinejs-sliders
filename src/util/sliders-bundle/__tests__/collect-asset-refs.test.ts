/**
 * @jest-environment-options {"customExportConditions": ["node"]}
 */
import {extractSceneBlock} from '@sliders/scene-index';
import {parseScene} from '@sliders/scene-schema';
import type {SayBeat, SetBeat} from '@sliders/scene-types';
import {collectAssetRefs, collectPassageRefs} from '../collect-asset-refs';
import type {Passage, Story} from '../../../store/stories';

const TAVERN = `[scene]
bg: tavern/night
cast:
  mira: {at: -0.4, pose: arms-crossed}
props:
  candle: {at: 0.1, layer: front}
fx: [rain@0.6]
beats:
  - mira: {pose: angry, say: "Get out."}
  - fx: thunder
  - candle: {pose: guttering}
`;

const PROSE = `mood: tense
--
The door hangs open.

[scene]
bg: street/day
cast:
  joren: {at: 0.2}

[note]
Director: cold light. bg: not-an-asset

[continued]
More Chapbook markup, with a [[link->Elsewhere]].
`;

// Built by hand rather than with `fakeStory`, so this suite does not import the whole
// component tree behind src/test-util.
function passageOf(text: string, index: number): Passage {
	return {
		height: 100,
		highlighted: false,
		id: `p${index}`,
		left: 0,
		name: `Passage ${index}`,
		selected: false,
		story: 'story-1',
		tags: [],
		text,
		top: 0,
		width: 100
	};
}

function storyOf(texts: string[]): Story {
	return {
		id: 'story-1',
		ifid: 'CD3A7B4A-1BE4-4B87-B5F0-6C1C1C1C1C1C',
		lastUpdate: new Date(),
		name: 'Test Story',
		passages: texts.map(passageOf),
		script: '',
		selected: false,
		snapToGrid: false,
		startPassage: 'p0',
		storyFormat: 'Sliders',
		storyFormatVersion: '1.0.0',
		stylesheet: '',
		tagColors: {},
		tags: [],
		zoom: 1
	};
}

describe('collectPassageRefs', () => {
	// Guards against a vacuous suite: if a fixture stopped parsing, every expectation
	// below would be an empty-vs-empty comparison and still pass.
	describe('the fixtures parse as intended', () => {
		it('gives TAVERN its entities, fx and beats', () => {
			const block = extractSceneBlock(TAVERN);
			const {scene} = parseScene(block!.text);

			expect(scene.entities.mira).toMatchObject({
				pose: 'arms-crossed',
				kind: 'cast',
				ref: 'mira'
			});
			expect(scene.entities.candle).toMatchObject({
				kind: 'prop',
				ref: 'candle'
			});
			expect(scene.fx).toEqual([{amount: 0.6, id: 'rain'}]);
			expect(scene.beats.map(b => b.kind)).toEqual(['say', 'fx', 'set']);
			expect((scene.beats[0] as SayBeat).patch).toMatchObject({pose: 'angry'});
			expect((scene.beats[2] as SetBeat).who).toBe('candle');
		});

		it('gives PROSE only what is inside the block', () => {
			const block = extractSceneBlock(PROSE);
			const {scene} = parseScene(block!.text);

			expect(scene.bg).toBe('street/day');
			expect(Object.keys(scene.entities)).toEqual(['joren']);
		});
	});

	it('collects bg as an asset', () => {
		expect(collectPassageRefs('[scene]\nbg: tavern/night\n').assetRefs).toEqual(
			['tavern/night']
		);
	});

	it('collects a prop ref as an asset and a cast ref as a character', () => {
		const refs = collectPassageRefs(
			'[scene]\ncast:\n  mira: {at: 0}\nprops:\n  candle: {at: 0.1}\n'
		);

		expect(refs.assetRefs).toEqual(['candle']);
		expect(refs.characterRefs).toEqual(['mira']);
	});

	it('honours an explicit ref:, which need not match the entity id', () => {
		const refs = collectPassageRefs(
			'[scene]\ncast:\n  barkeep: {ref: joren, pose: idle}\n'
		);

		expect(refs.characterRefs).toEqual(['joren']);
		// The pose is keyed by the entity id, not by the character it points at.
		expect(refs.poseRefs).toEqual({barkeep: ['idle']});
	});

	it('collects a pose declared on an entity', () => {
		const refs = collectPassageRefs('[scene]\ncast:\n  mira: {pose: angry}\n');

		expect(refs.poseRefs).toEqual({mira: ['angry']});
	});

	it('collects fx from fx: and from an fx beat', () => {
		const refs = collectPassageRefs(
			'[scene]\nfx: [rain@0.6, {id: dust, amount: 0.2}]\nbeats:\n  - fx: thunder\n'
		);

		expect(refs.fxRefs).toEqual(['dust', 'rain', 'thunder']);
	});

	it('collects pose: from a say beat patch and from a set beat', () => {
		const refs = collectPassageRefs(
			'[scene]\nbeats:\n  - mira: {pose: angry, say: "Out."}\n  - joren: {pose: idle}\n'
		);

		expect(refs.poseRefs).toEqual({joren: ['idle'], mira: ['angry']});
	});

	it('sorts every bucket', () => {
		const refs = collectPassageRefs(TAVERN);

		expect(refs.assetRefs).toEqual(['candle', 'tavern/night']);
		expect(refs.characterRefs).toEqual(['mira']);
		expect(refs.fxRefs).toEqual(['rain', 'thunder']);
		expect(refs.poseRefs).toEqual({
			candle: ['guttering'],
			mira: ['angry', 'arms-crossed']
		});
	});

	it('returns nothing for a passage with no [scene] block', () => {
		const refs = collectPassageRefs('Just prose, and a [[link->Elsewhere]].\n');

		expect(refs).toEqual({
			assetRefs: [],
			autoRefs: [],
			characterRefs: [],
			poseRefs: {},
			fxRefs: [],
			soundRefs: []
		});
	});

	it('ignores prose and other modifiers around the block', () => {
		const refs = collectPassageRefs(PROSE);

		expect(refs.assetRefs).toEqual(['street/day']);
		expect(refs.characterRefs).toEqual(['joren']);
	});

	it('skips bg: null, which means removed', () => {
		const {scene} = parseScene('from: other\nbg: ~\n');

		expect(scene.bg).toBeNull();
		expect(
			collectPassageRefs('[scene]\nfrom: other\nbg: ~\n').assetRefs
		).toEqual([]);
	});

	it('skips a null entity, which means removed', () => {
		const refs = collectPassageRefs(
			'[scene]\nfrom: other\ncast:\n  mira: ~\n  joren: {at: 0}\n'
		);

		expect(refs.characterRefs).toEqual(['joren']);
	});

	it('skips a blank ref', () => {
		const refs = collectPassageRefs(
			'[scene]\nbg: "   "\ncast:\n  mira: {ref: ""}\n'
		);

		expect(refs.assetRefs).toEqual([]);
		expect(refs.characterRefs).toEqual([]);
	});

	it('keeps the refs of a passage whose YAML is malformed', () => {
		const text =
			'[scene]\nbg: tavern/night\ncast:\n  mira: {at: 0\nfx: [rain]\n';
		const {errors} = parseScene(extractSceneBlock(text)!.text);

		expect(errors.length).toBeGreaterThan(0);

		const refs = collectPassageRefs(text);

		expect(refs.assetRefs).toEqual(['tavern/night']);
		expect(refs.characterRefs).toEqual(['mira']);
		expect(refs.fxRefs).toEqual(['rain']);
	});
});

describe('collectAssetRefs', () => {
	it('unions and dedupes across passages, ignoring ones with no scene', () => {
		const story = storyOf([
			TAVERN,
			PROSE,
			'Only prose here.\n',
			'[scene]\nbg: tavern/night\ncast:\n  mira: {pose: smiling}\nfx: [rain]\n'
		]);
		const refs = collectAssetRefs(story);

		expect(refs.assetRefs).toEqual(['candle', 'street/day', 'tavern/night']);
		expect(refs.characterRefs).toEqual(['joren', 'mira']);
		expect(refs.fxRefs).toEqual(['rain', 'thunder']);
		expect(refs.poseRefs).toEqual({
			candle: ['guttering'],
			mira: ['angry', 'arms-crossed', 'smiling']
		});
	});

	it('takes no ref from a linked video, nor from a scene that inherits one', () => {
		const refs = collectAssetRefs(
			storyOf([
				'[scene]\nprops:\n  film: {video: {url: https://a.test/f.mp4}}\n  lamp: {at: 0}\n',
				'[scene]\nfrom: Passage 0@end\nprops:\n  film: {at: 0.5}\n'
			])
		);

		expect(refs.assetRefs).toEqual(['lamp']);
	});

	it('files an entities: ref under autoRefs, not under one of the two guesses', () => {
		// The parser has no library, so it cannot say whether `mira` is a character or an
		// asset name. Filing it as either would report the other as missing.
		const refs = collectPassageRefs(
			'[scene]\nentities:\n  mira: {at: 0, pose: angry}\n  lamp: {at: 0.4}\n'
		);

		expect(refs.autoRefs).toEqual(['lamp', 'mira']);
		expect(refs.assetRefs).toEqual([]);
		expect(refs.characterRefs).toEqual([]);
		// A pose named on an auto entity is still a pose its character has to have.
		expect(refs.poseRefs).toEqual({mira: ['angry']});
	});

	it('keeps cast: and props: in their own buckets alongside it', () => {
		const refs = collectPassageRefs(
			'[scene]\ncast:\n  mira: {at: 0}\nprops:\n  candle: {at: 0.4}\nentities:\n  lamp: {at: 0.6}\n'
		);

		expect(refs.characterRefs).toEqual(['mira']);
		expect(refs.assetRefs).toEqual(['candle']);
		expect(refs.autoRefs).toEqual(['lamp']);
	});

	it('collects every keyed music track, at the top and on beats', () => {
		const refs = collectPassageRefs(
			[
				'[scene]',
				'music:',
				'  mellow: {id: strings, loop: true}',
				'  drums: drum-loop@0.3',
				'  wind: {volume: 0.2}', // a patch names no file
				'  rain: ~',
				'beats:',
				'  - music: thunder-bed',
				'  - mira: {say: "Hush.", music: {choir: {id: choir-pad}}}',
				'  - box: {text: "…", music: {id: outro}}',
				'  - sfx: door'
			].join('\n')
		);

		expect(refs.soundRefs).toEqual([
			'choir-pad',
			'door',
			'drum-loop',
			'outro',
			'strings',
			'thunder-bed'
		]);
	});

	it('returns empty buckets for a story with no scenes', () => {
		expect(collectAssetRefs(storyOf(['one', 'two']))).toEqual({
			assetRefs: [],
			autoRefs: [],
			characterRefs: [],
			poseRefs: {},
			fxRefs: [],
			soundRefs: []
		});
	});
});

describe('particle sprites', () => {
	it('counts emit: sprite names as art, on the entry and on a beat', () => {
		const refs = collectPassageRefs(
			[
				'[scene]',
				'props:',
				'  fire: {at: 0, emit: {sprite: p-flame}}',
				'beats:',
				'  - fire: {emit: {sprite: lamp-glow}}'
			].join('\n')
		);

		expect(refs.assetRefs).toEqual(['fire', 'lamp-glow', 'p-flame']);
	});
});

it('ends on a scene that inherits from itself', () => {
	const story = storyOf(['[scene]\nfrom: city\nbg: street/day']);

	story.passages[0].name = 'city';
	expect(collectAssetRefs(story).assetRefs).toEqual(['street/day']);
});
