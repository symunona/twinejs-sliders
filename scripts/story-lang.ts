/**
 * Translate a story on the server (docs/sliders/20-i18n.md). Until the editor can. Run via
 * the .mjs next to it:
 *
 *   node scripts/story-lang.mjs extract <storyId> --lang ko --dir <work>
 *   …fill `text` in <work>/ko.json…
 *   node scripts/story-lang.mjs apply <storyId> --lang ko --dir <work> [--cover <image>] [--dry-run]
 *
 * `extract` reads only: it backs the story up, gives every line an id and lists the lines.
 * `apply` writes the language asset (and the cover), then the story, `If-Match` the
 * revision that was extracted. It refuses while somebody has the story open.
 *
 * Server + token: LIB_SERVER_URL/LIB_TOKEN, else the twine-cli profile (--profile).
 * The token is never printed.
 */
import {
	HttpTransport,
	LibraryEngine,
	MemoryBlobCache,
	MemoryLocalDb
} from '@sliders/asset-library';
import type {AssetRecord} from '@sliders/asset-library';
import {sniffImage} from '@sliders/asset-store';
import {sourceLines} from '@sliders/scene-core';
import {stampLineIds} from '@sliders/scene-edit';
import {extractSceneBlock} from '@sliders/scene-index';
import {parseScene, storyLanguages} from '@sliders/scene-schema';
import type {LangLine} from '@sliders/scene-types';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename, extname, join} from 'node:path';
import {parseArgs} from 'node:util';
import type {Story} from '../src/store/stories';
import {LibraryAssetStore} from '../src/store/asset-library/story-asset-store';
import {collectAssetRefs} from '../src/util/sliders-bundle/collect-asset-refs';
import {resolveBundleRefs} from '../src/util/sliders-bundle/resolve-refs';
import {writeStoryCover} from '../src/util/story-cover';
import {writeStoryLanguages} from '../src/util/story-languages';

const CLIENT = 'story-lang';

interface Work {
	storyId: string;
	/** The revision the lines were read from. */
	rev: number;
	lang: string;
	main: string;
	lines: Record<string, LangLine & {where: string}>;
}

function target(profile?: string): {server: string; token: string} {
	const {LIB_SERVER_URL: server, LIB_TOKEN: token} = process.env;

	if (server && token) {
		return {server, token};
	}

	const config = JSON.parse(
		readFileSync(join(homedir(), '.config/twine-cli/config.json'), 'utf8')
	);
	const found = config.profiles?.[profile ?? config.profile ?? 'live'];

	if (!found?.server || !found?.token) {
		throw new Error('no server/token: LIB_SERVER_URL + LIB_TOKEN or a twine-cli profile');
	}

	return {server: found.server.replace(/\/$/, ''), token: found.token};
}

async function getStory(
	{server, token}: {server: string; token: string},
	id: string
): Promise<{raw: string; rev: number; story: Story}> {
	const response = await fetch(`${server}/api/v1/stories/${id}`, {
		headers: {Authorization: `Bearer ${token}`}
	});

	if (!response.ok) {
		throw new Error(`GET story: HTTP ${response.status}`);
	}

	const raw = await response.text();

	return {
		raw,
		rev: Number((response.headers.get('etag') ?? '').replace(/\D/g, '')),
		story: JSON.parse(raw) as Story
	};
}

/** Who is in the story right now, by name. Reads the socket's first message, then leaves. */
function whoIsIn(
	{server, token}: {server: string; token: string},
	storyId: string
): Promise<string[]> {
	return new Promise((resolve, reject) => {
		const socket = new WebSocket(
			`${server.replace(/^http/, 'ws')}/api/v1/events`,
			['bearer', token]
		);
		const timer = setTimeout(() => {
			socket.close();
			reject(new Error('no presence from the server in 10 s'));
		}, 10_000);

		socket.onopen = () =>
			socket.send(
				JSON.stringify({client: CLIENT, name: CLIENT, stories: [], t: 'hello'})
			);
		socket.onerror = () => {
			clearTimeout(timer);
			reject(new Error('the events socket refused'));
		};
		socket.onmessage = event => {
			const message = JSON.parse(String(event.data));

			if (message.t === 'welcome') {
				clearTimeout(timer);
				socket.close();
				resolve(
					message.clients
						.filter((one: {story: string | null}) => one.story === storyId)
						.map((one: {name: string}) => one.name)
				);
			}
		};
	});
}

function newId(taken: Set<string>): string {
	for (;;) {
		// A letter first: `1e3` and `0755` are numbers in YAML.
		const id =
			'abcdefghijkmnpqrstuvwxyz'[Math.floor(Math.random() * 24)] +
			Math.random().toString(36).slice(2, 5).padEnd(3, 'x');

		// Nor `null`, `true`: no such words of four with a digit in them.
		if (/\d/.test(id) && !taken.has(id)) {
			taken.add(id);
			return id;
		}
	}
}

function linesOf(story: Story) {
	return story.passages.flatMap(passage => {
		const block = extractSceneBlock(passage.text);

		return block
			? sourceLines(parseScene(block.text).scene).map(line => ({
					...line,
					passage: passage.name
			  }))
			: [];
	});
}

function stamp(story: Story): Story {
	const taken = new Set(linesOf(story).map(line => line.key.split('/')[0]));

	return {
		...story,
		passages: story.passages.map(passage => {
			const block = extractSceneBlock(passage.text);

			if (!block) {
				return passage;
			}

			const {offset} = block;
			const text =
				passage.text.slice(0, offset) +
				stampLineIds(block.text, () => newId(taken)) +
				passage.text.slice(offset + block.text.length);

			return {...passage, text};
		})
	};
}

async function openLibrary({server, token}: {server: string; token: string}) {
	const engine = new LibraryEngine({
		blobs: new MemoryBlobCache(),
		clientName: CLIENT,
		db: new MemoryLocalDb(),
		debounceMs: 60_000,
		transport: new HttpTransport(server, token, CLIENT)
	});

	await engine.start();
	await engine.sync();
	return engine;
}

/** The story's translation: one it names (that may be in a shared collection), else its own. */
function langOf(
	engine: LibraryEngine,
	story: Story,
	lang: string
): AssetRecord | undefined {
	const resolver = engine.resolver(story.id);
	const own = engine.binding(story.id)?.own;

	return [
		...storyLanguages(story.passages).map(name => resolver.asset(name)),
		...(own ? engine.assets(own) : [])
	].find(asset => asset?.kind === 'lang' && asset.lang === lang);
}

async function main() {
	const {positionals, values} = parseArgs({
		allowPositionals: true,
		options: {
			cover: {type: 'string'},
			dir: {type: 'string'},
			'dry-run': {type: 'boolean'},
			lang: {type: 'string'},
			main: {default: 'en', type: 'string'},
			profile: {type: 'string'}
		}
	});
	const [command, storyId] = positionals;
	const {dir, lang} = values;

	if (!storyId || !dir || !lang || !['apply', 'extract'].includes(command)) {
		throw new Error('story-lang extract|apply <storyId> --lang ko --dir <work>');
	}

	const live = target(values.profile);
	const {raw, rev, story} = await getStory(live, storyId);
	const workFile = join(dir, `${lang}.json`);
	const stampedFile = join(dir, 'story-stamped.json');

	if (command === 'extract') {
		if (existsSync(workFile)) {
			throw new Error(`${workFile} is there already`);
		}

		const stamped = stamp(story);
		const engine = await openLibrary(live);
		const before = langOf(engine, story, lang);
		const lines: Work['lines'] = {};

		await engine.dispose();

		for (const line of linesOf(stamped)) {
			const known = before?.lines?.[line.key];

			lines[line.key] = {
				where: `${line.passage}${line.who ? ` · ${line.who}` : ''}`,
				src: line.text,
				text: known?.text ?? '',
				...(known && known.src === line.text && !known.review
					? {}
					: {review: true})
			};
		}

		mkdirSync(dir, {recursive: true});
		writeFileSync(join(dir, `story-backup-rev${rev}.json`), raw);
		writeFileSync(stampedFile, JSON.stringify(stamped));
		writeFileSync(
			workFile,
			JSON.stringify({storyId, rev, lang, main: values.main, lines}, null, 2)
		);
		console.log(`${Object.keys(lines).length} lines, rev ${rev} -> ${workFile}`);
		return;
	}

	const work = JSON.parse(readFileSync(workFile, 'utf8')) as Work;
	const stamped = JSON.parse(readFileSync(stampedFile, 'utf8')) as Story;

	if (work.storyId !== storyId || work.rev !== rev) {
		throw new Error(`the story is at rev ${rev}, the lines are from ${work.rev}. Extract again.`);
	}

	const lines: Record<string, LangLine> = {};

	for (const [key, {review, src, text}] of Object.entries(work.lines)) {
		if (!text) {
			console.log(`no translation: ${key} (${work.lines[key].where})`);
			continue;
		}

		if (/\[\[/.test(`${src}${text}`)) {
			console.log(`has a link, plays the source: ${key}`);
		}

		lines[key] = {src, text, ...(review ? {review} : {})};
	}

	const people = await whoIsIn(live, storyId);

	if (people.length > 0) {
		throw new Error(`open by ${people.join(', ')}`);
	}

	console.log(`${Object.keys(lines).length} lines, nobody has the story open`);

	if (values['dry-run']) {
		return;
	}

	const engine = await openLibrary(live);

	try {
		const {own} =
			engine.binding(storyId) ?? engine.createStory(storyId, {name: story.name});
		const mine = engine.assets(own);
		const fields = {lang, lines, main: work.main};
		const existing = langOf(engine, stamped, lang);
		let asset: AssetRecord | undefined;

		if (existing) {
			asset = engine.updateAsset(existing.id, fields);
		} else {
			// A record needs bytes. These say what it is to whoever downloads them.
			asset = (
				await engine.addAsset(
					new TextEncoder().encode(`Sliders translation: ${lang}\n`),
					'text/plain',
					{...fields, allowDuplicate: true, collection: own, kind: 'lang', name: lang}
				)
			).asset;
		}

		let cover: string | undefined;

		if (values.cover) {
			const bytes = new Uint8Array(readFileSync(values.cover));
			const name = basename(values.cover, extname(values.cover));
			const sniffed = sniffImage(bytes);

			cover =
				mine.find(one => one.name === name)?.name ??
				(
					await engine.addAsset(bytes, sniffed.mime, {
						allowDuplicate: true,
						animated: sniffed.animated,
						collection: own,
						h: sniffed.height,
						kind: 'bg',
						name,
						w: sniffed.width
					})
				).asset?.name;
		}

		const names = storyLanguages(stamped.passages);
		const next: Story = {
			...stamped,
			lastUpdate: new Date().toISOString() as unknown as Date,
			passages: stamped.passages.map(passage => {
				if (passage.id !== stamped.startPassage) {
					return passage;
				}

				const text = writeStoryLanguages(passage.text, [
					...new Set([...names, asset!.name])
				]);

				return {...passage, text: cover ? writeStoryCover(text, cover) : text};
			})
		};
		const resolved = await resolveBundleRefs(
			new LibraryAssetStore(storyId, async () => engine),
			collectAssetRefs(next)
		);

		if (!resolved.assets.some(meta => meta.id === asset!.id)) {
			throw new Error('the language is not among the story\'s assets, nothing written');
		}

		engine.setRefs(
			storyId,
			resolved.assets.map(meta => meta.id)
		);
		await engine.flush();
		await engine.idle();

		const status = engine.status();

		if (status.pending || status.offline) {
			throw new Error(
				`library not written (${JSON.stringify(status)}), the story is untouched`
			);
		}

		const response = await fetch(`${live.server}/api/v1/stories/${storyId}`, {
			body: JSON.stringify({
				client: CLIENT,
				story: next,
				summary: `${lang}: ${Object.keys(lines).length} lines`
			}),
			headers: {
				Authorization: `Bearer ${live.token}`,
				'Content-Type': 'application/json',
				'If-Match': `"${rev}"`,
				'X-Client-Name': CLIENT
			},
			method: 'PUT'
		});

		if (!response.ok) {
			throw new Error(`PUT story: HTTP ${response.status} ${await response.text()}`);
		}

		console.log(`story: rev ${(await response.json()).rev}, languages ${asset!.name}${cover ? `, cover ${cover}` : ''}`);

		if (resolved.unresolved.length > 0) {
			console.log(`unresolved: ${resolved.unresolved.join(', ')}`);
		}
	} finally {
		await engine.dispose();
	}
}

main().catch(error => {
	console.error(`story-lang: ${(error as Error).message}`);
	process.exitCode = 1;
});
