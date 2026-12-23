import {sourceLines} from '@sliders/scene-core';
import {parseScene} from '@sliders/scene-schema';
import {stampLineIds} from '..';

function minter() {
	let next = 0;

	return () => `x${next++}`;
}

const SCENE = `# a note
props:
  t00: {at: [0, 0], text: {say: "UP\\n& ON", as: title, w: 0.3}, opacity: 0}
  t01: {at: 0, text: NO ENTRY}
  t02:
    at: 0
    text: a, b
  u01: {ref: lamp, at: 0}
beats:
  - wait: 1
  - voice: {say: "HI", as: impact, bubble: {at: [0.1, 0.2]}}
  - u01: {opacity: 1, dur: 1}
    voice: "THERE"  # shouted
    box: {text: "", dur: 1}
  - box: {text: "", dur: 0.05}
  - sfx: door
  - t00: {text: {say: DOWN}}
  - {box: "Night.", if: late}
`;

it('gives every line one, and only lines', () => {
	const out = stampLineIds(SCENE, minter());
	const {errors, scene} = parseScene(out);

	expect(errors).toEqual([]);
	expect(sourceLines(scene).map(line => line.text)).toEqual([
		'UP\n& ON',
		'NO ENTRY',
		'a, b',
		'DOWN',
		'HI',
		'THERE',
		'Night.'
	]);
	expect(new Set(sourceLines(scene).map(line => line.key)).size).toBe(7);
	expect(scene.beats.map(beat => Boolean(beat.id))).toEqual([
		false,
		true,
		true,
		false,
		false,
		false,
		true
	]);
	expect(out).toContain('# a note');
	expect(out).toContain('"THERE"  # shouted');
});

it('changes nothing but the ids', () => {
	const strip = (text: string) =>
		JSON.stringify(parseScene(text).scene, (key, value) =>
			key === 'id' && /^x\d+$/.test(value) ? undefined : value
		);

	expect(strip(stampLineIds(SCENE, minter()))).toBe(strip(SCENE));
});

it('keeps the ids that are there', () => {
	const once = stampLineIds(SCENE, minter());

	expect(stampLineIds(once, () => 'never')).toBe(once);
});

it('leaves broken YAML alone', () => {
	expect(stampLineIds('- just\n- a list', minter())).toBe('- just\n- a list');
});
