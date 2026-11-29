"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RecordTableViewport } from "@/core/components/ui/record-table-viewport"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import { useRealtimeRefresh } from "@/services/realtime/use-realtime-refresh"
import { getBirFormCatalogEntry } from "@/features/accounting-fmis/bir-form-catalog"
import {
	useBirReportsQuery,
	useFinalizeBirReportMutation,
	useGenerateBirReportMutation,
	useReviewBirReportMutation,
	useSetBirReportStatusMutation,
	type BirReport,
} from "@/features/bir-compliance/api/use-bir-compliance"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"
import { useValidatedBirSource } from "@/features/bir-compliance/api/use-validated-bir-source"
import {
	Bir2551QDeadlines,
	format2551QDate,
} from "@/features/bir-compliance/components/bir-2551q-deadlines"
import {
	create2551QPeriod,
	isSame2551QPeriod,
	latestCompleted2551QPeriod,
	parse2551QYear,
} from "@/features/bir-compliance/lib/2551q-period"
import {
	birFormFilingPeriod,
	hasInvalidDraftFields,
} from "@/features/bir-compliance/lib/form-draft"

import { useSetupProgress } from "../components/setup-onboarding-context"
import { TableSkeletonRows } from "../components/table-skeleton-rows"
import { Bir2551QFormModal } from "./2551q-form-modal"
import {
	createBlankBir2551QForm,
	formatMoney,
	validateBir2551QForm,
	type Bir2551QFormData,
} from "./2551q-model"
import {
	BIR_2551Q_OVERLAY_REVISION,
	BIR_2551Q_TEMPLATE_URL,
	buildFilledBir2551Q,
	loadBir2551QTemplate,
	pdf2551QBlobFromBytes,
} from "./2551q-pdf"

type Bir2551QRecord = {
	id: number
	branchId: number | null
	formNo: string
	data: Bir2551QFormData
	status: string
	reportRunId: number | null
	periodStart: string | null
	periodEnd: string | null
}

type BusinessTaxRegime = "loading" | "unconfigured" | "vat" | "non_vat"

function normalizeTaxRegime(value: unknown): BusinessTaxRegime {
	const normalized = String(value ?? "")
		.trim()
		.toLowerCase()
		.replace(/[ -]+/g, "_")
	if (normalized === "vat" || normalized === "vat_registered") return "vat"
	if (normalized === "non_vat" || normalized === "nonvat") return "non_vat"
	return "unconfigured"
}

function asBir2551QFormData(value: Record<string, unknown>): Bir2551QFormData {
	return { ...createBlankBir2551QForm(), ...value } as Bir2551QFormData
}

function quarterPeriod(
	data: Pick<Bir2551QFormData, "quarter" | "yearEndedYear" | "periodType" | "yearEndedMonth">
) {
	const { periodStart, periodEnd } = birFormFilingPeriod(data)
	return { periodStart, periodEnd }
}

export function Bir2551QWorkspace({ initialReportRunId }: { initialReportRunId?: number } = {}) {
	const { state: setupState } = useSetupProgress()
	const meta = getBirFormCatalogEntry("2551q")
	const reportsQuery = useBirReportsQuery({ reportType: "2551Q" })
	const generateReportMutation = useGenerateBirReportMutation()
	const reviewReportMutation = useReviewBirReportMutation()
	const finalizeReportMutation = useFinalizeBirReportMutation()
	const setReportStatusMutation = useSetBirReportStatusMutation()
	const lifecyclePending =
		reviewReportMutation.isPending ||
		finalizeReportMutation.isPending ||
		setReportStatusMutation.isPending
	const reportActionPending = useRef(false)
	const [reportActionError, setReportActionError] = useState<string | null>(null)
	const [generatedReport, setGeneratedReport] = useState<BirReport | null>(null)
	const reports = useMemo(() => {
		const current = (reportsQuery.data ?? []).filter(
			report => report.reportType === "2551Q" && report.companyId === setupState.companyId
		)
		if (
			generatedReport &&
			generatedReport.companyId === setupState.companyId &&
			!current.some(report => report.id === generatedReport.id)
		)
			return [generatedReport, ...current]
		return current
	}, [reportsQuery.data, generatedReport, setupState.companyId])
	const [selectedReportId, setSelectedReportId] = useState<number | null>(null)
	const [reportLinkError, setReportLinkError] = useState<string | null>(null)
	const handledReportLink = useRef<number | null>(null)
	const { persistDraft, prefillMutation, persistedRecords, recordsQuery, isSaving } =
		useBirFormWorkspace("2551Q", true)
	const [form, setForm] = useState(() => createBlankBir2551QForm())
	const [search, setSearch] = useState("")
	const [status, setStatus] = useState("all")
	const [open, setOpen] = useState(false)
	const [editingId, setEditingId] = useState<number | null>(null)
	const [reportRunId, setReportRunId] = useState<number | null>(null)
	const [generating, setGenerating] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [templatePreview, setTemplatePreview] = useState("")
	const [templateRetry, setTemplateRetry] = useState(0)
	const [preview, setPreview] = useState("")
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [templateLoadError, setTemplateLoadError] = useState<string | null>(null)
	const [taxRegime, setTaxRegime] = useState<BusinessTaxRegime>("loading")
	const [companyProfileError, setCompanyProfileError] = useState<string | null>(null)
	const [profileRetry, setProfileRetry] = useState(0)
	const preparationRequest = useRef(0)
	const reportGenerationPending = useRef(false)
	const modalCompany = useRef(setupState.companyId)
	const [initialPeriod] = useState(() => latestCompleted2551QPeriod())
	const [returnYear, setReturnYear] = useState(() => String(initialPeriod.year))
	const [returnQuarter, setReturnQuarter] = useState(initialPeriod.quarter)
	const [locality, setLocality] = useState("")
	const [preparationError, setPreparationError] = useState<string | null>(null)
	const parsedYear = parse2551QYear(returnYear)
	const selectedPeriod = parsedYear === null ? null : create2551QPeriod(parsedYear, returnQuarter)
	const records: Bir2551QRecord[] = useMemo(
		() =>
			persistedRecords.map(record => {
				let periodStart = record.periodStart
				let periodEnd = record.periodEnd
				const raw = record.formData
				if (
					periodStart === null &&
					periodEnd === null &&
					parse2551QYear(String(raw.yearEndedYear ?? "")) !== null &&
					["first", "second", "third", "fourth"].includes(String(raw.quarter)) &&
					["calendar", "fiscal"].includes(String(raw.periodType)) &&
					/^(0?[1-9]|1[0-2])$/.test(String(raw.yearEndedMonth ?? "")) &&
					(raw.periodType !== "calendar" || Number(raw.yearEndedMonth) === 12)
				) {
					try {
						;({ periodStart, periodEnd } = quarterPeriod(raw as Bir2551QFormData))
					} catch {
						/* Leave incomplete legacy periods for review. */
					}
				}
				return {
					id: record.id,
					branchId: record.branchId,
					formNo: record.formNumber,
					data: asBir2551QFormData(record.formData),
					status: record.status,
					reportRunId: record.reportRunId,
					periodStart,
					periodEnd,
				}
			}),
		[persistedRecords]
	)
	const availableReports = reports.filter(
		report =>
			report.status !== "voided" &&
			report.branchId === null &&
			selectedPeriod !== null &&
			isSame2551QPeriod(report.periodStart, report.periodEnd, selectedPeriod)
	)
	const selectedReport =
		availableReports.find(report => report.id === selectedReportId) ??
		(availableReports.length === 1 ? availableReports[0] : undefined)

	const editingRecord = editingId ? records.find(record => record.id === editingId) : undefined
	const isReadOnly =
		taxRegime !== "non_vat" ||
		Boolean(companyProfileError) ||
		Boolean(editingRecord && !["draft", "generated"].includes(editingRecord.status))
	const preparationRequired = reportRunId === null && editingId === null
	const deadlinePeriod =
		selectedPeriod && editingRecord?.periodStart && editingRecord.periodEnd
			? {
					...selectedPeriod,
					label: `${editingRecord.data.periodType === "fiscal" ? "FY " : ""}${editingRecord.data.yearEndedYear} · Q${["first", "second", "third", "fourth"].indexOf(editingRecord.data.quarter) + 1}`,
					periodStart: editingRecord.periodStart,
					periodEnd: editingRecord.periodEnd,
				}
			: selectedPeriod
	const sourceGuard = useValidatedBirSource(open ? reportRunId : null, "2551Q")
	const [realtimeRevision, setRealtimeRevision] = useState(0)
	useRealtimeRefresh(() => setRealtimeRevision(value => value + 1))

	useEffect(() => {
		if (modalCompany.current === setupState.companyId) return
		modalCompany.current = setupState.companyId
		preparationRequest.current += 1
		handledReportLink.current = null
		setOpen(false)
		setEditingId(null)
		setReportRunId(null)
		setSelectedReportId(null)
		setGeneratedReport(null)
		setReportActionError(null)
		setPreparationError(null)
		setReportLinkError(null)
		setForm(createBlankBir2551QForm())
		setPreview(templatePreview)
	}, [setupState.companyId, templatePreview])

	useEffect(() => {
		let active = true
		setCompanyProfileError(null)
		void fetch("/api/setup/module-records?module=company-profile", { cache: "no-store" })
			.then(async response => {
				if (!response.ok) throw new Error("Unable to load Company Profile.")
				return (await response.json()) as { records?: Array<{ businessTaxRegime?: unknown }> }
			})
			.then(payload => {
				if (active) setTaxRegime(normalizeTaxRegime(payload.records?.[0]?.businessTaxRegime))
			})
			.catch(error => {
				if (active) {
					setTaxRegime("loading")
					setCompanyProfileError(
						error instanceof Error ? error.message : "Unable to load Company Profile."
					)
				}
			})
		return () => {
			active = false
		}
	}, [realtimeRevision, setupState.companyId, profileRetry])

	useEffect(() => {
		let active = true
		const controller = new AbortController()
		let blankUrl = ""
		setTemplate(null)
		setTemplatePreview("")
		setPreview("")
		setPreviewError(null)
		setTemplateLoadError(null)
		void loadBir2551QTemplate(controller.signal)
			.then(bytes => {
				if (!active) return
				blankUrl = URL.createObjectURL(pdf2551QBlobFromBytes(new Uint8Array(bytes)))
				setTemplate(bytes)
				setTemplatePreview(blankUrl)
				setPreview(blankUrl)
			})
			.catch(error => {
				if (active)
					setTemplateLoadError(
						error instanceof Error
							? error.message
							: "Template load failed. Reload the PDF preview to try again."
					)
			})
		return () => {
			active = false
			controller.abort()
			if (blankUrl) URL.revokeObjectURL(blankUrl)
		}
	}, [templateRetry])

	useEffect(() => {
		if (!open || !template || !templatePreview) return
		if (!sourceGuard.ready || preparationRequired) {
			setPreview(templatePreview)
			return
		}
		let active = true
		let filledUrl = ""
		const timer = window.setTimeout(() => {
			void buildFilledBir2551Q(form, template)
				.then(bytes => {
					if (active) {
						filledUrl = URL.createObjectURL(pdf2551QBlobFromBytes(bytes))
						setPreview(filledUrl)
						setPreviewError(null)
					}
				})
				.catch(error => {
					if (active) {
						setPreview(templatePreview)
						setPreviewError(
							error instanceof Error
								? error.message
								: "Preview failed. Reload the PDF template and try again."
						)
					}
				})
		}, 180)
		return () => {
			active = false
			window.clearTimeout(timer)
			if (filledUrl) URL.revokeObjectURL(filledUrl)
		}
	}, [
		form,
		open,
		template,
		templatePreview,
		preparationRequired,
		BIR_2551Q_OVERLAY_REVISION,
		sourceGuard.ready,
	])

	function changeReturnPeriod(year: string, quarter: number) {
		if (editingId !== null || isSaving || generating) return
		preparationRequest.current += 1
		setSelectedReportId(null)
		setReturnYear(year)
		setReturnQuarter(quarter)
		setReportRunId(null)
		setPreparationError(null)
		setPreviewError(null)
		setPreview(templatePreview)
		setForm({
			...createBlankBir2551QForm(),
			periodType: "calendar",
			yearEndedMonth: "12",
			yearEndedYear: year,
			quarter: (["first", "second", "third", "fourth"] as const)[quarter - 1]!,
		})
	}

	function openCreate() {
		const period = latestCompleted2551QPeriod()
		preparationRequest.current += 1
		setSelectedReportId(null)
		setEditingId(null)
		setReportRunId(null)
		setPreparationError(null)
		setPreviewError(null)
		setReturnYear(String(period.year))
		setReturnQuarter(period.quarter)
		setForm({
			...createBlankBir2551QForm(),
			yearEndedYear: String(period.year),
			quarter: (["first", "second", "third", "fourth"] as const)[period.quarter - 1]!,
		})
		setPreview(templatePreview)
		setOpen(true)
	}

	async function changeReportStatus(
		report: BirReport,
		action: "review" | "finalize" | "submitted"
	) {
		const current = reports.find(item => item.id === report.id)
		const allowed =
			action === "review"
				? ["draft", "generated"]
				: action === "finalize"
					? ["reviewed"]
					: ["finalized"]
		if (
			!current ||
			current.companyId !== setupState.companyId ||
			current.branchId !== null ||
			!allowed.includes(current.status) ||
			reportActionsDisabled ||
			reportActionPending.current
		)
			return
		const request = ++preparationRequest.current
		reportActionPending.current = true
		setReportActionError(null)
		try {
			const updated =
				action === "review"
					? await reviewReportMutation.mutateAsync({ id: current.id })
					: action === "finalize"
						? await finalizeReportMutation.mutateAsync({ id: current.id })
						: await setReportStatusMutation.mutateAsync({ id: current.id, status: "submitted" })
			if (request !== preparationRequest.current) return
			if (
				updated.id !== current.id ||
				updated.companyId !== setupState.companyId ||
				updated.reportType !== "2551Q" ||
				updated.branchId !== null
			)
				throw new Error("The updated report does not match this company source.")
			setGeneratedReport(updated)
			toast.success(`BIR 2551Q #${updated.id} marked ${updated.status}.`)
		} catch (error) {
			if (request !== preparationRequest.current) return
			const message =
				error instanceof Error ? error.message : "Unable to update the selected 2551Q report."
			setReportActionError(message)
			toast.error(message)
		} finally {
			reportActionPending.current = false
		}
	}

	function createPaymentForm(report: BirReport) {
		const current = reports.find(item => item.id === report.id)
		if (
			!current ||
			current.companyId !== setupState.companyId ||
			current.branchId !== null ||
			!["finalized", "submitted"].includes(current.status) ||
			reportActionsDisabled ||
			reportActionPending.current
		)
			return
		window.location.assign(`/accounting/bir-forms/0605?reportRunId=${current.id}`)
	}

	async function generateSelectedPeriodReport() {
		if (
			!selectedPeriod ||
			selectedPeriod.isFuture ||
			!setupState.companyId ||
			taxRegime !== "non_vat" ||
			companyProfileError ||
			editingId !== null ||
			reportRunId !== null ||
			reportGenerationPending.current ||
			lifecyclePending ||
			generateReportMutation.isPending ||
			prefillMutation.isPending ||
			isSaving ||
			generating ||
			reportsQuery.isPending ||
			reportsQuery.isError ||
			recordsQuery.isPending ||
			recordsQuery.isError
		)
			return
		const request = ++preparationRequest.current
		reportGenerationPending.current = true
		setPreparationError(null)
		try {
			const report = await generateReportMutation.mutateAsync({
				reportType: "2551Q",
				periodStart: selectedPeriod.periodStart,
				periodEnd: selectedPeriod.periodEnd,
			})
			if (request !== preparationRequest.current) return
			if (
				report.companyId !== setupState.companyId ||
				report.reportType !== "2551Q" ||
				report.branchId !== null ||
				report.status === "voided" ||
				!isSame2551QPeriod(report.periodStart, report.periodEnd, selectedPeriod)
			)
				throw new Error("The generated report does not match this company's selected quarter.")
			// Keep the protected response available while the mutation refreshes report queries.
			setGeneratedReport(report)
			setSelectedReportId(report.id)
			toast.success(`BIR 2551Q #${report.id} is ready. Load the report to prepare the form.`)
		} catch (error) {
			if (request !== preparationRequest.current) return
			const message =
				error instanceof Error ? error.message : "Unable to generate the selected 2551Q report."
			setPreparationError(message)
			toast.error(message)
		} finally {
			reportGenerationPending.current = false
		}
	}

	async function loadSelectedReport() {
		const report =
			reportRunId !== null ? reports.find(item => item.id === reportRunId) : selectedReport
		if (
			!report ||
			report.status === "voided" ||
			report.branchId !== null ||
			companyProfileError ||
			lifecyclePending ||
			generateReportMutation.isPending ||
			prefillMutation.isPending ||
			isSaving ||
			generating ||
			recordsQuery.isError
		)
			return
		if (taxRegime !== "non_vat") {
			toast.error("Form 2551Q preparation requires a Non-VAT company registration.")
			return
		}
		const existing = records.find(
			record => record.reportRunId === report.id && record.status !== "voided"
		)
		if (existing && editingId !== existing.id) {
			editForm(existing)
			setSelectedReportId(report.id)
			return
		}
		if (existing && !["draft", "generated"].includes(existing.status)) return
		const request = ++preparationRequest.current
		setPreparationError(null)
		try {
			const result = await prefillMutation.mutateAsync({
				formType: "2551Q",
				reportRunId: report.id,
				periodStart: report.periodStart,
				periodEnd: report.periodEnd,
			})
			if (request !== preparationRequest.current) return
			if (!result.supported || !result.reportRun || result.reportRun.id !== report.id)
				throw new Error(result.reason ?? "The selected BIR report could not be loaded.")
			const sourceKeys = [
				"periodType",
				"yearEndedMonth",
				"yearEndedYear",
				"quarter",
				"scheduleRows",
			]
			const preserveDraft = reportRunId === report.id
			const data = asBir2551QFormData(
				preserveDraft
					? {
							...structuredClone(form),
							...Object.fromEntries(sourceKeys.map(key => [key, result.formData[key]])),
						}
					: result.formData
			)
			if (hasInvalidDraftFields(data, validateBir2551QForm(data)))
				toast.warning(
					"Review the highlighted automatically filled details before saving this draft.",
					{ position: "top-center" }
				)
			if (Number(result.reportRun.summary.sourceCount ?? 0) === 0)
				toast.warning(
					"This report contains no posted source records. Verify any nil-filing obligation before completing the return.",
					{ duration: 10000 }
				)
			setForm(data)
			setEditingId(existing?.id ?? null)
			setReportRunId(report.id)
			setSelectedReportId(report.id)
			setPreview(templatePreview)
		} catch (error) {
			if (request !== preparationRequest.current) return
			const message =
				error instanceof Error ? error.message : "Unable to load the selected 2551Q report."
			setPreparationError(message)
			toast.error(message)
		}
	}

	const editForm = useCallback(
		(record: Bir2551QRecord) => {
			preparationRequest.current += 1
			setForm(structuredClone(record.data))
			setEditingId(record.id)
			setReportRunId(record.reportRunId)
			setReturnYear(record.data.yearEndedYear)
			setReturnQuarter(
				Math.max(1, ["first", "second", "third", "fourth"].indexOf(record.data.quarter) + 1)
			)
			setPreparationError(null)
			setPreviewError(null)
			setPreview(templatePreview)
			setOpen(true)
		},
		[templatePreview]
	)

	const openReportSelection = useCallback(
		(report: BirReport) => {
			const existing = records.find(
				record => record.reportRunId === report.id && record.status !== "voided"
			)
			setSelectedReportId(report.id)
			setReportLinkError(null)
			if (existing) {
				editForm(existing)
				return
			}
			preparationRequest.current += 1
			const year = report.periodEnd.slice(0, 4)
			const quarter = Math.ceil(Number(report.periodStart.slice(5, 7)) / 3)
			setReturnYear(year)
			setReturnQuarter(quarter)
			setEditingId(null)
			setReportRunId(null)
			setPreparationError(null)
			setPreviewError(null)
			setForm({
				...createBlankBir2551QForm(),
				yearEndedYear: year,
				quarter: (["first", "second", "third", "fourth"] as const)[quarter - 1]!,
			})
			setPreview(templatePreview)
			setOpen(true)
		},
		[records, editForm, templatePreview]
	)

	useEffect(() => {
		if (
			!initialReportRunId ||
			handledReportLink.current === initialReportRunId ||
			reportsQuery.isPending ||
			reportsQuery.isError ||
			recordsQuery.isPending ||
			recordsQuery.isError
		)
			return
		handledReportLink.current = initialReportRunId
		const report = reports.find(item => item.id === initialReportRunId)
		if (!report || report.status === "voided" || report.branchId !== null) {
			setReportLinkError(
				"This 2551Q report is unavailable or is not a non-voided consolidated report for this company."
			)
			return
		}
		openReportSelection(report)
	}, [
		initialReportRunId,
		reports,
		reportsQuery.isPending,
		reportsQuery.isError,
		recordsQuery.isPending,
		recordsQuery.isError,
		openReportSelection,
	])

	async function save() {
		if (isSaving) return
		if (preparationRequired || prefillMutation.isPending) {
			toast.error("Load a generated BIR report before saving this form.")
			return
		}
		if (taxRegime !== "non_vat") {
			toast.error("Saved percentage-tax returns are read-only for this company registration.")
			return
		}
		if (hasInvalidDraftFields(form, validateBir2551QForm(form))) {
			toast.error("Correct the highlighted 2551Q fields before saving.", { position: "top-center" })
			return
		}
		if (editingId && !editingRecord) {
			toast.error("The saved form could not be found. Reload the records before editing.")
			return
		}
		if (editingRecord && !["draft", "generated"].includes(editingRecord.status)) {
			toast.error("Reviewed, finalized, filed, and voided returns are read-only.")
			return
		}
		const data = structuredClone(form)
		let period: ReturnType<typeof quarterPeriod>
		try {
			period = quarterPeriod(form)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Enter a valid filing period.")
			return
		}
		const quarter = ["first", "second", "third", "fourth"].indexOf(form.quarter) + 1
		const formNo = editingRecord
			? editingRecord.formNo
			: `BIR-2551Q-${form.yearEndedYear}-Q${quarter}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
		const saved = await persistDraft({
			id: editingRecord?.id,
			branchId: editingRecord?.branchId ?? undefined,
			reportRunId: reportRunId ?? undefined,
			formNumber: formNo,
			filingYear: Number(form.yearEndedYear),
			...period,
			formData: data as unknown as { [key: string]: unknown },
			templatePath: BIR_2551Q_TEMPLATE_URL,
			status: editingRecord?.status === "generated" ? "generated" : "draft",
		})
		if (!saved) return
		setEditingId(saved.id)
		toast.success(editingRecord ? "BIR Form 2551Q draft updated." : "BIR Form 2551Q draft saved.")
		setOpen(false)
	}

	async function download() {
		if (preparationRequired || prefillMutation.isPending) {
			toast.error("Load a generated BIR report before downloading this form.")
			return
		}
		if (Object.keys(validateBir2551QForm(form)).length) {
			toast.error("Correct the highlighted 2551Q fields before downloading.", {
				position: "top-center",
			})
			return
		}
		setGenerating(true)
		try {
			if (!(await sourceGuard.verify())) return
			const bytes = await buildFilledBir2551Q(form, template ?? undefined)
			const url = URL.createObjectURL(pdf2551QBlobFromBytes(bytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-2551q-${form.taxpayerTin}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 2551Q downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 2551Q.")
		} finally {
			setGenerating(false)
		}
	}

	const filtered = reports.filter(report => {
		if (status !== "all" && report.status !== status) return false
		const needle = search.trim().toLowerCase()
		return (
			!needle ||
			`BIR 2551Q #${report.id} ${report.periodStart} ${report.periodEnd} ${report.status}`
				.toLowerCase()
				.includes(needle)
		)
	})

	const isEligible = taxRegime === "non_vat" && !companyProfileError
	const reportActionsDisabled =
		!isEligible ||
		lifecyclePending ||
		generateReportMutation.isPending ||
		prefillMutation.isPending ||
		isSaving ||
		generating ||
		reportsQuery.isPending ||
		reportsQuery.isError ||
		recordsQuery.isPending ||
		recordsQuery.isError
	const setupRequired = taxRegime === "unconfigured"

	const preparationControls = open ? (
		<div className="space-y-4">
			<section aria-label="2551Q return period" className="space-y-3 rounded-xl border p-4 sm:p-5">
				<h2 className="font-semibold">Return period</h2>
				{editingRecord ? (
					<div className="space-y-2">
						<p className="font-medium">{deadlinePeriod?.label ?? "Saved return"}</p>
						<p>
							{editingRecord.periodStart && editingRecord.periodEnd
								? `${format2551QDate(editingRecord.periodStart)} – ${format2551QDate(editingRecord.periodEnd)}`
								: "Period needs review"}
						</p>
						<p className="text-muted-foreground text-sm">
							This saved form keeps its report period. Create a new form to choose another quarter.
						</p>
					</div>
				) : (
					<>
						<div className="grid items-end gap-3 sm:grid-cols-2">
							<div className="space-y-1.5">
								<Label htmlFor="percentage-return-year">Year</Label>
								<Input
									id="percentage-return-year"
									inputMode="numeric"
									maxLength={4}
									value={returnYear}
									aria-invalid={parsedYear === null}
									aria-describedby={parsedYear === null ? "percentage-year-error" : undefined}
									disabled={
										Boolean(editingId) ||
										lifecyclePending ||
										generateReportMutation.isPending ||
										prefillMutation.isPending ||
										isSaving ||
										generating
									}
									onChange={event => {
										changeReturnPeriod(event.target.value, returnQuarter)
									}}
								/>
							</div>
							<div className="space-y-1.5">
								<Label htmlFor="percentage-return-quarter">Quarter</Label>
								<Select
									value={String(returnQuarter)}
									onValueChange={value => {
										if (!value) return
										changeReturnPeriod(returnYear, Number(value))
									}}
									disabled={
										Boolean(editingId) ||
										lifecyclePending ||
										generateReportMutation.isPending ||
										prefillMutation.isPending ||
										isSaving ||
										generating
									}
								>
									<SelectTrigger
										id="percentage-return-quarter"
										className="w-full"
										aria-label="2551Q return quarter"
									>
										<SelectValue>
											{
												[
													"Q1 — January to March",
													"Q2 — April to June",
													"Q3 — July to September",
													"Q4 — October to December",
												][returnQuarter - 1]
											}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{[
											"Q1 — January to March",
											"Q2 — April to June",
											"Q3 — July to September",
											"Q4 — October to December",
										].map((label, index) => (
											<SelectItem key={index} value={String(index + 1)}>
												{label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<Button
								variant="outline"
								disabled={
									Boolean(editingId) ||
									lifecyclePending ||
									generateReportMutation.isPending ||
									prefillMutation.isPending ||
									isSaving ||
									generating
								}
								onClick={() => {
									const period = latestCompleted2551QPeriod()
									changeReturnPeriod(String(period.year), period.quarter)
								}}
							>
								Latest completed quarter
							</Button>
						</div>
						{selectedPeriod ? (
							<p className="text-muted-foreground text-sm">
								{format2551QDate(selectedPeriod.periodStart)} –{" "}
								{format2551QDate(selectedPeriod.periodEnd)}. This period is used for the deadline,
								source books, and this form.
							</p>
						) : (
							<p id="percentage-year-error" role="alert" className="text-destructive text-sm">
								Enter a four-digit year between 1900 and 9999.
							</p>
						)}
						{selectedPeriod?.isInProgress && (
							<p
								role="status"
								className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-100"
							>
								This quarter is still in progress. You can prepare a working draft; refresh it after
								quarter-end before completing your return.
							</p>
						)}
						{selectedPeriod?.isFuture && (
							<p role="status" className="text-muted-foreground text-sm">
								This quarter has not started. You can check its scheduled deadline; draft creation
								becomes available when the quarter starts.
							</p>
						)}
						<p className="text-muted-foreground text-sm">
							Changing the period clears the unsaved form. Load its BIR report again before saving.
						</p>
					</>
				)}
			</section>
			<Bir2551QDeadlines
				period={deadlinePeriod}
				revision={realtimeRevision}
				fiscalYearEndMonth={form.periodType === "fiscal" ? Number(form.yearEndedMonth) : 12}
				locality={locality}
				onLocalityChange={setLocality}
			/>

			<section aria-label="Source BIR report" className="space-y-3 rounded-xl border p-4">
				<h2 className="font-semibold">Source BIR report</h2>
				<p className="text-muted-foreground text-sm">
					Generate a consolidated report from posted source records for this quarter, or choose an
					existing report. Load it separately to fill the form for review.
				</p>
				{!editingRecord && (
					<>
						{availableReports.length ? (
							<div className="space-y-1.5">
								<Label htmlFor="percentage-source-report">Generated report</Label>
								<Select
									value={selectedReport ? String(selectedReport.id) : ""}
									onValueChange={value => {
										if (!value) return
										changeReturnPeriod(returnYear, returnQuarter)
										setSelectedReportId(Number(value))
									}}
									disabled={
										lifecyclePending ||
										generateReportMutation.isPending ||
										prefillMutation.isPending ||
										isSaving ||
										generating
									}
								>
									<SelectTrigger
										id="percentage-source-report"
										className="w-full"
										aria-label="2551Q source BIR report"
									>
										<SelectValue placeholder="Choose a generated report">
											{selectedReport
												? `BIR 2551Q #${selectedReport.id} · ${selectedReport.status}`
												: "Choose a generated report"}
										</SelectValue>
									</SelectTrigger>
									<SelectContent>
										{availableReports.map(report => (
											<SelectItem key={report.id} value={String(report.id)}>
												BIR 2551Q #{report.id} · {report.status}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						) : (
							<p role="status" className="text-sm">
								{reportsQuery.isPending
									? "Loading generated BIR reports…"
									: "No consolidated 2551Q report has been generated for this quarter. Use Generate report below."}
							</p>
						)}
					</>
				)}
				{reportRunId !== null && (
					<p className="text-sm font-medium">Linked to BIR 2551Q #{reportRunId}.</p>
				)}
				<div className="flex flex-wrap items-center gap-3">
					{(!editingRecord || editingRecord.reportRunId) && !isReadOnly && (
						<Button
							type="button"
							onClick={() => void loadSelectedReport()}
							disabled={
								(!selectedReport && reportRunId === null) ||
								lifecyclePending ||
								generateReportMutation.isPending ||
								prefillMutation.isPending ||
								isSaving ||
								generating ||
								!isEligible ||
								recordsQuery.isError ||
								reportsQuery.isError
							}
						>
							{prefillMutation.isPending
								? "Loading BIR report…"
								: reportRunId
									? "Reload linked BIR report"
									: "Load BIR report"}
						</Button>
					)}
					{!editingRecord && reportRunId === null && !isReadOnly && (
						<Button
							type="button"
							variant="outline"
							onClick={() => void generateSelectedPeriodReport()}
							disabled={
								!selectedPeriod ||
								selectedPeriod.isFuture ||
								!setupState.companyId ||
								lifecyclePending ||
								generateReportMutation.isPending ||
								prefillMutation.isPending ||
								isSaving ||
								generating ||
								!isEligible ||
								reportsQuery.isPending ||
								reportsQuery.isError ||
								recordsQuery.isPending ||
								recordsQuery.isError
							}
						>
							{generateReportMutation.isPending ? "Generating report…" : "Generate report"}
						</Button>
					)}
				</div>
				{preparationRequired && (
					<p className="text-muted-foreground text-sm">
						Choose the quarter and load its generated report before saving or downloading the form.
					</p>
				)}
			</section>

			{preparationError && (
				<div
					role="alert"
					className="border-destructive text-destructive space-y-2 rounded-lg border p-4 text-sm"
				>
					<p>{preparationError}</p>
					<div className="flex flex-wrap gap-3">
						<a href="/accounting/tax-configuration" className="underline underline-offset-2">
							Review Tax Configuration
						</a>
						<a href="/accounting/company-profile" className="underline underline-offset-2">
							Review Company Profile
						</a>
					</div>
				</div>
			)}
		</div>
	) : undefined

	return (
		<PsmsModulePage
			title={meta.title}
			description="Generate quarterly percentage-tax source reports and prepare their linked filing forms."
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby Computerized Accounting System", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: meta.formNo },
			]}
			headerChildren={
				<Button
					type="button"
					onClick={openCreate}
					disabled={
						recordsQuery.isPending ||
						recordsQuery.isError ||
						lifecyclePending ||
						generateReportMutation.isPending ||
						prefillMutation.isPending ||
						isSaving ||
						!isEligible
					}
				>
					Create BIR Form 2551Q
				</Button>
			}
		>
			<div className="space-y-4">
				{reportLinkError && (
					<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
						{reportLinkError} Choose an available report below or create a form for another quarter.
					</div>
				)}
				<div className="bg-muted/25 rounded-lg border p-4 text-sm">
					Generated 2551Q source reports appear below. Each form keeps the same report ID, period,
					and computed tax. Create a form to generate a report for a selected quarter.
				</div>
				{reportActionError && (
					<div role="alert" className="text-destructive rounded-lg border p-4 text-sm">
						{reportActionError}
					</div>
				)}
				{reportsQuery.isError && (
					<div
						role="alert"
						className="text-destructive flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm"
					>
						<p>Unable to load generated 2551Q reports.</p>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => void reportsQuery.refetch()}
						>
							Retry source reports
						</Button>
					</div>
				)}
				{companyProfileError && (
					<div
						role="alert"
						className="border-destructive text-destructive flex flex-wrap items-center gap-3 rounded-lg border p-4 text-sm"
					>
						<p>{companyProfileError} Existing returns remain available below.</p>
						<Button variant="outline" size="sm" onClick={() => setProfileRetry(value => value + 1)}>
							Retry Company Profile
						</Button>
					</div>
				)}
				{taxRegime !== "loading" && !isEligible && (
					<div
						role="status"
						className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"
					>
						<strong>
							{setupRequired
								? "Business tax registration is not configured."
								: "2551Q is unavailable for this company."}
						</strong>{" "}
						{setupRequired
							? "Configure the company as Non-VAT to prepare a quarterly percentage-tax return."
							: "This company is VAT registered. Use BIR Form 2550Q for its quarterly VAT return."}{" "}
						Saved returns remain available below for reference; automatic preparation and editing
						are disabled.{" "}
						<a
							className="underline underline-offset-2"
							href={setupRequired ? "/accounting/company-profile" : "/accounting/bir-forms/2550q"}
						>
							{setupRequired ? "Open Company Profile" : "Open 2550Q"}
						</a>
					</div>
				)}
				<details className="rounded-xl border p-4 text-sm sm:p-5">
					<summary className="cursor-pointer font-semibold">
						How to prepare and use Form 2551Q
					</summary>
					<ol className="mt-3 list-decimal space-y-2 pl-5">
						<li>
							Click Create BIR Form 2551Q, then choose the year and quarter inside the modal. Check
							the filing deadline for eBIRForms or eFPS.
						</li>
						<li>
							In{" "}
							<a href="/accounting/company-profile" className="underline">
								Company Profile
							</a>
							, confirm Non-VAT registration, Form 2551Q, and its actual filing start date. In{" "}
							<a href="/accounting/tax-configuration" className="underline">
								Tax Configuration
							</a>
							, the Non-VAT code classifies invoices and keeps a 0% invoice tax rate. You do not
							need a separate code for each quarter. Its setup date does not determine historical
							return eligibility.
						</li>
						<li>
							Inside the Create modal, click Generate report for the selected quarter, or choose an
							existing report. Then click Load BIR report. Its taxpayer details and supported PT010
							calculation fill the form from posted source records.
						</li>
						<li>
							Review the form, credits, prior payments, penalties, and signatory details. Save the
							draft. If the posted sources change, start a new form for the quarter and generate a
							current source report before preparing the return again.
						</li>
						<li>
							Use the report row to Review and Finalize the source. Create payment form opens a
							linked 0605 draft for eligible finalized reports. Mark Submitted only after actual
							filing. Saving, finalizing, or downloading does not file the return or pay the tax.
						</li>
					</ol>
				</details>
				{recordsQuery.isError ? (
					<div
						role="alert"
						className="border-destructive text-destructive rounded-lg border p-4 text-sm"
					>
						Unable to load saved percentage-tax returns.{" "}
						<Button variant="outline" size="sm" onClick={() => void recordsQuery.refetch()}>
							Retry
						</Button>
					</div>
				) : null}

				<div className="space-y-3">
					<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
						<div className="space-y-1.5">
							<Label htmlFor="percentage-search">Search</Label>
							<Input
								id="percentage-search"
								value={search}
								onChange={event => setSearch(event.target.value)}
								placeholder="Search 2551Q records"
							/>
						</div>
						<div className="space-y-1.5">
							<Label>Status</Label>
							<Select value={status} onValueChange={value => setStatus(value as typeof status)}>
								<SelectTrigger aria-label="Filter by status">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">All statuses</SelectItem>
									<SelectItem value="draft">Draft</SelectItem>
									<SelectItem value="generated">Generated</SelectItem>
									<SelectItem value="reviewed">Reviewed</SelectItem>
									<SelectItem value="finalized">Finalized</SelectItem>
									<SelectItem value="submitted">Filed</SelectItem>
									<SelectItem value="voided">Voided</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>
				</div>

				<Card className="gap-0 overflow-hidden rounded-lg py-0 shadow-none">
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										{[
											"BIR report",
											"Return period",
											"Report status",
											"Sources",
											"Computed tax",
											"Action",
										].map(label => (
											<th key={label} className="px-4 py-3 font-medium">
												{label}
											</th>
										))}
									</tr>
								</thead>
								<tbody>
									{reportsQuery.isPending ? (
										<TableSkeletonRows columnCount={6} />
									) : !reportsQuery.isError && filtered.length === 0 ? (
										<tr>
											<td colSpan={6} className="text-muted-foreground p-5">
												No generated 2551Q reports match these filters. Create a form to generate a
												report for the selected quarter.
											</td>
										</tr>
									) : null}
									{filtered.map(report => (
										<tr key={report.id} className="border-b last:border-b-0">
											<td className="px-4 py-3 font-medium">BIR 2551Q #{report.id}</td>
											<td className="px-4 py-3">
												{format2551QDate(report.periodStart)} – {format2551QDate(report.periodEnd)}
											</td>
											<td className="px-4 py-3">
												<Badge
													variant={
														["finalized", "submitted"].includes(report.status)
															? "default"
															: "outline"
													}
												>
													{report.status}
												</Badge>
											</td>
											<td className="px-4 py-3 tabular-nums">
												{String(report.summary.sourceCount ?? "—")}
											</td>
											<td className="px-4 py-3 text-right tabular-nums">
												{report.summary.percentageTaxDue === undefined
													? "—"
													: formatMoney(Number(report.summary.percentageTaxDue))}
											</td>
											<td className="px-4 py-3">
												<RowActionsMenu label={`Actions for BIR 2551Q #${report.id}`}>
													<Button
														type="button"
														variant="outline"
														onClick={() => openReportSelection(report)}
														disabled={
															report.status === "voided" ||
															report.branchId !== null ||
															recordsQuery.isPending ||
															recordsQuery.isError ||
															lifecyclePending ||
															generateReportMutation.isPending ||
															prefillMutation.isPending ||
															isSaving
														}
													>
														Open form
													</Button>
													{report.branchId === null && isEligible && (
														<div className="mt-2 flex flex-wrap gap-2">
															{["draft", "generated"].includes(report.status) && (
																<Button
																	type="button"
																	variant="outline"
																	size="sm"
																	disabled={reportActionsDisabled}
																	onClick={() => void changeReportStatus(report, "review")}
																>
																	Review
																</Button>
															)}
															{report.status === "reviewed" && (
																<Button
																	type="button"
																	variant="outline"
																	size="sm"
																	disabled={reportActionsDisabled}
																	onClick={() => void changeReportStatus(report, "finalize")}
																>
																	Finalize
																</Button>
															)}
															{report.status === "finalized" && (
																<Button
																	type="button"
																	variant="outline"
																	size="sm"
																	disabled={reportActionsDisabled}
																	onClick={() => void changeReportStatus(report, "submitted")}
																>
																	Mark Submitted
																</Button>
															)}
															{["finalized", "submitted"].includes(report.status) && (
																<Button
																	type="button"
																	variant="outline"
																	size="sm"
																	disabled={reportActionsDisabled}
																	onClick={() => createPaymentForm(report)}
																>
																	Create payment form
																</Button>
															)}
														</div>
													)}
												</RowActionsMenu>
												{report.branchId !== null && (
													<p className="text-muted-foreground mt-1 text-xs">
														A consolidated company report is required.
													</p>
												)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>
			</div>

			<Bir2551QFormModal
				open={open}
				editing={Boolean(editingId)}
				form={form}
				onFormChange={setForm}
				onOpenChange={nextOpen => {
					if (!nextOpen) preparationRequest.current += 1
					setOpen(nextOpen)
				}}
				onSave={save}
				onDownload={download}
				isGenerating={generating}
				isSaving={isSaving}
				isPreparing={
					lifecyclePending || generateReportMutation.isPending || prefillMutation.isPending
				}
				preparationControls={preparationControls}
				preparationRequired={preparationRequired}
				onRetryPreview={() => setTemplateRetry(value => value + 1)}
				blankPreviewSource={templatePreview}
				sourceGenerated={Boolean(reportRunId)}
				readOnly={
					!isEligible ||
					Boolean(editingRecord && !["draft", "generated"].includes(editingRecord.status))
				}
				previewSource={preview}
				downloadDisabled={!sourceGuard.ready || preparationRequired || !template}
				previewError={sourceGuard.reason ?? templateLoadError ?? previewError}
			/>
		</PsmsModulePage>
	)
}
