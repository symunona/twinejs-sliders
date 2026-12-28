/** @jest-environment node */
// The script half of docs/sliders/20-i18n.md "Quizzes go along", against a fake hoot.
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyHoots, extractHoots, hootsIn} from '../../../scripts/story-lang-hoots';

const A = '6e1dcc64-4749-4802-9cc9-6847cad67602';
const B = '5fe56a2f-121b-45a1-890a-d3e4bcf2ae4e';
const URL = 'https://hoot.example/id/';
const FRESH = {
	title: {src: 'Quiz', text: '', review: true},
	q1: {src: 'Why?', text: '', review: true}
};

describe('story-lang quizzes', () => {
	let dir: string;
	let config: {bin: string; root: string; sync: string; url: string};
	let said: string[];
	const local = (id: string) => join(config.root, id, 'lang/ko.json');
	const server = (id: string) => join(config.sync, id, 'lang/ko.json');
	const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'story-lang-hoots-'));
		config = {
			bin: join(dir, 'hoot'),
			root: join(dir, 'data'),
			sync: join(dir, 'server'),
			url: URL
		};
		mkdirSync(join(config.root, A), {recursive: true});
		mkdirSync(join(config.sync, A), {recursive: true});
		writeFileSync(join(dir, 'fresh.json'), JSON.stringify(FRESH));
		// Like `hoot lang ko <id>`: makes the file, keeps one that is there, fails without the quiz.
		writeFileSync(
			config.bin,
			`#!/bin/sh\n[ "$1 $2" = "lang ko" ] && cd "$HOOT_ROOT/$3" 2>/dev/null || { echo "$3: no such quiz" >&2; exit 1; }\nmkdir -p lang; [ -f lang/ko.json ] || cp '${dir}/fresh.json' lang/ko.json\n`
		);
		chmodSync(config.bin, 0o755);
		said = [];
		jest.spyOn(console, 'log').mockImplementation(line => said.push(line));
		jest.spyOn(console, 'warn').mockImplementation(line => said.push(line));
	});

	afterEach(() => {
		jest.restoreAllMocks();
		rmSync(dir, {recursive: true});
	});

	it('finds each linked quiz once', () => {
		expect(
			hootsIn(
				[
					{text: `link: "${URL}${A}?lang=en"\nlink: "https://other.example/id/${B}"`},
					{text: `${URL}${B} ${URL}${A}`}
				],
				URL
			)
		).toEqual([A, B]);
	});

	it('extracts what it can and warns about the rest', () => {
		expect(
			extractHoots([{text: `${URL}${B} ${URL}${A}`}], 'ko', config)
		).toEqual({[A]: FRESH});
		expect(said.join('\n')).toMatch(`WARNING quiz ${B} left out: ${B}: no such quiz`);
	});

	it('writes and copies the filled lines, lists the missing', () => {
		const work = {[A]: {...FRESH, q1: {src: 'Why?', text: '왜?', review: true}}};

		expect(applyHoots(work, 'ko', {config, dryRun: true})).toBe(true);
		expect(existsSync(local(A))).toBe(false);

		expect(applyHoots(work, 'ko', {config})).toBe(true);
		expect(read(local(A))).toEqual(work[A]);
		expect(read(server(A))).toEqual(work[A]);
		expect(said).toContain(`no translation: quiz ${A} title`);
	});

	it('keeps what was translated since, and does not write over a reworded line', () => {
		mkdirSync(join(config.root, A, 'lang'));
		writeFileSync(
			local(A),
			JSON.stringify({
				title: {src: 'Quiz', text: '퀴즈'},
				q1: {src: 'Why not?', text: '', review: true}
			})
		);
		applyHoots(
			{[A]: {...FRESH, q1: {src: 'Why?', text: '왜?'}}},
			'ko',
			{config}
		);
		expect(read(local(A)).title.text).toBe('퀴즈');
		expect(read(local(A)).q1.text).toBe('');
		expect(said).toContain(`quiz reworded since, not written: quiz ${A} q1`);
	});

	it('says no when hoot or the server is away, never throws', () => {
		const work = {[A]: FRESH};

		expect(
			applyHoots(work, 'ko', {config: {...config, bin: '/nowhere/hoot'}})
		).toBe(false);
		expect(
			applyHoots(work, 'ko', {config: {...config, sync: '/nowhere/data'}})
		).toBe(false);
		expect(applyHoots({'../../etc': FRESH}, 'ko', {config})).toBe(false);
		expect(applyHoots(undefined, 'ko', {config})).toBe(true);
	});
});
