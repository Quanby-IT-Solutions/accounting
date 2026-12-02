"use client"

import { Fragment } from "react"
import { usePathname } from "next/navigation"

import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/core/components/ui/breadcrumb"

export function WorkspaceBreadcrumbs() {
	const pathname = usePathname()
	const segments = pathname.split("/").filter(Boolean)
	return (
		<Breadcrumb className="min-w-0">
			<BreadcrumbList className="flex-nowrap text-xs">
				{segments.map((segment, index) => {
					const label =
						segment === "accounting"
							? "Invoicing"
							: segment === "sales-invoice"
								? "Invoice"
								: segment === "receipt-template"
									? "Invoice Template"
									: segment
											.split("-")
											.map(word => word.charAt(0).toUpperCase() + word.slice(1))
											.join(" ")
					const last = index === segments.length - 1
					return (
						<Fragment key={`${index}-${segment}`}>
							<BreadcrumbItem className={last ? "min-w-0" : "hidden xl:block"}>
								{last ? (
									<BreadcrumbPage className="truncate font-semibold">{label}</BreadcrumbPage>
								) : (
									<BreadcrumbLink href={`/${segments.slice(0, index + 1).join("/")}`}>
										{label}
									</BreadcrumbLink>
								)}
							</BreadcrumbItem>
							{!last ? <BreadcrumbSeparator className="hidden xl:block" /> : null}
						</Fragment>
					)
				})}
			</BreadcrumbList>
		</Breadcrumb>
	)
}
