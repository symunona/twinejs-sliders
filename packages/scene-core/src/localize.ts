/**
 * A scene in another language: the same scene, other words (`docs/sliders/20-i18n.md`).
 *
 * Anything without a translation keeps the source words, so a half-translated story plays.
 */

import {beatLines} from '@sliders/scene-types';
import type {
	Beat,
	EntityPatchBody,
	EntityText,
	LangLine,
	Scene
} from '@sliders/scene-types';

export interface SourceLine {
	/** Key in the language's `lines`. */
	key: string;
	/** Who says it. Absent: narration, or words on the stage. */
	who?: string;
	text: string;
}

/** A beat's lines by key: the first is the beat's `id`, further speakers `id/who`. */
function beatKeys(beat: Beat): SourceLine[] {
	return beat.id === undefined
		? []
		: beatLines(beat).map(({text, who}, index) => ({
				key: index === 0 ? beat.id! : `${beat.id}/${who}`,
				text,
				...(who === undefined ? {} : {who})
		  }));
}

function* stageTexts(scene: Scene): Generator<EntityText> {
	const patches: (EntityPatchBody | null | undefined)[] = [
		...Object.values(scene.entities),
		...scene.beats.flatMap(beat => [
			'patch' in beat ? beat.patch : undefined,
			...(beat.with ?? []).map(part => part.patch)
		])
	];

	for (const patch of patches) {
		if (patch?.text) {
			yield patch.text;
		}
	}
}

/** Every line of a scene a language can translate, in written order. */
export function sourceLines(scene: Scene): SourceLine[] {
	const out: SourceLine[] = [];

	for (const {id, say} of stageTexts(scene)) {
		if (id !== undefined && say !== undefined) {
			out.push({key: id, text: say});
		}
	}

	return [...out, ...scene.beats.flatMap(beatKeys)].filter(
		line => line.text.trim() !== ''
	);
}

const LINK = /\[\[/;

/** The scene with the words of `lines`. The input is not touched. */
export function localizeScene(
	scene: Scene,
	lines: Readonly<Record<string, LangLine>> | undefined
): Scene {
	if (!lines) {
		return scene;
	}

	const say = (key: string, source: string): string => {
		const text = Object.prototype.hasOwnProperty.call(lines, key)
			? lines[key]?.text
			: undefined;

		// A bubble link's words are also its name: translated, it would lead nowhere and
		// strand the reader. Such a line stays in the source language.
		return !text || LINK.test(source) || LINK.test(text) ? source : text;
	};
	const patched = <T extends EntityPatchBody | null | undefined>(patch: T): T => {
		const text = patch?.text;

		return text?.id !== undefined && text.say !== undefined
			? ({...patch, text: {...text, say: say(text.id, text.say)}} as T)
			: patch;
	};
	const beats = scene.beats.map((beat): Beat => {
		const out = {...beat};
		const keys = new Map(beatKeys(beat).map(line => [line.who, line]));
		const spoken = (who: string | undefined, source: string) => {
			const line = keys.get(who);

			return line ? say(line.key, source) : source;
		};

		if (out.kind === 'box') {
			out.text = spoken(undefined, out.text);
		} else if (out.kind === 'say') {
			out.text = spoken(out.who, out.text);
		}

		if ((out.kind === 'say' || out.kind === 'set') && out.patch) {
			out.patch = patched(out.patch);
		}

		if (out.with) {
			out.with = out.with.map(part => ({
				...part,
				...(part.text === undefined ? {} : {text: spoken(part.who, part.text)}),
				...(part.patch ? {patch: patched(part.patch)} : {})
			}));
		}

		return out;
	});

	return {
		...scene,
		beats,
		entities: Object.fromEntries(
			Object.entries(scene.entities).map(([id, patch]) => [id, patched(patch)])
		)
	};
}
