// Storybook story for a bottom panel view before its phase fills it: the empty state naming that phase.
import { PanelEmptyState } from "./PanelEmptyState";

export default {
	title: "App shell/PanelEmptyState",
	component: PanelEmptyState,
};

/** The Commands view's empty state. */
export const Commands = {
	render: () => <PanelEmptyState tab="commands" />,
};
