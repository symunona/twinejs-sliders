import orderBy from 'lodash/orderBy';
import type {StoryIndexEntry} from '../../store/persistence/server/server.types';
import type {Story} from '../../store/stories';
import {compareGroups, groupName} from '../../util/story-group';

/** One card: a story that is here, or one only the server has. */
export type StoryListItem =
	| {entry?: StoryIndexEntry; id: string; story: Story}
	| {entry: StoryIndexEntry; id: string; story?: undefined};

export interface StorySection {
	/** `''` for the stories without a group. */
	group: string;
	items: StoryListItem[];
}

/**
 * The library as one section per group: groups by name, stories without one last. Inside,
 * the order picked under View > Sort By, server-only stories in between the others.
 *
 * `landed` are the server rows of stories checked out since the library was opened. They
 * keep sorting by the row's date, so the tile stays under the pointer.
 */
export function storySections(
	stories: Story[],
	ghosts: StoryIndexEntry[],
	sort: 'date' | 'name',
	landed: Record<string, StoryIndexEntry> = {}
): StorySection[] {
	const here = new Set(stories.map(story => story.id));
	const items: StoryListItem[] = [
		...stories.map(story => ({entry: landed[story.id], id: story.id, story})),
		...ghosts
			.filter(entry => !here.has(entry.id))
			.map(entry => ({entry, id: entry.id}))
	];
	const sorted =
		sort === 'name'
			? orderBy(items, item => (item.story ?? item.entry)!.name)
			: orderBy(
					items,
					({entry, story}) =>
						entry
							? Date.parse((landed[entry.id] ?? entry).updatedAt)
							: story!.lastUpdate.getTime(),
					'desc'
				);
	const byGroup = new Map<string, StoryListItem[]>();

	for (const item of sorted) {
		const group = groupName((item.story ?? item.entry)!.group);
		const list = byGroup.get(group);

		if (list) {
			list.push(item);
		} else {
			byGroup.set(group, [item]);
		}
	}

	return [...byGroup]
		.map(([group, items]) => ({group, items}))
		.sort((a, b) =>
			a.group && b.group
				? compareGroups(a.group, b.group)
				: a.group
					? -1
					: b.group
						? 1
						: 0
		);
}
