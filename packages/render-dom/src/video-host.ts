/**
 * One linked video on the stage (`video: {url}`): a `<video>`, a YouTube player or a Drive
 * preview, behind one `sync()`.
 *
 * | | drive it | takes the pointer |
 * |---|---|---|
 * | file | the element | with `controls` |
 * | YouTube | postMessage | with `controls` |
 * | Drive | cannot: loaded on play, the reader presses its button | always, bar a strip at the bottom |
 *
 * `el` is a plain div the renderer places like any picture. Whatever plays is inside it, so
 * `stop()` can throw that away: a detached `<video>` plays on, and an iframe has no other
 * off switch.
 */

import {videoSource, youtubeEmbed} from '@sliders/scene-types';
import type {EntityVideo, VideoSource} from '@sliders/scene-types';

export interface VideoState {
	video: EntityVideo;
	/** The story is muted. */
	muted: boolean;
	/** False in the editor: a still, nothing plays. */
	playback: boolean;
}

/** The player answers nothing until it has loaded; ask again this often until it does. */
const HELLO_MS = 250;
/** No picture this long after asking for sound without a gesture = the browser refused. */
const REFUSED_MS = 2500;

/** `navigator.userActivation`, unknown to the pinned DOM lib. */
interface ActivationNavigator extends Navigator {
	userActivation?: {hasBeenActive: boolean};
}

export class VideoHost {
	readonly el: HTMLDivElement;
	private readonly source?: VideoSource;
	private file?: HTMLVideoElement;
	private frame?: HTMLIFrameElement;
	private still?: HTMLElement;
	/** What the YouTube player was last told, so an unchanged beat says nothing. */
	private told: {muted?: boolean; play?: boolean} = {};
	private wanted = {muted: false, play: false};
	private ready = false;
	private playerState?: number;
	private hello?: ReturnType<typeof setInterval>;
	private refusal?: ReturnType<typeof setTimeout>;

	constructor(private readonly doc: Document, readonly url: string) {
		this.source = videoSource(url);
		this.el = doc.createElement('div');
		this.el.className = 'sliders-video';
		this.el.dataset.video = this.source?.type ?? 'none';
	}

	sync(state: VideoState): void {
		const {video} = state;
		const play = state.playback && (video.play ?? video.autoplay ?? true);
		const muted = video.muted === true || state.muted;

		this.el.dataset.play = String(play);

		switch (this.source?.type) {
			case 'file':
				this.syncFile(this.source.url, video, play, muted);
				break;

			case 'youtube':
				if (state.playback) {
					this.syncYoutube(this.source, video, play, muted);
				} else {
					this.dropFrame();
					this.showStill(this.source.thumbnail);
				}

				break;

			case 'drive':
				if (play) {
					this.syncDrive(this.source.embed);
				} else {
					this.dropFrame();
					this.showStill();
				}

				break;

			default:
				this.showStill();
		}
	}

	/** Silence it for good. The element is on its way out. */
	stop(): void {
		if (this.file) {
			this.file.pause();
			this.file.removeAttribute('src');
			this.file.load?.();
			this.file.remove();
			this.file = undefined;
		}

		this.dropFrame();
	}

	// -- file ---------------------------------------------------------------

	private syncFile(
		url: string,
		video: EntityVideo,
		play: boolean,
		muted: boolean
	): void {
		if (!this.file) {
			const made = this.doc.createElement('video');

			made.playsInline = true;
			made.preload = 'auto';
			made.disablePictureInPicture = true;
			made.setAttribute('playsinline', '');
			// A dead link says so instead of leaving a hole nobody can explain.
			made.addEventListener('error', () => {
				if (this.file === made) {
					this.el.dataset.error = 'true';
					this.showStill();
				}
			});
			made.src = url;
			this.file = made;
			this.el.appendChild(made);
		}

		const el = this.file;

		el.controls = video.controls === true;
		el.loop = video.loop === true;
		el.toggleAttribute('data-controls', el.controls);

		if (this.el.dataset.videoMuted !== 'policy') {
			el.muted = muted;
		}

		if (!play) {
			if (!el.paused) {
				el.pause();
			}

			return;
		}

		if (!el.paused || el.ended) {
			return;
		}

		// Refused sound before a gesture: play muted. A frozen first frame reads as a
		// broken player.
		el.play()?.catch?.(() => {
			if (el.muted || this.el.dataset.play !== 'true' || this.file !== el) {
				return;
			}

			el.muted = true;
			this.el.dataset.videoMuted = 'policy';
			void el.play()?.catch?.(() => undefined);
		});
	}

	// -- YouTube ------------------------------------------------------------

	private syncYoutube(
		source: Extract<VideoSource, {type: 'youtube'}>,
		video: EntityVideo,
		play: boolean,
		muted: boolean
	): void {
		const controls = video.controls === true;
		const src = youtubeEmbed(source, {
			controls,
			loop: video.loop === true,
			origin: this.doc.defaultView?.location.origin
		});

		if (this.frame?.getAttribute('src') !== src) {
			this.dropFrame();
			this.openFrame(src);
			this.listen();
		}

		this.frame!.toggleAttribute('data-controls', controls);
		this.wanted = {muted, play};
		this.tell();
	}

	/** The player starts talking once it hears `listening`, and only after it has loaded. */
	private listen(): void {
		const view = this.doc.defaultView;

		view?.addEventListener('message', this.onMessage);
		this.hello = setInterval(() => this.post({event: 'listening'}), HELLO_MS);
	}

	private onMessage = (event: MessageEvent): void => {
		if (!this.frame || event.source !== this.frame.contentWindow) {
			return;
		}

		let data: {event?: string; info?: {playerState?: number} | null} | undefined;

		try {
			data =
				typeof event.data === 'string' ? JSON.parse(event.data) : undefined;
		} catch (error) {
			return;
		}

		const state = data?.info?.playerState;

		if (typeof state === 'number') {
			this.playerState = state;
		}

		if (
			!this.ready &&
			(data?.event === 'onReady' || data?.event === 'initialDelivery')
		) {
			this.ready = true;
			clearInterval(this.hello);
			this.tell();
		}
	};

	private tell(): void {
		if (!this.ready) {
			return;
		}

		const muted =
			this.wanted.muted || this.el.dataset.videoMuted === 'policy';

		if (muted !== this.told.muted) {
			this.told.muted = muted;
			this.command(muted ? 'mute' : 'unMute');
		}

		if (this.wanted.play === (this.told.play ?? false)) {
			return;
		}

		this.told.play = this.wanted.play;
		this.command(this.wanted.play ? 'playVideo' : 'pauseVideo');
		clearTimeout(this.refusal);

		// A refusal is silent here, so it is a timer: asked for sound, no gesture yet,
		// nothing playing (1) or buffering (3).
		if (
			this.wanted.play &&
			!muted &&
			!(this.doc.defaultView?.navigator as ActivationNavigator | undefined)
				?.userActivation?.hasBeenActive
		) {
			this.refusal = setTimeout(() => {
				if (
					this.wanted.play &&
					this.playerState !== 1 &&
					this.playerState !== 3
				) {
					this.el.dataset.videoMuted = 'policy';
					this.told.muted = true;
					this.command('mute');
					this.command('playVideo');
				}
			}, REFUSED_MS);
		}
	}

	private command(func: string): void {
		this.post({args: [], event: 'command', func});
	}

	private post(message: Record<string, unknown>): void {
		this.frame?.contentWindow?.postMessage(
			JSON.stringify({...message, channel: 'widget', id: 1}),
			'*'
		);
	}

	// -- Drive --------------------------------------------------------------

	private syncDrive(embed: string): void {
		if (this.frame) {
			return;
		}

		this.openFrame(embed);
		this.frame!.dataset.controls = 'true';

		// A full-stage Drive video would eat every click there is. The strip under it lets
		// them through to the stage, so there is always a way on.
		const strip = this.doc.createElement('div');

		strip.className = 'sliders-video-strip';
		strip.textContent = '▸';
		this.el.appendChild(strip);
	}

	// -- shared -------------------------------------------------------------

	private openFrame(src: string): void {
		const frame = this.doc.createElement('iframe');

		frame.setAttribute('allow', 'autoplay; encrypted-media; fullscreen');
		frame.setAttribute('allowfullscreen', '');
		// YouTube refuses to play for a page that hides where it is (error 153).
		frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
		frame.setAttribute('src', src);
		this.el.replaceChildren(frame);
		this.still = undefined;
		this.frame = frame;
	}

	private dropFrame(): void {
		clearInterval(this.hello);
		clearTimeout(this.refusal);
		this.doc.defaultView?.removeEventListener('message', this.onMessage);
		this.frame?.remove();
		this.frame = undefined;
		this.el.querySelector('.sliders-video-strip')?.remove();
		this.ready = false;
		this.told = {};
		this.playerState = undefined;
	}

	/** A picture where there is one, a labelled box where there is not. */
	private showStill(picture?: string): void {
		if (this.still) {
			return;
		}

		if (picture) {
			const img = this.doc.createElement('img');

			img.alt = '';
			img.draggable = false;
			img.src = picture;
			this.still = img;
		} else {
			this.still = this.doc.createElement('div');
			this.still.className = 'sliders-video-label';
			this.still.textContent =
				this.source?.type === 'drive'
					? '▶ Google Drive video'
					: `Video did not load\n${this.url}`;
		}

		this.el.replaceChildren(this.still);
	}
}
