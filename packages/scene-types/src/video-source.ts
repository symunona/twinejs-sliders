/**
 * Videos are LINKED, never stored: an entity with `video: {url}` is a video. This file is
 * the one place that decides what a url is and how it can be driven.
 */

import {beatParts} from './index';
import type {EntityId, Scene} from './index';

/** Natural size of a url video. `scale: 1` = the whole 16:9 stage. Origin = its centre. */
export const VIDEO_SIZE = {h: 1080, w: 1920} as const;

export type VideoSource =
	| {type: 'file'; url: string}
	/** Driven over postMessage (`enablejsapi`). `start` in seconds. */
	| {type: 'youtube'; id: string; start: number; thumbnail: string; url: string}
	/** Drive's own preview page. NO control API: the reader presses its play button. */
	| {type: 'drive'; id: string; embed: string; url: string};

const YOUTUBE_ID = /^[\w-]{11}$/;

/** `90`, `90s`, `1m30s`, `1h2m3s` -> seconds. */
function startSeconds(raw: string | null): number {
	const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(raw ?? '');

	return match
		? Number(match[1] ?? 0) * 3600 +
				Number(match[2] ?? 0) * 60 +
				Number(match[3] ?? 0)
		: 0;
}

/** Undefined = not an http(s) address. */
export function videoSource(raw: string | undefined): VideoSource | undefined {
	let url: URL;

	try {
		url = new URL((raw ?? '').trim());
	} catch (error) {
		return undefined;
	}

	if (url.protocol !== 'https:' && url.protocol !== 'http:') {
		return undefined;
	}

	const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
	const path = url.pathname.split('/').filter(Boolean);

	if (
		host === 'youtu.be' ||
		host === 'youtube.com' ||
		host === 'youtube-nocookie.com'
	) {
		const id =
			host === 'youtu.be'
				? path[0]
				: ['embed', 'live', 'shorts', 'v'].includes(path[0])
				? path[1]
				: url.searchParams.get('v') ?? undefined;

		if (id && YOUTUBE_ID.test(id)) {
			return {
				id,
				start: startSeconds(
					url.searchParams.get('t') ?? url.searchParams.get('start')
				),
				thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
				type: 'youtube',
				url: url.href
			};
		}
	}

	if (host === 'drive.google.com') {
		const at = path.indexOf('d');
		const id =
			path[0] === 'file' && at > 0 ? path[at + 1] : url.searchParams.get('id');

		if (id && /^[\w-]+$/.test(id)) {
			// An old link-shared file needs its resource key along with the id.
			const key = url.searchParams.get('resourcekey');

			return {
				embed:
					`https://drive.google.com/file/d/${id}/preview` +
					(key ? `?resourcekey=${encodeURIComponent(key)}` : ''),
				id,
				type: 'drive',
				url: url.href
			};
		}
	}

	return {type: 'file', url: url.href};
}

/**
 * The YouTube player page. `controls` and `loop` are only settable here, so changing either
 * reloads it. A single video loops only as a playlist of itself.
 */
export function youtubeEmbed(
	source: Extract<VideoSource, {type: 'youtube'}>,
	options: {controls: boolean; loop: boolean; origin?: string}
): string {
	const params = new URLSearchParams({
		controls: options.controls ? '1' : '0',
		disablekb: options.controls ? '0' : '1',
		enablejsapi: '1',
		playsinline: '1',
		rel: '0'
	});

	if (options.loop) {
		params.set('loop', '1');
		params.set('playlist', source.id);
	}

	if (source.start > 0) {
		params.set('start', String(source.start));
	}

	if (options.origin && /^https?:/.test(options.origin)) {
		params.set('origin', options.origin);
	}

	return `https://www.youtube-nocookie.com/embed/${source.id}?${params}`;
}

/**
 * Entity ids with no asset behind them, whatever their `ref` says: linked videos, `text:` and `group:` (its pictures: `groupRefs`). `scenes` resolves `from:`, since a patch scene rarely repeats the url.
 */
export function assetlessEntityIds(
	scene: Scene,
	scenes?: (name: string) => Scene | undefined
): Set<EntityId> {
	const ids = new Set<EntityId>();
	// By name, never by object: `scenes` may parse a fresh Scene on every call, and a scene
	// that inherits from itself would then never be seen twice.
	const seen = new Set<string>();
	let current: Scene | undefined = scene;

	while (current) {
		for (const [id, patch] of Object.entries(current.entities ?? {})) {
			if (patch?.video?.url || patch?.text?.say !== undefined || patch?.group) {
				ids.add(id);
			}
		}

		for (const beat of current.beats ?? []) {
			for (const part of beatParts(beat)) {
				if (part.patch?.video?.url || part.patch?.text?.say !== undefined) {
					ids.add(part.who);
				}
			}
		}

		// `Passage@mark` (`splitSceneRef`, which lives above this package).
		const parent: string | undefined = current.from
			?.replace(/(?<=.)@.*$/s, '')
			.trim();

		if (!parent || seen.has(parent)) {
			break;
		}

		seen.add(parent);
		current = scenes?.(parent);
	}

	return ids;
}
