import {IconDots} from '@tabler/icons';
import * as React from 'react';
import {useTranslation} from 'react-i18next';
import {MenuButton} from '../control/menu-button';
import './story-card-menu.css';

export interface StoryCardMenuProps {
	disabled?: boolean;
	name: string;
	onPurge: () => void;
}

/** The three dots on a card in the library. */
export const StoryCardMenu: React.FC<StoryCardMenuProps> = props => {
	const {disabled, name, onPurge} = props;
	const [open, setOpen] = React.useState(false);
	const ref = React.useRef<HTMLDivElement>(null);
	const {t} = useTranslation();

	// The menu is drawn at the end of the page, where Tab would never find it.
	React.useEffect(() => {
		if (!open) {
			return;
		}

		const menus = document.querySelectorAll('.menu-button-menu');

		menus[menus.length - 1]?.querySelector('button')?.focus();

		function handleKey(event: KeyboardEvent) {
			if (event.key === 'Escape') {
				event.stopPropagation();
				setOpen(false);
				ref.current?.querySelector('button')?.focus();
			}
		}

		document.addEventListener('keydown', handleKey, true);

		return () => document.removeEventListener('keydown', handleKey, true);
	}, [open]);

	return (
		<div className="story-card-menu" ref={ref}>
			<MenuButton
				disabled={disabled}
				icon={<IconDots />}
				iconOnly
				items={[
					{
						label: t('components.storyCard.purge'),
						onClick: onPurge,
						variant: 'danger'
					}
				]}
				label={t('components.storyCard.menu', {name})}
				onChangeOpen={setOpen}
				open={open}
			/>
		</div>
	);
};
