import { Module } from "@nestjs/common"

import { CanonicalPostingService } from "./canonical-posting.service"

@Module({
	// Invoice posting still uses these providers; accounting has no standalone API.
	providers: [CanonicalPostingService],
	exports: [CanonicalPostingService],
})
export class AccountingEngineModule {}
