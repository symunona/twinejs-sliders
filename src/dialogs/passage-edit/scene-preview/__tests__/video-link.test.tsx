import {act, fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import {emptyStage} from '@sliders/scene-types';
import {parseScene} from '@sliders/scene-schema';
import {VideoLinkBanner, VideoLinkForm, videoWrite} from '../video-link';

const key = 'dialogs.passageEdit.scenePreview.video';

function banner(url?: string) {
	const {scene} = parseScene(
		url ? `props:\n  film: {video: {url: "${url}"}}` : 'bg: x'
	);

	return render(<VideoLinkBanner scene={scene} stage={emptyStage()} />);
}

describe('<VideoLinkBanner>', () => {
	const realFetch = global.fetch;

	beforeEach(() => jest.useFakeTimers());
	afterEach(() => {
		jest.useRealTimers();
		global.fetch = realFetch;
	});

	it('is absent without a linked video', () => {
		banner();
		expect(screen.queryByTestId('scene-video-links')).toBeNull();
	});

	it('adds the access warning for Drive only', () => {
		const {unmount} = banner('https://youtu.be/dQw4w9WgXcQ');

		expect(screen.getByRole('status').textContent).toBe(`${key}.linked`);
		unmount();
		banner('https://drive.google.com/file/d/abc/view');
		expect(screen.getByRole('status').textContent).toContain(`${key}.drive`);
	});

	it.each([
		[60, true],
		[10, false]
	])('a %i MB file is called large: %s', async (mb, large) => {
		global.fetch = (async () => ({
			headers: new Headers({'content-length': String(mb * 1024 * 1024)}),
			ok: true
		})) as any;
		banner('https://a.test/f.mp4');
		await act(async () => {
			jest.advanceTimersByTime(1000);
		});
		expect(
			screen.getByRole('status').textContent!.includes(`${key}.large`)
		).toBe(large);
	});

	it('says nothing more when the server refuses to be asked', async () => {
		global.fetch = (async () => {
			throw new TypeError('CORS');
		}) as any;
		banner('https://a.test/f.mp4');
		await act(async () => {
			jest.advanceTimersByTime(1000);
		});
		expect(screen.getByRole('status').textContent).toBe(`${key}.linked`);
	});
});

it('adds only a usable address', () => {
	const onAdd = jest.fn();

	render(<VideoLinkForm onAdd={onAdd} onCancel={jest.fn()} />);

	const input = screen.getByRole('textbox');

	fireEvent.change(input, {target: {value: 'film.mp4'}});
	fireEvent.submit(input);
	expect(onAdd).not.toHaveBeenCalled();
	fireEvent.change(input, {target: {value: ' https://a.test/f.mp4 '}});
	fireEvent.submit(input);
	expect(onAdd).toHaveBeenCalledWith('https://a.test/f.mp4');
});

it('names a second video apart from the first', () => {
	expect(videoWrite('https://a.test/f.mp4', ['video'])).toMatchObject({
		id: 'video-2',
		patch: {ref: 'video-2', video: {url: 'https://a.test/f.mp4'}}
	});
});
