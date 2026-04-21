import { defineConfig } from "eslint/config"

import { packageConfig } from "@repo/eslint-config/pkg"

export default defineConfig(
	{
		ignores: ["eslint.config.mjs", "dist/**", "drizzle/**"],
	},
	packageConfig,
	{
		files: ["src/seed.ts", "src/fix-enum.ts"],
		rules: {
			"no-console": "off",
			"@typescript-eslint/no-explicit-any": "off",
		},
	}
)
