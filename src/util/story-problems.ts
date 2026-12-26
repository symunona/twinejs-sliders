/**
 * What an importer wants the author to look at: `story.problems`. Written by the Google
 * Slides exporter (too heavy pictures, a lost sound), shown by the library and Story
 * Details. Never published: `publishStory` does not know the field.
 *
 * JSON off a wire, so read it through `storyProblems`.
 */

export interface StoryProblem {
	/** `red` = fix it. `warn` = have a look. */
	level: 'red' | 'warn';
	text: string;
	/**
	 * The scene name of the animated picture this is about, when it is too heavy. The app
	 * drops the line itself once that is fixed (`use-story-problems.ts`).
	 */
	heavy?: string;
}

/** On a story with a `red` problem. The server's list carries tags, not problems. */
export const PROBLEMS_TAG = 'problems';

/** The usable ones, red first. */
export function storyProblems(value: unknown): StoryProblem[] {
	const all = (Array.isArray(value) ? value : [])
		.filter(one => typeof one?.text === 'string' && one.text.trim() !== '')
		.map(({heavy, level, text}): StoryProblem => ({
			level: level === 'red' ? 'red' : 'warn',
			text,
			...(typeof heavy === 'string' ? {heavy} : {})
		}));

	return [
		...all.filter(({level}) => level === 'red'),
		...all.filter(({level}) => level === 'warn')
	];
}
