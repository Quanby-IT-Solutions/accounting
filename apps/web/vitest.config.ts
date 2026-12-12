import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// CI-2: web unit tests. Adapted from the template (commits 7f84310b, 6f32e63c).
const rootDir = fileURLToPath(new URL(".", import.meta.url))
const fromRoot = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url))

export default defineConfig({
	oxc: { jsx: { runtime: "automatic" } },
	test: {
		environment: "jsdom",
		// Node 25+ defines its own globalThis.localStorage, which hides jsdom's
		// unless Node runs with --localstorage-file (template PR #57).
		execArgv: ["--no-experimental-webstorage"],
		setupFiles: ["./vitest.setup.ts"],
		globals: true,
		passWithNoTests: true,
		include: ["**/*.test.{ts,tsx}"],
		// next build copies sources into .next; collect source only.
		exclude: [
			"**/node_modules/**",
			"**/dist/**",
			"**/.next/**",
			"**/.next-*/**",
			"e2e/**",
			// A node:test suite (not Vitest); nothing ran it before CI-2 either.
			"features/source-document-ocr/lib/invoice-ocr-mapping.test.ts",
		],
	},
	resolve: {
		// Ordered: subpath imports before package roots.
		alias: [
			{
				find: /^@repo\/contracts\/(.+)$/,
				replacement: fromRoot("../../packages/contracts/src/$1.ts"),
			},
			{
				find: /^@repo\/contracts$/,
				replacement: fromRoot("../../packages/contracts/src/index.ts"),
			},
			{ find: /^@repo\/auth$/, replacement: fromRoot("../../packages/auth/src/index.ts") },
			{ find: /^@repo\/db\/(.+)$/, replacement: fromRoot("../../packages/db/src/$1.ts") },
			{ find: /^server-only$/, replacement: fromRoot("./test/server-only-stub.ts") },
			{ find: /^@\//, replacement: rootDir },
		],
	},
})
