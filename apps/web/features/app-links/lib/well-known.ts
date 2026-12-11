/**
 * DLV-4 (M28, RF-6): the two files that let the mobile app open this host's
 * links as verified Android App Links and iOS Universal Links. Each is served
 * only when its env keys are set; with them unset (the default) the routes
 * answer 404, as before (zero-impact rule).
 */

/** The web paths the app opens. `apps/mobile/lib/core/navigation/app_links.dart` checks each link again. */
export const APP_LINK_PATHS = [
	"/reset-password",
	"/buyer-invoice/*",
	"/accounting/sales-invoice/scan/*",
] as const

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/
const ANDROID_PACKAGE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/
const IOS_APP_ID = /^[A-Z0-9]{10}\.[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/

const list = (value: string | undefined) =>
	(value ?? "")
		.split(",")
		.map(item => item.trim())
		.filter(Boolean)

/**
 * `/.well-known/assetlinks.json`, or `null` when the package or a valid
 * SHA-256 signing-certificate fingerprint is missing.
 */
export function assetLinks(packageName: string | undefined, fingerprints: string | undefined) {
	const name = packageName?.trim() ?? ""
	const prints = list(fingerprints).map(print => print.toUpperCase())
	if (
		!ANDROID_PACKAGE.test(name) ||
		prints.length === 0 ||
		!prints.every(print => FINGERPRINT.test(print))
	)
		return null
	return [
		{
			relation: ["delegate_permission/common.handle_all_urls"],
			target: { namespace: "android_app", package_name: name, sha256_cert_fingerprints: prints },
		},
	]
}

/**
 * `/.well-known/apple-app-site-association`, or `null` when no valid app ID
 * (`TEAMID.bundle.id`) is set.
 */
export function appleAppSiteAssociation(appIds: string | undefined) {
	const ids = list(appIds)
	if (ids.length === 0 || !ids.every(id => IOS_APP_ID.test(id))) return null
	return {
		applinks: {
			details: [{ appIDs: ids, components: APP_LINK_PATHS.map(path => ({ "/": path })) }],
		},
	}
}
