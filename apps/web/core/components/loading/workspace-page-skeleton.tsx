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

function InvoiceReviewSkeleton() {
	return (
		<div className="@container/review min-w-0">
			<div className="grid min-w-0 items-start gap-4 @min-[62rem]/review:grid-cols-[minmax(0,1fr)_clamp(17rem,27%,22rem)]">
				<section data-loading-layout="records" className="min-w-0 space-y-3">
					<div data-loading-layout="filters" className="flex items-center gap-2">
						<Skeleton className="h-9 min-w-0 flex-1" />
						<Skeleton className="h-9 w-24 shrink-0" />
					</div>
					<div className="bg-card overflow-x-auto rounded-lg border">
						<div className="min-w-[40rem] divide-y">
							{Array.from({ length: 8 }, (_, row) => (
								<div
									key={row}
									className="grid h-11 grid-cols-[1.1fr_1.5fr_1fr_1fr_0.8fr_1.25fr_auto] items-center gap-3 px-3"
								>
									<Skeleton className="h-3 w-3/4" />
									<Skeleton className="h-3 w-4/5" />
									<Skeleton className="h-3 w-2/3" />
									<Skeleton className="ml-auto h-3 w-3/4" />
									<Skeleton className="h-3 w-2/3" />
									<Skeleton className="h-3 w-3/4" />
									<Skeleton className="size-4" />
								</div>
							))}
						</div>
						<div className="flex items-center justify-between gap-3 border-t p-3">
							<Skeleton className="h-3 w-20" />
							<div className="flex gap-1.5">
								<Skeleton className="size-8" />
								<Skeleton className="size-8" />
							</div>
						</div>
					</div>
				</section>
				<div
					data-loading-layout="invoice-details"
					className="bg-card hidden rounded-lg border @min-[62rem]/review:block"
				>
					<div className="border-b p-4">
						<Skeleton className="h-4 w-28" />
					</div>
					<div className="space-y-4 p-4">
						<div className="space-y-2">
							<Skeleton className="h-6 w-40" />
							<Skeleton className="h-4 w-32" />
						</div>
						<div className="space-y-3 border-y py-4">
							{Array.from({ length: 4 }, (_, row) => (
								<div key={row} className="flex items-center justify-between gap-4">
									<Skeleton className="h-3 w-14" />
									<Skeleton className="h-3 w-20" />
								</div>
							))}
						</div>
						<Skeleton className="h-9 w-full" />
					</div>
				</div>
			</div>
		</div>
	)
}

/** Inline skeletons reuse the destination layout. */
function WorkspaceSkeletonContent({
	spec,
	contentOnly,
}: {
	spec: WorkspaceLoadingSpec
	contentOnly: boolean
}) {
	switch (spec.family) {
		case "invoice-review":
			return <InvoiceReviewSkeleton />
		case "dashboard":
			return (
				<div className="min-w-0 space-y-6">
					<PanelHeading action />
					<Metrics count={spec.metrics} large />
					<Metrics count={5} plain />
					<Filters count={spec.filters} />
					<TablePanel columns={spec.columns} pagination={false} heading />
				</div>
			)
		case "summary":
			return (
				<div className="min-w-0 space-y-5">
					{contentOnly ? null : <Filters count={spec.filters} />}
					<SummaryList count={spec.metrics} />
				</div>
			)
		case "export":
			return (
				<section
					data-loading-layout="export-options"
					className="bg-card space-y-4 rounded-xl border p-5"
				>
					<Skeleton className="h-5 w-36" />
					<Skeleton className="h-4 w-full" />
					<Skeleton className="h-4 w-3/4" />
					<div className="flex flex-wrap gap-2">
						<Skeleton className="h-9 w-48 rounded-lg" />
						<Skeleton className="h-9 w-44 rounded-lg" />
					</div>
				</section>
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
	const invoiceReview = spec.family === "invoice-review"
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
					className={
						invoiceReview
							? "psms-page-header flex min-w-0 flex-wrap items-center justify-between gap-3 border-b pb-4"
							: "psms-page-header flex min-w-0 flex-col gap-5 border-b pb-6 xl:flex-row xl:items-center xl:justify-between"
					}
				>
					<div className="min-w-0 flex-1 space-y-2">
						<Skeleton className={invoiceReview ? "h-7 w-28 max-w-full" : "h-8 w-72 max-w-full"} />
						{invoiceReview ? null : <Skeleton className="h-4 w-[36rem] max-w-full" />}
					</div>
					{spec.actions > 0 ? (
						<div className="flex shrink-0 flex-wrap gap-2">
							{Array.from({ length: spec.actions }, (_, index) => (
								<Skeleton
									key={index}
									className={invoiceReview ? "h-9 w-28" : "h-10 w-28 rounded-lg"}
								/>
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
				<WorkspaceSkeletonContent spec={spec} contentOnly={contentOnly} />
			</div>
		</div>
	)
}
