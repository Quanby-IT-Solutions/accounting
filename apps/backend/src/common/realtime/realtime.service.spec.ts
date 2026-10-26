import { RealtimeService } from "./realtime.service"

jest.mock("./realtime.gateway", () => ({ RealtimeGateway: class {} }))
jest.mock("./realtime-bus.service", () => ({ RealtimeBusService: class {} }))

describe("company realtime bus delivery", () => {
	function fixture() {
		let receive: (event: any) => void = () => {}
		let reconnect: () => void = () => {}
		const unsubscribe = jest.fn()
		const unsubscribeReconnect = jest.fn()
		const gateway = {
			emitCollectionUpdated: jest.fn(),
			emitNotificationCreated: jest.fn(),
			emitWorkspaceResync: jest.fn(),
		}
		const bus = {
			subscribe: jest.fn(callback => {
				receive = callback
				return unsubscribe
			}),
			subscribeReconnect: jest.fn(callback => {
				reconnect = callback
				return unsubscribeReconnect
			}),
			publish: jest.fn(event => receive(event)),
		}
		const service = new RealtimeService(gateway as any, bus as any)
		return { service, bus, gateway, unsubscribe, unsubscribeReconnect, receive, reconnect }
	}

	const event = {
		moduleKey: "sales-invoices",
		collectionKey: "*",
		companyId: "company-a",
		actorId: "actor-a",
		updatedAt: "2026-10-23T00:00:00.000Z",
	}

	it("publishes once and delivers local and peer events without rebroadcast loops", () => {
		const { service, bus, gateway, receive } = fixture()
		service.emitCollectionUpdated(event)
		expect(bus.publish).toHaveBeenCalledTimes(1)
		expect(gateway.emitCollectionUpdated).toHaveBeenCalledTimes(1)
		expect(gateway.emitCollectionUpdated).toHaveBeenCalledWith(event)
		receive({ ...event, companyId: "company-b" })
		expect(gateway.emitCollectionUpdated).toHaveBeenCalledTimes(2)
		expect(bus.publish).toHaveBeenCalledTimes(1)
	})

	it("drops unknown ownership and resyncs local viewers after listener recovery", () => {
		const { service, bus, gateway, reconnect } = fixture()
		service.emitCollectionUpdated({ ...event, companyId: undefined })
		expect(bus.publish).not.toHaveBeenCalled()
		reconnect()
		expect(gateway.emitWorkspaceResync).toHaveBeenCalledTimes(1)
		expect(bus.publish).not.toHaveBeenCalled()
	})

	it("releases subscriptions on shutdown", () => {
		const { service, unsubscribe, unsubscribeReconnect } = fixture()
		service.onModuleDestroy()
		expect(unsubscribe).toHaveBeenCalledTimes(1)
		expect(unsubscribeReconnect).toHaveBeenCalledTimes(1)
	})
})
