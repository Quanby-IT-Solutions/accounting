import { Injectable } from "@nestjs/common"

import { type AppNotificationEvent, type CollectionUpdatedEvent, RealtimeGateway } from "./realtime.gateway"

@Injectable()
export class RealtimeService {
	constructor(private readonly gateway: RealtimeGateway) {}

	emitCollectionUpdated(event: CollectionUpdatedEvent) {
		this.gateway.emitCollectionUpdated(event)
	}

	emitNotificationCreated(notification: AppNotificationEvent) {
		this.gateway.emitNotificationCreated(notification)
	}
}
