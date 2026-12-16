"use client"

import { useEffect, useRef, useState } from "react"
import {
	Cancel01Icon,
	File01Icon,
	Image01Icon,
	Tick02Icon,
	Upload04Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import {
	APPLICANT_DOCUMENT_MAX_COUNT,
	APPLICANT_DOCUMENT_MAX_PER_KIND,
	APPLICANT_REQUIRED_DOCUMENTS,
	ApplicantDocumentKindSchema,
	type ApplicantApplication,
	type ApplicantCorrection,
	type ApplicantDocumentKind,
} from "@repo/contracts"

import { Button, buttonVariants } from "@/core/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/core/components/ui/dialog"

import { documentChecklist } from "./marketing-information-content"
import styles from "./marketing-onboarding-documents.module.css"

type ApplicantDocument = ApplicantApplication["documents"][number]
/** Any private document the server stores for an application or a request. */
type StoredDocument = Omit<ApplicantDocument, "kind">

const documentKinds = ApplicantDocumentKindSchema.options
const documentTitles = new Map<ApplicantDocumentKind, string>(
	documentChecklist.map(({ kind, title }) => [kind, title])
)
const typeLabels = {
	"application/pdf": "PDF",
	"image/jpeg": "JPG",
	"image/png": "PNG",
} satisfies Record<StoredDocument["mimeType"], string>

export function documentTitle(kind: ApplicantDocumentKind) {
	return (
		documentTitles.get(kind) ??
		kind.replace(/-/gu, " ").replace(/^./u, letter => letter.toUpperCase())
	)
}

/** The kinds the form asks for, plus any other kind already uploaded. */
export function requestedDocumentKinds(documents: ApplicantDocument[]) {
	return documentKinds.filter(
		kind => documentTitles.has(kind) || documents.some(document => document.kind === kind)
	)
}

function documentUrl(userId: string, documentId: string) {
	return `/api/v1/onboarding/applications/${encodeURIComponent(userId)}/documents/${encodeURIComponent(documentId)}`
}

export function fileDetails({ mimeType, size }: Pick<StoredDocument, "mimeType" | "size">) {
	const amount =
		size < 1024 * 1024
			? `${Math.max(1, Math.round(size / 1024))} KB`
			: `${(size / (1024 * 1024)).toFixed(1)} MB`
	return `${typeLabels[mimeType]} · ${amount}`
}

export function DocumentDropzone({
	title,
	hasFile,
	disabled,
	uploadingName,
	onFile,
}: {
	title: string
	hasFile: boolean
	disabled: boolean
	uploadingName?: string
	onFile: (file: File) => void
}) {
	const [dragging, setDragging] = useState(false)
	const input = useRef<HTMLInputElement>(null)
	const uploading = uploadingName !== undefined
	const blocked = disabled || uploading
	const take = (file: File | undefined) => {
		if (file && !blocked) onFile(file)
	}

	return (
		// The whole box opens the file picker; "browse" is its keyboard control.
		<div
			className={styles.dropzone}
			data-dragging={dragging || undefined}
			data-disabled={disabled || undefined}
			data-uploading={uploading || undefined}
			onClick={() => {
				if (!blocked) input.current?.click()
			}}
			onDragOver={event => {
				event.preventDefault()
				if (!blocked) setDragging(true)
			}}
			onDragLeave={event => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
			}}
			onDrop={event => {
				event.preventDefault()
				setDragging(false)
				take(event.dataTransfer.files[0])
			}}
		>
			<span className={styles.dropIcon} aria-hidden="true">
				<HugeiconsIcon icon={Upload04Icon} strokeWidth={1.8} />
			</span>
			{uploading ? (
				<div role="status" className={styles.uploading}>
					<p className={styles.dropText}>
						<strong>Uploading…</strong>
					</p>
					<p className={styles.dropHint}>{uploadingName}</p>
					<span className={styles.uploadTrack} aria-hidden="true" />
				</div>
			) : (
				<>
					<p className={styles.dropText}>
						<strong>Drag and drop a file here</strong>, or{" "}
						<button
							type="button"
							className={styles.dropBrowse}
							disabled={disabled}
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
				</>
			)}
			<input
				ref={input}
				type="file"
				className={styles.dropInput}
				accept=".pdf,.jpg,.jpeg,.png"
				disabled={blocked}
				tabIndex={-1}
				aria-hidden="true"
				// The picker's own click must not bubble and open it again.
				onClick={event => event.stopPropagation()}
				onChange={event => {
					const file = event.currentTarget.files?.[0]
					event.currentTarget.value = ""
					take(file)
				}}
			/>
		</div>
	)
}

/** Shows the stored file. The server always sends it as a download, so it is read here first. */
function DocumentPreview({ source, document }: { source: string; document: StoredDocument }) {
	const { name, mimeType } = document
	const [url, setUrl] = useState<string>()
	const [failed, setFailed] = useState(false)
	const [attempt, setAttempt] = useState(0)

	useEffect(() => {
		const controller = new AbortController()
		let objectUrl: string | undefined
		setUrl(undefined)
		setFailed(false)
		void (async () => {
			try {
				const response = await fetch(source, {
					cache: "no-store",
					signal: controller.signal,
				})
				if (!response.ok) throw new Error("Document unavailable")
				const bytes = await response.arrayBuffer()
				if (controller.signal.aborted) return
				objectUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType }))
				setUrl(objectUrl)
			} catch {
				if (!controller.signal.aborted) setFailed(true)
			}
		})()
		return () => {
			controller.abort()
			if (objectUrl) URL.revokeObjectURL(objectUrl)
		}
	}, [source, mimeType, attempt])

	if (failed)
		return (
			<div role="alert" className={styles.previewStage}>
				<p>We couldn’t open this file.</p>
				<Button type="button" variant="outline" onClick={() => setAttempt(count => count + 1)}>
					Try again
				</Button>
			</div>
		)
	if (!url)
		return (
			<div role="status" className={styles.previewStage}>
				<span aria-hidden="true" className="invoice-logo-artwork" />
				<span className="sr-only">Opening {name}…</span>
			</div>
		)
	return (
		<div className={styles.previewStage}>
			{mimeType === "application/pdf" ? (
				<iframe title={name} src={`${url}#view=FitH`} className={styles.previewPdf} />
			) : (
				// eslint-disable-next-line @next/next/no-img-element -- a private in-memory file
				<img src={url} alt={name} className={styles.previewImage} />
			)}
		</div>
	)
}

/** Uploaded files that open in a preview, with a download. */
export function DocumentFiles({
	title,
	documents,
	urlOf,
	onRemove,
}: {
	title: string
	documents: StoredDocument[]
	urlOf: (documentId: string) => string
	onRemove?: (documentId: string) => void
}) {
	const [previewed, setPreviewed] = useState<StoredDocument>()
	const [previewOpen, setPreviewOpen] = useState(false)
	if (!documents.length) return null

	return (
		<>
			<ul className={styles.files}>
				{documents.map(document => (
					<li key={document.id} className={styles.file}>
						<button
							type="button"
							className={styles.fileOpen}
							aria-label={`View ${document.name}`}
							onClick={() => {
								setPreviewed(document)
								setPreviewOpen(true)
							}}
						>
							<span className={styles.fileIcon} aria-hidden="true">
								<HugeiconsIcon
									icon={document.mimeType === "application/pdf" ? File01Icon : Image01Icon}
									strokeWidth={1.7}
								/>
								<span className={styles.fileTick}>
									<HugeiconsIcon icon={Tick02Icon} strokeWidth={3} />
								</span>
							</span>
							<span className={styles.fileText}>
								<span className={styles.fileName}>{document.name}</span>
								<span className={styles.fileMeta}>{fileDetails(document)} · View</span>
							</span>
						</button>
						{onRemove ? (
							<button
								type="button"
								className={styles.fileRemove}
								onClick={() => onRemove(document.id)}
								aria-label={`Remove ${document.name}`}
								title="Remove"
							>
								<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
							</button>
						) : null}
					</li>
				))}
			</ul>
			<Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
				<DialogContent className="sm:max-w-4xl">
					{previewed ? (
						<>
							<DialogHeader>
								<DialogTitle className="text-base [overflow-wrap:anywhere]">
									{previewed.name}
								</DialogTitle>
								<DialogDescription className="[overflow-wrap:anywhere]">
									{title} · {fileDetails(previewed)}
								</DialogDescription>
							</DialogHeader>
							<DocumentPreview
								key={previewed.id}
								source={urlOf(previewed.id)}
								document={previewed}
							/>
							<a
								href={urlOf(previewed.id)}
								className={buttonVariants({
									variant: "outline",
									className: "justify-self-end max-sm:w-full max-sm:justify-self-stretch",
								})}
							>
								Download
							</a>
						</>
					) : null}
				</DialogContent>
			</Dialog>
		</>
	)
}

export function ApplicationDocuments({
	application,
	uploading,
	corrections,
	onChoose,
	onRemove,
}: {
	application: ApplicantApplication
	uploading?: { kind: ApplicantDocumentKind; name: string }
	/** Shown beside the documents that need another copy. */
	corrections?: ApplicantCorrection[]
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
		<div className={styles.documents}>
			{kinds.map(kind => {
				const saved = documents.filter(doc => doc.kind === kind)
				const correction = corrections?.find(({ item }) => item === kind)
				const required = APPLICANT_REQUIRED_DOCUMENTS.some(key => key === kind)
				return (
					<div
						key={kind}
						id={onChoose ? `onboarding-${kind}` : undefined}
						tabIndex={onChoose ? -1 : undefined}
						className={styles.dropField}
					>
						<div className={styles.dropLabel}>
							<span>{documentTitle(kind)}</span>
							{onChoose ? (
								<span className={required ? styles.badgeRequired : styles.badgeOptional}>
									{required ? "Required" : "Optional"}
								</span>
							) : null}
						</div>
						{correction ? (
							<p className={styles.correction}>
								<strong>Needs correction.</strong> {correction.remark}
							</p>
						) : null}
						{onChoose ? (
							<DocumentDropzone
								title={documentTitle(kind)}
								hasFile={saved.length > 0}
								disabled={
									saved.length >= APPLICANT_DOCUMENT_MAX_PER_KIND ||
									documents.length >= APPLICANT_DOCUMENT_MAX_COUNT
								}
								uploadingName={uploading?.kind === kind ? uploading.name : undefined}
								onFile={file => onChoose(kind, file)}
							/>
						) : null}
						<DocumentFiles
							title={documentTitle(kind)}
							documents={saved}
							urlOf={id => documentUrl(userId, id)}
							onRemove={onRemove}
						/>
					</div>
				)
			})}
		</div>
	)
}
