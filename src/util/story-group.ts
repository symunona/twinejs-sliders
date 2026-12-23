/**
 * A story's group: one name, or none. The library draws a section per group.
 *
 * `story.group` and the server index both carry it, and both may hold nothing (older
 * client, older server) or anything (it is JSON off a wire). Read it through `groupName`.
 */

import type {Story} from '../store/stories';

/** The group's name, trimmed. `''` = no group. */
export function groupName(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

const collator = new Intl.Collator([], {numeric: true, sensitivity: 'base'});

/** By name, `Part 2` before `Part 10`. */
export function compareGroups(a: string, b: string): number {
	return collator.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}

/** Every group in use, here or on the server, in display order. */
export function groupsInUse(
	stories: Pick<Story, 'group'>[],
	index: {deleted?: boolean; group?: string | null}[] = []
): string[] {
	const names = new Set(
		[...stories, ...index.filter(entry => !entry.deleted)].map(({group}) =>
			groupName(group)
		)
	);

	names.delete('');

	return [...names].sort(compareGroups);
}
