import { Module } from "@nestjs/common"

import { ServiceNoticesController } from "./service-notices.controller"
import { ServiceNoticesService } from "./service-notices.service"

@Module({ controllers: [ServiceNoticesController], providers: [ServiceNoticesService] })
export class ServiceNoticesModule {}
