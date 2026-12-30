/**
 * Every asset-ish name a story writes in its `[scene]` blocks, plus its `sliders.cover`
 * and `sliders.languages`.
 *
 * Deliberately a per-passage scan, NOT a `buildSceneIndex()` walk: `from:` inheritance can
 * only carry forward names that some passage already spells out literally, so resolving the
 * DAG would find nothing new while dragging in cycle and unknown-`from` failure modes. A
 * half-written passage still has to contribute the refs it does have, so parse errors are
 * ignored throughout — `parseScene` always returns a best-effort scene (spec 05).
 */

import {extractSceneBlock} from '@sliders/scene-index';
import {parseScene, passageCover, passageLanguages} from '@sliders/scene-schema';
import {
	beatParts,
	matchPassageName,
	assetlessEntityIds,
	groupRefs
} from '@sliders/scene-types';
import type {MusicSpec, SceneStep, Scene} from '@sliders/scene-types';
import type {SceneAssetRefs} from './bundle.types';
import type {Story} from '../../store/stories';

/** `SceneAssetRefs` while it is still being filled — sorting happens once, at the end. */
interface RefSets {
	assetRefs: Set<string>;
	autoRefs: Set<string>;
	characterRefs: Set<string>;
	fxRefs: Set<string>;
	poseRefs: Map<string, Set<string>>;
	soundRefs: Set<string>;
}

function emptyRefSets(): RefSets {
	return {
		assetRefs: new Set(),
		autoRefs: new Set(),
		characterRefs: new Set(),
		fxRefs: new Set(),
		poseRefs: new Map(),
		soundRefs: new Set()
	};
}

/** Half-typed YAML yields blank and whitespace-only names. They resolve to nothing. */
function add(into: Set<string>, value: string | null | undefined): void {
	const name = value?.trim();

	if (name) {
		into.add(name);
	}
}

function addPose(
	sets: RefSets,
	entityId: string,
	pose: string | undefined
): void {
	const id = entityId?.trim();
	const name = pose?.trim();

	if (!id || !name) {
		return;
	}

	let poses = sets.poseRefs.get(id);

	if (!poses) {
		poses = new Set();
		sets.poseRefs.set(id, poses);
	}

	poses.add(name);
}

/**
 * Every pose one entity or beat patch names — the single `pose`, and each step of a
 * `pose:` list.
 *
 * A list's steps ARE art the story cannot open without, so they go in the same bucket the
 * single pose does. `pose` already holds step 1, which is why this takes the whole body
 * rather than a string: passing it a name would silently bundle a walk's first pose and
 * nothing else.
 */
function addPoses(
	sets: RefSets,
	entityId: string,
	body: {pose?: string; steps?: SceneStep[]} | undefined
): void {
	addPose(sets, entityId, body?.pose);

	for (const step of body?.steps ?? []) {
		addPose(sets, entityId, step.name);
	}
}

/**
 * Every sound a `music:` names, keyed tracks included. A patch entry (`wind: {volume:
 * 0.2}`) names no file — it turns down whatever `wind` is — and a stop names nothing.
 */
function addMusic(sets: RefSets, spec: MusicSpec | null | undefined): void {
	for (const entry of Object.values(spec?.tracks ?? {})) {
		add(sets.soundRefs, entry?.id);
	}
}

function addScene(
	sets: RefSets,
	scene: Scene,
	scenes?: (name: string) => Scene | undefined
): void {
	// Linked videos: a url, no asset. Their `ref` is only the entity id.
	const videos = assetlessEntityIds(scene, scenes);

	// `bg: ~` means "removed" under `from:`, and removal names nothing.
	add(sets.assetRefs, scene.bg);

	for (const [id, entity] of Object.entries(scene.entities)) {
		// Before the skip: a group has no art of its own, its pictures do.
		for (const ref of groupRefs(entity)) {
			add(sets.assetRefs, ref);
		}

		if (!entity || videos.has(id)) {
			continue; // A null patch is a removal too.
		}

		// `auto` is an `entities:` entry: the parser could not tell a character id from an
		// asset name, so the name goes in its own bucket and `resolveBundleRefs` tries both.
		add(
			entity.kind === 'cast'
				? sets.characterRefs
				: entity.kind === 'auto'
				? sets.autoRefs
				: sets.assetRefs,
			entity.ref
		);
		addPoses(sets, id, entity);
		// A particle sprite is art by name, like `bg:`.
		add(sets.assetRefs, entity.emit?.sprite);
	}

	for (const fx of scene.fx ?? []) {
		add(sets.fxRefs, fx.id);
	}

	addMusic(sets, scene.music);

	for (const beat of scene.beats) {
		// On every kind, not inside the switch: `sfx:` rides on a line and on a stage move
		// as readily as on a beat of its own.
		if (beat.sfx) {
			add(sets.soundRefs, beat.sfx.id);
		}

		// A music change too, from `- music:` or riding on a line: state like `bg:`, on the
		// beat base.
		addMusic(sets, beat.music);

		// Likewise a backdrop cut, and it is never optional: a beat that names one asked
		// for it out loud, unlike the scene's `id:`-derived default.
		if (beat.bg) {
			add(sets.assetRefs, beat.bg);
		}

		switch (beat.kind) {
			case 'fx':
				add(sets.fxRefs, beat.fx.id);
				break;

		}

		// A beat can name a pose for an entity the block never declared — that is still a
		// pose the character has to have. Every entity in the beat, not just its first.
		for (const part of beatParts(beat)) {
			addPoses(sets, part.who, part.patch);
			add(sets.assetRefs, part.patch?.emit?.sprite);
		}
	}
}

function addPassage(
	sets: RefSets,
	passageText: string,
	scenes?: (name: string) => Scene | undefined
): void {
	// The story's cover is a vars line, not scene YAML, and sits in any passage's text.
	add(sets.assetRefs, passageCover(passageText)?.name);

	// So are its translations. Missed here = absent from the published story.
	for (const language of passageLanguages(passageText)?.names ?? []) {
		add(sets.assetRefs, language);
	}

	const block = extractSceneBlock(passageText);

	if (!block) {
		return;
	}

	addScene(sets, parseScene(block.text).scene, scenes);
}

function freeze(sets: RefSets): SceneAssetRefs {
	const poseRefs: Record<string, string[]> = {};

	for (const [id, poses] of sets.poseRefs) {
		poseRefs[id] = [...poses].sort();
	}

	return {
		assetRefs: [...sets.assetRefs].sort(),
		autoRefs: [...sets.autoRefs].sort(),
		characterRefs: [...sets.characterRefs].sort(),
		fxRefs: [...sets.fxRefs].sort(),
		poseRefs,
		soundRefs: [...sets.soundRefs].sort()
	};
}

/** Refs written in one passage: its `[scene]` block, cover and languages. */
export function collectPassageRefs(passageText: string): SceneAssetRefs {
	const sets = emptyRefSets();

	addPassage(sets, passageText);

	return freeze(sets);
}

/** The union of every passage's refs. */
export function collectAssetRefs(story: Story): SceneAssetRefs {
	const sets = emptyRefSets();
	const names = story.passages.map(passage => passage.name);
	// Only for `from:` scenes that patch an inherited video, whose url the parent holds.
	const parsed = new Map<string, Scene | undefined>();
	const sceneNamed = (name: string): Scene | undefined => {
		if (parsed.has(name)) {
			return parsed.get(name);
		}

		const matched = matchPassageName(names, name);
		const block = extractSceneBlock(
			matched === undefined
				? ''
				: story.passages[names.indexOf(matched)].text
		);

		const scene = block ? parseScene(block.text).scene : undefined;

		parsed.set(name, scene);
		return scene;
	};

	for (const passage of story.passages) {
		addPassage(sets, passage.text, sceneNamed);
	}

	return freeze(sets);
}
