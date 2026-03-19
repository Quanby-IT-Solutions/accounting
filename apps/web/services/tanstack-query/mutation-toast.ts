import type { Mutation } from "@tanstack/react-query"
import { toast } from "sonner"

type MutationToastMeta = {
	silent?: boolean
	loading?: string
	success?: string
	error?: string
}

const TOAST_ID_KEY = "__mutationToastId"

type MutationWithToastId = Mutation<unknown, unknown, unknown, unknown> & {
	[TOAST_ID_KEY]?: string | number
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null
}

function asString(value: unknown): string | null {
	return typeof value === "string" && value.trim().length > 0 ? value : null
}

function getMetaToast(mutation: Mutation<unknown, unknown, unknown, unknown>): MutationToastMeta {
	const meta = asRecord(mutation.options.meta)
	const toastMeta = asRecord(meta?.toast)
	if (!toastMeta) return {}

	return {
		silent: toastMeta.silent === true,
		loading: asString(toastMeta.loading) ?? undefined,
		success: asString(toastMeta.success) ?? undefined,
		error: asString(toastMeta.error) ?? undefined,
	}
}

function getMutationKeyText(mutation: Mutation<unknown, unknown, unknown, unknown>): string {
	const key = mutation.options.mutationKey
	if (!Array.isArray(key)) return ""
	return key
		.flatMap(value => {
			if (typeof value === "string") return [value]
			if (typeof value === "number") return [String(value)]
			if (Array.isArray(value)) return value.map(item => String(item))
			return []
		})
		.join(".")
		.toLowerCase()
}

function getVerb(keyText: string): "create" | "update" | "delete" | "login" | "logout" | "default" {
	if (
		keyText.includes("create") ||
		keyText.includes("add") ||
		keyText.includes("register") ||
		keyText.includes("sign-up")
	) {
		return "create"
	}
	if (
		keyText.includes("update") ||
		keyText.includes("edit") ||
		keyText.includes("patch") ||
		keyText.includes("approve") ||
		keyText.includes("submit")
	) {
		return "update"
	}
	if (
		keyText.includes("delete") ||
		keyText.includes("remove") ||
		keyText.includes("archive")
	) {
		return "delete"
	}
	if (
		keyText.includes("login") ||
		keyText.includes("sign-in") ||
		keyText.includes("signin") ||
		keyText.includes("authenticate")
	) {
		return "login"
	}
	if (
		keyText.includes("logout") ||
		keyText.includes("sign-out") ||
		keyText.includes("signout")
	) {
		return "logout"
	}
	return "default"
}

function getDefaultLoadingMessage(verb: ReturnType<typeof getVerb>): string {
	if (verb === "create") return "Creating..."
	if (verb === "update") return "Saving..."
	if (verb === "delete") return "Deleting..."
	if (verb === "login") return "Signing in..."
	if (verb === "logout") return "Signing out..."
	return "Processing..."
}

function getDefaultSuccessMessage(verb: ReturnType<typeof getVerb>): string {
	if (verb === "create") return "Created successfully."
	if (verb === "update") return "Saved successfully."
	if (verb === "delete") return "Deleted successfully."
	if (verb === "login") return "Signed in successfully."
	if (verb === "logout") return "Signed out successfully."
	return "Request completed."
}

export function getReadableErrorMessage(error: unknown, fallback = "Request failed."): string {
	if (error instanceof Error) {
		const direct = asString(error.message)
		if (direct) return direct
	}

	const record = asRecord(error)
	if (!record) return fallback

	const direct = asString(record.message)
	if (direct) return direct

	const nestedError = asRecord(record.error)
	if (nestedError) {
		const nestedMessage = asString(nestedError.message)
		if (nestedMessage) return nestedMessage
		const nestedText = asString(nestedError.error)
		if (nestedText) return nestedText
	}

	const data = asRecord(record.data)
	if (data) {
		const dataMessage = asString(data.message)
		if (dataMessage) return dataMessage
		const issue = asRecord(data.error)
		if (issue) {
			const issueMessage = asString(issue.message)
			if (issueMessage) return issueMessage
		}
	}

	const statusText = asString(record.statusText)
	if (statusText) return statusText

	return fallback
}

function isBrowser(): boolean {
	return typeof window !== "undefined"
}

export function notifyMutationPending(mutation: Mutation<unknown, unknown, unknown, unknown>) {
	if (!isBrowser()) return

	const metaToast = getMetaToast(mutation)
	if (metaToast.silent) return

	const verb = getVerb(getMutationKeyText(mutation))
	const message = metaToast.loading ?? getDefaultLoadingMessage(verb)
	const toastId = toast.loading(message)
	;(mutation as MutationWithToastId)[TOAST_ID_KEY] = toastId
}

export function notifyMutationSuccess(mutation: Mutation<unknown, unknown, unknown, unknown>) {
	if (!isBrowser()) return

	const metaToast = getMetaToast(mutation)
	if (metaToast.silent) return

	const verb = getVerb(getMutationKeyText(mutation))
	const message = metaToast.success ?? getDefaultSuccessMessage(verb)
	const toastId = (mutation as MutationWithToastId)[TOAST_ID_KEY]
	toast.success(message, toastId ? { id: toastId } : undefined)
}

export function notifyMutationError(
	mutation: Mutation<unknown, unknown, unknown, unknown>,
	error: unknown
) {
	if (!isBrowser()) return

	const metaToast = getMetaToast(mutation)
	if (metaToast.silent) return

	const message = metaToast.error ?? getReadableErrorMessage(error)
	const toastId = (mutation as MutationWithToastId)[TOAST_ID_KEY]
	toast.error(message, toastId ? { id: toastId } : undefined)
}

