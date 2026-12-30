/**
 * Per-scene asset resolution (spec 12 §4).
 *
 * The manifest answers "what exists". This answers the harder question — "what does THIS
 * scene reach" — which is the one an agent asks before generating art, because the gap
 * between the two is the work list.
 *
 * The walk is deliberately narrow on poses. A character may carry a dozen poses; a scene
 * names two of them. Handing back the whole character would bury the one pose that is
 * missing under eleven that are fine, so only the poses the scene actually names come
 * back — the entity's `pose:`, any `pose:` a beat patches onto it, and the default the
 * renderer would fall back to. `--all-poses` is the opt-out, and it is also what the
 * "unused" question has to use: an asset is only orphaned if NO pose of NO cast member
 * reaches it.
 */

import {splitSceneRef} from '@sliders/scene-index';
import type {
	AssetId,
	Character,
	EntityPatchBody,
	MusicSpec,
	Scene
} from '@sliders/scene-types';
import {
	MUSIC_MAIN_TRACK,
	beatParts,
	poseAssets,
	splitPoseImage,
	upgradeCharacter,
	assetlessEntityIds,
	groupRefs
} from '@sliders/scene-types';
import type {AssetMetaRow, Manifest} from './types';

/**
 * Three states, not a boolean, because they are three different jobs: read the bytes,
 * re-upload the bytes, or generate art that does not exist yet.
 */
export type AssetPresence =
	/** In the manifest, blob on disk. */
	| 'present'
	/** In the manifest, bytes gone. Re-`put` it. */
	| 'missing-blob'
	/** The scene names something the manifest has never heard of. */
	| 'unknown';

export interface AssetRow {
	/** Empty string when the reference resolves to nothing in the manifest. */
	id: string;
	kind: string;
	/** Manifest name, or the reference exactly as the scene wrote it. */
	name: string;
	/** Where the scene reached it from: `bg:`, `cast/mira`, `beats/2 patch pose: angry`. */
	via: string;
	path?: string;
	bytes: number;
	hash: string;
	present: AssetPresence;
	/** Reached through `from:` rather than written in this scene (spec 12 §4 step 5). */
	inherited: boolean;
	/** Set when the scene wrote the qualified `collection/name` form. */
	qualified?: boolean;
	/**
	 * The YAML key a linter should point its line number at — `bg`, the entity id, the fx
	 * id. Resolution has no text, so it cannot compute a line itself; it can say which key
	 * the caller should go looking for.
	 */
	key: string;
}

export interface AssetCatalog {
	byId: Map<string, AssetMetaRow>;
	/** Manifest name -> row. Scenes address assets by either (`bg: tavern/night`). */
	byName: Map<string, AssetMetaRow>;
	characters: Map<string, Character>;
	/** Asset id -> blob path. Local mode only; a remote source has no paths to give. */
	paths: Map<string, string>;
	/** Manifest entries the store has no bytes for. */
	missing: Set<string>;
	manifest: Manifest;
	/** Name → collections holding it, when more than one attached one does. */
	ambiguous: Map<string, string[]>;
}

/**
 * What the renderer falls back to when an entity names no pose — see `pickPoseName` in
 * render-dom. Duplicated rather than imported because that module is DOM-only, and the CLI
 * resolving a different pose than the player draws would be a lie in both directions.
 */
const DEFAULT_POSE_NAME = 'idle';

function defaultPoseName(character: Character): string | undefined {
	const poses = character.poses ?? {};

	if (DEFAULT_POSE_NAME in poses) {
		return DEFAULT_POSE_NAME;
	}

	return Object.keys(poses)[0];
}

/**
 * The images one scene name reaches, as the renderer's `resolvePose` reads it. An exact
 * pose name wins; else `walk#3` is the third image of pose `walk`, one image, never the
 * whole pose (what a compiled walk writes). Past the end is empty: a placeholder on stage.
 */
function wantedImages(character: Character, name: string): AssetId[] {
	const poses = character.poses ?? {};

	if (name in poses) {
		return poseAssets(poses[name]);
	}

	const image = splitPoseImage(name);
	const pose = image ? poses[image.pose] : undefined;

	if (!image || !pose) {
		return [];
	}

	const one = pose.steps?.length
		? pose.steps[image.index]?.asset
		: image.index === 0
		? pose.asset
		: undefined;

	return one ? [one] : [];
}

/** The images an entity naming `pose` (or none) draws from this character. */
export function drawnPoseImages(
	character: Character,
	pose?: string
): AssetId[] {
	const name = pose ?? defaultPoseName(character);

	return name === undefined ? [] : wantedImages(character, name);
}

/**
 * The catalog without the I/O, so tests (and any caller that already holds a manifest) do
 * not have to stand up a `Source`.
 */
export async function catalogFromManifest(
	manifest: Manifest,
	assetPath?: (id: string) => Promise<string | undefined>
): Promise<AssetCatalog> {
	const byId = new Map<string, AssetMetaRow>();
	const byName = new Map<string, AssetMetaRow>();
	const characters = new Map<string, Character>();
	const paths = new Map<string, string>();
	const missing = new Set(manifest.missing ?? []);

	for (const asset of manifest.assets ?? []) {
		byId.set(asset.id, asset);

		// First writer wins: manifest names are not enforced unique, and a later duplicate
		// silently shadowing an earlier one would make `bg: tavern/night` resolve to
		// whichever row happened to be appended last.
		if (asset.name !== undefined && !byName.has(asset.name)) {
			byName.set(asset.name, asset);
		}
	}

	for (const raw of manifest.characters ?? []) {
		// A manifest written before the rename still says `frames:` for `poses:`.
		const character = raw ? upgradeCharacter(raw as Character) : undefined;

		if (character && typeof character.id === 'string') {
			characters.set(character.id, character);
		}
	}

	for (const asset of manifest.shadowed ?? []) {
		if (!byId.has(asset.id)) {
			byId.set(asset.id, asset);
		}
	}

	// Qualified names (`tavern-set/night`) reach the same rows. A plain name wins over a
	// qualified reading (asset names may contain `/`), so these never overwrite.
	for (const [qualified, id] of Object.entries(manifest.qualified?.assets ?? {})) {
		const row = byId.get(id);

		if (row && !byName.has(qualified)) {
			byName.set(qualified, row);
		}
	}

	for (const [qualified, id] of Object.entries(
		manifest.qualified?.characters ?? {}
	)) {
		const character = characters.get(id);

		if (character && !characters.has(qualified)) {
			characters.set(qualified, character);
		}
	}

	if (assetPath) {
		for (const asset of manifest.assets ?? []) {
			if (missing.has(asset.id)) {
				continue;
			}

			const path = await assetPath(asset.id);

			if (path !== undefined) {
				paths.set(asset.id, path);
			}
		}
	}

	const ambiguous = new Map(Object.entries(manifest.ambiguous ?? {}));

	return {ambiguous, byId, byName, characters, manifest, missing, paths};
}

function presenceOf(catalog: AssetCatalog, id: string): AssetPresence {
	if (!catalog.byId.has(id)) {
		return 'unknown';
	}

	return catalog.missing.has(id) ? 'missing-blob' : 'present';
}

/** A row for something the manifest knows, by id or by name. */
function rowFor(
	catalog: AssetCatalog,
	ref: string,
	via: string,
	key: string,
	inherited: boolean,
	fallbackKind: string
): AssetRow {
	const meta = catalog.byId.get(ref) ?? catalog.byName.get(ref);

	if (!meta) {
		return {
			bytes: 0,
			hash: '',
			id: '',
			inherited,
			key,
			kind: fallbackKind,
			name: ref,
			present: 'unknown',
			via
		};
	}

	return {
		bytes: meta.bytes,
		hash: meta.hash,
		id: meta.id,
		inherited,
		key,
		kind: meta.kind || fallbackKind,
		name: meta.name,
		path: catalog.paths.get(meta.id),
		present: presenceOf(catalog, meta.id),
		via,
		// Reached as `collection/name`: pinned, so never ambiguous.
		...(!catalog.byId.has(ref) && ref !== meta.name ? {qualified: true} : {})
	};
}

/** Anything a `from:` walk needs: passage name -> the scene as authored. */
export type SceneLookup = (name: string) => Scene | undefined;

export interface ResolveOptions {
	/** Widen every cast entry to the character's whole pose set. */
	allPoses?: boolean;
	/** Resolves `from:` targets. Omit and inheritance is simply not walked. */
	scenes?: SceneLookup;
}

/**
 * Steps 1-5 of spec 12 §4, in order, deduped by asset.
 *
 * Deduping is by asset id (or by the unresolved reference, for things not in the manifest)
 * with first-`via`-wins, so an asset a scene reaches two ways is one row and one file, and
 * a local reference always outranks the inherited one it overrode.
 */
export function resolveSceneAssets(
	scene: Scene,
	catalog: AssetCatalog,
	options: ResolveOptions = {}
): AssetRow[] {
	const out: AssetRow[] = [];
	const seen = new Set<string>();
	const visited = new Set<string>();

	function push(row: AssetRow): void {
		const key = row.id === '' ? `?${row.kind}:${row.name}` : row.id;

		if (seen.has(key)) {
			return;
		}

		seen.add(key);
		out.push(row);
	}

	/**
	 * One row per track that names a file. `via` reads `music:` for the single form (track
	 * `MUSIC_MAIN_TRACK`, the old one-bed shape, so old output keeps its label) and
	 * `music/<track>:` for a keyed one. A patch (`wind: {volume: 0.2}`) or a stop names no
	 * file and has no row.
	 */
	function pushMusic(
		spec: MusicSpec | null | undefined,
		prefix: string,
		inherited: boolean
	): void {
		for (const [track, entry] of Object.entries(spec?.tracks ?? {})) {
			if (entry?.id) {
				const via =
					track === MUSIC_MAIN_TRACK ? 'music:' : `music/${track}:`;

				push(rowFor(catalog, entry.id, prefix + via, 'music', inherited, 'sound'));
			}
		}
	}

	// Linked videos have a url instead of an asset: nothing to resolve, nothing to miss.
	const videos = assetlessEntityIds(scene, options.scenes);

	function walk(current: Scene, inherited: boolean): void {
		// 1 — bg. `null` is a patch clearing an inherited backdrop, not a reference.
		const bg = current.bg;

		if (typeof bg === 'string' && bg !== '') {
			push(rowFor(catalog, bg, 'bg:', 'bg', inherited, 'bg'));
		}

		// 1b — backdrops a beat cuts to, and the one-shots a beat fires. A miss is an
		// unknown asset exactly like a `bg:` line's would be.
		for (const beat of current.beats ?? []) {
			if (typeof beat.bg === 'string' && beat.bg !== '') {
				push(
					rowFor(
						catalog,
						beat.bg,
						`beats/${beat.index} bg:`,
						'bg',
						inherited,
						'bg'
					)
				);
			}

			if (beat.sfx) {
				push(
					rowFor(
						catalog,
						beat.sfx.id,
						`beats/${beat.index} sfx:`,
						'sfx',
						inherited,
						'sound'
					)
				);
			}

			pushMusic(beat.music, `beats/${beat.index} `, inherited);
		}

		// 1c — the music, every keyed track. Unlike `fx:`, a sound name is always a
		// reference to an asset: there is no renderer-owned sound the manifest is allowed
		// not to know about, so a miss here is a missing asset and not a shader token.
		pushMusic(current.music, '', inherited);

		for (const [id, patch] of Object.entries(current.entities ?? {})) {
			// Before the skip: a group has no art of its own, its pictures do.
			for (const ref of groupRefs(patch)) {
				push(rowFor(catalog, ref, `props/${id} group`, id, inherited, 'object'));
			}

			if (patch === null || videos.has(id)) {
				continue;
			}

			const ref = patch.ref ?? id;

			// An `entities:` entry is kind `auto`: character first, asset second, the same
			// order the renderer tries. Only when the character misses does it become a
			// prop row, so a resolvable name is never reported as a missing asset.
			const auto = patch.kind === 'auto';
			const via = auto ? `entities/${id}` : `props/${id}`;

			if (patch.kind === 'prop' || (auto && !catalog.characters.has(ref))) {
				// 2 — props resolve straight to an asset through `ref` (default = the key).
				push(rowFor(catalog, ref, via, id, inherited, 'object'));

				// 2b — an emitter's particle sprite is art by name: the asset's own, and any
				// scene `emit: {sprite:}` on the entry or a beat.
				const sprites = new Map<string, string>();
				const own = (catalog.byId.get(ref) ?? catalog.byName.get(ref))?.particles
					?.sprite;

				if (own) {
					sprites.set(own, `${via} sprite`);
				}

				if (patch.emit?.sprite) {
					sprites.set(patch.emit.sprite, `${via} emit sprite:`);
				}

				for (const beat of current.beats ?? []) {
					const sprite = beatParts(beat).find(part => part.who === id)?.patch
						?.emit?.sprite;

					if (sprite && !sprites.has(sprite)) {
						sprites.set(sprite, `beats/${beat.index} emit sprite:`);
					}
				}

				for (const [sprite, spriteVia] of sprites) {
					push(rowFor(catalog, sprite, spriteVia, id, inherited, 'object'));
				}

				continue;
			}

			// 3 — cast resolve through a character to named poses only.
			const character = catalog.characters.get(ref);

			if (!character) {
				push({
					bytes: 0,
					hash: '',
					id: '',
					inherited,
					key: id,
					kind: 'frame',
					name: ref,
					present: 'unknown',
					via: `cast/${id}`
				});
				continue;
			}

			const wanted: {name: string; via: string}[] = [];

			if (options.allPoses) {
				for (const name of Object.keys(character.poses ?? {})) {
					wanted.push({name, via: `cast/${id} pose: ${name}`});
				}
			} else {
				if (patch.pose) {
					wanted.push({name: patch.pose, via: `cast/${id}`});
				}

				// A `pose:` list is steps, and every pose in it is art the story cannot
				// open without. `pose` above is only its first step.
				for (const step of patch.steps ?? []) {
					wanted.push({name: step.name, via: `cast/${id} pose step`});
				}

				for (const beat of current.beats ?? []) {
					const body = beatParts(beat).find(part => part.who === id)?.patch;

					if (!body) {
						continue;
					}

					if (body.pose) {
						wanted.push({
							name: body.pose,
							via: `beats/${beat.index} patch pose: ${body.pose}`
						});
					}

					for (const step of body.steps ?? []) {
						wanted.push({
							name: step.name,
							via: `beats/${beat.index} pose step: ${step.name}`
						});
					}
				}

				const fallback = defaultPoseName(character);

				if (fallback) {
					wanted.push({name: fallback, via: `cast/${id} default pose`});
				}
			}

			for (const want of wanted) {
				const images = wantedImages(character, want.name);

				if (images.length === 0) {
					push({
						bytes: 0,
						hash: '',
						id: '',
						inherited,
						key: id,
						kind: 'frame',
						name: `${ref}/${want.name}`,
						present: 'unknown',
						via: want.via
					});
					continue;
				}

				// A pose with steps needs every one of its images; a still needs its one.
				for (const [index, image] of images.entries()) {
					const row = rowFor(
						catalog,
						image,
						images.length > 1 ? `${want.via} step ${index + 1}` : want.via,
						id,
						inherited,
						'frame'
					);

					// A pose image's asset id is authored in the character, not the scene,
					// so when the manifest has lost it the useful name is the pose —
					// `mira/angry`, not the raw id nobody can look up.
					push(
						row.present === 'unknown' ? {...row, name: `${ref}/${want.name}`} : row
					);
				}
			}
		}

		// 4 — fx, but only the asset-backed ones. `rain@0.6` is usually a shader the
		// renderer owns; a name the manifest never heard of is not a missing asset.
		for (const fx of current.fx ?? []) {
			const meta = catalog.byId.get(fx.id) ?? catalog.byName.get(fx.id);

			if (meta) {
				push(rowFor(catalog, fx.id, `fx/${fx.id}`, fx.id, inherited, 'fx'));
			}
		}

		// 5 — the same walk over the inherited scene.
		if (current.from && options.scenes) {
			const {id} = splitSceneRef(current.from);

			// The index reports `from:` cycles as errors; resolution just has to survive one.
			if (!visited.has(id)) {
				visited.add(id);

				const parent = options.scenes(id);

				if (parent) {
					walk(parent, true);
				}
			}
		}
	}

	walk(scene, false);

	return out;
}

/** Every manifest entry as a row, for the plain `assets <story>` listing. */
export function catalogRows(catalog: AssetCatalog): AssetRow[] {
	return (catalog.manifest.assets ?? []).map(meta => ({
		bytes: meta.bytes,
		hash: meta.hash,
		id: meta.id,
		inherited: false,
		key: meta.name,
		kind: meta.kind,
		name: meta.name,
		path: catalog.paths.get(meta.id),
		present: presenceOf(catalog, meta.id),
		via: ''
	}));
}

/** The story's `sliders.cover`, resolved like any `bg:`. */
export function coverRow(cover: string, catalog: AssetCatalog): AssetRow {
	return rowFor(catalog, cover, 'sliders.cover', 'sliders.cover', false, 'bg');
}

/** One of the story's `sliders.languages`. */
export function languageRow(name: string, catalog: AssetCatalog): AssetRow {
	return rowFor(
		catalog,
		name,
		'sliders.languages',
		'sliders.languages',
		false,
		'lang'
	);
}

/**
 * Every asset id any scene in the story can reach, its `cover`'s and its `languages`'.
 *
 * Widened to all poses on purpose: "unused" is a claim about the whole story, and a pose
 * that only a beat patch three scenes away names is still named. Narrow resolution is for
 * "what does this scene need"; this is for "what can be deleted".
 */
export function referencedAssetIds(
	scenes: Iterable<Scene>,
	catalog: AssetCatalog,
	cover?: string,
	languages: string[] = []
): Set<string> {
	const out = new Set<string>();

	for (const row of [
		...(cover === undefined ? [] : [coverRow(cover, catalog)]),
		...languages.map(name => languageRow(name, catalog))
	]) {
		if (row.id !== '') {
			out.add(row.id);
		}
	}

	for (const scene of scenes) {
		for (const row of resolveSceneAssets(scene, catalog, {allPoses: true})) {
			if (row.id !== '') {
				out.add(row.id);
			}
		}
	}

	return out;
}

/** Manifest entries nothing in the story names. */
export function unusedAssets(
	scenes: Iterable<Scene>,
	catalog: AssetCatalog,
	cover?: string,
	languages?: string[]
): AssetRow[] {
	const used = referencedAssetIds(scenes, catalog, cover, languages);

	return catalogRows(catalog).filter(
		row => !used.has(row.id) && !catalog.byId.get(row.id)?.attached
	);
}
