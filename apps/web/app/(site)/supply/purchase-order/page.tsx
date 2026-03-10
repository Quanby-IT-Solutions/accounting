"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type PO = {
    id: string
    supplier: string
    requisitionId: string
    dateCreated: string
    totalAmount: string
    stocked: boolean
}

const MOCK_DATA: PO[] = [
    { id: "PO-2026-02-003", supplier: "Furniture World Ltd.", requisitionId: "R-456", dateCreated: "2/13/26", totalAmount: "P80,000.00", stocked: false },
    { id: "PO-2026-02-001", supplier: "Tech Solutions Inc.", requisitionId: "R-123", dateCreated: "2/13/26", totalAmount: "P250,000.00", stocked: false },
    { id: "PO-2026-02-004", supplier: "Electronics Hub", requisitionId: "R-789", dateCreated: "2/13/26", totalAmount: "P50,000.00", stocked: true },
]

export default function Page() {
    const [page] = useState(1)
    const [perPage] = useState(5)

    return (
        <PsmsModulePage title="Purchase Order" description="Review and process procurement orders.">
            <div className="mt-4">
                <div className="rounded-lg border bg-white">
                    <div className="p-4">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex gap-2 text-sm text-muted-foreground">
                                <button className="px-3 py-1 rounded-md bg-muted/30">Pending</button>
                                <button className="px-3 py-1 rounded-md bg-transparent">Completed</button>
                                <button className="px-3 py-1 rounded-md bg-transparent">Cancelled</button>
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
                                    {MOCK_DATA.slice((page - 1) * perPage, page * perPage).map(row => (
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
                            <div className="text-sm text-gray-600">Showing {MOCK_DATA.length} entries</div>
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
