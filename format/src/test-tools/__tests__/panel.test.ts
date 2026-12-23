import {applyScene, runBeats} from '@sliders/scene-core';
import {parseScene} from '@sliders/scene-schema';
import {emptyStage} from '@sliders/scene-types';
import type {TestStage} from '../../runtime/sliders/test-hook';
import {BeatPanel} from '../panel';

const YAML = `
cast: {ana: {at: 0}}
beats:
  - ana: "One"
  - ana: {at: 0.5, dur: 1}
  - ana: "Three"
`;

interface FakeStage extends TestStage {
	next: number;
	playOne: jest.Mock;
	rewind: jest.Mock;
}

function fakeStage(yaml = YAML): FakeStage {
	const {scene} = parseScene(yaml);
	const beats = scene!.beats;
	const states = runBeats(applyScene(emptyStage(), scene!), beats);
	const stage = document.createElement('div') as unknown as FakeStage;

	stage.next = 0;
	stage.testInfo = () => ({autoAdvanceSec: 0, beats, next: stage.next, states});
	stage.playOne = jest.fn();
	stage.rewind = jest.fn(async (index: number) => {
		stage.next = index;
		return true;
	});
	document.body.append(stage);
	return stage;
}

const rows = () => [
	...document.querySelectorAll<HTMLButtonElement>('.sliders-beats__beat')
];
const current = () =>
	rows().findIndex(row => row.getAttribute('aria-current') === 'step');

async function flush(ms = 1000) {
	for (let i = 0; i < 10; i++) {
		await Promise.resolve();
		jest.advanceTimersByTime(ms / 10);
	}
}

beforeEach(() => {
	jest.useFakeTimers();
	document.body.innerHTML = '';
	document.body.className = '';
	window.localStorage.clear();
});

afterEach(() => jest.useRealTimers());

describe('BeatPanel', () => {
	it('lists the beats in order and lights the one that plays', () => {
		const panel = new BeatPanel();
		const stage = fakeStage();

		panel.stage(stage);
		expect(rows()).toHaveLength(3);
		expect(current()).toBe(-1);

		panel.beat(stage, 0);
		panel.beat(stage, 1);
		expect(current()).toBe(1);
		expect(document.querySelector('.sliders-beats__count')!.textContent).toBe(
			'2 / 3'
		);
	});

	it('puts the stage before the clicked beat, then plays only that one', async () => {
		const panel = new BeatPanel();
		const stage = fakeStage();

		panel.stage(stage);
		rows()[1].click();
		expect(current()).toBe(1);
		await flush();
		expect(stage.rewind).toHaveBeenCalledWith(1, {});
		expect(stage.playOne).toHaveBeenCalledTimes(1);
	});

	it('plays the last of two quick clicks, once', async () => {
		const panel = new BeatPanel();
		const stage = fakeStage();

		panel.stage(stage);
		rows()[2].click();
		rows()[0].click();
		await flush();
		expect(stage.playOne).toHaveBeenCalledTimes(1);
		expect(stage.next).toBe(0);
	});

	it('leaves a stage alone that a click has moved on meanwhile', async () => {
		const panel = new BeatPanel();
		const stage = fakeStage();

		panel.stage(stage);
		rows()[1].click();
		await flush(0);
		stage.next = 2;
		await flush();
		expect(stage.playOne).not.toHaveBeenCalled();
	});

	it('replays the current beat from the button and from R', async () => {
		const panel = new BeatPanel();
		const stage = fakeStage();

		panel.stage(stage);
		panel.beat(stage, 1);
		document
			.querySelector<HTMLButtonElement>('.sliders-beats__replay')!
			.click();
		await flush();
		expect(stage.rewind).toHaveBeenLastCalledWith(1, {});

		document.body.dispatchEvent(
			new KeyboardEvent('keydown', {bubbles: true, key: 'r'})
		);
		await flush();
		expect(stage.playOne).toHaveBeenCalledTimes(2);
	});

	it('sets the speed beats play at', () => {
		const panel = new BeatPanel();

		panel.stage(fakeStage());

		const rates = document.querySelectorAll<HTMLButtonElement>(
			'.sliders-beats__rate'
		);

		rates[2].click();
		expect(panel.rate).toBe(0.25);
		expect([...rates].map(rate => rate.getAttribute('aria-pressed'))).toEqual([
			'false',
			'false',
			'true'
		]);
	});

	it('shows the next passage in place of the last', () => {
		const panel = new BeatPanel();
		const first = fakeStage();
		const second = fakeStage('beats:\n  - box: "Only"\n');

		panel.stage(first);
		panel.gone(first);
		expect(document.querySelector('.sliders-beats__empty')).not.toBeNull();

		panel.stage(second);
		expect(rows()).toHaveLength(1);
		expect(document.querySelector('.sliders-beats__empty')).toBeNull();
	});

	it('remembers being closed', () => {
		new BeatPanel().stage(fakeStage());
		expect(document.body.classList.contains('sliders-beats-open')).toBe(true);
		document
			.querySelector<HTMLButtonElement>('.sliders-beats__toggle')!
			.click();
		document.body.innerHTML = '';
		new BeatPanel().stage(fakeStage());
		expect(document.body.classList.contains('sliders-beats-open')).toBe(false);
	});
});
