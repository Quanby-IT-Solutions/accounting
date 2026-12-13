/**
 * REL-8: mobile app version rules.
 *
 * Builds are compared as major.minor.patch numbers (1.9.0 < 1.10.0). Only the
 * mobile app sends `X-App-Platform`; a request without it (the web app) is
 * never checked.
 */

export type MobilePlatform = "android" | "ios"

export type MobileMinVersions = Record<MobilePlatform, string | null>

export interface RequiredUpdate {
	platform: MobilePlatform
	minimumVersion: string
}

type AppVersion = [number, number, number]

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/

/** Reads `x.y.z`, dropping any `+build` suffix; anything else is null. */
export function parseAppVersion(value: unknown): AppVersion | null {
	if (typeof value !== "string") return null
	const core = value.trim().split("+")[0] ?? ""
	const match = VERSION_PATTERN.exec(core)
	if (!match) return null
	const parts = [Number(match[1]), Number(match[2]), Number(match[3])]
	if (!parts.every(Number.isSafeInteger)) return null
	return parts as AppVersion
}

/** The canonical `x.y.z` form (no build suffix, no leading zeros), or null. */
export function normaliseAppVersion(value: unknown): string | null {
	const version = parseAppVersion(value)
	return version ? version.join(".") : null
}

/** True when `version` is older than `minimum`, both already parsed. */
export function isOlderThan(version: AppVersion, minimum: AppVersion): boolean {
	for (let index = 0; index < 3; index++) {
		if (version[index]! !== minimum[index]!) return version[index]! < minimum[index]!
	}
	return false
}

/** Minimums from env. An invalid value counts as unset, so a typo never locks users out. */
export function resolveMobileMinVersions(env: {
	MOBILE_MIN_VERSION_ANDROID?: string
	MOBILE_MIN_VERSION_IOS?: string
}): MobileMinVersions {
	return {
		android: normaliseAppVersion(env.MOBILE_MIN_VERSION_ANDROID),
		ios: normaliseAppVersion(env.MOBILE_MIN_VERSION_IOS),
	}
}

/** `android` or `ios` (case-insensitive), else null. */
export function asMobilePlatform(value: unknown): MobilePlatform | null {
	if (typeof value !== "string") return null
	const platform = value.trim().toLowerCase()
	return platform === "android" || platform === "ios" ? platform : null
}

function headerValue(value: string | string[] | undefined): string | undefined {
	return Array.isArray(value) ? value[0] : value
}

/**
 * The update a request needs, or null. Null for requests without a mobile
 * platform and for platforms with no minimum. A missing or unreadable version
 * from a mobile platform counts as older.
 */
export function requiredUpdate(
	minimums: MobileMinVersions,
	platformHeader: string | string[] | undefined,
	versionHeader: string | string[] | undefined
): RequiredUpdate | null {
	const platform = asMobilePlatform(headerValue(platformHeader))
	if (!platform) return null
	const minimumVersion = minimums[platform]
	const minimum = parseAppVersion(minimumVersion)
	if (!minimumVersion || !minimum) return null
	const version = parseAppVersion(headerValue(versionHeader))
	if (version && !isOlderThan(version, minimum)) return null
	return { platform, minimumVersion }
}
