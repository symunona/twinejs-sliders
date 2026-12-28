/**
 * The quizzes a story links to, translated along with it. They live in hoot, not on the
 * story store: `$HOOT_ROOT/<quiz>/lang/<code>.json`, line id -> {src, text, review}, made by
 * `hoot lang`. Here they are one more part of story-lang's work file.
 *
 * Nothing here throws for a quiz: no hoot on this box, a quiz not exported, server away =
 * a warning, the story goes on. Same env and defaults as the Slides exporter's kahoot.mjs.
 */
import type {LangLine} from '@sliders/scene-types';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';

export type HootLines = Record<string, LangLine>;

const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

export function hootConfig(env: NodeJS.ProcessEnv = process.env) {
	return {
		bin: env.HOOT_BIN ?? '/mnt/data_ssd/dev/hoot/hoot',
		root: env.HOOT_ROOT ?? '/mnt/data_ssd/hoot-data',
		sync: env.HOOT_SYNC ?? 'taskbot:hoot/data',
		url: env.HOOT_URL ?? 'https://hoot.tmpx.space/id/'
	};
}

type Config = ReturnType<typeof hootConfig>;

/** Quiz ids the passages link to, each once, in story order. */
export function hootsIn(passages: {text: string}[], url: string): string[] {
	const link = new RegExp(
		`${url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(${UUID})`,
		'gi'
	);

	return [
		...new Set(
			passages.flatMap(({text}) =>
				[...text.matchAll(link)].map(match => match[1].toLowerCase())
			)
		)
	];
}

/** Ids and codes become paths and command arguments: the work file is edited by hand. */
function overlayFile(root: string, id: string, lang: string): string {
	if (!new RegExp(`^${UUID}$`).test(id) || !/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang)) {
		throw new Error(`not a quiz id and a language: ${id} ${lang}`);
	}

	return join(root, id, 'lang', `${lang}.json`);
}

function run(command: string, args: string[], env = process.env): void {
	try {
		execFileSync(command, args, {
			encoding: 'utf8',
			env,
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 300_000
		});
	} catch (error) {
		const {message, stderr} = error as Error & {stderr?: string};

		throw new Error((stderr?.trim() || message).split('\n').join('; '));
	}
}

/** The quiz's lines as its text is now, known translations filled in. */
function refresh(id: string, lang: string, {bin, root}: Config): HootLines {
	const file = overlayFile(root, id, lang);

	run(bin, ['lang', lang, id], {...process.env, HOOT_ROOT: root});
	return JSON.parse(readFileSync(file, 'utf8')) as HootLines;
}

export function extractHoots(
	passages: {text: string}[],
	lang: string,
	config = hootConfig()
): Record<string, HootLines> {
	const out: Record<string, HootLines> = {};

	for (const id of hootsIn(passages, config.url)) {
		try {
			out[id] = refresh(id, lang, config);
			console.log(`quiz ${id}: ${Object.keys(out[id]).length} lines`);
		} catch (error) {
			console.warn(`WARNING quiz ${id} left out: ${(error as Error).message}`);
		}
	}

	return out;
}

/** False = a quiz was not written or not copied. It said which and why. */
export function applyHoots(
	hoots: Record<string, HootLines> | undefined,
	lang: string,
	{config = hootConfig(), dryRun = false}: {config?: Config; dryRun?: boolean} = {}
): boolean {
	let ok = true;

	for (const [id, work] of Object.entries(hoots ?? {})) {
		try {
			const file = overlayFile(config.root, id, lang);

			// A dry run writes nothing, so it can not ask hoot for the lines of today.
			const now = !dryRun
				? refresh(id, lang, config)
				: existsSync(file)
					? (JSON.parse(readFileSync(file, 'utf8')) as HootLines)
					: work;
			let count = 0;

			for (const [key, {review, src, text}] of Object.entries(work)) {
				if (!text?.trim()) {
					// Somebody else may have filled it in since: then it is not missing.
					if (!now[key]?.text) {
						console.log(`no translation: quiz ${id} ${key}`);
					}
				} else if (now[key]?.src !== src) {
					console.log(`quiz reworded since, not written: quiz ${id} ${key}`);
				} else {
					now[key] = {src, text, ...(review ? {review} : {})};
					count++;
				}
			}

			console.log(`quiz ${id}: ${count} of ${Object.keys(work).length} lines`);

			if (dryRun) {
				continue;
			}

			mkdirSync(dirname(file), {recursive: true});
			writeFileSync(`${file}.tmp`, `${JSON.stringify(now, null, 2)}\n`);
			renameSync(`${file}.tmp`, file);

			// This folder only: the rest on the server may have been fixed there.
			run('rsync', [
				'-a',
				'--update',
				'-e',
				'ssh -o BatchMode=yes -o ConnectTimeout=10',
				`${dirname(file)}/`,
				`${config.sync}/${id}/lang/`
			]);
		} catch (error) {
			ok = false;
			console.warn(`WARNING quiz ${id}: ${(error as Error).message}`);
		}
	}

	return ok;
}
