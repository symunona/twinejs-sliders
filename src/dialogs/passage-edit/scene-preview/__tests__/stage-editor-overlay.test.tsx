import {fireEvent, render, screen} from '@testing-library/react';
import * as React from 'react';
import type {DomRenderer, Rect} from '@sliders/render-dom';
import type {Stage} from '@sliders/scene-types';
import {ASSET_DRAG_MIME} from '../asset-drag';
import type {AssetDragPayload} from '../asset-drag';
import {parseSceneText} from '../use-scene-parse';
import {hitTargets, StageEditorOverlay} from '../stage-editor-overlay';
import {CAMERA_ORIGIN} from '../use-scene-writer';

/**
 * jsdom has no layout: every `getBoundingClientRect` is zero and there is no
 * ResizeObserver, so the pixel math itself is tested in `stage-geometry.test.ts`. What is
 * testable here is the wiring — which rect wins a click, and what a drag hands back.
 * Because the frame's own rect is all zeros, client coordinates ARE mount coordinates.
 */

const passage = [
	'[scene]',
	'cast:',
	'  mira: {at: -0.4}',
	'props:',
	'  candle: {at: 0.4, layer: front}'
].join('\n');

const stage: Stage = parseSceneText(passage).states[0];

const RECTS: Record<string, Rect> = {
	candle: {left: 100, top: 100, width: 40, height: 40},
	mira: {left: 80, top: 60, width: 120, height: 300}
};

function stubRenderer(rects = RECTS) {
	return {
		measure: () => null,
		rectOf: (id: string) => rects[id] ?? null,
		stageBox: () => ({left: 0, top: 0, width: 640, height: 360}),
		subscribe: () => () => {}
	} as unknown as DomRenderer;
}

function pointer(type: string, clientX: number, clientY: number, init = {}) {
	const event = new MouseEvent(type, {
		bubbles: true,
		clientX,
		clientY,
		...init
	});

	Object.defineProperty(event, 'pointerId', {value: 1});

	return event;
}

/** jsdom has no DataTransfer, and only the two members the overlay reads are needed. */
function dropData(payload: AssetDragPayload) {
	return {
		getData: (type: string) =>
			type === ASSET_DRAG_MIME ? JSON.stringify(payload) : '',
		types: [ASSET_DRAG_MIME]
	};
}

/**
 * jsdom has no `DragEvent` either, so testing-library builds a plain `Event` for a drop and
 * silently loses `clientX`/`clientY`. A `MouseEvent` named `drop` carries both, and React
 * dispatches on the name.
 */
function dragEvent(
	type: string,
	clientX: number,
	clientY: number,
	dataTransfer: unknown
) {
	const event = new MouseEvent(type, {
		bubbles: true,
		cancelable: true,
		clientX,
		clientY
	});

	Object.defineProperty(event, 'dataTransfer', {value: dataTransfer});

	return event;
}

describe('hitTargets()', () => {
	it('ranks layers above z, so a front prop beats a mid character', () => {
		const targets = hitTargets(stage, id => RECTS[id]);

		expect(targets.map(target => target.id)).toEqual(['mira', 'candle']);
		expect(targets[1].zIndex).toBeGreaterThan(targets[0].zIndex);
	});

	it('leaves out entities the renderer has no rect for', () => {
		expect(
			hitTargets(stage, id => (id === 'mira' ? RECTS.mira : null))
		).toHaveLength(1);
	});

	// A plane's rect IS the stage, so leaving it in would put a click target over every
	// sprite on it — and there is nothing to drag once you have grabbed it.
	it('leaves out a fit: plane, rect or no rect', () => {
		const planeStage = parseSceneText(
			['[scene]', 'cast:', '  mira: {at: -0.4}', 'props:', '  wall: {fit: cover}'].join(
				'\n'
			)
		).states[0];
		const rects: Record<string, Rect> = {
			...RECTS,
			wall: {left: 0, top: 0, width: 640, height: 360}
		};

		expect(hitTargets(planeStage, id => rects[id]).map(t => t.id)).toEqual([
			'mira'
		]);
	});

	// The layers panel's eye draws it at opacity 0; a press there must reach what is behind.
	it('leaves out an entity hidden in the editor', () => {
		expect(
			hitTargets(stage, id => RECTS[id], undefined, new Set(['candle'])).map(
				t => t.id
			)
		).toEqual(['mira']);
	});
});

describe('<StageEditorOverlay>', () => {
	function renderOverlay(
		props: Partial<React.ComponentProps<typeof StageEditorOverlay>> = {}
	) {
		const handlers = {
			onCameraPatch: jest.fn(),
			onCancel: jest.fn(),
			onCommit: jest.fn(),
			onDropAsset: jest.fn(),
			onPatch: jest.fn(),
			onOpenEntity: jest.fn(),
			onSelect: jest.fn()
		};

		const element = (
			overrides: Partial<React.ComponentProps<typeof StageEditorOverlay>>
		) => (
			<StageEditorOverlay
				editable
				renderer={stubRenderer()}
				seal={0}
				selection={[]}
				stage={stage}
				{...handlers}
				{...props}
				{...overrides}
			>
				<div data-testid="stage" />
			</StageEditorOverlay>
		);
		const {rerender} = render(element({}));

		return {
			...handlers,
			frame: screen.getByTestId('stage-editor'),
			update: (
				overrides: Partial<React.ComponentProps<typeof StageEditorOverlay>>
			) => rerender(element(overrides))
		};
	}

	describe('the grid', () => {
		const HEAVY = {
		bg: {bytes: 12e6, name: 'sky'},
		entities: new Map([
			['mira', {bytes: 14e6, name: 'mira'}],
			['gone', {bytes: 14e6, name: 'gone'}]
		])
	};

	it('marks heavy art, not what is hidden or not drawn, and goes with it', () => {
		const {update} = renderOverlay({heavy: HEAVY});
		const marks = () => screen.queryAllByTestId('heavy-mark');

		expect(marks()).toHaveLength(2);
		expect(marks()[1]).toHaveStyle({left: '80px', top: '60px'});
		update({heavy: HEAVY, hidden: new Set(['mira'])});
		expect(marks()).toHaveLength(1);
		update({heavy: undefined});
		expect(marks()).toHaveLength(0);
	});

	it('lets a press on a triangle reach its sprite', () => {
		const {onSelect} = renderOverlay({heavy: HEAVY});

		fireEvent(
			screen.getAllByTestId('heavy-mark')[1],
			pointer('pointerdown', 85, 65)
		);
		expect(onSelect).toHaveBeenCalledWith(['mira']);
	});

	it('is off unless asked for', () => {
			renderOverlay();
			expect(screen.queryByTestId('stage-editor-grid')).not.toBeInTheDocument();
		});

		it('draws its lines and the centre X inside the stage box', () => {
			renderOverlay({grid: true});

			const grid = screen.getByTestId('stage-editor-grid');

			// 13 verticals and 13 horizontals on a 1/6 step, plus the floor.
			expect(grid.querySelectorAll('.stage-editor-grid-line')).toHaveLength(27);
			expect(grid.querySelectorAll('[data-kind="third"]')).toHaveLength(2);
			expect(grid.querySelectorAll('[data-kind="baseline"]')).toHaveLength(1);
			expect(screen.getByTestId('stage-editor-grid-centre')).toBeInTheDocument();
		});

		it('numbers the lines along the bottom and left edges', () => {
			renderOverlay({grid: true});

			const x = screen.getByTestId('stage-editor-ruler-x');
			const y = screen.getByTestId('stage-editor-ruler-y');
			const centre = x.querySelector('[data-scene="0"]') as HTMLElement;

			expect(centre).toHaveTextContent(/^0$/);
			expect(centre.style.left).toBe('320px');
			expect(y.querySelector('[data-scene="0"]')).toHaveTextContent(/^0$/);
			expect(y.querySelector('.baseline')).toHaveTextContent('-0.85');
			expect(x).toHaveTextContent('0.33');
		});

		it('never takes the pointer away from the hit test', () => {
			const {frame, onSelect} = renderOverlay({grid: true});

			fireEvent(frame, pointer('pointerdown', 120, 120));
			expect(onSelect).toHaveBeenCalledWith(['candle']);
		});
	});

	it('selects the topmost entity under the pointer', () => {
		const {frame, onSelect} = renderOverlay();

		// Inside both rects; candle is in `front`, so it wins.
		fireEvent(frame, pointer('pointerdown', 120, 120));
		expect(onSelect).toHaveBeenCalledWith(['candle']);
	});

	it('selects the entity when only its rect contains the pointer', () => {
		const {frame, onSelect} = renderOverlay();

		fireEvent(frame, pointer('pointerdown', 90, 300));
		expect(onSelect).toHaveBeenCalledWith(['mira']);
	});

	it('follows the link of a clickable object on ctrl-click', () => {
		const onFollowLink = jest.fn(() => true);
		const {frame, onSelect} = renderOverlay({onFollowLink});

		fireEvent(frame, pointer('pointerdown', 120, 120, {ctrlKey: true}));
		expect(onFollowLink).toHaveBeenCalledWith('candle');
		expect(onSelect).not.toHaveBeenCalled();
	});

	it('extends the selection on ctrl-click when the object has no link', () => {
		const onFollowLink = jest.fn(() => false);
		const {frame, onSelect} = renderOverlay({
			onFollowLink,
			selection: ['mira']
		});

		fireEvent(frame, pointer('pointerdown', 120, 120, {metaKey: true}));
		expect(onSelect).toHaveBeenCalledWith(['mira', 'candle']);
	});

	it('clears the selection on empty stage', () => {
		const {frame, onSelect} = renderOverlay({selection: ['mira']});

		fireEvent(frame, pointer('pointerdown', 500, 20));
		expect(onSelect).toHaveBeenCalledWith([]);
	});

	// Full screen is gone (2026-10-18). Double click on empty stage used to enter it; now
	// it does nothing, and on a sprite it still opens the entity.
	it('does nothing on a double click on empty stage', () => {
		const {frame, onOpenEntity, onSelect} = renderOverlay();

		fireEvent.doubleClick(frame, {clientX: 500, clientY: 20});
		expect(onOpenEntity).not.toHaveBeenCalled();
		expect(onSelect).not.toHaveBeenCalled();
	});

	it('pans on a drag over empty stage', () => {
		const {frame, onCameraPatch} = renderOverlay();

		fireEvent(frame, pointer('pointerdown', 500, 20));
		fireEvent(window, pointer('pointermove', 420, 20));
		fireEvent(window, pointer('pointerup', 420, 20));

		expect(onCameraPatch).toHaveBeenCalled();
	});

	it('patches while dragging and commits one write on release', () => {
		const {frame, onCommit, onPatch} = renderOverlay({selection: ['mira']});

		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 160, 300));

		expect(onPatch).toHaveBeenCalled();

		const patched = onPatch.mock.calls[onPatch.mock.calls.length - 1][0];

		// 60 px right on a 640 px-wide stage box is 0.1875 of a half-width: -0.4 + 0.1875.
		expect(patched.mira.at.x).toBeCloseTo(-0.213, 3);

		expect(onCommit).not.toHaveBeenCalled();

		fireEvent(window, pointer('pointerup', 160, 300));

		expect(onCommit).toHaveBeenCalledTimes(1);
		expect(onCommit.mock.calls[0][0]).toEqual([
			{
				id: 'mira',
				key: 'at',
				kind: 'cast',
				ref: 'mira',
				value: {x: -0.213, y: -0.85}
			}
		]);
	});

	/**
	 * `of:` write-back. The stage the overlay is handed is already resolved, so the drag
	 * itself is unchanged — what differs is the number that reaches the text, which has to
	 * be the OFFSET from the parent rather than the absolute position the pointer landed on.
	 */
	it('writes a drag on an of: child as an offset from its parent', () => {
		const {frame, onCommit, onPatch} = renderOverlay({
			parentOffsets: {mira: {x: -0.3, y: 0}},
			selection: ['mira']
		});

		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 160, 300));

		// Same absolute landing point as the plain drag above (-0.213), minus the parent.
		const patched = onPatch.mock.calls[onPatch.mock.calls.length - 1][0];

		expect(patched.mira.at.x).toBeCloseTo(0.087, 3);

		fireEvent(window, pointer('pointerup', 160, 300));

		expect(onCommit.mock.calls[0][0]).toEqual([
			{
				id: 'mira',
				key: 'at',
				kind: 'cast',
				ref: 'mira',
				value: {x: 0.087, y: -0.85}
			}
		]);
	});

	/**
	 * The snap lines are absolute, and so is the sprite the author is looking at. A child
	 * dropped on the centre line must SIT on the centre line — its offset reading as the
	 * inverse of its parent's position is the correct consequence, not a bug.
	 */
	it('snaps an of: child in absolute space, not in its parent space', () => {
		const {frame, onCommit} = renderOverlay({
			parentOffsets: {mira: {x: -0.3, y: 0}},
			selection: ['mira']
		});

		// 128 px right of -0.4 lands on 0.0 exactly: 128 / 320 = 0.4.
		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 228, 300));
		fireEvent(window, pointer('pointerup', 228, 300));

		expect(onCommit.mock.calls[0][0][0].value).toEqual({x: 0.3, y: -0.85});
	});

	it('leaves a world-space entity alone when other entities have parents', () => {
		const {frame, onCommit} = renderOverlay({
			parentOffsets: {candle: {x: 0.9, y: 0.9}},
			selection: ['mira']
		});

		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 160, 300));
		fireEvent(window, pointer('pointerup', 160, 300));

		expect(onCommit.mock.calls[0][0][0].value).toEqual({x: -0.213, y: -0.85});
	});

	it('does not write when the pointer barely moved', () => {
		const {frame, onCommit, onPatch} = renderOverlay({selection: ['mira']});

		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 101, 301));
		fireEvent(window, pointer('pointerup', 101, 301));

		expect(onPatch).not.toHaveBeenCalled();
		expect(onCommit).not.toHaveBeenCalled();
	});

	it('locks a shift-drag to one axis', () => {
		const {frame, onCommit} = renderOverlay({selection: ['mira']});

		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 160, 320, {shiftKey: true}));
		fireEvent(window, pointer('pointerup', 160, 320, {shiftKey: true}));

		expect(onCommit.mock.calls[0][0][0].value.y).toBeCloseTo(-0.85);
	});

	it('cancels a live gesture when the document changes underneath it', () => {
		const {frame, onCancel, onCommit, update} = renderOverlay({
			selection: ['mira']
		});

		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 160, 300));

		update({seal: 1});
		fireEvent(window, pointer('pointerup', 200, 300));

		expect(onCommit).not.toHaveBeenCalled();
		expect(onCancel).toHaveBeenCalled();
	});

	// The anchor is the entity's origin in MOUNT px: `at: -0.4` on a 640x360 box puts
	// mira's feet at (192, 333), which is 8 right and 27 down from the `se` handle.
	it('writes scale when a corner handle is dragged', () => {
		const {onCommit} = renderOverlay({selection: ['mira']});
		const handle = document.querySelector('.stage-editor-handle.se')!;

		fireEvent(handle, pointer('pointerdown', 200, 360));
		fireEvent(window, pointer('pointermove', 216, 414));
		fireEvent(window, pointer('pointerup', 216, 414));

		// Three times as far from the anchor as it started.
		expect(onCommit.mock.calls[0][0]).toEqual([
			{id: 'mira', key: 'scale', kind: 'cast', ref: 'mira', reset: 1, value: 3}
		]);
	});

	it('removes the key instead of writing scale: 1', () => {
		const {onCommit} = renderOverlay({selection: ['mira']});
		const handle = document.querySelector('.stage-editor-handle.se')!;

		// Sideways: far enough to be a drag, but the same distance from the anchor along
		// the direction it started in, so the scale comes back to exactly 1.
		fireEvent(handle, pointer('pointerdown', 200, 360));
		fireEvent(window, pointer('pointermove', 146, 376));
		fireEvent(window, pointer('pointerup', 146, 376));

		expect(onCommit.mock.calls[0][0]).toEqual([
			// `undefined` deletes the key on the entry; `reset` is what a BEAT gets instead,
			// since a beat inherits whatever the beat before it left.
			{
				id: 'mira',
				key: 'scale',
				kind: 'cast',
				ref: 'mira',
				reset: 1,
				value: undefined
			}
		]);
	});

	/**
	 * The readout and the lit ref point. Both exist so a gesture can be read WITHOUT
	 * looking away at the YAML: where the point `at:` is measured from now sits, and how
	 * big the sprite is drawn. They are gesture-only — a resting selection is quiet.
	 */
	describe('the gesture readout', () => {
		it('says nothing until a press becomes a drag', () => {
			const {frame} = renderOverlay({selection: ['mira']});

			expect(
				screen.queryByTestId('stage-editor-readout')
			).not.toBeInTheDocument();

			fireEvent(frame, pointer('pointerdown', 100, 300));

			expect(
				screen.queryByTestId('stage-editor-readout')
			).not.toBeInTheDocument();
		});

		it('shows the position and the drawn size while moving', () => {
			const {frame} = renderOverlay({selection: ['mira']});

			fireEvent(frame, pointer('pointerdown', 100, 300));
			fireEvent(window, pointer('pointermove', 160, 300));

			const readout = screen.getByTestId('stage-editor-readout');

			expect(readout.querySelector('.at')).toBeInTheDocument();
			// mira's rect, with the camera at zoom 1.
			expect(readout.querySelector('.size')!.textContent).toBe('120 × 300');

			fireEvent(window, pointer('pointerup', 160, 300));

			expect(
				screen.queryByTestId('stage-editor-readout')
			).not.toBeInTheDocument();
		});

		it('shows the scale and the size while resizing', () => {
			renderOverlay({selection: ['mira']});

			const handle = document.querySelector('.stage-editor-handle.se')!;

			fireEvent(handle, pointer('pointerdown', 200, 360));
			fireEvent(window, pointer('pointermove', 216, 414));

			const readout = screen.getByTestId('stage-editor-readout');

			expect(readout.querySelector('.scale')).toBeInTheDocument();
			expect(readout.querySelector('.size')).toBeInTheDocument();
		});

		it('counts the rest of a multi-select rather than stacking readouts', () => {
			const {frame} = renderOverlay({selection: ['mira', 'candle']});

			fireEvent(frame, pointer('pointerdown', 100, 300));
			fireEvent(window, pointer('pointermove', 160, 300));

			expect(screen.getAllByTestId('stage-editor-readout')).toHaveLength(1);
			expect(
				screen.getByTestId('stage-editor-readout').querySelector('.more')!
					.textContent
			).toBe('+1');
		});

		// The camera moved, the scene did not: there is no number about an entity to show.
		it('says nothing while panning', () => {
			const {frame} = renderOverlay();

			fireEvent(frame, pointer('pointerdown', 500, 20));
			fireEvent(window, pointer('pointermove', 564, 20));

			expect(
				screen.queryByTestId('stage-editor-readout')
			).not.toBeInTheDocument();
		});
	});

	describe('the ref point', () => {
		it('lights up only the entity the gesture is about', () => {
			const {frame} = renderOverlay({selection: ['mira', 'candle']});

			expect(document.querySelectorAll('.stage-editor-origin.active')).toHaveLength(
				0
			);

			fireEvent(frame, pointer('pointerdown', 100, 300));
			fireEvent(window, pointer('pointermove', 160, 300));

			const lit = screen.getByTestId('stage-editor-origin-active');

			expect(lit).toHaveClass('active');
			expect(document.querySelectorAll('.stage-editor-origin.active')).toHaveLength(
				1
			);
		});

		// Alt pivots the resize on the rect centre, so the highlight moves there — the
		// marker follows the maths.
		it('moves to the rect centre on an alt resize', () => {
			renderOverlay({selection: ['mira']});

			const handle = document.querySelector('.stage-editor-handle.se')!;

			fireEvent(handle, pointer('pointerdown', 200, 360));
			fireEvent(window, pointer('pointermove', 216, 414, {altKey: true}));

			const pivot = screen.getByTestId('stage-editor-pivot-centre');

			expect(pivot).toHaveStyle({left: '140px', top: '210px'});
			expect(
				screen.queryByTestId('stage-editor-origin-active')
			).not.toHaveClass('active');
		});
	});

	// `at: -0.4` on a 640x360 box puts mira's feet -- her origin, and so the centre of any
	// turn -- at (192, 333). The pointer coordinates below are bearings from that point:
	// (192, 133) is straight up, (292, 333) straight right, (92, 333) straight left.
	describe('rotate', () => {
		const PIVOT = {x: 192, y: 333};
		const ABOVE = {x: PIVOT.x, y: PIVOT.y - 200};

		function tilted(rot: number) {
			return parseSceneText(
				[
					'[scene]',
					'cast:',
					`  mira: {at: -0.4, rot: ${rot}}`,
					'props:',
					'  candle: {at: 0.4, layer: front}'
				].join('\n')
			).states[0];
		}

		it('writes rot for a drag round the origin, clockwise like CSS', () => {
			const {onCommit, onPatch} = renderOverlay({selection: ['mira']});
			const handle = screen.getByTestId('stage-editor-rotate');

			fireEvent(handle, pointer('pointerdown', ABOVE.x, ABOVE.y));
			fireEvent(window, pointer('pointermove', PIVOT.x + 100, PIVOT.y));

			// Up to the right is a quarter turn clockwise on a y-down screen.
			expect(onPatch.mock.calls[onPatch.mock.calls.length - 1][0]).toEqual({
				mira: {rot: 90}
			});
			expect(onCommit).not.toHaveBeenCalled();

			fireEvent(window, pointer('pointerup', PIVOT.x + 100, PIVOT.y));

			expect(onCommit.mock.calls[0][0]).toEqual([
				{id: 'mira', key: 'rot', kind: 'cast', ref: 'mira', reset: 0, value: 90}
			]);
		});

		it('adds to the tilt the entity already had', () => {
			const {onCommit} = renderOverlay({selection: ['mira'], stage: tilted(30)});
			const handle = screen.getByTestId('stage-editor-rotate');

			fireEvent(handle, pointer('pointerdown', ABOVE.x, ABOVE.y));
			fireEvent(window, pointer('pointermove', PIVOT.x + 100, PIVOT.y));
			fireEvent(window, pointer('pointerup', PIVOT.x + 100, PIVOT.y));

			expect(onCommit.mock.calls[0][0][0]).toMatchObject({key: 'rot', value: 120});
		});

		// Absent and `rot: 0` are the same rotation, so levelling a sprite deletes the key
		// rather than writing a default into a hand-edited file.
		it('deletes the key when the sprite comes back to level', () => {
			const {onCommit} = renderOverlay({selection: ['mira'], stage: tilted(90)});
			const handle = screen.getByTestId('stage-editor-rotate');

			fireEvent(handle, pointer('pointerdown', ABOVE.x, ABOVE.y));
			fireEvent(window, pointer('pointermove', PIVOT.x - 100, PIVOT.y));
			fireEvent(window, pointer('pointerup', PIVOT.x - 100, PIVOT.y));

			expect(onCommit.mock.calls[0][0]).toEqual([
				{
					id: 'mira',
					key: 'rot',
					kind: 'cast',
					ref: 'mira',
					reset: 0,
					value: undefined
				}
			]);
		});

		// Free by default, unlike a move: a tilt is usually small, and a 15 degree grid
		// would put every small one out of reach.
		it('snaps to 15 degree steps only while shift is held', () => {
			const off = {x: PIVOT.x + 100, y: PIVOT.y - 20};
			const {onCommit, update} = renderOverlay({selection: ['mira']});
			const handle = screen.getByTestId('stage-editor-rotate');

			fireEvent(handle, pointer('pointerdown', ABOVE.x, ABOVE.y));
			fireEvent(window, pointer('pointermove', off.x, off.y));
			fireEvent(window, pointer('pointerup', off.x, off.y));

			expect(onCommit.mock.calls[0][0][0]).toMatchObject({value: 79});

			onCommit.mockClear();
			update({});

			const again = screen.getByTestId('stage-editor-rotate');

			fireEvent(again, pointer('pointerdown', ABOVE.x, ABOVE.y));
			fireEvent(window, pointer('pointermove', off.x, off.y, {shiftKey: true}));
			fireEvent(window, pointer('pointerup', off.x, off.y, {shiftKey: true}));

			expect(onCommit.mock.calls[0][0][0]).toMatchObject({value: 75});
		});

		it('lights the origin the turn is about', () => {
			renderOverlay({selection: ['mira']});
			const handle = screen.getByTestId('stage-editor-rotate');

			fireEvent(handle, pointer('pointerdown', ABOVE.x, ABOVE.y));
			fireEvent(window, pointer('pointermove', PIVOT.x + 100, PIVOT.y));

			expect(screen.getByTestId('stage-editor-origin-active')).toHaveClass(
				'active'
			);
		});

		// The dot rides round with the box it belongs to, like the corner handles do.
		it('sits on the turned top edge of a sprite that is already tilted', () => {
			const {update} = renderOverlay({selection: ['mira']});

			const level = screen.getByTestId('stage-editor-rotate');

			// mira's rect is 80..200 x 60..360, so the middle of its top edge is (140, 60);
			// the dot floats 18px above it, clear of the `n` squeeze handle.
			expect(parseFloat(level.style.left)).toBeCloseTo(140, 6);
			expect(parseFloat(level.style.top)).toBeCloseTo(42, 6);

			update({stage: tilted(90)});

			const turned = screen.getByTestId('stage-editor-rotate');

			// (140, 42) turned a quarter clockwise about (192, 333).
			expect(parseFloat(turned.style.left)).toBeCloseTo(483, 6);
			expect(parseFloat(turned.style.top)).toBeCloseTo(281, 6);
		});

		it('does not offer the dot for a multi-select', () => {
			renderOverlay({selection: ['mira', 'candle']});
			expect(screen.queryByTestId('stage-editor-rotate')).toBeNull();
		});

		it('writes nothing for a press that never became a drag', () => {
			const {onCommit, onPatch} = renderOverlay({selection: ['mira']});
			const handle = screen.getByTestId('stage-editor-rotate');

			fireEvent(handle, pointer('pointerdown', ABOVE.x, ABOVE.y));
			fireEvent(window, pointer('pointermove', ABOVE.x + 2, ABOVE.y));
			fireEvent(window, pointer('pointerup', ABOVE.x + 2, ABOVE.y));

			expect(onPatch).not.toHaveBeenCalled();
			expect(onCommit).not.toHaveBeenCalled();
		});
	});

	it('draws handles only for a single selection', () => {
		renderOverlay({selection: ['mira']});
		// Four corners to resize by, four edges to squeeze by, plus the rotate dot.
		expect(document.querySelectorAll('.stage-editor-handle')).toHaveLength(9);
		expect(document.querySelectorAll('.stage-editor-handle.edge')).toHaveLength(4);
		expect(document.querySelectorAll('.stage-editor-handle.rot')).toHaveLength(
			1
		);
	});

	it('draws no handles for a multi-select', () => {
		renderOverlay({selection: ['mira', 'candle']});
		expect(document.querySelectorAll('.stage-editor-handle')).toHaveLength(0);
	});

	// Pan is a drag on empty ground: no modifier to discover, and the press that starts it
	// is the same one that clears the selection.
	it('pans the camera on a drag over empty stage', () => {
		const {frame, onCameraPatch, onCommit, onSelect} = renderOverlay();

		fireEvent(frame, pointer('pointerdown', 500, 20));
		expect(onSelect).toHaveBeenCalledWith([]);

		fireEvent(window, pointer('pointermove', 564, 20));
		fireEvent(window, pointer('pointerup', 564, 20));

		// 64 px right on a 640 px box is 0.2 of a half width; the camera moves the other way.
		expect(onCameraPatch).toHaveBeenCalled();
		expect(onCommit).toHaveBeenCalledTimes(1);
		expect(onCommit.mock.calls[0][0]).toEqual([
			{formatted: '{at: [-0.2, 0]}', sceneKey: 'camera'}
		]);
		expect(onCommit.mock.calls[0][1]).toBe(CAMERA_ORIGIN);
	});

	it('does not pan on a click that never moved', () => {
		const {frame, onCameraPatch, onCommit} = renderOverlay();

		fireEvent(frame, pointer('pointerdown', 500, 20));
		fireEvent(window, pointer('pointerup', 501, 20));

		expect(onCameraPatch).not.toHaveBeenCalled();
		expect(onCommit).not.toHaveBeenCalled();
	});

	it('drags the sprite, not the camera, when the press lands on one', () => {
		const {frame, onCameraPatch} = renderOverlay({selection: ['mira']});

		fireEvent(frame, pointer('pointerdown', 100, 300));
		fireEvent(window, pointer('pointermove', 160, 300));
		fireEvent(window, pointer('pointerup', 160, 300));

		expect(onCameraPatch).not.toHaveBeenCalled();
	});

	it('places a dropped asset where it landed, snapped to the floor', () => {
		const {frame, onDropAsset} = renderOverlay();

		fireEvent(
			frame,
			dragEvent('drop', 400, 320, dropData({ref: 'mira', target: 'cast'}))
		);

		expect(onDropAsset).toHaveBeenCalledTimes(1);

		const [payload, at] = onDropAsset.mock.calls[0];

		expect(payload).toEqual({ref: 'mira', target: 'cast'});
		expect(at.x).toBeCloseTo(0.25, 3);
		// 320 px down is scene y -0.778, inside the drop snap radius of the baseline.
		expect(at.y).toBeCloseTo(-0.85, 5);
	});

	it('ignores a drag that is not one of ours', () => {
		const {frame, onDropAsset} = renderOverlay();

		fireEvent(
			frame,
			dragEvent('drop', 400, 320, {getData: () => '', types: ['Files']})
		);

		expect(onDropAsset).not.toHaveBeenCalled();
	});

	// mira's rect is 120 wide with its `e` edge handle at (200, 210); her origin sits
	// 112px in from the left edge (192, 333), which is what the left edge's pinning moves.
	describe('edge handles squeeze', () => {
		it('writes stretch for that side only, and moves at so the far edge stays', () => {
			const {onCommit, onSelect} = renderOverlay({selection: ['mira']});
			const handle = screen.getByTestId('stage-editor-edge-e');

			fireEvent(handle, pointer('pointerdown', 200, 210));
			fireEvent(window, pointer('pointermove', 260, 230));
			fireEvent(window, pointer('pointerup', 260, 230));

			expect(onSelect).not.toHaveBeenCalled();

			const writes = onCommit.mock.calls[0][0];

			expect(writes[0]).toEqual({
				id: 'mira',
				key: 'stretch',
				kind: 'cast',
				ref: 'mira',
				reset: [1, 1],
				value: [1.5, 1]
			});
			expect(writes[1].key).toBe('at');
			// 112/120 of 60 grown px, over 320 px per scene unit.
			expect(writes[1].value.x).toBeCloseTo(-0.4 + (60 * 112) / 120 / 320, 2);
			expect(writes[1].value.y).toBeCloseTo(stage.entities.mira.at.y, 5);
		});

		it('removes the key when the squeeze comes back to the art\u2019s own shape', () => {
			const squeezed = parseSceneText(
				[
					'[scene]',
					'cast:',
					'  mira: {at: -0.4, stretch: [2, 1]}'
				].join('\n')
			).states[0];
			const {onCommit} = renderOverlay({selection: ['mira'], stage: squeezed});
			const handle = screen.getByTestId('stage-editor-edge-e');

			// Half the width back off a 2x squeeze.
			fireEvent(handle, pointer('pointerdown', 200, 210));
			fireEvent(window, pointer('pointermove', 140, 210));
			fireEvent(window, pointer('pointerup', 140, 210));

			expect(onCommit.mock.calls[0][0][0]).toMatchObject({
				key: 'stretch',
				value: undefined
			});
		});
	});

	describe('selection controls own their press', () => {
		it('a move edge drags the selection even where another sprite is on top', () => {
			// candle (100..140, 100..140) is drawn over mira; mira's west edge at x 80 is
			// clear of it, so press its north strip right above the candle instead.
			const {onCommit, onSelect} = renderOverlay({selection: ['mira']});
			const edge = screen.getByTestId('stage-editor-move-edge-n');

			fireEvent(edge, pointer('pointerdown', 120, 60));
			fireEvent(window, pointer('pointermove', 152, 60));
			fireEvent(window, pointer('pointerup', 152, 60));

			expect(onSelect).not.toHaveBeenCalled();
			expect(onCommit.mock.calls[0][0]).toEqual([
				expect.objectContaining({id: 'mira', key: 'at'})
			]);
		});

		it('a corner handle press never reselects, whatever lies under it', () => {
			const {onSelect} = renderOverlay({selection: ['mira']});
			const handle = document.querySelector('.stage-editor-handle.nw')!;

			fireEvent(handle, pointer('pointerdown', 80, 60));
			fireEvent(window, pointer('pointerup', 80, 60));

			expect(onSelect).not.toHaveBeenCalled();
		});
	});

	describe('locked:', () => {
		const locked = parseSceneText(
			[
				'[scene]',
				'cast:',
				'  mira: {at: -0.4}',
				'props:',
				'  candle: {at: 0.4, layer: front, locked: true}'
			].join('\n')
		).states[0];

		it('is not a hit target', () => {
			expect(hitTargets(locked, id => RECTS[id]).map(t => t.id)).toEqual([
				'mira'
			]);
		});

		it('a press on it picks up what is behind it instead', () => {
			const {frame, onSelect} = renderOverlay({stage: locked});

			fireEvent(frame, pointer('pointerdown', 120, 120));

			expect(onSelect).toHaveBeenCalledWith(['mira']);
		});

		it('shows no handles when selected through the caret', () => {
			renderOverlay({selection: ['candle'], stage: locked});

			expect(document.querySelector('.stage-editor-handle')).toBeNull();
			expect(
				document.querySelector('.stage-editor-selection.locked')
			).not.toBeNull();
		});
	});

	describe('zoomed out', () => {
		it('draws the frame of the shot only when asked', () => {
			const {update} = renderOverlay();

			expect(screen.queryByTestId('stage-editor-frame')).toBeNull();
			update({overscan: true});
			expect(screen.getByTestId('stage-editor-frame')).toBeInTheDocument();
		});
	});
});
