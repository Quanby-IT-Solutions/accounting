import type {
	CompanyBiDefinition,
	CompanyBiGridItem,
	CompanyBiWidget,
} from "@repo/contracts/company-bi"

export type BiBreakpoint = "lg" | "md" | "sm"
export type BiWidgetSize = "small" | "medium" | "wide"
export const BI_COLUMNS = { lg: 12, md: 6, sm: 1 } as const

export function biBreakpoint(width: number): BiBreakpoint {
	return width >= 1200 ? "lg" : width >= 768 ? "md" : "sm"
}

function overlaps(left: CompanyBiGridItem, right: CompanyBiGridItem) {
	return (
		left.x < right.x + right.w &&
		left.x + left.w > right.x &&
		left.y < right.y + right.h &&
		left.y + left.h > right.y
	)
}

export function packBiLayout(items: CompanyBiGridItem[], cols: number) {
	const result: CompanyBiGridItem[] = []
	for (const source of items) {
		const item = { ...source, w: Math.max(1, Math.min(cols, source.w)), x: 0, y: 0 }
		let placed = false
		for (let y = 0; y <= 200 && !placed; y++) {
			for (let x = 0; x <= cols - item.w; x++) {
				const candidate = { ...item, x, y }
				if (!result.some(existing => overlaps(candidate, existing))) {
					result.push(candidate)
					placed = true
					break
				}
			}
		}
		if (!placed)
			throw new Error(
				"This dashboard has no room for another widget. Reduce a widget’s size first."
			)
	}
	return result
}

export function biLayoutFor(definition: CompanyBiDefinition, breakpoint: BiBreakpoint) {
	const stored = definition.layouts[breakpoint]
	if (stored) return stored.map(item => ({ ...item }))
	const cols = BI_COLUMNS[breakpoint]
	const desktop = [...definition.layouts.lg].sort((a, b) => a.y - b.y || a.x - b.x)
	const maxDerivedHeight = Math.max(5, Math.floor(200 / Math.max(1, desktop.length)))
	return packBiLayout(
		desktop.map(item => ({
			...item,
			h: Math.min(item.h, maxDerivedHeight),
			w: breakpoint === "sm" ? 1 : Math.max(1, Math.round(item.w / 2)),
		})),
		cols
	)
}

export type BiWidgetSection = "metrics" | "charts"

/** Project one section without modifying the saved definition or leaving leading empty rows. */
export function biSectionDefinition(
	definition: CompanyBiDefinition,
	section: BiWidgetSection
): CompanyBiDefinition {
	const widgets = definition.widgets.filter(
		widget => (widget.visualization === "metric") === (section === "metrics")
	)
	const ids = new Set(widgets.map(widget => widget.id))
	return {
		widgets,
		layouts: Object.fromEntries(
			Object.entries(definition.layouts).map(([breakpoint, layout]) => {
				const rows = layout.filter(item => ids.has(item.i)).sort((a, b) => a.y - b.y || a.x - b.x)
				const projected: CompanyBiGridItem[] = []
				for (const row of rows) {
					const item = { ...row, y: 0 }
					while (projected.some(other => overlaps(item, other))) item.y++
					projected.push(item)
				}
				return [breakpoint, projected]
			})
		) as CompanyBiDefinition["layouts"],
	}
}

/** Section edits save the complete dashboard, retaining the other section and every breakpoint. */
export function mergeBiSectionDefinition(
	definition: CompanyBiDefinition,
	section: BiWidgetSection,
	changed: CompanyBiDefinition
): CompanyBiDefinition {
	const originalSection = new Set(
		biSectionDefinition(definition, section).widgets.map(widget => widget.id)
	)
	const nextById = new Map(changed.widgets.map(widget => [widget.id, widget]))
	const widgets = definition.widgets.flatMap(widget =>
		originalSection.has(widget.id)
			? nextById.has(widget.id)
				? [nextById.get(widget.id)!]
				: []
			: [widget]
	)
	const other = biSectionDefinition(definition, section === "metrics" ? "charts" : "metrics")
	const metrics = section === "metrics" ? changed : other
	const charts = section === "charts" ? changed : other
	const layouts = { ...definition.layouts }
	for (const breakpoint of ["lg", "md", "sm"] as const) {
		if (!definition.layouts[breakpoint] && !changed.layouts[breakpoint]) continue
		// Preserve untouched breakpoint geometry, apart from removing a widget in this section.
		const before = biSectionDefinition(definition, section).layouts[breakpoint]
		if (JSON.stringify(before) === JSON.stringify(changed.layouts[breakpoint])) continue
		const metricRows = biLayoutFor(metrics, breakpoint)
		const chartRows = biLayoutFor(charts, breakpoint)
		const offset = Math.max(0, ...metricRows.map(item => item.y + item.h))
		const combined = [...metricRows, ...chartRows.map(item => ({ ...item, y: item.y + offset }))]
		layouts[breakpoint] = combined.some(item => item.y > 200 || item.y + item.h > 212)
			? packBiLayout(combined, BI_COLUMNS[breakpoint])
			: combined
	}
	return { widgets, layouts }
}

export function appendBiWidget(
	definition: CompanyBiDefinition,
	widget: CompanyBiWidget,
	size: BiWidgetSize
): CompanyBiDefinition {
	const next = structuredClone(definition)
	if (next.widgets.length >= 24) throw new Error("This dashboard supports up to 24 widgets.")
	next.widgets.push(widget)
	for (const breakpoint of ["lg", "md", "sm"] as const) {
		const layout = next.layouts[breakpoint]
		if (!layout) continue
		const cols = BI_COLUMNS[breakpoint]
		const desktopWidth = size === "small" ? 4 : size === "medium" ? 6 : 12
		const item = {
			i: widget.id,
			x: 0,
			y: Math.max(0, ...layout.map(item => item.y + item.h)),
			w: Math.max(1, Math.round((desktopWidth / 12) * cols)),
			h: widget.visualization === "metric" ? 2 : 5,
		}
		if (item.y > 200) next.layouts[breakpoint] = packBiLayout([...layout, item], cols)
		else layout.push(item)
	}
	return next
}

export function removeBiWidget(definition: CompanyBiDefinition, id: string): CompanyBiDefinition {
	return {
		...definition,
		widgets: definition.widgets.filter(widget => widget.id !== id),
		layouts: Object.fromEntries(
			Object.entries(definition.layouts).map(([key, layout]) => [
				key,
				layout.filter(item => item.i !== id),
			])
		) as CompanyBiDefinition["layouts"],
	}
}

export function resizeBiWidget(
	definition: CompanyBiDefinition,
	id: string,
	size: BiWidgetSize,
	breakpoint: BiBreakpoint
): CompanyBiDefinition {
	const cols = BI_COLUMNS[breakpoint]
	const widget = definition.widgets.find(item => item.id === id)
	const desktopWidth = size === "small" ? 4 : size === "medium" ? 6 : 12
	const rows = biLayoutFor(definition, breakpoint)
	return {
		...definition,
		layouts: {
			...definition.layouts,
			[breakpoint]: packBiLayout(
				rows.map(item =>
					item.i === id
						? {
								...item,
								w: Math.max(1, Math.round((desktopWidth / 12) * cols)),
								h: widget?.visualization === "metric" ? 2 : size === "wide" ? 7 : 5,
							}
						: item
				),
				cols
			),
		},
	}
}

export function updateBiWidget(
	definition: CompanyBiDefinition,
	widget: CompanyBiWidget
): CompanyBiDefinition {
	const previous = definition.widgets.find(item => item.id === widget.id)
	const next = {
		...definition,
		widgets: definition.widgets.map(item => (item.id === widget.id ? widget : item)),
		layouts: { ...definition.layouts },
	}
	// Text-only edits retain all geometry. A new chart needs room in every saved layout.
	if (previous?.visualization !== widget.visualization) {
		for (const breakpoint of ["lg", "md", "sm"] as const) {
			const layout = definition.layouts[breakpoint]
			if (!layout) continue
			next.layouts[breakpoint] = packBiLayout(
				layout.map(item =>
					item.i === widget.id
						? { ...item, h: widget.visualization === "metric" ? 2 : Math.max(5, item.h) }
						: item
				),
				BI_COLUMNS[breakpoint]
			)
		}
	}
	return next
}

export function moveBiWidget(
	definition: CompanyBiDefinition,
	id: string,
	direction: -1 | 1,
	breakpoint: BiBreakpoint
): CompanyBiDefinition {
	const layout = biLayoutFor(definition, breakpoint).sort((a, b) => a.y - b.y || a.x - b.x)
	const index = layout.findIndex(item => item.i === id)
	const other = index + direction
	if (index < 0 || other < 0 || other >= layout.length) return definition
	;[layout[index], layout[other]] = [layout[other]!, layout[index]!]
	return {
		...definition,
		layouts: { ...definition.layouts, [breakpoint]: packBiLayout(layout, BI_COLUMNS[breakpoint]) },
	}
}
