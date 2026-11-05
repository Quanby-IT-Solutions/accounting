import type { CompanyDashboardViewProps } from "@/features/dashboard/components/company-dashboard-view"

/** Fictional records for the public product preview; no company data is fetched. */
export const dashboardPreviewData: CompanyDashboardViewProps["data"] = {
	companyId: null,
	totalSales: 342720,
	outstandingBalance: 76160,
	activeClients: 24,
	newClients: 3,
	clientsWithBalance: 5,
	hasTemplate: true,
	setupCompleted: 5,
	chart: [
		{ month: "Jun 2026", sales: 33120, collections: 28800 },
		{ month: "Jul 2026", sales: 41280, collections: 36000 },
		{ month: "Aug 2026", sales: 49280, collections: 41280 },
		{ month: "Sep 2026", sales: 56000, collections: 46800 },
		{ month: "Oct 2026", sales: 67200, collections: 53760 },
		{ month: "Nov 2026", sales: 95840, collections: 59920 },
	],
	recentSales: [
		{
			id: 3,
			invoice: "DEMO-2026-003",
			customer: "Sample Office Supplies",
			amount: 35840,
			balance: 0,
			status: "paid",
		},
		{
			id: 2,
			invoice: "DEMO-2026-002",
			customer: "Sample Retail Company",
			amount: 22400,
			balance: 0,
			status: "paid",
		},
		{
			id: 1,
			invoice: "DEMO-2026-001",
			customer: "Sample Trading Company",
			amount: 19040,
			balance: 19040,
			status: "posted",
		},
	],
	outstandingInvoices: [
		{
			id: 1,
			invoice: "DEMO-2026-001",
			customer: "Sample Trading Company",
			amount: 19040,
			balance: 19040,
			status: "posted",
		},
		{
			id: 4,
			invoice: "DEMO-2026-004",
			customer: "Sample Services Company",
			amount: 28000,
			balance: 28000,
			status: "posted",
		},
		{
			id: 5,
			invoice: "DEMO-2026-005",
			customer: "Sample Distribution Company",
			amount: 29120,
			balance: 29120,
			status: "posted",
		},
	],
	generatedAt: "2026-10-26T04:00:00.000Z",
}

export const dashboardPreviewToday = new Date(2026, 10, 4, 9)
