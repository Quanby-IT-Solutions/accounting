type IntentStorage = Pick<Storage, "getItem" | "setItem">

/** Save the request before sending, so the same device lookup can safely retry it. */
export function loadOrCreateReservationIntent(
	storage: IntentStorage,
	scopeKey: string,
	deviceId: string,
	documentType: string,
	reservations: ReadonlyArray<{ requestId: string }>,
	newId: () => string
) {
	const key = `qacctg:offline-reservation:${JSON.stringify([scopeKey, deviceId, documentType])}`
	const pending = storage.getItem(key)
	if (pending && !reservations.some(block => block.requestId === pending)) return pending
	const id = newId()
	storage.setItem(key, id)
	return id
}
