import { BadRequestException, Injectable } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import {
	AnalyzeDocumentCommand,
	TextractClient,
	type Block,
	type Relationship,
} from "@aws-sdk/client-textract"

import { S3Service } from "@/modules/s3/s3.service"

import type {
	OcrField,
	OcrFieldSource,
	OcrTable,
	SourceDocumentOcrResult,
	SourceDocumentOcrType,
} from "./ocr.types"

const MAX_DOCUMENT_SIZE = 5 * 1024 * 1024
const SUPPORTED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/tiff", "application/pdf"])

type OcrQueryAlias = {
	alias: string
	text: string
	formLabels?: string[]
}

const QUERY_ALIASES: Record<SourceDocumentOcrType, OcrQueryAlias[]> = {
	"invoices": [
		{ alias: "invoice_number", text: "What is the invoice number?" },
		{ alias: "document_date", text: "What is the invoice date?" },
		{
			alias: "customer_name",
			text: "What is the name in the Sold To field?",
			formLabels: ["Sold to"],
		},
		{ alias: "customer_tin", text: "What is the customer TIN?", formLabels: ["TIN"] },
		{
			alias: "customer_address",
			text: "What is the customer address?",
			formLabels: ["Address"],
		},
		{ alias: "business_style", text: "What is the business style?" },
		{ alias: "terms", text: "What are the invoice terms?" },
		{ alias: "osca_pwd_id_no", text: "What is the OSCA or PWD ID number?" },
		{
			alias: "cardholder_signature",
			text: "What is the cardholder signature or name?",
			formLabels: ["Cardholder's Signature"],
		},
		{ alias: "description", text: "What is the description of the invoice?" },
		{ alias: "subtotal", text: "What is the subtotal or VAT exclusive amount?" },
		{ alias: "vatable_sales", text: "What is the VATable sales amount?" },
		{ alias: "vat_exempt_sales", text: "What is the VAT-exempt sales amount?" },
		{ alias: "vat_zero_rated_sales", text: "What is the VAT zero-rated sales amount?" },
		{ alias: "vat_amount", text: "What is the VAT amount?" },
		{ alias: "total_amount", text: "What is the total amount?" },
		{
			alias: "total_sales_vat_inclusive",
			text: "What is the total sales VAT-inclusive amount?",
		},
		{ alias: "less_vat", text: "What is the amount shown as Less VAT?" },
		{ alias: "amount_net_of_vat", text: "What is the amount net of VAT?" },
		{
			alias: "sc_pwd_discount",
			text: "What is the senior citizen or PWD discount amount?",
		},
		{ alias: "withholding_tax", text: "What is the withholding tax amount?" },
		{ alias: "amount_due", text: "What is the amount due before added VAT?" },
		{
			alias: "additional_vat",
			text: "What is the amount shown as Add VAT?",
			formLabels: ["Add VAT"],
		},
		{ alias: "total_amount_due", text: "What is the total amount due?" },
	],
	"purchase-invoices": [
		{ alias: "invoice_number", text: "What is the supplier invoice number?" },
		{ alias: "document_date", text: "What is the supplier invoice date?" },
		{ alias: "vendor_name", text: "What is the vendor or supplier name?" },
		{ alias: "vendor_tin", text: "What is the vendor TIN?" },
		{ alias: "vendor_address", text: "What is the vendor address?" },
		{ alias: "description", text: "What goods or services are described on the invoice?" },
		{ alias: "subtotal", text: "What is the subtotal or VAT exclusive amount?" },
		{ alias: "vat_amount", text: "What is the VAT amount?" },
		{ alias: "total_amount", text: "What is the total amount?" },
	],
	"receipts": [
		{ alias: "receipt_number", text: "What is the receipt number?" },
		{ alias: "document_date", text: "What is the receipt date?" },
		{ alias: "customer_name", text: "What is the customer name?" },
		{ alias: "customer_tin", text: "What is the customer TIN?" },
		{ alias: "customer_address", text: "What is the customer address?" },
		{ alias: "amount", text: "What is the amount paid or received?" },
		{ alias: "vat_amount", text: "What is the VAT amount?" },
	],
	"bank-statements": [
		{ alias: "bank_name", text: "What is the bank name?" },
		{ alias: "account_number", text: "What is the bank account number?" },
		{ alias: "statement_period", text: "What is the statement period?" },
		{ alias: "transaction_date", text: "What is the transaction date?" },
		{ alias: "reference_number", text: "What is the transaction reference number?" },
		{ alias: "description", text: "What is the transaction description?" },
		{ alias: "debit", text: "What is the debit amount?" },
		{ alias: "credit", text: "What is the credit amount?" },
		{ alias: "balance", text: "What is the account balance?" },
	],
	"time-sheets": [
		{ alias: "employee_name", text: "What is the employee name?" },
		{ alias: "pay_period", text: "What is the pay period?" },
		{ alias: "regular_hours", text: "What are the regular hours?" },
		{ alias: "overtime_hours", text: "What are the overtime hours?" },
		{ alias: "date", text: "What is the date?" },
	],
}

function normalizeText(value: string) {
	return value
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()
}

function textFromBlock(block: Block, blocksById: Map<string, Block>) {
	const childIds = (block.Relationships ?? [])
		.filter((relationship: Relationship) => relationship.Type === "CHILD")
		.flatMap(relationship => relationship.Ids ?? [])

	return childIds
		.map(id => blocksById.get(id))
		.map(child => {
			if (child?.BlockType === "SELECTION_ELEMENT")
				return child.SelectionStatus === "SELECTED" ? "Yes" : "No"
			return child?.Text ?? ""
		})
		.filter(Boolean)
		.join(" ")
		.trim()
}

function answerText(block: Block, blocksById: Map<string, Block>) {
	const answerIds = (block.Relationships ?? [])
		.filter((relationship: Relationship) => relationship.Type === "ANSWER")
		.flatMap(relationship => relationship.Ids ?? [])
	return answerIds
		.map(id => blocksById.get(id))
		.map(answer => answer?.Text ?? "")
		.filter(Boolean)
		.join(" ")
		.trim()
}

function field(value: string | null, confidence: number | null, source: OcrFieldSource): OcrField {
	return { value: value || null, confidence, source }
}

function parseQueryFields(blocks: Block[], blocksById: Map<string, Block>) {
	const fields = new Map<string, OcrField>()
	for (const block of blocks) {
		if (block.BlockType !== "QUERY" || !block.Query?.Alias) continue
		const answer = answerText(block, blocksById)
		const answerBlock = (block.Relationships ?? [])
			.filter(relationship => relationship.Type === "ANSWER")
			.flatMap(relationship => relationship.Ids ?? [])
			.map(id => blocksById.get(id))
			.find(Boolean)
		fields.set(block.Query.Alias, field(answer, answerBlock?.Confidence ?? null, "query"))
	}
	return fields
}

function parseFormFields(blocks: Block[], blocksById: Map<string, Block>) {
	const fields = new Map<string, OcrField>()
	for (const keyBlock of blocks) {
		if (keyBlock.BlockType !== "KEY_VALUE_SET" || !keyBlock.EntityTypes?.includes("KEY")) continue
		const valueId = (keyBlock.Relationships ?? [])
			.filter(relationship => relationship.Type === "VALUE")
			.flatMap(relationship => relationship.Ids ?? [])[0]
		const valueBlock = valueId ? blocksById.get(valueId) : undefined
		if (!valueBlock) continue
		const key = normalizeText(textFromBlock(keyBlock, blocksById))
		const value = textFromBlock(valueBlock, blocksById)
		if (!key || !value) continue
		fields.set(key, field(value, valueBlock.Confidence ?? keyBlock.Confidence ?? null, "form"))
	}
	return fields
}

function parseTables(blocks: Block[], blocksById: Map<string, Block>): OcrTable[] {
	return blocks
		.filter(block => block.BlockType === "TABLE")
		.map(tableBlock => {
			const cellIds = (tableBlock.Relationships ?? [])
				.filter(relationship => relationship.Type === "CHILD")
				.flatMap(relationship => relationship.Ids ?? [])
			const cells = cellIds
				.map(id => blocksById.get(id))
				.filter((cell): cell is Block => Boolean(cell && cell.BlockType === "CELL"))
			const maxColumn = Math.max(0, ...cells.map(cell => cell.ColumnIndex ?? 0))
			const maxRow = Math.max(0, ...cells.map(cell => cell.RowIndex ?? 0))
			const rows = Array.from({ length: maxRow }, () => Array.from({ length: maxColumn }, () => ""))
			for (const cell of cells) {
				const row = (cell.RowIndex ?? 1) - 1
				const column = (cell.ColumnIndex ?? 1) - 1
				const targetRow = rows[row]
				if (targetRow && row >= 0 && column >= 0)
					targetRow[column] = textFromBlock(cell, blocksById)
			}
			return { headers: rows[0] ?? [], rows: rows.slice(1) }
		})
}

function mergeFormAliases(fields: Map<string, OcrField>, documentType: SourceDocumentOcrType) {
	const aliases = QUERY_ALIASES[documentType]
	const result = new Map(fields)
	for (const alias of aliases) {
		if (result.has(alias.alias)) continue
		const normalizedAliases = [alias.alias, ...(alias.formLabels ?? [])].map(normalizeText)
		const match = [...fields.entries()].find(([key]) => {
			const normalizedKey = normalizeText(key)
			return normalizedAliases.some(
				normalizedAlias =>
					normalizedKey === normalizedAlias || normalizedKey.includes(normalizedAlias)
			)
		})
		if (match) result.set(alias.alias, { ...match[1], source: "form" })
	}
	return result
}

export function parseTextractBlocks(
	blocks: Block[],
	documentType: SourceDocumentOcrType
): Pick<SourceDocumentOcrResult, "fields" | "tables" | "extractedText" | "overallConfidence"> {
	const blocksById = new Map(
		blocks.flatMap(block => (block.Id ? [[block.Id, block] as const] : []))
	)
	const queryFields = parseQueryFields(blocks, blocksById)
	const formFields = parseFormFields(blocks, blocksById)
	const merged = mergeFormAliases(formFields, documentType)
	for (const [alias, value] of queryFields) {
		if (value.value) merged.set(alias, value)
		else if (!merged.has(alias)) merged.set(alias, value)
	}
	const textBlocks = blocks
		.filter(block => block.BlockType === "LINE" && block.Text)
		.map(block => block.Text as string)
	const confidenceValues = [...merged.values()]
		.map(item => item.confidence)
		.filter((value): value is number => typeof value === "number")
	const overallConfidence = confidenceValues.length
		? confidenceValues.reduce((sum, value) => sum + value, 0) / confidenceValues.length
		: 0
	return {
		fields: Object.fromEntries(merged),
		tables: parseTables(blocks, blocksById),
		extractedText: textBlocks.join("\n"),
		overallConfidence,
	}
}

@Injectable()
export class TextractService {
	private readonly client: TextractClient

	constructor(
		private readonly configService: ConfigService,
		private readonly s3Service: S3Service
	) {
		const region =
			this.configService.get<string>("AWS_TEXTRACT_REGION") ??
			this.configService.get<string>("AWS_REGION")
		const accessKeyId = this.configService.get<string>("AWS_ACCESS_KEY_ID")
		const secretAccessKey = this.configService.get<string>("AWS_SECRET_ACCESS_KEY")
		if (!region || !accessKeyId || !secretAccessKey) {
			throw new Error(
				"AWS Textract configuration is missing. Please check AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_REGION."
			)
		}
		this.client = new TextractClient({
			region,
			credentials: { accessKeyId, secretAccessKey },
			...(this.configService.get<string>("AWS_ENDPOINT")
				? { endpoint: this.configService.get<string>("AWS_ENDPOINT") }
				: {}),
		})
	}

	async analyze(
		file: Express.Multer.File,
		documentType: SourceDocumentOcrType
	): Promise<SourceDocumentOcrResult> {
		if (!SUPPORTED_MIME_TYPES.has(file.mimetype)) {
			throw new BadRequestException("OCR supports JPEG, PNG, TIFF, and PDF files.")
		}
		if (file.size > MAX_DOCUMENT_SIZE) {
			throw new BadRequestException("OCR files must be 5 MB or smaller.")
		}

		const upload = await this.s3Service.uploadFile(file, "source-documents/ocr")
		const response = await this.client.send(
			new AnalyzeDocumentCommand({
				Document: { S3Object: { Bucket: upload.bucket, Name: upload.key } },
				FeatureTypes: ["FORMS", "TABLES", "QUERIES"],
				QueriesConfig: {
					Queries: QUERY_ALIASES[documentType].map(query => ({
						Text: query.text,
						Alias: query.alias,
					})),
				},
			})
		)
		const parsed = parseTextractBlocks(response.Blocks ?? [], documentType)
		const warnings =
			parsed.overallConfidence < 80
				? ["Some extracted values have low confidence. Please review them before saving."]
				: []
		return {
			documentType,
			sourceFile: {
				name: file.originalname,
				contentType: file.mimetype,
				size: file.size,
				key: upload.key,
			},
			...parsed,
			warnings,
		}
	}
}
