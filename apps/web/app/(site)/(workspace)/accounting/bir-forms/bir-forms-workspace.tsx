"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Badge } from "@/core/components/ui/badge"
import { Button } from "@/core/components/ui/button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/card"
import { Input } from "@/core/components/ui/input"
import { Label } from "@/core/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/core/components/ui/select"
import {
	getBirFormCatalogEntry,
	type BirFormSlug,
} from "@/features/accounting-fmis/bir-form-catalog"
import { useBirFormWorkspace } from "@/features/bir-compliance/api/use-bir-form-workspace"

import { Bir0605FormModal } from "./0605-form-modal"
import {
	calculateTotalAmount,
	createBlankBir0605Form,
	formatMoney,
	validateBir0605Form,
	yearEndedLabel,
	type Bir0605FormData,
} from "./0605-model"
import {
	BIR_0605_TEMPLATE_URL,
	buildFilledBir0605,
	pdfBlobFromBytes,
	pdfDataUrlFromBytes,
} from "./0605-pdf"
import { Bir0619EFormModal } from "./0619-e-form-modal"
import {
	calculateTotalRemittance,
	createBlankBir0619EForm,
	formatMoney as format0619EMoney,
	monthOfLabel,
	validateBir0619EForm,
	type Bir0619EFormData,
} from "./0619-e-model"
import {
	BIR_0619_E_TEMPLATE_URL,
	buildFilledBir0619E,
	pdfBlobFromBytes as pdf0619EBlobFromBytes,
	pdfDataUrlFromBytes as pdf0619EDataUrlFromBytes,
} from "./0619-e-pdf"
import { Bir0619FFormModal } from "./0619-f-form-modal"
import {
	calculateTotalRemittance as calculate0619FTotalRemittance,
	createBlankBir0619FForm,
	formatMoney as format0619FMoney,
	monthOfLabel as month0619FLabel,
	validateBir0619FForm,
	type Bir0619FFormData,
} from "./0619-f-model"
import {
	BIR_0619_F_TEMPLATE_URL,
	buildFilledBir0619F,
	pdfBlobFromBytes as pdf0619FBlobFromBytes,
	pdfDataUrlFromBytes as pdf0619FDataUrlFromBytes,
} from "./0619-f-pdf"
import { Bir1601CFormModal } from "./1601-c-form-modal"
import {
	calculateTotalAmountDue as calculate1601CTotalAmountDue,
	createBlankBir1601CForm,
	formatMoney as format1601CMoney,
	monthLabel as month1601CLabel,
	validateBir1601CForm,
	type Bir1601CFormData,
} from "./1601-c-model"
import {
	BIR_1601_C_TEMPLATE_URL,
	buildFilledBir1601C,
	pdfBlobFromBytes as pdf1601CBlobFromBytes,
	pdfDataUrlFromBytes as pdf1601CDataUrlFromBytes,
} from "./1601-c-pdf"
import { Bir1601EQFormModal } from "./1601-eq-form-modal"
import {
	calculateTotalAmountDue as calculate1601EQTotalAmountDue,
	createBlankBir1601EQForm,
	formatMoney as format1601EQMoney,
	quarterLabel as quarter1601EQLabel,
	validateBir1601EQForm,
	type Bir1601EQFormData,
} from "./1601-eq-model"
import {
	BIR_1601_EQ_TEMPLATE_URL,
	buildFilledBir1601EQ,
	pdfBlobFromBytes as pdf1601EQBlobFromBytes,
	pdfDataUrlFromBytes as pdf1601EQDataUrlFromBytes,
} from "./1601-eq-pdf"
import { Bir1601FQFormModal } from "./1601-fq-form-modal"
import {
	calculateTotalAmountDue,
	createBlankBir1601FQForm,
	formatMoney as format1601FQMoney,
	quarterLabel,
	validateBir1601FQForm,
	type Bir1601FQFormData,
} from "./1601-fq-model"
import {
	BIR_1601_FQ_TEMPLATE_URL,
	buildFilledBir1601FQ,
	pdfBlobFromBytes as pdf1601FQBlobFromBytes,
	pdfDataUrlFromBytes as pdf1601FQDataUrlFromBytes,
} from "./1601-fq-pdf"
import { Bir1604CFormModal } from "./1604-c-form-modal"
import {
	calculateTotalAmountRemitted as calculate1604CTotalAmountRemitted,
	createBlankBir1604CForm,
	formatMoney as format1604CMoney,
	validateBir1604CForm,
	yearLabel as year1604CLabel,
	type Bir1604CFormData,
} from "./1604-c-model"
import {
	BIR_1604_C_TEMPLATE_URL,
	buildFilledBir1604C,
	pdfBlobFromBytes as pdf1604CBlobFromBytes,
	pdfDataUrlFromBytes as pdf1604CDataUrlFromBytes,
} from "./1604-c-pdf"
import { Bir1604EFormModal } from "./1604-e-form-modal"
import {
	calculateGrandRemittanceTotal as calculate1604EGrandRemittanceTotal,
	createBlankBir1604EForm,
	formatMoney as format1604EMoney,
	validateBir1604EForm,
	yearLabel as year1604ELabel,
	type Bir1604EFormData,
} from "./1604-e-model"
import {
	BIR_1604_E_TEMPLATE_URL,
	buildFilledBir1604E,
	pdfBlobFromBytes as pdf1604EBlobFromBytes,
	pdfDataUrlFromBytes as pdf1604EDataUrlFromBytes,
} from "./1604-e-pdf"
import { Bir1604FFormModal } from "./1604-f-form-modal"
import {
	calculateGrandRemittanceTotal as calculate1604FGrandRemittanceTotal,
	createBlankBir1604FForm,
	formatMoney as format1604FMoney,
	validateBir1604FForm,
	yearLabel as year1604FLabel,
	type Bir1604FFormData,
} from "./1604-f-model"
import {
	BIR_1604_F_TEMPLATE_URL,
	buildFilledBir1604F,
	pdfBlobFromBytes as pdf1604FBlobFromBytes,
	pdfDataUrlFromBytes as pdf1604FDataUrlFromBytes,
} from "./1604-f-pdf"
import { Bir1700FormModal } from "./1700-form-modal"
import {
	calculateAggregatePayable as calculate1700AggregatePayable,
	createBlankBir1700Form,
	formatWhole as format1700Amount,
	validateBir1700Form,
	yearLabel as year1700Label,
	type Bir1700FormData,
} from "./1700-model"
import {
	BIR_1700_TEMPLATE_URL,
	buildFilledBir1700,
	pdfBlobFromBytes as pdf1700BlobFromBytes,
	pdfDataUrlFromBytes as pdf1700DataUrlFromBytes,
} from "./1700-pdf"
import { Bir1701FormModal } from "./1701-form-modal"
import {
	calculateAggregatePayable as calculate1701AggregatePayable,
	createBlankBir1701Form,
	formatWhole as format1701Amount,
	validateBir1701Form,
	type Bir1701FormData,
} from "./1701-model"
import { Bir1701MsFormModal } from "./1701-ms-form-modal"
import {
	calculateAggregatePayable as calculate1701MsAggregatePayable,
	createBlankBir1701MsForm,
	formatWhole as format1701MsAmount,
	validateBir1701MsForm,
	type Bir1701MsFormData,
} from "./1701-ms-model"
import {
	BIR_1701_MS_TEMPLATE_URL,
	buildFilledBir1701Ms,
	pdf1701MsBlobFromBytes,
	pdf1701MsDataUrlFromBytes,
} from "./1701-ms-pdf"
import {
	BIR_1701_TEMPLATE_URL,
	buildFilledBir1701,
	pdfBlobFromBytes as pdf1701BlobFromBytes,
	pdfDataUrlFromBytes as pdf1701DataUrlFromBytes,
} from "./1701-pdf"
import { Bir1701AFormModal } from "./1701a-form-modal"
import {
	calculateAggregatePayable as calculate1701AAggregatePayable,
	createBlankBir1701AForm,
	formatWhole as format1701AAmount,
	validateBir1701AForm,
	type Bir1701AFormData,
} from "./1701a-model"
import {
	BIR_1701A_TEMPLATE_URL,
	buildFilledBir1701A,
	pdfBlobFromBytes as pdf1701ABlobFromBytes,
	pdfDataUrlFromBytes as pdf1701ADataUrlFromBytes,
} from "./1701a-pdf"
import { Bir1701QFormModal } from "./1701q-form-modal"
import {
	calculateAggregatePayable as calculate1701QAggregatePayable,
	createBlankBir1701QForm,
	formatWhole as format1701QAmount,
	validateBir1701QForm,
	type Bir1701QFormData,
} from "./1701q-model"
import {
	BIR_1701Q_TEMPLATE_URL,
	buildFilledBir1701Q,
	pdf1701QBlobFromBytes,
	pdf1701QDataUrlFromBytes,
} from "./1701q-pdf"
import { Bir1702QFormModal } from "./1702q-form-modal"
import {
	calculateTotalAmountPayable as calculate1702QTotalAmountPayable,
	createBlankBir1702QForm,
	formatWhole as format1702QAmount,
	validateBir1702QForm,
	type Bir1702QFormData,
} from "./1702q-model"
import {
	BIR_1702Q_TEMPLATE_URL,
	buildFilledBir1702Q,
	pdf1702QBlobFromBytes,
	pdf1702QDataUrlFromBytes,
} from "./1702q-pdf"

type BirFormRecord = {
	id: string
	formNo: string
	data: Bir0605FormData
	status: "Draft" | "Ready for Filing"
}

type Bir0619ERecord = {
	id: string
	formNo: string
	data: Bir0619EFormData
	status: "Draft" | "Ready for Filing"
}

type Bir0619FRecord = {
	id: string
	formNo: string
	data: Bir0619FFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1601FQRecord = {
	id: string
	formNo: string
	data: Bir1601FQFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1601CRecord = {
	id: string
	formNo: string
	data: Bir1601CFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1601EQRecord = {
	id: string
	formNo: string
	data: Bir1601EQFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1604CRecord = {
	id: string
	formNo: string
	data: Bir1604CFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1604ERecord = {
	id: string
	formNo: string
	data: Bir1604EFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1604FRecord = {
	id: string
	formNo: string
	data: Bir1604FFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1700Record = {
	id: string
	formNo: string
	data: Bir1700FormData
	status: "Draft" | "Ready for Filing"
}

type Bir1701Record = {
	id: string
	formNo: string
	data: Bir1701FormData
	status: "Draft" | "Ready for Filing"
}

type Bir1701MsRecord = {
	id: string
	formNo: string
	data: Bir1701MsFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1701ARecord = {
	id: string
	formNo: string
	data: Bir1701AFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1701QRecord = {
	id: string
	formNo: string
	data: Bir1701QFormData
	status: "Draft" | "Ready for Filing"
}

type Bir1702QRecord = {
	id: string
	formNo: string
	data: Bir1702QFormData
	status: "Draft" | "Ready for Filing"
}

function filterFormRecords<
	TRecord extends {
		formNo: string
		data: unknown
		status: "Draft" | "Ready for Filing"
	},
>(records: readonly TRecord[], search: string, status: "all" | TRecord["status"]) {
	const normalizedSearch = search.trim().toLowerCase()
	return records.filter(record => {
		if (status !== "all" && record.status !== status) return false
		if (!normalizedSearch) return true
		return `${record.formNo} ${JSON.stringify(record.data)}`
			.toLowerCase()
			.includes(normalizedSearch)
	})
}

type SharedBirFormSlug = Exclude<
	BirFormSlug,
	"1702-ex" | "1702-mx" | "1702-rt" | "2000-dst" | "2550q" | "2551q"
>

export function BirFormsWorkspace({ formSlug }: { formSlug: SharedBirFormSlug }) {
	const formMeta = getBirFormCatalogEntry(formSlug)
	const { persistDraft, persistedRecords } = useBirFormWorkspace(formMeta.formNo)
	function persistCurrentDraft(
		formNumber: string,
		formData: Record<string, unknown>,
		templatePath: string
	) {
		const rawYear =
			formData.yearEndedYear ?? formData.year ?? formData.taxableYear ?? formData.monthOf
		const filingYear =
			Number(String(rawYear ?? new Date().getFullYear()).slice(0, 4)) || new Date().getFullYear()
		void persistDraft({ formNumber, filingYear, formData, templatePath })
	}
	const [search, setSearch] = useState("")
	const [statusFilter, setStatusFilter] = useState<"all" | "Draft" | "Ready for Filing">("all")
	const [form, setForm] = useState<Bir0605FormData>(() => createBlankBir0605Form())
	const [records, setRecords] = useState<BirFormRecord[]>([
		{
			id: "bir-0605-2026-0001",
			formNo: "BIR-0605-2026-0001",
			data: createBlankBir0605Form(),
			status: "Draft",
		},
	])
	const [isFormOpen, setIsFormOpen] = useState(false)
	const [editingRecordId, setEditingRecordId] = useState<string | null>(null)
	const [isGenerating, setIsGenerating] = useState(false)
	const [templateBytes, setTemplateBytes] = useState<ArrayBuffer | null>(null)
	const [previewSource, setPreviewSource] = useState(BIR_0605_TEMPLATE_URL)
	const [previewError, setPreviewError] = useState<string | null>(null)
	const [form0619E, setForm0619E] = useState<Bir0619EFormData>(() => createBlankBir0619EForm())
	const [records0619E, setRecords0619E] = useState<Bir0619ERecord[]>([
		{
			id: "bir-0619-e-2027-0001",
			formNo: "BIR-0619-E-2027-0001",
			data: createBlankBir0619EForm(),
			status: "Draft",
		},
	])
	const [is0619EOpen, setIs0619EOpen] = useState(false)
	const [editing0619ERecordId, setEditing0619ERecordId] = useState<string | null>(null)
	const [is0619EGenerating, setIs0619EGenerating] = useState(false)
	const [template0619EBytes, setTemplate0619EBytes] = useState<ArrayBuffer | null>(null)
	const [preview0619ESource, setPreview0619ESource] = useState(BIR_0619_E_TEMPLATE_URL)
	const [preview0619EError, setPreview0619EError] = useState<string | null>(null)
	const [form0619F, setForm0619F] = useState<Bir0619FFormData>(() => createBlankBir0619FForm())
	const [records0619F, setRecords0619F] = useState<Bir0619FRecord[]>([
		{
			id: "bir-0619-f-2027-0001",
			formNo: "BIR-0619-F-2027-0001",
			data: createBlankBir0619FForm(),
			status: "Draft",
		},
	])
	const [is0619FOpen, setIs0619FOpen] = useState(false)
	const [editing0619FRecordId, setEditing0619FRecordId] = useState<string | null>(null)
	const [is0619FGenerating, setIs0619FGenerating] = useState(false)
	const [template0619FBytes, setTemplate0619FBytes] = useState<ArrayBuffer | null>(null)
	const [preview0619FSource, setPreview0619FSource] = useState(BIR_0619_F_TEMPLATE_URL)
	const [preview0619FError, setPreview0619FError] = useState<string | null>(null)
	const [form1601FQ, setForm1601FQ] = useState<Bir1601FQFormData>(() => createBlankBir1601FQForm())
	const [records1601FQ, setRecords1601FQ] = useState<Bir1601FQRecord[]>([
		{
			id: "bir-1601-fq-2027-0001",
			formNo: "BIR-1601-FQ-2027-0001",
			data: createBlankBir1601FQForm(),
			status: "Draft",
		},
	])
	const [is1601FQOpen, setIs1601FQOpen] = useState(false)
	const [editing1601FQRecordId, setEditing1601FQRecordId] = useState<string | null>(null)
	const [is1601FQGenerating, setIs1601FQGenerating] = useState(false)
	const [template1601FQBytes, setTemplate1601FQBytes] = useState<ArrayBuffer | null>(null)
	const [preview1601FQSource, setPreview1601FQSource] = useState(BIR_1601_FQ_TEMPLATE_URL)
	const [preview1601FQError, setPreview1601FQError] = useState<string | null>(null)
	const [form1601C, setForm1601C] = useState<Bir1601CFormData>(() => createBlankBir1601CForm())
	const [records1601C, setRecords1601C] = useState<Bir1601CRecord[]>([
		{
			id: "bir-1601-c-2027-0001",
			formNo: "BIR-1601-C-2027-0001",
			data: createBlankBir1601CForm(),
			status: "Draft",
		},
	])
	const [is1601COpen, setIs1601COpen] = useState(false)
	const [editing1601CRecordId, setEditing1601CRecordId] = useState<string | null>(null)
	const [is1601CGenerating, setIs1601CGenerating] = useState(false)
	const [template1601CBytes, setTemplate1601CBytes] = useState<ArrayBuffer | null>(null)
	const [preview1601CSource, setPreview1601CSource] = useState(BIR_1601_C_TEMPLATE_URL)
	const [preview1601CError, setPreview1601CError] = useState<string | null>(null)
	const [form1601EQ, setForm1601EQ] = useState<Bir1601EQFormData>(() => createBlankBir1601EQForm())
	const [records1601EQ, setRecords1601EQ] = useState<Bir1601EQRecord[]>([
		{
			id: "bir-1601-eq-2027-0001",
			formNo: "BIR-1601-EQ-2027-0001",
			data: createBlankBir1601EQForm(),
			status: "Draft",
		},
	])
	const [is1601EQOpen, setIs1601EQOpen] = useState(false)
	const [editing1601EQRecordId, setEditing1601EQRecordId] = useState<string | null>(null)
	const [is1601EQGenerating, setIs1601EQGenerating] = useState(false)
	const [template1601EQBytes, setTemplate1601EQBytes] = useState<ArrayBuffer | null>(null)
	const [preview1601EQSource, setPreview1601EQSource] = useState(BIR_1601_EQ_TEMPLATE_URL)
	const [preview1601EQError, setPreview1601EQError] = useState<string | null>(null)
	const [form1604C, setForm1604C] = useState<Bir1604CFormData>(() => createBlankBir1604CForm())
	const [records1604C, setRecords1604C] = useState<Bir1604CRecord[]>([
		{
			id: "bir-1604-c-2027-0001",
			formNo: "BIR-1604-C-2027-0001",
			data: createBlankBir1604CForm(),
			status: "Draft",
		},
	])
	const [is1604COpen, setIs1604COpen] = useState(false)
	const [editing1604CRecordId, setEditing1604CRecordId] = useState<string | null>(null)
	const [is1604CGenerating, setIs1604CGenerating] = useState(false)
	const [template1604CBytes, setTemplate1604CBytes] = useState<ArrayBuffer | null>(null)
	const [preview1604CSource, setPreview1604CSource] = useState(BIR_1604_C_TEMPLATE_URL)
	const [preview1604CError, setPreview1604CError] = useState<string | null>(null)
	const [form1604E, setForm1604E] = useState<Bir1604EFormData>(() => createBlankBir1604EForm())
	const [records1604E, setRecords1604E] = useState<Bir1604ERecord[]>([
		{
			id: "bir-1604-e-2027-0001",
			formNo: "BIR-1604-E-2027-0001",
			data: createBlankBir1604EForm(),
			status: "Draft",
		},
	])
	const [is1604EOpen, setIs1604EOpen] = useState(false)
	const [editing1604ERecordId, setEditing1604ERecordId] = useState<string | null>(null)
	const [is1604EGenerating, setIs1604EGenerating] = useState(false)
	const [template1604EBytes, setTemplate1604EBytes] = useState<ArrayBuffer | null>(null)
	const [preview1604ESource, setPreview1604ESource] = useState(BIR_1604_E_TEMPLATE_URL)
	const [preview1604EError, setPreview1604EError] = useState<string | null>(null)
	const [form1604F, setForm1604F] = useState<Bir1604FFormData>(() => createBlankBir1604FForm())
	const [records1604F, setRecords1604F] = useState<Bir1604FRecord[]>([
		{
			id: "bir-1604-f-2027-0001",
			formNo: "BIR-1604-F-2027-0001",
			data: createBlankBir1604FForm(),
			status: "Draft",
		},
	])
	const [is1604FOpen, setIs1604FOpen] = useState(false)
	const [editing1604FRecordId, setEditing1604FRecordId] = useState<string | null>(null)
	const [is1604FGenerating, setIs1604FGenerating] = useState(false)
	const [template1604FBytes, setTemplate1604FBytes] = useState<ArrayBuffer | null>(null)
	const [preview1604FSource, setPreview1604FSource] = useState(BIR_1604_F_TEMPLATE_URL)
	const [preview1604FError, setPreview1604FError] = useState<string | null>(null)
	const [form1700, setForm1700] = useState<Bir1700FormData>(() => createBlankBir1700Form())
	const [records1700, setRecords1700] = useState<Bir1700Record[]>([
		{
			id: "bir-1700-2027-0001",
			formNo: "BIR-1700-2027-0001",
			data: createBlankBir1700Form(),
			status: "Draft",
		},
	])
	const [is1700Open, setIs1700Open] = useState(false)
	const [editing1700RecordId, setEditing1700RecordId] = useState<string | null>(null)
	const [is1700Generating, setIs1700Generating] = useState(false)
	const [template1700Bytes, setTemplate1700Bytes] = useState<ArrayBuffer | null>(null)
	const [preview1700Source, setPreview1700Source] = useState(BIR_1700_TEMPLATE_URL)
	const [preview1700Error, setPreview1700Error] = useState<string | null>(null)
	const [form1701, setForm1701] = useState<Bir1701FormData>(() => createBlankBir1701Form())
	const [records1701, setRecords1701] = useState<Bir1701Record[]>([
		{
			id: "bir-1701-2027-0001",
			formNo: "BIR-1701-2027-0001",
			data: createBlankBir1701Form(),
			status: "Draft",
		},
	])
	const [is1701Open, setIs1701Open] = useState(false)
	const [editing1701RecordId, setEditing1701RecordId] = useState<string | null>(null)
	const [is1701Generating, setIs1701Generating] = useState(false)
	const [template1701Bytes, setTemplate1701Bytes] = useState<ArrayBuffer | null>(null)
	const [preview1701Source, setPreview1701Source] = useState(BIR_1701_TEMPLATE_URL)
	const [preview1701Error, setPreview1701Error] = useState<string | null>(null)
	const [form1701Ms, setForm1701Ms] = useState<Bir1701MsFormData>(() => createBlankBir1701MsForm())
	const [records1701Ms, setRecords1701Ms] = useState<Bir1701MsRecord[]>([
		{
			id: "bir-1701-ms-2027-0001",
			formNo: "BIR-1701-MS-2027-0001",
			data: createBlankBir1701MsForm(),
			status: "Draft",
		},
	])
	const [is1701MsOpen, setIs1701MsOpen] = useState(false)
	const [editing1701MsRecordId, setEditing1701MsRecordId] = useState<string | null>(null)
	const [is1701MsGenerating, setIs1701MsGenerating] = useState(false)
	const [template1701MsBytes, setTemplate1701MsBytes] = useState<ArrayBuffer | null>(null)
	const [preview1701MsSource, setPreview1701MsSource] = useState(BIR_1701_MS_TEMPLATE_URL)
	const [preview1701MsError, setPreview1701MsError] = useState<string | null>(null)
	const [form1701A, setForm1701A] = useState<Bir1701AFormData>(() => createBlankBir1701AForm())
	const [records1701A, setRecords1701A] = useState<Bir1701ARecord[]>([
		{
			id: "bir-1701a-2027-0001",
			formNo: "BIR-1701A-2027-0001",
			data: createBlankBir1701AForm(),
			status: "Draft",
		},
	])
	const [is1701AOpen, setIs1701AOpen] = useState(false)
	const [editing1701ARecordId, setEditing1701ARecordId] = useState<string | null>(null)
	const [is1701AGenerating, setIs1701AGenerating] = useState(false)
	const [template1701ABytes, setTemplate1701ABytes] = useState<ArrayBuffer | null>(null)
	const [preview1701ASource, setPreview1701ASource] = useState(BIR_1701A_TEMPLATE_URL)
	const [preview1701AError, setPreview1701AError] = useState<string | null>(null)
	const [form1701Q, setForm1701Q] = useState<Bir1701QFormData>(() => createBlankBir1701QForm())
	const [records1701Q, setRecords1701Q] = useState<Bir1701QRecord[]>([
		{
			id: "bir-1701q-2027-q1-0001",
			formNo: "BIR-1701Q-2027-Q1-0001",
			data: createBlankBir1701QForm(),
			status: "Draft",
		},
	])
	const [is1701QOpen, setIs1701QOpen] = useState(false)
	const [editing1701QRecordId, setEditing1701QRecordId] = useState<string | null>(null)
	const [is1701QGenerating, setIs1701QGenerating] = useState(false)
	const [template1701QBytes, setTemplate1701QBytes] = useState<ArrayBuffer | null>(null)
	const [preview1701QSource, setPreview1701QSource] = useState(BIR_1701Q_TEMPLATE_URL)
	const [preview1701QError, setPreview1701QError] = useState<string | null>(null)
	const [form1702Q, setForm1702Q] = useState<Bir1702QFormData>(() => createBlankBir1702QForm())
	const [records1702Q, setRecords1702Q] = useState<Bir1702QRecord[]>([
		{
			id: "bir-1702q-2026-q3-0001",
			formNo: "BIR-1702Q-2026-Q3-0001",
			data: createBlankBir1702QForm(),
			status: "Draft",
		},
	])
	const [is1702QOpen, setIs1702QOpen] = useState(false)
	const [editing1702QRecordId, setEditing1702QRecordId] = useState<string | null>(null)
	const [is1702QGenerating, setIs1702QGenerating] = useState(false)
	const [template1702QBytes, setTemplate1702QBytes] = useState<ArrayBuffer | null>(null)
	const [preview1702QSource, setPreview1702QSource] = useState(BIR_1702Q_TEMPLATE_URL)
	const [preview1702QError, setPreview1702QError] = useState<string | null>(null)

	useEffect(() => {
		if (formSlug !== "0605") return
		let active = true
		void fetch(BIR_0605_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) throw new Error("The BIR Form 0605 template could not be loaded.")
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplateBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreviewError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "0619-e") return
		let active = true
		void fetch(BIR_0619_E_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 0619-E template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate0619EBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview0619EError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "0619-f") return
		let active = true
		void fetch(BIR_0619_F_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 0619-F template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate0619FBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview0619FError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1601-fq") return
		let active = true
		void fetch(BIR_1601_FQ_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1601-FQ template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1601FQBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1601FQError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1601-c") return
		let active = true
		void fetch(BIR_1601_C_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1601-C template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1601CBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1601CError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1601-eq") return
		let active = true
		void fetch(BIR_1601_EQ_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1601-EQ template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1601EQBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1601EQError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1604-c") return
		let active = true
		void fetch(BIR_1604_C_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1604-C template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1604CBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1604CError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1604-e") return
		let active = true
		void fetch(BIR_1604_E_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1604-E template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1604EBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1604EError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1604-f") return
		let active = true
		void fetch(BIR_1604_F_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1604-F template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1604FBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1604FError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1700") return
		let active = true
		void fetch(BIR_1700_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1700 template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1700Bytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1700Error(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701") return
		let active = true
		void fetch(BIR_1701_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701 template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701Bytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701Error(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701a") return
		let active = true
		void fetch(BIR_1701A_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701A template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701ABytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701AError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701-ms") return
		let active = true
		void fetch(BIR_1701_MS_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701-MS template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701MsBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701MsError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1701q") return
		let active = true
		void fetch(BIR_1701Q_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1701Q template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1701QBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1701QError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (formSlug !== "1702q") return
		let active = true
		void fetch(BIR_1702Q_TEMPLATE_URL)
			.then(response => {
				if (!response.ok) {
					throw new Error("The BIR Form 1702Q template could not be loaded.")
				}
				return response.arrayBuffer()
			})
			.then(bytes => {
				if (active) setTemplate1702QBytes(bytes)
			})
			.catch(error => {
				if (active) {
					setPreview1702QError(
						error instanceof Error ? error.message : "The PDF template could not be loaded."
					)
				}
			})
		return () => {
			active = false
		}
	}, [formSlug])

	useEffect(() => {
		if (!isFormOpen || !templateBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreviewError(null)
			void buildFilledBir0605(form, templateBytes)
				.then(pdfBytes => {
					if (active) setPreviewSource(pdfDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreviewError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form, isFormOpen, templateBytes])

	useEffect(() => {
		if (!is0619EOpen || !template0619EBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview0619EError(null)
			void buildFilledBir0619E(form0619E, template0619EBytes)
				.then(pdfBytes => {
					if (active) setPreview0619ESource(pdf0619EDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview0619EError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form0619E, is0619EOpen, template0619EBytes])

	useEffect(() => {
		if (!is0619FOpen || !template0619FBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview0619FError(null)
			void buildFilledBir0619F(form0619F, template0619FBytes)
				.then(pdfBytes => {
					if (active) setPreview0619FSource(pdf0619FDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview0619FError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form0619F, is0619FOpen, template0619FBytes])

	useEffect(() => {
		if (!is1601FQOpen || !template1601FQBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1601FQError(null)
			void buildFilledBir1601FQ(form1601FQ, template1601FQBytes)
				.then(pdfBytes => {
					if (active) setPreview1601FQSource(pdf1601FQDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1601FQError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1601FQ, is1601FQOpen, template1601FQBytes])

	useEffect(() => {
		if (!is1601COpen || !template1601CBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1601CError(null)
			void buildFilledBir1601C(form1601C, template1601CBytes)
				.then(pdfBytes => {
					if (active) setPreview1601CSource(pdf1601CDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1601CError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1601C, is1601COpen, template1601CBytes])

	useEffect(() => {
		if (!is1601EQOpen || !template1601EQBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1601EQError(null)
			void buildFilledBir1601EQ(form1601EQ, template1601EQBytes)
				.then(pdfBytes => {
					if (active) setPreview1601EQSource(pdf1601EQDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1601EQError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1601EQ, is1601EQOpen, template1601EQBytes])

	useEffect(() => {
		if (!is1604COpen || !template1604CBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1604CError(null)
			void buildFilledBir1604C(form1604C, template1604CBytes)
				.then(pdfBytes => {
					if (active) setPreview1604CSource(pdf1604CDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1604CError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1604C, is1604COpen, template1604CBytes])

	useEffect(() => {
		if (!is1604EOpen || !template1604EBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1604EError(null)
			void buildFilledBir1604E(form1604E, template1604EBytes)
				.then(pdfBytes => {
					if (active) setPreview1604ESource(pdf1604EDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1604EError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1604E, is1604EOpen, template1604EBytes])

	useEffect(() => {
		if (!is1604FOpen || !template1604FBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1604FError(null)
			void buildFilledBir1604F(form1604F, template1604FBytes)
				.then(pdfBytes => {
					if (active) setPreview1604FSource(pdf1604FDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1604FError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1604F, is1604FOpen, template1604FBytes])

	useEffect(() => {
		if (!is1700Open || !template1700Bytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1700Error(null)
			void buildFilledBir1700(form1700, template1700Bytes)
				.then(pdfBytes => {
					if (active) setPreview1700Source(pdf1700DataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1700Error(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1700, is1700Open, template1700Bytes])

	useEffect(() => {
		if (!is1701Open || !template1701Bytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701Error(null)
			void buildFilledBir1701(form1701, template1701Bytes)
				.then(pdfBytes => {
					if (active) setPreview1701Source(pdf1701DataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701Error(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701, is1701Open, template1701Bytes])

	useEffect(() => {
		if (!is1701AOpen || !template1701ABytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701AError(null)
			void buildFilledBir1701A(form1701A, template1701ABytes)
				.then(pdfBytes => {
					if (active) setPreview1701ASource(pdf1701ADataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701AError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701A, is1701AOpen, template1701ABytes])

	useEffect(() => {
		if (!is1701MsOpen || !template1701MsBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701MsError(null)
			void buildFilledBir1701Ms(form1701Ms, template1701MsBytes)
				.then(pdfBytes => {
					if (active) setPreview1701MsSource(pdf1701MsDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701MsError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701Ms, is1701MsOpen, template1701MsBytes])

	useEffect(() => {
		if (!is1701QOpen || !template1701QBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1701QError(null)
			void buildFilledBir1701Q(form1701Q, template1701QBytes)
				.then(pdfBytes => {
					if (active) setPreview1701QSource(pdf1701QDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1701QError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1701Q, is1701QOpen, template1701QBytes])

	useEffect(() => {
		if (!is1702QOpen || !template1702QBytes) return

		let active = true
		const timer = window.setTimeout(() => {
			setPreview1702QError(null)
			void buildFilledBir1702Q(form1702Q, template1702QBytes)
				.then(pdfBytes => {
					if (active) setPreview1702QSource(pdf1702QDataUrlFromBytes(pdfBytes))
				})
				.catch(error => {
					if (active) {
						setPreview1702QError(
							error instanceof Error ? error.message : "The PDF preview could not be generated."
						)
					}
				})
		}, 180)

		return () => {
			active = false
			window.clearTimeout(timer)
		}
	}, [form1702Q, is1702QOpen, template1702QBytes])

	function openCreateForm() {
		setForm(createBlankBir0605Form())
		setEditingRecordId(null)
		setPreviewSource(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setIsFormOpen(true)
	}

	function openEditForm(record: BirFormRecord) {
		setForm({ ...record.data })
		setEditingRecordId(record.id)
		setPreviewSource(BIR_0605_TEMPLATE_URL)
		setPreviewError(null)
		setIsFormOpen(true)
	}

	function closeForm(open: boolean) {
		setIsFormOpen(open)
		if (!open) {
			setPreviewSource(BIR_0605_TEMPLATE_URL)
			setPreviewError(null)
		}
	}

	function openCreate0619EForm() {
		setForm0619E(createBlankBir0619EForm())
		setEditing0619ERecordId(null)
		setPreview0619ESource(BIR_0619_E_TEMPLATE_URL)
		setPreview0619EError(null)
		setIs0619EOpen(true)
	}

	function openEdit0619EForm(record: Bir0619ERecord) {
		setForm0619E({ ...record.data })
		setEditing0619ERecordId(record.id)
		setPreview0619ESource(BIR_0619_E_TEMPLATE_URL)
		setPreview0619EError(null)
		setIs0619EOpen(true)
	}

	function close0619EForm(open: boolean) {
		setIs0619EOpen(open)
		if (!open) {
			setPreview0619ESource(BIR_0619_E_TEMPLATE_URL)
			setPreview0619EError(null)
		}
	}

	function openCreate0619FForm() {
		setForm0619F(createBlankBir0619FForm())
		setEditing0619FRecordId(null)
		setPreview0619FSource(BIR_0619_F_TEMPLATE_URL)
		setPreview0619FError(null)
		setIs0619FOpen(true)
	}

	function openEdit0619FForm(record: Bir0619FRecord) {
		setForm0619F({ ...record.data })
		setEditing0619FRecordId(record.id)
		setPreview0619FSource(BIR_0619_F_TEMPLATE_URL)
		setPreview0619FError(null)
		setIs0619FOpen(true)
	}

	function close0619FForm(open: boolean) {
		setIs0619FOpen(open)
		if (!open) {
			setPreview0619FSource(BIR_0619_F_TEMPLATE_URL)
			setPreview0619FError(null)
		}
	}

	function openCreate1601FQForm() {
		setForm1601FQ(createBlankBir1601FQForm())
		setEditing1601FQRecordId(null)
		setPreview1601FQSource(BIR_1601_FQ_TEMPLATE_URL)
		setPreview1601FQError(null)
		setIs1601FQOpen(true)
	}

	function openEdit1601FQForm(record: Bir1601FQRecord) {
		setForm1601FQ(structuredClone(record.data))
		setEditing1601FQRecordId(record.id)
		setPreview1601FQSource(BIR_1601_FQ_TEMPLATE_URL)
		setPreview1601FQError(null)
		setIs1601FQOpen(true)
	}

	function close1601FQForm(open: boolean) {
		setIs1601FQOpen(open)
		if (!open) {
			setPreview1601FQSource(BIR_1601_FQ_TEMPLATE_URL)
			setPreview1601FQError(null)
		}
	}

	function openCreate1601CForm() {
		setForm1601C(createBlankBir1601CForm())
		setEditing1601CRecordId(null)
		setPreview1601CSource(BIR_1601_C_TEMPLATE_URL)
		setPreview1601CError(null)
		setIs1601COpen(true)
	}

	function openEdit1601CForm(record: Bir1601CRecord) {
		setForm1601C(structuredClone(record.data))
		setEditing1601CRecordId(record.id)
		setPreview1601CSource(BIR_1601_C_TEMPLATE_URL)
		setPreview1601CError(null)
		setIs1601COpen(true)
	}

	function close1601CForm(open: boolean) {
		setIs1601COpen(open)
		if (!open) {
			setPreview1601CSource(BIR_1601_C_TEMPLATE_URL)
			setPreview1601CError(null)
		}
	}

	function openCreate1601EQForm() {
		setForm1601EQ(createBlankBir1601EQForm())
		setEditing1601EQRecordId(null)
		setPreview1601EQSource(BIR_1601_EQ_TEMPLATE_URL)
		setPreview1601EQError(null)
		setIs1601EQOpen(true)
	}

	function openEdit1601EQForm(record: Bir1601EQRecord) {
		setForm1601EQ(structuredClone(record.data))
		setEditing1601EQRecordId(record.id)
		setPreview1601EQSource(BIR_1601_EQ_TEMPLATE_URL)
		setPreview1601EQError(null)
		setIs1601EQOpen(true)
	}

	function close1601EQForm(open: boolean) {
		setIs1601EQOpen(open)
		if (!open) {
			setPreview1601EQSource(BIR_1601_EQ_TEMPLATE_URL)
			setPreview1601EQError(null)
		}
	}

	function openCreate1604CForm() {
		setForm1604C(createBlankBir1604CForm())
		setEditing1604CRecordId(null)
		setPreview1604CSource(BIR_1604_C_TEMPLATE_URL)
		setPreview1604CError(null)
		setIs1604COpen(true)
	}

	function openEdit1604CForm(record: Bir1604CRecord) {
		setForm1604C(structuredClone(record.data))
		setEditing1604CRecordId(record.id)
		setPreview1604CSource(BIR_1604_C_TEMPLATE_URL)
		setPreview1604CError(null)
		setIs1604COpen(true)
	}

	function close1604CForm(open: boolean) {
		setIs1604COpen(open)
		if (!open) {
			setPreview1604CSource(BIR_1604_C_TEMPLATE_URL)
			setPreview1604CError(null)
		}
	}

	function openCreate1604EForm() {
		setForm1604E(createBlankBir1604EForm())
		setEditing1604ERecordId(null)
		setPreview1604ESource(BIR_1604_E_TEMPLATE_URL)
		setPreview1604EError(null)
		setIs1604EOpen(true)
	}

	function openEdit1604EForm(record: Bir1604ERecord) {
		setForm1604E(structuredClone(record.data))
		setEditing1604ERecordId(record.id)
		setPreview1604ESource(BIR_1604_E_TEMPLATE_URL)
		setPreview1604EError(null)
		setIs1604EOpen(true)
	}

	function close1604EForm(open: boolean) {
		setIs1604EOpen(open)
		if (!open) {
			setPreview1604ESource(BIR_1604_E_TEMPLATE_URL)
			setPreview1604EError(null)
		}
	}

	function openCreate1604FForm() {
		setForm1604F(createBlankBir1604FForm())
		setEditing1604FRecordId(null)
		setPreview1604FSource(BIR_1604_F_TEMPLATE_URL)
		setPreview1604FError(null)
		setIs1604FOpen(true)
	}

	function openEdit1604FForm(record: Bir1604FRecord) {
		setForm1604F(structuredClone(record.data))
		setEditing1604FRecordId(record.id)
		setPreview1604FSource(BIR_1604_F_TEMPLATE_URL)
		setPreview1604FError(null)
		setIs1604FOpen(true)
	}

	function close1604FForm(open: boolean) {
		setIs1604FOpen(open)
		if (!open) {
			setPreview1604FSource(BIR_1604_F_TEMPLATE_URL)
			setPreview1604FError(null)
		}
	}

	function openCreate1700Form() {
		setForm1700(createBlankBir1700Form())
		setEditing1700RecordId(null)
		setPreview1700Source(BIR_1700_TEMPLATE_URL)
		setPreview1700Error(null)
		setIs1700Open(true)
	}

	function openEdit1700Form(record: Bir1700Record) {
		setForm1700(structuredClone(record.data))
		setEditing1700RecordId(record.id)
		setPreview1700Source(BIR_1700_TEMPLATE_URL)
		setPreview1700Error(null)
		setIs1700Open(true)
	}

	function close1700Form(open: boolean) {
		setIs1700Open(open)
		if (!open) {
			setPreview1700Source(BIR_1700_TEMPLATE_URL)
			setPreview1700Error(null)
		}
	}

	function openCreate1701Form() {
		setForm1701(createBlankBir1701Form())
		setEditing1701RecordId(null)
		setPreview1701Source(BIR_1701_TEMPLATE_URL)
		setPreview1701Error(null)
		setIs1701Open(true)
	}

	function openEdit1701Form(record: Bir1701Record) {
		setForm1701(structuredClone(record.data))
		setEditing1701RecordId(record.id)
		setPreview1701Source(BIR_1701_TEMPLATE_URL)
		setPreview1701Error(null)
		setIs1701Open(true)
	}

	function close1701Form(open: boolean) {
		setIs1701Open(open)
		if (!open) {
			setPreview1701Source(BIR_1701_TEMPLATE_URL)
			setPreview1701Error(null)
		}
	}

	function openCreate1701MsForm() {
		setForm1701Ms(createBlankBir1701MsForm())
		setEditing1701MsRecordId(null)
		setPreview1701MsSource(BIR_1701_MS_TEMPLATE_URL)
		setPreview1701MsError(null)
		setIs1701MsOpen(true)
	}

	function openEdit1701MsForm(record: Bir1701MsRecord) {
		setForm1701Ms(structuredClone(record.data))
		setEditing1701MsRecordId(record.id)
		setPreview1701MsSource(BIR_1701_MS_TEMPLATE_URL)
		setPreview1701MsError(null)
		setIs1701MsOpen(true)
	}

	function close1701MsForm(open: boolean) {
		setIs1701MsOpen(open)
		if (!open) {
			setPreview1701MsSource(BIR_1701_MS_TEMPLATE_URL)
			setPreview1701MsError(null)
		}
	}

	function openCreate1701AForm() {
		setForm1701A(createBlankBir1701AForm())
		setEditing1701ARecordId(null)
		setPreview1701ASource(BIR_1701A_TEMPLATE_URL)
		setPreview1701AError(null)
		setIs1701AOpen(true)
	}

	function openEdit1701AForm(record: Bir1701ARecord) {
		setForm1701A(structuredClone(record.data))
		setEditing1701ARecordId(record.id)
		setPreview1701ASource(BIR_1701A_TEMPLATE_URL)
		setPreview1701AError(null)
		setIs1701AOpen(true)
	}

	function close1701AForm(open: boolean) {
		setIs1701AOpen(open)
		if (!open) {
			setPreview1701ASource(BIR_1701A_TEMPLATE_URL)
			setPreview1701AError(null)
		}
	}

	function openCreate1701QForm() {
		setForm1701Q(createBlankBir1701QForm())
		setEditing1701QRecordId(null)
		setPreview1701QSource(BIR_1701Q_TEMPLATE_URL)
		setPreview1701QError(null)
		setIs1701QOpen(true)
	}

	function openEdit1701QForm(record: Bir1701QRecord) {
		setForm1701Q(structuredClone(record.data))
		setEditing1701QRecordId(record.id)
		setPreview1701QSource(BIR_1701Q_TEMPLATE_URL)
		setPreview1701QError(null)
		setIs1701QOpen(true)
	}

	function close1701QForm(open: boolean) {
		setIs1701QOpen(open)
		if (!open) {
			setPreview1701QSource(BIR_1701Q_TEMPLATE_URL)
			setPreview1701QError(null)
		}
	}

	function openCreate1702QForm() {
		setForm1702Q(createBlankBir1702QForm())
		setEditing1702QRecordId(null)
		setPreview1702QSource(BIR_1702Q_TEMPLATE_URL)
		setPreview1702QError(null)
		setIs1702QOpen(true)
	}

	function openEdit1702QForm(record: Bir1702QRecord) {
		setForm1702Q(structuredClone(record.data))
		setEditing1702QRecordId(record.id)
		setPreview1702QSource(BIR_1702Q_TEMPLATE_URL)
		setPreview1702QError(null)
		setIs1702QOpen(true)
	}

	function close1702QForm(open: boolean) {
		setIs1702QOpen(open)
		if (!open) {
			setPreview1702QSource(BIR_1702Q_TEMPLATE_URL)
			setPreview1702QError(null)
		}
	}

	function saveRecord() {
		const validationErrors = validateBir0605Form(form)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted form fields before saving.")
			return
		}

		const data = { ...form }
		if (editingRecordId) {
			setRecords(current =>
				current.map(record =>
					record.id === editingRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records.find(record => record.id === editingRecordId)?.formNo ??
					editingRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_0605_TEMPLATE_URL
			)
			toast.success("BIR Form 0605 draft updated.")
		} else {
			const formNo = `BIR-0605-${new Date().getFullYear()}-${String(records.length + 1).padStart(4, "0")}`
			setRecords(current => [
				{
					id: formNo.toLowerCase(),
					formNo,
					data,
					status: "Draft",
				},
				...current,
			])
			persistCurrentDraft(formNo, data as unknown as Record<string, unknown>, BIR_0605_TEMPLATE_URL)
			toast.success("BIR Form 0605 draft saved.")
		}
		setIsFormOpen(false)
	}

	async function downloadFilledPdf() {
		const validationErrors = validateBir0605Form(form)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted form fields before downloading.")
			return
		}

		setIsGenerating(true)
		try {
			const pdfBytes = await buildFilledBir0605(form, templateBytes ?? undefined)
			const url = URL.createObjectURL(pdfBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-0605-${form.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 0605 downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill the BIR form.")
		} finally {
			setIsGenerating(false)
		}
	}

	function save0619ERecord() {
		const validationErrors = validateBir0619EForm(form0619E)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 0619-E fields before saving.")
			return
		}

		const data = { ...form0619E }
		if (editing0619ERecordId) {
			setRecords0619E(current =>
				current.map(record =>
					record.id === editing0619ERecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records0619E.find(record => record.id === editing0619ERecordId)?.formNo ??
					editing0619ERecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_0619_E_TEMPLATE_URL
			)
			toast.success("BIR Form 0619-E draft updated.")
		} else {
			const formNo = `BIR-0619-E-${new Date().getFullYear()}-${String(
				records0619E.length + 1
			).padStart(4, "0")}`
			setRecords0619E(current => [
				{
					id: formNo.toLowerCase(),
					formNo,
					data,
					status: "Draft",
				},
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_0619_E_TEMPLATE_URL
			)
			toast.success("BIR Form 0619-E draft saved.")
		}
		setIs0619EOpen(false)
	}

	async function downloadFilled0619EPdf() {
		const validationErrors = validateBir0619EForm(form0619E)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 0619-E fields before downloading.")
			return
		}

		setIs0619EGenerating(true)
		try {
			const pdfBytes = await buildFilledBir0619E(form0619E, template0619EBytes ?? undefined)
			const url = URL.createObjectURL(pdf0619EBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-0619-e-${form0619E.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 0619-E downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 0619-E.")
		} finally {
			setIs0619EGenerating(false)
		}
	}

	function save0619FRecord() {
		const validationErrors = validateBir0619FForm(form0619F)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 0619-F fields before saving.")
			return
		}

		const data = { ...form0619F }
		if (editing0619FRecordId) {
			setRecords0619F(current =>
				current.map(record =>
					record.id === editing0619FRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records0619F.find(record => record.id === editing0619FRecordId)?.formNo ??
					editing0619FRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_0619_F_TEMPLATE_URL
			)
			toast.success("BIR Form 0619-F draft updated.")
		} else {
			const formNo = `BIR-0619-F-${new Date().getFullYear()}-${String(
				records0619F.length + 1
			).padStart(4, "0")}`
			setRecords0619F(current => [
				{
					id: formNo.toLowerCase(),
					formNo,
					data,
					status: "Draft",
				},
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_0619_F_TEMPLATE_URL
			)
			toast.success("BIR Form 0619-F draft saved.")
		}
		setIs0619FOpen(false)
	}

	async function downloadFilled0619FPdf() {
		const validationErrors = validateBir0619FForm(form0619F)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 0619-F fields before downloading.")
			return
		}

		setIs0619FGenerating(true)
		try {
			const pdfBytes = await buildFilledBir0619F(form0619F, template0619FBytes ?? undefined)
			const url = URL.createObjectURL(pdf0619FBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-0619-f-${form0619F.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 0619-F downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 0619-F.")
		} finally {
			setIs0619FGenerating(false)
		}
	}

	function save1601FQRecord() {
		const validationErrors = validateBir1601FQForm(form1601FQ)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-FQ fields before saving.")
			return
		}

		const data = structuredClone(form1601FQ)
		if (editing1601FQRecordId) {
			setRecords1601FQ(current =>
				current.map(record =>
					record.id === editing1601FQRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1601FQ.find(record => record.id === editing1601FQRecordId)?.formNo ??
					editing1601FQRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1601_FQ_TEMPLATE_URL
			)
			toast.success("BIR Form 1601-FQ draft updated.")
		} else {
			const formNo = `BIR-1601-FQ-${new Date().getFullYear()}-${String(
				records1601FQ.length + 1
			).padStart(4, "0")}`
			setRecords1601FQ(current => [
				{
					id: formNo.toLowerCase(),
					formNo,
					data,
					status: "Draft",
				},
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1601_FQ_TEMPLATE_URL
			)
			toast.success("BIR Form 1601-FQ draft saved.")
		}
		setIs1601FQOpen(false)
	}

	async function downloadFilled1601FQPdf() {
		const validationErrors = validateBir1601FQForm(form1601FQ)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-FQ fields before downloading.")
			return
		}

		setIs1601FQGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1601FQ(form1601FQ, template1601FQBytes ?? undefined)
			const url = URL.createObjectURL(pdf1601FQBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1601-fq-${form1601FQ.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1601-FQ downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1601-FQ.")
		} finally {
			setIs1601FQGenerating(false)
		}
	}

	function save1601CRecord() {
		const validationErrors = validateBir1601CForm(form1601C)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-C fields before saving.")
			return
		}

		const data = structuredClone(form1601C)
		if (editing1601CRecordId) {
			setRecords1601C(current =>
				current.map(record =>
					record.id === editing1601CRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1601C.find(record => record.id === editing1601CRecordId)?.formNo ??
					editing1601CRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1601_C_TEMPLATE_URL
			)
			toast.success("BIR Form 1601-C draft updated.")
		} else {
			const formNo = `BIR-1601-C-${new Date().getFullYear()}-${String(
				records1601C.length + 1
			).padStart(4, "0")}`
			setRecords1601C(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1601_C_TEMPLATE_URL
			)
			toast.success("BIR Form 1601-C draft saved.")
		}
		setIs1601COpen(false)
	}

	async function downloadFilled1601CPdf() {
		const validationErrors = validateBir1601CForm(form1601C)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-C fields before downloading.")
			return
		}

		setIs1601CGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1601C(form1601C, template1601CBytes ?? undefined)
			const url = URL.createObjectURL(pdf1601CBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1601-c-${form1601C.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1601-C downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1601-C.")
		} finally {
			setIs1601CGenerating(false)
		}
	}

	function save1601EQRecord() {
		const validationErrors = validateBir1601EQForm(form1601EQ)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-EQ fields before saving.")
			return
		}

		const data = structuredClone(form1601EQ)
		if (editing1601EQRecordId) {
			setRecords1601EQ(current =>
				current.map(record =>
					record.id === editing1601EQRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1601EQ.find(record => record.id === editing1601EQRecordId)?.formNo ??
					editing1601EQRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1601_EQ_TEMPLATE_URL
			)
			toast.success("BIR Form 1601-EQ draft updated.")
		} else {
			const formNo = `BIR-1601-EQ-${new Date().getFullYear()}-${String(
				records1601EQ.length + 1
			).padStart(4, "0")}`
			setRecords1601EQ(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1601_EQ_TEMPLATE_URL
			)
			toast.success("BIR Form 1601-EQ draft saved.")
		}
		setIs1601EQOpen(false)
	}

	async function downloadFilled1601EQPdf() {
		const validationErrors = validateBir1601EQForm(form1601EQ)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1601-EQ fields before downloading.")
			return
		}

		setIs1601EQGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1601EQ(form1601EQ, template1601EQBytes ?? undefined)
			const url = URL.createObjectURL(pdf1601EQBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1601-eq-${form1601EQ.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1601-EQ downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1601-EQ.")
		} finally {
			setIs1601EQGenerating(false)
		}
	}

	function save1604CRecord() {
		const validationErrors = validateBir1604CForm(form1604C)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-C fields before saving.")
			return
		}

		const data = structuredClone(form1604C)
		if (editing1604CRecordId) {
			setRecords1604C(current =>
				current.map(record =>
					record.id === editing1604CRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1604C.find(record => record.id === editing1604CRecordId)?.formNo ??
					editing1604CRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1604_C_TEMPLATE_URL
			)
			toast.success("BIR Form 1604-C draft updated.")
		} else {
			const formNo = `BIR-1604-C-${new Date().getFullYear()}-${String(
				records1604C.length + 1
			).padStart(4, "0")}`
			setRecords1604C(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1604_C_TEMPLATE_URL
			)
			toast.success("BIR Form 1604-C draft saved.")
		}
		setIs1604COpen(false)
	}

	async function downloadFilled1604CPdf() {
		const validationErrors = validateBir1604CForm(form1604C)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-C fields before downloading.")
			return
		}

		setIs1604CGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1604C(form1604C, template1604CBytes ?? undefined)
			const url = URL.createObjectURL(pdf1604CBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1604-c-${form1604C.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1604-C downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1604-C.")
		} finally {
			setIs1604CGenerating(false)
		}
	}

	function save1604ERecord() {
		const validationErrors = validateBir1604EForm(form1604E)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-E fields before saving.")
			return
		}

		const data = structuredClone(form1604E)
		if (editing1604ERecordId) {
			setRecords1604E(current =>
				current.map(record =>
					record.id === editing1604ERecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1604E.find(record => record.id === editing1604ERecordId)?.formNo ??
					editing1604ERecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1604_E_TEMPLATE_URL
			)
			toast.success("BIR Form 1604-E draft updated.")
		} else {
			const formNo = `BIR-1604-E-${new Date().getFullYear()}-${String(
				records1604E.length + 1
			).padStart(4, "0")}`
			setRecords1604E(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1604_E_TEMPLATE_URL
			)
			toast.success("BIR Form 1604-E draft saved.")
		}
		setIs1604EOpen(false)
	}

	async function downloadFilled1604EPdf() {
		const validationErrors = validateBir1604EForm(form1604E)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-E fields before downloading.")
			return
		}

		setIs1604EGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1604E(form1604E, template1604EBytes ?? undefined)
			const url = URL.createObjectURL(pdf1604EBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1604-e-${form1604E.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1604-E downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1604-E.")
		} finally {
			setIs1604EGenerating(false)
		}
	}

	function save1604FRecord() {
		const validationErrors = validateBir1604FForm(form1604F)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-F fields before saving.")
			return
		}

		const data = structuredClone(form1604F)
		if (editing1604FRecordId) {
			setRecords1604F(current =>
				current.map(record =>
					record.id === editing1604FRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1604F.find(record => record.id === editing1604FRecordId)?.formNo ??
					editing1604FRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1604_F_TEMPLATE_URL
			)
			toast.success("BIR Form 1604-F draft updated.")
		} else {
			const formNo = `BIR-1604-F-${new Date().getFullYear()}-${String(
				records1604F.length + 1
			).padStart(4, "0")}`
			setRecords1604F(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1604_F_TEMPLATE_URL
			)
			toast.success("BIR Form 1604-F draft saved.")
		}
		setIs1604FOpen(false)
	}

	async function downloadFilled1604FPdf() {
		const validationErrors = validateBir1604FForm(form1604F)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1604-F fields before downloading.")
			return
		}

		setIs1604FGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1604F(form1604F, template1604FBytes ?? undefined)
			const url = URL.createObjectURL(pdf1604FBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1604-f-${form1604F.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1604-F downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1604-F.")
		} finally {
			setIs1604FGenerating(false)
		}
	}

	function save1700Record() {
		const validationErrors = validateBir1700Form(form1700)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1700 fields before saving.")
			return
		}

		const data = structuredClone(form1700)
		if (editing1700RecordId) {
			setRecords1700(current =>
				current.map(record =>
					record.id === editing1700RecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1700.find(record => record.id === editing1700RecordId)?.formNo ??
					editing1700RecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1700_TEMPLATE_URL
			)
			toast.success("BIR Form 1700 draft updated.")
		} else {
			const formNo = `BIR-1700-${form1700.year}-${String(records1700.length + 1).padStart(4, "0")}`
			setRecords1700(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(formNo, data as unknown as Record<string, unknown>, BIR_1700_TEMPLATE_URL)
			toast.success("BIR Form 1700 draft saved.")
		}
		setIs1700Open(false)
	}

	async function downloadFilled1700Pdf() {
		const validationErrors = validateBir1700Form(form1700)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1700 fields before downloading.")
			return
		}

		setIs1700Generating(true)
		try {
			const pdfBytes = await buildFilledBir1700(form1700, template1700Bytes ?? undefined)
			const url = URL.createObjectURL(pdf1700BlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1700-${form1700.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1700 downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1700.")
		} finally {
			setIs1700Generating(false)
		}
	}

	function save1701Record() {
		const validationErrors = validateBir1701Form(form1701)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701 fields before saving.")
			return
		}

		const data = structuredClone(form1701)
		if (editing1701RecordId) {
			setRecords1701(current =>
				current.map(record =>
					record.id === editing1701RecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1701.find(record => record.id === editing1701RecordId)?.formNo ??
					editing1701RecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1701_TEMPLATE_URL
			)
			toast.success("BIR Form 1701 draft updated.")
		} else {
			const formNo = `BIR-1701-${form1701.year}-${String(records1701.length + 1).padStart(4, "0")}`
			setRecords1701(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(formNo, data as unknown as Record<string, unknown>, BIR_1701_TEMPLATE_URL)
			toast.success("BIR Form 1701 draft saved.")
		}
		setIs1701Open(false)
	}

	async function downloadFilled1701Pdf() {
		const validationErrors = validateBir1701Form(form1701)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701 fields before downloading.")
			return
		}

		setIs1701Generating(true)
		try {
			const pdfBytes = await buildFilledBir1701(form1701, template1701Bytes ?? undefined)
			const url = URL.createObjectURL(pdf1701BlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701-${form1701.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1701 downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701.")
		} finally {
			setIs1701Generating(false)
		}
	}

	function save1701MsRecord() {
		const validationErrors = validateBir1701MsForm(form1701Ms)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701-MS fields before saving.")
			return
		}

		const data = structuredClone(form1701Ms)
		if (editing1701MsRecordId) {
			setRecords1701Ms(current =>
				current.map(record =>
					record.id === editing1701MsRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1701Ms.find(record => record.id === editing1701MsRecordId)?.formNo ??
					editing1701MsRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1701_MS_TEMPLATE_URL
			)
			toast.success("BIR Form 1701-MS draft updated.")
		} else {
			const formNo = `BIR-1701-MS-${form1701Ms.year}-${String(records1701Ms.length + 1).padStart(4, "0")}`
			setRecords1701Ms(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1701_MS_TEMPLATE_URL
			)
			toast.success("BIR Form 1701-MS draft saved.")
		}
		setIs1701MsOpen(false)
	}

	async function downloadFilled1701MsPdf() {
		const validationErrors = validateBir1701MsForm(form1701Ms)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701-MS fields before downloading.")
			return
		}

		setIs1701MsGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1701Ms(form1701Ms, template1701MsBytes ?? undefined)
			const url = URL.createObjectURL(pdf1701MsBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701-ms-${form1701Ms.taxpayer.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1701-MS downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701-MS.")
		} finally {
			setIs1701MsGenerating(false)
		}
	}

	function save1701ARecord() {
		const validationErrors = validateBir1701AForm(form1701A)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701A fields before saving.")
			return
		}

		const data = structuredClone(form1701A)
		if (editing1701ARecordId) {
			setRecords1701A(current =>
				current.map(record =>
					record.id === editing1701ARecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1701A.find(record => record.id === editing1701ARecordId)?.formNo ??
					editing1701ARecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1701A_TEMPLATE_URL
			)
			toast.success("BIR Form 1701A draft updated.")
		} else {
			const formNo = `BIR-1701A-${form1701A.year}-${String(records1701A.length + 1).padStart(4, "0")}`
			setRecords1701A(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1701A_TEMPLATE_URL
			)
			toast.success("BIR Form 1701A draft saved.")
		}
		setIs1701AOpen(false)
	}

	async function downloadFilled1701APdf() {
		const validationErrors = validateBir1701AForm(form1701A)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701A fields before downloading.")
			return
		}

		setIs1701AGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1701A(form1701A, template1701ABytes ?? undefined)
			const url = URL.createObjectURL(pdf1701ABlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701a-${form1701A.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1701A downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701A.")
		} finally {
			setIs1701AGenerating(false)
		}
	}

	function save1701QRecord() {
		const validationErrors = validateBir1701QForm(form1701Q)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701Q fields before saving.")
			return
		}

		const data = structuredClone(form1701Q)
		if (editing1701QRecordId) {
			setRecords1701Q(current =>
				current.map(record =>
					record.id === editing1701QRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1701Q.find(record => record.id === editing1701QRecordId)?.formNo ??
					editing1701QRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1701Q_TEMPLATE_URL
			)
			toast.success("BIR Form 1701Q draft updated.")
		} else {
			const quarter =
				form1701Q.quarter === "first" ? "Q1" : form1701Q.quarter === "second" ? "Q2" : "Q3"
			const formNo = `BIR-1701Q-${form1701Q.year}-${quarter}-${String(records1701Q.length + 1).padStart(4, "0")}`
			setRecords1701Q(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1701Q_TEMPLATE_URL
			)
			toast.success("BIR Form 1701Q draft saved.")
		}
		setIs1701QOpen(false)
	}

	async function downloadFilled1701QPdf() {
		const validationErrors = validateBir1701QForm(form1701Q)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1701Q fields before downloading.")
			return
		}

		setIs1701QGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1701Q(form1701Q, template1701QBytes ?? undefined)
			const url = URL.createObjectURL(pdf1701QBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1701q-${form1701Q.taxpayer.tin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1701Q downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1701Q.")
		} finally {
			setIs1701QGenerating(false)
		}
	}

	function save1702QRecord() {
		const validationErrors = validateBir1702QForm(form1702Q)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1702Q fields before saving.")
			return
		}

		const data = structuredClone(form1702Q)
		if (editing1702QRecordId) {
			setRecords1702Q(current =>
				current.map(record =>
					record.id === editing1702QRecordId ? { ...record, data, status: "Draft" } : record
				)
			)
			persistCurrentDraft(
				records1702Q.find(record => record.id === editing1702QRecordId)?.formNo ??
					editing1702QRecordId.toUpperCase(),
				data as unknown as Record<string, unknown>,
				BIR_1702Q_TEMPLATE_URL
			)
			toast.success("BIR Form 1702Q draft updated.")
		} else {
			const quarter =
				form1702Q.quarter === "first" ? "Q1" : form1702Q.quarter === "second" ? "Q2" : "Q3"
			const formNo = `BIR-1702Q-${form1702Q.yearEndedYear}-${quarter}-${String(records1702Q.length + 1).padStart(4, "0")}`
			setRecords1702Q(current => [
				{ id: formNo.toLowerCase(), formNo, data, status: "Draft" },
				...current,
			])
			persistCurrentDraft(
				formNo,
				data as unknown as Record<string, unknown>,
				BIR_1702Q_TEMPLATE_URL
			)
			toast.success("BIR Form 1702Q draft saved.")
		}
		setIs1702QOpen(false)
	}

	async function downloadFilled1702QPdf() {
		const validationErrors = validateBir1702QForm(form1702Q)
		if (Object.keys(validationErrors).length > 0) {
			toast.error("Correct the highlighted 1702Q fields before downloading.")
			return
		}

		setIs1702QGenerating(true)
		try {
			const pdfBytes = await buildFilledBir1702Q(form1702Q, template1702QBytes ?? undefined)
			const url = URL.createObjectURL(pdf1702QBlobFromBytes(pdfBytes))
			const link = document.createElement("a")
			link.href = url
			link.download = `bir-form-1702q-${form1702Q.taxpayerTin || "draft"}.pdf`
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
			toast.success("Filled BIR Form 1702Q downloaded.")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to fill BIR Form 1702Q.")
		} finally {
			setIs1702QGenerating(false)
		}
	}

	const recordsByForm: Record<
		SharedBirFormSlug,
		readonly { status: "Draft" | "Ready for Filing" }[]
	> = {
		"0605": records,
		"0619-e": records0619E,
		"0619-f": records0619F,
		"1601-c": records1601C,
		"1601-eq": records1601EQ,
		"1601-fq": records1601FQ,
		"1604-c": records1604C,
		"1604-e": records1604E,
		"1604-f": records1604F,
		"1700": records1700,
		"1701": records1701,
		"1701-ms": records1701Ms,
		"1701a": records1701A,
		"1701q": records1701Q,
		"1702q": records1702Q,
	}
	const createActions: Record<SharedBirFormSlug, () => void> = {
		"0605": openCreateForm,
		"0619-e": openCreate0619EForm,
		"0619-f": openCreate0619FForm,
		"1601-c": openCreate1601CForm,
		"1601-eq": openCreate1601EQForm,
		"1601-fq": openCreate1601FQForm,
		"1604-c": openCreate1604CForm,
		"1604-e": openCreate1604EForm,
		"1604-f": openCreate1604FForm,
		"1700": openCreate1700Form,
		"1701": openCreate1701Form,
		"1701-ms": openCreate1701MsForm,
		"1701a": openCreate1701AForm,
		"1701q": openCreate1701QForm,
		"1702q": openCreate1702QForm,
	}
	const activeRecords = recordsByForm[formSlug]
	const readyRecordCount = activeRecords.filter(
		record => record.status === "Ready for Filing"
	).length
	const draftRecordCount = activeRecords.length - readyRecordCount
	const filteredRecords = filterFormRecords(records, search, statusFilter)
	const filteredRecords0619E = filterFormRecords(records0619E, search, statusFilter)
	const filteredRecords0619F = filterFormRecords(records0619F, search, statusFilter)
	const filteredRecords1601FQ = filterFormRecords(records1601FQ, search, statusFilter)
	const filteredRecords1601C = filterFormRecords(records1601C, search, statusFilter)
	const filteredRecords1601EQ = filterFormRecords(records1601EQ, search, statusFilter)
	const filteredRecords1604C = filterFormRecords(records1604C, search, statusFilter)
	const filteredRecords1604E = filterFormRecords(records1604E, search, statusFilter)
	const filteredRecords1604F = filterFormRecords(records1604F, search, statusFilter)
	const filteredRecords1700 = filterFormRecords(records1700, search, statusFilter)
	const filteredRecords1701 = filterFormRecords(records1701, search, statusFilter)
	const filteredRecords1701Ms = filterFormRecords(records1701Ms, search, statusFilter)
	const filteredRecords1701A = filterFormRecords(records1701A, search, statusFilter)
	const filteredRecords1701Q = filterFormRecords(records1701Q, search, statusFilter)
	const filteredRecords1702Q = filterFormRecords(records1702Q, search, statusFilter)
	const activeFilteredRecordCount: Record<SharedBirFormSlug, number> = {
		"0605": filteredRecords.length,
		"0619-e": filteredRecords0619E.length,
		"0619-f": filteredRecords0619F.length,
		"1601-c": filteredRecords1601C.length,
		"1601-eq": filteredRecords1601EQ.length,
		"1601-fq": filteredRecords1601FQ.length,
		"1604-c": filteredRecords1604C.length,
		"1604-e": filteredRecords1604E.length,
		"1604-f": filteredRecords1604F.length,
		"1700": filteredRecords1700.length,
		"1701": filteredRecords1701.length,
		"1701-ms": filteredRecords1701Ms.length,
		"1701a": filteredRecords1701A.length,
		"1701q": filteredRecords1701Q.length,
		"1702q": filteredRecords1702Q.length,
	}

	return (
		<PsmsModulePage
			title={formMeta.title}
			description={formMeta.description}
			breadcrumbs={[
				{ label: "Dashboard", href: "/dashboard" },
				{ label: "Quanby POS + Accounting", href: "/accounting" },
				{ label: "BIR Forms", href: "/accounting/bir-forms" },
				{ label: formMeta.formNo },
			]}
			headerChildren={
				<div className="flex flex-wrap items-center justify-end gap-2">
					<Badge variant="default">PDF template</Badge>
					<Badge variant="outline">{activeRecords.length} records</Badge>
					<Badge variant="outline">{persistedRecords.length} persisted</Badge>
					<Button type="button" onClick={createActions[formSlug]}>
						Create BIR Form {formMeta.formNo}
					</Button>
				</div>
			}
		>
			<div className="space-y-4">
				<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Total Records</div>
						<div className="mt-1 text-xl font-semibold">{activeRecords.length}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Ready for Filing</div>
						<div className="mt-1 text-xl font-semibold">{readyRecordCount}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Drafts</div>
						<div className="mt-1 text-xl font-semibold">{draftRecordCount}</div>
					</div>
					<div className="bg-card rounded-lg border p-4">
						<div className="text-muted-foreground text-xs font-medium">Template Revision</div>
						<div className="mt-1 text-xl font-semibold">{formMeta.revision}</div>
					</div>
				</div>

				<div className="bg-card rounded-lg border">
					<div className="border-b p-4">
						<div className="mb-3 flex flex-wrap items-center justify-between gap-3">
							<div>
								<div className="text-sm font-semibold">{formMeta.shortTitle} Records</div>
								<div className="text-muted-foreground text-xs">
									Search by form number or entered taxpayer data, then filter by filing status.
								</div>
							</div>
							<div className="flex items-center gap-2">
								<span className="text-muted-foreground text-xs">
									Showing {activeFilteredRecordCount[formSlug]} of {activeRecords.length}
								</span>
								{search || statusFilter !== "all" ? (
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => {
											setSearch("")
											setStatusFilter("all")
										}}
									>
										Reset filters
									</Button>
								) : null}
							</div>
						</div>
						<div className="grid gap-3 md:grid-cols-[minmax(240px,1fr)_220px]">
							<div className="space-y-2">
								<Label htmlFor="bir-form-search">Search</Label>
								<Input
									id="bir-form-search"
									value={search}
									onChange={event => setSearch(event.target.value)}
									placeholder="Search form no., taxpayer, TIN, or period"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="bir-form-status">Status</Label>
								<Select
									value={statusFilter}
									onValueChange={value =>
										setStatusFilter((value || "all") as "all" | "Draft" | "Ready for Filing")
									}
								>
									<SelectTrigger id="bir-form-status" className="h-9 w-full">
										<SelectValue placeholder="Status" />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">All statuses</SelectItem>
										<SelectItem value="Draft">Draft</SelectItem>
										<SelectItem value="Ready for Filing">Ready for Filing</SelectItem>
									</SelectContent>
								</Select>
							</div>
						</div>
					</div>
				</div>

				<Card className="overflow-hidden" hidden={formSlug !== "0605"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 0605 - Payment Form Records</CardTitle>
						<CardDescription>
							Open a record to fill or edit its data, then export the completed fixed PDF template.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year Ended</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 0605</div>
												<div className="text-muted-foreground text-xs">Payment Form</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.taxpayerName || "No taxpayer entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{yearEndedLabel(record.data) || "-"}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {formatMoney(calculateTotalAmount(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEditForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "0619-f"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 0619-F - Monthly Remittance Form Records</CardTitle>
						<CardDescription>
							Monthly remittance of final income taxes withheld, January 2018 revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Month</th>
										<th className="px-4 py-3 text-right font-semibold">Total Remittance</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords0619F.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 0619-F</div>
												<div className="text-muted-foreground text-xs">Monthly Remittance Form</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{month0619FLabel(record.data) || "-"}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format0619FMoney(calculate0619FTotalRemittance(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit0619FForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "0619-e"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 0619-E - Monthly Remittance Form Records</CardTitle>
						<CardDescription>
							Monthly remittance of creditable income taxes withheld (expanded), January 2018
							revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Month</th>
										<th className="px-4 py-3 text-right font-semibold">Total Remittance</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords0619E.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 0619-E</div>
												<div className="text-muted-foreground text-xs">Monthly Remittance Form</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{monthOfLabel(record.data) || "-"}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format0619EMoney(calculateTotalRemittance(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit0619EForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1601-fq"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1601-FQ - Quarterly Remittance Return Records</CardTitle>
						<CardDescription>
							Quarterly remittance return of final income taxes withheld, September 2020 revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Due</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1601FQ.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1601-FQ</div>
												<div className="text-muted-foreground text-xs">
													Quarterly Remittance Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{quarterLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1601FQMoney(calculateTotalAmountDue(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1601FQForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1601-c"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1601-C - Monthly Remittance Return Records</CardTitle>
						<CardDescription>
							Monthly remittance return of income taxes withheld on compensation, January 2018
							revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Month</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Due</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1601C.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1601-C</div>
												<div className="text-muted-foreground text-xs">
													Monthly Remittance Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{month1601CLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1601CMoney(calculate1601CTotalAmountDue(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1601CForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1601-eq"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1601-EQ - Quarterly Remittance Return Records</CardTitle>
						<CardDescription>
							Quarterly remittance return of creditable income taxes withheld, January 2019
							revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Due</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1601EQ.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1601-EQ</div>
												<div className="text-muted-foreground text-xs">
													Quarterly Remittance Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{quarter1601EQLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1601EQMoney(calculate1601EQTotalAmountDue(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1601EQForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1604-c"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1604-C - Annual Information Return Records</CardTitle>
						<CardDescription>
							Annual information return of income taxes withheld on compensation, January 2018
							revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Remitted</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1604C.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1604-C</div>
												<div className="text-muted-foreground text-xs">
													Annual Information Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{year1604CLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1604CMoney(calculate1604CTotalAmountRemitted(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1604CForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1604-e"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1604-E - Annual Information Return Records</CardTitle>
						<CardDescription>
							Annual information return of creditable income taxes withheld and remitted, January
							2018 revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Remitted</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1604E.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1604-E</div>
												<div className="text-muted-foreground text-xs">
													Annual Information Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{year1604ELabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1604EMoney(calculate1604EGrandRemittanceTotal(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1604EForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1604-f"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1604-F - Annual Information Return Records</CardTitle>
						<CardDescription>
							Annual information return of income payments subjected to final withholding taxes,
							January 2018 revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Withholding Agent</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Remitted</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1604F.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1604-F</div>
												<div className="text-muted-foreground text-xs">
													Annual Information Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">
												{record.data.withholdingAgentName || "No withholding agent entered"}
											</td>
											<td className="px-4 py-4 align-top">{record.data.tin || "-"}</td>
											<td className="px-4 py-4 align-top">{year1604FLabel(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1604FMoney(calculate1604FGrandRemittanceTotal(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1604FForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1700"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1700 - Annual Income Tax Return Records</CardTitle>
						<CardDescription>
							Annual income tax return for individuals earning purely compensation income, January
							2018 ENCS revision.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1700.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1700</div>
												<div className="text-muted-foreground text-xs">
													Annual Income Tax Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">{year1700Label(record.data)}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1700Amount(calculate1700AggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1700Form(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1701"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1701 - Annual Income Tax Return Records</CardTitle>
						<CardDescription>
							Four-page annual return for individuals with compensation, business, professional,
							estate, trust, or mixed income.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1701.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1701</div>
												<div className="text-muted-foreground text-xs">
													Annual Income Tax Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">{record.data.year}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1701Amount(calculate1701AggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1701Form(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1701-ms"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1701-MS - Annual Income Tax Return Records</CardTitle>
						<CardDescription>
							August 2024 annual return for individuals classified as MICRO or SMALL taxpayers.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1701Ms.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1701-MS</div>
												<div className="text-muted-foreground text-xs">
													Annual Income Tax Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayer.name}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayer.tin}</td>
											<td className="px-4 py-4 align-top">{record.data.year}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1701MsAmount(calculate1701MsAggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1701MsForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1701a"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1701A - Annual Income Tax Return Records</CardTitle>
						<CardDescription>
							Annual return for individuals earning purely from business or profession, including
							graduated-rate OSD and 8% income-tax computations.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1701A.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1701A</div>
												<div className="text-muted-foreground text-xs">
													Annual Income Tax Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">{record.data.year}</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1701AAmount(calculate1701AAggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1701AForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1701q"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1701Q - Quarterly Income Tax Return Records</CardTitle>
						<CardDescription>
							Quarterly income tax returns for self-employed individuals, estates, and trusts using
							graduated rates or the 8% income tax rate.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year / Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1701Q.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1701Q</div>
												<div className="text-muted-foreground text-xs">
													Quarterly Income Tax Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayer.name}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayer.tin}</td>
											<td className="px-4 py-4 align-top">
												{record.data.year} /{" "}
												{record.data.quarter === "first"
													? "Q1"
													: record.data.quarter === "second"
														? "Q2"
														: "Q3"}
											</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1701QAmount(calculate1701QAggregatePayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1701QForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Card className="overflow-hidden" hidden={formSlug !== "1702q"}>
					<CardHeader className="border-b">
						<CardTitle>BIR Form No. 1702Q - Quarterly Income Tax Return Records</CardTitle>
						<CardDescription>
							Quarterly corporate income tax returns with regular, special-rate, MCIT, and
							tax-credit schedules.
						</CardDescription>
					</CardHeader>
					<CardContent className="p-0">
						<div className="overflow-x-auto">
							<table className="w-full min-w-[980px] text-sm">
								<thead>
									<tr className="bg-muted/60 border-b text-left">
										<th className="px-4 py-3 font-semibold">Form No.</th>
										<th className="px-4 py-3 font-semibold">Form</th>
										<th className="px-4 py-3 font-semibold">Taxpayer</th>
										<th className="px-4 py-3 font-semibold">TIN</th>
										<th className="px-4 py-3 font-semibold">Year / Quarter</th>
										<th className="px-4 py-3 text-right font-semibold">Amount Payable</th>
										<th className="px-4 py-3 font-semibold">Status</th>
										<th className="px-4 py-3 text-right font-semibold">Actions</th>
									</tr>
								</thead>
								<tbody>
									{filteredRecords1702Q.map(record => (
										<tr key={record.id} className="border-b last:border-0">
											<td className="px-4 py-4 align-top font-medium">{record.formNo}</td>
											<td className="px-4 py-4 align-top">
												<div className="font-medium">BIR Form No. 1702Q</div>
												<div className="text-muted-foreground text-xs">
													Quarterly Income Tax Return
												</div>
											</td>
											<td className="px-4 py-4 align-top">{record.data.registeredName}</td>
											<td className="px-4 py-4 align-top">{record.data.taxpayerTin}</td>
											<td className="px-4 py-4 align-top">
												{record.data.yearEndedYear} /{" "}
												{record.data.quarter === "first"
													? "Q1"
													: record.data.quarter === "second"
														? "Q2"
														: "Q3"}
											</td>
											<td className="px-4 py-4 text-right align-top">
												PHP {format1702QAmount(calculate1702QTotalAmountPayable(record.data))}
											</td>
											<td className="px-4 py-4 align-top">
												<Badge variant={record.status === "Draft" ? "secondary" : "default"}>
													{record.status}
												</Badge>
											</td>
											<td className="px-4 py-4 text-right align-top">
												<Button
													type="button"
													variant="outline"
													size="sm"
													onClick={() => openEdit1702QForm(record)}
												>
													Open Form
												</Button>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>

				<Bir0605FormModal
					open={isFormOpen}
					editing={Boolean(editingRecordId)}
					form={form}
					onFormChange={setForm}
					onOpenChange={closeForm}
					onSave={saveRecord}
					onDownload={() => void downloadFilledPdf()}
					isGenerating={isGenerating}
					previewSource={previewSource}
					previewError={previewError}
				/>
				<Bir0619EFormModal
					open={is0619EOpen}
					editing={Boolean(editing0619ERecordId)}
					form={form0619E}
					onFormChange={setForm0619E}
					onOpenChange={close0619EForm}
					onSave={save0619ERecord}
					onDownload={() => void downloadFilled0619EPdf()}
					isGenerating={is0619EGenerating}
					previewSource={preview0619ESource}
					previewError={preview0619EError}
				/>
				<Bir0619FFormModal
					open={is0619FOpen}
					editing={Boolean(editing0619FRecordId)}
					form={form0619F}
					onFormChange={setForm0619F}
					onOpenChange={close0619FForm}
					onSave={save0619FRecord}
					onDownload={() => void downloadFilled0619FPdf()}
					isGenerating={is0619FGenerating}
					previewSource={preview0619FSource}
					previewError={preview0619FError}
				/>
				<Bir1601FQFormModal
					open={is1601FQOpen}
					editing={Boolean(editing1601FQRecordId)}
					form={form1601FQ}
					onFormChange={setForm1601FQ}
					onOpenChange={close1601FQForm}
					onSave={save1601FQRecord}
					onDownload={() => void downloadFilled1601FQPdf()}
					isGenerating={is1601FQGenerating}
					previewSource={preview1601FQSource}
					previewError={preview1601FQError}
				/>
				<Bir1601CFormModal
					open={is1601COpen}
					editing={Boolean(editing1601CRecordId)}
					form={form1601C}
					onFormChange={setForm1601C}
					onOpenChange={close1601CForm}
					onSave={save1601CRecord}
					onDownload={() => void downloadFilled1601CPdf()}
					isGenerating={is1601CGenerating}
					previewSource={preview1601CSource}
					previewError={preview1601CError}
				/>
				<Bir1601EQFormModal
					open={is1601EQOpen}
					editing={Boolean(editing1601EQRecordId)}
					form={form1601EQ}
					onFormChange={setForm1601EQ}
					onOpenChange={close1601EQForm}
					onSave={save1601EQRecord}
					onDownload={() => void downloadFilled1601EQPdf()}
					isGenerating={is1601EQGenerating}
					previewSource={preview1601EQSource}
					previewError={preview1601EQError}
				/>
				<Bir1604CFormModal
					open={is1604COpen}
					editing={Boolean(editing1604CRecordId)}
					form={form1604C}
					onFormChange={setForm1604C}
					onOpenChange={close1604CForm}
					onSave={save1604CRecord}
					onDownload={() => void downloadFilled1604CPdf()}
					isGenerating={is1604CGenerating}
					previewSource={preview1604CSource}
					previewError={preview1604CError}
				/>
				<Bir1604EFormModal
					open={is1604EOpen}
					editing={Boolean(editing1604ERecordId)}
					form={form1604E}
					onFormChange={setForm1604E}
					onOpenChange={close1604EForm}
					onSave={save1604ERecord}
					onDownload={() => void downloadFilled1604EPdf()}
					isGenerating={is1604EGenerating}
					previewSource={preview1604ESource}
					previewError={preview1604EError}
				/>
				<Bir1604FFormModal
					open={is1604FOpen}
					editing={Boolean(editing1604FRecordId)}
					form={form1604F}
					onFormChange={setForm1604F}
					onOpenChange={close1604FForm}
					onSave={save1604FRecord}
					onDownload={() => void downloadFilled1604FPdf()}
					isGenerating={is1604FGenerating}
					previewSource={preview1604FSource}
					previewError={preview1604FError}
				/>
				<Bir1700FormModal
					open={is1700Open}
					editing={Boolean(editing1700RecordId)}
					form={form1700}
					onFormChange={setForm1700}
					onOpenChange={close1700Form}
					onSave={save1700Record}
					onDownload={() => void downloadFilled1700Pdf()}
					isGenerating={is1700Generating}
					previewSource={preview1700Source}
					previewError={preview1700Error}
				/>
				<Bir1701FormModal
					open={is1701Open}
					editing={Boolean(editing1701RecordId)}
					form={form1701}
					onFormChange={setForm1701}
					onOpenChange={close1701Form}
					onSave={save1701Record}
					onDownload={() => void downloadFilled1701Pdf()}
					isGenerating={is1701Generating}
					previewSource={preview1701Source}
					previewError={preview1701Error}
				/>
				<Bir1701MsFormModal
					open={is1701MsOpen}
					editing={Boolean(editing1701MsRecordId)}
					form={form1701Ms}
					onFormChange={setForm1701Ms}
					onOpenChange={close1701MsForm}
					onSave={save1701MsRecord}
					onDownload={() => void downloadFilled1701MsPdf()}
					isGenerating={is1701MsGenerating}
					previewSource={preview1701MsSource}
					previewError={preview1701MsError}
				/>
				<Bir1701AFormModal
					open={is1701AOpen}
					editing={Boolean(editing1701ARecordId)}
					form={form1701A}
					onFormChange={setForm1701A}
					onOpenChange={close1701AForm}
					onSave={save1701ARecord}
					onDownload={() => void downloadFilled1701APdf()}
					isGenerating={is1701AGenerating}
					previewSource={preview1701ASource}
					previewError={preview1701AError}
				/>
				<Bir1701QFormModal
					open={is1701QOpen}
					editing={Boolean(editing1701QRecordId)}
					form={form1701Q}
					onFormChange={setForm1701Q}
					onOpenChange={close1701QForm}
					onSave={save1701QRecord}
					onDownload={() => void downloadFilled1701QPdf()}
					isGenerating={is1701QGenerating}
					previewSource={preview1701QSource}
					previewError={preview1701QError}
				/>
				<Bir1702QFormModal
					open={is1702QOpen}
					editing={Boolean(editing1702QRecordId)}
					form={form1702Q}
					onFormChange={setForm1702Q}
					onOpenChange={close1702QForm}
					onSave={save1702QRecord}
					onDownload={() => void downloadFilled1702QPdf()}
					isGenerating={is1702QGenerating}
					previewSource={preview1702QSource}
					previewError={preview1702QError}
				/>
			</div>
		</PsmsModulePage>
	)
}
