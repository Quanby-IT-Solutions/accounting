import { defineConfig, devices } from "@playwright/test"

import { AUTH_FILE, BASE_URL } from "./constants"

/**
 * Web e2e (E2E-2). Ported from the template's packages/e2e-web and trimmed to
 * accounting's needs.
 *
 * Servers: `scripts/run-e2e.mjs` builds and starts the backend and web against
 * a database container it owns, then runs this suite with E2E_NO_WEBSERVER=1.
 * Set E2E_NO_WEBSERVER yourself to run against servers you already started.
 * Without it, Playwright starts only the web app and expects a backend that is
 * already running.
 */
export default defineConfig({
	globalSetup: "./global-setup.ts",
	testDir: "./tests",
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	// One worker: Better Auth rate-limits sign-in per path.
	workers: 1,
	reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
	use: {
		baseURL: BASE_URL,
		// Off: traces record action arguments, and the report is uploaded from CI.
		trace: "off",
		screenshot: "only-on-failure",
		video: "off",
	},
	webServer: process.env.E2E_NO_WEBSERVER
		? undefined
		: {
				command: "pnpm --filter @repo/web start",
				url: BASE_URL,
				timeout: 120_000,
				reuseExistingServer: !process.env.CI,
			},
	projects: [
		{ name: "setup", testDir: ".", testMatch: /global\.setup\.ts/ },
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"] },
			testIgnore: /authenticated\.spec\.ts/,
			dependencies: ["setup"],
		},
		{
			name: "chromium-authenticated",
			use: { ...devices["Desktop Chrome"], storageState: AUTH_FILE },
			testMatch: /authenticated\.spec\.ts/,
			dependencies: ["setup"],
		},
	],
})
