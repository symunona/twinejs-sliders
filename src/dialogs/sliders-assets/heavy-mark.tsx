import {ASSET_SIZE_LIMITS, bytesLabel, isHeavyAnimation} from '@sliders/story-map';
import type {SizedAsset} from '@sliders/story-map';
import {IconAlertTriangle} from '@tabler/icons';
import classNames from 'classnames';
import * as React from 'react';
import {createPortal} from 'react-dom';
import {useTranslation} from 'react-i18next';
import {Tooltip} from '../../components/tooltip';
import './heavy-mark.css';

export interface HeavyAsset {
	bytes: number;
	name: string;
}

/** The heaviest animated picture over the limit. Undefined = nothing to flag. */
export function heaviest(
	assets: readonly (SizedAsset & {name: string})[]
): HeavyAsset | undefined {
	return assets
		.filter(isHeavyAnimation)
		.reduce<HeavyAsset | undefined>(
			(worst, {bytes, name}) =>
				worst && worst.bytes >= bytes ? worst : {bytes, name},
			undefined
		);
}

/** What is wrong, how big, the limit, what to do. */
export function useHeavyReason(): (asset: HeavyAsset) => string {
	const {t} = useTranslation();

	return ({bytes, name}) =>
		t('dialogs.slidersAssets.heavyAnimation', {
			limit: bytesLabel(ASSET_SIZE_LIMITS.animated),
			name,
			size: bytesLabel(bytes)
		});
}

export interface HeavyMarkProps {
	asset: HeavyAsset;
	className?: string;
	/** False inside something that is one tab stop itself (a list row, a button). */
	focusable?: boolean;
	style?: React.CSSProperties;
}

/** The yellow triangle. The reason shows on hover and focus, and is its name. */
export const HeavyMark: React.FC<HeavyMarkProps> = props => {
	const {asset, className, focusable = true, style} = props;
	const reason = useHeavyReason()(asset);
	const [anchor, setAnchor] = React.useState<HTMLSpanElement | null>(null);

	return (
		<>
			<span
				aria-label={reason}
				className={classNames('heavy-mark', className)}
				data-testid="heavy-mark"
				ref={setAnchor}
				role="img"
				style={style}
				tabIndex={focusable ? 0 : undefined}
			>
				<IconAlertTriangle />
			</span>
			{/* In the body: a tile and the stage both clip what sticks out of them. */}
			{createPortal(
				<div className="heavy-mark-tooltip">
					<Tooltip anchor={anchor} label={reason} showOnFocus />
				</div>,
				document.body
			)}
		</>
	);
};

/** The same, spelled out. For a panel about one object. */
export const HeavyNote: React.FC<{asset: HeavyAsset}> = ({asset}) => {
	const reason = useHeavyReason()(asset);

	return (
		<p className="heavy-note" data-testid="heavy-note">
			<span aria-hidden className="heavy-mark">
				<IconAlertTriangle />
			</span>
			<span>{reason}</span>
		</p>
	);
};
