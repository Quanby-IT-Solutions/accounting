import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	BillingCollectionSchema,
	BillingRecordIdSchema,
	BillingRecordSchema,
	CreateBillingCollectionSchema,
	CreateBillingRecordSchema,
	ListBillingCollectionsSchema,
	ListBillingRecordsSchema,
	SetBillingRecordStatusSchema,
	UpdateBillingRecordSchema,
} from "./billing-collections.schema.js"

const BILLING_COLLECTIONS_TAG = "Billing & Collections"

export const billingRecordsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/billing-collections/records",
			summary: "List billing records",
			tags: [BILLING_COLLECTIONS_TAG],
		})
		.input(ListBillingRecordsSchema.optional())
		.output(z.array(BillingRecordSchema)),

	get: oc
		.route({
			method: "GET",
			path: "/billing-collections/records/{id}",
			summary: "Get billing record",
			tags: [BILLING_COLLECTIONS_TAG],
		})
		.input(BillingRecordIdSchema)
		.output(BillingRecordSchema),

	create: oc
		.route({
			method: "POST",
			path: "/billing-collections/records",
			summary: "Create billing record",
			tags: [BILLING_COLLECTIONS_TAG],
		})
		.input(CreateBillingRecordSchema)
		.output(BillingRecordSchema),

	update: oc
		.route({
			method: "PATCH",
			path: "/billing-collections/records/{id}",
			summary: "Update billing record",
			tags: [BILLING_COLLECTIONS_TAG],
		})
		.input(UpdateBillingRecordSchema)
		.output(BillingRecordSchema),

	setStatus: oc
		.route({
			method: "POST",
			path: "/billing-collections/records/{id}/status",
			summary: "Change billing record status",
			tags: [BILLING_COLLECTIONS_TAG],
		})
		.input(SetBillingRecordStatusSchema)
		.output(BillingRecordSchema),
} as const

export const billingCollectionsContract = {
	list: oc
		.route({
			method: "GET",
			path: "/billing-collections/collections",
			summary: "List billing collections",
			tags: [BILLING_COLLECTIONS_TAG],
		})
		.input(ListBillingCollectionsSchema.optional())
		.output(z.array(BillingCollectionSchema)),

	create: oc
		.route({
			method: "POST",
			path: "/billing-collections/collections",
			summary: "Record billing collection",
			tags: [BILLING_COLLECTIONS_TAG],
		})
		.input(CreateBillingCollectionSchema)
		.output(BillingCollectionSchema),
} as const

export type BillingRecordsContract = typeof billingRecordsContract
export type BillingCollectionsContract = typeof billingCollectionsContract
