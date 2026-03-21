"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { StepperTabs } from "@/core/components/ui/stepper-tabs"
import { useState } from "react"

type POStatus = "Pending" | "Completed" | "Cancelled"

type PO = {
    id: string
    supplier: string
    requisitionId: string
    dateCreated: string
    totalAmount: string
    stocked: boolean
    status: POStatus
}

const MOCK_DATA: PO[] = []

export default function Page() {
    const [statusFilter, setStatusFilter] = useState<POStatus>("Pending")
    const [page] = useState(1)
    const [perPage] = useState(10)
    const filteredRows = MOCK_DATA.filter(row => row.status === statusFilter)

    return (
        <PsmsModulePage title="Purchase Order" description="Review and process procurement orders.">
            <div className="mt-4">
                <div className="rounded-lg border bg-white">
                    <div className="p-4">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex-1 pr-2">
                                <StepperTabs
                                    value={statusFilter}
                                    onValueChange={value => setStatusFilter(value as POStatus)}
                                    items={[
                                        {
                                            value: "Pending",
                                            label: "Pending",
                                            count: MOCK_DATA.filter(row => row.status === "Pending").length,
                                        },
                                        {
                                            value: "Completed",
                                            label: "Completed",
                                            count: MOCK_DATA.filter(row => row.status === "Completed").length,
                                        },
                                        {
                                            value: "Cancelled",
                                            label: "Cancelled",
                                            count: MOCK_DATA.filter(row => row.status === "Cancelled").length,
                                        },
                                    ]}
                                />
                            </div>
                            <div>
                                <button className="px-3 py-1 rounded-md bg-primary text-white">+ Add Purchase Order</button>
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-gray-200">
                                <thead className="bg-gray-50">
                                    <tr>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">PO Number</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Supplier</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Requisition ID</th>
                                        <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Date Created</th>
                                        <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Total Amount</th>
                                        <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Stocked</th>
                                        <th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="bg-white divide-y divide-gray-200">
                                    {filteredRows.slice((page - 1) * perPage, page * perPage).map(row => (
                                        <tr key={row.id}>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.id}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.supplier}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.requisitionId}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{row.dateCreated}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700 text-right">{row.totalAmount}</td>
                                            <td className="px-6 py-4 whitespace-nowrap text-center">
                                                {row.stocked ? (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-800">Yes</span>
                                                ) : (
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-800">No</span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-center">
                                                <div className="flex items-center justify-center gap-2">
                                                    <button className="p-2 rounded-full border text-gray-500">⋯</button>
                                                    <button className="p-2 rounded-full border text-green-600">✓</button>
                                                    <button className="p-2 rounded-full border text-red-600">✕</button>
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
