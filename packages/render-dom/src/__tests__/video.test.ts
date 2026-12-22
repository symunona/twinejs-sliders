/**
 * Linked videos through the renderer. jsdom plays nothing, so this pins what is asked of
 * each player: the element, its src, the messages — and that leaving silences it.
 */

import type {EntityVideo, Stage} from '@sliders/scene-types';
import {diffStages} from '@sliders/scene-core';
import {DomRenderer} from '../dom-renderer';

const YT = 'https://youtu.be/dQw4w9WgXcQ';
const DRIVE = 'https://drive.google.com/file/d/abc123/view';
const FILE = 'https://a.test/f.mp4';

const play = jest.fn();
const pause = jest.fn();

beforeEach(() => {
	play.mockImplementation(function (this: HTMLVideoElement) {
		Object.defineProperty(this, 'paused', {configurable: true, value: false});
		return Promise.resolve();
	});
	pause.mockImplementation(function (this: HTMLVideoElement) {
		Object.defineProperty(this, 'paused', {configurable: true, value: true});
	});
	Object.assign(window.HTMLMediaElement.prototype, {
		load: () => undefined,
		pause,
		play
	});
	document.body.innerHTML = '';
});

afterEach(() => jest.useRealTimers());

function stage(video?: EntityVideo): Stage {
	return {
		camera: {at: {x: 0, y: 0}, zoom: 1},
		entities: video
			? {
					film: {
						at: {x: 0, y: 0},
						flip: false,
						id: 'film',
						kind: 'prop',
						opacity: 1,
						ref: 'film',
						scale: 0.5,
						video
					}
			  }
			: {},
		fx: []
	};
}

async function mounted(playback = true) {
	const mount = document.createElement('div');

	Object.defineProperty(mount, 'clientWidth', {value: 1920});
	Object.defineProperty(mount, 'clientHeight', {value: 1080});
	document.body.appendChild(mount);

	const resolver = {
		character: jest.fn(async () => undefined),
		meta: jest.fn(async () => undefined),
		url: jest.fn(async () => undefined)
	};
	const renderer = new DomRenderer();

	renderer.setVideoPlayback(playback);
	await renderer.mount(mount, resolver);

	let last = stage();
	const show = async (video?: EntityVideo) => {
		const next = stage(video);

		await renderer.apply(next, diffStages(last, next));
		last = next;
	};

	return {mount, renderer, resolver, show};
}

it('draws a file without asking the asset store, half stage and centred', async () => {
	const {mount, resolver, show} = await mounted();

	await show({url: FILE});

	const box = mount.querySelector<HTMLElement>('.sliders-entity')!;

	expect(mount.querySelector('video')!.src).toBe(FILE);
	expect(mount.querySelector('.sliders-placeholder')).toBeNull();
	expect(resolver.url).not.toHaveBeenCalledWith('film');
	expect(box.style.width).toBe('960px');
	expect(box.style.height).toBe('540px');
	expect(box.style.transform).toContain('480px');
	expect(play).toHaveBeenCalled();
});

it('keeps the element across beats and plays on the one that says so', async () => {
	const {mount, renderer, show} = await mounted();

	await show({autoplay: false, url: FILE});
	const el = mount.querySelector('video')!;

	expect(play).not.toHaveBeenCalled();
	await show({autoplay: false, play: true, url: FILE});
	expect(mount.querySelector('video')).toBe(el);
	expect(play).toHaveBeenCalledTimes(1);

	renderer.destroy();
	expect(el.hasAttribute('src')).toBe(false);
});

it('plays muted when sound is refused', async () => {
	const {mount, show} = await mounted();

	play.mockImplementationOnce(() => Promise.reject(new Error('NotAllowed')));
	await show({url: FILE});
	await Promise.resolve();
	await Promise.resolve();

	expect(mount.querySelector('video')!.muted).toBe(true);
	expect(play).toHaveBeenCalledTimes(2);
});

it('drives YouTube once it answers, and drops it on destroy', async () => {
	const {mount, renderer, show} = await mounted();

	await show({autoplay: false, url: YT});

	const frame = mount.querySelector('iframe')!;
	const sent: string[] = [];

	jest
		.spyOn(frame.contentWindow!, 'postMessage')
		.mockImplementation((message: any) => {
			const {event, func} = JSON.parse(message);

			sent.push(func ?? event);
		});

	const answer = () =>
		window.dispatchEvent(
			new MessageEvent('message', {
				data: JSON.stringify({event: 'onReady'}),
				source: frame.contentWindow
			})
		);

	expect(frame.src).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
	expect(frame.hasAttribute('data-controls')).toBe(false);

	await show({autoplay: false, play: true, url: YT});
	expect(mount.querySelector('iframe')).toBe(frame);
	expect(sent).not.toContain('playVideo');

	answer();
	expect(sent.filter(s => s !== 'listening')).toEqual(['unMute', 'playVideo']);

	await show({autoplay: false, play: false, url: YT});
	expect(sent[sent.length - 1]).toBe('pauseVideo');

	renderer.destroy();
	expect(frame.isConnected).toBe(false);
});

it('loads Drive only once told to play, with a way past it', async () => {
	const {mount, show} = await mounted();

	await show({autoplay: false, url: DRIVE});
	expect(mount.querySelector('iframe')).toBeNull();
	expect(mount.textContent).toContain('Google Drive video');

	await show({autoplay: false, play: true, url: DRIVE});
	expect(mount.querySelector('iframe')!.src).toBe(
		'https://drive.google.com/file/d/abc123/preview'
	);
	expect(mount.querySelector('.sliders-video-strip')).not.toBeNull();

	await show({autoplay: false, play: false, url: DRIVE});
	expect(mount.querySelector('iframe')).toBeNull();
});

it('never plays in the editor', async () => {
	const {mount, show} = await mounted(false);

	await show({play: true, url: YT});
	expect(mount.querySelector('iframe')).toBeNull();
	expect(mount.querySelector('img')!.src).toContain('/vi/dQw4w9WgXcQ/');

	await show({play: true, url: DRIVE});
	expect(mount.querySelector('iframe')).toBeNull();

	await show({play: true, url: FILE});
	expect(mount.querySelector('video')).not.toBeNull();
	expect(play).not.toHaveBeenCalled();
});

it('replaces the player when the url changes', async () => {
	const {mount, show} = await mounted();

	await show({url: FILE});
	await show({url: YT});
	expect(mount.querySelector('video')).toBeNull();
	expect(mount.querySelectorAll('iframe')).toHaveLength(1);
});
