"use client"

import { PsmsModulePage } from "@/core/components/psms-module-page"

export default function Page() {
	const stats = [
		{ title: "Total Assets", value: 16, color: "blue", bgColor: "bg-blue-50", borderColor: "border-l-4 border-blue-500", icon: "📋" },
		{ title: "Active Assets", value: 14, color: "green", bgColor: "bg-green-50", borderColor: "border-l-4 border-green-500", icon: "✓" },
		{ title: "Depreciable", value: 15, color: "orange", bgColor: "bg-orange-50", borderColor: "border-l-4 border-orange-500", icon: "📈" },
		{ title: "Fully Depreciated", value: 0, color: "purple", bgColor: "bg-purple-50", borderColor: "border-l-4 border-purple-500", icon: "📊" },
		{ title: "In Transit", value: 0, color: "teal", bgColor: "bg-cyan-50", borderColor: "border-l-4 border-cyan-500", icon: "🚚" },
		{ title: "Pending Disposal", value: 1, color: "red", bgColor: "bg-red-50", borderColor: "border-l-4 border-red-500", icon: "🗑️" },
	]

	const steps = [
		{ name: "Acquisition", icon: "🛒", color: "bg-blue-500", count: 2, borderColor: "border-blue-200", desc: "Purchase and receive new assets" },
		{ name: "Classification", icon: "🏷️", color: "bg-purple-500", count: 42, borderColor: "border-purple-200", desc: "Categorize and tag assets" },
		{ name: "Depreciation Tracking", icon: "📊", color: "bg-orange-500", count: 15, borderColor: "border-orange-200", desc: "Track asset depreciation" },
		{ name: "Issuance", icon: "✈️", color: "bg-green-500", count: 6, borderColor: "border-green-200", desc: "Issue assets to departments/officers" },
		{ name: "Transfer", icon: "🔄", color: "bg-orange-500", count: 8, borderColor: "border-orange-200", desc: "Transfer assets between locations" },
		{ name: "Return", icon: "↩️", color: "bg-cyan-500", count: 3, borderColor: "border-cyan-200", desc: "Process return of assets" },
		{ name: "Pullout", icon: "↗️", color: "bg-red-500", count: 1, borderColor: "border-red-200", desc: "Temporarily remove assets" },
		{ name: "Disposal", icon: "🗑️", color: "bg-gray-500", count: 1, borderColor: "border-gray-200", desc: "Dispose unserviceable assets" },
	]

	return (
		<PsmsModulePage title="Asset Lifecycle Management" description="Complete workflow from acquisition to disposal">
			<div className="mt-4">
				<div className="rounded-lg border bg-white p-4">
                    

					<div className="grid grid-cols-1 md:grid-cols-6 gap-4 mb-6">
						{stats.map((s) => (
							<div key={s.title} className={`flex items-center justify-between rounded-lg p-4 ${s.bgColor} ${s.borderColor}`}>
								<div>
									<div className="text-sm text-gray-600">{s.title}</div>
									<div className="text-2xl font-bold text-gray-900">{s.value}</div>
								</div>
								<div className="text-2xl opacity-60">{s.icon}</div>
							</div>
						))}
					</div>

					<div className="mb-6">
						<div className="text-sm font-medium mb-4">Asset Lifecycle Flow</div>
						<div className="flex items-center justify-between gap-2 overflow-x-auto">
							{steps.map((s, idx) => (
								<div key={s.name} className="flex items-center flex-shrink-0">
									<div className="text-center">
										<div className={`mx-auto mb-2 h-16 w-16 rounded-full ${s.color} flex items-center justify-center text-white text-2xl`}>{s.icon}</div>
										<div className="text-sm text-gray-600">{s.name}</div>
									</div>
									{idx < steps.length - 1 && (
										<div className="mx-4 text-gray-400">→</div>
									)}
								</div>
							))}
						</div>
					</div>

					<div className="grid grid-cols-1 md:grid-cols-4 gap-4">
						{steps.map((s) => (
							<div key={s.name} className={`rounded-lg border-2 ${s.borderColor} bg-white p-4 relative`}>
								<div className="absolute top-4 right-4 h-6 w-6 rounded-full bg-gray-100 text-xs flex items-center justify-center font-medium">{s.count}</div>
								<div className="flex items-start space-x-3">
									<div className={`h-10 w-10 rounded-lg ${s.color} flex items-center justify-center text-white text-lg flex-shrink-0`}>{s.icon}</div>
									<div className="flex-1 min-w-0">
										<div className="text-sm font-semibold text-gray-900 mb-1">{s.name}</div>
										<div className="text-xs text-gray-500">{s.desc}</div>
									</div>
								</div>
								<div className="mt-4 flex justify-end">
									<div className="text-gray-400">→</div>
								</div>
							</div>
						))}
					</div>

					<div className="mt-6 text-center text-sm text-gray-500">Last updated: Feb 12, 2026, 2:37:56 AM</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
