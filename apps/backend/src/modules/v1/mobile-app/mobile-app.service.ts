import { Injectable } from "@nestjs/common"

import {
	PRODUCT_NAME,
	PRODUCT_VERSION,
	PRODUCT_VERSION_LABEL,
} from "@repo/contracts/product-identity"

import type { V1Outputs } from "@/config/contract-types"
import { env } from "@/config/env.config"

import { resolveMobileMinVersions } from "./mobile-version"

type MobileAppInfo = V1Outputs["mobileApp"]["info"]

@Injectable()
export class MobileAppService {
	/** REL-7 / REL-8: the registered software identity and the per-platform minimum build. */
	info(): MobileAppInfo {
		return {
			softwareName: PRODUCT_NAME,
			softwareVersion: PRODUCT_VERSION,
			softwareVersionLabel: PRODUCT_VERSION_LABEL,
			minVersion: resolveMobileMinVersions(env),
		}
	}
}
