import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import ts from "typescript"

const page = new URL(
	"../../apps/web/app/(site)/(workspace)/accounting/sales-invoice/page.tsx",
	import.meta.url
)
const source = ts.createSourceFile(
	page.pathname,
	readFileSync(page, "utf8"),
	ts.ScriptTarget.Latest,
	true
)
const helpers = new Set(["buyerDeliveryLabel", "buyerEmailDeliveryLabel", "buyerDeliveryModes"])
const declarations = source.statements
	.filter(node => ts.isFunctionDeclaration(node) && helpers.has(node.name?.text))
	.map(node => node.getText())
	.join("\n")
const { outputText } = ts.transpileModule(declarations, {
	compilerOptions: { target: ts.ScriptTarget.ES2022 },
})
const { buyerDeliveryModes, buyerDeliveryLabel } = new Function(
	`${outputText}\nreturn { buyerDeliveryModes, buyerDeliveryLabel }`
)()

test("provider delivery or opening alone leaves the invoice at Email sent", () => {
	for (const provider of ["delivered", "opened", "delayed", "complained"]) {
		assert.deepEqual(
			buyerDeliveryModes(
				{ buyerDeliveryStatus: "sent", buyerEmailProviderStatus: provider },
				false
			),
			[{ mode: "email", label: "Email sent" }]
		)
	}
})

test("an email-link click and a successful document view are distinct", () => {
	const clicked = { buyerDeliveryStatus: "sent", buyerEmailReceived: true }
	assert.deepEqual(buyerDeliveryModes(clicked, false), [{ mode: "email", label: "Email received" }])
	assert.deepEqual(buyerDeliveryModes({ ...clicked, buyerAccessModes: ["email"] }, false), [
		{ mode: "email", label: "Email received" },
		{ mode: "email", label: "Invoice viewed" },
	])
	assert.deepEqual(buyerDeliveryModes({ buyerAccessModes: ["email"] }, false), [
		{ mode: "email", label: "Email received" },
		{ mode: "email", label: "Invoice viewed" },
	])
	assert.deepEqual(
		buyerDeliveryModes(
			{ ...clicked, buyerEmailReceived: false, buyerAccessModes: ["email"] },
			false
		),
		[
			{ mode: "email", label: "Email sent" },
			{ mode: "email", label: "Invoice viewed" },
		]
	)
})

test("a later email failure remains visible alongside any earlier invoice view", () => {
	for (const failure of [
		{ buyerDeliveryStatus: "failed" },
		{ buyerDeliveryStatus: "sent", buyerEmailProviderStatus: "bounced" },
	]) {
		assert.deepEqual(
			buyerDeliveryModes(
				{ ...failure, buyerEmailReceived: true, buyerAccessModes: ["email"] },
				false
			),
			[
				{ mode: "email", label: "Email failed" },
				{ mode: "email", label: "Invoice viewed" },
			]
		)
	}
	assert.equal(buyerDeliveryLabel("failed"), "Email failed")
	assert.equal(buyerDeliveryLabel("received"), "Email received")
})

test("QR and direct links report the same invoice-view status in their own channels", () => {
	assert.deepEqual(buyerDeliveryModes({ buyerCreatedModes: ["link", "qr"] }, false), [
		{ mode: "link", label: "Link created" },
		{ mode: "qr", label: "QR created" },
	])
	assert.deepEqual(buyerDeliveryModes({ buyerAccessModes: ["link", "qr", "legacy"] }, false), [
		{ mode: "link", label: "Invoice viewed" },
		{ mode: "qr", label: "Invoice viewed" },
		{ mode: "legacy", label: "Invoice viewed" },
	])
})
