import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	EJournalExportInputSchema,
	EJournalExportResultSchema,
	EJournalManifestSchema,
	EJournalPreviewSchema,
	ListEJournalManifestsSchema,
} from "./e-journal.schema.js"

export const eJournalContract = {
	preview: oc
		.route({ method: "POST", path: "/e-journal/preview", tags: ["E-Journal"] })
		.input(EJournalExportInputSchema)
		.output(EJournalPreviewSchema),
	export: oc
		.route({ method: "POST", path: "/e-journal/export", tags: ["E-Journal"] })
		.input(EJournalExportInputSchema)
		.output(EJournalExportResultSchema),
	listManifests: oc
		.route({ method: "GET", path: "/e-journal/manifests", tags: ["E-Journal"] })
		.input(ListEJournalManifestsSchema.optional())
		.output(z.array(EJournalManifestSchema)),
} as const
