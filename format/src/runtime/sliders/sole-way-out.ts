/**
 * A scene's one way out, for the full-stage click (spec 02, "Full-stage click").
 *
 * Ways out = the `links:` map (already `if:`-filtered by the modifier, so a gated link that
 * failed is not one) plus every entity `link:` on the scene's FINAL stage. Counted by
 * target passage: a door and a list entry that both go to `Street` are one way out.
 * Two or more = a choice, and the stage cannot guess which: `undefined`.
 */

import type {Stage} from '@sliders/scene-types';

export interface WayOut {
	/** What `followLink` takes: a `links:` entry name, or the passage itself. */
	name: string;
	/** Set for a direct passage name (`link: Cellar`). */
	to?: string;
}

export function soleWayOut(
	links: Record<string, string>,
	final: Stage | undefined,
	canonical: (passage: string) => string = name => name
): WayOut | undefined {
	const ways = new Map<string, WayOut>();
	const add = (to: string, way: WayOut) => {
		const key = canonical(to).toLowerCase();

		if (!ways.has(key)) {
			ways.set(key, way);
		}
	};

	for (const [name, to] of Object.entries(links)) {
		add(to, {name});
	}

	for (const entity of Object.values(final?.entities ?? {})) {
		const link = entity.link;

		if (!link) {
			continue;
		}

		if (link.name !== undefined) {
			const to = links[link.name];

			if (to) {
				add(to, {name: link.name});
			}
		} else if (link.to) {
			add(link.to, {name: link.to, to: link.to});
		}
	}

	return ways.size === 1 ? [...ways.values()][0] : undefined;
}
