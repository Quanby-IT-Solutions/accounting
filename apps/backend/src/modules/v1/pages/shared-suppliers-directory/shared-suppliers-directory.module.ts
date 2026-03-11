import { Module } from "@nestjs/common"

import { SharedSuppliersDirectoryPageController } from "./shared-suppliers-directory.controller"
import { SharedSuppliersDirectoryPageService } from "./shared-suppliers-directory.service"

@Module({
	controllers: [SharedSuppliersDirectoryPageController],
	providers: [SharedSuppliersDirectoryPageService],
	exports: [SharedSuppliersDirectoryPageService],
})
export class SharedSuppliersDirectoryPageModule {}
