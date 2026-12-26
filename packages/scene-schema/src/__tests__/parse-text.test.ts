import {parseScene} from '../parse-scene';
import {applyScene, linePage, runBeats, wordsBeat} from '@sliders/scene-core';

const parse = (text: string) => parseScene(text);

describe('text: on an entity', () => {
	it('takes the short and the long form', () => {
		const {errors, scene} = parse(
			'props:\n  a: {text: NO ENTRY}\n  b: {text: {say: HI, as: caption, w: 0.2, name: LOG}}\n'
		);

		expect(errors).toEqual([]);
		expect(scene.entities.a?.text).toEqual({say: 'NO ENTRY'});
		expect(scene.entities.b?.text).toEqual({as: 'caption', name: 'LOG', say: 'HI', w: 0.2});
	});

	it('merges per key across beats and clears with ~', () => {
		const {scene} = parse(
			'props:\n  a: {text: {say: ONE, as: title}}\nbeats:\n  - a: {text: TWO}\n  - a: {text: ~}\n'
		);
		const states = runBeats(applyScene(undefined as never, scene), scene.beats);

		expect(states[1].entities.a.text).toEqual({as: 'title', say: 'TWO'});
		expect(states[2].entities.a.text).toBeUndefined();
	});

	it('takes an indent per line, and turns down what is none', () => {
		const {errors, scene} = parse(
			'props:\n  a: {text: {say: "1. A\\n\\nB", indent: [[0.8, 2.4], ~, 2.4]}}\n'
		);

		expect(errors).toEqual([]);
		expect(scene.entities.a?.text?.indent).toEqual([[0.8, 2.4], null, 2.4]);
		expect(parse('props:\n  a: {text: {say: A, indent: [[1]]}}\n').errors[0].code).toBe('bad-value');
		expect(parse('props:\n  a: {text: {say: A, indent: 2}}\n').errors[0].code).toBe('bad-value');
	});

	it('names an unknown key', () => {
		expect(parse('props:\n  a: {text: {say: HI, place: top}}\n').errors[0].message).toBe(
			"Unknown text key 'place'."
		);
	});
});

describe('wait: click', () => {
	const {errors, scene} = parse(
		'beats:\n  - mira: One.\n  - wait: click\n  - mira: Two.\n  - joren: Three.\n  - mira: Four.\n'
	);

	it('parses, and keeps the words of the line before', () => {
		expect(errors).toEqual([]);
		expect(scene.beats[1]).toEqual({click: true, index: 1, kind: 'wait', seconds: 0});
		expect(wordsBeat(scene.beats, 1)).toBe(scene.beats[0]);
		expect(wordsBeat(scene.beats, 2)).toBe(scene.beats[2]);
	});

	it('numbers a run of lines, ended by another speaker', () => {
		expect(linePage(scene.beats, 0, 'mira')).toBe('1/2');
		expect(linePage(scene.beats, 2, 'mira')).toBe('2/2');
		expect(linePage(scene.beats, 4, 'mira')).toBeUndefined();
	});
});
