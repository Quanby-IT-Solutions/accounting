import { expect, test } from "@playwright/test"

import { editableTinDigits } from "../app/(site)/(workspace)/accounting/bir-forms/pdf-character-cells"

test("does not redraw the five-digit branch code printed by fixed BIR templates", () => {
	expect(editableTinDigits("123-456-789-00000")).toBe("123456789")
	expect(editableTinDigits("12345678954321")).toBe("123456789")
})
