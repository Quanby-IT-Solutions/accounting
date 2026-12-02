import { renderPaperElectronicCopy } from "./paper-electronic-copy.render"
import type { SavedPaperSource } from "./paper-registration-source"

// Real PDFKit/font smoke tests complement the text-fact unit tests and Poppler visual QA.
it.each(["date", "legacy_unknown"] as const)(
	"renders a bounded %s source record without blank footer-only pages",
	async precision => {
		const source: SavedPaperSource = {
			id: 42,
			companyId: "company-a",
			bookletSerial: "BOOKLET-2026-0042",
			sourceDatePrecision: precision,
			sourceIssueDate: precision === "date" ? "2026-11-28" : null,
			issuedAt: "2026-11-27T16:00:00.000Z",
			deviceId: "Saved register device",
			customerName: "María de la Peña International Trading and Services ".repeat(4).slice(0, 160),
			customerTin: "123456789-00000",
			humanDetails: "Retain the signed paper original and compare its captured source facts. "
				.repeat(8)
				.slice(0, 500),
			vatable: "10000.00",
			vat: "1200.00",
			exempt: "250.00",
			zeroRated: "0.00",
			total: "11450.00",
			recordedBy: { userId: "original-recorder", userName: "Ana María Cruz" },
			recordedAt: "2026-12-02T01:00:00.000Z",
			sourceHash: precision === "date" ? "a".repeat(64) : null,
			evidence: precision === "date" ? "verified_server_envelope" : "legacy_record",
		}
		const bytes = await renderPaperElectronicCopy(source)
		expect(bytes.subarray(0, 5).toString()).toBe("%PDF-")
		expect(bytes.length).toBeGreaterThan(10_000)
		expect(bytes.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1)
	}
)
