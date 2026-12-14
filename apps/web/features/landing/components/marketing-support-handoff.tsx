"use client"

import type { ComponentPropsWithoutRef } from "react"

const officialOrigin = "https://invoices.ph"
const supportEmail = "mailto:support@invoices.ph"

const supportDestinations = {
	contact: { path: "/contact", subject: "New support request" },
	track: { path: "/track", subject: "Help tracking a ticket" },
}

type SupportDestination = keyof typeof supportDestinations

function getOfficialSupportUrl(destination: SupportDestination) {
	return `${officialOrigin}${supportDestinations[destination].path}`
}

function isOfficialHost() {
	return window.location.hostname.replace(/^www\./, "") === "invoices.ph"
}

export function openOfficialSupport(destination: SupportDestination) {
	if (isOfficialHost()) {
		const subject = encodeURIComponent(supportDestinations[destination].subject)
		window.location.assign(`${supportEmail}?subject=${subject}`)
		return
	}
	window.location.assign(getOfficialSupportUrl(destination))
}

export function OfficialSupportLink({
	destination,
	...props
}: Omit<ComponentPropsWithoutRef<"a">, "href" | "onClick"> & {
	destination: SupportDestination
}) {
	return (
		<a
			{...props}
			href={getOfficialSupportUrl(destination)}
			onClick={event => {
				if (!isOfficialHost()) return
				event.preventDefault()
				openOfficialSupport(destination)
			}}
		/>
	)
}
