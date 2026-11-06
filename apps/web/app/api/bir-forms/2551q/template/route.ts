import { readFile } from "node:fs/promises"
import { join } from "node:path"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const headers = {
	"Cache-Control": "no-store, max-age=0",
	"X-Content-Type-Options": "nosniff",
}

/** The public blank form travels as JSON so download managers do not capture it. */
export async function GET() {
	try {
		const bytes = await readFile(
			join(process.cwd(), "public", "bir-forms", "2551Q-Jan-2018-ENCS-final-rev-3.pdf")
		)
		if (!/^%PDF-\d\.\d/.test(bytes.subarray(0, 8).toString("ascii"))) {
			return Response.json(
				{
					message: "The BIR Form 2551Q template is unavailable. Reload the preview and try again.",
				},
				{ status: 503, headers }
			)
		}
		return Response.json({ base64: bytes.toString("base64") }, { headers })
	} catch {
		return Response.json(
			{
				message:
					"The BIR Form 2551Q template could not be loaded. Reload the preview and try again.",
			},
			{ status: 503, headers }
		)
	}
}
