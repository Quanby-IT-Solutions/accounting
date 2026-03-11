import { Module } from "@nestjs/common"

import { PropertyCardsController } from "./property-cards.controller"
import { PropertyCardsService } from "./property-cards.service"

@Module({
	controllers: [PropertyCardsController],
	providers: [PropertyCardsService],
	exports: [PropertyCardsService],
})
export class PropertyCardsModule {}
