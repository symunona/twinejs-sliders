import {parseScene} from '../index';

const parse = (body: string) => {
	const {errors, scene} = parseScene(`props:\n  quiz: ${body}\n`);

	return {errors: errors.map(e => `${e.severity}: ${e.message}`), quiz: scene.entities.quiz};
};

describe('group:', () => {
	it('reads the pictures in order, at: from the group', () => {
		const {errors, quiz} = parse(
			'{at: [0.6, -0.4], group: {logo: {ref: kahoot-logo, at: 0.2, crop: {w: 0.5}}, hand: {rot: 12, flip: true}}}'
		);

		expect(errors).toEqual([]);
		expect(quiz?.group).toEqual([
			{at: {x: 0.2, y: 0}, crop: {h: 1, w: 0.5, x: 0, y: 0}, id: 'logo', ref: 'kahoot-logo'},
			{at: {x: 0, y: 0}, flip: true, id: 'hand', ref: 'hand', rot: 12}
		]);
	});

	it('takes no group in a group, and keeps the rest', () => {
		const {errors, quiz} = parse('{group: {a: {at: 0, group: {b: {at: 0}}}}}');

		expect(errors).toEqual(['error: A group cannot hold another group.']);
		expect(quiz?.group?.map(m => m.id)).toEqual(['a']);
	});

	it('refuses what only a whole entity can do, and registers no link for it', () => {
		const text = 'props:\n  quiz: {group: {a: {at: 0, link: Cellar}}}\n';
		const result = parseScene(text);

		expect(result.errors.map(e => e.message)).toEqual([
			"'link' does not work on a picture in a group."
		]);
		expect(result.entityLinkSpans).toEqual([]);
	});

	it('warns about picture keys on the group and drops them', () => {
		const {errors, quiz} = parse('{ref: x, crop: {w: 0.5}, group: {a: {at: 0}}}');

		expect(errors).toEqual([
			"warning: 'ref' does nothing on a group.",
			"warning: 'crop' does nothing on a group."
		]);
		expect(quiz).toMatchObject({ref: 'quiz'});
		expect(quiz).not.toHaveProperty('crop');
	});

	it('is not for beats', () => {
		const {errors} = parseScene(
			'props:\n  quiz: {group: {a: {at: 0}}}\nbeats:\n  - quiz: {at: 0.1, group: {b: {at: 0}}}\n'
		);

		expect(errors.map(e => e.message)).toEqual(['A beat cannot change what is in a group.']);
	});

	it.each(['[]', '{}', '3', '{a: 1}'])('refuses group: %s', value => {
		expect(parse(`{group: ${value}}`).quiz).not.toHaveProperty('group');
		expect(parse(`{group: ${value}}`).errors).toHaveLength(1);
	});
});
