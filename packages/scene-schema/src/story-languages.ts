/**
 * The languages a story is translated into: `sliders.languages: 'ko'`, or `'ko, de'`.
 *
 * Names of `lang` assets, in the order their flags show. The main language is not listed.
 * A Chapbook variable for the reasons `story-bubble.ts` gives. The player never reads it:
 * publishing puts the assets it names into the manifest, and those are the languages.
 */

import {scanVarsLines, splitVarsSection} from './vars-section';

export const STORY_LANGUAGES_VAR = 'sliders.languages';

export interface LanguagesRef {
	/** Asset names. */
	names: string[];
	/** 1-indexed line within the passage. */
	line: number;
}

/** The languages one passage's vars section names. */
export function passageLanguages(text: string): LanguagesRef | undefined {
	const split = splitVarsSection(text);

	if (!split) {
		return undefined;
	}

	let found: LanguagesRef | undefined;

	for (const {line, name, value} of scanVarsLines(split.vars).declarations) {
		if (name !== STORY_LANGUAGES_VAR) {
			continue;
		}

		const raw = value.trim();
		const names = (/^(['"])(.*)\1$/.exec(raw)?.[2] ?? raw)
			.split(',')
			.map(one => one.trim())
			.filter(Boolean);

		found = names.length > 0 ? {line, names} : undefined;
	}

	return found;
}

/** The story's languages. Two passages naming some: the last, as for every story default. */
export function storyLanguages(passages: {text: string}[]): string[] {
	let found: string[] = [];

	for (const passage of passages) {
		found = passageLanguages(passage.text)?.names ?? found;
	}

	return found;
}
