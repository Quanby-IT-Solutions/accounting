import { hasInvalidDraftFields } from "../lib/form-draft"

/** Nested schedules and cross-field errors must be visible even without a matching control. */
export function BirValidationSummary({ data, errors }: { data: object; errors: object }) {
	const populatedErrors = Object.entries(errors).filter(
		([key, message]) => Boolean(message) && hasInvalidDraftFields(data, { [key]: String(message) })
	)
	if (!populatedErrors.length) return null
	return (
		<div
			role="alert"
			className="border-destructive/50 bg-destructive/5 text-foreground mb-4 rounded-lg border p-3 text-sm"
		>
			<p className="font-semibold">Correct these fields before saving or downloading</p>
			<ul className="mt-2 list-disc space-y-1 pl-5">
				{populatedErrors.slice(0, 8).map(([key, message]) => (
					<li key={key}>{String(message)}</li>
				))}
			</ul>
			{populatedErrors.length > 8 && (
				<p className="mt-2">{populatedErrors.length - 8} more fields need correction.</p>
			)}
		</div>
	)
}
