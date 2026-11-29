"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import { RowActionsMenu } from "@/core/components/ui/row-actions-menu"
import { useAuth } from "@/services/better-auth/context/auth-provider"
import { useRealtimeWorkspace } from "@/services/realtime/workspace-context"
import {
	calculateBir2307Totals,
	createDefaultBir2307FormData,
	isBir2307RowEntered,
	normalizeBir2307FormData,
	validateBir2307FormData,
	type Bir2307FormData,
} from "@/app/(site)/(workspace)/accounting/bir-forms/2307-model"
import {
	generateBir2307Pdf,
	loadBir2307Template,
	pdf2307BlobFromBytes,
} from "@/app/(site)/(workspace)/accounting/bir-forms/2307-pdf"

import {
	useBir2307Autofill,
	useBir2307BookLines,
	useBir2307Detail,
	useBir2307List,
	useBir2307Mutations,
	useBir2307Sources,
	type Bir2307AutofillGroup,
	type Bir2307BookAllocation,
	type Bir2307BookLine,
	type Bir2307Direction,
	type Bir2307Record,
} from "../api/use-bir-2307"
import {
	bookAllocationSignature,
	bookFactsSignature,
	draftBookAllocations,
	reviewedBookAllocations,
	type BookAllocationDraft,
} from "../lib/book-allocations"
import {
	bir2307FurnishingDate,
	bir2307Period,
	currentBir2307Period,
} from "../lib/certificate-period"
import {
	canonicalCertificateTin,
	certificateParty,
	printableCertificateSignature,
	refreshedCertificate,
	sameCertificateParty,
	type CertificateParty,
} from "../lib/certificate-state"
import { AutomaticPreparation } from "./automatic-preparation"
import { Bir2307Modal } from "./bir-2307-modal"
import { BookAllocationReview } from "./book-allocation-review"

const fingerprint = (
	form: Bir2307FormData,
	reference: string,
	sourceIds: number[],
	sourceHash?: string
) =>
	JSON.stringify({
		form,
		reference,
		sourceIds: [...sourceIds].sort((a, b) => a - b),
		sourceHash: sourceHash ?? null,
	})
const revisionOf = (record: Bir2307Record) => {
	const date = new Date(record.updatedAt)
	if (Number.isNaN(date.getTime()))
		throw new Error("Reload the saved certificate before continuing.")
	return date.toISOString()
}
type CertificateOperation = { revision: number; recordId: number | null }
const statusLabel = (status: string, direction: Bir2307Direction) =>
	status === "submitted"
		? direction === "sales"
			? "Received"
			: "Issued"
		: status.charAt(0).toUpperCase() + status.slice(1)
const currency = (value: number) =>
	new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(value)

function recordTax(record: Bir2307Record) {
	try {
		const form = normalizeBir2307FormData(record.formData)
		return currency(
			calculateBir2307Totals(form.incomeRows).taxWithheld +
				calculateBir2307Totals(form.businessRows).taxWithheld
		)
	} catch {
		return "Needs review"
	}
}

export function Bir2307Workspace({ direction }: { direction: Bir2307Direction }) {
	const identity = useRealtimeWorkspace()
	return (
		<ScopedBir2307Workspace
			key={`${identity?.userId}:${identity?.companyId}:${direction}`}
			direction={direction}
		/>
	)
}

function ScopedBir2307Workspace({ direction }: { direction: Bir2307Direction }) {
	const identity = useRealtimeWorkspace()
	const { session } = useAuth()
	const user = session?.user as
		| { role?: string; isAdmin?: boolean; workspaceRole?: string; isReadOnlyWorkspace?: boolean }
		| undefined
	const canWrite = Boolean(
		user &&
		!user.isReadOnlyWorkspace &&
		user.workspaceRole !== "viewer" &&
		(user.isAdmin === true || user.role === "accountant")
	)
	const list = useBir2307List(direction)
	const mutations = useBir2307Mutations()
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState("all")
	const [open, setOpen] = useState(false)
	const [recordId, setRecordId] = useState<number | null>(null)
	const [recordRevision, setRecordRevision] = useState<string | null>(null)
	const [loadingRecord, setLoadingRecord] = useState(false)
	const [internalNumber, setInternalNumber] = useState<string | null>(null)
	const [status, setStatus] = useState("draft")
	const [form, setForm] = useState(() => createDefaultBir2307FormData(direction))
	const [reference, setReference] = useState("")
	const [savedFingerprint, setSavedFingerprint] = useState<string | null>(null)
	const [initialPeriod] = useState(() => currentBir2307Period())
	const [automaticYear, setAutomaticYear] = useState(String(initialPeriod.year))
	const [automaticQuarter, setAutomaticQuarter] = useState(initialPeriod.quarter)
	const [automaticBusy, setAutomaticBusy] = useState(false)
	const [automaticError, setAutomaticError] = useState<string | null>(null)
	const [automaticNotice, setAutomaticNotice] = useState<string | null>(null)
	const automaticPending = useRef(false)
	const automaticOperation = useRef(0)
	const [year, setYear] = useState(String(initialPeriod.year))
	const [quarter, setQuarter] = useState(initialPeriod.quarter)
	const [selectedSources, setSelectedSources] = useState<number[]>([])
	const [sourceIds, setSourceIds] = useState<number[]>([])
	const [sourceHash, setSourceHash] = useState<string | undefined>()
	const [sourceReferences, setSourceReferences] = useState<string[]>([])
	const [linkedParty, setLinkedParty] = useState<CertificateParty | null>(null)
	const [preparationMode, setPreparationMode] = useState<"manual" | "books">("manual")
	const [bookAllocations, setBookAllocations] = useState<Bir2307BookAllocation[]>([])
	const [bookDrafts, setBookDrafts] = useState<BookAllocationDraft[]>([])
	const [bookSnapshots, setBookSnapshots] = useState<Bir2307BookLine[]>([])
	const [prepared, setPrepared] = useState(false)
	const [automaticPreview, setAutomaticPreview] = useState(false)
	const [automaticCertificate, setAutomaticCertificate] = useState(false)
	const [warnings, setWarnings] = useState<string[]>([])
	const [error, setError] = useState<string | null>(null)
	const [notice, setNotice] = useState<string | null>(null)
	const [busy, setBusy] = useState(false)
	const [isPreparing, setIsPreparing] = useState(false)
	const [showValidation, setShowValidation] = useState(false)
	const [template, setTemplate] = useState<ArrayBuffer | null>(null)
	const [blankPreview, setBlankPreview] = useState("")
	const [filledPreview, setFilledPreview] = useState<{ signature: string; url: string } | null>(
		null
	)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [templateRevision, setTemplateRevision] = useState(0)
	const operation = useRef(0)
	const pending = useRef(false)
	const preparing = useRef(false)
	const openRef = useRef(false)
	const activeRecordId = useRef<number | null>(null)
	const detail = useBir2307Detail(direction, recordId, open && loadingRecord)
	const period = bir2307Period(year, quarter)
	const furnishingDate = bir2307FurnishingDate(year, quarter)
	const automaticPeriod = bir2307Period(automaticYear, automaticQuarter)
	const automatic = useBir2307Autofill(
		{
			direction,
			year: automaticPeriod?.year ?? initialPeriod.year,
			quarter: automaticQuarter as 1 | 2 | 3 | 4,
		},
		canWrite && automaticPeriod !== null
	)
	const sources = useBir2307Sources(
		{ direction, year: period?.year ?? initialPeriod.year, quarter: quarter as 1 | 2 | 3 | 4 },
		open &&
			!loadingRecord &&
			period !== null &&
			!["reviewed", "finalized", "submitted", "voided"].includes(status) &&
			canWrite
	)
	const books = useBir2307BookLines(
		{ direction, year: period?.year ?? initialPeriod.year, quarter: quarter as 1 | 2 | 3 | 4 },
		open &&
			!loadingRecord &&
			preparationMode === "books" &&
			period !== null &&
			canWrite &&
			status === "draft"
	)
	const signature = useMemo(() => JSON.stringify(form), [form])
	const selectionChanged =
		[...selectedSources].sort((a, b) => a - b).join(",") !==
		[...sourceIds].sort((a, b) => a - b).join(",")
	const dirty =
		savedFingerprint !== fingerprint(form, reference, sourceIds, sourceHash) || selectionChanged
	const readOnly =
		automaticPreview ||
		!canWrite ||
		["reviewed", "finalized", "submitted", "voided"].includes(status)
	const effectiveStatus = !readOnly && dirty && status === "reviewed" ? "draft" : status
	const errors = showValidation ? validateBir2307FormData(form) : {}
	const availableSources = sources.data?.sources ?? []
	const selectedRows = availableSources.filter(source => selectedSources.includes(source.id))
	const otherPartyPrefix = direction === "sales" ? "payor" : "payee"
	const enteredParty = certificateParty({
		partyTin: form[`${otherPartyPrefix}Tin`],
		partyName: form[`${otherPartyPrefix}Name`],
	})
	const preservedParty = linkedParty
		? { ...linkedParty, partyTin: enteredParty?.partyTin ?? linkedParty.partyTin }
		: prepared
			? enteredParty
			: null
	const unverifiedEnteredParty =
		prepared &&
		!preservedParty &&
		[...form.incomeRows, ...form.businessRows].some(isBir2307RowEntered)
	const pinnedParty = preservedParty ?? certificateParty(selectedRows[0])
	const unavailableSources =
		sources.data && !sources.isError
			? selectedSources.filter(id => !availableSources.some(source => source.id === id))
			: []
	const mismatchedSources = pinnedParty
		? selectedRows.filter(source => !sameCertificateParty(pinnedParty, source))
		: []
	const bookFactsChanged = Boolean(
		bookAllocations.length &&
		preparationMode === "books" &&
		books.data &&
		!books.isError &&
		bookAllocations.some(allocation => {
			const current = books.data.lines.find(line => line.id === allocation.journalLineId)
			const saved = bookSnapshots.find(line => line.id === allocation.journalLineId)
			return !current || !saved || bookFactsSignature(current) !== bookFactsSignature(saved)
		})
	)
	const bookChangesPending =
		preparationMode === "books"
			? !bookAllocations.length ||
				bookAllocationSignature(bookDrafts) !== bookAllocationSignature(bookAllocations) ||
				bookFactsChanged
			: bookAllocations.length > 0
	const sourceChangesPending =
		!readOnly &&
		(selectionChanged ||
			unavailableSources.length > 0 ||
			mismatchedSources.length > 0 ||
			bookChangesPending)
	const records = useMemo(
		() =>
			(list.data ?? []).flatMap(record => {
				try {
					if (
						record.companyId !== identity?.companyId ||
						record.formType !== "2307" ||
						record.formData.direction !== direction
					)
						return []
					return [record]
				} catch (error) {
					console.warn(
						`[2307] skipped certificate ${record?.id ?? "unknown"} (${error instanceof Error ? error.name : "Error"})`
					)
					return []
				}
			}),
		[list.data, identity?.companyId, direction]
	)
	const filtered = records.filter(
		record =>
			(statusFilter === "all" || record.status === statusFilter) &&
			`${record.formNumber} ${record.formData.certificateReference ?? ""} ${direction === "sales" ? record.formData.payorName : record.formData.payeeName} ${record.periodStart} ${record.periodEnd}`
				.toLowerCase()
				.includes(search.trim().toLowerCase())
	)

	const applyRecord = useCallback(
		(record: Bir2307Record) => {
			if (record.companyId !== identity?.companyId || record.formData.direction !== direction)
				throw new Error(
					"The certificate belongs to a different workspace or direction. Reload before continuing."
				)
			const next = normalizeBir2307FormData(record.formData, direction)
			const nextReference = String(record.formData.certificateReference ?? "")
			setRecordId(record.id)
			activeRecordId.current = record.id
			setRecordRevision(revisionOf(record))
			setInternalNumber(record.formNumber)
			setStatus(record.status)
			setForm(next)
			setAutomaticPreview(false)
			setAutomaticCertificate(record.formData.automatic === true)
			setReference(nextReference)
			setYear(String(record.formData.year ?? record.filingYear))
			setQuarter(
				Number(record.formData.quarter) ||
					Math.floor((Number(next.periodFrom.slice(5, 7)) - 1) / 3) + 1
			)
			const ids = Array.isArray(record.formData.sourceIds)
				? record.formData.sourceIds.filter((id): id is number => typeof id === "number")
				: []
			setSourceIds(ids)
			setSelectedSources(ids)
			setSourceHash(
				typeof record.formData.sourceHash === "string" ? record.formData.sourceHash : undefined
			)
			const allocations = Array.isArray(record.formData.bookAllocations)
				? (record.formData.bookAllocations as Bir2307BookAllocation[])
				: []
			setBookAllocations(allocations)
			const savedBookLines = Array.isArray(record.formData.bookSnapshots)
				? (record.formData.bookSnapshots as Bir2307BookLine[])
				: []
			setBookDrafts(draftBookAllocations(allocations, savedBookLines))
			setBookSnapshots(savedBookLines)
			setPreparationMode(allocations.length ? "books" : "manual")
			setSavedFingerprint(
				fingerprint(
					next,
					nextReference,
					ids,
					typeof record.formData.sourceHash === "string" ? record.formData.sourceHash : undefined
				)
			)
			const snapshots = Array.isArray(record.formData.sourceSnapshots)
				? record.formData.sourceSnapshots
				: []
			const other = direction === "sales" ? "payor" : "payee"
			const savedParty = snapshots.map(certificateParty).find(value => value !== null)
			setLinkedParty(
				savedParty
					? {
							...savedParty,
							partyTin: canonicalCertificateTin(next[`${other}Tin`])
								? next[`${other}Tin`]
								: savedParty.partyTin,
						}
					: certificateParty({ partyTin: next[`${other}Tin`], partyName: next[`${other}Name`] })
			)
			setSourceReferences(
				snapshots.flatMap(value =>
					value &&
					typeof value === "object" &&
					"reference" in value &&
					typeof value.reference === "string"
						? [value.reference]
						: []
				)
			)
			setPrepared(true)
			setLoadingRecord(false)
		},
		[identity?.companyId, direction]
	)

	useEffect(() => {
		if (
			!open ||
			!loadingRecord ||
			detail.isFetching ||
			detail.isError ||
			!detail.data ||
			detail.data.id !== recordId
		)
			return
		try {
			applyRecord(detail.data)
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Unable to open this certificate.")
			setLoadingRecord(false)
		}
	}, [open, loadingRecord, detail.data, detail.isFetching, detail.isError, recordId, applyRecord])
	useEffect(
		() => () => {
			operation.current++
			automaticOperation.current++
			openRef.current = false
		},
		[]
	)

	useEffect(() => {
		if (!open) return
		const controller = new AbortController()
		let objectUrl = ""
		setTemplate(null)
		setBlankPreview("")
		setPreviewError(null)
		void loadBir2307Template(controller.signal)
			.then(bytes => {
				if (controller.signal.aborted) return
				objectUrl = URL.createObjectURL(pdf2307BlobFromBytes(new Uint8Array(bytes)))
				setTemplate(bytes)
				setBlankPreview(objectUrl)
			})
			.catch(cause => {
				if (!controller.signal.aborted)
					setPreviewError(
						cause instanceof Error ? cause.message : "Unable to load the official PDF template."
					)
			})
		return () => {
			controller.abort()
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [open, templateRevision])
	useEffect(() => {
		if (!open || !template || !prepared) return
		let active = true
		let objectUrl = ""
		const timer = window.setTimeout(() => {
			void generateBir2307Pdf(form, { templateBytes: template, preview: true })
				.then(bytes => {
					if (!active) return
					objectUrl = URL.createObjectURL(pdf2307BlobFromBytes(bytes))
					setFilledPreview({ signature, url: objectUrl })
					setPreviewError(null)
				})
				.catch(cause => {
					if (active)
						setPreviewError(
							cause instanceof Error
								? cause.message
								: "Review entered fields to update the PDF preview."
						)
				})
		}, 180)
		return () => {
			active = false
			window.clearTimeout(timer)
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [open, template, prepared, form, signature])

	function resetPreparation() {
		operation.current++
		setPrepared(false)
		setAutomaticPreview(false)
		setAutomaticCertificate(false)
		setSourceIds([])
		setSourceHash(undefined)
		setSourceReferences([])
		setLinkedParty(null)
		setPreparationMode("manual")
		setBookAllocations([])
		setBookDrafts([])
		setBookSnapshots([])
		setWarnings([])
		setError(null)
		setNotice(null)
		setShowValidation(false)
		setForm(createDefaultBir2307FormData(direction))
		setReference("")
		setSavedFingerprint(null)
		setFilledPreview(null)
		if (template) setPreviewError(null)
	}
	function close(next: boolean) {
		if (pending.current && !preparing.current) return
		if (!next) {
			operation.current++
			openRef.current = false
			setLoadingRecord(false)
			setPrepared(false)
			pending.current = false
			preparing.current = false
			setBusy(false)
			setIsPreparing(false)
		}
		setOpen(next)
	}
	function start() {
		if (!canWrite || pending.current || automaticPending.current) return
		resetPreparation()
		setRecordId(null)
		activeRecordId.current = null
		setRecordRevision(null)
		setInternalNumber(null)
		setStatus("draft")
		setSelectedSources([])
		setYear(String(initialPeriod.year))
		setQuarter(initialPeriod.quarter)
		setLoadingRecord(false)
		openRef.current = true
		setOpen(true)
	}
	function openRecord(record: Bir2307Record) {
		if (pending.current || automaticPending.current) return
		resetPreparation()
		setRecordId(record.id)
		activeRecordId.current = record.id
		setRecordRevision(null)
		setInternalNumber(record.formNumber)
		setStatus(record.status)
		setYear(String(record.formData.year ?? record.filingYear))
		setQuarter(Number(record.formData.quarter) || initialPeriod.quarter)
		setSelectedSources([])
		setLoadingRecord(true)
		openRef.current = true
		setOpen(true)
	}
	function openAutomaticGroup(group: Bir2307AutofillGroup) {
		if (!canWrite || automaticPending.current || pending.current || !automaticPeriod) return
		resetPreparation()
		const result = group.prefill
		setRecordId(null)
		activeRecordId.current = null
		setRecordRevision(null)
		setInternalNumber(null)
		setStatus("draft")
		setYear(String(automaticPeriod.year))
		setQuarter(automaticQuarter)
		setForm(normalizeBir2307FormData(result.formData, direction))
		setSourceIds(result.sourceIds)
		setSelectedSources(result.sourceIds)
		setSourceHash(result.sourceHash)
		setSourceReferences(result.sourceSnapshots.map(source => source.reference))
		setBookAllocations(result.bookAllocations)
		setBookDrafts(draftBookAllocations(result.bookAllocations, result.bookSnapshots))
		setBookSnapshots(result.bookSnapshots)
		setPreparationMode(result.bookAllocations.length ? "books" : "manual")
		setWarnings([...group.missingFacts, ...result.warnings])
		setPrepared(true)
		setAutomaticPreview(true)
		setAutomaticCertificate(true)
		setLoadingRecord(false)
		setNotice(
			group.ready
				? "Filled from saved transaction facts for review. Close this preview and prepare the ready drafts to save certificates. Nothing has been saved, signed, received or issued."
				: "Known details are filled from saved records; unknown withholding facts remain blank. Complete the missing facts on the source transactions, then refresh. This preview cannot be saved or downloaded as a completed certificate."
		)
		openRef.current = true
		setOpen(true)
	}
	async function prepareReadyDrafts() {
		if (!canWrite || !automaticPeriod || automaticPending.current || open || pending.current) return
		const revision = ++automaticOperation.current
		automaticPending.current = true
		setAutomaticBusy(true)
		setAutomaticError(null)
		setAutomaticNotice(null)
		let saved = 0
		const failures: string[] = []
		try {
			const refreshed = await automatic.refetch()
			if (revision !== automaticOperation.current) return
			if (refreshed.isError || !refreshed.data)
				throw new Error("Unable to check current saved transactions. Refresh and try again.")
			const ready = refreshed.data.groups.filter(group => group.ready)
			for (const group of ready) {
				if (revision !== automaticOperation.current) return
				try {
					await mutations.save.mutateAsync({
						direction,
						year: automaticPeriod.year,
						quarter: automaticQuarter as 1 | 2 | 3 | 4,
						sourceIds: group.prefill.sourceIds,
						sourceHash: group.prefill.sourceHash,
						automatic: group.prefill.automatic,
						certificateReference: "",
						formData: { ...group.prefill.formData, ewtConfirmed: false },
						bookAllocations: group.prefill.bookAllocations,
					})
					saved++
				} catch (cause) {
					failures.push(
						`${group.partyName || "Counterparty"}: ${cause instanceof Error ? cause.message : "Unable to prepare this draft."}`
					)
				}
			}
			if (revision !== automaticOperation.current) return
			setAutomaticNotice(
				saved
					? `${saved} ${saved === 1 ? "draft prepared" : "drafts prepared"}. Open each saved certificate to review its amounts and supporting facts. Certificate statuses have not been advanced.`
					: "No new ready drafts were prepared. Open an existing certificate or complete the missing source facts below."
			)
			if (failures.length) setAutomaticError(failures.join(" "))
		} catch (cause) {
			if (revision === automaticOperation.current)
				setAutomaticError(
					cause instanceof Error ? cause.message : "Unable to prepare certificate drafts."
				)
		} finally {
			if (revision === automaticOperation.current) {
				await Promise.allSettled([automatic.refetch(), list.refetch()])
				if (revision === automaticOperation.current) {
					automaticPending.current = false
					setAutomaticBusy(false)
				}
			}
		}
	}
	function isCurrent(context: CertificateOperation) {
		return (
			openRef.current &&
			context.revision === operation.current &&
			context.recordId === activeRecordId.current
		)
	}
	function assertCurrent(context: CertificateOperation) {
		if (!isCurrent(context))
			throw new Error("The certificate editor changed. Open it again to continue.")
	}
	function reloadSaved() {
		if (pending.current || !recordId) return
		if (
			dirty &&
			!window.confirm(
				"Reload the saved certificate and discard unsaved edits and source selections?"
			)
		)
			return
		resetPreparation()
		setLoadingRecord(true)
		void detail.refetch()
	}
	async function prepare(manual: boolean) {
		if (
			!canWrite ||
			readOnly ||
			!period ||
			pending.current ||
			(!manual && !selectedSources.length && !prepared)
		)
			return
		if (!manual && (unavailableSources.length || mismatchedSources.length)) {
			setError(
				"Remove unavailable invoices and choose posted invoices from this certificate’s same counterparty before refreshing."
			)
			return
		}
		const fromBooks = !manual && preparationMode === "books"
		let reviewedAllocations: Bir2307BookAllocation[] = []
		if (fromBooks) {
			try {
				if (books.isPending || books.isError || !books.data)
					throw new Error("Reload the posted book lines before generating certificate amounts.")
				reviewedAllocations = reviewedBookAllocations(
					bookDrafts,
					selectedRows,
					books.data.lines,
					direction
				)
			} catch (cause) {
				setError(cause instanceof Error ? cause.message : "Complete the reviewed book allocations.")
				return
			}
		}
		if (
			!fromBooks &&
			bookAllocations.length &&
			!window.confirm(
				"Switch to manual certificate amounts? Current values will be kept for manual review, and book allocations will be removed from this draft. No journal entries are changed."
			)
		)
			return
		if (
			fromBooks &&
			prepared &&
			[...form.incomeRows, ...form.businessRows].some(isBir2307RowEntered) &&
			!window.confirm(
				"Replace this draft’s financial rows with amounts generated from the reviewed book allocations? Signatories and supporting evidence stay; actual certificate confirmation must be checked again."
			)
		)
			return
		if (
			(manual || !selectedSources.length) &&
			sourceIds.length &&
			!window.confirm(
				"Remove this draft’s invoice links and use manual supporting evidence instead? Entered amounts and parties stay unchanged and must be reviewed again."
			)
		)
			return
		const revision = ++operation.current
		const id = activeRecordId.current
		const preserve = prepared
		setBusy(true)
		pending.current = true
		preparing.current = true
		setIsPreparing(true)
		setError(null)
		setNotice(null)
		try {
			const result = await mutations.prefill.mutateAsync({
				direction,
				year: period.year,
				quarter: quarter as 1 | 2 | 3 | 4,
				sourceIds: manual ? [] : selectedSources,
				bookAllocations: reviewedAllocations,
			})
			if (!openRef.current || revision !== operation.current || id !== activeRecordId.current)
				return
			const refreshed = normalizeBir2307FormData(result.formData, direction)
			const freshParty = certificateParty(result.sourceSnapshots[0])
			if (
				preserve &&
				result.sourceIds.length &&
				(unverifiedEnteredParty ||
					(preservedParty && (!freshParty || !sameCertificateParty(preservedParty, freshParty))))
			)
				throw new Error(
					"The refreshed source counterparty does not match this certificate. Keep the original party or prepare a separate certificate."
				)
			const next = preserve
				? refreshedCertificate(form, refreshed, direction, result.sourceIds.length > 0)
				: refreshed
			setForm(
				fromBooks
					? {
							...next,
							incomeRows: refreshed.incomeRows,
							businessRows: refreshed.businessRows,
							ewtConfirmed: false,
						}
					: next
			)
			setSourceIds(result.sourceIds)
			setSelectedSources(result.sourceIds)
			setSourceHash(result.sourceHash)
			setBookAllocations(result.bookAllocations)
			setBookDrafts(draftBookAllocations(result.bookAllocations, result.bookSnapshots))
			setBookSnapshots(result.bookSnapshots)
			setPreparationMode(result.bookAllocations.length ? "books" : "manual")
			setLinkedParty(freshParty ?? linkedParty)
			setPrepared(true)
			if (!preserve) setSavedFingerprint(null)
			setWarnings(result.warnings)
			setSourceReferences(result.sourceSnapshots.map(source => source.reference))
			setNotice(
				fromBooks
					? "Certificate amounts generated from reviewed actual book lines and explicit tax bases. Check the monthly/ATC grouping and provenance, add supporting evidence, confirm the actual certificate, then explicitly save. No ledger entries were changed."
					: preserve
						? "Source and registered details refreshed in this draft only. Entered amounts, ATCs, signatories and evidence were kept. Review and confirm the updated details, then explicitly save."
						: "Company and known party details loaded. Enter and verify the actual certificate amounts, ATCs and supporting evidence before review or PDF output."
			)
		} catch (cause) {
			if (openRef.current && revision === operation.current && id === activeRecordId.current)
				setError(cause instanceof Error ? cause.message : "Unable to load certificate details.")
		} finally {
			if (openRef.current && revision === operation.current && id === activeRecordId.current) {
				pending.current = false
				preparing.current = false
				setBusy(false)
				setIsPreparing(false)
			}
		}
	}
	async function saveCurrent(context: CertificateOperation) {
		assertCurrent(context)
		if (!prepared || !period || !canWrite || readOnly || sourceChangesPending)
			throw new Error("Prepare an editable certificate before saving.")
		if (recordId && !recordRevision)
			throw new Error("Reload the saved certificate before saving changes.")
		const result = await mutations.save.mutateAsync({
			...(recordId ? { id: recordId } : {}),
			...(recordId && recordRevision ? { expectedUpdatedAt: recordRevision } : {}),
			direction,
			year: period.year,
			quarter: quarter as 1 | 2 | 3 | 4,
			sourceIds,
			...(automaticCertificate ? { automatic: true } : {}),
			...(sourceHash ? { sourceHash } : {}),
			certificateReference: reference.trim(),
			formData: form,
			bookAllocations,
		})
		assertCurrent(context)
		const persisted = normalizeBir2307FormData(result.formData, direction)
		const needsReview =
			printableCertificateSignature(persisted) !== printableCertificateSignature(form)
		applyRecord(result)
		context.recordId = result.id
		if (needsReview) setForm({ ...persisted, ewtConfirmed: false })
		return { record: result, needsReview }
	}
	async function run(action: (context: CertificateOperation) => Promise<void>) {
		if (pending.current) return
		const context = { revision: operation.current, recordId: activeRecordId.current }
		pending.current = true
		setBusy(true)
		setError(null)
		setNotice(null)
		try {
			await action(context)
		} catch (cause) {
			if (isCurrent(context))
				setError(
					cause instanceof Error ? cause.message : "Unable to complete this certificate action."
				)
		} finally {
			if (isCurrent(context)) {
				pending.current = false
				setBusy(false)
			}
		}
	}
	async function checkReady(data = form) {
		setShowValidation(true)
		if (!prepared || sourceChangesPending || Object.keys(validateBir2307FormData(data)).length)
			throw new Error("Complete and review the certificate details highlighted below.")
		// Validate the actual official-page layout before an immutable review or output audit.
		await generateBir2307Pdf(data, { ...(template ? { templateBytes: template } : {}) })
	}
	function save() {
		if (!prepared || readOnly) return
		void run(async context => {
			const saved = await saveCurrent(context)
			assertCurrent(context)
			setNotice(
				saved.needsReview
					? "Draft saved with updated registered details. Review those fields and confirm the actual certificate again before review or PDF output."
					: "Draft saved. Review, finalization and receipt/issuance remain separate actions."
			)
		})
	}
	function changeStatus(next: "reviewed" | "finalized" | "submitted" | "voided") {
		if (!canWrite || !recordId || status === "voided") return
		if (
			!window.confirm(
				next === "voided"
					? "Void this saved certificate? Its history and source references are retained; unsaved edits are not saved."
					: `Record this certificate as ${statusLabel(next, direction).toLowerCase()}? This does not submit a tax return to the BIR.`
			)
		)
			return
		void run(async context => {
			let id = recordId
			let revision = recordRevision
			if (next !== "voided") {
				await checkReady()
				assertCurrent(context)
				if (!readOnly && dirty) {
					const saved = await saveCurrent(context)
					id = saved.record.id
					revision = revisionOf(saved.record)
					if (saved.needsReview)
						throw new Error(
							"Registered details changed while saving. Review the updated draft and confirm its actual certificate details again."
						)
					await checkReady(normalizeBir2307FormData(saved.record.formData, direction))
					assertCurrent(context)
					if (next !== "reviewed")
						throw new Error(
							"Changes were saved as a draft. Mark the updated certificate reviewed before continuing."
						)
				}
			}
			if (!revision) throw new Error("Reload the saved certificate before changing its status.")
			assertCurrent(context)
			const result = await mutations.status.mutateAsync({
				direction,
				id,
				status: next,
				expectedUpdatedAt: revision,
			})
			assertCurrent(context)
			applyRecord(result)
			setNotice(`Certificate marked ${statusLabel(result.status, direction).toLowerCase()}.`)
		})
	}
	function download() {
		if (!prepared || status === "voided" || automaticPreview) return
		void run(async context => {
			await checkReady()
			assertCurrent(context)
			const saved = !readOnly ? await saveCurrent(context) : null
			if (saved?.needsReview)
				throw new Error(
					"Registered details changed while saving. Review the updated draft and confirm its actual certificate details again before downloading."
				)
			const id = saved?.record.id ?? recordId
			if (!id) throw new Error("Save the certificate before downloading.")
			const revision = saved ? revisionOf(saved.record) : recordRevision
			if (!revision) throw new Error("Reload the saved certificate before downloading.")
			if (saved) await checkReady(normalizeBir2307FormData(saved.record.formData, direction))
			assertCurrent(context)
			const verified = await mutations.output.mutateAsync({
				direction,
				id,
				expectedUpdatedAt: revision,
			})
			assertCurrent(context)
			const data = normalizeBir2307FormData(verified.formData, direction)
			const bytes = await generateBir2307Pdf(data, {
				...(template ? { templateBytes: template } : {}),
			})
			assertCurrent(context)
			const url = URL.createObjectURL(pdf2307BlobFromBytes(bytes))
			const anchor = document.createElement("a")
			anchor.href = url
			anchor.download = `${verified.formNumber.replace(/[^a-zA-Z0-9_-]/g, "-")}.pdf`
			anchor.click()
			window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
			setNotice(
				"Official PDF downloaded. The certificate’s review / receipt / issuance status has not been advanced."
			)
		})
	}
	const preparationControls = (
		<section className="bg-muted/20 min-w-0 space-y-4 rounded-xl border p-4">
			<div>
				<h2 className="font-semibold">Certificate quarter and source documents</h2>
				<p className="text-muted-foreground mt-1 text-xs">
					{automaticPreview
						? "Read-only preview of saved facts for this counterparty and quarter. Correct the source records, then refresh automatic preparation."
						: recordId
							? readOnly
								? "The saved quarter and source links are immutable. Void an incorrect certificate and prepare a replacement."
								: "The saved quarter stays fixed. Refresh or replace source links from the same counterparty without changing entered amounts."
							: "Choose the quarter here. Changing it clears the unsaved certificate details."}
				</p>
			</div>
			{recordId !== null ? (
				<Button type="button" variant="outline" size="sm" disabled={busy} onClick={reloadSaved}>
					Reload saved certificate
				</Button>
			) : null}
			<div className="grid gap-3 sm:grid-cols-2">
				<div className="space-y-1.5">
					<Label htmlFor="cwt-year">Year</Label>
					<Input
						id="cwt-year"
						value={year}
						inputMode="numeric"
						maxLength={4}
						disabled={recordId !== null || busy || automaticPreview}
						onChange={event => {
							resetPreparation()
							setYear(event.target.value)
							setSelectedSources([])
						}}
					/>
				</div>
				<div className="space-y-1.5">
					<Label htmlFor="cwt-quarter">Quarter</Label>
					<select
						id="cwt-quarter"
						value={quarter}
						className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
						disabled={recordId !== null || busy || automaticPreview}
						onChange={event => {
							resetPreparation()
							setQuarter(Number(event.target.value))
							setSelectedSources([])
						}}
					>
						{[1, 2, 3, 4].map(value => (
							<option key={value} value={value}>
								Q{value}
							</option>
						))}
					</select>
				</div>
			</div>
			{!period ? (
				<p role="alert" className="text-destructive text-sm">
					Enter a four-digit year between 1900 and 9999.
				</p>
			) : (
				<p className="text-muted-foreground text-xs tabular-nums">
					{period.periodStart} to {period.periodEnd}
				</p>
			)}
			{period ? (
				<div className="space-y-1 rounded-lg border p-3 text-sm">
					<p className="font-medium">
						Standard EWT certificate furnishing date:{" "}
						{furnishingDate
							? new Intl.DateTimeFormat("en-PH", {
									timeZone: "UTC",
									month: "long",
									day: "numeric",
									year: "numeric",
								}).format(new Date(`${furnishingDate}T00:00:00Z`))
							: "Outside the supported date range"}
					</p>
					<p className="text-muted-foreground text-xs">
						The withholding agent furnishes the certificate within 20 days after the quarter closes,
						or with payment when the payee requests it. This is certificate delivery guidance, not a
						BIR return filing deadline. Check applicable BIR advisories.
					</p>
					<a
						href="https://bir-cdn.bir.gov.ph/local/pdf/RR%20No.%2011-2018.pdf"
						target="_blank"
						rel="noreferrer"
						className="text-primary text-xs underline underline-offset-2"
					>
						BIR RR 11-2018 — certificate furnishing rule
					</a>
				</div>
			) : null}
			{loadingRecord ? (
				<p role="status" className="text-muted-foreground text-sm">
					Loading the saved certificate…
				</p>
			) : null}
			{detail.isError && loadingRecord ? (
				<div role="alert" className="text-destructive space-y-2 text-sm">
					<p>{detail.error.message}</p>
					<Button variant="outline" size="sm" onClick={() => void detail.refetch()}>
						Retry certificate
					</Button>
				</div>
			) : null}
			{!readOnly && !loadingRecord && period ? (
				<>
					<p className="text-muted-foreground text-xs">
						Posted invoices provide party details and source references. Invoice amounts, VAT and
						generic withholding adjustments do not establish a received or issued 2307 certificate.
					</p>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={busy || sources.isFetching}
						onClick={() => void sources.refetch()}
					>
						Reload posted invoices
					</Button>
					{sources.isPending ? (
						<p role="status" className="text-muted-foreground text-sm">
							Loading posted source invoices…
						</p>
					) : sources.isError ? (
						<div role="alert" className="text-destructive space-y-2 text-sm">
							<p>{sources.error.message}</p>
							<Button size="sm" variant="outline" onClick={() => void sources.refetch()}>
								Retry source invoices
							</Button>
						</div>
					) : (
						<div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border p-2">
							{availableSources.map(source => {
								const selected = selectedSources.includes(source.id)
								const differentParty =
									unverifiedEnteredParty ||
									(pinnedParty && !sameCertificateParty(pinnedParty, source))
								return (
									<label
										key={source.id}
										className={`flex items-start gap-2 rounded-md p-2 text-sm ${differentParty && !selected ? "opacity-50" : "hover:bg-muted"}`}
									>
										<Checkbox
											checked={selected}
											disabled={
												busy ||
												Boolean(differentParty && !selected) ||
												(!selected && selectedSources.length >= 100)
											}
											aria-label={`Select source ${source.reference}`}
											onCheckedChange={checked => {
												if (
													busy ||
													(differentParty && checked === true) ||
													(checked === true && !selected && selectedSources.length >= 100)
												)
													return
												setError(null)
												setSelectedSources(current =>
													checked === true
														? Array.from(new Set([...current, source.id]))
														: current.filter(id => id !== source.id)
												)
												if (prepared)
													setNotice(
														"Source selections changed. Apply them with Refresh source details before saving, review or download. Entered certificate amounts are preserved."
													)
											}}
										/>
										<span className="min-w-0">
											<span className="block font-medium">{source.reference}</span>
											<span className="text-muted-foreground block text-xs">
												{source.partyName || "Party not configured"} · {source.date} · Recorded
												income before VAT {source.incomeAmount}
											</span>
											{source.withholdingAmount !== null ? (
												<span className="text-muted-foreground block text-xs">
													Generic invoice adjustment: {source.withholdingAmount} — verify actual EWT
													separately.
												</span>
											) : null}
										</span>
									</label>
								)
							})}
							{!sources.data?.sources.length ? (
								<p className="text-muted-foreground p-2 text-xs">
									No eligible posted invoices for this quarter. You can start a manual certificate
									from actual supporting evidence.
								</p>
							) : null}
						</div>
					)}
					{unavailableSources.map(id => (
						<div
							key={id}
							className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 p-3 text-xs"
						>
							<p>
								Linked invoice ID {id} is not in the current eligible list. Reload posted invoices
								to check. If still unavailable, remove it and choose a posted replacement from the
								same counterparty, or explicitly use manual evidence.
							</p>
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={busy}
								onClick={() => setSelectedSources(current => current.filter(value => value !== id))}
							>
								Remove unavailable source {id}
							</Button>
						</div>
					))}
					{mismatchedSources.length ? (
						<p role="alert" className="text-destructive text-xs">
							A selected invoice’s counterparty changed. Remove it; amounts cannot be carried to
							another taxpayer. Prepare a separate certificate for a different party.
						</p>
					) : null}
					{unverifiedEnteredParty ? (
						<p role="alert" className="text-destructive text-xs">
							Enter the certificate counterparty’s verified TIN before attaching invoices to
							existing amounts, or prepare a separate certificate from its sources.
						</p>
					) : null}
					<p className="text-muted-foreground text-xs">
						One counterparty per certificate. Only that party’s eligible posted invoices can replace
						existing links. Invoice-detail refresh preserves entered amounts; reviewed book
						generation uses actual confirmed postings.
					</p>
					<div className="space-y-1.5">
						<Label htmlFor="cwt-amount-source">Certificate amounts</Label>
						<select
							id="cwt-amount-source"
							value={preparationMode}
							disabled={busy}
							className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
							onChange={event => {
								if (!busy) {
									setPreparationMode(event.target.value as "manual" | "books")
									setError(null)
									setNotice(
										"Choose the source mode, then explicitly apply it below. Existing certificate values are preserved until that action."
									)
								}
							}}
						>
							<option value="manual">Enter or retain manual certificate amounts</option>
							<option value="books">Generate from reviewed posted book lines</option>
						</select>
					</div>
					{preparationMode === "books" ? (
						<div className="space-y-3">
							{books.isPending ? (
								<p role="status" className="text-muted-foreground text-xs">
									Loading posted book lines…
								</p>
							) : books.isError ? (
								<p role="alert" className="text-destructive text-xs">
									{books.error.message}
								</p>
							) : !books.data?.lines.length ? (
								<p role="alert" className="text-muted-foreground text-xs">
									No eligible actual withholding postings were found. Post and verify the actual
									creditable withholding in{" "}
									<a href="/accounting/general-journal" className="text-primary underline">
										General Journal
									</a>
									. Invoice VAT, gross totals or default ATC rates will not be used as tax withheld.
								</p>
							) : null}
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={busy || books.isFetching}
								onClick={() => void books.refetch()}
							>
								Reload posted book lines
							</Button>
							<BookAllocationReview
								drafts={bookDrafts}
								onChange={rows => {
									if (!busy) {
										setBookDrafts(rows)
										setError(null)
									}
								}}
								sources={selectedRows}
								lines={books.data?.lines ?? []}
								direction={direction}
								disabled={busy || books.isPending || books.isError}
							/>
							{bookChangesPending && prepared ? (
								<p role="status" className="text-muted-foreground text-xs">
									Book selections, source mode or posted facts changed. Generate and review the
									certificate amounts again before saving or downloading.
								</p>
							) : null}
							<Button
								type="button"
								disabled={
									busy ||
									!selectedSources.length ||
									sources.isError ||
									books.isPending ||
									books.isError ||
									unavailableSources.length > 0 ||
									mismatchedSources.length > 0
								}
								onClick={() => void prepare(false)}
							>
								Autofill from reviewed books
							</Button>
						</div>
					) : null}
					<div className="flex flex-wrap gap-2">
						{preparationMode === "manual" ? (
							<Button
								type="button"
								variant="outline"
								disabled={
									busy ||
									(!prepared && !selectedSources.length) ||
									sources.isError ||
									sources.isPending ||
									unavailableSources.length > 0 ||
									mismatchedSources.length > 0
								}
								onClick={() => void prepare(false)}
							>
								{bookAllocations.length
									? "Apply manual amounts"
									: prepared
										? "Refresh source details"
										: "Load selected sources"}
							</Button>
						) : null}
						{(preparationMode === "manual" && !prepared) ||
						(sourceIds.length > 0 && selectedSources.length === 0) ? (
							<Button
								type="button"
								variant="outline"
								disabled={busy}
								onClick={() => void prepare(true)}
							>
								{prepared ? "Use manual evidence instead" : "Start manual certificate"}
							</Button>
						) : null}
					</div>
				</>
			) : null}
			{[...(sources.data?.warnings ?? []), ...warnings]
				.filter((value, index, values) => values.indexOf(value) === index)
				.map(warning => (
					<p
						key={warning}
						className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2 text-xs"
					>
						{warning}
					</p>
				))}
			{prepared ? (
				<p className="text-muted-foreground break-words text-xs">
					{sourceIds.length
						? `Linked source references: ${sourceReferences.join(", ") || sourceIds.map(id => `ID ${id}`).join(", ")}`
						: "Manual certificate — amounts and party details require your supporting evidence."}
				</p>
			) : null}
			{readOnly && bookAllocations.length ? (
				<BookAllocationReview
					drafts={bookAllocations}
					onChange={() => {}}
					sources={availableSources}
					lines={bookSnapshots}
					direction={direction}
					readOnly
				/>
			) : null}
		</section>
	)

	return (
		<PsmsModulePage
			title={`2307 Withholding Tax — ${direction === "sales" ? "Sales" : "Purchases"}`}
			description={
				direction === "sales"
					? "Record certificates received from customers for income paid to your company."
					: "Prepare certificates issued to suppliers for actual creditable tax withheld on payments."
			}
			headerChildren={
				canWrite ? (
					<Button variant="outline" disabled={automaticBusy} onClick={start}>
						Create 2307 certificate
					</Button>
				) : undefined
			}
		>
			<div className="space-y-5">
				<p className="text-muted-foreground rounded-xl border p-4 text-sm">
					{direction === "sales"
						? "Your company is the payee; the customer is the payor / withholding agent."
						: "Your company is the payor / withholding agent; the supplier is the payee."}{" "}
					Prepare ready drafts from saved transactions below, then review each official certificate.
					Use Create 2307 certificate when entering an actual certificate from separate supporting
					evidence.
				</p>
				{canWrite ? (
					<AutomaticPreparation
						direction={direction}
						year={automaticYear}
						quarter={automaticQuarter}
						onYearChange={value => {
							if (!automaticPending.current) {
								setAutomaticYear(value)
								setAutomaticError(null)
								setAutomaticNotice(null)
							}
						}}
						onQuarterChange={value => {
							if (!automaticPending.current) {
								setAutomaticQuarter(value)
								setAutomaticError(null)
								setAutomaticNotice(null)
							}
						}}
						validPeriod={automaticPeriod !== null}
						groups={automaticPeriod ? (automatic.data?.groups ?? []) : []}
						warnings={automaticPeriod ? (automatic.data?.warnings ?? []) : []}
						loading={automaticPeriod !== null && automatic.isPending}
						refreshing={automatic.isFetching}
						busy={automaticBusy}
						error={automaticError ?? (automatic.isError ? automatic.error.message : null)}
						notice={automaticNotice}
						onReload={() => {
							setAutomaticError(null)
							setAutomaticNotice(null)
							void automatic.refetch()
						}}
						onPrepare={() => void prepareReadyDrafts()}
						onOpenExisting={id => {
							const record = records.find(value => value.id === id)
							if (record) openRecord(record)
							else
								setAutomaticError(
									"Reload the saved certificate list before opening this certificate."
								)
						}}
						onPreview={openAutomaticGroup}
					/>
				) : null}
				<div className="flex flex-wrap gap-3">
					<Input
						className="max-w-xl"
						aria-label="Search 2307 certificates"
						placeholder="Search internal reference, party, certificate reference or dates…"
						value={search}
						onChange={event => setSearch(event.target.value)}
					/>
					<select
						aria-label="2307 certificate status"
						className="border-input bg-background h-9 rounded-md border px-3 text-sm"
						value={statusFilter}
						onChange={event => setStatusFilter(event.target.value)}
					>
						<option value="all">All statuses</option>
						{["draft", "reviewed", "finalized", "submitted", "voided"].map(value => (
							<option key={value} value={value}>
								{statusLabel(value, direction)}
							</option>
						))}
					</select>
					<Button variant="outline" onClick={() => void list.refetch()}>
						Refresh
					</Button>
				</div>
				{list.isError ? (
					<p role="alert" className="text-destructive rounded-lg border p-3 text-sm">
						{list.error.message}
					</p>
				) : null}
				<div className="overflow-x-auto rounded-xl border">
					<table className="w-full min-w-[850px] text-left text-sm">
						<thead className="bg-muted/50">
							<tr>
								{[
									"Internal reference",
									direction === "sales" ? "Customer / payor" : "Supplier / payee",
									"Certificate period",
									"Tax withheld",
									"Status",
									"Action",
								].map(value => (
									<th key={value} className="p-4">
										{value}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{filtered.map(record => (
								<tr key={record.id} className="border-t">
									<td className="p-4">
										<p className="font-medium">{record.formNumber}</p>
										{record.formData.certificateReference ? (
											<p className="text-muted-foreground mt-1 text-xs">
												Control ref: {String(record.formData.certificateReference)}
											</p>
										) : null}
									</td>
									<td className="p-4">
										{String(
											direction === "sales"
												? record.formData.payorName || "Not configured"
												: record.formData.payeeName || "Not configured"
										)}
									</td>
									<td className="p-4 tabular-nums">
										{record.periodStart} to {record.periodEnd}
									</td>
									<td className="p-4 tabular-nums">{recordTax(record)}</td>
									<td className="p-4">
										<Badge variant="outline">{statusLabel(record.status, direction)}</Badge>
									</td>
									<td className="p-4">
										<RowActionsMenu label={`Actions for ${record.formNumber}`}>
											<Button
												variant="outline"
												size="sm"
												disabled={automaticBusy}
												onClick={() => openRecord(record)}
											>
												Open
											</Button>
										</RowActionsMenu>
									</td>
								</tr>
							))}
							{!filtered.length ? (
								<tr>
									<td colSpan={6} className="text-muted-foreground p-8 text-center">
										{list.isError
											? "Certificates could not be loaded."
											: list.isPending
												? "Loading certificates…"
												: "No certificates match these filters."}
									</td>
								</tr>
							) : null}
						</tbody>
					</table>
				</div>
			</div>
			<Bir2307Modal
				open={open}
				direction={direction}
				form={form}
				onFormChange={setForm}
				reference={reference}
				onReferenceChange={value => {
					setReference(value)
					setForm(current => ({ ...current, ewtConfirmed: false }))
				}}
				internalNumber={internalNumber}
				statusLabel={
					dirty && status === "reviewed"
						? "Unsaved changes — review again"
						: statusLabel(status, direction)
				}
				quarter={quarter}
				prepared={prepared}
				sourceRefreshPending={sourceChangesPending}
				previewOnly={automaticPreview}
				financialRowsLocked={preparationMode === "books" || bookAllocations.length > 0}
				readOnly={readOnly}
				canWrite={canWrite}
				busy={busy}
				isPreparing={isPreparing}
				onOpenChange={close}
				onSave={save}
				onDownload={download}
				onStatus={changeStatus}
				status={effectiveStatus}
				preparationControls={preparationControls}
				errors={errors}
				error={error}
				notice={notice}
				previewSource={
					open && prepared && filledPreview?.signature === signature
						? filledPreview.url
						: blankPreview
				}
				blankPreviewSource={blankPreview}
				previewError={previewError}
				onRetryPreview={() => {
					setFilledPreview(null)
					setTemplateRevision(value => value + 1)
				}}
			/>
		</PsmsModulePage>
	)
}
