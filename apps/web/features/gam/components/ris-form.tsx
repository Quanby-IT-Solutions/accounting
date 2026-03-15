"use client";

import { Button } from "@/core/components/ui/button";
import type { GamTableField } from "@/features/gam/components/gam-report-workbench";

interface RISFormProps {
  form: Record<string, string>;
  setForm: (form: Record<string, string>) => void;
  tableRows: Record<string, string>[];
  setTableRows: (rows: Record<string, string>[]) => void;
  tableFields: GamTableField[];
  onAddRow: () => void;
  onRemoveRow: (index: number) => void;
  errors?: Record<string, string>;
}

export function RISForm({
  form,
  setForm,
  tableRows,
  setTableRows,
  tableFields,
  onAddRow,
  onRemoveRow,
  errors,
}: RISFormProps) {
  const updateField = (field: string, value: string) => {
    setForm({ ...form, [field]: value });
  };

  const updateTableRow = (rowIndex: number, field: string, value: string) => {
    setTableRows(
      tableRows.map((row, i) => (i === rowIndex ? { ...row, [field]: value } : row))
    );
  };

  const InputField = ({
    field,
    label,
    type = "text",
    placeholder,
    required,
    className = "",
    value,
    onChange,
  }: {
    field: string;
    label: string;
    type?: string;
    placeholder?: string;
    required?: boolean;
    className?: string;
    value?: string;
    onChange?: (value: string) => void;
  }) => {
    const fieldValue = value !== undefined ? value : (form[field] ?? "");
    const handleChange = onChange || ((v) => updateField(field, v));

    return (
      <div className={className}>
        <label className="mb-1 block text-xs font-medium text-slate-700">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
        {type === "textarea" ? (
          <textarea
            value={fieldValue}
            onChange={(e) => handleChange(e.target.value)}
            placeholder={placeholder}
            rows={2}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        ) : type === "date" ? (
          <input
            type="date"
            value={fieldValue}
            onChange={(e) => handleChange(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        ) : (
          <input
            type={type}
            value={fieldValue}
            onChange={(e) => handleChange(e.target.value)}
            placeholder={placeholder}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        )}
        {errors?.[field] && <p className="mt-1 text-xs text-rose-500">{errors[field]}</p>}
      </div>
    );
  };

  const SectionHeader = ({ title }: { title: string }) => (
    <div className="flex items-center gap-2 mb-3 pb-2 border-b border-slate-300">
      <h3 className="text-sm font-semibold text-slate-800 uppercase tracking-wide">{title}</h3>
    </div>
  );

  const SubSectionHeader = ({ title }: { title: string }) => (
    <div className="bg-slate-100 px-3 py-1.5 mb-2 rounded">
      <h4 className="text-xs font-semibold text-slate-700 uppercase">{title}</h4>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Section 1: Document Information */}
      <div className="rounded-lg border border-slate-300 p-4 bg-white">
        <SectionHeader title="Document Information" />
        <div className="grid gap-4 md:grid-cols-3">
          <InputField
            field="entityName"
            label="Entity Name"
            required
            placeholder="e.g., State University"
            className="md:col-span-2"
          />
          <InputField field="fundCluster" label="Fund Cluster" required placeholder="e.g., NTF" />
        </div>
        <div className="grid gap-4 md:grid-cols-2 mt-3">
          <InputField field="risNo" label="RIS No." required placeholder="e.g., RIS-2026-001" />
          <InputField
            field="rcCode"
            label="Responsibility Center Code"
            required
            placeholder="e.g., RC-001"
          />
        </div>
      </div>

      {/* Section 2: Requesting Office */}
      <div className="rounded-lg border border-slate-300 p-4 bg-white">
        <SectionHeader title="Requesting Office" />
        <div className="grid gap-4 md:grid-cols-2">
          <InputField
            field="division"
            label="Division"
            required
            placeholder="e.g., Academic Affairs"
          />
          <InputField field="office" label="Office" required placeholder="e.g., Office of the Dean" />
        </div>
      </div>

      {/* Section 3: Item Details (Table) - MOVED BEFORE PURPOSE */}
      <div className="rounded-lg border border-slate-300 p-4 bg-white">
        <SectionHeader title="Item Details" />
        {tableRows.map((row, rowIndex) => (
          <div key={rowIndex} className="mb-4 last:mb-0 rounded border border-slate-200">
            <div className="flex items-center justify-between bg-slate-50 px-3 py-2 border-b border-slate-200">
              <span className="text-sm font-semibold text-slate-700">Item #{rowIndex + 1}</span>
              {tableRows.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemoveRow(rowIndex)}
                  className="h-7 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                >
                  Remove
                </Button>
              )}
            </div>
            <div className="p-3">
              {/* Requisition Group */}
              <SubSectionHeader title="Requisition" />
              <div className="grid gap-3 md:grid-cols-4 mb-3">
                <InputField
                  field="stockNo"
                  label="Stock No."
                  required
                  placeholder="e.g., S-001"
                  value={row.stockNo ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "stockNo", v)}
                />
                <InputField
                  field="unit"
                  label="Unit"
                  required
                  placeholder="e.g., pcs"
                  value={row.unit ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "unit", v)}
                />
                <InputField
                  field="description"
                  label="Description"
                  required
                  placeholder="Item description"
                  value={row.description ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "description", v)}
                  className="md:col-span-2"
                />
                <InputField
                  field="quantity"
                  label="Quantity"
                  required
                  placeholder="e.g., 10"
                  value={row.quantity ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "quantity", v)}
                />
              </div>

              {/* Stock Available? Group */}
              <SubSectionHeader title="Stock Available?" />
              <div className="grid gap-3 md:grid-cols-2 mb-3">
                <InputField
                  field="stockYes"
                  label="Yes"
                  placeholder="✓"
                  value={row.stockYes ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "stockYes", v)}
                />
                <InputField
                  field="stockNo_"
                  label="No"
                  placeholder="✓"
                  value={row.stockNo_ ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "stockNo_", v)}
                />
              </div>

              {/* Issue Group */}
              <SubSectionHeader title="Issue" />
              <div className="grid gap-3 md:grid-cols-2">
                <InputField
                  field="issueQuantity"
                  label="Quantity"
                  required
                  placeholder="e.g., 5"
                  value={row.issueQuantity ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "issueQuantity", v)}
                />
                <InputField
                  field="remarks"
                  label="Remarks"
                  type="textarea"
                  placeholder="Notes..."
                  value={row.remarks ?? ""}
                  onChange={(v) => updateTableRow(rowIndex, "remarks", v)}
                />
              </div>
            </div>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={onAddRow}
          className="w-full mt-3 border-dashed border-2 text-slate-600 hover:bg-slate-50 hover:text-slate-800"
        >
          + Add Item Row
        </Button>
      </div>

      {/* Section 4: Purpose */}
      <div className="rounded-lg border border-slate-300 p-4 bg-white">
        <SectionHeader title="Purpose" />
        <InputField
          field="purpose"
          label="Purpose of Requisition"
          type="textarea"
          required
          placeholder="Describe the purpose of this requisition..."
        />
      </div>

      {/* Section 5: Signatories */}
      <div className="rounded-lg border border-slate-300 p-4 bg-white">
        <SectionHeader title="Signatories" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {/* Requested By */}
          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <h4 className="text-xs font-semibold text-slate-700 mb-2 uppercase border-b border-slate-200 pb-1">
              Requested By
            </h4>
            <div className="space-y-2">
              <InputField field="requestedBy" label="Printed Name" required />
              <InputField field="requestedByDesig" label="Designation" required />
              <InputField field="requestedByDate" label="Date" type="date" required />
            </div>
          </div>

          {/* Approved By */}
          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <h4 className="text-xs font-semibold text-slate-700 mb-2 uppercase border-b border-slate-200 pb-1">
              Approved By
            </h4>
            <div className="space-y-2">
              <InputField field="approvedBy" label="Printed Name" required />
              <InputField field="approvedByDesig" label="Designation" required />
              <InputField field="approvedByDate" label="Date" type="date" required />
            </div>
          </div>

          {/* Issued By */}
          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <h4 className="text-xs font-semibold text-slate-700 mb-2 uppercase border-b border-slate-200 pb-1">
              Issued By
            </h4>
            <div className="space-y-2">
              <InputField field="issuedBy" label="Printed Name" required />
              <InputField field="issuedByDesig" label="Designation" required />
              <InputField field="issuedByDate" label="Date" type="date" required />
            </div>
          </div>

          {/* Received By */}
          <div className="rounded-lg border border-slate-200 p-3 bg-slate-50">
            <h4 className="text-xs font-semibold text-slate-700 mb-2 uppercase border-b border-slate-200 pb-1">
              Received By
            </h4>
            <div className="space-y-2">
              <InputField field="receivedBy" label="Printed Name" required />
              <InputField field="receivedByDesig" label="Designation" required />
              <InputField field="receivedByDate" label="Date" type="date" required />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
