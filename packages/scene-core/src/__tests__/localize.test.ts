import {parseScene} from '@sliders/scene-schema';
import {beatLines} from '@sliders/scene-types';
import {localizeScene, sourceLines} from '../localize';

const {errors, scene} = parseScene(`props:
  sign: {at: 0, text: {say: OPEN, id: s1, as: caption}}
  bare: {at: 0.5, text: {say: EXIT}}
beats:
  - mira: "Hello"
    id: b1
  - mira: {say: "One", at: 0.2}
    joren: "Two"
    id: b2
    dur: 2
  - box: {text: "", dur: 1}
    mira: "Over an empty box"
    id: b3
  - sign: {text: {say: CLOSED, id: s2}}
  - mira: "Will you [[stay->Tavern]]?"
    id: b4
  - mira: "No id"
`);

const lines = {
	b1: {text: '안녕'},
	b2: {text: '하나'},
	'b2/joren': {text: '둘'},
	'b3/mira': {text: '빈 상자 위'},
	b4: {text: '[[남을래->stay]]?'},
	s1: {text: '열림'},
	s2: {text: '닫힘'}
};

const words = (from: typeof scene) =>
	from.beats.map(beat => beatLines(beat).map(line => line.text));

it('reads ids without complaint', () => {
	expect(errors).toEqual([]);
	expect(scene.beats.map(beat => beat.id)).toEqual([
		'b1',
		'b2',
		'b3',
		undefined,
		'b4',
		undefined
	]);
	expect(scene.beats[1].dur).toBe(2);
});

it('lists what a language can translate, empty words left out', () => {
	expect(sourceLines(scene).map(line => line.key)).toEqual([
		's1',
		's2',
		'b1',
		'b2',
		'b2/joren',
		'b3/mira',
		'b4'
	]);
});

it('swaps the words and nothing else', () => {
	const before = JSON.stringify(scene);
	const ko = localizeScene(scene, lines);

	expect(words(ko)).toEqual([
		['안녕'],
		['하나', '둘'],
		['', '빈 상자 위'],
		[],
		// A link's words are its name: translated it would lead nowhere.
		['Will you [[stay->Tavern]]?'],
		['No id']
	]);
	expect(ko.entities.sign?.text).toEqual({as: 'caption', id: 's1', say: '열림'});
	expect(ko.entities.bare?.text?.say).toBe('EXIT');
	expect((ko.beats[3] as {patch: {text: {say: string}}}).patch.text.say).toBe('닫힘');
	expect((ko.beats[1] as {patch: unknown}).patch).toEqual(
		(scene.beats[1] as {patch: unknown}).patch
	);
	expect(JSON.stringify(scene)).toBe(before);
});

it('plays the source where there is no translation', () => {
	expect(localizeScene(scene, undefined)).toBe(scene);
	expect(words(localizeScene(scene, {b1: {text: ''}}))).toEqual(words(scene));
});
