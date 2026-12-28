/**
 * The lines of a story a language can translate (docs/sliders/20-i18n.md). Shared by the
 * Translations window and `scripts/story-lang.ts`.
 */

import type {AssetRecord, LibraryEngine} from '@sliders/asset-library';
import {sourceLines} from '@sliders/scene-core';
import type {SourceLine} from '@sliders/scene-core';
import {stampLineIds} from '@sliders/scene-edit';
import {extractSceneBlock} from '@sliders/scene-index';
import {parseScene, storyLanguages} from '@sliders/scene-schema';

export interface StoryLine extends SourceLine {
	/** Name of the passage it is in. */
	passage: string;
}

type Texts = {name: string; text: string};

/** What the player does with a line like this: a `[[link]]` keeps it in the main language. */
export function hasLink(text: string): boolean {
	return /\[\[/.test(text);
}

export function linesOf(passages: readonly Texts[]): StoryLine[] {
	return passages.flatMap(passage => {
		const block = extractSceneBlock(passage.text);

		return block
			? sourceLines(parseScene(block.text).scene).map(line => ({
					...line,
					passage: passage.name
			  }))
			: [];
	});
}

function newId(taken: Set<string>): string {
	for (;;) {
		// A letter first: `1e3` and `0755` are numbers in YAML.
		const id =
			'abcdefghijkmnpqrstuvwxyz'[Math.floor(Math.random() * 24)] +
			Math.random().toString(36).slice(2, 5).padEnd(3, 'x');

		// Nor `null`, `true`: no such words of four with a digit in them.
		if (/\d/.test(id) && !taken.has(id)) {
			taken.add(id);
			return id;
		}
	}
}

function stampText(text: string, mint: () => string): string {
	const block = extractSceneBlock(text);

	return block
		? text.slice(0, block.offset) +
				stampLineIds(block.text, mint) +
				text.slice(block.offset + block.text.length)
		: text;
}

/** The passages with an `id:` on every line. One with nothing to stamp is the same object. */
export function stampPassages<T extends Texts>(passages: readonly T[]): T[] {
	const taken = new Set(linesOf(passages).map(line => line.key.split('/')[0]));

	return passages.map(passage => {
		const text = stampText(passage.text, () => newId(taken));

		return text === passage.text ? passage : {...passage, text};
	});
}

/** Ids this passage still needs. */
export function unstampedLines(passage: Texts): number {
	let count = 0;

	stampText(passage.text, () => `x${count++}`);
	return count;
}

/** The story's translation: one it names (that may be in a shared collection), else its own. */
export function langAssetOf(
	engine: LibraryEngine,
	story: {id: string; passages: {text: string}[]},
	lang: string
): AssetRecord | undefined {
	const resolver = engine.resolver(story.id);
	const own = engine.binding(story.id)?.own;

	return [
		...storyLanguages(story.passages).map(name => resolver.asset(name)),
		...(own ? engine.assets(own) : [])
	].find(asset => asset?.kind === 'lang' && asset.lang === lang);
}
