import { describe, expect, it } from "vitest"

import { APP_LINK_PATHS, appleAppSiteAssociation, assetLinks } from "./well-known"

const PRINT = Array.from({ length: 32 }, (_, i) =>
	i.toString(16).padStart(2, "0").toUpperCase()
).join(":")

describe("verified app link files (DLV-4)", () => {
	it("are not served by default (unset keys answer 404, as today)", () => {
		expect(assetLinks(undefined, undefined)).toBeNull()
		expect(assetLinks("com.quanby.einvoicing", undefined)).toBeNull()
		expect(appleAppSiteAssociation(undefined)).toBeNull()
		expect(appleAppSiteAssociation("")).toBeNull()
	})

	it("refuse malformed values rather than publish a broken file", () => {
		expect(assetLinks("com.quanby.einvoicing", "not-a-fingerprint")).toBeNull()
		expect(assetLinks("Not A Package", PRINT)).toBeNull()
		expect(appleAppSiteAssociation("com.quanby.einvoicing")).toBeNull()
	})

	it("assetlinks.json names the package and its signing fingerprints", () => {
		expect(assetLinks("com.quanby.einvoicing", ` ${PRINT.toLowerCase()} `)).toEqual([
			{
				relation: ["delegate_permission/common.handle_all_urls"],
				target: {
					namespace: "android_app",
					package_name: "com.quanby.einvoicing",
					sha256_cert_fingerprints: [PRINT],
				},
			},
		])
	})

	it("apple-app-site-association lists only the reset, buyer and scan routes", () => {
		expect(APP_LINK_PATHS).toEqual([
			"/reset-password",
			"/buyer-invoice/*",
			"/accounting/sales-invoice/scan/*",
		])
		expect(appleAppSiteAssociation("ABCDE12345.com.quanby.einvoicing")).toEqual({
			applinks: {
				details: [
					{
						appIDs: ["ABCDE12345.com.quanby.einvoicing"],
						components: [
							{ "/": "/reset-password" },
							{ "/": "/buyer-invoice/*" },
							{ "/": "/accounting/sales-invoice/scan/*" },
						],
					},
				],
			},
		})
	})
})
