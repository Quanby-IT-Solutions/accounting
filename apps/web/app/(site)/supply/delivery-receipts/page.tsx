"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { useState } from "react"

type ReceiptStatus = "Unverified" | "Processing" | "Verified"

type Receipt = {
    id: string
    supplier: string
    department: string
    deliveryDate: string
    totalAmount: string
    status: ReceiptStatus
    notes?: string
}

const MOCK_RECEIPTS: Receipt[] = []

export default function Page() {
    const [statusFilter, setStatusFilter] = useState<ReceiptStatus>("Unverified")
    const [page] = useState(1)
    const [perPage] = useState(10)
    const filteredRows = MOCK_RECEIPTS.filter(row => row.status === statusFilter)

    return (
        <PsmsModulePage title="Delivery Receipts" description="Manage delivery receipts and confirmations.">
            <div className="mt-4">
                <div className="rounded-lg border bg-white">
                    <div className="p-4">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex-1 pr-2">
                                <StepperTabs
                                    value={statusFilter}
                                    onValueChange={value => setStatusFilter(value as ReceiptStatus)}
                                    items={[
                                        {
                                            value: "Unverified",
                                            label: "Unverified",
                                            count: MOCK_RECEIPTS.filter(row => row.status === "Unverified").length,
                                        },
                                        {
                                            value: "Processing",
                                            label: "Processing",
                                            count: MOCK_RECEIPTS.filter(row => row.status === "Processing").length,
                                        },
                                        {
                                            value: "Verified",
                                            label: "Verified",
                                            count: MOCK_RECEIPTS.filter(row => row.status === "Verified").length,
                                        },
                                    ]}
                                />
                            </div>
                            <div>
                                <button className="px-3 py-1 rounded-md bg-primary text-white">+ Add Receipt</button>
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-gray-200">
                                <thead className="bg-gray-50">
                                    <tr>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Receipt No.</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Supplier</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Department</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Delivery Date</th>
                                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total Amount</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Notes</th>
                                        <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="bg-white divide-y divide-gray-200">
                                    {filteredRows.slice((page - 1) * perPage, page * perPage).map(r => (
                                        <tr key={r.id}>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.id}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.supplier}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.department}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.deliveryDate}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{r.totalAmount}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{r.notes}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-center">
                                                <div className="flex items-center justify-center gap-2">
                                                    <button className="p-2 rounded-full border text-gray-500">⋯</button>
                                                    <button className="p-2 rounded-full border text-red-600">🗑️</button>
                                                    <button className="p-2 rounded-full border text-green-600">→</button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="flex items-center justify-between mt-4">
                            <div className="text-sm text-gray-600">Showing {filteredRows.length} entries</div>
                            <div className="flex items-center gap-2">
                                <button className="px-2 py-1 rounded-md border">«</button>
                                <div className="px-3 py-1 rounded-full bg-primary/10">1</div>
                                <button className="px-2 py-1 rounded-md border">»</button>
                                <select className="ml-4 border rounded-md px-2 py-1">
                                    <option>5</option>
                                    <option>10</option>
                                </select>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </PsmsModulePage>
    )
}
