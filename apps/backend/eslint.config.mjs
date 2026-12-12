import { defineConfig } from "eslint/config"

import { apiConfig } from "@repo/eslint-config/nest"

export default defineConfig(
	{
		ignores: ["eslint.config.mjs", "dist/**"],
	},
	apiConfig,
	{
		// The application project excludes standalone user specs. Lint them with the spec settings.
		files: ["src/modules/v1/users/*.spec.ts"],
		languageOptions: {
			parserOptions: {
				projectService: false,
				project: "./tsconfig.lint.json",
				tsconfigRootDir: import.meta.dirname,
			},
		},
	},
	{
		rules: {
			"@typescript-eslint/no-explicit-any": "off",
			"@typescript-eslint/no-floating-promises": "warn",
		},
	}
)
