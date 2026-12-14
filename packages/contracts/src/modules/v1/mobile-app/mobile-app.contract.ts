import { oc } from "@orpc/contract"

import { MobileAppInfoSchema } from "./mobile-app.schema.js"

/**
 * Mobile app API contract (REL-7, REL-8)
 */
export const mobileAppContract = {
	/**
	 * Registered software identity and the minimum app version per platform
	 * GET /mobile/app-info
	 */
	info: oc
		.route({
			method: "GET",
			path: "/mobile/app-info",
			summary: "Mobile app information",
			description:
				"Returns the registered software name and version, and the minimum mobile app version for each platform (null when every build is allowed)",
			tags: ["Mobile app"],
			spec: spec => ({ ...spec, security: [] }),
		})
		.output(MobileAppInfoSchema),
}
