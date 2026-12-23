/**
 * Give every line of a scene the `id:` a translation is kept under (spec 20).
 *
 * Splices only, like every writer here. A line that has an id keeps it: that is what keeps
 * its translation when the words around it change.
 */

import {isMap, isScalar} from 'yaml';
import type {Pair, YAMLMap} from 'yaml';
import {
	beatsSeqOf,
	findPair,
	keyName,
	lineEndAt,
	lineStartAt,
	pairEnd,
	parseBlock,
	rangeOf,
	trimEnd
} from './locate';
import type {TextEdit} from './types';
import {insertIntoMap} from './write';

const ENTITY_MAPS = ['cast', 'props', 'entities'];

function pairsOf(node: unknown): Pair<unknown, unknown>[] {
	return isMap(node) ? ((node as YAMLMap).items as Pair<unknown, unknown>[]) : [];
}

/** Words, not nothing: a `box: ""` clears the box and has none to translate. */
function hasWords(node: unknown): boolean {
	return (
		isScalar(node) &&
		node.value !== null &&
		String(node.value).trim() !== ''
	);
}

/** Does this beat key put words on screen? `who: "hi"`, `who: {say:}`, `box: {text:}`. */
function speaks(key: string, value: unknown): boolean {
	if (isMap(value)) {
		return hasWords(
			findPair(value as YAMLMap, key === 'box' ? 'text' : 'say')?.value
		);
	}

	return typeof (value as {value?: unknown} | null)?.value === 'string' && hasWords(value);
}

/** Beat keys whose value is a word but not one the reader sees. */
const SILENT = ['wait', 'fx', 'sfx', 'mark', 'bg', 'music', 'dur', 'ease', 'if', 'id'];

/**
 * `id:` on its own line under a beat's keys. Not `insertIntoMap`: a beat's first key shares
 * its line with the dash, so the line's indent is not the key's.
 */
function beatId(text: string, map: YAMLMap, id: string): TextEdit | undefined {
	const pairs = pairsOf(map);
	const first = rangeOf(pairs[0]?.key);
	const end = pairs.length > 0 ? pairEnd(pairs[pairs.length - 1]) : undefined;

	if (!first || end === undefined) {
		return undefined;
	}

	if (map.flow) {
		return {from: end, insert: `, id: ${id}`, to: end};
	}

	const at = lineEndAt(text, trimEnd(text, end, first[0]));
	const indent = text
		.slice(lineStartAt(text, first[0]), first[0])
		.replace(/[^\t]/g, ' ');

	return {from: at, insert: `\n${indent}id: ${id}`, to: at};
}

/**
 * The scene block with ids. `mint` hands out a fresh one, unique in the STORY: this sees one
 * scene. Unchanged text comes back when there is nothing to stamp or the YAML is broken.
 */
export function stampLineIds(text: string, mint: () => string): string {
	const parsed = parseBlock(text);

	if (!parsed) {
		return text;
	}

	const edits: TextEdit[] = [];
	const push = (edit: TextEdit | undefined) => {
		if (edit) {
			edits.push(edit);
		}
	};
	const stampText = (body: unknown) => {
		const node = isMap(body) ? findPair(body as YAMLMap, 'text')?.value : undefined;

		if (isMap(node)) {
			const map = node as YAMLMap;

			if (hasWords(findPair(map, 'say')?.value) && !findPair(map, 'id')) {
				push(insertIntoMap(parsed, map, 'id', mint()));
			}
		} else if (hasWords(node)) {
			const range = rangeOf(node);

			if (range) {
				const {value} = node as {value: unknown};

				push({
					from: range[0],
					insert: `{say: ${JSON.stringify(String(value))}, id: ${mint()}}`,
					to: range[1]
				});
			}
		}
	};

	for (const name of ENTITY_MAPS) {
		for (const pair of pairsOf(findPair(parsed.root, name)?.value)) {
			stampText(pair.value);
		}
	}

	for (const item of beatsSeqOf(parsed)?.items ?? []) {
		let spoken = false;

		for (const pair of pairsOf(item)) {
			const key = keyName(pair) ?? '';

			if (SILENT.includes(key)) {
				continue;
			}

			spoken = spoken || speaks(key, pair.value);

			if (key !== 'box') {
				stampText(pair.value);
			}
		}

		if (spoken && !findPair(item as YAMLMap, 'id')) {
			push(beatId(text, item as YAMLMap, mint()));
		}
	}

	// Last first, so an earlier offset still holds. At one offset the inner map's goes in
	// first: it was pushed first and must end up in front.
	return edits
		.map((edit, order) => ({edit, order}))
		.sort((a, b) => b.edit.from - a.edit.from || b.order - a.order)
		.reduce(
			(out, {edit}) => out.slice(0, edit.from) + edit.insert + out.slice(edit.to),
			text
		);
}
