/* eslint-disable no-restricted-properties */
import { existsSync } from "node:fs"
import { defineConfig, devices } from "@playwright/test"

const localChromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
const localChromeLaunchOptions =
	!process.env.CI && existsSync(localChromePath)
		? { launchOptions: { executablePath: localChromePath } }
		: {}

export default defineConfig({
	testDir: "./e2e",
	fullyParallel: false,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	workers: 1,
	reporter: [["list"]],
	use: {
		baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3001",
		trace: "off",
		screenshot: "off",
		video: "off",
	},
	projects: [
		{
			name: "chromium",
			use: { ...devices["Desktop Chrome"], ...localChromeLaunchOptions },
		},
	],
	webServer: process.env.PLAYWRIGHT_BASE_URL
		? undefined
		: [
				{
					command: "pnpm --filter @repo/backend dev",
					url: "http://localhost:3000/api/v1/spec.json",
					reuseExistingServer: !process.env.CI,
					timeout: 120_000,
				},
				{
					command: "pnpm --filter @repo/web exec next dev --turbopack -p 3001 -H localhost",
					url: "http://localhost:3001",
					reuseExistingServer: !process.env.CI,
					timeout: 120_000,
				},
			],
})
