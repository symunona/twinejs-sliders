/** Words on the stage (`text:`): inserting them, and the selected one's words and look. */

import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {BUBBLE_SHAPES} from '@sliders/scene-types';
import type {EntityId, EntityText, StageEntity} from '@sliders/scene-types';
import {TextSelect} from '../../../components/control/text-select';
import {uniqueEntityId} from './scene-gestures';
import {TextField} from './text-field';
import type {EntityKeyWrite, SceneWrite} from './use-scene-writer';

const LOOKS = ['caption', ...BUBBLE_SHAPES];

/** New words, centred, ready to be typed over in the Transform tab. */
export function textWrite(say: string, taken: EntityId[]): SceneWrite & {id: EntityId} {
	const id = uniqueEntityId('text', taken);

	return {
		id,
		kind: 'prop',
		patch: {
			at: {x: 0, y: 0},
			kind: 'prop',
			ref: id,
			text: {as: 'caption', say}
		},
		struct: 'add'
	};
}

export const StageTextFields: React.FC<{
	disabled?: boolean;
	entity: StageEntity;
	onWrite: (write: EntityKeyWrite) => void;
}> = ({disabled, entity, onWrite}) => {
	const {t} = useTranslation();
	const text = entity.text;

	if (text?.say === undefined) {
		return null;
	}

	const label = (key: string) => t(`dialogs.passageEdit.scenePreview.text.${key}`);
	const write = (next: Partial<EntityText>) =>
		onWrite({
			id: entity.id,
			key: 'text',
			kind: entity.kind,
			value: {...text, ...next}
		} as EntityKeyWrite);

	return (
		<>
			<div className="scene-sidebar-row" data-testid="stage-text-say">
				<TextField
					disabled={disabled}
					label={label('words')}
					onCommit={say => write({say: say ?? ''})}
					value={text.say}
				/>
			</div>
			<div className="scene-sidebar-row" data-testid="stage-text-look">
				<TextSelect
					disabled={disabled}
					onChange={event => write({as: event.target.value})}
					options={LOOKS.map(look => ({label: look, value: look}))}
					value={text.as ?? 'caption'}
				>
					{label('look')}
				</TextSelect>
			</div>
		</>
	);
};
