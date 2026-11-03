import { DataTableSkeleton } from "@/core/components/data-table/data-table-skeleton"
import { Skeleton } from "@/core/components/ui/skeleton"
import { SetupLoadingSkeleton } from "@/app/(site)/(workspace)/accounting/components/setup-loading-skeleton"

import { getWorkspaceLoadingSpec, type WorkspaceLoadingSpec } from "./workspace-loading-catalog"

function PanelHeading({ action = false }: { action?: boolean }) {
	return (
		<div className="flex min-w-0 items-center justify-between gap-4">
			<div className="min-w-0 space-y-2">
				<Skeleton className="h-4 w-44 max-w-full" />
				<Skeleton className="h-3 w-64 max-w-full" />
			</div>
			{action ? <Skeleton className="h-9 w-28 shrink-0 rounded-lg" /> : null}
		</div>
	)
}

function Metrics({
	count,
	large = false,
	plain = false,
}: {
	count: number
	large?: boolean
	plain?: boolean
}) {
	if (!count) return null
	const columns =
		count === 2
			? "sm:grid-cols-2"
			: count === 3
				? "sm:grid-cols-3"
				: count === 5
					? "sm:grid-cols-2 xl:grid-cols-5"
					: count === 6
						? "sm:grid-cols-3 xl:grid-cols-6"
						: "sm:grid-cols-2 xl:grid-cols-4"
	return (
		<div
			data-loading-layout="metrics"
			className={`grid min-w-0 gap-3 ${plain ? "border-y py-4" : ""} ${columns}`}
		>
			{Array.from({ length: count }, (_, index) => (
				<div
					key={index}
					className={
						plain ? "min-w-0" : `bg-card min-w-0 rounded-xl border ${large ? "p-6" : "p-4"}`
					}
				>
					<div className="flex items-start justify-between gap-3">
						<Skeleton className="h-3 w-24 max-w-full" />
						{large ? <Skeleton className="size-8 shrink-0 rounded-lg" /> : null}
					</div>
					<Skeleton className={`${large ? "mt-3 h-8" : "mt-3 h-6"} w-28 max-w-full`} />
					{large ? <Skeleton className="mt-3 h-3 w-36 max-w-full" /> : null}
				</div>
			))}
		</div>
	)
}

function Tabs({ count }: { count: number }) {
	if (!count) return null
	return (
		<div data-loading-layout="tabs" className="flex min-w-0 flex-wrap gap-2 border-b pb-3">
			{Array.from({ length: count }, (_, index) => (
				<Skeleton key={index} className="h-9 w-28 max-w-full rounded-lg" />
			))}
		</div>
	)
}

function Filters({ count }: { count: number }) {
	if (!count) return null
	return (
		<div data-loading-layout="filters" className="flex min-w-0 flex-wrap items-end gap-3">
			{Array.from({ length: count }, (_, index) => (
				<div
					key={index}
					className={
						index === 0
							? "min-w-0 flex-[2_1_240px] space-y-2"
							: "min-w-0 flex-[1_1_150px] space-y-2"
					}
				>
					<Skeleton className="h-3 w-20" />
					<Skeleton className="h-10 w-full rounded-lg" />
				</div>
			))}
		</div>
	)
}

function TablePanel({
	columns,
	rows = 10,
	pagination = true,
	heading = false,
}: {
	columns: number
	rows?: number
	pagination?: boolean
	heading?: boolean
}) {
	return (
		<section
			data-loading-layout="records"
			className="bg-card min-w-0 overflow-hidden rounded-xl border"
		>
			{heading ? (
				<div className="border-b p-4">
					<PanelHeading />
				</div>
			) : null}
			<div className="min-w-0 p-3 sm:p-4">
				<DataTableSkeleton
					columnCount={columns}
					rowCount={rows}
					announce={false}
					showPagination={pagination}
				/>
			</div>
		</section>
	)
}

function FormPanel({
	fields = 6,
	columns = false,
	footer = true,
}: {
	fields?: number
	columns?: boolean
	footer?: boolean
}) {
	return (
		<section
			data-loading-layout="form"
			className="bg-card min-w-0 overflow-hidden rounded-xl border"
		>
			<div className="border-b p-5">
				<PanelHeading />
			</div>
			<div className={`grid min-w-0 gap-5 p-5 ${columns ? "sm:grid-cols-2" : ""}`}>
				{Array.from({ length: fields }, (_, index) => (
					<div key={index} className="min-w-0 space-y-2">
						<Skeleton className="h-3 w-24 max-w-full" />
						<Skeleton className="h-10 w-full rounded-lg" />
					</div>
				))}
			</div>
			{footer ? (
				<div className="flex justify-end gap-2 border-t p-4">
					<Skeleton className="h-10 w-28 rounded-lg" />
				</div>
			) : null}
		</section>
	)
}

function ChartPanel({ tall = false }: { tall?: boolean }) {
	return (
		<section data-loading-layout="chart" className="bg-card min-w-0 rounded-xl border p-5 sm:p-6">
			<PanelHeading action />
			<div
				className={`${tall ? "mt-10 h-[350px]" : "mt-8 h-56"} relative flex gap-3 border-b border-l px-4 pt-4 sm:gap-5`}
			>
				<div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
					{Array.from({ length: 5 }, (_, index) => (
						<div key={index} className="border-border/50 border-t" />
					))}
				</div>
				{[45, 66, 53, 81, 63, 92, 75, 86].map((height, index) => (
					<div key={index} className="relative flex min-w-0 flex-1 items-end">
						<Skeleton
							style={{ height: `${height}%` }}
							className="min-h-3 w-full rounded-t-md rounded-b-none"
						/>
					</div>
				))}
			</div>
			<div className="mt-4 flex justify-between gap-3">
				{Array.from({ length: 6 }, (_, index) => (
					<Skeleton key={index} className="h-3 w-9" />
				))}
			</div>
		</section>
	)
}

function CalendarPanel() {
	return (
		<section
			data-loading-layout="calendar"
			className="bg-card min-w-0 rounded-xl border p-5 sm:p-6"
		>
			<PanelHeading />
			<div className="mt-8 flex items-center justify-between gap-2">
				<Skeleton className="size-8 rounded-lg" />
				<Skeleton className="h-4 w-24" />
				<Skeleton className="size-8 rounded-lg" />
			</div>
			<div className="mt-5 grid grid-cols-7 gap-2">
				{Array.from({ length: 42 }, (_, index) => (
					<Skeleton key={index} className="mx-auto h-7 w-full max-w-8 rounded-md" />
				))}
			</div>
			<div className="mt-7 space-y-4 border-t pt-5">
				{Array.from({ length: 3 }, (_, index) => (
					<div key={index} className="space-y-2">
						<Skeleton className="h-3 w-4/5" />
						<Skeleton className="h-3 w-1/2" />
					</div>
				))}
			</div>
		</section>
	)
}

function SummaryList({ count = 4 }: { count?: number }) {
	return (
		<section data-loading-layout="summary-list" className="bg-card min-w-0 rounded-xl border p-5">
			<PanelHeading />
			<div className="mt-5 divide-y">
				{Array.from({ length: count }, (_, index) => (
					<div key={index} className="flex items-center gap-3 py-4">
						<Skeleton className="size-9 shrink-0 rounded-lg" />
						<div className="min-w-0 flex-1 space-y-2">
							<Skeleton className="h-3 w-4/5" />
							<Skeleton className="h-3 w-1/2" />
						</div>
						<Skeleton className="h-4 w-14" />
					</div>
				))}
			</div>
		</section>
	)
}

function Register({ spec }: { spec: WorkspaceLoadingSpec }) {
	return (
		<div className="min-w-0 space-y-4">
			<Tabs count={spec.navTabs ?? 0} />
			<Metrics count={spec.metrics} />
			<Tabs count={spec.tabs} />
			<Filters count={spec.filters} />
			<TablePanel columns={spec.columns} />
		</div>
	)
}

/** Body-only families also replace inline loading states without repeating page chrome. */
export function WorkspaceSkeletonContent({ spec }: { spec: WorkspaceLoadingSpec }) {
	switch (spec.family) {
		case "dashboard":
			return (
				<div className="space-y-6">
					<Metrics count={spec.metrics} large />
					<div className="grid min-w-0 items-stretch gap-6 xl:grid-cols-3">
						<div className="min-w-0 xl:col-span-2">
							<ChartPanel tall />
						</div>
						<CalendarPanel />
					</div>
					<div className="grid min-w-0 gap-5 md:grid-cols-2 xl:grid-cols-4">
						{Array.from({ length: 4 }, (_, index) => (
							<SummaryList key={index} count={3} />
						))}
					</div>
				</div>
			)
		case "analytics":
			return (
				<div className="space-y-5">
					<Filters count={spec.filters} />
					<Metrics count={spec.metrics} />
					<Tabs count={spec.tabs} />
					<div className="grid min-w-0 gap-5 lg:grid-cols-3">
						{Array.from({ length: spec.cards ?? 3 }, (_, index) => (
							<SummaryList key={index} count={2} />
						))}
					</div>
					<div className="grid min-w-0 gap-5 xl:grid-cols-2">
						<ChartPanel />
						<ChartPanel />
					</div>
				</div>
			)
		case "catalog":
			return (
				<div
					data-loading-layout="module-catalog"
					className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-3"
				>
					{Array.from({ length: spec.cards ?? 6 }, (_, index) => (
						<div key={index} className="bg-card min-w-0 space-y-4 rounded-xl border p-6">
							<Skeleton className="size-11 rounded-xl" />
							<Skeleton className="h-5 w-40 max-w-full" />
							<Skeleton className="h-3 w-full" />
							<Skeleton className="h-3 w-4/5" />
							<Skeleton className="mt-5 h-4 w-20" />
						</div>
					))}
				</div>
			)
		case "source-links":
			return (
				<div data-loading-layout="source-links" className="grid min-w-0 gap-4 sm:grid-cols-2">
					{Array.from({ length: spec.cards ?? 2 }, (_, index) => (
						<div
							key={index}
							className="bg-card flex min-w-0 items-center gap-5 rounded-2xl border p-6"
						>
							<div className="min-w-0 flex-1 space-y-3">
								<Skeleton className="h-5 w-48 max-w-full" />
								<Skeleton className="h-3 w-full" />
							</div>
							<Skeleton className="size-5 shrink-0" />
						</div>
					))}
				</div>
			)
		case "receivables":
			return (
				<div className="min-w-0 space-y-5">
					<Metrics count={spec.metrics} />
					<Tabs count={spec.tabs} />
					<Filters count={spec.filters} />
					<div
						data-loading-layout="receivables-entry-forms"
						className="grid min-w-0 items-start gap-4 lg:grid-cols-3"
					>
						<FormPanel fields={8} columns />
						<FormPanel fields={5} />
						<FormPanel fields={5} />
					</div>
					<TablePanel columns={spec.columns} heading />
					<div className="grid min-w-0 gap-5 xl:grid-cols-2">
						<TablePanel columns={6} rows={4} heading />
						<TablePanel columns={6} rows={4} heading />
					</div>
					<TablePanel columns={3} rows={5} pagination={false} heading />
				</div>
			)
		case "ledger":
			return (
				<div className="min-w-0 space-y-5">
					<Metrics count={spec.metrics} />
					<Tabs count={spec.tabs} />
					<div className="bg-card rounded-xl border p-4">
						<Filters count={spec.filters} />
					</div>
					<TablePanel columns={spec.columns} rows={10} />
				</div>
			)
		case "statement":
			return (
				<div className="min-w-0 space-y-5">
					<Metrics count={spec.metrics} />
					<Filters count={spec.filters} />
					<div data-loading-layout="statement-runs">
						<TablePanel columns={spec.columns} heading />
					</div>
				</div>
			)
		case "treasury":
			return (
				<div className="min-w-0 space-y-5">
					<Metrics count={spec.metrics} />
					<Tabs count={spec.tabs} />
					<div
						data-loading-layout="treasury-dashboard"
						className="grid min-w-0 items-start gap-5 xl:grid-cols-2"
					>
						<TablePanel columns={4} rows={5} pagination={false} heading />
						<TablePanel columns={5} rows={5} pagination={false} heading />
					</div>
				</div>
			)
		case "reconciliation":
			return (
				<div className="min-w-0 space-y-5">
					<Metrics count={spec.metrics} />
					<section className="bg-card space-y-5 rounded-xl border p-5">
						<PanelHeading action />
						<Filters count={spec.filters} />
					</section>
					<Tabs count={spec.tabs} />
					<TablePanel columns={spec.columns} />
					<div
						data-loading-layout="reconciliation-sources"
						className="grid min-w-0 gap-5 xl:grid-cols-2"
					>
						<TablePanel columns={5} rows={4} pagination={false} heading />
						<TablePanel columns={5} rows={4} pagination={false} heading />
					</div>
				</div>
			)
		case "settings":
			return (
				<div className="min-w-0 space-y-5">
					<Metrics count={spec.metrics} />
					<Tabs count={spec.tabs} />
					{Array.from({ length: 2 }, (_, index) => (
						<div
							key={index}
							data-loading-layout="settings-form-register"
							className="grid min-w-0 items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]"
						>
							<FormPanel fields={index ? 4 : 6} />
							<div className="min-w-0 space-y-4">
								<Filters count={spec.filters} />
								<TablePanel columns={spec.columns} rows={5} />
							</div>
						</div>
					))}
				</div>
			)
		case "account":
			return (
				<div
					data-loading-layout="account-profile"
					className="grid min-w-0 auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-3"
				>
					<section className="bg-card min-w-0 rounded-xl border p-5 md:col-span-2">
						<PanelHeading />
						<div className="bg-muted/20 my-5 flex min-w-0 items-center gap-4 rounded-xl border p-5">
							<Skeleton className="size-16 shrink-0 rounded-full" />
							<div className="min-w-0 space-y-3">
								<Skeleton className="h-5 w-44 max-w-full" />
								<Skeleton className="h-4 w-52 max-w-full" />
								<Skeleton className="h-3 w-40 max-w-full" />
							</div>
						</div>
						<div className="grid gap-4 md:grid-cols-2">
							{Array.from({ length: 3 }, (_, index) => (
								<div
									key={index}
									className={index === 2 ? "min-w-0 space-y-2 md:col-span-2" : "min-w-0 space-y-2"}
								>
									<Skeleton className="h-3 w-24" />
									<Skeleton className="h-10 w-full rounded-lg" />
								</div>
							))}
						</div>
					</section>
					<section
						data-loading-layout="avatar-upload"
						className="bg-card min-w-0 space-y-5 rounded-xl border p-5"
					>
						<PanelHeading />
						<Skeleton className="mx-auto size-24 rounded-full" />
						<Skeleton className="h-20 w-full rounded-xl" />
						<Skeleton className="h-10 w-28 rounded-lg" />
					</section>
					<section className="bg-card min-w-0 space-y-5 rounded-xl border p-5">
						<PanelHeading />
						<Skeleton className="h-12 w-full rounded-lg" />
						<Skeleton className="h-10 w-28 rounded-lg" />
					</section>
					<section
						data-loading-layout="signature-pad"
						className="bg-card min-w-0 space-y-5 rounded-xl border p-5 md:col-span-2"
					>
						<PanelHeading />
						<Skeleton className="h-40 w-full rounded-xl" />
						<div className="flex flex-wrap gap-2">
							<Skeleton className="h-10 w-24 rounded-lg" />
							<Skeleton className="h-10 w-28 rounded-lg" />
						</div>
					</section>
					<FormPanel fields={3} />
				</div>
			)
		case "tax-return":
			return (
				<div className="min-w-0 space-y-5">
					<Metrics count={spec.metrics} />
					<div data-loading-layout="tax-return-generation">
						<Filters count={spec.filters} />
					</div>
					<TablePanel columns={spec.columns} heading />
				</div>
			)
		case "bir-returns":
			return (
				<div data-loading-layout="saved-tax-returns" className="min-w-0 space-y-5">
					{spec.metrics ? <Metrics count={spec.metrics} plain /> : null}
					<Filters count={spec.filters} />
					<TablePanel columns={spec.columns} />
				</div>
			)
		case "inventory":
			return (
				<div data-loading-layout="inventory-report" className="min-w-0 space-y-5">
					<Tabs count={2} />
					<div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
						<div className="w-48 max-w-full">
							<Filters count={1} />
						</div>
						<div className="flex flex-wrap gap-2">
							<Skeleton className="h-9 w-24 rounded-lg" />
							<Skeleton className="h-9 w-28 rounded-lg" />
							<Skeleton className="h-9 w-28 rounded-lg" />
						</div>
					</div>
					<Metrics count={spec.metrics} plain />
					<Tabs count={spec.tabs} />
					<Filters count={spec.filters} />
					<TablePanel columns={spec.columns} />
				</div>
			)
		case "approval":
			return (
				<div data-loading-layout="approval-workflow" className="min-w-0 space-y-5">
					<section className="bg-card min-w-0 space-y-5 rounded-xl border p-4">
						<Filters count={spec.filters} />
						<DataTableSkeleton
							columnCount={spec.columns}
							rowCount={3}
							showPagination={false}
							announce={false}
						/>
						<div className="flex gap-2">
							<Skeleton className="h-10 w-24 rounded-lg" />
							<Skeleton className="h-10 w-32 rounded-lg" />
						</div>
					</section>
					<TablePanel columns={5} rows={5} pagination={false} heading />
				</div>
			)
		case "compile-reports":
			return (
				<div data-loading-layout="report-compilation" className="min-w-0 space-y-5">
					<section className="bg-card space-y-4 rounded-xl border p-4">
						<Filters count={spec.filters} />
						<Metrics count={spec.metrics} />
					</section>
					<TablePanel columns={spec.columns} rows={8} pagination={false} heading />
					<TablePanel columns={5} rows={5} heading />
				</div>
			)
		case "information":
			return (
				<div data-loading-layout="information" className="max-w-4xl space-y-8">
					{Array.from({ length: spec.cards ?? 1 }, (_, index) => (
						<section key={index} className="space-y-3">
							<Skeleton className="h-5 w-52 max-w-full" />
							<Skeleton className="h-4 w-full" />
							<Skeleton className="h-4 w-11/12" />
							<Skeleton className="h-4 w-4/5" />
						</section>
					))}
				</div>
			)
		case "setup":
		case "register":
			return <Register spec={spec} />
	}
}

export function WorkspacePageSkeleton({
	pathname,
	contentOnly = false,
}: {
	pathname: string
	contentOnly?: boolean
}) {
	const spec = getWorkspaceLoadingSpec(pathname)
	if (spec.family === "setup" && !contentOnly) {
		return <SetupLoadingSkeleton variant={spec.setupVariant ?? "table"} />
	}
	return (
		<div
			role="status"
			aria-label={`Loading ${spec.title}`}
			aria-busy="true"
			data-loading-family={spec.family}
			className={
				contentOnly
					? "min-w-0"
					: "psms-module-page flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-6 lg:px-8"
			}
		>
			<span className="sr-only">Loading {spec.title}…</span>
			{contentOnly ? null : (
				<div
					aria-hidden="true"
					className="psms-page-header bg-card flex min-w-0 flex-col gap-5 rounded-2xl border p-5 sm:p-7 xl:flex-row xl:items-center xl:justify-between"
				>
					<div className="border-primary min-w-0 flex-1 space-y-2 border-l-[3px] pl-4">
						<Skeleton className="h-8 w-72 max-w-full" />
						<Skeleton className="h-4 w-[36rem] max-w-full" />
					</div>
					{spec.actions > 0 ? (
						<div className="flex shrink-0 flex-wrap gap-2">
							{Array.from({ length: spec.actions }, (_, index) => (
								<Skeleton key={index} className="h-10 w-28 rounded-lg" />
							))}
						</div>
					) : null}
				</div>
			)}
			<div
				aria-hidden="true"
				className={
					contentOnly
						? "min-w-0"
						: "psms-module-surface min-h-[calc(100vh-7.5rem)] min-w-0 flex-1 md:min-h-min"
				}
			>
				<WorkspaceSkeletonContent spec={spec} />
			</div>
		</div>
	)
}
