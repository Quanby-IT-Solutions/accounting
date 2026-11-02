import { createHash } from "node:crypto"

import { assertPasswordNotBreached } from "./password-breach-check"

const password = "Synthetic-Strong-Pass-491!"
const hash = createHash("sha1").update(password).digest("hex").toUpperCase()
let fetchMock: jest.SpyInstance
const originalMode = process.env.DEPLOYMENT_MODE

beforeEach(() => {
	delete process.env.DEPLOYMENT_MODE
	fetchMock = jest.spyOn(globalThis, "fetch")
})
afterEach(() => {
	fetchMock.mockRestore()
	if (originalMode === undefined) delete process.env.DEPLOYMENT_MODE
	else process.env.DEPLOYMENT_MODE = originalMode
})

describe("private breached password screening", () => {
	it("enforces the local policy without network access in on-premise mode", async () => {
		process.env.DEPLOYMENT_MODE = "onpremise"
		fetchMock.mockRejectedValue(new Error("No internet"))
		await expect(assertPasswordNotBreached(password)).resolves.toBeUndefined()
		await expect(assertPasswordNotBreached("Password12345!")).rejects.toMatchObject({ status: 400 })
		await expect(assertPasswordNotBreached("short")).rejects.toMatchObject({ status: 400 })
		expect(fetchMock).not.toHaveBeenCalled()
	})
	it("sends only five hash characters with padding, without a password, account or full hash", async () => {
		fetchMock.mockResolvedValue(new Response(`${"F".repeat(35)}:10\r\n${hash.slice(5)}:0\r\n`))
		await expect(assertPasswordNotBreached(password)).resolves.toBeUndefined()
		expect(fetchMock).toHaveBeenCalledWith(
			`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`,
			expect.objectContaining({
				headers: expect.objectContaining({ "Add-Padding": "true" }),
				redirect: "error",
			})
		)
		const sent = JSON.stringify(fetchMock.mock.calls)
		expect(sent).not.toContain(password)
		expect(sent).not.toContain(hash)
		expect(sent).not.toContain(hash.slice(5))
	})
	it("rejects a matching breached suffix even when it is lowercase", async () => {
		fetchMock.mockResolvedValue(new Response(`${hash.slice(5).toLowerCase()}:270\r\n`))
		await expect(assertPasswordNotBreached(password)).rejects.toMatchObject({ status: 400 })
	})
	it.each(["", "<html>Unavailable</html>", `${"F".repeat(34)}:1`, `${hash.slice(5)}:1\ninvalid`])(
		"fails closed on an invalid response without exposing password material",
		async body => {
			fetchMock.mockResolvedValue(new Response(body))
			await expect(assertPasswordNotBreached(password)).rejects.toMatchObject({
				status: 503,
				message: "Password security check is temporarily unavailable. Please try again.",
			})
		}
	)
	it("fails closed on upstream errors", async () => {
		fetchMock.mockResolvedValue(new Response("upstream error", { status: 503 }))
		await expect(assertPasswordNotBreached(password)).rejects.toMatchObject({ status: 503 })
	})
	it("fails closed on network errors and uses a short timeout signal", async () => {
		fetchMock.mockImplementation(async (_url, options) => {
			expect(options?.signal).toBeInstanceOf(AbortSignal)
			throw new DOMException("Timed out", "TimeoutError")
		})
		await expect(assertPasswordNotBreached(password)).rejects.toMatchObject({ status: 503 })
	})
})
