"use client"

import {
	useRef,
	useState,
	type ComponentProps,
	type HTMLInputAutoCompleteAttribute,
	type HTMLInputTypeAttribute,
} from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import {
	APPLICANT_DOCUMENT_MAX_BYTES,
	APPLICANT_REQUIRED_DOCUMENTS,
	ApplicantApplicationSchema,
	ApplicantDetailsSchema,
	type ApplicantApplication,
	type ApplicantCorrection,
	type ApplicantDetails,
	type ApplicantDocumentKind,
} from "@repo/contracts"

import { BrandArtwork } from "@/core/components/brand/qaccounting-brand"
import { InvoiceLogoLoader } from "@/core/components/loading/invoice-logo-loader"
import { Button } from "@/core/components/ui/button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import grid from "@/core/styles/page-grid-background.module.css"
import { orpc } from "@/services/orpc/client"
import { ApplicantAccountMenu } from "@/features/applicant-onboarding/components/applicant-account-menu"
import {
	applicantStoreFields,
	applicantStoreSelection,
	detailLabels,
	detailText,
} from "@/features/applicant-onboarding/lib/application-labels"
import { AuthThemeControls } from "@/features/auth/components/auth-theme-controls"
import { SessionActivity } from "@/features/auth/components/session-activity"

import { PrivacyConsent } from "./marketing-onboarding-consent"
import { CorrectionsNotice } from "./marketing-onboarding-corrections"
import { ApplicationDocuments, documentTitle } from "./marketing-onboarding-documents"
import { ApplicationStatus, WORKSPACE_PATH } from "./marketing-onboarding-status"
import styles from "./marketing-onboarding.module.css"
import formStyles from "./marketing-support.module.css"

const steps = ["Business details", "Documents", "Review and submit"] as const

type BusinessField = {
	id: Exclude<keyof ApplicantDetails, "categories" | (typeof applicantStoreFields)[number]>
	label: string
	optional?: boolean
	placeholder?: string
	help?: string
	type?: HTMLInputTypeAttribute
	inputMode?: "numeric" | "tel"
	format?: string
	autoComplete?: HTMLInputAutoCompleteAttribute
	textarea?: boolean
	options?: string[]
}

const businessFields: BusinessField[][] = [
	[{ id: "legalName", label: "Registered business name", autoComplete: "organization" }],
	[{ id: "tradeName", label: "Trade name", optional: true }],
	[
		{
			id: "tin",
			label: "TIN",
			placeholder: "123-456-789",
			help: "9 digits, for example 123-456-789",
			inputMode: "numeric",
			format: "[0-9]{3}-?[0-9]{3}-?[0-9]{3}",
		},
		{
			id: "branchCode",
			label: "Branch code",
			optional: true,
			placeholder: "00000",
			help: "00000 for the head office",
			inputMode: "numeric",
			format: "[0-9]{5}",
		},
	],
	[
		{
			id: "rdo",
			label: "RDO (Revenue District Office)",
			help: "The RDO code or name on your COR, for example RDO 39 South Quezon City",
		},
	],
	[{ id: "address", label: "Registered address", textarea: true, autoComplete: "street-address" }],
	[
		{ id: "contactName", label: "Contact person", autoComplete: "name" },
		{ id: "position", label: "Position", optional: true, autoComplete: "organization-title" },
	],
	[
		{
			id: "phone",
			label: "Mobile or phone",
			type: "tel",
			placeholder: "09XX XXX XXXX",
			autoComplete: "tel",
		},
	],
	[
		{
			id: "taxpayerSize",
			label: "Taxpayer size (EOPT classification)",
			options: ["Micro (less than ₱3 million)", "Small", "Medium", "Large", "Not sure"],
		},
	],
]

const notesField = {
	id: "notes",
	label: "Anything we should know?",
	optional: true,
	textarea: true,
} satisfies BusinessField

const legacyOnlineCategory = "We sell online (e-commerce or internet transactions)"
const categories = [
	"We are under the BIR Large Taxpayers Service",
	"We are classified as a Large Taxpayer under the EOPT Act",
	"We use a CAS/CBA, POS or other invoicing software",
	"None of these / not sure",
]

type FieldName = BusinessField["id"]
type FieldValues = Partial<Record<FieldName, string>>

const reviewBusinessFields = businessFields.flat()

const statusLabels = {
	draft: "Draft",
	submitted: "Under review",
	changes_requested: "Changes requested",
	approved: "Approved",
} as const

const categoriesLabel = "Which of these apply to your business?"

function correctionLabel(item: ApplicantCorrection["item"]) {
	if (item === "categories") return categoriesLabel
	if (item === "physicalStore" || item === "onlineStore") return detailLabels[item]
	const field = [...reviewBusinessFields, notesField].find(({ id }) => id === item)
	return field?.label ?? documentTitle(item as ApplicantDocumentKind)
}

const detailItems: string[] = [
	...reviewBusinessFields.map(({ id }) => id),
	...applicantStoreFields,
	"categories",
	notesField.id,
]

/** In the order the form shows them: business details first, then documents. */
function sortCorrections(corrections: ApplicantCorrection[]) {
	const position = ({ item }: ApplicantCorrection) =>
		detailItems.includes(item) ? detailItems.indexOf(item) : detailItems.length
	return corrections.toSorted((a, b) => position(a) - position(b))
}

function FieldCorrection({
	corrections,
	item,
}: {
	corrections?: ApplicantCorrection[]
	item: ApplicantCorrection["item"]
}) {
	const correction = corrections?.find(entry => entry.item === item)
	return correction ? (
		<span className={styles.correction}>
			<strong>Needs correction.</strong> {correction.remark}
		</span>
	) : null
}

function BusinessFields({
	rows,
	values,
	corrections,
	onChange,
}: {
	rows: BusinessField[][]
	values: FieldValues
	corrections?: ApplicantCorrection[]
	onChange: (id: FieldName, value: string) => void
}) {
	return rows.map(row => (
		<div
			key={row[0]?.id}
			className={row.length === 2 ? `${formStyles.fieldRow} items-start` : undefined}
		>
			{row.map(field => {
				const input = {
					"id": `onboarding-${field.id}`,
					"value": values[field.id] ?? "",
					"required": !field.optional,
					"autoComplete": field.autoComplete,
					"aria-describedby": field.help ? `onboarding-${field.id}-help` : undefined,
					"onChange": (
						event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
					) => onChange(field.id, event.currentTarget.value),
				}
				const maxLength = ApplicantDetailsSchema.shape[field.id].unwrap().maxLength ?? undefined
				return (
					<label key={field.id} className={formStyles.field} htmlFor={input.id}>
						<span>
							{field.label}
							{field.optional && <span className={formStyles.optional}> (optional)</span>}
						</span>
						{field.options ? (
							<select {...input}>
								<option value="">Choose one</option>
								{field.options.map(option => (
									<option key={option}>{option}</option>
								))}
							</select>
						) : field.textarea ? (
							<textarea {...input} rows={3} maxLength={maxLength} />
						) : (
							<input
								{...input}
								type={field.type}
								placeholder={field.placeholder}
								inputMode={field.inputMode}
								pattern={field.format}
								maxLength={maxLength}
							/>
						)}
						<FieldCorrection corrections={corrections} item={field.id} />
						{field.help && <small id={input["aria-describedby"]}>{field.help}</small>}
					</label>
				)
			})}
		</div>
	))
}

async function uploadDocument(file: File, kind: ApplicantDocumentKind, version: number) {
	const body = new FormData()
	body.append("file", file)
	body.append("kind", kind)
	body.append("version", String(version))
	const response = await fetch("/api/v1/onboarding/application/documents", { method: "POST", body })
	const payload: unknown = await response.json().catch(() => null)
	if (!response.ok) {
		throw Object.assign(new Error(getApiErrorMessage(payload, "Unable to upload the document.")), {
			status: response.status,
		})
	}
	return ApplicantApplicationSchema.parse(payload)
}

function BusinessReview({ details, email }: { details: ApplicantDetails; email: string }) {
	const stores = applicantStoreSelection(details)
	return (
		<dl className={styles.review}>
			<div>
				<dt>Account email</dt>
				<dd>{email}</dd>
			</div>
			{reviewBusinessFields.map(({ id, label }) =>
				details[id] ? (
					<div key={id}>
						<dt>{label}</dt>
						<dd>{details[id]}</dd>
					</div>
				) : null
			)}
			{applicantStoreFields.map(key => (
				<div key={key}>
					<dt>{detailLabels[key]}</dt>
					<dd>{detailText(stores[key])}</dd>
				</div>
			))}
			{details.categories?.length ? (
				<div>
					<dt>Business categories</dt>
					<dd>{details.categories.join(", ")}</dd>
				</div>
			) : null}
			{details.notes ? (
				<div>
					<dt>{notesField.label}</dt>
					<dd>{details.notes}</dd>
				</div>
			) : null}
		</dl>
	)
}

/** An upload can fail far below the message, so bring the message into view. */
function revealError(node: HTMLElement | null) {
	node?.scrollIntoView({ block: "nearest" })
}

function ApplicationForm({
	application,
	onUpdate,
	onRefresh,
}: {
	application: ApplicantApplication
	onUpdate: (application: ApplicantApplication) => void
	onRefresh: () => void
}) {
	const [current, setCurrent] = useState(application)
	const [step, setStep] = useState(0)
	const [direction, setDirection] = useState<"forward" | "back">()
	const [values, setValues] = useState<ApplicantDetails>({
		contactName: application.name,
		...application.details,
		...applicantStoreSelection(application.details),
	})
	const [notice, setNotice] = useState("")
	const [error, setError] = useState("")
	const [conflict, setConflict] = useState(false)
	const [busy, setBusy] = useState(false)
	const [uploading, setUploading] = useState<{ kind: ApplicantDocumentKind; name: string }>()
	const [consented, setConsented] = useState(false)
	const inFlight = useRef(false)
	const heading = useRef<HTMLHeadingElement>(null)
	const corrections = sortCorrections(current.corrections ?? [])
	const firstCorrection = corrections[0]?.item
	const stores = applicantStoreSelection(values)
	const businessCategories = values.categories?.includes(legacyOnlineCategory)
		? [legacyOnlineCategory, ...categories]
		: categories

	function changeStep(next: number) {
		setError("")
		setDirection(next > step ? "forward" : "back")
		setStep(next)
		heading.current?.focus({ preventScroll: true })
		heading.current?.scrollIntoView({
			block: "start",
			behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
				? "instant"
				: "smooth",
		})
	}

	async function run(request: () => Promise<ApplicantApplication>, message: string) {
		if (inFlight.current || conflict) return false
		inFlight.current = true
		setBusy(true)
		setError("")
		setNotice("")
		try {
			const updated = await request()
			setCurrent(updated)
			onUpdate(updated)
			setNotice(message)
			return true
		} catch (failure) {
			if (
				typeof failure === "object" &&
				failure !== null &&
				"status" in failure &&
				failure.status === 409
			) {
				setConflict(true)
				setError(
					"This application changed since you opened it. Reload the saved version before making more changes."
				)
			} else {
				setError(
					getApiErrorMessage(failure, "Unable to update your application. Please try again.")
				)
			}
			return false
		} finally {
			inFlight.current = false
			setBusy(false)
		}
	}

	const saveDraft = () =>
		run(
			() => orpc.applicantOnboarding.save.call({ version: current.version, details: values }),
			"Draft saved."
		)

	async function chooseFile(kind: ApplicantDocumentKind, file: File) {
		if (file.size === 0 || file.size > APPLICANT_DOCUMENT_MAX_BYTES) {
			setError("Choose a non-empty PDF, JPG or PNG up to 5 MB.")
			return
		}
		if (!/\.(pdf|jpe?g|png)$/iu.test(file.name)) {
			setError("Choose a PDF, JPG or PNG.")
			return
		}
		if (inFlight.current || conflict) return
		setUploading({ kind, name: file.name })
		await run(() => uploadDocument(file, kind, current.version), "Document uploaded.")
		setUploading(undefined)
	}

	function removeFile(documentId: string) {
		void run(
			() => orpc.applicantOnboarding.removeDocument.call({ version: current.version, documentId }),
			"Document removed."
		)
	}

	async function advance() {
		if (step === 0) {
			if (!stores.physicalStore && !stores.onlineStore) {
				setError("Select at least one store type.")
				document.getElementById("onboarding-physicalStore")?.focus({ preventScroll: true })
				return
			}
			if (await saveDraft()) changeStep(1)
			return
		}
		if (step === 1) {
			if (
				APPLICANT_REQUIRED_DOCUMENTS.some(kind => !current.documents.some(doc => doc.kind === kind))
			) {
				setError(
					"Upload your BIR Form 2303 and your authorized representative’s valid government ID before continuing."
				)
				return
			}
			changeStep(2)
			return
		}
		if (!consented) return
		await run(
			() => orpc.applicantOnboarding.submit.call({ version: current.version, consent: true }),
			"Application submitted."
		)
	}

	return (
		<div id="start" className={formStyles.formCard}>
			{current.status === "changes_requested" && (corrections.length || current.reviewNote) ? (
				<CorrectionsNotice
					items={corrections.map(({ item, remark }) => ({
						item,
						label: correctionLabel(item),
						remark,
					}))}
					note={current.reviewNote}
					onStart={() => setStep(firstCorrection && !detailItems.includes(firstCorrection) ? 1 : 0)}
					findTarget={() =>
						firstCorrection
							? document.getElementById(`onboarding-${firstCorrection}`)
							: heading.current
					}
				/>
			) : null}
			<p className={styles.applicationStatus}>Status: {statusLabels[current.status]}</p>
			{current.reviewNote || corrections.length ? (
				<div className={styles.reviewNote}>
					<strong>Changes requested by our team</strong>
					{corrections.length ? (
						<ul className={styles.corrections}>
							{corrections.map(({ item, remark }) => (
								<li key={item}>
									<strong>{correctionLabel(item)}</strong>
									{remark ? `: ${remark}` : null}
								</li>
							))}
						</ul>
					) : null}
					{current.reviewNote ? <p>{current.reviewNote}</p> : null}
				</div>
			) : null}
			<ol className={styles.progress} aria-label="Progress">
				{steps.map((label, index) => (
					<li
						key={label}
						data-complete={index <= step}
						aria-current={index === step ? "step" : undefined}
					>
						{index + 1}. {label}
					</li>
				))}
			</ol>
			<h2 className={styles.stepHeading} tabIndex={-1} ref={heading}>
				{steps[step]}
			</h2>
			{notice ? (
				<p role="status" className={styles.instructions}>
					{notice}
				</p>
			) : null}
			{error ? (
				<p key={error} ref={revealError} role="alert" className={styles.error}>
					{error}
				</p>
			) : null}
			{conflict ? (
				<button type="button" className={styles.link} onClick={onRefresh}>
					Reload saved application
				</button>
			) : null}
			<form
				className={styles.form}
				onSubmit={event => {
					event.preventDefault()
					void advance()
				}}
			>
				<fieldset className={styles.stage} disabled={busy || conflict}>
					{/* The key restarts the entrance animation on each step. */}
					<div key={step} className={styles.stepContent} data-direction={direction}>
						{step === 0 && (
							<>
								<p className={styles.instructions}>
									Use the details on your BIR Certificate of Registration (Form 2303).
								</p>
								<label className={formStyles.field}>
									Account email
									<input type="email" value={application.email} readOnly />
								</label>
								<BusinessFields
									rows={businessFields}
									values={values}
									corrections={current.corrections}
									onChange={(id, value) => setValues(previous => ({ ...previous, [id]: value }))}
								/>
								<fieldset className={formStyles.checkboxGroup}>
									<legend>Where does your business sell?</legend>
									{applicantStoreFields.map(key => (
										<label key={key} className={formStyles.checkbox}>
											<input
												id={`onboarding-${key}`}
												type="checkbox"
												checked={stores[key]}
												aria-describedby={
													key === "onlineStore" && stores.onlineStore
														? "onboarding-store-documents"
														: undefined
												}
												onChange={event => {
													const { checked } = event.currentTarget
													setValues(previous => ({ ...previous, [key]: checked }))
													setError("")
												}}
											/>
											<span>
												{detailLabels[key]}
												{key === "onlineStore" ? (
													<span className={formStyles.muted}> (optional)</span>
												) : null}
												<FieldCorrection corrections={current.corrections} item={key} />
											</span>
										</label>
									))}
									{stores.onlineStore ? (
										<p id="onboarding-store-documents" className={formStyles.muted}>
											The same business documents cover your online store.
										</p>
									) : null}
								</fieldset>
								<fieldset
									id="onboarding-categories"
									tabIndex={-1}
									className={formStyles.checkboxGroup}
								>
									<legend>{categoriesLabel}</legend>
									<FieldCorrection corrections={current.corrections} item="categories" />
									{businessCategories.map(category => (
										<label className={formStyles.checkbox} key={category}>
											<input
												type="checkbox"
												checked={values.categories?.includes(category) ?? false}
												onChange={event => {
													const { checked } = event.currentTarget
													setValues(previous => ({
														...previous,
														categories: checked
															? [...(previous.categories ?? []), category]
															: (previous.categories ?? []).filter(item => item !== category),
													}))
												}}
											/>
											<span>{category}</span>
										</label>
									))}
								</fieldset>
								<BusinessFields
									rows={[[notesField]]}
									values={values}
									corrections={current.corrections}
									onChange={(id, value) => setValues(previous => ({ ...previous, [id]: value }))}
								/>
							</>
						)}
						{step === 1 && (
							<>
								<p className={styles.instructions}>
									Upload PDF, JPG or PNG files up to 5 MB each. You can upload up to 3 per category
									and 20 in total.
								</p>
								<ApplicationDocuments
									application={current}
									corrections={current.corrections}
									uploading={uploading}
									onChoose={(kind, file) => void chooseFile(kind, file)}
									onRemove={removeFile}
								/>
							</>
						)}
						{step === 2 && (
							<>
								<p className={styles.instructions}>
									Check your details and documents before sending them for review.
								</p>
								<BusinessReview details={current.details} email={application.email} />
								<h3 className={styles.reviewHeading}>Documents</h3>
								<ApplicationDocuments application={current} />
								<PrivacyConsent agreed={consented} onAgreedChange={setConsented} />
							</>
						)}
					</div>
					<div className={formStyles.actions}>
						{step > 0 && (
							<Button
								type="button"
								variant="outline"
								className="h-11"
								onClick={() => changeStep(step - 1)}
							>
								Back
							</Button>
						)}
						{step === 0 && (
							<Button
								type="button"
								variant="outline"
								className="h-11"
								onClick={() => void saveDraft()}
							>
								Save draft
							</Button>
						)}
						<Button type="submit" className="ml-auto h-11" disabled={step === 2 && !consented}>
							{busy
								? "Please wait…"
								: ["Next: documents", "Next: review and submit", "Submit application"][step]}
						</Button>
					</div>
				</fieldset>
			</form>
		</div>
	)
}

export function MarketingOnboarding({
	userId,
	account,
}: {
	userId: string
	account: ComponentProps<typeof ApplicantAccountMenu>
}) {
	const cache = useQueryClient()
	const options = orpc.applicantOnboarding.current.queryOptions()
	const queryKey = [...options.queryKey, userId]
	const query = useQuery({
		...options,
		queryKey,
		// Applicants have no company yet, so they cannot join the workspace socket.
		refetchInterval: query => (query.state.data?.status === "submitted" ? 4_000 : false),
		refetchOnWindowFocus: query => (query.state.data?.status === "submitted" ? "always" : false),
	})
	const [formRevision, setFormRevision] = useState(0)
	const application = query.data

	async function refreshDraft() {
		const refreshed = await query.refetch()
		if (!refreshed.isError) setFormRevision(current => current + 1)
	}

	return (
		<div className={styles.dashboard}>
			<SessionActivity />
			{/* Fixed, so the light stays in view however long the form is. */}
			<div className={styles.backdrop} aria-hidden="true">
				<div className={grid.background} />
			</div>
			<a
				href="#onboarding-content"
				className="bg-background text-foreground focus:ring-ring sr-only rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:ring-2"
			>
				Skip to content
			</a>
			<header className="border-border border-b">
				<div className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
					<BrandArtwork className="w-32 sm:w-40" priority />
					<AuthThemeControls className={styles.themeControls} />
				</div>
			</header>
			<main
				id="onboarding-content"
				className="mx-auto max-w-4xl px-4 pt-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-12"
				tabIndex={-1}
			>
				<div className="mb-6 space-y-2">
					<h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
						Your onboarding application
					</h1>
					<p className="text-muted-foreground">
						{application?.status === "submitted" || application?.status === "approved"
							? "Track your application here."
							: "Save your details, upload your documents, and track your application here."}
					</p>
				</div>
				{query.isPending ? <InvoiceLogoLoader /> : null}
				{query.isError ? (
					<div role="alert" className={formStyles.formCard}>
						<p>We couldn’t load your application.</p>
						<button type="button" className={styles.link} onClick={() => void query.refetch()}>
							Try again
						</button>
					</div>
				) : null}
				{application === null ? (
					<div className={formStyles.formCard}>
						<p>There’s no onboarding application for this account.</p>
						<a href={WORKSPACE_PATH} className={styles.link}>
							Go to your workspace
						</a>
					</div>
				) : null}
				{application?.status === "approved" || application?.status === "submitted" ? (
					<ApplicationStatus application={application}>
						<BusinessReview details={application.details} email={application.email} />
						<ApplicationDocuments application={application} />
					</ApplicationStatus>
				) : null}
				{application?.status === "draft" || application?.status === "changes_requested" ? (
					<ApplicationForm
						key={`${application.userId}:${application.status}:${formRevision}`}
						application={application}
						onUpdate={updated => cache.setQueryData(queryKey, updated)}
						onRefresh={() => void refreshDraft()}
					/>
				) : null}
				<p className={formStyles.footnote}>
					Need help?{" "}
					<Link className={styles.link} href="/contact">
						Contact support
					</Link>
					.
				</p>
			</main>
			<ApplicantAccountMenu {...account} />
		</div>
	)
}
