/**
 * `group:` — several pictures drawn as ONE entity. Spec 02, "Group".
 *
 * Members are not entities: they have no id on the stage, no link and no beats of their own.
 * That is the point. Everything that places, fades, links, orders, selects or copies an entity
 * does it to the whole group without knowing there is one.
 *
 * Two levels, never more: stage > group > picture.
 */

import type {EntityCrop} from './crop';
import type {EntityGrade} from './grade';
import type {EntityPatch, Vec2} from './index';

/** One picture of a group. Order in the list = paint order, last on top. */
export interface GroupMember {
	/** Its name inside the group. Free: it may repeat an entity's id. */
	id: string;
	/** Always an asset, never a character. */
	ref: string;
	/** Offset from the group's `at`, in stage units, as it is at the group's `scale: 1`. */
	at: Vec2;
	scale?: number;
	stretch?: Vec2;
	crop?: EntityCrop;
	rot?: number;
	flip?: boolean;
	opacity?: number;
	grade?: EntityGrade;
}

/** Every key a member takes, in the order they are written back. */
export const GROUP_MEMBER_KEYS = [
	'ref',
	'at',
	'scale',
	'stretch',
	'crop',
	'rot',
	'flip',
	'opacity',
	'grade'
] as const;

/** Entity keys that say what ONE picture is or how it is cut. A group has none of its own. */
export const GROUP_IGNORES = [
	'ref',
	'pose',
	'poseLoop',
	'crop',
	'fit',
	'emit',
	'video',
	'text'
] as const;

export function cloneMember(member: GroupMember): GroupMember {
	return {
		...member,
		at: {...member.at},
		...(member.stretch ? {stretch: {...member.stretch}} : {}),
		...(member.crop ? {crop: {...member.crop}} : {}),
		...(member.grade ? {grade: {...member.grade}} : {})
	};
}

/**
 * The art an entry draws through its group. EVERY scan for a scene's art has to ask this
 * beside the entry's own `ref`: a picture it misses is neither pushed, bundled nor loaded.
 */
export function groupRefs(
	patch: Pick<EntityPatch, 'group'> | null | undefined
): string[] {
	return (patch?.group ?? []).map(member => member.ref);
}
