/** The Transform tab's Spin box, and what it writes into the beat on screen. */

import {fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import {applyEdit} from '@sliders/scene-edit';
import {resolveStage} from '@sliders/scene-core';
import {extractSceneBlock} from '@sliders/scene-index';
import {TransformPanel} from '../transform-panel';
import {parseSceneText} from '../use-scene-parse';
import {buildEntityEdit, EntityKeyWrite} from '../use-scene-writer';

const LABEL = 'dialogs.passageEdit.scenePreview.transform.spin';
const PASSAGE = [
	'[scene]',
	'props:',
	'  portal: {at: [0, 0], scale: 0}',
	'  door: {at: 0.4}',
	'beats:',
	'  - portal: {scale: 1, dur: 1}',
	'  - door: {at: 0.5}',
	'  - portal: {spin: 2}',
	''
].join('\n');

/** Type `value` into portal's Spin box on `beat` (1-based), get the scene block back. */
function type(beat: number, value: string): string | undefined {
	const {result, states} = parseSceneText(PASSAGE);
	const blockText = extractSceneBlock(PASSAGE)!.text;
	let out: string | undefined;

	render(
		<TransformPanel
			authored={states[beat]}
			beat={result!.scene.beats[beat - 1]}
			drawn={resolveStage(states[beat])}
			editable
			ids={['portal']}
			onWrite={([write]: EntityKeyWrite[]) => {
				const edit = buildEntityEdit({beat, blockText, scene: result!.scene} as any, write);

				out = edit && applyEdit(blockText, edit);
			}}
		/>
	);

	const box = screen.getByRole('spinbutton', {name: LABEL});

	fireEvent.change(box, {target: {value}});
	fireEvent.keyDown(box, {key: 'Enter'});

	return out;
}

describe('Spin box', () => {
	it('joins the zoom of the beat on screen', () => {
		expect(type(1, '-1')).toMatch(/- portal: \{.*scale: 1.*spin: -1.*\}|- portal: \{.*spin: -1.*scale: 1.*\}/);
	});

	it('joins somebody else’s beat', () => {
		expect(type(2, '1')).toContain('  - door: {at: 0.5}\n    portal: {spin: 1}');
	});

	it('shows what the beat says, and 0 leaves a legal beat', () => {
		expect(type(3, '0')).toContain('  - portal: {spin: 0}');
	});

	it('is off before the first beat', () => {
		const {states} = parseSceneText(PASSAGE);

		render(
			<TransformPanel
				authored={states[0]}
				drawn={resolveStage(states[0])}
				editable
				ids={['portal']}
				onWrite={jest.fn()}
			/>
		);

		expect(screen.getByRole('spinbutton', {name: LABEL})).toBeDisabled();
	});
});
