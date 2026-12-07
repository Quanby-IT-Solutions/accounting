import assert from "node:assert/strict"
import test from "node:test"

import {
	AUTH_CLIENT_ADDRESS_HEADER,
	clientAddressStartupWarning,
	createClientAddressStamp,
	getAuthClientAddressMode,
	normalizeClientAddress,
} from "../dist/client-address.js"

test("legacy is the default; only exactly trusted switches it on", () => {
	assert.equal(getAuthClientAddressMode({}), "legacy")
	assert.equal(getAuthClientAddressMode({ AUTH_CLIENT_ADDRESS_MODE: "legacy" }), "legacy")
	assert.equal(getAuthClientAddressMode({ AUTH_CLIENT_ADDRESS_MODE: "yes" }), "legacy")
	assert.equal(getAuthClientAddressMode({ AUTH_CLIENT_ADDRESS_MODE: " Trusted " }), "trusted")
	assert.equal(AUTH_CLIENT_ADDRESS_HEADER, "x-auth-client-address")
})

test("the stamp drops any inbound value and sets req.ip", () => {
	const stamp = createClientAddressStamp()
	const req = { ip: "::ffff:203.0.113.7", headers: { [AUTH_CLIENT_ADDRESS_HEADER]: "1.2.3.4", "x-forwarded-for": "1.2.3.4" } }
	let called = false
	stamp(req, {}, () => (called = true))
	assert.equal(called, true)
	assert.equal(req.headers[AUTH_CLIENT_ADDRESS_HEADER], "203.0.113.7")
	const noIp = { headers: { [AUTH_CLIENT_ADDRESS_HEADER]: "1.2.3.4" } }
	stamp(noIp, {}, () => {})
	assert.equal(noIp.headers[AUTH_CLIENT_ADDRESS_HEADER], undefined, "a forged value never survives")
	assert.equal(normalizeClientAddress("2001:db8::1"), "2001:db8::1")
	assert.equal(normalizeClientAddress(" "), undefined)
})

test("one warning only for trusted mode in production without trusted proxies", () => {
	assert.equal(clientAddressStartupWarning({}), null)
	assert.equal(clientAddressStartupWarning({ AUTH_CLIENT_ADDRESS_MODE: "trusted", NODE_ENV: "development" }), null)
	assert.equal(clientAddressStartupWarning({ AUTH_CLIENT_ADDRESS_MODE: "trusted", NODE_ENV: "production", TRUSTED_PROXY_CIDRS: "172.18.0.0/16" }), null)
	assert.match(clientAddressStartupWarning({ AUTH_CLIENT_ADDRESS_MODE: "trusted", NODE_ENV: "production" }), /share one sign-in limit/)
})
