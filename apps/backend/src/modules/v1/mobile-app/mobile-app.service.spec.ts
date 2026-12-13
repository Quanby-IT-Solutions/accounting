import {
	PRODUCT_NAME,
	PRODUCT_VERSION,
	PRODUCT_VERSION_LABEL,
} from "@repo/contracts/product-identity"
import { MobileAppInfoSchema } from "@repo/contracts/src/modules/v1/mobile-app/mobile-app.schema"

import { env } from "@/config/env.config"

import { MobileAppService } from "./mobile-app.service"

jest.mock("@/config/env.config", () => ({ env: { NODE_ENV: "test" } }))

const mutableEnv = env as unknown as Record<string, string | undefined>

describe("MobileAppService (REL-7, REL-8)", () => {
	afterEach(() => {
		delete mutableEnv.MOBILE_MIN_VERSION_ANDROID
		delete mutableEnv.MOBILE_MIN_VERSION_IOS
	})

	it("returns the registered software identity", () => {
		const info = new MobileAppService().info()
		expect(info.softwareName).toBe(PRODUCT_NAME)
		expect(info.softwareVersion).toBe(PRODUCT_VERSION)
		expect(info.softwareVersionLabel).toBe(PRODUCT_VERSION_LABEL)
	})

	it("returns null minimums when none are set (today)", () => {
		const info = new MobileAppService().info()
		expect(info.minVersion).toEqual({ android: null, ios: null })
		expect(MobileAppInfoSchema.parse(info)).toEqual(info)
	})

	it("returns the configured minimums, dropping an invalid one", () => {
		mutableEnv.MOBILE_MIN_VERSION_ANDROID = "1.0.1"
		mutableEnv.MOBILE_MIN_VERSION_IOS = "not-a-version"
		const info = new MobileAppService().info()
		expect(info.minVersion).toEqual({ android: "1.0.1", ios: null })
		expect(MobileAppInfoSchema.parse(info)).toEqual(info)
	})
})
