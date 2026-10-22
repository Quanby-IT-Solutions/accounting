import Link from "next/link"

export function CatalogInventoryNav({ active }: { active: "catalog" | "inventory" }) {
	return (
		<nav aria-label="Catalog and inventory" className="flex gap-5 border-b text-sm">
			{(
				[
					{ key: "catalog", href: "/accounting/products-services", label: "Products & Services" },
					{ key: "inventory", href: "/accounting/inventory-listing", label: "Inventory Listing" },
				] as const
			).map(item => (
				<Link
					key={item.key}
					href={item.href}
					aria-current={active === item.key ? "page" : undefined}
					className={`focus-visible:outline-ring -mb-px border-b-2 py-3 transition-colors focus-visible:outline-2 ${
						active === item.key
							? "border-primary text-foreground font-medium"
							: "text-muted-foreground hover:text-foreground border-transparent"
					}`}
				>
					{item.label}
				</Link>
			))}
		</nav>
	)
}
