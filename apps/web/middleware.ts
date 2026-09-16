import { NextResponse, type NextRequest } from "next/server"

export function middleware(request: NextRequest) {
	// Resolve retired URLs before layout access checks or streamed page redirects.
	// Each destination still performs its normal session and permission checks.
	const legacyRoutes: Record<string, string> = {
		"/accounting/accounting-engine": "/accounting/general-journal",
		"/accounting/users-roles": "/accounting/user-management",
		"/accounting/branch-setup": "/accounting/company-profile",
		"/accounting/pos-terminals": "/accounting/company-profile",
	}
	const canonicalPath = legacyRoutes[request.nextUrl.pathname]
	if (canonicalPath) {
		const destination = request.nextUrl.clone()
		destination.pathname = canonicalPath
		return NextResponse.redirect(destination)
	}

	const requestHeaders = new Headers(request.headers)
	requestHeaders.set("x-pathname", request.nextUrl.pathname)

	return NextResponse.next({
		request: {
			headers: requestHeaders,
		},
	})
}

export const config = {
	matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
}
