import escape from 'lodash/escape';
import {Passage, Story} from '../store/stories';
import {AppInfo} from './app-info';
import {i18n} from './i18n';
import {groupName} from './story-group';

export interface PublishOptions {
	/**
	 * Options that will be passed as-is to the format in the `options` attribute
	 * of the published `<tw-storydata>` tag.
	 */
	formatOptions?: string;

	/**
	 * ID of the passage to start the story at. This overrides what is set at the
	 * story level.
	 */
	startId?: string;

	/**
	 * Beat the Sliders player should open the first scene on, counted the way the scene
	 * preview's scrubber counts: the number of beats that have already run. Set by
	 * "test from this beat" (Alt+T) and ignored by every other format.
	 */
	startBeat?: number;

	/**
	 * If true, publishing will proceed even if the story has no starting passage
	 * set and one wasn't set manually.
	 */
	startOptional?: boolean;
}

/**
 * Returns a filename for an archive file.
 */
export function archiveFilename() {
	const timestamp = new Date().toLocaleString().replace(/[/:\\]/g, '.');

	return i18n.t('store.archiveFilename', {timestamp});
}

/**
 * Publishes an archive of stories, e.g. all stories in one file with no story
 * format binding.
 */
export function publishArchive(stories: Story[], appInfo: AppInfo) {
	return stories.reduce((output, story) => {
		// Force publishing even if there is no start point set.

		return (
			output + publishStory(story, appInfo, {startOptional: true}) + '\n\n'
		);
	}, '');
}

/**
 * Publishes a passage to an HTML fragment. This takes a id argument because
 * passages are numbered sequentially in published stories, not with a UUID.
 */
export function publishPassage(passage: Passage, localId: number) {
	return (
		`<tw-passagedata pid="${escape(localId.toString())}" ` +
		`name="${escape(passage.name)}" ` +
		`tags="${escape(passage.tags.join(' '))}" ` +
		`position="${passage.left},${passage.top}" ` +
		`size="${passage.width},${passage.height}">` +
		`${escape(passage.text)}</tw-passagedata>`
	);
}

/**
 * Does a "naked" publish of a story -- creating an HTML representation of it,
 * but without any story format binding.
 */
export function publishStory(
	story: Story,
	appInfo: AppInfo,
	{formatOptions, startBeat, startId, startOptional}: PublishOptions = {}
) {
	startId = startId ?? story.startPassage;

	// Verify that the start passage exists.

	if (!startOptional) {
		if (!startId) {
			throw new Error(
				'There is no starting point set for this story and none was set manually.'
			);
		}

		if (!story.passages.find(p => p.id === startId)) {
			throw new Error(
				'The passage set as starting point for this story does not exist.'
			);
		}
	}

	// The id of the start passage as it is published (*not* a UUID).

	let startLocalId;

	// Where the story itself starts, which `startId` may be overriding. Same numbering.

	let storyStartLocalId: number | undefined;
	let passageData = '';

	story.passages.forEach((p, index) => {
		passageData += publishPassage(p, index + 1);

		if (p.id === startId) {
			startLocalId = index + 1;
		}

		if (story.startPassage && p.id === story.startPassage) {
			storyStartLocalId = index + 1;
		}
	});

	const tagData = Object.keys(story.tagColors).reduce(
		(result, tag) =>
			result +
			`<tw-tag name="${escape(tag)}" color="${escape(
				story.tagColors[tag]
			)}"></tw-tag>`,
		''
	);

	// Only when asked for. A story published without one must be byte-identical to what it
	// was before this option existed -- an archive, an export and a play are all this
	// function, and none of them wants a debugging attribute in the file.
	const startBeatData =
		typeof startBeat === 'number' && Number.isFinite(startBeat) && startBeat > 0
			? `data-sliders-start-beat="${escape(Math.trunc(startBeat).toString())}" `
			: '';

	/*
	Where the story really begins, when `startnode` no longer says so.

	"Test from here" publishes with `startId` set to the passage the author is standing on,
	and `startnode` is the only channel every other story format understands -- so the
	override stays there, and writing it erases the one record of the real start. That
	record matters to Sliders alone: the story-wide vars (bubble style, autoAdvance,
	fullScreen, showLinks, mute) live in the start passage's vars section, and Chapbook runs
	a passage's vars only when that passage renders. Dropped into the middle of a story, a
	reader would get none of the story's own style layer.

	So the real start rides along as its own attribute and the Sliders runtime applies its
	vars before the passage it was actually sent to. Absent on a normal play, an archive, or
	a test from the start passage itself -- nothing was overridden, so there is nothing to
	remember, and the file stays byte-identical to what it was before this existed.
	*/
	const storyStartData =
		storyStartLocalId !== undefined && storyStartLocalId !== startLocalId
			? `data-sliders-story-start="${escape(storyStartLocalId.toString())}" `
			: '';

	// The library's group. Only when there is one, for the same reason.
	const group = groupName(story.group);
	const groupData = group ? `data-sliders-group="${escape(group)}" ` : '';

	return (
		`<tw-storydata name="${escape(story.name)}" ` +
		`startnode="${startLocalId || ''}" ` +
		`creator="${escape(appInfo.name)}" ` +
		`creator-version="${escape(appInfo.version)}" ` +
		`format="${escape(story.storyFormat)}" ` +
		`format-version="${escape(story.storyFormatVersion)}" ` +
		`ifid="${escape(story.ifid)}" ` +
		`options="${escape(formatOptions)}" ` +
		`tags="${escape(story.tags.join(' '))}" ` +
		`zoom="${escape(story.zoom.toString())}" ` +
		startBeatData +
		storyStartData +
		groupData +
		`hidden>` +
		`<style role="stylesheet" id="twine-user-stylesheet" ` +
		`type="text/twine-css">` +
		story.stylesheet +
		`</style>` +
		`<script role="script" id="twine-user-script" ` +
		`type="text/twine-javascript">` +
		story.script +
		`</script>` +
		tagData +
		passageData +
		`</tw-storydata>`
	);
}

/**
 * Publishes a story and binds it to the source of a story format.
 */
export function publishStoryWithFormat(
	story: Story,
	formatSource: string,
	appInfo: AppInfo,
	{formatOptions, startBeat, startId}: PublishOptions = {}
) {
	if (!formatSource) {
		throw new Error('Story format source cannot be empty.');
	}

	let output = formatSource;

	// We use function replacements to protect the data from accidental
	// interactions with the special string replacement patterns.

	output = output.replace(/{{STORY_NAME}}/g, () => escape(story.name));
	output = output.replace(/{{STORY_DATA}}/g, () =>
		publishStory(story, appInfo, {formatOptions, startBeat, startId})
	);

	return output;
}
