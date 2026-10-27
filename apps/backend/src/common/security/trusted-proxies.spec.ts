import express from "express"

import { trustedProxyCidrs } from "./trusted-proxies"

describe("trusted proxy client IPs", () => {
	it("defaults to ignoring all forwarded headers", () => {
		expect(trustedProxyCidrs(undefined)).toBe(false)
		expect(trustedProxyCidrs(" , ")).toBe(false)
	})
	it("normalizes only explicit proxy addresses and network ranges", () => {
		expect(trustedProxyCidrs(" 192.0.2.1,2001:db8::/64,192.0.2.1 ")).toEqual([
			"192.0.2.1",
			"2001:db8::/64",
		])
	})
	it.each([
		"true",
		"1",
		"loopback",
		"0.0.0.0/0",
		"::/0",
		"192.0.2.1/33",
		"2001:db8::/129",
		"192.0.2.1/no",
		"192.0.2.1/24/extra",
	])("rejects broad trust or an invalid allowlist: %s", configured => {
		expect(() => trustedProxyCidrs(configured)).toThrow("TRUSTED_PROXY_CIDRS")
	})

	it("stops at the first untrusted hop in the forwarded chain", () => {
		const app = express()
		app.set("trust proxy", trustedProxyCidrs("127.0.0.1/32,::1/128"))
		const incoming = Object.assign(Object.create(app.request), {
			app,
			socket: { remoteAddress: "127.0.0.1" },
			headers: { "x-forwarded-for": "forged, 192.0.2.5" },
		})
		expect(incoming.ip).toBe("192.0.2.5")
	})

	it("ignores a forged forwarded address when the connecting peer is not in the allowlist", () => {
		const app = express()
		app.set("trust proxy", trustedProxyCidrs("192.0.2.1/32"))
		const incoming = Object.assign(Object.create(app.request), {
			app,
			socket: { remoteAddress: "127.0.0.1" },
			headers: { "x-forwarded-for": "192.0.2.99" },
		})
		expect(incoming.ip).toBe("127.0.0.1")
	})
})
