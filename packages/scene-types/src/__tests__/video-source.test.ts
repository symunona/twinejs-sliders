import {videoSource, youtubeEmbed} from '../video-source';

const ID = 'dQw4w9WgXcQ';

describe('videoSource', () => {
	it.each([
		[`https://www.youtube.com/watch?v=${ID}`, 0],
		[`https://m.youtube.com/watch?feature=x&v=${ID}&t=1m30s`, 90],
		[`https://youtu.be/${ID}?t=42`, 42],
		[`https://www.youtube.com/embed/${ID}?start=7`, 7],
		[`https://youtube.com/shorts/${ID}`, 0],
		[`https://www.youtube-nocookie.com/embed/${ID}`, 0]
	])('%s is YouTube, from %is', (url, start) => {
		expect(videoSource(url)).toMatchObject({id: ID, start, type: 'youtube'});
	});

	it.each([
		'https://drive.google.com/file/d/1O4l_vom6-y/view?usp=sharing',
		'https://drive.google.com/file/u/0/d/1O4l_vom6-y/preview',
		'https://drive.google.com/uc?export=download&id=1O4l_vom6-y'
	])('%s is Drive', url => {
		expect(videoSource(url)).toMatchObject({
			embed: 'https://drive.google.com/file/d/1O4l_vom6-y/preview',
			type: 'drive'
		});
	});

	it('takes anything else on http(s) as a file', () => {
		expect(videoSource(' https://a.test/f.mp4 ')).toEqual({
			type: 'file',
			url: 'https://a.test/f.mp4'
		});
		expect(videoSource('https://youtube.com/@someone')?.type).toBe('file');
	});

	it.each(['', 'film.mp4', 'javascript:alert(1)', 'blob:https://a.test/1', 'data:video/mp4,x'])(
		'refuses %p',
		url => expect(videoSource(url)).toBeUndefined()
	);
});

it('loops a YouTube video as a playlist of itself', () => {
	const source = videoSource(`https://youtu.be/${ID}?t=5`) as any;
	const url = new URL(
		youtubeEmbed(source, {controls: false, loop: true, origin: 'null'})
	);

	expect(Object.fromEntries(url.searchParams)).toMatchObject({
		controls: '0',
		enablejsapi: '1',
		loop: '1',
		playlist: ID,
		start: '5'
	});
	expect(url.searchParams.has('origin')).toBe(false);
});
