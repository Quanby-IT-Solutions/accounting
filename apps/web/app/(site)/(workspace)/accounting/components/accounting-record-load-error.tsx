import { Alert, AlertDescription, AlertTitle } from "@/core/components/ui/alert"
import { Button } from "@/core/components/ui/button"
import { getApiErrorMessage } from "@/core/lib/api-error"

export function AccountingRecordLoadError({
	title,
	error,
	isRetrying,
	onRetry,
}: {
	title: string
	error: unknown
	isRetrying: boolean
	onRetry: () => unknown
}) {
	return (
		<div className="space-y-4">
			<Alert variant="destructive">
				<AlertTitle>Unable to load {title}.</AlertTitle>
				<AlertDescription>
					{getApiErrorMessage(error, "The records could not be loaded. Please try again.")}
				</AlertDescription>
			</Alert>
			<Button variant="outline" disabled={isRetrying} onClick={() => void onRetry()}>
				{isRetrying ? "Retrying…" : "Retry"}
			</Button>
		</div>
	)
}
