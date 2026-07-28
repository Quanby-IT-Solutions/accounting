import { Module } from "@nestjs/common"

import { LooseleafBooksController } from "./looseleaf-books.controller"
import { LooseleafBooksService } from "./looseleaf-books.service"

@Module({
	controllers: [LooseleafBooksController],
	providers: [LooseleafBooksService],
	exports: [LooseleafBooksService],
})
export class LooseleafBooksModule {}
