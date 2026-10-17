import { offlineShellHtml } from "@/features/offline/lib/offline-shell"

export const dynamic = "force-dynamic"

export function GET() {
	return new Response(offlineShellHtml(), {
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "public, max-age=0, must-revalidate",
			"X-Robots-Tag": "noindex, nofollow",
			"X-QAcctg-Offline-Shell": "1",
			"X-Content-Type-Options": "nosniff",
		},
	})
}
