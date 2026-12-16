import { Global, Module } from "@nestjs/common"

import { RealtimeBusService } from "./realtime-bus.service"
import { RealtimeGateway } from "./realtime.gateway"
import { RealtimeService } from "./realtime.service"

@Global()
@Module({
	providers: [RealtimeGateway, RealtimeBusService, RealtimeService],
	exports: [RealtimeBusService, RealtimeService],
})
export class RealtimeModule {}
