/**
 * A scene's one way out, for the full-stage click (spec 02, "Full-stage click").
 *
 * Ways out = the `links:` map (already `if:`-filtered by the modifier, so a gated link that
 * failed is not one) plus every entity `link:` on the scene's FINAL stage. Counted by
 * target passage: a door and a list entry that both go to `Street` are one way out.
 * Two or more = a choice, and the stage cannot guess which: `undefined`.
 * A web page (`link: https://…`) opens beside the story and is never a way out.
 *
 * Except the way ON: with `linkList: {show: never}`, a `links:` entry that no entity and no
 * bubble uses is drawn nowhere, so the stage click is the only thing that can follow it.
 * Exactly one such target wins over the doors: a slide with a HELP button still turns.
 */

import {scanWikiLinks} from '@sliders/scene-schema';
import {beatLines, isExternalUrl, type Scene, type Stage} from '@sliders/scene-types';

export interface WayOut {
	/** What `followLink` takes: a `links:` entry name, or the passage itself. */
	name: string;
	/** Set for a direct passage name (`link: Cellar`). */
	to?: string;
}

/** Live `links:` entries the reader can see nowhere. Empty unless `show: never`. */
export function undrawnLinks(
	links: Record<string, string>,
	scene: Pick<Scene, 'beats' | 'linkList'> | undefined,
	states: Stage[]
): string[] {
	if (scene?.linkList?.show !== 'never') {
		return [];
	}

	const used = new Set<string>();

	for (const stage of states) {
		for (const entity of Object.values(stage.entities)) {
			if (entity.link?.name !== undefined) {
				used.add(entity.link.name);
			}
		}
	}

	for (const beat of scene.beats ?? []) {
		for (const line of beatLines(beat)) {
			for (const wiki of scanWikiLinks(line.text)) {
				used.add(wiki.name);
			}
		}
	}

	return Object.keys(links).filter(name => !used.has(name));
}

export function soleWayOut(
	links: Record<string, string>,
	final: Stage | undefined,
	canonical: (passage: string) => string = name => name,
	undrawn: string[] = []
): WayOut | undefined {
	const ways = new Map<string, WayOut>();
	const add = (to: string, way: WayOut) => {
		if (isExternalUrl(to)) {
			return;
		}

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

	if (ways.size === 1) {
		return [...ways.values()][0];
	}

	const next = undrawn.filter(name => !isExternalUrl(links[name]));
	const on = new Set(next.map(name => canonical(links[name]).toLowerCase()));

	return on.size === 1 ? {name: next[0]} : undefined;
}
