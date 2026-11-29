"use client"

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Delete02Icon, Edit, Eye, TaskDone01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Card, CardContent } from "@/core/components/ui/card"
import { DropdownMenuItem, DropdownMenuSeparator } from "@/core/components/ui/dropdown-menu"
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
import { getApiErrorMessage } from "@/core/lib/api-error"
import {
	getBirFormCatalogEntry,
	type BirFormSlug,
} from "@/features/accounting-fmis/bir-form-catalog"
import { useApSupplierInvoicesQuery } from "@/features/accounts-payable/api/use-accounts-payable-ap"
import {
	use0619EPreviewQuery,
	use1601EQPreviewQuery,
	use1604EPreviewQuery,
	useBirFormsQuery,
	useDeleteBirFormMutation,
	useSetBirFormStatusMutation,
} from "@/features/bir-compliance/api/use-bir-compliance"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"
import {
	birFormFilingPeriod,
	hasInvalidDraftFields,
} from "@/features/bir-compliance/lib/form-draft"

import { TableSkeletonRows } from "../components/table-skeleton-rows"
import { Bir0605FormModal } from "./0605-form-modal"
import {
	calculateTotalAmount,
	createBlankBir0605Form,
	formatMoney,
	validateBir0605Form,
	yearEndedLabel,
	type Bir0605FormData,
} from "./0605-model"
import {
	BIR_0605_TEMPLATE_URL,
	buildFilledBir0605,
	pdfBlobFromBytes,
	pdfDataUrlFromBytes,
} from "./0605-pdf"
import { Bir0619EFormModal } from "./0619-e-form-modal"
import {
	applyPreviewAmounts,
	calculateTotalRemittance,
	createBlankBir0619EForm,
	formatMoney as format0619EMoney,
	monthOfLabel,
	previewInputFromMonthOf,
	validateBir0619EForm,
	type Bir0619EFormData,
} from "./0619-e-model"
import { Bir0619EMonthlyTracker } from "./0619-e-monthly-tracker"
import { Bir0619ENoticeCard } from "./0619-e-notice-card"
import {
	BIR_0619_E_TEMPLATE_URL,
	buildFilledBir0619E,
	pdfBlobFromBytes as pdf0619EBlobFromBytes,
	pdfDataUrlFromBytes as pdf0619EDataUrlFromBytes,
} from "./0619-e-pdf"
import { Bir0619FFormModal } from "./0619-f-form-modal"
import {
	calculateTotalRemittance as calculate0619FTotalRemittance,
	createBlankBir0619FForm,
	formatMoney as format0619FMoney,
	monthOfLabel as month0619FLabel,
	validateBir0619FForm,
	type Bir0619FFormData,
} from "./0619-f-model"
import {
	BIR_0619_F_TEMPLATE_URL,
	buildFilledBir0619F,
	pdfBlobFromBytes as pdf0619FBlobFromBytes,
	pdfDataUrlFromBytes as pdf0619FDataUrlFromBytes,
} from "./0619-f-pdf"
import { Bir1601CFormModal } from "./1601-c-form-modal"
import {
	calculateTotalAmountDue as calculate1601CTotalAmountDue,
	createBlankBir1601CForm,
	formatMoney as format1601CMoney,
	monthLabel as month1601CLabel,
	validateBir1601CForm,
	type Bir1601CFormData,
} from "./1601-c-model"
import {
	BIR_1601_C_TEMPLATE_URL,
	buildFilledBir1601C,
	pdfBlobFromBytes as pdf1601CBlobFromBytes,
	pdfDataUrlFromBytes as pdf1601CDataUrlFromBytes,
} from "./1601-c-pdf"
import { Bir1601EQFormModal } from "./1601-eq-form-modal"
import {
	applyPreviewAmounts1601EQ,
	calculateTotalAmountDue as calculate1601EQTotalAmountDue,
	createBlankBir1601EQForm,
	formatMoney as format1601EQMoney,
	previewInputFromQuarter,
	quarterLabel as quarter1601EQLabel,
	validateBir1601EQForm,
	type Bir1601EQFormData,
} from "./1601-eq-model"
import { Bir1601EQNoticeCard } from "./1601-eq-notice-card"
import {
	BIR_1601_EQ_TEMPLATE_URL,
	buildFilledBir1601EQ,
	pdfBlobFromBytes as pdf1601EQBlobFromBytes,
} from "./1601-eq-pdf"
import { Bir1601EQQuarterlyTracker } from "./1601-eq-quarterly-tracker"
import { Bir1601FQFormModal } from "./1601-fq-form-modal"
import {
	calculateTotalAmountDue,
	createBlankBir1601FQForm,
	formatMoney as format1601FQMoney,
	quarterLabel,
	validateBir1601FQForm,
	type Bir1601FQFormData,
} from "./1601-fq-model"
import {
	BIR_1601_FQ_TEMPLATE_URL,
	buildFilledBir1601FQ,
	pdfBlobFromBytes as pdf1601FQBlobFromBytes,
	pdfDataUrlFromBytes as pdf1601FQDataUrlFromBytes,
} from "./1601-fq-pdf"
import { Bir1604CFormModal } from "./1604-c-form-modal"
import {
	calculateTotalAmountRemitted as calculate1604CTotalAmountRemitted,
	createBlankBir1604CForm,
	formatMoney as format1604CMoney,
	validateBir1604CForm,
	yearLabel as year1604CLabel,
	type Bir1604CFormData,
} from "./1604-c-model"
import {
	BIR_1604_C_TEMPLATE_URL,
	buildFilledBir1604C,
	pdfBlobFromBytes as pdf1604CBlobFromBytes,
	pdfDataUrlFromBytes as pdf1604CDataUrlFromBytes,
} from "./1604-c-pdf"
import { Bir1604EAnnualTracker } from "./1604-e-annual-tracker"
import { Bir1604EFormModal } from "./1604-e-form-modal"
import {
	applyPreviewRemittances1604E,
	calculateGrandRemittanceTotal as calculate1604EGrandRemittanceTotal,
	createBlankBir1604EForm,
	formatMoney as format1604EMoney,
	validateBir1604EForm,
	yearLabel as year1604ELabel,
	type Bir1604EFormData,
} from "./1604-e-model"
import { Bir1604ENoticeCard } from "./1604-e-notice-card"
import {
	BIR_1604_E_TEMPLATE_URL,
	buildFilledBir1604E,
	pdfBlobFromBytes as pdf1604EBlobFromBytes,
	pdfDataUrlFromBytes as pdf1604EDataUrlFromBytes,
} from "./1604-e-pdf"
import { Bir1604FFormModal } from "./1604-f-form-modal"
import {
	calculateGrandRemittanceTotal as calculate1604FGrandRemittanceTotal,
	createBlankBir1604FForm,
	formatMoney as format1604FMoney,
	validateBir1604FForm,
	yearLabel as year1604FLabel,
	type Bir1604FFormData,
} from "./1604-f-model"
import {
	BIR_1604_F_TEMPLATE_URL,
	buildFilledBir1604F,
	pdfBlobFromBytes as pdf1604FBlobFromBytes,
	pdfDataUrlFromBytes as pdf1604FDataUrlFromBytes,
} from "./1604-f-pdf"
import { Bir1700FormModal } from "./1700-form-modal"
import {
	calculateAggregatePayable as calculate1700AggregatePayable,
	createBlankBir1700Form,
	formatWhole as format1700Amount,
	validateBir1700Form,
	yearLabel as year1700Label,
	type Bir1700FormData,
} from "./1700-model"
import {
	BIR_1700_TEMPLATE_URL,
	buildFilledBir1700,
	pdfBlobFromBytes as pdf1700BlobFromBytes,
	pdfDataUrlFromBytes as pdf1700DataUrlFromBytes,
} from "./1700-pdf"
import { Bir1701FormModal } from "./1701-form-modal"
import {
	calculateAggregatePayable as calculate1701AggregatePayable,
	createBlankBir1701Form,
	formatWhole as format1701Amount,
	validateBir1701Form,
	type Bir1701FormData,
} from "./1701-model"
import { Bir1701MsFormModal } from "./1701-ms-form-modal"
import {
	calculateAggregatePayable as calculate1701MsAggregatePayable,
	createBlankBir1701MsForm,
	formatWhole as format1701MsAmount,
	validateBir1701MsForm,
	type Bir1701MsFormData,
} from "./1701-ms-model"
import {
	BIR_1701_MS_TEMPLATE_URL,
	buildFilledBir1701Ms,
	pdf1701MsBlobFromBytes,
	pdf1701MsDataUrlFromBytes,
} from "./1701-ms-pdf"
import {
	BIR_1701_TEMPLATE_URL,
	buildFilledBir1701,
	pdfBlobFromBytes as pdf1701BlobFromBytes,
	pdfDataUrlFromBytes as pdf1701DataUrlFromBytes,
} from "./1701-pdf"
import { useBir1701Prefill } from "./1701-prefill"
import { Bir1701AFormModal } from "./1701a-form-modal"
import {
	calculateAggregatePayable as calculate1701AAggregatePayable,
	createBlankBir1701AForm,
	formatWhole as format1701AAmount,
	validateBir1701AForm,
	type Bir1701AFormData,
} from "./1701a-model"
import {
	BIR_1701A_TEMPLATE_URL,
	buildFilledBir1701A,
	pdfBlobFromBytes as pdf1701ABlobFromBytes,
	pdfDataUrlFromBytes as pdf1701ADataUrlFromBytes,
} from "./1701a-pdf"
import { Bir1701QFormModal } from "./1701q-form-modal"
import {
	calculateAggregatePayable as calculate1701QAggregatePayable,
	createBlankBir1701QForm,
	formatWhole as format1701QAmount,
	validateBir1701QForm,
	type Bir1701QFormData,
} from "./1701q-model"
import {
	BIR_1701Q_TEMPLATE_URL,
	buildFilledBir1701Q,
	pdf1701QBlobFromBytes,
	pdf1701QDataUrlFromBytes,
} from "./1701q-pdf"
import { Bir1702QFormModal } from "./1702q-form-modal"
import {
	calculateTotalAmountPayable as calculate1702QTotalAmountPayable,
	createBlankBir1702QForm,
	formatWhole as format1702QAmount,
	validateBir1702QForm,
	type Bir1702QFormData,
} from "./1702q-model"
import {
	BIR_1702Q_TEMPLATE_URL,
	buildFilledBir1702Q,
	pdf1702QBlobFromBytes,
	pdf1702QDataUrlFromBytes,
} from "./1702q-pdf"
import { BirFilingReminderStrip } from "./bir-filing-reminder-strip"
import { BirFormConfirmDialog, type BirFormConfirmRequest } from "./bir-form-confirm-dialog"
import { downloadPdfBlob, printPdfBlob } from "./bir-form-pdf-output"
import { BirFormRowActions } from "./bir-form-row-actions"
import { BirFormRowMenu, type BirFormRowMenuState } from "./bir-form-row-menu"

type BirFormDisplayStatus =
	"Draft" | "Generated" | "Reviewed" | "Ready for Filing" | "Filed" | "Voided"

const FORM_STATUS_LABELS: Record<string, BirFormDisplayStatus> = {
	draft: "Draft",
	generated: "Generated",
	reviewed: "Reviewed",
	finalized: "Ready for Filing",
	submitted: "Filed",
	voided: "Voided",
}

type BirFormRecord = {
	id: string
	formNo: string
	data: Bir0605FormData
	status: BirFormDisplayStatus
}

type Bir0619ERecord = {
	id: string
	formNo: string
	data: Bir0619EFormData
	status: BirFormDisplayStatus
}

type Bir0619FRecord = {
	id: string
	formNo: string
	data: Bir0619FFormData
	status: BirFormDisplayStatus
}

type Bir1601FQRecord = {
	id: string
	formNo: string
	data: Bir1601FQFormData
	status: BirFormDisplayStatus
}

type Bir1601CRecord = {
	id: string
	formNo: string
	data: Bir1601CFormData
	status: BirFormDisplayStatus
}

type Bir1601EQRecord = {
	id: string
	formNo: string
	data: Bir1601EQFormData
	status: BirFormDisplayStatus
}

type Bir1604CRecord = {
	id: string
	formNo: string
	data: Bir1604CFormData
	status: BirFormDisplayStatus
}

type Bir1604ERecord = {
	id: string
	formNo: string
	data: Bir1604EFormData
	status: BirFormDisplayStatus
}

type Bir1604FRecord = {
	id: string
	formNo: string
	data: Bir1604FFormData
	status: BirFormDisplayStatus
}

type Bir1700Record = {
	id: string
	formNo: string
	data: Bir1700FormData
	status: BirFormDisplayStatus
}

type Bir1701Record = {
	id: string
	formNo: string
	data: Bir1701FormData
	status: BirFormDisplayStatus
}

type Bir1701MsRecord = {
	id: string
	formNo: string
	data: Bir1701MsFormData
	status: BirFormDisplayStatus
}

type Bir1701ARecord = {
	id: string
	formNo: string
	data: Bir1701AFormData
	status: BirFormDisplayStatus
}

type Bir1701QRecord = {
	id: string
	formNo: string
	data: Bir1701QFormData
	status: BirFormDisplayStatus
}

type Bir1702QRecord = {
	id: string
	formNo: string
	data: Bir1702QFormData
	status: BirFormDisplayStatus
}

function filterFormRecords<
	TRecord extends {
		formNo: string
		data: unknown
		status: BirFormDisplayStatus
	},
>(records: readonly TRecord[], search: string, status: "all" | TRecord["status"]) {
	const normalizedSearch = search.trim().toLowerCase()
	return records.filter(record => {
		if (status !== "all" && record.status !== status) return false
		if (!normalizedSearch) return true
		return `${record.formNo} ${JSON.stringify(record.data)}`
			.toLowerCase()
			.includes(normalizedSearch)
	})
}

type SharedBirFormSlug = Exclude<
	BirFormSlug,
	"1702-ex" | "1702-mx" | "1702-rt" | "2000-dst" | "2550q" | "2551q"
>

export function BirFormsWorkspace({ formSlug }: { formSlug: SharedBirFormSlug }) {
	const formMeta = getBirFormCatalogEntry(formSlug)
	const { persistDraft, persistedRecords, recordsQuery, isSaving, prefillMutation } =
		useBirFormWorkspace(formMeta.formNo, true)
	const setBirFormStatus = useSetBirFormStatusMutation()
	const deleteBirForm = useDeleteBirFormMutation()

	const companyPrefillRequest = useRef(0)
	// Accounts Payable sends ?month=YYYY-MM when invoices were added to a month
	// whose 0619-E is already submitted, so land straight in that month.
	const searchParams = useSearchParams()
	const router = useRouter()
	const linkedEwtMonth = formSlug === "0619-e" ? searchParams.get("month") : null
	const openedEwtMonth = useRef<string | null>(null)
	useEffect(() => {
		if (!linkedEwtMonth || !/^\d{4}-(0[1-9]|1[0-2])$/.test(linkedEwtMonth)) return
		if (openedEwtMonth.current === linkedEwtMonth) return
		// The saved returns decide what the amendment shortcut opens, so wait for them:
		// an existing replacement draft is reused instead of a second one being created.
		if (recordsQuery.isPending) return
		openedEwtMonth.current = linkedEwtMonth
		openAmended0619EForm(linkedEwtMonth)
		// Drop the parameter so a reload or close does not reopen the form.
		router.replace("/accounting/bir-forms/0619-e")
	}, [linkedEwtMonth, router, recordsQuery.isPending])

	async function prefillCompany<TData extends object>(
		initial: TData,
		update: Dispatch<SetStateAction<TData>>
	) {
		const request = ++companyPrefillRequest.current
		try {
			const { periodStart, periodEnd } = birFormFilingPeriod(initial as Record<string, unknown>)
			const result = await prefillMutation.mutateAsync({
				formType: formMeta.formNo,
				periodStart,
				periodEnd,
			})
			if (request !== companyPrefillRequest.current) return
			const company = result.formData
			const details = {
				tin: company.taxpayerTin,
				withholdingAgentName: company.taxpayerName,
				registeredAddress: company.registeredAddress,
				zipCode: company.zipCode,
				contactNumber: company.contactNumber,
				emailAddress: company.emailAddress,
				rdoCode: company.rdoCode,
			}
			update(current => {
				const next = { ...current }
				for (const [key, value] of Object.entries(details)) {
					const field = key as keyof TData
					// A late profile response must not replace anything the user has typed.
					if (field in initial && current[field] === initial[field] && typeof value === "string") {
						next[field] = value as TData[keyof TData]
					}
				}
				return next
			})
		} catch (error) {
			if (request === companyPrefillRequest.current)
				toast.error(getApiErrorMessage(error, "Company details could not be loaded."), {
					description: "Enter the taxpayer details manually.",
				})
		}
	}

	function savedRecords<TData extends object>(formType: string, blank: () => TData) {
		return persistedRecords
			.filter(record => record.formType === formType)
			.map(record => ({
				id: String(record.id),
				formNo: record.formNumber,
				data: { ...blank(), ...record.formData } as TData,
				status: FORM_STATUS_LABELS[record.status] ?? "Draft",
			}))
	}

	async function saveCurrentDraft<TData extends object>(
		data: TData,
		editingId: string | null,
		templatePath: string,
		errors: Partial<Record<keyof TData, string>>,
		close: () => void,
		submit = false
	) {
		if (isSaving) return
		if (hasInvalidDraftFields(data, errors)) {
			toast.error(`Correct the highlighted ${formMeta.formNo} fields before saving.`, {
				position: "top-center",
			})
			return
		}
		const existing = editingId
			? persistedRecords.find(record => String(record.id) === editingId)
			: undefined
		if (editingId && !existing) {
			toast.error("The saved form could not be found. Reload the records before editing.")
			return
		}
		if (existing && !["draft", "generated"].includes(existing.status)) {
			toast.error("Reviewed, finalized, filed, and voided forms are read-only.")
			return
		}
		companyPrefillRequest.current += 1
		let period: ReturnType<typeof birFormFilingPeriod>
		try {
			period = birFormFilingPeriod(data as Record<string, unknown>)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Enter a valid filing period.")
			return
		}
		const saved = await persistDraft({
			id: existing?.id,
			branchId: existing?.branchId ?? undefined,
			reportRunId: existing?.reportRunId ?? undefined,
			formNumber:
				existing?.formNumber ??
				`BIR-${formMeta.formNo}-${period.filingYear}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
			...period,
			formData: structuredClone(data) as Record<string, unknown>,
			templatePath,
			status: submit ? "submitted" : existing?.status === "generated" ? "generated" : "draft",
		})
		if (!saved) return
		toast.success(
			submit
				? `BIR Form ${formMeta.formNo} submitted.`
				: `BIR Form ${formMeta.formNo} draft ${existing ? "updated" : "saved"}.`
		)
		close()
	}
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"all" | BirFormDisplayStatus>("all")
	const [form, setForm] = useState<Bir0605FormData>(() => createBlankBir0605Form())
	const records: BirFormRecord[] = savedRecords("0605", createBlankBir0605Form)
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [editingRecordId, setEditingRecordId] = useState<string | null>(null)
	const [isGenerating, setIsGenerating] = useState(false)
	const [templateBytes, setTemplateBytes] = useState<ArrayBuffer | null>(null)
	const [previewSource, setPreviewSource] = useState(BIR_0605_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [form0619E, setForm0619E] = useState<Bir0619EFormData>(() => createBlankBir0619EForm())
	const records0619E: Bir0619ERecord[] = savedRecords("0619-E", createBlankBir0619EForm)
	function filingMonthLabelMonthly(key: string) {
		const [year, month] = key.split("-").map(Number)
		if (!year || !month) return key
		return new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-PH", {
			month: "long",
			year: "numeric",
			timeZone: "UTC",
		})
	}
	// Late 0619-E data (invoices dated in a month whose 0619-E is already filed)
	// so the monthly list can offer an amended filing, mirroring the invoices tab.
	const monthlyInvoicesQuery = useApSupplierInvoicesQuery(
		{ search: undefined },
		formSlug === "0619-e"
	)
	const monthlyInvoices = monthlyInvoicesQuery.data ?? []
	const monthlyEwtFormsQuery = useBirFormsQuery(
		{ formType: "0619-E" },
		formSlug === "0619-e" && monthlyInvoices.length > 0
	)
	const ewtLateDataMonthsMonthly = useMemo(() => {
		const submitted = monthlyEwtFormsQuery.data
		if (!submitted) return []
		const submittedAtByMonth = new Map<string, number>()
		for (const record of submitted) {
			if (record.status !== "submitted") continue
			const formData = record.formData as { monthOf?: unknown } | null
			const monthKey = String(formData?.monthOf ?? "").slice(0, 7)
			if (!/^\d{4}-\d{2}$/.test(monthKey)) continue
			const submittedAt = Date.parse(record.updatedAt)
			if (!Number.isFinite(submittedAt)) continue
			const existing = submittedAtByMonth.get(monthKey)
			if (existing === undefined || submittedAt > existing) {
				submittedAtByMonth.set(monthKey, submittedAt)
			}
		}
		const countByMonth = new Map<string, number>()
		for (const invoice of monthlyInvoices) {
			const monthKey = String(invoice.invoiceDate ?? "").slice(0, 7)
			const submittedAt = submittedAtByMonth.get(monthKey)
			if (submittedAt === undefined) continue
			const addedAt = Date.parse(invoice.createdAt)
			if (!Number.isFinite(addedAt) || addedAt <= submittedAt) continue
			countByMonth.set(monthKey, (countByMonth.get(monthKey) ?? 0) + 1)
		}
		return [...countByMonth.entries()]
			.sort(([left], [right]) => right.localeCompare(left))
			.map(([key, count]) => ({
				key,
				count,
				label: filingMonthLabelMonthly(key),
			}))
	}, [monthlyEwtFormsQuery.data, monthlyInvoices])
	const [is0619EOpen, setIs0619EOpen] = useState(false)
	const [editing0619ERecordId, setEditing0619ERecordId] = useState<string | null>(null)
	const [is0619EGenerating, setIs0619EGenerating] = useState(false)
	const [is0619ESubmitting, setIs0619ESubmitting] = useState(false)
	const [pendingConfirm, setPendingConfirm] = useState<BirFormConfirmRequest | null>(null)
	const [template0619EBytes, setTemplate0619EBytes] = useState<ArrayBuffer | null>(null)
	const [preview0619ESource, setPreview0619ESource] = useState(BIR_0619_E_TEMPLATE_URL)
	const [preview0619EError, setPreview0619EError] = useState<string | null>(null)
	const previewInput0619E = previewInputFromMonthOf(
		form0619E.monthOf,
		form0619E.willfulNeglectOrFraud,
		form0619E.dueDate
	)
	// Prefill as soon as the month is chosen. The due date is not an input to the
	// calculation (the backend judges lateness against its own statutory deadline
	// as of today and returns that deadline so the field can fill itself), so it
	// must not gate the request: an empty due date used to leave the whole form
	// blank and its amount fields locked.
	const penaltyPreview0619E = use0619EPreviewQuery(
		previewInput0619E,
		is0619EOpen && Boolean(previewInput0619E)
	)
	// Only the period fields stay active until the preview request settles.
	const inputsLocked0619E =
		is0619EOpen &&
		!editing0619ERecordId &&
		!penaltyPreview0619E.isSuccess &&
		!penaltyPreview0619E.isError

	// A filed return for the chosen month makes this filing an amendment: the remittance
	// has to be recalculated from that month's invoices and the form has to say so. The
	// month is compared as a key, so a stored value carrying a day still matches.
	const filed0619EForMonth = (() => {
		const key = String(form0619E.monthOf ?? "")
			.slice(0, 7)
			.trim()
		if (!/^\d{4}-\d{2}$/.test(key)) return null
		return (
			records0619E.find(
				record =>
					record.status === "Filed" &&
					String(record.data.monthOf ?? "")
						.slice(0, 7)
						.trim() === key &&
					String(record.id) !== (editing0619ERecordId ?? "")
			) ?? null
		)
	})()
	// Opening a month that is already filed is the situation the Accounts Payable notice
	// sends users into, so it must calculate and amend exactly the same way instead of
	// silently keeping the previous month's amounts in a form that calls itself original.
	useEffect(() => {
		const preview = penaltyPreview0619E.data
		if (!is0619EOpen || !preview) return
		setForm0619E(current =>
			applyPreviewAmounts(current, {
				amendedForm: preview.isAmended || Boolean(filed0619EForMonth) ? "yes" : "no",
				taxesWithheld: preview.summary.totalTaxWithheld > 0 ? "yes" : "no",
				amountOfRemittance: preview.summary.line14_totalTaxWithheld,
				previouslyRemittedAmount: preview.previousFiling
					? preview.previousFiling.taxPaidPreviously
					: null,
				compromise: preview.compromise,
				surcharge: preview.surcharge,
				interest: preview.interest,
				statutoryDueDate: preview.statutoryDueDate,
			})
		)
	}, [
		penaltyPreview0619E.data,
		is0619EOpen,
		editing0619ERecordId,
		form0619E.monthOf,
		filed0619EForMonth?.id,
		records0619E,
	])

	const [form0619F, setForm0619F] = useState<Bir0619FFormData>(() => createBlankBir0619FForm())
	const records0619F: Bir0619FRecord[] = savedRecords("0619-F", createBlankBir0619FForm)
	const [is0619FOpen, setIs0619FOpen] = useState(false)
	const [editing0619FRecordId, setEditing0619FRecordId] = useState<string | null>(null)
	const [is0619FGenerating, setIs0619FGenerating] = useState(false)
	const [template0619FBytes, setTemplate0619FBytes] = useState<ArrayBuffer | null>(null)
	const [preview0619FSource, setPreview0619FSource] = useState(BIR_0619_F_TEMPLATE_URL)
	const [preview0619FError, setPreview0619FError] = useState<string | null>(null)
	const [form1601FQ, setForm1601FQ] = useState<Bir1601FQFormData>(() => createBlankBir1601FQForm())
	const records1601FQ: Bir1601FQRecord[] = savedRecords("1601-FQ", createBlankBir1601FQForm)
	const [is1601FQOpen, setIs1601FQOpen] = useState(false)
	const [editing1601FQRecordId, setEditing1601FQRecordId] = useState<string | null>(null)
	const [is1601FQGenerating, setIs1601FQGenerating] = useState(false)
	const [template1601FQBytes, setTemplate1601FQBytes] = useState<ArrayBuffer | null>(null)
	const [preview1601FQSource, setPreview1601FQSource] = useState(BIR_1601_FQ_TEMPLATE_URL)
	const [preview1601FQError, setPreview1601FQError] = useState<string | null>(null)
	const [form1601C, setForm1601C] = useState<Bir1601CFormData>(() => createBlankBir1601CForm())
	const records1601C: Bir1601CRecord[] = savedRecords("1601-C", createBlankBir1601CForm)
	const [is1601COpen, setIs1601COpen] = useState(false)
	const [editing1601CRecordId, setEditing1601CRecordId] = useState<string | null>(null)
	const [is1601CGenerating, setIs1601CGenerating] = useState(false)
	const [template1601CBytes, setTemplate1601CBytes] = useState<ArrayBuffer | null>(null)
	const [preview1601CSource, setPreview1601CSource] = useState(BIR_1601_C_TEMPLATE_URL)
	const [preview1601CError, setPreview1601CError] = useState<string | null>(null)
	const [form1601EQ, setForm1601EQ] = useState<Bir1601EQFormData>(() => createBlankBir1601EQForm())
	const records1601EQ: Bir1601EQRecord[] = savedRecords("1601-EQ", createBlankBir1601EQForm)
	const [is1601EQOpen, setIs1601EQOpen] = useState(false)
	const [editing1601EQRecordId, setEditing1601EQRecordId] = useState<string | null>(null)
	const [is1601EQGenerating, setIs1601EQGenerating] = useState(false)
	const [is1601EQSubmitting, setIs1601EQSubmitting] = useState(false)
	const [template1601EQBytes, setTemplate1601EQBytes] = useState<ArrayBuffer | null>(null)
	const [preview1601EQSource, setPreview1601EQSource] = useState(BIR_1601_EQ_TEMPLATE_URL)
	const [preview1601EQError, setPreview1601EQError] = useState<string | null>(null)
	const [blocked1601EQ, setBlocked1601EQ] = useState<string | null>(null)
	// Chrome's built-in PDF viewer shows a blank frame for base64 data: URLs
	// once the document is roughly 1 MB or larger, which happens as soon as
	// withholding rows spill onto a continuation sheet. Preview through a
	// blob: URL instead, and release the previous one each time.
	const preview1601EQBlobUrl = useRef<string | null>(null)
	function showPreview1601EQPdf(pdfBytes: Uint8Array) {
		if (preview1601EQBlobUrl.current) URL.revokeObjectURL(preview1601EQBlobUrl.current)
		const url = URL.createObjectURL(pdf1601EQBlobFromBytes(pdfBytes))
		preview1601EQBlobUrl.current = url
		setPreview1601EQSource(url)
	}
	function resetPreview1601EQSource() {
		if (preview1601EQBlobUrl.current) {
			URL.revokeObjectURL(preview1601EQBlobUrl.current)
			preview1601EQBlobUrl.current = null
		}
		setPreview1601EQSource(BIR_1601_EQ_TEMPLATE_URL)
	}

	const previewInput1601EQ = previewInputFromQuarter(
		form1601EQ.year,
		form1601EQ.quarter,
		form1601EQ.willfulNeglectOrFraud,
		form1601EQ.dueDate
	)
	// Prefill (remittances, withholding rows, penalties) only after the whole
	// "Set the period" section (year + quarter + due date) is valid, so no
	// computed data appears before the period is fully set. Due date remains
	// required to save the return.
	const penaltyPreview1601EQ = use1601EQPreviewQuery(
		previewInput1601EQ,
		is1601EQOpen && Boolean(previewInput1601EQ)
	)
	useEffect(() => {
		const preview = penaltyPreview1601EQ.data
		if (!is1601EQOpen || !preview || !preview.thirdMonth) return
		setForm1601EQ(current =>
			applyPreviewAmounts1601EQ(current, {
				firstMonthRemittance: preview.firstMonthRemittance,
				secondMonthRemittance: preview.secondMonthRemittance,
				previouslyFiledRemittance: preview.previouslyFiledRemittance,
				compromise: preview.compromise,
				surcharge: preview.surcharge,
				interest: preview.interest,
				statutoryDueDate: preview.statutoryDueDate,
				details: preview.details.map(d => ({
					atc: d.atc ?? "",
					taxRate: d.taxRate,
					incomeAmount: d.incomeAmount,
					taxWithheld: d.taxWithheld,
				})),
				thirdMonth: {
					period: `${preview.taxableYear}-${String(
						Number(preview.taxablePeriod.replace("Q", "")) * 3
					).padStart(2, "0")}`,
					totalIncome: preview.thirdMonth.totalIncome,
					totalTaxWithheld: preview.thirdMonth.totalTaxWithheld,
					details: preview.thirdMonth.details.map(d => ({
						atc: d.atc ?? "",
						taxRate: d.taxRate,
						incomeAmount: d.incomeAmount,
						taxWithheld: d.taxWithheld,
					})),
				},
				taxesWithheld: preview.details.length > 0,
			})
		)
	}, [penaltyPreview1601EQ.data, is1601EQOpen])

	// A quarter's remittances come only from submitted monthly 0619-E returns, so
	// the backend refuses to calculate until those months are filed. That refusal
	// is the form's standing notice and keeps the return locked: no zero-filled
	// calculation is ever shown.
	useEffect(() => {
		if (!is1601EQOpen) return
		if (penaltyPreview1601EQ.data) {
			setBlocked1601EQ(null)
			return
		}
		if (!penaltyPreview1601EQ.error) return
		setBlocked1601EQ(
			penaltyPreview1601EQ.error instanceof Error
				? penaltyPreview1601EQ.error.message
				: "File the quarter's monthly 0619-E returns before preparing the 1601-EQ."
		)
	}, [penaltyPreview1601EQ.data, penaltyPreview1601EQ.error, is1601EQOpen])

	const [form1604C, setForm1604C] = useState<Bir1604CFormData>(() => createBlankBir1604CForm())
	const records1604C: Bir1604CRecord[] = savedRecords("1604-C", createBlankBir1604CForm)
	const [is1604COpen, setIs1604COpen] = useState(false)
	const [editing1604CRecordId, setEditing1604CRecordId] = useState<string | null>(null)
	const [is1604CGenerating, setIs1604CGenerating] = useState(false)
	const [template1604CBytes, setTemplate1604CBytes] = useState<ArrayBuffer | null>(null)
	const [preview1604CSource, setPreview1604CSource] = useState(BIR_1604_C_TEMPLATE_URL)
	const [preview1604CError, setPreview1604CError] = useState<string | null>(null)
	const [form1604E, setForm1604E] = useState<Bir1604EFormData>(() => createBlankBir1604EForm())
	const records1604E: Bir1604ERecord[] = savedRecords("1604-E", createBlankBir1604EForm)
	const [is1604EOpen, setIs1604EOpen] = useState(false)
	const [editing1604ERecordId, setEditing1604ERecordId] = useState<string | null>(null)
	const [is1604EGenerating, setIs1604EGenerating] = useState(false)
	const [template1604EBytes, setTemplate1604EBytes] = useState<ArrayBuffer | null>(null)
	const [preview1604ESource, setPreview1604ESource] = useState(BIR_1604_E_TEMPLATE_URL)
	const [preview1604EError, setPreview1604EError] = useState<string | null>(null)
	const [blocked1604E, setBlocked1604E] = useState<string | null>(null)
	const previewInput1604E = /^\d{4}$/.test(form1604E.year)
		? {
				formType: "1604E" as const,
				taxableYear: Number(form1604E.year),
				taxablePeriod: "ANNUAL" as const,
			}
		: null
	const annualPreview1604E = use1604EPreviewQuery(previewInput1604E, is1604EOpen)
	// The annual return carries all four quarterly 1601-EQ remittances, so the
	// backend sends no calculation until every quarter is submitted. Until then
	// this notice holds Schedule 1 locked instead of accepting zeroed amounts.
	useEffect(() => {
		if (!is1604EOpen) return
		const preview = annualPreview1604E.data
		if (preview) {
			setForm1604E(current => applyPreviewRemittances1604E(current, preview.quarterlyRemittances))
			setBlocked1604E(null)
			return
		}
		if (!annualPreview1604E.error) return
		setBlocked1604E(
			annualPreview1604E.error instanceof Error
				? annualPreview1604E.error.message
				: "File all four quarterly 1601-EQ returns for the year before preparing the 1604-E."
		)
	}, [annualPreview1604E.data, annualPreview1604E.error, is1604EOpen])
	const [form1604F, setForm1604F] = useState<Bir1604FFormData>(() => createBlankBir1604FForm())
	const records1604F: Bir1604FRecord[] = savedRecords("1604-F", createBlankBir1604FForm)
	const [is1604FOpen, setIs1604FOpen] = useState(false)
	const [editing1604FRecordId, setEditing1604FRecordId] = useState<string | null>(null)
	const [is1604FGenerating, setIs1604FGenerating] = useState(false)
	const [template1604FBytes, setTemplate1604FBytes] = useState<ArrayBuffer | null>(null)
	const [preview1604FSource, setPreview1604FSource] = useState(BIR_1604_F_TEMPLATE_URL)
	const [preview1604FError, setPreview1604FError] = useState<string | null>(null)
	const [form1700, setForm1700] = useState<Bir1700FormData>(() => createBlankBir1700Form())
	const records1700: Bir1700Record[] = savedRecords("1700", createBlankBir1700Form)
	const [is1700Open, setIs1700Open] = useState(false)
	const [editing1700RecordId, setEditing1700RecordId] = useState<string | null>(null)
	const [is1700Generating, setIs1700Generating] = useState(false)
	const [template1700Bytes, setTemplate1700Bytes] = useState<ArrayBuffer | null>(null)
	const [preview1700Source, setPreview1700Source] = useState(BIR_1700_TEMPLATE_URL)
	const [preview1700Error, setPreview1700Error] = useState<string | null>(null)
	const [form1701, setForm1701] = useState<Bir1701FormData>(() => createBlankBir1701Form())
	const prefill1701 = useBir1701Prefill(form1701, setForm1701, prefillMutation.mutateAsync)
	const records1701: Bir1701Record[] = savedRecords("1701", createBlankBir1701Form)
	const [is1701Open, setIs1701Open] = useState(false)
	const [editing1701RecordId, setEditing1701RecordId] = useState<string | null>(null)
	const [is1701Generating, setIs1701Generating] = useState(false)
	const [template1701Bytes, setTemplate1701Bytes] = useState<ArrayBuffer | null>(null)
	const [preview1701Source, setPreview1701Source] = useState(BIR_1701_TEMPLATE_URL)
	const [preview1701Error, setPreview1701Error] = useState<string | null>(null)
	const [form1701Ms, setForm1701Ms] = useState<Bir1701MsFormData>(() => createBlankBir1701MsForm())
	const records1701Ms: Bir1701MsRecord[] = savedRecords("1701-MS", createBlankBir1701MsForm)
	const [is1701MsOpen, setIs1701MsOpen] = useState(false)
	const [editing1701MsRecordId, setEditing1701MsRecordId] = useState<string | null>(null)
	const [is1701MsGenerating, setIs1701MsGenerating] = useState(false)
	const [template1701MsBytes, setTemplate1701MsBytes] = useState<ArrayBuffer | null>(null)
	const [preview1701MsSource, setPreview1701MsSource] = useState(BIR_1701_MS_TEMPLATE_URL)
	const [preview1701MsError, setPreview1701MsError] = useState<string | null>(null)
	const [form1701A, setForm1701A] = useState<Bir1701AFormData>(() => createBlankBir1701AForm())
	const records1701A: Bir1701ARecord[] = savedRecords("1701A", createBlankBir1701AForm)
	const [is1701AOpen, setIs1701AOpen] = useState(false)
	const [editing1701ARecordId, setEditing1701ARecordId] = useState<string | null>(null)
	const [is1701AGenerating, setIs1701AGenerating] = useState(false)
	const [template1701ABytes, setTemplate1701ABytes] = useState<ArrayBuffer | null>(null)
	const [preview1701ASource, setPreview1701ASource] = useState(BIR_1701A_TEMPLATE_URL)
	const [preview1701AError, setPreview1701AError] = useState<string | null>(null)
	const [form1701Q, setForm1701Q] = useState<Bir1701QFormData>(() => createBlankBir1701QForm())
	const records1701Q: Bir1701QRecord[] = savedRecords("1701Q", createBlankBir1701QForm)
	const [is1701QOpen, setIs1701QOpen] = useState(false)
	const [editing1701QRecordId, setEditing1701QRecordId] = useState<string | null>(null)
	const [is1701QGenerating, setIs1701QGenerating] = useState(false)
	const [template1701QBytes, setTemplate1701QBytes] = useState<ArrayBuffer | null>(null)
	const [preview1701QSource, setPreview1701QSource] = useState(BIR_1701Q_TEMPLATE_URL)
	const [preview1701QError, setPreview1701QError] = useState<string | null>(null)
	const [form1702Q, setForm1702Q] = useState<Bir1702QFormData>(() => createBlankBir1702QForm())
	const records1702Q: Bir1702QRecord[] = savedRecords("1702Q", createBlankBir1702QForm)
	const [is1702QOpen, setIs1702QOpen] = useState(false)
	const [editing1702QRecordId, setEditing1702QRecordId] = useState<string | null>(null)
	const [is1702QGenerating, setIs1702QGenerating] = useState(false)
	const [template1702QBytes, setTemplate1702QBytes] = useState<ArrayBuffer | null>(null)
	const [preview1702QSource, setPreview1702QSource] = useState(BIR_1702Q_TEMPLATE_URL)
	const [preview1702QError, setPreview1702QError] = useState<string | null>(null)

	useEffect(() => {
		if (formSlug !== "0605") return
		let active = true
		void fetch(BIR_0605_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 0605 template could not be loaded.")
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplateBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreviewError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "0619-e") return
		let active = true
		void fetch(BIR_0619_E_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 0619-E template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate0619EBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview0619EError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "0619-f") return
		let active = true
		void fetch(BIR_0619_F_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 0619-F template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate0619FBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview0619FError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1601-fq") return
		let active = true
		void fetch(BIR_1601_FQ_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1601-FQ template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1601FQBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1601FQError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1601-c") return
		let active = true
		void fetch(BIR_1601_C_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1601-C template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1601CBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1601CError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1601-eq") return
		let active = true
		void fetch(BIR_1601_EQ_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1601-EQ template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1601EQBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1601EQError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1604-c") return
		let active = true
		void fetch(BIR_1604_C_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1604-C template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1604CBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1604CError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1604-e") return
		let active = true
		void fetch(BIR_1604_E_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1604-E template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1604EBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1604EError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1604-f") return
		let active = true
		void fetch(BIR_1604_F_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1604-F template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1604FBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1604FError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1700") return
		let active = true
		void fetch(BIR_1700_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1700 template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1700Bytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1700Error(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701") return
		let active = true
		void fetch(BIR_1701_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701 template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701Bytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701Error(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701a") return
		let active = true
		void fetch(BIR_1701A_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701A template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701ABytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701AError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701-ms") return
		let active = true
		void fetch(BIR_1701_MS_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701-MS template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701MsBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701MsError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701q") return
		let active = true
		void fetch(BIR_1701Q_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701Q template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701QBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701QError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1702q") return
		let active = true
		void fetch(BIR_1702Q_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1702Q template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1702QBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1702QError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (!isFormOpen || !templateBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreviewError(null)
			void buildFilledBir0605(form, templateBytes)
				.then(pdfBytes => {
					if (active) setPreviewSource(pdfDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreviewError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form, isFormOpen, templateBytes])

	useEffect(() => {
		if (!is0619EOpen || !template0619EBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview0619EError(null)
			void buildFilledBir0619E(form0619E, template0619EBytes)
				.then(pdfBytes => {
					if (active) setPreview0619ESource(pdf0619EDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview0619EError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form0619E, is0619EOpen, template0619EBytes])

	useEffect(() => {
		if (!is0619FOpen || !template0619FBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview0619FError(null)
			void buildFilledBir0619F(form0619F, template0619FBytes)
				.then(pdfBytes => {
					if (active) setPreview0619FSource(pdf0619FDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview0619FError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form0619F, is0619FOpen, template0619FBytes])

	useEffect(() => {
		if (!is1601FQOpen || !template1601FQBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1601FQError(null)
			void buildFilledBir1601FQ(form1601FQ, template1601FQBytes)
				.then(pdfBytes => {
					if (active) setPreview1601FQSource(pdf1601FQDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1601FQError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1601FQ, is1601FQOpen, template1601FQBytes])

	useEffect(() => {
		if (!is1601COpen || !template1601CBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1601CError(null)
			void buildFilledBir1601C(form1601C, template1601CBytes)
				.then(pdfBytes => {
					if (active) setPreview1601CSource(pdf1601CDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1601CError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1601C, is1601COpen, template1601CBytes])

	useEffect(() => {
		if (!is1601EQOpen || !template1601EQBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1601EQError(null)
			void buildFilledBir1601EQ(form1601EQ, template1601EQBytes)
				.then(pdfBytes => {
					if (active) showPreview1601EQPdf(pdfBytes)
				})
				.catch(error => {
					if (active) {
						setPreview1601EQError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1601EQ, is1601EQOpen, template1601EQBytes])

	useEffect(() => {
		if (!is1604COpen || !template1604CBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1604CError(null)
			void buildFilledBir1604C(form1604C, template1604CBytes)
				.then(pdfBytes => {
					if (active) setPreview1604CSource(pdf1604CDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1604CError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1604C, is1604COpen, template1604CBytes])

	useEffect(() => {
		if (!is1604EOpen || !template1604EBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1604EError(null)
			void buildFilledBir1604E(form1604E, template1604EBytes)
				.then(pdfBytes => {
					if (active) setPreview1604ESource(pdf1604EDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1604EError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1604E, is1604EOpen, template1604EBytes])

	useEffect(() => {
		if (!is1604FOpen || !template1604FBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1604FError(null)
			void buildFilledBir1604F(form1604F, template1604FBytes)
				.then(pdfBytes => {
					if (active) setPreview1604FSource(pdf1604FDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1604FError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1604F, is1604FOpen, template1604FBytes])

	useEffect(() => {
		if (!is1700Open || !template1700Bytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1700Error(null)
			void buildFilledBir1700(form1700, template1700Bytes)
				.then(pdfBytes => {
					if (active) setPreview1700Source(pdf1700DataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1700Error(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1700, is1700Open, template1700Bytes])

	useEffect(() => {
		if (!is1701Open || !template1701Bytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701Error(null)
			void buildFilledBir1701(
				form1701,
				template1701Bytes,
				prefill1701.loading || Boolean(prefill1701.error)
			)
				.then(pdfBytes => {
					if (active) setPreview1701Source(pdf1701DataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701Error(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701, is1701Open, template1701Bytes, prefill1701.loading, prefill1701.error])

	useEffect(() => {
		if (!is1701AOpen || !template1701ABytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701AError(null)
			void buildFilledBir1701A(form1701A, template1701ABytes)
				.then(pdfBytes => {
					if (active) setPreview1701ASource(pdf1701ADataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701AError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701A, is1701AOpen, template1701ABytes])

	useEffect(() => {
		if (!is1701MsOpen || !template1701MsBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701MsError(null)
			void buildFilledBir1701Ms(form1701Ms, template1701MsBytes)
				.then(pdfBytes => {
					if (active) setPreview1701MsSource(pdf1701MsDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701MsError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701Ms, is1701MsOpen, template1701MsBytes])

	useEffect(() => {
		if (!is1701QOpen || !template1701QBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701QError(null)
			void buildFilledBir1701Q(form1701Q, template1701QBytes)
				.then(pdfBytes => {
					if (active) setPreview1701QSource(pdf1701QDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701QError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701Q, is1701QOpen, template1701QBytes])

	useEffect(() => {
		if (!is1702QOpen || !template1702QBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1702QError(null)
			void buildFilledBir1702Q(form1702Q, template1702QBytes)
				.then(pdfBytes => {
					if (active) setPreview1702QSource(pdf1702QDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1702QError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1702Q, is1702QOpen, template1702QBytes])

	function openCreateForm() {
		setForm(createBlankBir0605Form())
		setEditingRecordId(null)
		setPreviewSource(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setIsFormOpen(true)
	}

	function openEditForm(record: BirFormRecord) {
		setForm(structuredClone(record.data))
		setEditingRecordId(record.id)
		setPreviewSource(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setIsFormOpen(true)
	}

	function closeForm(open: boolean) {
		setIsFormOpen(open)
		if (!open) {
			setPreviewSource(BIR_0605_TEMPLATE_URL)
			setPreviewError(null)
		}
	}

	function openCreate0619EForm() {
		const initial = createBlankBir0619EForm()
		setForm0619E(initial)
		setEditing0619ERecordId(null)
		setPreview0619ESource(BIR_0619_E_TEMPLATE_URL)
		setPreview0619EError(null)
		setIs0619EOpen(true)
		void prefillCompany(initial, setForm0619E)
	}

	function openCreate0619EFormForMonth(monthKey: string, options?: { amended?: boolean }) {
		const initial = createBlankBir0619EForm()
		initial.monthOf = monthKey
		if (options?.amended) initial.amendedForm = "yes"
		setForm0619E(initial)
		setEditing0619ERecordId(null)
		setPreview0619ESource(BIR_0619_E_TEMPLATE_URL)
		setPreview0619EError(null)
		setIs0619EOpen(true)
		void prefillCompany(initial, setForm0619E)
	}

	// Opening a month always resolves to the record the table's Actions column would open, so the
	// tracker shortcut and the row menu stay on the same saved return. A filed month wins over any
	// leftover draft for that month: a submitted return is never editable, and a draft must not
	// shadow it. Only a month with no filed return is editable, and only a month with no saved
	// return at all starts a new one.
	function open0619EFormForMonthKey(monthKey: string) {
		const savedForMonth = records0619E.filter(
			record => String(record.data.monthOf ?? "").slice(0, 7) === monthKey
		)
		const filed = savedForMonth.find(record => record.status === "Filed")
		if (filed) {
			openEdit0619EForm(filed)
			return
		}
		const editable = savedForMonth.find(
			record => record.status === "Draft" || record.status === "Generated"
		)
		if (editable) {
			openEdit0619EForm(editable)
			return
		}
		openCreate0619EFormForMonth(monthKey)
	}

	// The amendment shortcut is the one place that may start a new return for a filed month; it
	// reuses the editable replacement draft when one already exists.
	function openAmended0619EForm(monthKey: string) {
		const editable = records0619E.find(
			record =>
				String(record.data.monthOf ?? "").slice(0, 7) === monthKey &&
				(record.status === "Draft" || record.status === "Generated")
		)
		if (editable) {
			openEdit0619EForm(editable)
			return
		}
		openCreate0619EFormForMonth(monthKey, { amended: true })
	}

	function open0619EFormById(recordId: string) {
		const record = records0619E.find(row => row.id === recordId)
		if (!record) {
			toast.error("The saved form could not be found. Reload the records before opening it.")
			return
		}
		openEdit0619EForm(record)
	}

	function openEdit0619EForm(record: Bir0619ERecord) {
		setForm0619E(structuredClone(record.data))
		setEditing0619ERecordId(record.id)
		setPreview0619ESource(BIR_0619_E_TEMPLATE_URL)
		setPreview0619EError(null)
		setIs0619EOpen(true)
	}

	function close0619EForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs0619EOpen(open)
		if (!open) {
			setPreview0619ESource(BIR_0619_E_TEMPLATE_URL)
			setPreview0619EError(null)
		}
	}

	function openCreate0619FForm() {
		const initial = createBlankBir0619FForm()
		setForm0619F(initial)
		setEditing0619FRecordId(null)
		setPreview0619FSource(BIR_0619_F_TEMPLATE_URL)
		setPreview0619FError(null)
		setIs0619FOpen(true)
		void prefillCompany(initial, setForm0619F)
	}

	function openEdit0619FForm(record: Bir0619FRecord) {
		setForm0619F(structuredClone(record.data))
		setEditing0619FRecordId(record.id)
		setPreview0619FSource(BIR_0619_F_TEMPLATE_URL)
		setPreview0619FError(null)
		setIs0619FOpen(true)
	}

	function close0619FForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs0619FOpen(open)
		if (!open) {
			setPreview0619FSource(BIR_0619_F_TEMPLATE_URL)
			setPreview0619FError(null)
		}
	}

	function openCreate1601FQForm() {
		const initial = createBlankBir1601FQForm()
		setForm1601FQ(initial)
		setEditing1601FQRecordId(null)
		setPreview1601FQSource(BIR_1601_FQ_TEMPLATE_URL)
		setPreview1601FQError(null)
		setIs1601FQOpen(true)
		void prefillCompany(initial, setForm1601FQ)
	}

	function openEdit1601FQForm(record: Bir1601FQRecord) {
		setForm1601FQ(structuredClone(record.data))
		setEditing1601FQRecordId(record.id)
		setPreview1601FQSource(BIR_1601_FQ_TEMPLATE_URL)
		setPreview1601FQError(null)
		setIs1601FQOpen(true)
	}

	function close1601FQForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs1601FQOpen(open)
		if (!open) {
			setPreview1601FQSource(BIR_1601_FQ_TEMPLATE_URL)
			setPreview1601FQError(null)
		}
	}

	function openCreate1601CForm() {
		const initial = createBlankBir1601CForm()
		setForm1601C(initial)
		setEditing1601CRecordId(null)
		setPreview1601CSource(BIR_1601_C_TEMPLATE_URL)
		setPreview1601CError(null)
		setIs1601COpen(true)
		void prefillCompany(initial, setForm1601C)
	}

	function openEdit1601CForm(record: Bir1601CRecord) {
		setForm1601C(structuredClone(record.data))
		setEditing1601CRecordId(record.id)
		setPreview1601CSource(BIR_1601_C_TEMPLATE_URL)
		setPreview1601CError(null)
		setIs1601COpen(true)
	}

	// Row-level actions work on the saved record only. The mutation's own error toast
	// reports failures, so a rejection here is swallowed deliberately.
	async function runPdfAction(
		prepare: () => Promise<Blob>,
		fileName: string,
		mode: "download" | "print"
	) {
		try {
			const blob = await prepare()
			if (mode === "download") downloadPdfBlob(blob, fileName)
			else printPdfBlob(blob)
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to prepare the PDF.", {
				position: "top-center",
			})
		}
	}

	async function prepare0619EPdf(record: Bir0619ERecord) {
		if (Object.keys(validateBir0619EForm(record.data)).length > 0)
			throw new Error("Complete the saved 0619-E fields before generating its PDF.")
		return pdf0619EBlobFromBytes(
			await buildFilledBir0619E(record.data, template0619EBytes ?? undefined)
		)
	}

	async function prepare1601EQPdf(record: Bir1601EQRecord) {
		if (Object.keys(validateBir1601EQForm(record.data)).length > 0)
			throw new Error("Complete the saved 1601-EQ fields before generating its PDF.")
		return pdf1601EQBlobFromBytes(
			await buildFilledBir1601EQ(record.data, template1601EQBytes ?? undefined)
		)
	}

	async function prepare1604EPdf(record: Bir1604ERecord) {
		if (Object.keys(validateBir1604EForm(record.data)).length > 0)
			throw new Error("Complete the saved 1604-E fields before generating its PDF.")
		return pdf1604EBlobFromBytes(
			await buildFilledBir1604E(record.data, template1604EBytes ?? undefined)
		)
	}

	function confirmSaveAsFinalRecord(record: { id: string; formNo: string }, formNo: string) {
		setPendingConfirm({
			title: `Save this ${formNo} as a final record?`,
			description: `${record.formNo} will be saved as a final record in the system. It becomes read-only afterwards and can only be replaced by deleting it and creating a new one.`,
			confirmLabel: "Save",
			run: async () => {
				try {
					await setBirFormStatus.mutateAsync({ id: Number(record.id), status: "submitted" })
					await recordsQuery.refetch()
				} catch {
					// Reported by the shared mutation toast.
				}
			},
		})
	}

	function confirmDeleteFiledRecord(record: { id: string; formNo: string }, formNo: string) {
		setPendingConfirm({
			title: "Delete this filed return?",
			description: `${record.formNo} will be permanently removed and its form number can be reused by a new ${formNo} for that period. This cannot be undone.`,
			confirmLabel: "Delete",
			destructive: true,
			run: async () => {
				try {
					await deleteBirForm.mutateAsync({ id: Number(record.id) })
				} catch {
					// Reported by the shared mutation toast.
				}
			},
		})
	}

	function close1601CForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs1601COpen(open)
		if (!open) {
			setPreview1601CSource(BIR_1601_C_TEMPLATE_URL)
			setPreview1601CError(null)
		}
	}

	function openCreate1601EQForm() {
		const initial = createBlankBir1601EQForm()
		setForm1601EQ(initial)
		setEditing1601EQRecordId(null)
		resetPreview1601EQSource()
		setPreview1601EQError(null)
		setIs1601EQOpen(true)
		void prefillCompany(initial, setForm1601EQ)
	}

	function openCreate1601EQFormForQuarter(
		year: number,
		quarter: number,
		options?: { amended?: boolean }
	) {
		const initial = createBlankBir1601EQForm()
		initial.year = String(year)
		initial.quarter = String(quarter) as Bir1601EQFormData["quarter"]
		if (options?.amended) initial.amendedReturn = "yes"
		setForm1601EQ(initial)
		setEditing1601EQRecordId(null)
		resetPreview1601EQSource()
		setPreview1601EQError(null)
		setIs1601EQOpen(true)
		void prefillCompany(initial, setForm1601EQ)
	}

	// Opening a quarter resolves to the record the table's Actions column would open, so the
	// tracker shortcut and the row menu stay on the same saved return. A filed quarter wins over
	// any leftover draft for that quarter, so clicking a submitted cell always lands on the
	// read-only filed return — the same thing the tracker cell shows. Only a quarter with no filed
	// return is editable, and only a quarter with no saved return at all starts a new one.
	function open1601EQFormForQuarter(year: number, quarter: number) {
		const savedForQuarter = records1601EQ.filter(
			record =>
				String(record.data.year).trim() === String(year) &&
				String(record.data.quarter).trim() === String(quarter)
		)
		// Any non-editable saved return for the quarter is read-only in the backend, so it must be
		// the one opened here: filed, ready for filing, reviewed, or voided. Falling through to a
		// blank form would let an already-filed quarter be drafted and submitted again.
		const readOnlyRecord =
			savedForQuarter.find(record => record.status === "Filed") ??
			savedForQuarter.find(record => record.status !== "Draft" && record.status !== "Generated")
		if (readOnlyRecord) {
			openEdit1601EQForm(readOnlyRecord)
			return
		}
		const editable = savedForQuarter.find(
			record => record.status === "Draft" || record.status === "Generated"
		)
		if (editable) {
			openEdit1601EQForm(editable)
			return
		}
		openCreate1601EQFormForQuarter(year, quarter)
	}

	function open1601EQFormForPeriod(periodKey: string) {
		const match = /^(\d{4})-Q([1-4])$/.exec(periodKey)
		if (!match) return
		open1601EQFormForQuarter(Number(match[1]), Number(match[2]))
	}

	// The amendment shortcut is the one place that may start a new return for a filed quarter;
	// it reuses the editable replacement draft when one already exists.
	function openAmended1601EQForm(year: number, quarter: number) {
		const editable = records1601EQ.find(
			record =>
				String(record.data.year).trim() === String(year) &&
				String(record.data.quarter).trim() === String(quarter) &&
				(record.status === "Draft" || record.status === "Generated")
		)
		if (editable) {
			openEdit1601EQForm(editable)
			return
		}
		openCreate1601EQFormForQuarter(year, quarter, { amended: true })
	}

	function open1601EQFormById(recordId: string) {
		const record = records1601EQ.find(row => row.id === recordId)
		if (!record) {
			toast.error("The saved form could not be found. Reload the records before opening it.")
			return
		}
		openEdit1601EQForm(record)
	}

	function openEdit1601EQForm(record: Bir1601EQRecord) {
		setForm1601EQ(structuredClone(record.data))
		setEditing1601EQRecordId(record.id)
		resetPreview1601EQSource()
		setPreview1601EQError(null)
		setIs1601EQOpen(true)
	}

	function close1601EQForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs1601EQOpen(open)
		if (!open) {
			resetPreview1601EQSource()
			setPreview1601EQError(null)
		}
	}

	function openCreate1604CForm() {
		const initial = createBlankBir1604CForm()
		setForm1604C(initial)
		setEditing1604CRecordId(null)
		setPreview1604CSource(BIR_1604_C_TEMPLATE_URL)
		setPreview1604CError(null)
		setIs1604COpen(true)
		void prefillCompany(initial, setForm1604C)
	}

	function openEdit1604CForm(record: Bir1604CRecord) {
		setForm1604C(structuredClone(record.data))
		setEditing1604CRecordId(record.id)
		setPreview1604CSource(BIR_1604_C_TEMPLATE_URL)
		setPreview1604CError(null)
		setIs1604COpen(true)
	}

	function close1604CForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs1604COpen(open)
		if (!open) {
			setPreview1604CSource(BIR_1604_C_TEMPLATE_URL)
			setPreview1604CError(null)
		}
	}

	function openCreate1604EForm() {
		const initial = createBlankBir1604EForm()
		setForm1604E(initial)
		setEditing1604ERecordId(null)
		setPreview1604ESource(BIR_1604_E_TEMPLATE_URL)
		setPreview1604EError(null)
		setIs1604EOpen(true)
		void prefillCompany(initial, setForm1604E)
	}

	function openCreate1604EFormForYear(year: number) {
		const initial = createBlankBir1604EForm()
		initial.year = String(year)
		setForm1604E(initial)
		setEditing1604ERecordId(null)
		setPreview1604ESource(BIR_1604_E_TEMPLATE_URL)
		setPreview1604EError(null)
		setIs1604EOpen(true)
		void prefillCompany(initial, setForm1604E)
	}

	function openCreate1604EFormForPeriod(periodKey: string) {
		if (!/^\d{4}$/.test(periodKey)) return
		openCreate1604EFormForYear(Number(periodKey))
	}

	function openEdit1604EForm(record: Bir1604ERecord) {
		setForm1604E(structuredClone(record.data))
		setEditing1604ERecordId(record.id)
		setPreview1604ESource(BIR_1604_E_TEMPLATE_URL)
		setPreview1604EError(null)
		setIs1604EOpen(true)
	}

	function open1604EFormById(recordId: string) {
		const record = records1604E.find(row => row.id === recordId)
		if (!record) {
			toast.error("The saved form could not be found. Reload the records before opening it.")
			return
		}
		openEdit1604EForm(record)
	}

	function open1604EFormForYear(year: number) {
		const savedForYear = records1604E.filter(
			record => String(record.data.year).trim() === String(year)
		)
		const editable = savedForYear.find(
			record => record.status === "Draft" || record.status === "Generated"
		)
		if (editable) {
			openEdit1604EForm(editable)
			return
		}
		const filed = savedForYear.find(record => record.status === "Filed")
		if (filed) {
			openEdit1604EForm(filed)
			return
		}
		openCreate1604EFormForYear(year)
	}

	function close1604EForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs1604EOpen(open)
		if (!open) {
			setPreview1604ESource(BIR_1604_E_TEMPLATE_URL)
			setPreview1604EError(null)
		}
	}

	function openCreate1604FForm() {
		const initial = createBlankBir1604FForm()
		setForm1604F(initial)
		setEditing1604FRecordId(null)
		setPreview1604FSource(BIR_1604_F_TEMPLATE_URL)
		setPreview1604FError(null)
		setIs1604FOpen(true)
		void prefillCompany(initial, setForm1604F)
	}

	function openEdit1604FForm(record: Bir1604FRecord) {
		setForm1604F(structuredClone(record.data))
		setEditing1604FRecordId(record.id)
		setPreview1604FSource(BIR_1604_F_TEMPLATE_URL)
		setPreview1604FError(null)
		setIs1604FOpen(true)
	}

	function close1604FForm(open: boolean) {
		if (!open) companyPrefillRequest.current += 1
		setIs1604FOpen(open)
		if (!open) {
			setPreview1604FSource(BIR_1604_F_TEMPLATE_URL)
			setPreview1604FError(null)
		}
	}

	function openCreate1700Form() {
		setForm1700(createBlankBir1700Form())
		setEditing1700RecordId(null)
		setPreview1700Source(BIR_1700_TEMPLATE_URL)
		setPreview1700Error(null)
		setIs1700Open(true)
	}

	function openEdit1700Form(record: Bir1700Record) {
		setForm1700(structuredClone(record.data))
		setEditing1700RecordId(record.id)
		setPreview1700Source(BIR_1700_TEMPLATE_URL)
		setPreview1700Error(null)
		setIs1700Open(true)
	}

	function close1700Form(open: boolean) {
		setIs1700Open(open)
		if (!open) {
			setPreview1700Source(BIR_1700_TEMPLATE_URL)
			setPreview1700Error(null)
		}
	}

	function openCreate1701Form() {
		prefill1701.start(createBlankBir1701Form())
		setEditing1701RecordId(null)
		setPreview1701Source(BIR_1701_TEMPLATE_URL)
		setPreview1701Error(null)
		setIs1701Open(true)
	}

	function openEdit1701Form(record: Bir1701Record) {
		prefill1701.start(structuredClone(record.data), true)
		setEditing1701RecordId(record.id)
		setPreview1701Source(BIR_1701_TEMPLATE_URL)
		setPreview1701Error(null)
		setIs1701Open(true)
	}

	function close1701Form(open: boolean) {
		setIs1701Open(open)
		if (!open) {
			prefill1701.close()
			setPreview1701Source(BIR_1701_TEMPLATE_URL)
			setPreview1701Error(null)
		}
	}

	function openCreate1701MsForm() {
		setForm1701Ms(createBlankBir1701MsForm())
		setEditing1701MsRecordId(null)
		setPreview1701MsSource(BIR_1701_MS_TEMPLATE_URL)
		setPreview1701MsError(null)
		setIs1701MsOpen(true)
	}

	function openEdit1701MsForm(record: Bir1701MsRecord) {
		setForm1701Ms(structuredClone(record.data))
		setEditing1701MsRecordId(record.id)
		setPreview1701MsSource(BIR_1701_MS_TEMPLATE_URL)
		setPreview1701MsError(null)
		setIs1701MsOpen(true)
	}

	function close1701MsForm(open: boolean) {
		setIs1701MsOpen(open)
		if (!open) {
			setPreview1701MsSource(BIR_1701_MS_TEMPLATE_URL)
			setPreview1701MsError(null)
		}
	}

	function openCreate1701AForm() {
		setForm1701A(createBlankBir1701AForm())
		setEditing1701ARecordId(null)
		setPreview1701ASource(BIR_1701A_TEMPLATE_URL)
		setPreview1701AError(null)
		setIs1701AOpen(true)
	}

	function openEdit1701AForm(record: Bir1701ARecord) {
		setForm1701A(structuredClone(record.data))
		setEditing1701ARecordId(record.id)
		setPreview1701ASource(BIR_1701A_TEMPLATE_URL)
		setPreview1701AError(null)
		setIs1701AOpen(true)
	}

	function close1701AForm(open: boolean) {
		setIs1701AOpen(open)
		if (!open) {
			setPreview1701ASource(BIR_1701A_TEMPLATE_URL)
			setPreview1701AError(null)
		}
	}

	function openCreate1701QForm() {
		setForm1701Q(createBlankBir1701QForm())
		setEditing1701QRecordId(null)
		setPreview1701QSource(BIR_1701Q_TEMPLATE_URL)
		setPreview1701QError(null)
		setIs1701QOpen(true)
	}

	function openEdit1701QForm(record: Bir1701QRecord) {
		setForm1701Q(structuredClone(record.data))
		setEditing1701QRecordId(record.id)
		setPreview1701QSource(BIR_1701Q_TEMPLATE_URL)
		setPreview1701QError(null)
		setIs1701QOpen(true)
	}

	function close1701QForm(open: boolean) {
		setIs1701QOpen(open)
		if (!open) {
			setPreview1701QSource(BIR_1701Q_TEMPLATE_URL)
			setPreview1701QError(null)
		}
	}

	function openCreate1702QForm() {
		setForm1702Q(createBlankBir1702QForm())
		setEditing1702QRecordId(null)
		setPreview1702QSource(BIR_1702Q_TEMPLATE_URL)
		setPreview1702QError(null)
		setIs1702QOpen(true)
	}

	function openEdit1702QForm(record: Bir1702QRecord) {
		setForm1702Q(structuredClone(record.data))
		setEditing1702QRecordId(record.id)
		setPreview1702QSource(BIR_1702Q_TEMPLATE_URL)
		setPreview1702QError(null)
		setIs1702QOpen(true)
	}

	function close1702QForm(open: boolean) {
		setIs1702QOpen(open)
		if (!open) {
			setPreview1702QSource(BIR_1702Q_TEMPLATE_URL)
			setPreview1702QError(null)
		}
	}

	async function saveRecord() {
		await saveCurrentDraft(
			form,
			editingRecordId,
			BIR_0605_TEMPLATE_URL,
			validateBir0605Form(form),
			() => setIsFormOpen(false)
		)
	}

	async function downloadFilledPdf() {
		const validationErrors = validateBir0605Form(form)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted form fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIsGenerating(true)
		try {
			const pdfBytes = await buildFilledBir0605(form, templateBytes ?? undefined)
			const url = URL.createObjectURL(pdfBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-0605-${form.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 0605 downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill the BIR form.")
		} finally {
			setIsGenerating(false)
		}
	}

	async function save0619ERecord() {
		await saveCurrentDraft(
			form0619E,
			editing0619ERecordId,
			BIR_0619_E_TEMPLATE_URL,
			validateBir0619EForm(form0619E),
			() => setIs0619EOpen(false)
		)
	}

	function submit0619ERecord() {
		// A new return must be saved as a draft first; only a saved draft may be submitted.
		if (!editing0619ERecordId) {
			toast.error("Save this 0619-E as a draft before submitting it.", {
				position: "top-center",
			})
			return
		}
		const recordId = editing0619ERecordId
		setPendingConfirm({
			title: "Save this 0619-E as a final record?",
			description:
				"This saves the return as a final record in the system. It becomes read-only afterwards and can only be replaced by deleting it and creating a new one.",
			confirmLabel: "Save",
			run: async () => {
				setIs0619ESubmitting(true)
				try {
					await saveCurrentDraft(
						form0619E,
						recordId,
						BIR_0619_E_TEMPLATE_URL,
						validateBir0619EForm(form0619E),
						() => setIs0619EOpen(false),
						true
					)
					await recordsQuery.refetch()
				} finally {
					setIs0619ESubmitting(false)
				}
			},
		})
	}

	const canEditForm = (status: Bir0619ERecord["status"] | Bir1601CRecord["status"]) =>
		status === "Draft" || status === "Generated"

	const rowMenuState = (
		status: Bir0619ERecord["status"] | Bir1601CRecord["status"]
	): BirFormRowMenuState =>
		status === "Filed"
			? "filed"
			: status === "Draft" || status === "Generated"
				? "editable"
				: "readonly"

	// Row-level actions work on the saved record only. The mutation's own error toast
	// reports failures, so a rejection here is swallowed deliberately.
	function submitSaved0619E(record: Bir0619ERecord) {
		setPendingConfirm({
			title: "Save this 0619-E as a final record?",
			description: `${record.formNo} will be saved as a final record in the system. It becomes read-only afterwards and can only be replaced by deleting it and creating a new one.`,
			confirmLabel: "Save",
			run: async () => {
				try {
					await setBirFormStatus.mutateAsync({ id: Number(record.id), status: "submitted" })
					await recordsQuery.refetch()
				} catch {
					// Reported by the shared mutation toast.
				}
			},
		})
	}

	function deleteSaved0619E(record: Bir0619ERecord) {
		setPendingConfirm({
			title: "Delete this filed return?",
			description: `${record.formNo} will be permanently removed and its form number can be reused by a new 0619-E for that month. This cannot be undone.`,
			confirmLabel: "Delete",
			destructive: true,
			run: async () => {
				try {
					await deleteBirForm.mutateAsync({ id: Number(record.id) })
				} catch {
					// Reported by the shared mutation toast.
				}
			},
		})
	}

	async function downloadFilled0619EPdf() {
		const validationErrors = validateBir0619EForm(form0619E)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 0619-E fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs0619EGenerating(true)
		try {
			const pdfBytes = await buildFilledBir0619E(form0619E, template0619EBytes ?? undefined)
			const url = URL.createObjectURL(pdf0619EBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-0619-e-${form0619E.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 0619-E downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 0619-E.")
		} finally {
			setIs0619EGenerating(false)
		}
	}

	async function save0619FRecord() {
		await saveCurrentDraft(
			form0619F,
			editing0619FRecordId,
			BIR_0619_F_TEMPLATE_URL,
			validateBir0619FForm(form0619F),
			() => setIs0619FOpen(false)
		)
	}

	async function downloadFilled0619FPdf() {
		const validationErrors = validateBir0619FForm(form0619F)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 0619-F fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs0619FGenerating(true)
		try {
			const pdfBytes = await buildFilledBir0619F(form0619F, template0619FBytes ?? undefined)
			const url = URL.createObjectURL(pdf0619FBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-0619-f-${form0619F.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 0619-F downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 0619-F.")
		} finally {
			setIs0619FGenerating(false)
		}
	}

	async function save1601FQRecord() {
		await saveCurrentDraft(
			form1601FQ,
			editing1601FQRecordId,
			BIR_1601_FQ_TEMPLATE_URL,
			validateBir1601FQForm(form1601FQ),
			() => setIs1601FQOpen(false)
		)
	}

	async function downloadFilled1601FQPdf() {
		const validationErrors = validateBir1601FQForm(form1601FQ)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-FQ fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1601FQGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1601FQ(form1601FQ, template1601FQBytes ?? undefined)
			const url = URL.createObjectURL(pdf1601FQBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1601-fq-${form1601FQ.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1601-FQ downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1601-FQ.")
		} finally {
			setIs1601FQGenerating(false)
		}
	}

	async function save1601CRecord() {
		await saveCurrentDraft(
			form1601C,
			editing1601CRecordId,
			BIR_1601_C_TEMPLATE_URL,
			validateBir1601CForm(form1601C),
			() => setIs1601COpen(false)
		)
	}

	async function downloadFilled1601CPdf() {
		const validationErrors = validateBir1601CForm(form1601C)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-C fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1601CGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1601C(form1601C, template1601CBytes ?? undefined)
			const url = URL.createObjectURL(pdf1601CBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1601-c-${form1601C.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1601-C downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1601-C.")
		} finally {
			setIs1601CGenerating(false)
		}
	}

	async function save1601EQRecord() {
		await saveCurrentDraft(
			form1601EQ,
			editing1601EQRecordId,
			BIR_1601_EQ_TEMPLATE_URL,
			validateBir1601EQForm(form1601EQ),
			() => setIs1601EQOpen(false)
		)
	}

	function submit1601EQRecord() {
		// A new return must be saved as a draft first; only a saved draft may be submitted.
		if (!editing1601EQRecordId) {
			toast.error("Save this 1601-EQ as a draft before submitting it.", {
				position: "top-center",
			})
			return
		}
		const recordId = editing1601EQRecordId
		setPendingConfirm({
			title: "Save this 1601-EQ as a final record?",
			description:
				"This saves the return as a final record in the system. It becomes read-only afterwards and can only be replaced by deleting it and creating a new one.",
			confirmLabel: "Save",
			run: async () => {
				setIs1601EQSubmitting(true)
				try {
					await saveCurrentDraft(
						form1601EQ,
						recordId,
						BIR_1601_EQ_TEMPLATE_URL,
						validateBir1601EQForm(form1601EQ),
						() => setIs1601EQOpen(false),
						true
					)
					await recordsQuery.refetch()
				} finally {
					setIs1601EQSubmitting(false)
				}
			},
		})
	}

	async function downloadFilled1601EQPdf() {
		const validationErrors = validateBir1601EQForm(form1601EQ)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-EQ fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1601EQGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1601EQ(form1601EQ, template1601EQBytes ?? undefined)
			const url = URL.createObjectURL(pdf1601EQBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1601-eq-${form1601EQ.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1601-EQ downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1601-EQ.")
		} finally {
			setIs1601EQGenerating(false)
		}
	}

	async function save1604CRecord() {
		await saveCurrentDraft(
			form1604C,
			editing1604CRecordId,
			BIR_1604_C_TEMPLATE_URL,
			validateBir1604CForm(form1604C),
			() => setIs1604COpen(false)
		)
	}

	async function downloadFilled1604CPdf() {
		const validationErrors = validateBir1604CForm(form1604C)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-C fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1604CGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1604C(form1604C, template1604CBytes ?? undefined)
			const url = URL.createObjectURL(pdf1604CBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1604-c-${form1604C.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1604-C downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1604-C.")
		} finally {
			setIs1604CGenerating(false)
		}
	}

	async function save1604ERecord() {
		await saveCurrentDraft(
			form1604E,
			editing1604ERecordId,
			BIR_1604_E_TEMPLATE_URL,
			validateBir1604EForm(form1604E),
			() => setIs1604EOpen(false)
		)
	}

	async function downloadFilled1604EPdf() {
		const validationErrors = validateBir1604EForm(form1604E)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-E fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1604EGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1604E(form1604E, template1604EBytes ?? undefined)
			const url = URL.createObjectURL(pdf1604EBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1604-e-${form1604E.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1604-E downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1604-E.")
		} finally {
			setIs1604EGenerating(false)
		}
	}

	async function save1604FRecord() {
		await saveCurrentDraft(
			form1604F,
			editing1604FRecordId,
			BIR_1604_F_TEMPLATE_URL,
			validateBir1604FForm(form1604F),
			() => setIs1604FOpen(false)
		)
	}

	async function downloadFilled1604FPdf() {
		const validationErrors = validateBir1604FForm(form1604F)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-F fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1604FGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1604F(form1604F, template1604FBytes ?? undefined)
			const url = URL.createObjectURL(pdf1604FBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1604-f-${form1604F.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1604-F downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1604-F.")
		} finally {
			setIs1604FGenerating(false)
		}
	}

	async function save1700Record() {
		await saveCurrentDraft(
			form1700,
			editing1700RecordId,
			BIR_1700_TEMPLATE_URL,
			validateBir1700Form(form1700),
			() => setIs1700Open(false)
		)
	}

	async function downloadFilled1700Pdf() {
		const validationErrors = validateBir1700Form(form1700)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1700 fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1700Generating(true)
		try {
			const pdfBytes = await buildFilledBir1700(form1700, template1700Bytes ?? undefined)
			const url = URL.createObjectURL(pdf1700BlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1700-${form1700.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1700 downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1700.")
		} finally {
			setIs1700Generating(false)
		}
	}

	async function save1701Record() {
		if (prefill1701.loading) return
		await saveCurrentDraft(
			form1701,
			editing1701RecordId,
			BIR_1701_TEMPLATE_URL,
			validateBir1701Form(form1701),
			() => close1701Form(false)
		)
	}

	async function downloadFilled1701Pdf() {
		if (prefill1701.loading) return
		if (prefill1701.error) {
			toast.error(
				"Reload company sources before downloading a filled return. The last source refresh failed."
			)
			return
		}
		const validationErrors = validateBir1701Form(form1701, true)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701 fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1701Generating(true)
		try {
			const pdfBytes = await buildFilledBir1701(form1701, template1701Bytes ?? undefined)
			const url = URL.createObjectURL(pdf1701BlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701-${form1701.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1701 downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701.")
		} finally {
			setIs1701Generating(false)
		}
	}

	async function save1701MsRecord() {
		await saveCurrentDraft(
			form1701Ms,
			editing1701MsRecordId,
			BIR_1701_MS_TEMPLATE_URL,
			validateBir1701MsForm(form1701Ms),
			() => setIs1701MsOpen(false)
		)
	}

	async function downloadFilled1701MsPdf() {
		const validationErrors = validateBir1701MsForm(form1701Ms)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701-MS fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1701MsGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1701Ms(form1701Ms, template1701MsBytes ?? undefined)
			const url = URL.createObjectURL(pdf1701MsBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701-ms-${form1701Ms.taxpayer.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1701-MS downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701-MS.")
		} finally {
			setIs1701MsGenerating(false)
		}
	}

	async function save1701ARecord() {
		await saveCurrentDraft(
			form1701A,
			editing1701ARecordId,
			BIR_1701A_TEMPLATE_URL,
			validateBir1701AForm(form1701A),
			() => setIs1701AOpen(false)
		)
	}

	async function downloadFilled1701APdf() {
		const validationErrors = validateBir1701AForm(form1701A)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701A fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1701AGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1701A(form1701A, template1701ABytes ?? undefined)
			const url = URL.createObjectURL(pdf1701ABlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701a-${form1701A.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1701A downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701A.")
		} finally {
			setIs1701AGenerating(false)
		}
	}

	async function save1701QRecord() {
		await saveCurrentDraft(
			form1701Q,
			editing1701QRecordId,
			BIR_1701Q_TEMPLATE_URL,
			validateBir1701QForm(form1701Q),
			() => setIs1701QOpen(false)
		)
	}

	async function downloadFilled1701QPdf() {
		const validationErrors = validateBir1701QForm(form1701Q)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701Q fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1701QGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1701Q(form1701Q, template1701QBytes ?? undefined)
			const url = URL.createObjectURL(pdf1701QBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701q-${form1701Q.taxpayer.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1701Q downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701Q.")
		} finally {
			setIs1701QGenerating(false)
		}
	}

	async function save1702QRecord() {
		await saveCurrentDraft(
			form1702Q,
			editing1702QRecordId,
			BIR_1702Q_TEMPLATE_URL,
			validateBir1702QForm(form1702Q),
			() => setIs1702QOpen(false)
		)
	}

	async function downloadFilled1702QPdf() {
		const validationErrors = validateBir1702QForm(form1702Q)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1702Q fields before downloading.", {
				position: "top-center",
			})
			return
		}

		setIs1702QGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1702Q(form1702Q, template1702QBytes ?? undefined)
			const url = URL.createObjectURL(pdf1702QBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1702q-${form1702Q.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			window.setTimeout(() => URL.revokeObjectURL(url), 1000)
			toast.success("Filled BIR Form 1702Q downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1702Q.")
		} finally {
			setIs1702QGenerating(false)
		}
	}

	const recordsByForm: Record<SharedBirFormSlug, readonly { status: BirFormDisplayStatus }[]> = {
		"0605": records,
		"0619-e": records0619E,
		"0619-f": records0619F,
		"1601-c": records1601C,
		"1601-eq": records1601EQ,
		"1601-fq": records1601FQ,
		"1604-c": records1604C,
		"1604-e": records1604E,
		"1604-f": records1604F,
		"1700": records1700,
		"1701": records1701,
		"1701-ms": records1701Ms,
		"1701a": records1701A,
		"1701q": records1701Q,
		"1702q": records1702Q,
	}
	const createActions: Record<SharedBirFormSlug, () => void> = {
		"0605": openCreateForm,
		"0619-e": openCreate0619EForm,
		"0619-f": openCreate0619FForm,
		"1601-c": openCreate1601CForm,
		"1601-eq": openCreate1601EQForm,
		"1601-fq": openCreate1601FQForm,
		"1604-c": openCreate1604CForm,
		"1604-e": openCreate1604EForm,
		"1604-f": openCreate1604FForm,
		"1700": openCreate1700Form,
		"1701": openCreate1701Form,
		"1701-ms": openCreate1701MsForm,
		"1701a": openCreate1701AForm,
		"1701q": openCreate1701QForm,
		"1702q": openCreate1702QForm,
	}
	const activeRecords = recordsByForm[formSlug]

	const filteredRecords = filterFormRecords(records, search, statusFilter)
	const filteredRecords0619E = filterFormRecords(records0619E, search, statusFilter)
	const filteredRecords0619F = filterFormRecords(records0619F, search, statusFilter)
	const filteredRecords1601FQ = filterFormRecords(records1601FQ, search, statusFilter)
	const filteredRecords1601C = filterFormRecords(records1601C, search, statusFilter)
	const filteredRecords1601EQ = filterFormRecords(records1601EQ, search, statusFilter)
	const filteredRecords1604C = filterFormRecords(records1604C, search, statusFilter)
	const filteredRecords1604E = filterFormRecords(records1604E, search, statusFilter)
	const filteredRecords1604F = filterFormRecords(records1604F, search, statusFilter)
	const filteredRecords1700 = filterFormRecords(records1700, search, statusFilter)
	const filteredRecords1701 = filterFormRecords(records1701, search, statusFilter)
	const filteredRecords1701Ms = filterFormRecords(records1701Ms, search, statusFilter)
	const filteredRecords1701A = filterFormRecords(records1701A, search, statusFilter)
	const filteredRecords1701Q = filterFormRecords(records1701Q, search, statusFilter)
	const filteredRecords1702Q = filterFormRecords(records1702Q, search, statusFilter)
	const activeFilteredRecordCount: Record<SharedBirFormSlug, number> = {
		"0605": filteredRecords.length,
		"0619-e": filteredRecords0619E.length,
		"0619-f": filteredRecords0619F.length,
		"1601-c": filteredRecords1601C.length,
		"1601-eq": filteredRecords1601EQ.length,
		"1601-fq": filteredRecords1601FQ.length,
		"1604-c": filteredRecords1604C.length,
		"1604-e": filteredRecords1604E.length,
		"1604-f": filteredRecords1604F.length,
		"1700": filteredRecords1700.length,
		"1701": filteredRecords1701.length,
		"1701-ms": filteredRecords1701Ms.length,
		"1701a": filteredRecords1701A.length,
		"1701q": filteredRecords1701Q.length,
		"1702q": filteredRecords1702Q.length,
	}

	return (
		<PsmsModulePage
			title={formMeta.title}
			description=""
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby Computerized Accounting System", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: formMeta.formNo },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Button
						type="button"
						onClick={createActions[formSlug]}
						disabled={
							recordsQuery.isPending ||
							recordsQuery.isError ||
							isSaving ||
							prefillMutation.isPending
						}
					>
						Create BIR Form {formMeta.formNo}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				{formSlug === "1601-eq" ? (
					<div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
						<Bir1601EQQuarterlyTracker
							onOpenQuarter={open1601EQFormForQuarter}
							onOpenRecord={open1601EQFormById}
						/>
						<Bir1601EQNoticeCard
							onOpenPeriod={open1601EQFormForPeriod}
							onOpenAmendedQuarter={openAmended1601EQForm}
							onOpenMonthly={openAmended0619EForm}
						/>
					</div>
				) : null}
				{formSlug === "1604-e" ? (
					<div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
						<Bir1604EAnnualTracker
							onOpenYear={open1604EFormForYear}
							onOpenRecord={open1604EFormById}
						/>
						<Bir1604ENoticeCard onOpenPeriod={openCreate1604EFormForPeriod} />
					</div>
				) : null}
				{formSlug === "0619-e" ? (
					<div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
						<Bir0619EMonthlyTracker
							onOpenMonth={open0619EFormForMonthKey}
							onOpenRecord={open0619EFormById}
						/>
						<Bir0619ENoticeCard
							amendedMonths={ewtLateDataMonthsMonthly}
							onOpenAmended={openAmended0619EForm}
							onOpenPeriod={openCreate0619EFormForMonth}
						/>
					</div>
				) : formSlug === "1601-eq" || formSlug === "1604-e" ? null : (
					<BirFilingReminderStrip formType={formMeta.formNo} />
				)}
				{recordsQuery.isError ? (
					<div
						role="alert"
						className="border-destructive text-destructive rounded-lg border p-4 text-sm"
					>
						Unable to load saved BIR forms.{" "}
						<Button variant="outline" size="sm" onClick={() => void recordsQuery.refetch()}>
							Retry
						</Button>
					</div>
				) : recordsQuery.isPending ? (
					<span role="status" className="sr-only">
						Loading saved forms…
					</span>
				) : activeFilteredRecordCount[formSlug] === 0 ? (
					<p role="status" className="text-muted-foreground rounded-lg border p-4 text-sm">
						{activeRecords.length
							? "No forms match these filters."
							: "No saved forms yet. Create a form to get started."}
					</p>
				) : null}

				<div className="space-y-3">
					<div className="space-y-3">
						<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
							<div className="flex items-center gap-2">
								<span className="text-muted-foreground text-xs">
									Showing {activeFilteredRecordCount[formSlug]} of {activeRecords.length}
								</span>
								{search || statusFilter !== "all" ? (
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => {
											setSearch("")
											setStatusFilter("all")
										}}
									>
										Reset filters
									</Button>
								) : null}
							</div>
						</div>
						<div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
							<div className="space-y-2">
								<Label htmlFor="bir-form-search">Search</Label>
								<Input
									id="bir-form-search"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search form no., taxpayer, TIN, or period"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="bir-form-status">Status</Label>
								<Select
									value={statusFilter}
									onValueChange={value =>
										setStatusFilter((value || "all") as "all" | BirFormDisplayStatus)
									}
								>
									<SelectTrigger id="bir-form-status" className="h-9 w-full">
										<SelectValue placeholder="Status" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">All statuses</SelectItem>
										<SelectItem value="Draft">Draft</SelectItem>
										<SelectItem value="Generated">Generated</SelectItem>
										<SelectItem value="Reviewed">Reviewed</SelectItem>
										<SelectItem value="Ready for Filing">Ready for Filing</SelectItem>
										<SelectItem value="Filed">Filed</SelectItem>
										<SelectItem value="Voided">Voided</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>
					</div>
				</div>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "0605"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year Ended</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "0605" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.taxpayerName || "No taxpayer entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{yearEndedLabel(record.data) || "-"}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {formatMoney(calculateTotalAmount(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEditForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "0619-f"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Month</th>
										<th className="px-4 py-3 text-right font-semibold">Total Remittance</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "0619-f" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords0619F.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{month0619FLabel(record.data) || "-"}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format0619FMoney(calculate0619FTotalRemittance(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit0619FForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "0619-e"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Month</th>
										<th className="px-4 py-3 text-right font-semibold">Total Remittance</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "0619-e" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords0619E.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{monthOfLabel(record.data) || "-"}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format0619EMoney(calculateTotalRemittance(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<BirFormRowMenu
													formNumber={record.formNo}
													state={rowMenuState(record.status)}
													busy={setBirFormStatus.isPending || deleteBirForm.isPending}
													onOpen={() => openEdit0619EForm(record)}
													onSaveFinal={() => void submitSaved0619E(record)}
													onPrint={() =>
														void runPdfAction(
															() => prepare0619EPdf(record),
															`${record.formNo}.pdf`,
															"print"
														)
													}
													onDownload={() =>
														void runPdfAction(
															() => prepare0619EPdf(record),
															`${record.formNo}.pdf`,
															"download"
														)
													}
													onDelete={() => void deleteSaved0619E(record)}
												/>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1601-fq"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Due</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1601-fq" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1601FQ.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{quarterLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1601FQMoney(calculateTotalAmountDue(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1601FQForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1601-c"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Month</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Due</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1601-c" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1601C.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{month1601CLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1601CMoney(calculate1601CTotalAmountDue(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<BirFormRowActions
													formNumber={record.formNo}
													disabled={setBirFormStatus.isPending || deleteBirForm.isPending}
												>
													<DropdownMenuItem onClick={() => openEdit1601CForm(record)}>
														<HugeiconsIcon
															icon={canEditForm(record.status) ? Edit : Eye}
															className="mr-2 h-4 w-4"
															aria-hidden="true"
														/>
														{canEditForm(record.status) ? "Edit Form" : "Open Form"}
													</DropdownMenuItem>
													{canEditForm(record.status) && (
														<DropdownMenuItem
															onClick={() => confirmSaveAsFinalRecord(record, "1601-C")}
														>
															<HugeiconsIcon
																icon={TaskDone01Icon}
																className="mr-2 h-4 w-4"
																aria-hidden="true"
															/>
															Save as final record
														</DropdownMenuItem>
													)}
													{record.status === "Filed" && (
														<>
															<DropdownMenuSeparator />
															<DropdownMenuItem
																variant="destructive"
																disabled={deleteBirForm.isPending}
																onClick={() => confirmDeleteFiledRecord(record, "1601-C")}
															>
																<HugeiconsIcon
																	icon={Delete02Icon}
																	className="mr-2 h-4 w-4"
																	aria-hidden="true"
																/>
																Delete
															</DropdownMenuItem>
														</>
													)}
												</BirFormRowActions>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1601-eq"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Due</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1601-eq" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1601EQ.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{quarter1601EQLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1601EQMoney(calculate1601EQTotalAmountDue(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<BirFormRowMenu
													formNumber={record.formNo}
													state={rowMenuState(record.status)}
													busy={setBirFormStatus.isPending || deleteBirForm.isPending}
													onOpen={() => openEdit1601EQForm(record)}
													onSaveFinal={() => confirmSaveAsFinalRecord(record, "1601-EQ")}
													onPrint={() =>
														void runPdfAction(
															() => prepare1601EQPdf(record),
															`${record.formNo}.pdf`,
															"print"
														)
													}
													onDownload={() =>
														void runPdfAction(
															() => prepare1601EQPdf(record),
															`${record.formNo}.pdf`,
															"download"
														)
													}
													onDelete={() => confirmDeleteFiledRecord(record, "1601-EQ")}
												/>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1604-c"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Remitted</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1604-c" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1604C.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{year1604CLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1604CMoney(calculate1604CTotalAmountRemitted(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1604CForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1604-e"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Remitted</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1604-e" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1604E.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{year1604ELabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1604EMoney(calculate1604EGrandRemittanceTotal(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<BirFormRowMenu
													formNumber={record.formNo}
													state={rowMenuState(record.status)}
													busy={setBirFormStatus.isPending || deleteBirForm.isPending}
													onOpen={() => openEdit1604EForm(record)}
													onSaveFinal={() => confirmSaveAsFinalRecord(record, "1604-E")}
													onPrint={() =>
														void runPdfAction(
															() => prepare1604EPdf(record),
															`${record.formNo}.pdf`,
															"print"
														)
													}
													onDownload={() =>
														void runPdfAction(
															() => prepare1604EPdf(record),
															`${record.formNo}.pdf`,
															"download"
														)
													}
													onDelete={() => confirmDeleteFiledRecord(record, "1604-E")}
												/>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1604-f"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Remitted</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1604-f" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1604F.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{year1604FLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1604FMoney(calculate1604FGrandRemittanceTotal(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1604FForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1700"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1700" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1700.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">{record.data.taxpayerName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">{year1700Label(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1700Amount(calculate1700AggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1700Form(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1701"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1701" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1701.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">{record.data.taxpayerName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">{record.data.year}</td>
											<td className="px-4 py-4 text-right align-top">
												{Object.keys(validateBir1701Form(record.data, true)).length
													? "Pending review"
													: `PHP ${format1701Amount(calculate1701AggregatePayable(record.data))}`}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1701Form(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1701-ms"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1701-ms" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1701Ms.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">{record.data.taxpayer.name}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayer.tin}</td>
											<td className="px-4 py-4 align-top">{record.data.year}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1701MsAmount(calculate1701MsAggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1701MsForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1701a"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1701a" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1701A.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">{record.data.taxpayerName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">{record.data.year}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1701AAmount(calculate1701AAggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1701AForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1701q"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year / Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1701q" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1701Q.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">{record.data.taxpayer.name}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayer.tin}</td>
											<td className="px-4 py-4 align-top">
												{record.data.year} /{" "}
												{record.data.quarter === "first"
													? "Q1"
													: record.data.quarter === "second"
														? "Q2"
														: "Q3"}
											</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1701QAmount(calculate1701QAggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<RowActionsMenu label={`Actions for ${record.formNo}`}>
													<Button
														type="button"
														variant="outline"
														size="sm"
														onClick={() => openEdit1701QForm(record)}
													>
														Open Form
													</Button>
												</RowActionsMenu>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Card
					className="gap-0 overflow-hidden rounded-lg py-0 shadow-none"
					hidden={formSlug !== "1702q"}
				>
					<CardContent className="p-0">
						<RecordTableViewport className="overflow-x-auto">
							<table className="w-full min-w-[840px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>

										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year / Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{recordsQuery.isPending && formSlug === "1702q" ? (
										<TableSkeletonRows columnCount={7} />
									) : null}
									{filteredRecords1702Q.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>

											<td className="px-4 py-4 align-top">{record.data.registeredName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">
												{record.data.yearEndedYear} /{" "}
												{record.data.quarter === "first"
													? "Q1"
													: record.data.quarter === "second"
														? "Q2"
														: "Q3"}
											</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1702QAmount(calculate1702QTotalAmountPayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<BirFormRowActions
													formNumber={record.formNo}
													disabled={setBirFormStatus.isPending || deleteBirForm.isPending}
												>
													<DropdownMenuItem onClick={() => openEdit1702QForm(record)}>
														<HugeiconsIcon
															icon={canEditForm(record.status) ? Edit : Eye}
															className="mr-2 h-4 w-4"
															aria-hidden="true"
														/>
														{canEditForm(record.status) ? "Edit Form" : "Open Form"}
													</DropdownMenuItem>
													{canEditForm(record.status) && (
														<DropdownMenuItem
															onClick={() => confirmSaveAsFinalRecord(record, "1702Q")}
														>
															<HugeiconsIcon
																icon={TaskDone01Icon}
																className="mr-2 h-4 w-4"
																aria-hidden="true"
															/>
															Save as final record
														</DropdownMenuItem>
													)}
													{record.status === "Filed" && (
														<>
															<DropdownMenuSeparator />
															<DropdownMenuItem
																variant="destructive"
																disabled={deleteBirForm.isPending}
																onClick={() => confirmDeleteFiledRecord(record, "1702Q")}
															>
																<HugeiconsIcon
																	icon={Delete02Icon}
																	className="mr-2 h-4 w-4"
																	aria-hidden="true"
																/>
																Delete
															</DropdownMenuItem>
														</>
													)}
												</BirFormRowActions>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</RecordTableViewport>
					</CardContent>
				</Card>

				<Bir0605FormModal
					open={isFormOpen}
					editing={Boolean(editingRecordId)}
					form={form}
					onFormChange={setForm}
					onOpenChange={closeForm}
					onSave={saveRecord}
					onDownload={() => void downloadFilledPdf()}
					isGenerating={isGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editingRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editingRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={previewSource}
					previewError={previewError}
				/>
				<Bir0619EFormModal
					open={is0619EOpen}
					editing={Boolean(editing0619ERecordId)}
					form={form0619E}
					inputsLocked={inputsLocked0619E}
					onFormChange={setForm0619E}
					onOpenChange={close0619EForm}
					onSave={save0619ERecord}
					onSubmit={submit0619ERecord}
					onDownload={() => void downloadFilled0619EPdf()}
					isGenerating={is0619EGenerating}
					isSaving={isSaving}
					isSubmitting={is0619ESubmitting}
					readOnly={Boolean(
						editing0619ERecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing0619ERecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview0619ESource}
					previewError={preview0619EError}
					amendmentNotice={
						filed0619EForMonth
							? `${filingMonthLabelMonthly(form0619E.monthOf)} already has a submitted 0619-E (${filed0619EForMonth.formNo}). This filing falls outside that filed remittance, so it must be filed as an amendment.`
							: null
					}
				/>
				<Bir0619FFormModal
					open={is0619FOpen}
					editing={Boolean(editing0619FRecordId)}
					form={form0619F}
					onFormChange={setForm0619F}
					onOpenChange={close0619FForm}
					onSave={save0619FRecord}
					onDownload={() => void downloadFilled0619FPdf()}
					isGenerating={is0619FGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing0619FRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing0619FRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview0619FSource}
					previewError={preview0619FError}
				/>
				<Bir1601FQFormModal
					open={is1601FQOpen}
					editing={Boolean(editing1601FQRecordId)}
					form={form1601FQ}
					onFormChange={setForm1601FQ}
					onOpenChange={close1601FQForm}
					onSave={save1601FQRecord}
					onDownload={() => void downloadFilled1601FQPdf()}
					isGenerating={is1601FQGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1601FQRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1601FQRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1601FQSource}
					previewError={preview1601FQError}
				/>
				<Bir1601CFormModal
					open={is1601COpen}
					editing={Boolean(editing1601CRecordId)}
					form={form1601C}
					onFormChange={setForm1601C}
					onOpenChange={close1601CForm}
					onSave={save1601CRecord}
					onDownload={() => void downloadFilled1601CPdf()}
					isGenerating={is1601CGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1601CRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1601CRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1601CSource}
					previewError={preview1601CError}
				/>
				<Bir1601EQFormModal
					open={is1601EQOpen}
					editing={Boolean(editing1601EQRecordId)}
					form={form1601EQ}
					onFormChange={setForm1601EQ}
					onOpenChange={close1601EQForm}
					onSave={save1601EQRecord}
					onSubmit={submit1601EQRecord}
					onDownload={() => void downloadFilled1601EQPdf()}
					isGenerating={is1601EQGenerating}
					isSaving={isSaving}
					isSubmitting={is1601EQSubmitting}
					readOnly={Boolean(
						editing1601EQRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1601EQRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1601EQSource}
					previewError={preview1601EQError}
					blockedReason={blocked1601EQ}
				/>
				<Bir1604CFormModal
					open={is1604COpen}
					editing={Boolean(editing1604CRecordId)}
					form={form1604C}
					onFormChange={setForm1604C}
					onOpenChange={close1604CForm}
					onSave={save1604CRecord}
					onDownload={() => void downloadFilled1604CPdf()}
					isGenerating={is1604CGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1604CRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1604CRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1604CSource}
					previewError={preview1604CError}
				/>
				<Bir1604EFormModal
					open={is1604EOpen}
					editing={Boolean(editing1604ERecordId)}
					form={form1604E}
					onFormChange={setForm1604E}
					onOpenChange={close1604EForm}
					onSave={save1604ERecord}
					onDownload={() => void downloadFilled1604EPdf()}
					isGenerating={is1604EGenerating}
					isSaving={isSaving}
					quarterlyRemittances={annualPreview1604E.data?.quarterlyRemittances}
					readOnly={Boolean(
						editing1604ERecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1604ERecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1604ESource}
					previewError={preview1604EError}
					blockedReason={blocked1604E}
				/>
				<Bir1604FFormModal
					open={is1604FOpen}
					editing={Boolean(editing1604FRecordId)}
					form={form1604F}
					onFormChange={setForm1604F}
					onOpenChange={close1604FForm}
					onSave={save1604FRecord}
					onDownload={() => void downloadFilled1604FPdf()}
					isGenerating={is1604FGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1604FRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1604FRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1604FSource}
					previewError={preview1604FError}
				/>
				<Bir1700FormModal
					open={is1700Open}
					editing={Boolean(editing1700RecordId)}
					form={form1700}
					onFormChange={setForm1700}
					onOpenChange={close1700Form}
					onSave={save1700Record}
					onDownload={() => void downloadFilled1700Pdf()}
					isGenerating={is1700Generating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1700RecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1700RecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1700Source}
					previewError={preview1700Error}
				/>
				<Bir1701FormModal
					open={is1701Open}
					editing={Boolean(editing1701RecordId)}
					form={form1701}
					onFormChange={prefill1701.change}
					sourceLoading={prefill1701.loading}
					sourceError={prefill1701.error}
					sourcePeriodChanged={prefill1701.periodChanged}
					onReloadSources={() => void prefill1701.refresh()}
					onOpenChange={close1701Form}
					onSave={save1701Record}
					onDownload={() => void downloadFilled1701Pdf()}
					isGenerating={is1701Generating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1701RecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1701RecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1701Source}
					previewError={preview1701Error}
				/>
				<Bir1701MsFormModal
					open={is1701MsOpen}
					editing={Boolean(editing1701MsRecordId)}
					form={form1701Ms}
					onFormChange={setForm1701Ms}
					onOpenChange={close1701MsForm}
					onSave={save1701MsRecord}
					onDownload={() => void downloadFilled1701MsPdf()}
					isGenerating={is1701MsGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1701MsRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1701MsRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1701MsSource}
					previewError={preview1701MsError}
				/>
				<Bir1701AFormModal
					open={is1701AOpen}
					editing={Boolean(editing1701ARecordId)}
					form={form1701A}
					onFormChange={setForm1701A}
					onOpenChange={close1701AForm}
					onSave={save1701ARecord}
					onDownload={() => void downloadFilled1701APdf()}
					isGenerating={is1701AGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1701ARecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1701ARecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1701ASource}
					previewError={preview1701AError}
				/>
				<Bir1701QFormModal
					open={is1701QOpen}
					editing={Boolean(editing1701QRecordId)}
					form={form1701Q}
					onFormChange={setForm1701Q}
					onOpenChange={close1701QForm}
					onSave={save1701QRecord}
					onDownload={() => void downloadFilled1701QPdf()}
					isGenerating={is1701QGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1701QRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1701QRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1701QSource}
					previewError={preview1701QError}
				/>
				<Bir1702QFormModal
					open={is1702QOpen}
					editing={Boolean(editing1702QRecordId)}
					form={form1702Q}
					onFormChange={setForm1702Q}
					onOpenChange={close1702QForm}
					onSave={save1702QRecord}
					onDownload={() => void downloadFilled1702QPdf()}
					isGenerating={is1702QGenerating}
					isSaving={isSaving}
					readOnly={Boolean(
						editing1702QRecordId &&
						!persistedRecords.some(
							record =>
								String(record.id) === editing1702QRecordId &&
								["draft", "generated"].includes(record.status)
						)
					)}
					previewSource={preview1702QSource}
					previewError={preview1702QError}
				/>
				<BirFormConfirmDialog request={pendingConfirm} onClose={() => setPendingConfirm(null)} />
			</div>
		</PsmsModulePage>
	)
}
