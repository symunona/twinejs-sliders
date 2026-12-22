import {fromLoopError} from '../index';

const scene = (from?: string) =>
	`mood: x\n--\n[scene]\n${from === undefined ? '' : `from: ${from}\n`}bg: b\n`;
const story = (from: Record<string, string | undefined>) =>
	Object.entries(from).map(([name, ref]) => ({name, text: scene(ref)}));

function check(name: string, from: Record<string, string | undefined>) {
	return fromLoopError(name, scene(from[name]), story(from));
}

describe('fromLoopError', () => {
	it.each(['city', 'City', 'city@enter', 'city   # its EXIT state', "'city'"])(
		'catches a scene inheriting from itself: from: %s',
		ref => {
			const error = check('city', {city: ref});

			expect(error).toMatchObject({
				code: 'from-cycle',
				line: 4,
				message: 'This scene inherits from itself.',
				severity: 'error'
			});
		}
	);

	it('fixes only the value, and keeps the comment', () => {
		const text = scene('city xtx   # its EXIT state');
		const {fix} = fromLoopError('city xtx', text, [])!;
		const line = text.split('\n')[fix!.line - 1];

		expect(line.slice(fix!.col - 1, fix!.endCol! - 1)).toBe(fix!.replaces);
		expect(
			line.slice(0, fix!.col - 1) + fix!.text + line.slice(fix!.endCol! - 1)
		).toBe('from: ~   # its EXIT state');
	});

	it('names the whole circle', () => {
		expect(check('a', {a: 'b', b: 'c', c: 'a'})?.message).toBe(
			'from: goes in a circle: a → b → c → a.'
		);
	});

	it('leaves chains, diamonds, unknown names and loops further up alone', () => {
		const from = {a: undefined, b: 'a', c: 'a', d: 'c', e: 'gone', x: 'y', y: 'y'};

		for (const name of ['a', 'b', 'c', 'd', 'e', 'x']) {
			expect(check(name, from)).toBeUndefined();
		}
	});

	it('reads the text being typed, not the saved one', () => {
		expect(fromLoopError('a', scene(), story({a: 'a'}))).toBeUndefined();
	});
});
