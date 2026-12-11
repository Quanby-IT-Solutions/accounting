import { defineConfig } from "vitest/config"

// CI-2: root entry for Vitest projects. Packages keep their node --test suites.
export default defineConfig({
	test: {
		projects: ["apps/web/vitest.config.ts"],
	},
})
