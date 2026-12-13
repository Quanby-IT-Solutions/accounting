import { Controller } from "@nestjs/common"
import { Implement } from "@orpc/nest"
import { implement } from "@orpc/server"
import { AllowAnonymous } from "@thallesp/nestjs-better-auth"

import { v1 } from "@/config/api-versions.config"

import { MobileAppService } from "./mobile-app.service"

@Controller()
export class MobileAppController {
	constructor(private readonly service: MobileAppService) {}

	// REL-7 / REL-8: public, so the app can check its version before and after sign-in.
	@AllowAnonymous()
	@Implement(v1.mobileApp.info)
	async info() {
		return implement(v1.mobileApp.info).handler(async () => {
			return this.service.info()
		})
	}
}
