import {fakeAppInfo, fakeStory} from '../../test-util';
import {
	doUpdateTransaction,
	savePassage,
	saveStory
} from '../../store/persistence/local-storage/stories/save';
import {load} from '../../store/persistence/local-storage/stories/load';
import {applyPulledStory} from '../../store/persistence/server/apply-pull';
import {
	incomingStory,
	outgoingStory
} from '../../store/persistence/server/client';
import {diffFromSnapshot, snapshotStory} from '../../store/persistence/server/story-diff';
import {
	memorySyncRecordStore,
	storyHash
} from '../../store/persistence/server/sync-record';
import {duplicateStory, StoriesAction, Story} from '../../store/stories';
import {reducer} from '../../store/stories/reducer';
import {importStories} from '../import';
import {publishStory} from '../publish';
import {groupName, groupsInUse} from '../story-group';

const wire = (story: Story) =>
	incomingStory(JSON.parse(JSON.stringify(outgoingStory(story))));

describe('groupName()', () => {
	it('trims, and takes anything that is not a name for none', () => {
		expect(groupName('  Robots 1 ')).toBe('Robots 1');
		for (const none of [undefined, null, '', '  ', 3, {}]) {
			expect(groupName(none)).toBe('');
		}
	});
});

describe('groupsInUse()', () => {
	it('lists local and server groups once, in natural order', () => {
		expect(
			groupsInUse(
				[{group: 'Part 10'}, {group: 'Part 2 '}, {}, {group: ''}],
				[
					{group: 'part 1'},
					{group: 'Part 2'},
					{group: null},
					{deleted: true, group: 'Gone'}
				]
			)
		).toEqual(['part 1', 'Part 2', 'Part 10']);
	});
});

describe('a story group survives', () => {
	const story = (group?: string): Story => ({
		...fakeStory(),
		...(group === undefined ? {} : {group})
	});

	it('local save', async () => {
		const saved = story('Robots & "friends"');

		window.localStorage.clear();
		doUpdateTransaction(transaction => {
			saveStory(transaction, saved);
			saved.passages.forEach(passage => savePassage(transaction, passage));
		});
		expect((await load())[0].group).toBe('Robots & "friends"');
	});

	it('HTML export and import', () => {
		const html = publishStory(story('Robots & "friends" <1>'), fakeAppInfo());

		expect(importStories(html)[0].group).toBe('Robots & "friends" <1>');
	});

	it('duplicating', () => {
		expect(duplicateStory(story('Robots'), []).props.group).toBe('Robots');
	});

	it('the way to the server and back', () => {
		expect(wire(story('Robots')).group).toBe('Robots');
	});

	it('and so do its problems, which are no edit and are not published', () => {
		const none = story();
		const flagged = {
			...none,
			problems: [{level: 'red' as const, text: 'too heavy'}]
		};

		expect(wire(flagged).problems).toEqual(flagged.problems);
		expect('problems' in wire(none)).toBe(true);
		expect(outgoingStory(wire(none))).not.toHaveProperty('problems');
		expect(storyHash(flagged)).toBe(storyHash(none));
		expect(publishStory(flagged, fakeAppInfo())).not.toContain('too heavy');
	});

	it('leaves a story without one as it was', () => {
		const none = story();

		expect(publishStory(none, fakeAppInfo())).not.toContain('group');
		expect(outgoingStory(wire(none))).not.toHaveProperty('group');
		expect(storyHash(wire(none))).toBe(storyHash(none));
		expect(storyHash({...none, group: ''})).toBe(storyHash(none));
		expect(diffFromSnapshot(snapshotStory(none), wire(none))?.story).toBe(
			undefined
		);
	});

	it('makes the story dirty when set, changed or cleared, and patches just that', () => {
		const none = story();
		const set = {...none, group: 'Robots'};
		const cleared = {...none, group: ''};

		expect(storyHash(set)).not.toBe(storyHash(none));
		expect(storyHash({...set, group: 'Cars'})).not.toBe(storyHash(set));
		expect(storyHash(cleared)).not.toBe(storyHash(set));
		expect(diffFromSnapshot(snapshotStory(none), set)).toEqual({
			story: {group: 'Robots'}
		});
		expect(diffFromSnapshot(snapshotStory(set), cleared)).toEqual({
			story: {group: ''}
		});
	});

	it.each([
		['set', undefined, 'Robots'],
		['changed', 'Cars', 'Robots'],
		['cleared', 'Robots', ''],
		['dropped by a whole write without the key', 'Robots', undefined]
	])('a pull where it was %s', (_, before, after) => {
		const local = story(before);
		const theirs: Story = {...local, group: after};
		let stories = [local];

		applyPulledStory({
			dispatch: ((action: StoriesAction) => {
				stories = reducer(stories, action);
			}) as never,
			records: memorySyncRecordStore(),
			rev: 2,
			stories: () => stories,
			story: wire(theirs)
		});
		expect(groupName(stories[0].group)).toBe(after ?? '');
	});
});
