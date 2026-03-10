"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type Receipt = {
    id: string
    supplier: string
    department: string
    deliveryDate: string
    totalAmount: string
    notes?: string
}

const MOCK_RECEIPTS: Receipt[] = [
    { id: "R-567", supplier: "Electronics Hub", department: "Operations", deliveryDate: "2/15/26", totalAmount: "P80,000.00", notes: "Test" },
    { id: "R-789", supplier: "Office Supplies Co.", department: "Human Resources", deliveryDate: "2/18/26", totalAmount: "P50,000.00", notes: "Test" },
]

export default function Page() {
    const [page] = useState(1)
    const [perPage] = useState(5)

    return (
        <PsmsModulePage title="Delivery Receipts" description="Manage delivery receipts and confirmations.">
            <div className="mt-4">
                <div className="rounded-lg border bg-white">
                    <div className="p-4">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex gap-2 text-sm text-muted-foreground">
                                <button className="px-3 py-1 rounded-md bg-muted/30">Unverified</button>
                                <button className="px-3 py-1 rounded-md bg-transparent">Processing</button>
                                <button className="px-3 py-1 rounded-md bg-transparent">Verified</button>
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
                                    {MOCK_RECEIPTS.slice((page - 1) * perPage, page * perPage).map(r => (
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
                            <div className="text-sm text-gray-600">Showing {MOCK_RECEIPTS.length} entries</div>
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
