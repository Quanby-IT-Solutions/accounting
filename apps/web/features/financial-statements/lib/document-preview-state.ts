export function shouldShowDocumentPreviewLoading(options: {
	isPending: boolean
	hasArtifact: boolean
	error: string | null
}) {
	// Never keep the spinner once bytes or an error are available.
	return options.isPending && !options.hasArtifact && !options.error
}
