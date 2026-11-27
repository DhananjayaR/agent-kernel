/**
 * Replaced at build time (P2 ruling 3), as in the main process: true for the dev server (the browser e2e runs on it),
 * the e2e build, Storybook and unit tests; false for the production build (`pnpm build`, `pnpm package`). Not
 * `import.meta.env.PROD`, which is also true in the e2e build. app/features.ts lists About only under it.
 */
declare const __STUDIO_DEV__: boolean;
