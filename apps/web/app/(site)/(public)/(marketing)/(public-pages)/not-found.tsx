import Link from "next/link"

export default function MarketingNotFound() {
	return (
		<div className="marketing-container marketing-page">
			<h1 className="marketing-title">Page not found</h1>
			<p className="marketing-lead">That page is not in the help center.</p>
			<div className="mt-6 flex flex-wrap gap-3">
				<Link href="/" className="marketing-button">
					Back to the help center
				</Link>
				<Link href="/search" className="marketing-button marketing-button-outline">
					Search articles
				</Link>
			</div>
		</div>
	)
}
