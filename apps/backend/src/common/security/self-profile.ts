/**
 * The `users.update` fields a signed-in user may change on their own account
 * without company administrator authority.
 */
const SELF_PROFILE_FIELDS: ReadonlySet<string> = new Set([
	"id",
	"name",
	"firstname",
	"lastname",
	"fullname",
	"phoneNumber",
	"address",
	"nationality",
	"birthdate",
	"gender",
	"image",
])

export function isSelfProfileChange(change: unknown) {
	if (!change || typeof change !== "object") return true
	return Object.entries(change).every(
		([key, value]) => value === undefined || SELF_PROFILE_FIELDS.has(key)
	)
}
