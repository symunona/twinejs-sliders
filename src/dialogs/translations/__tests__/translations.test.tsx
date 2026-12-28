import {
	FakeLibServer,
	HttpTransport,
	LibraryEngine,
	MemoryBlobCache,
	MemoryLocalDb
} from '@sliders/asset-library';
import type {AssetRecord} from '@sliders/asset-library';
import type {LangLine} from '@sliders/scene-types';
import {act, fireEvent, render, screen, waitFor} from '@testing-library/react';
import * as React from 'react';
import {
	resetLibraryEngineForTests,
	setLibraryEngine
} from '../../../store/asset-library/engine-registry';
import {Story, useStoriesContext} from '../../../store/stories';
import {FakeStateProvider, fakePassage, fakeStory} from '../../../test-util';
import {linesOf} from '../../../util/story-lines';
import {loadHistory} from '../history';
import {TranslationsDialog} from '../translations';

const SCENE = `[scene]
beats:
  - mira: "Hello"
    id: aa11
  - box: "The lamp hums."
    id: bb22
  - mira: "Go [[on]]"
    id: cc33
  - joren: "Hello"
    id: dd44
`;

let server: FakeLibServer;
let down: boolean;
let current: Story;

function newEngine(name: string) {
	return new LibraryEngine({
		blobs: new MemoryBlobCache(),
		clientName: name,
		db: new MemoryLocalDb(),
		debounceMs: 5,
		transport: new HttpTransport(
			'http://fake.invalid',
			server.token,
			name,
			(url, init) =>
				down && name === 'me'
					? Promise.reject(new TypeError('Failed to fetch'))
					: server.fetch(url, init),
			name
		)
	});
}

const Inspect: React.FC = () => {
	current = useStoriesContext().stories[0];
	return null;
};

const Dialog: React.FC<{storyId: string}> = ({storyId}) => {
	const [props, setProps] = React.useState<Record<string, any>>({storyId});

	return (
		<TranslationsDialog
			collapsed={false}
			onChangeCollapsed={jest.fn()}
			onChangeHighlighted={jest.fn()}
			onChangeMaximized={jest.fn()}
			onChangeProps={setProps}
			onClose={jest.fn()}
			{...(props as {storyId: string})}
		/>
	);
};

function storyWith(text: string) {
	const story = fakeStory(1);

	story.passages[0] = fakePassage({
		...story.passages[0],
		name: 'Start',
		text
	});
	return story;
}

async function setup(
	options: {
		key?: string;
		lines?: Record<string, LangLine>;
		text?: string;
	} = {}
) {
	const {key = '', lines} = options;
	const engine = newEngine('me');
	const story = storyWith(
		options.text ??
			(lines ? `sliders.languages: 'ko'\n--\n${SCENE}` : SCENE)
	);
	let id = '';

	await setLibraryEngine(engine, {online: true});
	await engine.sync();

	if (lines) {
		const {own} = engine.createStory(story.id, {name: story.name});

		id = (
			await engine.addAsset(new Uint8Array([1]), 'text/plain', {
				allowDuplicate: true,
				collection: own,
				kind: 'lang',
				lang: 'ko',
				lines,
				main: 'en',
				name: 'ko'
			})
		).asset!.id;
		await engine.flush();
	}

	const result = render(
		<FakeStateProvider prefs={{geminiApiKey: key}} stories={[story]}>
			<Inspect />
			<Dialog storyId={story.id} />
		</FakeStateProvider>
	);

	await act(async () => {
		await engine.idle();
	});

	return {
		...result,
		engine,
		id,
		remote: () => (server.record('asset', id) as AssetRecord | undefined)?.lines,
		story
	};
}

const row = (key: string) =>
	document.querySelector<HTMLElement>(`[data-line="${key}"]`)!;
const cell = (key: string) => row(key).querySelector('textarea')!;

function type(key: string, text: string) {
	fireEvent.focus(cell(key));
	fireEvent.change(cell(key), {target: {value: text}});
}

const originalFetch = global.fetch;

beforeAll(() => {
	if (typeof globalThis.TextEncoder === 'undefined') {
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const util = require('util');

		Object.assign(globalThis, {
			TextDecoder: util.TextDecoder,
			TextEncoder: util.TextEncoder
		});
	}

	if (!globalThis.crypto?.subtle) {
		// eslint-disable-next-line @typescript-eslint/no-var-requires
		const {webcrypto} = require('crypto');

		Object.defineProperty(globalThis, 'crypto', {
			configurable: true,
			value: webcrypto
		});
	}
});

beforeEach(() => {
	window.localStorage.clear();
	server = new FakeLibServer();
	down = false;
});

afterEach(async () => {
	await act(async () => resetLibraryEngineForTests());
	global.fetch = originalFetch;
});

describe('<TranslationsDialog>', () => {
	it('lists every line in order, with its translation', async () => {
		await setup({lines: {aa11: {src: 'Hello', text: '안녕'}}});

		expect(
			[...document.querySelectorAll('[data-line]')].map(one =>
				one.getAttribute('data-line')
			)
		).toEqual(['aa11', 'bb22', 'cc33', 'dd44']);
		expect(cell('aa11').value).toBe('안녕');
		expect(row('cc33')).toHaveTextContent('dialogs.translations.link');
	});

	it('marks an edit until the server has it, and never writes the passage', async () => {
		const {remote, story} = await setup({
			lines: {aa11: {review: true, src: 'Hello', text: '안녕'}}
		});

		type('aa11', '안녕하세요');
		expect(row('aa11')).toHaveClass('unsaved');
		fireEvent.blur(cell('aa11'));
		expect(row('aa11')).toHaveClass('unsaved');
		await waitFor(() => expect(row('aa11')).not.toHaveClass('unsaved'));

		// No `review` left: a person wrote it.
		expect(remote()).toEqual({aa11: {src: 'Hello', text: '안녕하세요'}});
		expect(current.passages).toEqual(story.passages);
	});

	it('stays marked while the server is away, then saves', async () => {
		const {engine, remote} = await setup({lines: {}});

		down = true;
		type('aa11', '안녕');
		fireEvent.blur(cell('aa11'));
		await waitFor(() =>
			expect(
				screen.getByText('dialogs.translations.offline')
			).toBeInTheDocument()
		);
		expect(row('aa11')).toHaveClass('unsaved');
		expect(cell('aa11').value).toBe('안녕');

		down = false;
		await act(async () => engine.flush());
		await waitFor(() => expect(row('aa11')).not.toHaveClass('unsaved'));
		expect(remote()!.aa11.text).toBe('안녕');
	});

	it('writes what was typed when it closes', async () => {
		const {engine, id, unmount} = await setup({lines: {}});

		type('bb22', '램프');
		unmount();
		expect(engine.get(id, 'asset')!.lines!.bb22.text).toBe('램프');
	});

	it('waits for a syllable to be finished', async () => {
		const {engine, id} = await setup({lines: {}});

		jest.useFakeTimers();

		try {
			fireEvent.compositionStart(cell('aa11'));
			type('aa11', '하');
			act(() => void jest.advanceTimersByTime(5000));
			expect(engine.get(id, 'asset')!.lines!.aa11).toBeUndefined();
			expect(cell('aa11').value).toBe('하');

			fireEvent.compositionEnd(cell('aa11'));
			act(() => void jest.advanceTimersByTime(1000));
			expect(engine.get(id, 'asset')!.lines!.aa11.text).toBe('하');
		} finally {
			jest.useRealTimers();
		}
	});

	it("keeps somebody else's edit of another line", async () => {
		const {id, remote} = await setup({lines: {}});
		const other = newEngine('other');

		await other.start();
		await other.sync();
		other.updateAsset(id, {lines: {bb22: {src: 'x', text: '그들'}}});
		await other.flush();

		type('aa11', '나');
		fireEvent.blur(cell('aa11'));
		await waitFor(() => expect(row('aa11')).not.toHaveClass('unsaved'));
		expect(remote()).toMatchObject({aa11: {text: '나'}, bb22: {text: '그들'}});
		await waitFor(() => expect(cell('bb22').value).toBe('그들'));
		await other.dispose();
	});

	it('asks when both changed the same line, and keeps the loser', async () => {
		const {id, remote, story} = await setup({
			lines: {aa11: {src: 'Hello', text: '처음'}}
		});
		const other = newEngine('other');

		await other.start();
		await other.sync();
		other.updateAsset(id, {lines: {aa11: {src: 'Hello', text: '그들'}}});
		await other.flush();

		type('aa11', '나');
		fireEvent.blur(cell('aa11'));
		fireEvent.click(await screen.findByText('dialogs.translations.keepMine'));
		await waitFor(() => expect(remote()!.aa11.text).toBe('나'));
		expect(loadHistory(story.id).ko.aa11.map(({text}) => text)).toEqual([
			'그들',
			'처음'
		]);
		await other.dispose();
	});

	it('keeps one version per edit, restores it, and cleanses', async () => {
		const {engine, id, story} = await setup({
			lines: {aa11: {src: 'Hello', text: '처음'}}
		});
		const kept = () =>
			loadHistory(story.id).ko?.aa11?.map(({text}) => text) ?? [];

		jest.useFakeTimers();

		try {
			type('aa11', '둘');
			act(() => void jest.advanceTimersByTime(1000));
			type('aa11', '둘째');
			act(() => void jest.advanceTimersByTime(1000));
			fireEvent.blur(cell('aa11'));
		} finally {
			jest.useRealTimers();
		}

		expect(kept()).toEqual(['처음']);

		fireEvent.click(screen.getByLabelText('dialogs.translations.versions'));
		fireEvent.click(await screen.findByText(/처음/));
		expect(engine.get(id, 'asset')!.lines!.aa11.text).toBe('처음');
		expect(kept()).toEqual(['둘째', '처음']);

		fireEvent.click(screen.getByLabelText('dialogs.translations.more'));
		fireEvent.click(await screen.findByText('dialogs.translations.cleanse'));
		fireEvent.click(await screen.findByText('common.delete'));
		expect(kept()).toEqual([]);
		expect(cell('aa11').value).toBe('처음');
	});

	it('takes the review mark off without an edit', async () => {
		const {engine, id} = await setup({
			lines: {
				aa11: {src: 'Hi', text: '안녕'},
				bb22: {review: true, src: 'The lamp hums.', text: '램프'}
			}
		});

		// aa11: the source was reworded since.
		const buttons = screen.getAllByText('dialogs.translations.looksRight');

		expect(buttons).toHaveLength(2);
		buttons.forEach(button => fireEvent.click(button));
		expect(engine.get(id, 'asset')!.lines).toEqual({
			aa11: {src: 'Hello', text: '안녕'},
			bb22: {src: 'The lamp hums.', text: '램프'}
		});
	});

	it('keeps a row while its filter is on', async () => {
		await setup({lines: {aa11: {src: 'Hello', text: '안녕'}}});
		fireEvent.change(screen.getByLabelText('dialogs.translations.show'), {
			target: {value: 'missing'}
		});
		expect(row('aa11')).toBeNull();
		type('bb22', '램프');
		fireEvent.blur(cell('bb22'));
		expect(cell('bb22').value).toBe('램프');
	});

	it('adds a language: ids on every line, and the story names it', async () => {
		const {engine, story} = await setup({
			text: '[scene]\nbeats:\n  - mira: "Hello"\n  - box: "Hum"\n'
		});

		fireEvent.click(screen.getByText('common.add'));
		await waitFor(() =>
			expect(document.querySelectorAll('[data-line]')).toHaveLength(2)
		);
		expect(current.passages[0].text).toContain('sliders.languages: "ko"');
		expect(linesOf(current.passages).map(({text}) => text)).toEqual([
			'Hello',
			'Hum'
		]);
		expect(engine.resolver(story.id).asset('ko')).toMatchObject({
			kind: 'lang',
			lang: 'ko',
			main: 'en'
		});
	});

	it('changes nothing in a story without a language', async () => {
		const {story} = await setup();

		expect(current).toEqual(story);
		expect(server.allRecords()).toEqual([]);
	});

	describe('auto translate', () => {
		const press = () =>
			fireEvent.click(
				screen.getByRole('button', {name: /autoTranslateHint/})
			);

		it('says so when there is no key, and sends nothing', async () => {
			global.fetch = jest.fn() as any;
			await setup({lines: {}});
			press();
			expect(
				await screen.findByText('dialogs.translations.noKey')
			).toBeInTheDocument();
			expect(screen.getByText('dialogs.aiPrefs.open')).toBeInTheDocument();
			expect(global.fetch).not.toHaveBeenCalled();
		});

		it('fills only what is missing, for review', async () => {
			const asked: string[] = [];

			global.fetch = jest.fn(async (_url, init) => {
				const {translate} = JSON.parse(
					JSON.parse(init.body).contents[0].parts[0].text
				);

				asked.push(...translate);
				return {
					json: async () => ({
						candidates: [
							{
								content: {
									parts: [
										{
											text: JSON.stringify(
												translate.map((id: string) => ({id, text: `${id}!`}))
											)
										}
									]
								}
							}
						]
					}),
					ok: true
				};
			}) as any;

			const {engine, id} = await setup({
				key: 'k',
				lines: {aa11: {src: 'Hello', text: '안녕'}}
			});

			press();
			await screen.findByText('dialogs.translations.filled');

			// dd44 says the same as aa11, cc33 has a link: neither goes to Google.
			expect(asked).toEqual(['bb22']);
			expect(engine.get(id, 'asset')!.lines).toEqual({
				aa11: {src: 'Hello', text: '안녕'},
				bb22: {review: true, src: 'The lamp hums.', text: 'bb22!'},
				dd44: {review: true, src: 'Hello', text: '안녕'}
			});
		});
	});
});
