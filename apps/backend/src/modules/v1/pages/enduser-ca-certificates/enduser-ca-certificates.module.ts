import { Module } from "@nestjs/common"

import { EnduserCaCertificatesPageController } from "./enduser-ca-certificates.controller"
import { EnduserCaCertificatesPageService } from "./enduser-ca-certificates.service"

@Module({
	controllers: [EnduserCaCertificatesPageController],
	providers: [EnduserCaCertificatesPageService],
	exports: [EnduserCaCertificatesPageService],
})
export class EnduserCaCertificatesPageModule {}
