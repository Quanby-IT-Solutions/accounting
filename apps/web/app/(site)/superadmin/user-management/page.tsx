"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { useState } from "react"

type User = {
	fullName: string
	username: string
	role: string
	position: string
	office: string
	userType: string
}

const MOCK_USERS: User[] = [
	{ fullName: "Anton Doe", username: "budget", role: "accounting", position: "Accounting Head", office: "Tech Support Office", userType: "Admin" },
	{ fullName: "Alice Johnson", username: "supply", role: "supply", position: "Supply Head", office: "Tech Support Office", userType: "Admin" },
	{ fullName: "Bob Brown", username: "bac", role: "bac", position: "BAC User", office: "Tech Support Office", userType: "User" },
	{ fullName: "Charlie White", username: "inspection", role: "inspection", position: "Inspection Head", office: "Tech Support Office", userType: "Admin" },
	{ fullName: "Diana Green", username: "enduser", role: "enduser", position: "BUCS Faculty III", office: "Tech Support Office", userType: "User" },
]

export default function Page() {
	const [page] = useState(1)
	const [perPage] = useState(10)

	return (
		<PsmsModulePage title="User Management" description="Manage application users and roles.">
			<div className="mt-4 rounded-lg border bg-white p-4">
				<div className="flex items-center justify-between mb-4">
					<input placeholder="Search users..." className="border rounded-md px-3 py-2 w-1/3" />
					<button className="px-3 py-1 rounded-md bg-primary text-white">+ Add User</button>
				</div>

				<div className="overflow-x-auto">
					<table className="min-w-full divide-y divide-gray-200">
						<thead className="bg-gray-50">
							<tr>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Full Name</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Username</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Role</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Position</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Office</th>
								<th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">User Type</th>
								<th className="px-6 py-3 text-center text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
							</tr>
						</thead>
						<tbody className="bg-white divide-y divide-gray-200">
							{MOCK_USERS.slice((page - 1) * perPage, page * perPage).map((u, idx) => (
								<tr key={idx}>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{u.fullName}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{u.username}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{u.role}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{u.position}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{u.office}</td>
									<td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{u.userType}</td>
									<td className="px-6 py-4 whitespace-nowrap text-center">
										<div className="flex items-center justify-center gap-2">
											<button className="p-2 rounded-full border text-indigo-600">✎</button>
											<button className="p-2 rounded-full border text-red-600">🗑</button>
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>

				<div className="mt-4 flex items-center justify-between text-sm text-gray-600">
					<div>Showing 1 to {MOCK_USERS.length} of {MOCK_USERS.length} entries</div>
					<div className="flex items-center gap-2">
						<button className="px-2 py-1 rounded-md border">«</button>
						<button className="px-2 py-1 rounded-md border">‹</button>
						<div className="px-3 py-1 rounded-full bg-primary/10">1</div>
						<button className="px-2 py-1 rounded-md border">›</button>
						<button className="px-2 py-1 rounded-md border">»</button>
						<select className="ml-4 border rounded-md px-2 py-1">
							<option>5</option>
							<option>10</option>
						</select>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
