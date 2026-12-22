import {IconAlertTriangle} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {videoSource} from '@sliders/scene-types';
import type {EntityId, Scene, Stage} from '@sliders/scene-types';
import type {SceneWrite} from './use-scene-writer';
import {uniqueEntityId} from './scene-gestures';
import './video-link.css';

/** A linked file past this is a slow start for a reader. YouTube and Drive scale their own. */
export const LARGE_VIDEO_BYTES = 50 * 1024 * 1024;

/** Every video url the scene shows: on stage now (`from:` included), or on a later beat. */
export function sceneVideoUrls(stage: Stage, scene?: Scene): string[] {
	const urls = new Set<string>();

	for (const entity of [
		...Object.values(stage.entities ?? {}),
		...Object.values(scene?.entities ?? {})
	]) {
		if (entity?.video?.url) {
			urls.add(entity.video.url);
		}
	}

	return [...urls];
}

/** Bytes of each direct file, for the servers that let another site ask. */
function useVideoBytes(urls: string[]): Record<string, number> {
	const [bytes, setBytes] = React.useState<Record<string, number>>({});
	const key = urls.join('\n');

	React.useEffect(() => {
		const abort = new AbortController();
		// The url is typed a letter at a time; ask about the finished one.
		const timer = window.setTimeout(() => {
			for (const url of key.split('\n')) {
				if (videoSource(url)?.type !== 'file') {
					continue;
				}

				fetch(url, {method: 'HEAD', signal: abort.signal})
					.then(response => {
						const length = Number(response.headers.get('content-length'));

						if (response.ok && length > 0) {
							setBytes(old => ({...old, [url]: length}));
						}
					})
					// No CORS, no network: the size is a bonus, not a check.
					.catch(() => undefined);
			}
		}, 600);

		return () => {
			window.clearTimeout(timer);
			abort.abort();
		};
	}, [key]);

	return bytes;
}

/** Editor only: what an author signs up for with a linked video. */
export const VideoLinkBanner: React.FC<{scene?: Scene; stage: Stage}> = props => {
	const {t} = useTranslation();
	const urls = sceneVideoUrls(props.stage, props.scene);
	const bytes = useVideoBytes(urls);

	if (urls.length === 0) {
		return null;
	}

	const key = 'dialogs.passageEdit.scenePreview.video';
	const largest = Math.max(0, ...urls.map(url => bytes[url] ?? 0));

	return (
		<div className="scene-video-links" data-testid="scene-video-links" role="status">
			<IconAlertTriangle size={16} />
			<span>
				{t(`${key}.linked`)}
				{urls.some(url => videoSource(url)?.type === 'drive') &&
					` ${t(`${key}.drive`)}`}
				{largest > LARGE_VIDEO_BYTES &&
					` ${t(`${key}.large`, {
						size: Math.round(largest / (1024 * 1024))
					})}`}
			</span>
		</div>
	);
};

/** A new video entry, centred. Half size: the whole stage would hide the scene. */
export function videoWrite(url: string, taken: EntityId[]): SceneWrite {
	const id = uniqueEntityId('video', taken);

	return {
		id,
		kind: 'prop',
		patch: {
			at: {x: 0, y: 0},
			kind: 'prop',
			ref: id,
			scale: 0.5,
			video: {url}
		},
		struct: 'add'
	};
}

export const VideoLinkForm: React.FC<{
	onAdd: (url: string) => void;
	onCancel: () => void;
}> = ({onAdd, onCancel}) => {
	const {t} = useTranslation();
	const [url, setUrl] = React.useState('');
	const valid = !!videoSource(url);
	const label = t('dialogs.passageEdit.scenePreview.video.address');

	return (
		<form
			className="scene-video-form"
			onKeyDown={event => {
				if (event.key === 'Escape') {
					event.stopPropagation();
					onCancel();
				}
			}}
			onSubmit={event => {
				event.preventDefault();

				if (valid) {
					onAdd(url.trim());
				}
			}}
		>
			<input
				aria-label={label}
				autoFocus
				onChange={event => setUrl(event.target.value)}
				placeholder={label}
				type="text"
				value={url}
			/>
			<button disabled={!valid} type="submit">
				{t('common.add')}
			</button>
			<button onClick={onCancel} type="button">
				{t('common.cancel')}
			</button>
		</form>
	);
};
