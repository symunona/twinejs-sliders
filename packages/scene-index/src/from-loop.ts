import {parseScene} from '@sliders/scene-schema';
import {matchPassageName} from '@sliders/scene-types';
import type {SceneError, SceneFix} from '@sliders/scene-types';
import {extractSceneBlock} from './extract-scene-block';
import {splitSceneRef} from './index';
import type {IndexedPassage} from './index';

/** Where the block's `from:` value is written, 1-indexed in passage lines. */
function fromValue(text: string, from: string): SceneFix | undefined {
	const block = extractSceneBlock(text);
	const lines = block?.text.split('\n') ?? [];

	for (const [at, line] of lines.entries()) {
		const match = /^([ \t]*from[ \t]*:[ \t]*)(.*?)[ \t]*(?:[ \t]#.*)?$/.exec(line);

		if (match && match[2].replace(/^(['"])(.*)\1$/, '$2').trim() === from.trim()) {
			const col = match[1].length + 1;

			return {
				col,
				endCol: col + match[2].length,
				label: 'Inherit nothing (from: ~)',
				line: block!.lineOffset + at + 1,
				replaces: match[2],
				text: '~'
			};
		}
	}

	return undefined;
}

/**
 * The error for a scene whose `from:` leads back to itself, directly or through others.
 * `undefined` when it does not. `text` is what the author is typing, so it wins over the
 * copy in `passages`. A scene that merely inherits from a loop is not blamed for it.
 */
export function fromLoopError(
	name: string,
	text: string,
	passages: IndexedPassage[]
): SceneError | undefined {
	const texts = new Map(passages.map(passage => [passage.name, passage.text]));

	texts.set(name, text);

	const fromOf = (passage: string): string | undefined => {
		const block = extractSceneBlock(texts.get(passage)!);

		return block ? parseScene(block.text).scene.from : undefined;
	};
	const own = fromOf(name);
	const chain = [name];
	let from = own;

	while (from !== undefined) {
		const next = matchPassageName(texts.keys(), splitSceneRef(from).id);

		if (next === name) {
			const fix = fromValue(text, own!);

			return {
				code: 'from-cycle',
				col: fix?.col ?? 1,
				endCol: fix?.endCol,
				fix,
				hint: 'Pick another scene, or from: ~ to inherit nothing.',
				line: fix?.line ?? (extractSceneBlock(text)?.lineOffset ?? 0) + 1,
				message:
					chain.length === 1
						? 'This scene inherits from itself.'
						: `from: goes in a circle: ${[...chain, name].join(' → ')}.`,
				severity: 'error'
			};
		}

		if (next === undefined || chain.includes(next)) {
			return undefined;
		}

		chain.push(next);
		from = fromOf(next);
	}

	return undefined;
}
