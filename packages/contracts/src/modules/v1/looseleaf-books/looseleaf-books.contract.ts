import { oc } from "@orpc/contract"
import { z } from "zod"

import {
	CreateLooseleafSourceDocumentSchema,
	ListLooseleafSourceDocumentsSchema,
	LooseleafBookPayloadSchema,
	LooseleafSourceDocumentIdSchema,
	LooseleafSourceDocumentSchema,
	UpdateLooseleafSourceDocumentSchema,
} from "./looseleaf-books.schema.js"

const TAG = "Looseleaf Books of Accounts"

export const looseleafBooksContract = {
	list: oc
		.route({
			method: "GET",
			path: "/looseleaf-books/source-documents",
			summary: "List source documents for the looseleaf books",
			tags: [TAG],
		})
		.input(ListLooseleafSourceDocumentsSchema.optional())
		.output(LooseleafBookPayloadSchema),
	get: oc
		.route({
			method: "GET",
			path: "/looseleaf-books/source-documents/{id}",
			summary: "Get a looseleaf source document",
			tags: [TAG],
		})
		.input(LooseleafSourceDocumentIdSchema)
		.output(LooseleafSourceDocumentSchema),
	create: oc
		.route({
			method: "POST",
			path: "/looseleaf-books/source-documents",
			summary: "Create a looseleaf source document",
			tags: [TAG],
		})
		.input(CreateLooseleafSourceDocumentSchema)
		.output(LooseleafSourceDocumentSchema),
	update: oc
		.route({
			method: "PATCH",
			path: "/looseleaf-books/source-documents/{id}",
			summary: "Update a looseleaf source document",
			tags: [TAG],
		})
		.input(UpdateLooseleafSourceDocumentSchema)
		.output(LooseleafSourceDocumentSchema),
	delete: oc
		.route({
			method: "DELETE",
			path: "/looseleaf-books/source-documents/{id}",
			summary: "Delete a looseleaf source document",
			tags: [TAG],
		})
		.input(LooseleafSourceDocumentIdSchema)
		.output(z.void()),
} as const

export type LooseleafBooksContract = typeof looseleafBooksContract
