// The app's routes, from the registry (the feature manifests): each feature's routes under the root (`#/canvas`,
// `#/code`, ..., and the bare `#/welcome`). The root route (Root.tsx) shows the shell or, with no project open, the
// bare layout, and redirects between them (P2 ruling 20). `#/` and any unknown path open the first tab, the canvas
// (Root sends that on to Welcome when no project is open). Hash history, because the app is served
// from app://studio/ and has no server to resolve other paths. Matching is case-sensitive, so `#/Canvas` is
// unknown, as before the manifests.
import {
	createHashHistory,
	createRootRoute,
	createRoute,
	createRouter,
	redirect,
} from "@tanstack/react-router";
import { Root } from "../Root";
import { registry } from "../registry";

const rootRoute = createRootRoute({ component: Root });

const toDefaultTab = () => {
	throw redirect({ to: registry.defaultTab.path });
};

const indexRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "/",
	beforeLoad: toDefaultTab,
});

const featureRoutes = registry.routes.map((route) =>
	createRoute({
		getParentRoute: () => rootRoute,
		path: route.path,
		component: route.component,
	}),
);

/** Anything no feature has a route for. */
const unknownRoute = createRoute({
	getParentRoute: () => rootRoute,
	path: "$",
	beforeLoad: toDefaultTab,
});

export function createAppRouter() {
	return createRouter({
		routeTree: rootRoute.addChildren([
			indexRoute,
			...featureRoutes,
			unknownRoute,
		]),
		history: createHashHistory(),
		caseSensitive: true,
	});
}
