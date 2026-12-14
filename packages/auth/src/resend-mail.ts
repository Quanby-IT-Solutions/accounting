import { readFile } from "node:fs/promises"

interface ResendMailAttachment {
	filename: string
	cid?: string
	contentType?: string
}

export interface ResendMailMessage {
	from: string
	to: string
	subject: string
	html: string
	attachments?: (ResendMailAttachment & ({ path: string } | { content: Buffer }))[]
}

export interface ResendMailResult {
	messageId: string
	accepted?: never
}

export async function sendResendMail(
	apiKey: string,
	sender: string,
	message: ResendMailMessage
): Promise<ResendMailResult> {
	try {
		const attachments = await Promise.all(
			(message.attachments ?? []).map(async attachment => ({
				filename: attachment.filename,
				content: ("path" in attachment
					? await readFile(attachment.path)
					: attachment.content
				).toString("base64"),
				content_id: attachment.cid,
				content_type: attachment.contentType,
			}))
		)
		const response = await fetch("https://api.resend.com/emails", {
			method: "POST",
			headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
			redirect: "error",
			signal: AbortSignal.timeout(10_000),
			body: JSON.stringify({
				from: sender,
				to: [message.to],
				subject: message.subject,
				html: message.html,
				attachments: attachments.length ? attachments : undefined,
			}),
		})
		if (response.ok) {
			const result: unknown = await response.json()
			if (
				result &&
				typeof result === "object" &&
				"id" in result &&
				typeof result.id === "string" &&
				result.id.trim()
			) {
				return { messageId: result.id }
			}
		}
	} catch {
		// Provider errors can contain private message data or configuration details.
	}
	throw new Error("Mail delivery failed")
}
