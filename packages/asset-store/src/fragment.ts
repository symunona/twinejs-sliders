import type {AssetMeta, Character} from '@sliders/scene-types';
import {slugify} from './ids';

/**
 * The scene-YAML line a tile copies to the clipboard (spec 03). Copying an id would be
 * useless — what an author wants is the line they are about to paste into a passage.
 */
export function assetFragment(meta: AssetMeta): string {
	switch (meta.kind) {
		case 'bg':
			return `bg: ${meta.name}`;

		case 'object':
			return `${entityKey(meta.name)}: {at: 0}`;

		case 'video':
			return `${entityKey(meta.name)}: {at: 0, video: {play: true}}`;

		case 'fx':
			return `fx: [{id: ${entityKey(meta.name)}, amount: 1}]`;

		case 'sound':
			// The beat form, not `music:`. A one-shot is the commoner half by a long way, it
			// is the half an author cannot guess the spelling of, and it pastes into the
			// `beats:` list where the cursor already is. The Sounds tile offers the `music:`
			// line as a second, explicit action.
			return `- sfx: ${entityKey(meta.name)}`;

		case 'frame':
			// Pose images are addressed through their character, never on their own.
			return meta.ownerCharacter
				? `${meta.ownerCharacter}: {at: 0, pose: ${entityKey(meta.name)}}`
				: `bg: ${meta.name}`;
	}
}

/** The other half of a sound: the scene-level bed, which loops until the scene changes. */
export function musicFragment(meta: AssetMeta): string {
	return `music: ${entityKey(meta.name)}`;
}

export function characterFragment(character: Character): string {
	const pose = Object.keys(character.poses)[0] ?? 'idle';

	return `${character.id}: {at: 0, pose: ${pose}}`;
}

/** `props/candle` addresses an entity named `candle`. */
export function entityKey(name: string): string {
	return slugify(name.split('/').pop() ?? name);
}
