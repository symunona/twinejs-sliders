import {render, screen, within} from '@testing-library/react';
import * as React from 'react';
import {testSyncContext} from '../../../store/persistence/server/test-fixtures';
import {ServerSyncContext} from '../../../store/persistence/server/use-server-sync';
import {PassageDocsProvider} from '../../../store/passage-docs';
import {
	updatePassage,
	useStoriesContext,
	type Story
} from '../../../store/stories';
import {FakeStateProvider, fakeStory} from '../../../test-util';
import {ScenePreviewDialog} from '../scene-preview-dialog';

// Only the title bar is under test.
jest.mock('../../passage-edit/scene-preview/scene-preview', () => ({
	ScenePreview: function ScenePreview() {
		return null;
	}
}));
jest.mock('../../passage-edit/scene-preview/use-preview-resolver', () => ({
	usePreviewResolver: function usePreviewResolver() {
		return undefined;
	}
}));

let mapPick: string | undefined;

jest.mock('../../../routes/story-edit/scene-preview-source-context', () => ({
	useScenePreviewMapPick: function useScenePreviewMapPick() {
		return mapPick;
	},
	useScenePreviewSource: function useScenePreviewSource() {
		return undefined;
	}
}));

const windowName = 'dialogs.passageEdit.scenePreview.title';

const RenameButton: React.FC = () => {
	const {dispatch, stories} = useStoriesContext();

	return (
		<button
			onClick={() =>
				dispatch(
					updatePassage(stories[0], stories[0].passages[0], {name: 'Renamed'})
				)
			}
		>
			rename
		</button>
	);
};

function setup() {
	const story: Story = fakeStory(2);

	['Harbour', '항구'].forEach((name, index) => {
		story.passages[index].name = name;
		story.passages[index].selected = false;
	});

	const dialog = () => (
		<FakeStateProvider stories={[story]}>
			<ServerSyncContext.Provider value={testSyncContext()}>
				<PassageDocsProvider>
					<ScenePreviewDialog
						collapsed={false}
						highlighted={false}
						maximized={false}
						onChangeCollapsed={jest.fn()}
						onChangeHighlighted={jest.fn()}
						onChangeMaximized={jest.fn()}
						onChangeProps={jest.fn()}
						onClose={jest.fn()}
						storyId={story.id}
					/>
					<RenameButton />
				</PassageDocsProvider>
			</ServerSyncContext.Provider>
		</FakeStateProvider>
	);

	return {dialog, ids: story.passages.map(passage => passage.id)};
}

function title() {
	return within(screen.getByRole('dialog')).getByRole('heading');
}

describe('<ScenePreviewDialog> title', () => {
	beforeEach(() => {
		mapPick = undefined;
	});

	it('is the passage name; the window name is in its accessible name', () => {
		const {dialog, ids} = setup();

		mapPick = ids[0];
		render(dialog());
		expect(title()).toHaveTextContent(/^Harbour$/);
		expect(
			screen.getByRole('dialog', {name: `${windowName}: Harbour`})
		).toBeInTheDocument();
		expect(screen.getByTitle(`${windowName}: Harbour`)).toBeInTheDocument();
	});

	it('follows a rename', () => {
		const {dialog, ids} = setup();

		mapPick = ids[0];
		render(dialog());
		screen.getByText('rename').click();
		expect(title()).toHaveTextContent(/^Renamed$/);
	});

	it('follows a switch to another passage', () => {
		const {dialog, ids} = setup();

		mapPick = ids[0];

		const {rerender} = render(dialog());

		mapPick = ids[1];
		rerender(dialog());
		expect(title()).toHaveTextContent(/^항구$/);
	});

	it('is the window name while there is no passage to show', () => {
		const {dialog} = setup();

		render(dialog());
		expect(title()).toHaveTextContent(windowName);
	});
});
