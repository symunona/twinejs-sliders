/**
 * Tags as the story list sorts and filters by them.
 *
 * A tag like `ver:bc1d1bd` is a value in a namespace (`ver`). Tools write those, one per
 * export, so a library grows dozens. They go last on a card and share one menu in the
 * filter, instead of a chip each.
 */

/** `ver` for `ver:bc1d1bd`; undefined for a plain tag. */
export function tagNamespace(tag: string): string | undefined {
	const colon = tag.indexOf(':');

	return colon > 0 && colon < tag.length - 1 ? tag.slice(0, colon) : undefined;
}

/** Plain tags first, in the order given; namespaced ones after them. */
export function sortTagsForDisplay(tags: string[]): string[] {
	return [
		...tags.filter(tag => !tagNamespace(tag)),
		...tags.filter(tag => tagNamespace(tag))
	];
}

/**
 * Does something with these tags pass the filter? Any of the plain tags picked, and any of
 * the values picked in each namespace: `gslides` + `ver:a` + `ver:b` is "gslides, from a
 * or b".
 */
export function matchesTagFilter(tags: string[], filter: string[]): boolean {
	const groups = new Map<string, boolean>();

	for (const wanted of filter) {
		const group = tagNamespace(wanted) ?? '';

		groups.set(group, !!groups.get(group) || tags.includes(wanted));
	}

	return [...groups.values()].every(matched => matched);
}

export interface TagCount {
	count: number;
	tag: string;
}

export interface TagFilterOptions {
	/** Most used first. */
	plain: TagCount[];
	namespaces: {name: string; tags: TagCount[]}[];
}

/**
 * What the filter offers. A tag in `filter` is offered even when nothing has it any more:
 * the filter is saved, and one that cannot be seen cannot be taken off.
 */
export function tagFilterOptions(
	tagLists: string[][],
	filter: string[] = []
): TagFilterOptions {
	const counts = new Map<string, number>(filter.map(tag => [tag, 0]));

	for (const tags of tagLists) {
		for (const tag of new Set(tags)) {
			counts.set(tag, (counts.get(tag) ?? 0) + 1);
		}
	}

	const all = [...counts]
		.map(([tag, count]) => ({count, tag}))
		.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
	const namespaces = new Map<string, TagCount[]>();

	for (const item of all) {
		const name = tagNamespace(item.tag);

		if (name) {
			namespaces.set(name, [...(namespaces.get(name) ?? []), item]);
		}
	}

	return {
		namespaces: [...namespaces]
			.map(([name, tags]) => ({name, tags}))
			.sort((a, b) => a.name.localeCompare(b.name)),
		plain: all.filter(item => !tagNamespace(item.tag))
	};
}
