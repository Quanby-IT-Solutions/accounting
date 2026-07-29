"use client"

import { TIME_SHEETS_PAGE } from "@/features/accounting-fmis/financial-pages"

import { StaticAccountingRecordPage } from "../components/static-accounting-record-page"

export default function TimeSheetsPage() {
	return <StaticAccountingRecordPage module={TIME_SHEETS_PAGE} ocrDocumentType="time-sheets" />
}
