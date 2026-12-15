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
	APPLICANT_DOCUMENT_MAX_COUNT,
	APPLICANT_DOCUMENT_MAX_PER_KIND,
	APPLICANT_REQUIRED_DOCUMENTS,
	ApplicantApplicationSchema,
	ApplicantDetailsSchema,
	ApplicantDocumentKindSchema,
	type ApplicantApplication,
	type ApplicantDetails,
	type ApplicantDocumentKind,
} from "@repo/contracts"

import { BrandArtwork } from "@/core/components/brand/qaccounting-brand"
import { Button, buttonVariants } from "@/core/components/ui/button"
import { getApiErrorMessage } from "@/core/lib/api-error"
import { orpc } from "@/services/orpc/client"
import { ApplicantAccountMenu } from "@/features/applicant-onboarding/components/applicant-account-menu"
import { AuthThemeControls } from "@/features/auth/components/auth-theme-controls"
import { SessionActivity } from "@/features/auth/components/session-activity"

import { documentChecklist } from "./marketing-information-content"
import styles from "./marketing-onboarding.module.css"
import formStyles from "./marketing-support.module.css"

const steps = ["Business details", "Documents", "Review and submit"] as const

type BusinessField = {
	id: Exclude<keyof ApplicantDetails, "categories">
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

const categories = [
	"We sell online (e-commerce or internet transactions)",
	"We are under the BIR Large Taxpayers Service",
	"We are classified as a Large Taxpayer under the EOPT Act",
	"We use a CAS/CBA, POS or other invoicing software",
	"None of these / not sure",
]

type FieldName = BusinessField["id"]
type FieldValues = Partial<Record<FieldName, string>>

const reviewBusinessFields = businessFields.flat()

const documentKinds = ApplicantDocumentKindSchema.options
const documentTitles = new Map<ApplicantDocumentKind, string>(
	documentChecklist.map(({ kind, title }) => [kind, title])
)

const statusLabels = {
	draft: "Draft",
	submitted: "Under review",
	changes_requested: "Changes requested",
	approved: "Approved",
} as const

function BusinessFields({
	rows,
	values,
	onChange,
}: {
	rows: BusinessField[][]
	values: FieldValues
	onChange: (id: FieldName, value: string) => void
}) {
	return rows.map(row => (
		<div key={row[0]?.id} className={row.length === 2 ? formStyles.fieldRow : undefined}>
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
						{field.help && <small id={input["aria-describedby"]}>{field.help}</small>}
					</label>
				)
			})}
		</div>
	))
}

function documentUrl(userId: string, documentId: string) {
	return `/api/v1/onboarding/applications/${encodeURIComponent(userId)}/documents/${encodeURIComponent(documentId)}`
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

function documentLabelFallback(kind: ApplicantDocumentKind) {
	return kind.replace(/-/gu, " ").replace(/^./u, letter => letter.toUpperCase())
}

function DocumentDropzone({
	title,
	hasFile,
	disabled,
	onFile,
}: {
	title: string
	hasFile: boolean
	disabled: boolean
	onFile: (file: File) => void
}) {
	const [dragging, setDragging] = useState(false)
	const input = useRef<HTMLInputElement>(null)
	const take = (file: File | undefined) => {
		if (file && !disabled) onFile(file)
	}

	return (
		<div
			className={`${styles.dropzone} ${dragging ? styles.dropzoneActive : ""} ${
				disabled ? styles.dropzoneDisabled : ""
			}`}
			onDragOver={event => {
				event.preventDefault()
				if (!disabled) setDragging(true)
			}}
			onDragLeave={() => setDragging(false)}
			onDrop={event => {
				event.preventDefault()
				setDragging(false)
				take(event.dataTransfer.files[0])
			}}
		>
			<svg className={styles.dropIcon} viewBox="0 0 24 24" aria-hidden="true">
				<path
					d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.8"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
			<p className={styles.dropText}>
				<strong>Drag and drop a file here</strong>, or{" "}
				<button
					type="button"
					className={styles.dropBrowse}
					disabled={disabled}
					onClick={() => input.current?.click()}
					aria-label={`Browse files for ${title}`}
				>
					browse
				</button>
			</p>
			<p className={styles.dropHint}>
				{disabled
					? "Upload limit reached"
					: hasFile
						? "Add another file · PDF, JPG or PNG, up to 5 MB"
						: "PDF, JPG or PNG, up to 5 MB"}
			</p>
			<input
				ref={input}
				type="file"
				className={styles.dropInput}
				accept=".pdf,.jpg,.jpeg,.png"
				disabled={disabled}
				tabIndex={-1}
				aria-hidden="true"
				onChange={event => {
					const file = event.currentTarget.files?.[0]
					event.currentTarget.value = ""
					take(file)
				}}
			/>
		</div>
	)
}

function ApplicationDocuments({
	application,
	onChoose,
	onRemove,
}: {
	application: ApplicantApplication
	onChoose?: (kind: ApplicantDocumentKind, file: File) => void
	onRemove?: (documentId: string) => void
}) {
	const { documents, userId } = application
	const kinds = documentKinds.filter(
		kind =>
			documents.some(doc => doc.kind === kind) ||
			(onChoose !== undefined && documentTitles.has(kind))
	)

	return (
		<div className={styles.stage}>
			{kinds.map(kind => {
				const saved = documents.filter(doc => doc.kind === kind)
				const required = APPLICANT_REQUIRED_DOCUMENTS.some(key => key === kind)
				return (
					<div key={kind} className={styles.dropField}>
						<div className={styles.dropLabel}>
							<span>{documentTitles.get(kind) ?? documentLabelFallback(kind)}</span>
							{onChoose ? (
								<span className={required ? styles.badgeRequired : styles.badgeOptional}>
									{required ? "Required" : "Optional"}
								</span>
							) : null}
						</div>
						{onChoose ? (
							<DocumentDropzone
								title={documentTitles.get(kind) ?? documentLabelFallback(kind)}
								hasFile={saved.length > 0}
								disabled={
									saved.length >= APPLICANT_DOCUMENT_MAX_PER_KIND ||
									documents.length >= APPLICANT_DOCUMENT_MAX_COUNT
								}
								onFile={file => onChoose(kind, file)}
							/>
						) : null}
						{saved.length ? (
							<ul className={styles.documentList}>
								{saved.map(({ id, name }) => (
									<li key={id}>
										<a href={documentUrl(userId, id)} className={styles.link}>
											{name}
										</a>
										{onRemove ? (
											<button
												type="button"
												onClick={() => onRemove(id)}
												className={styles.link}
												aria-label={`Remove ${name}`}
											>
												Remove
											</button>
										) : null}
									</li>
								))}
							</ul>
						) : null}
					</div>
				)
			})}
		</div>
	)
}

function BusinessReview({ details, email }: { details: ApplicantDetails; email: string }) {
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
	const [values, setValues] = useState<ApplicantDetails>({
		contactName: application.name,
		...application.details,
	})
	const [notice, setNotice] = useState("")
	const [error, setError] = useState("")
	const [conflict, setConflict] = useState(false)
	const [busy, setBusy] = useState(false)
	const inFlight = useRef(false)
	const heading = useRef<HTMLHeadingElement>(null)

	function changeStep(next: number) {
		setError("")
		setStep(next)
		heading.current?.focus({ preventScroll: true })
		heading.current?.scrollIntoView({ block: "start", behavior: "instant" })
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

	function chooseFile(kind: ApplicantDocumentKind, file: File) {
		if (file.size === 0 || file.size > APPLICANT_DOCUMENT_MAX_BYTES) {
			setError("Choose a non-empty PDF, JPG or PNG up to 5 MB.")
			return
		}
		if (!/\.(pdf|jpe?g|png)$/iu.test(file.name)) {
			setError("Choose a PDF, JPG or PNG.")
			return
		}
		void run(() => uploadDocument(file, kind, current.version), "Document uploaded.")
	}

	function removeFile(documentId: string) {
		void run(
			() => orpc.applicantOnboarding.removeDocument.call({ version: current.version, documentId }),
			"Document removed."
		)
	}

	async function advance() {
		if (step === 0) {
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
		await run(
			() => orpc.applicantOnboarding.submit.call({ version: current.version, consent: true }),
			"Application submitted."
		)
	}

	return (
		<div id="start" className={formStyles.formCard}>
			<p className={styles.applicationStatus}>Status: {statusLabels[current.status]}</p>
			{current.reviewNote && (
				<div className={styles.reviewNote}>
					<strong>Changes requested by our team</strong>
					<p>{current.reviewNote}</p>
				</div>
			)}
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
				<p role="alert" className={styles.error}>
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
								onChange={(id, value) => setValues(previous => ({ ...previous, [id]: value }))}
							/>
							<fieldset className={formStyles.checkboxGroup}>
								<legend>Which of these apply to your business?</legend>
								{categories.map(category => (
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
								onChoose={chooseFile}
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
							<label className={formStyles.checkbox}>
								<input required type="checkbox" />
								<span>
									I’ve read the{" "}
									<Link href="/privacy-policy" className={styles.link}>
										privacy policy
									</Link>{" "}
									and consent to the use of my information for onboarding.
								</span>
							</label>
						</>
					)}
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
						<Button type="submit" className="h-11">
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
		refetchInterval: query => (query.state.data?.status === "submitted" ? 30_000 : false),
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
			<a
				href="#onboarding-content"
				className="bg-background text-foreground focus:ring-ring sr-only rounded-md px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:ring-2"
			>
				Skip to content
			</a>
			<header className="border-border bg-background border-b">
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
						Save your details, upload your documents, and track your application here.
					</p>
				</div>
				{query.isPending ? <p role="status">Loading your application…</p> : null}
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
						<Link href="/dashboard" className={styles.link}>
							Go to your workspace
						</Link>
					</div>
				) : null}
				{application?.status === "approved" || application?.status === "submitted" ? (
					<div className={formStyles.formCard}>
						<h2 className={styles.stepHeading}>{statusLabels[application.status]}</h2>
						{application.status === "approved" ? (
							<p>Your application was approved. Your accounting workspace is ready.</p>
						) : (
							<p>
								Our team is reviewing your application. Check this page for approval or a request
								for changes.
							</p>
						)}
						<div className={formStyles.actions}>
							{application.status === "approved" ? (
								<Link
									href="/dashboard"
									className={buttonVariants({ size: "lg", className: "h-11" })}
								>
									Open your workspace
								</Link>
							) : (
								<Button
									type="button"
									variant="outline"
									className="h-11"
									onClick={() => void query.refetch()}
									disabled={query.isFetching}
								>
									Refresh status
								</Button>
							)}
						</div>
						<details className={styles.submissionDetails}>
							<summary>View submitted details and documents</summary>
							<BusinessReview details={application.details} email={application.email} />
							<ApplicationDocuments application={application} />
						</details>
					</div>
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
