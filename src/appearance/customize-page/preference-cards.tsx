import type { JSX } from '@solidjs/web';
import { Card } from '../../pages/ui';
import { ToggleField } from './fields';
import type { CustomizeViewState } from './state';
import { tabPreferenceLabels, togglePreferences } from '../../shared/preferences';
import { routes } from '../../pages/routes';

type AppearanceCardProps = {
	view: () => CustomizeViewState;
	onRoundedCornersChange: (checked: boolean) => void;
	onMotionChange: (checked: boolean) => void;
};

export function AppearanceCard(props: AppearanceCardProps): JSX.Element {
	return (
		<Card title={routes.customize.cards.appearance}>
			<ToggleField
				label={togglePreferences.roundedCorners.label}
				checked={props.view().roundedCorners}
				onchange={props.onRoundedCornersChange}
			/>
			<ToggleField
				label={togglePreferences.motion.label}
				description="Turn off to reduce motion across Nuggets."
				checked={props.view().motion}
				onchange={props.onMotionChange}
			/>
		</Card>
	);
}

type TabsCardProps = {
	view: () => CustomizeViewState;
	onCompactTabsChange: (checked: boolean) => void;
	onDoubleClickCloseTabsChange: (checked: boolean) => void;
};

export function TabsCard(props: TabsCardProps): JSX.Element {
	return (
		<Card title={routes.customize.cards.tabs}>
			<ToggleField
				label={tabPreferenceLabels.compactTabs}
				checked={props.view().compactTabs}
				onchange={props.onCompactTabsChange}
			/>
			<ToggleField
				label={tabPreferenceLabels.doubleClickCloseTab}
				checked={props.view().doubleClickCloseTab}
				onchange={props.onDoubleClickCloseTabsChange}
			/>
		</Card>
	);
}

type NewTabCardProps = {
	view: () => CustomizeViewState;
	onTilesChange: (checked: boolean) => void;
	onClockChange: (checked: boolean) => void;
};

export function NewTabCard(props: NewTabCardProps): JSX.Element {
	return (
		<Card title={routes.customize.cards.newTab}>
			<ToggleField
				label={togglePreferences.tiles.label}
				checked={props.view().tiles}
				onchange={props.onTilesChange}
			/>
			<ToggleField
				label={togglePreferences.clock.label}
				checked={props.view().clock}
				onchange={props.onClockChange}
			/>
		</Card>
	);
}
