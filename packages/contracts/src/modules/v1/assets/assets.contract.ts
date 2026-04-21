import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	AssetDisposalSchema,
	AssetIdSchema,
	AssetLifecycleEventSchema,
	AssetReferencesSchema,
	AssetSchema,
	CreateAssetDisposalSchema,
	CreateAssetLifecycleEventSchema,
	CreateAssetSchema,
	ListAssetAuditTrailSchema,
	ListAssetDisposalsSchema,
	ListAssetLifecycleEventsSchema,
	ListAssetsSchema,
} from "./assets.schema.js"

export const assetsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/assets",
			summary: "List assets",
			tags: ["Assets"],
		})
		.input(ListAssetsSchema.optional())
		.output(z.array(AssetSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/assets/{id}",
			summary: "Get asset by tag",
			tags: ["Assets"],
		})
		.input(AssetIdSchema)
		.output(AssetSchema),

	create: oc
		.route({
			method: "POST",
			path: "/assets",
			summary: "Create asset acquisition",
			tags: ["Assets"],
		})
		.input(CreateAssetSchema)
		.output(AssetSchema),

	references: oc
		.route({
			method: "GET",
			path: "/assets/meta/references",
			summary: "Get asset reference data",
			tags: ["Assets"],
		})
		.output(AssetReferencesSchema),
}

export const assetLifecycleEventsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/assets/lifecycle-events",
			summary: "List asset lifecycle events",
			tags: ["Assets"],
		})
		.input(ListAssetLifecycleEventsSchema.optional())
		.output(z.array(AssetLifecycleEventSchema)),

	create: oc
		.route({
			method: "POST",
			path: "/assets/lifecycle-events",
			summary: "Record an asset lifecycle event",
			tags: ["Assets"],
		})
		.input(CreateAssetLifecycleEventSchema)
		.output(AssetLifecycleEventSchema),
}

export const assetDisposalsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/assets/disposals",
			summary: "List asset disposals",
			tags: ["Assets"],
		})
		.input(ListAssetDisposalsSchema.optional())
		.output(z.array(AssetDisposalSchema)),

	create: oc
		.route({
			method: "POST",
			path: "/assets/disposals",
			summary: "Create asset disposal",
			tags: ["Assets"],
		})
		.input(CreateAssetDisposalSchema)
		.output(AssetDisposalSchema),
}

export const assetAuditTrailContract = {
	list: oc
		.route({
			method: "GET",
			path: "/assets/audit-trail",
			summary: "List asset audit trail entries",
			tags: ["Assets"],
		})
		.input(ListAssetAuditTrailSchema.optional())
		.output(z.array(AssetLifecycleEventSchema)),
}
