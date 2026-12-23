/** The story's `sliders.languages` line, from the editor's side. */

import {STORY_LANGUAGES_VAR, passageLanguages} from '@sliders/scene-schema';
import {replaceVarsLines} from './story-bubble';

/** The passage with its languages set to `names`, or the line gone. */
export function writeStoryLanguages(text: string, names: string[]): string {
	return replaceVarsLines(
		text,
		new Set([STORY_LANGUAGES_VAR]),
		names.length > 0
			? [`${STORY_LANGUAGES_VAR}: ${JSON.stringify(names.join(', '))}`]
			: []
	);
}

/** Follow an asset rename into the languages line. */
export function renameStoryLanguage(
	text: string,
	oldName: string,
	newName: string
): string {
	const names = passageLanguages(text)?.names;

	return names?.includes(oldName)
		? writeStoryLanguages(
				text,
				names.map(name => (name === oldName ? newName : name))
		  )
		: text;
}
