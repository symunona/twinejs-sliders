import {parseScene} from '@sliders/scene-schema';
import {speakersOf, speakerStyle} from '../speaker-style';

const {beats} = parseScene(
	'beats:\n  - mira: {say: Hi, as: comms, bubble: {tail: [0.1, 0.2], w: 0.5}}\n  - joren: Yo.\n  - box: {text: Later, as: title}\n'
).scene;

describe('speakerStyle', () => {
	it('is the nearest line of the same speaker, without its aimed tail', () => {
		expect(speakerStyle(beats, 3, 'mira')).toEqual({as: 'comms', w: 0.5});
		expect(speakerStyle(beats, 3, 'box')).toEqual({as: 'title'});
	});

	it('is nothing for somebody who has not spoken', () => {
		expect(speakerStyle(beats, 3, 'ana')).toBeUndefined();
	});
});

it('lists who speaks, without the narrator', () => {
	expect(speakersOf(beats)).toEqual(['mira', 'joren']);
});
