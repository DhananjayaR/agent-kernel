// Setup for the renderer's DOM tests (`*.test.tsx`, happy-dom): unmounts what each test rendered, so the next
// test starts from an empty document (Testing Library only does this by itself when the test globals are on).
//
// A wait (findBy*, waitFor) gets 5 s, not Testing Library's 1 s. Many tests render the whole App on the mock, whose
// first screen or next view takes a few hundred ms alone (up to about 370 ms) but up to 4.1 s when the full
// renderer suite runs beside other suites at a load of 27 to 31 on 12 cores; the Commands panel's 10,000-line test
// waits for 25 real 16 ms stream flushes. A wait that never comes true still fails, naming what it waited for,
// within 5 s; the dom project's test timeout (vitest.config.ts) is above it.
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
	cleanup();
});
