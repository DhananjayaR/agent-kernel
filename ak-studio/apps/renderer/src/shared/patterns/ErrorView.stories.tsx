// Storybook stories for ErrorView (its frames are the design system's StateMessage and InlineBanner stories): an
// error in its catalogue placement as a banner over a view, and the centred frame for a view with nothing left to
// show.
import { ERROR_CODES, type StudioError } from "@ak-studio/contract";
import { ErrorView } from "./ErrorView";

const notOpen: StudioError = {
	code: ERROR_CODES.projectNotOpen,
	message: "This project is not open. Open it and try again.",
};

export default {
	title: "Connected patterns/ErrorView",
	component: ErrorView,
};

/** A banner over the view, with the next step. */
export const Banner = {
	render: () => <ErrorView error={notOpen} placement="banner" />,
};

/** The centred frame, when the view has nothing left to show. */
export const Centred = {
	render: () => (
		<ErrorView error={notOpen} placement="banner" frame="centred" />
	),
};
