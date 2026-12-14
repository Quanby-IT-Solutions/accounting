import Link from "next/link"

export function MarketingAccountLinks() {
	return (
		<div className="marketing-account-links">
			<Link className="marketing-button marketing-button-outline" href="/login">
				Sign in
			</Link>
			<Link className="marketing-button" href="/register">
				Create an account
			</Link>
		</div>
	)
}
