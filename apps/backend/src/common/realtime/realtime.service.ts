import { Injectable, type OnModuleDestroy } from "@nestjs/common"

import { RealtimeBusService } from "./realtime-bus.service"
import {
	RealtimeGateway,
	type AppNotificationEvent,
	type CollectionUpdatedEvent,
} from "./realtime.gateway"

@Injectable()
export class RealtimeService implements OnModuleDestroy {
	private readonly unsubscribe: () => void
	private readonly unsubscribeReconnect: () => void

	constructor(
		private readonly gateway: RealtimeGateway,
		private readonly bus: RealtimeBusService
	) {
		this.unsubscribe = bus.subscribe(event => gateway.emitCollectionUpdated(event))
		this.unsubscribeReconnect = bus.subscribeReconnect(() => gateway.emitWorkspaceResync())
	}

	onModuleDestroy() {
		this.unsubscribe()
		this.unsubscribeReconnect()
	}

	emitCollectionUpdated(event: CollectionUpdatedEvent) {
		if (!event.companyId) return
		this.bus.publish({ ...event, companyId: event.companyId })
	}

	emitNotificationCreated(notification: AppNotificationEvent) {
		this.gateway.emitNotificationCreated(notification)
	}
}
