import {extractSceneBlock} from '@sliders/scene-index';
import {parseScene} from '@sliders/scene-schema';
import {isHeavyAnimation, resolveSceneAssets} from '@sliders/story-map';
import type {AssetCatalog} from '@sliders/story-map';
import * as React from 'react';
import {
	slidersAssetStore,
	useLibraryVersion
} from '../../dialogs/sliders-assets/asset-store-context';
import {useHeavyReason} from '../../dialogs/sliders-assets/heavy-mark';
import {storyCatalog} from '../../dialogs/sliders-assets/story-catalog';
import type {Story} from '../../store/stories';
import {storyProblems} from '../../util/story-problems';
import type {StoryProblem} from '../../util/story-problems';

type ProblemStory = Pick<Story, 'id' | 'passages' | 'problems'>;
type Describe = (asset: {bytes: number; name: string}) => string;

/**
 * The export's list, minus the heavy pictures somebody has dealt with since, plus one that
 * came instead and is heavy too. Every other line stays as the export wrote it: nothing here
 * can tell whether it still holds.
 */
export function liveProblems(
	story: ProblemStory,
	catalog: AssetCatalog,
	describe: Describe
): StoryProblem[] {
	const problems = storyProblems(story.problems);

	if (!problems.some(({heavy}) => heavy !== undefined)) {
		return problems;
	}

	const inUse = new Map<string, {bytes: number; name: string}>();
	const unknown = new Set<string>();

	for (const {text} of story.passages) {
		const block = extractSceneBlock(text);

		for (const row of block
			? resolveSceneAssets(parseScene(block.text).scene, catalog)
			: []) {
			const asset = catalog.byId.get(row.id);

			if (!asset) {
				unknown.add(row.name);
			} else if (isHeavyAnimation(asset)) {
				inUse.set(asset.name, asset);
			}
		}
	}

	const told = new Set(problems.map(({heavy}) => heavy));

	return storyProblems([
		// Not in the library (yet) is no proof that it is light.
		...problems.filter(
			({heavy}) =>
				heavy === undefined || inUse.has(heavy) || unknown.has(heavy)
		),
		...[...inUse.values()]
			.filter(({name}) => !told.has(name))
			.map(asset => ({heavy: asset.name, level: 'red', text: describe(asset)}))
	]);
}

/** `liveProblems` with the library as it is on this device. */
export async function currentProblems(
	story: ProblemStory,
	describe: Describe
): Promise<StoryProblem[]> {
	const problems = storyProblems(story.problems);

	return problems.some(({heavy}) => heavy !== undefined)
		? liveProblems(
				story,
				await storyCatalog(slidersAssetStore(story.id)),
				describe
		  )
		: problems;
}

/** `story.problems`, with the picture sizes checked against the library of now. */
export function useStoryProblems(story: ProblemStory): StoryProblem[] {
	const version = useLibraryVersion();
	const describe = useHeavyReason();
	const describeRef = React.useRef(describe);
	const [checked, setChecked] = React.useState<StoryProblem[]>();
	const {id, passages, problems} = story;
	const sized = storyProblems(problems).some(({heavy}) => heavy !== undefined);

	describeRef.current = describe;

	React.useEffect(() => {
		let current = true;

		if (!sized) {
			setChecked(undefined);

			return;
		}

		currentProblems({id, passages, problems}, asset =>
			describeRef.current(asset)
		).then(
			next => current && setChecked(next),
			error => console.error('Could not check the problems', error)
		);

		return () => {
			current = false;
		};
	}, [id, passages, problems, sized, version]);

	return sized && checked ? checked : storyProblems(problems);
}
