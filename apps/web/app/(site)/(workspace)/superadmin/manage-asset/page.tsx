"use client"

import { Download } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { PsmsModulePage } from "@/core/components/psms-module-page"
import { Button } from "@/core/components/ui/button"
import { Checkbox } from "@/core/components/ui/checkbox"

type AcceptanceCriteria = string[]

type UserStory = {
	number: number
	title: string
	story: string
	criteria: AcceptanceCriteria
}

const PROPERTY_CUSTODIAN_STORIES: UserStory[] = [
	{
		number: 1,
		title: "Register New Asset",
		story:
			"As a Property Custodian, I want to register a newly acquired asset in the system so that it is properly tracked and accounted for in our inventory.",
		criteria: [
			"Property number is auto-generated following the format: [CATEGORY_CODE]-YYYY-###",
			"Required fields: name, category, acquisition date, acquisition source, purchase cost",
			"System captures: vendor, invoice number, PO number, serial number, barcode, QR code",
			"Asset is assigned to a department and location",
			"Accountable officer is designated",
			"Acquisition source includes: Purchase, Donation, Transfer, Construction",
		],
	},
	{
		number: 2,
		title: "Track Asset Location",
		story:
			"As a Property Custodian, I want to track the current physical location of each asset so that I can quickly locate assets when needed.",
		criteria: [
			"Real-time location updates",
			"Location history tracking",
			"Map view of asset locations (if applicable)",
			"Mobile scanning capability for location verification",
		],
	},
	{
		number: 3,
		title: "Issue Asset to Employee",
		story:
			"As a Property Custodian, I want to issue an asset to an employee so that there is a clear record of who is accountable for the asset.",
		criteria: [
			"Search and select employee from system",
			"Capture issuance date and purpose",
			"Generate Acknowledgement Receipt for Equipment (ARE)",
			"Update asset status to 'Issued'",
			"Send email notification to employee",
			"Require digital signature or acknowledgment",
		],
	},
	{
		number: 4,
		title: "Process Asset Disposal",
		story:
			"As a Property Custodian, I want to process approved disposal requests so that assets are properly removed from inventory following regulations.",
		criteria: [
			"View approved disposal requests",
			"Schedule Committee on Disposal inspection",
			"Document disposal method: sale, donation, destruction",
			"Generate disposal documentation",
			"Update asset records with disposal date and details",
			"Remove from active inventory",
		],
	},
	{
		number: 5,
		title: "Generate Inventory Reports",
		story:
			"As a Property Custodian, I want to generate comprehensive inventory reports so that I can meet regulatory requirements and management reporting needs.",
		criteria: [
			"Report of Waste Materials (RWM)",
			"Property Plant and Equipment Ledger Card (PPELC)",
			"Inventory and Inspection Report (IIR)",
			"Property Acknowledgment Receipt (PAR)",
			"Inventory Custodian Slip (ICS)",
			"Filter by date range, department, category",
			"Export to Excel/PDF",
		],
	},
	{
		number: 6,
		title: "Track Warranty Information",
		story:
			"As a Property Custodian, I want to track warranty information for assets so that we can utilize warranty coverage before expiration.",
		criteria: [
			"Record warranty expiry date during asset registration",
			"Dashboard shows assets with warranties expiring soon",
			"Email notifications before warranty expiration",
			"Link warranty documents and contact information",
			"Track warranty claims and repairs",
		],
	},
	{
		number: 7,
		title: "Asset Classification",
		story:
			"As a Property Custodian, I want to classify assets according to government property classification so that we comply with government accounting and reporting standards.",
		criteria: [
			"Support Philippine government property classification",
			"Categories: Tangible, Intangible, Movable, Immovable",
			"Link to Chart of Accounts codes",
			"Generate classification reports",
			"Support custom classification schemes",
		],
	},
]

const SYSTEM_ADMIN_STORIES: UserStory[] = [
	{
		number: 8,
		title: "Bulk Import Assets",
		story:
			"As a System Administrator, I want to import multiple assets from an Excel/CSV file so that I can efficiently migrate existing asset records into the system.",
		criteria: [
			"Support CSV/Excel file formats",
			"Validate data before import",
			"Display import preview with error highlighting",
			"Generate import summary report",
			"Rollback capability if import fails",
		],
	},
	{
		number: 9,
		title: "Generate Asset QR Codes",
		story:
			"As a System Administrator, I want to generate and print QR code labels for assets so that assets can be easily identified and scanned for inventory verification.",
		criteria: [
			"QR code contains asset property number and basic details",
			"Support batch printing for multiple assets",
			"Customizable label size and format",
			"QR code links to asset detail page when scanned",
		],
	},
	{
		number: 10,
		title: "Role-Based Access Control",
		story:
			"As a System Administrator, I want to assign roles and permissions to users so that users only have access to functions appropriate for their position.",
		criteria: [
			"Predefined roles: Admin, Property Custodian, Department Head, Employee, Auditor",
			"Granular permissions for each module",
			"Department-based data access restrictions",
			"Audit log of permission changes",
		],
	},
	{
		number: 11,
		title: "User Activity Monitoring",
		story:
			"As a System Administrator, I want to monitor user activities in the system so that I can ensure security and proper usage.",
		criteria: [
			"Log all user logins and logouts",
			"Track user actions (create, read, update, delete)",
			"Generate user activity reports",
			"Alert on suspicious activities",
			"Export logs for security audit",
		],
	},
	{
		number: 12,
		title: "Manage Asset Categories",
		story:
			"As a System Administrator, I want to create and manage asset categories so that assets can be properly classified and organized.",
		criteria: [
			"Create, update, delete categories",
			"Define category codes and descriptions",
			"Hierarchical category structure (parent-child)",
			"Associate depreciation rules with categories",
			"Assign categories to specific departments",
		],
	},
]

const EMPLOYEE_STORIES: UserStory[] = [
	{
		number: 13,
		title: "View Asset Details",
		story:
			"As an Employee, I want to view complete information about an asset so that I can understand its specifications, location, and history.",
		criteria: [
			"Display all asset properties (name, category, model, serial number, etc.)",
			"Show current location and department assignment",
			"Display accountable officer information",
			"Show acquisition details and warranty information",
			"View depreciation and current book value",
			"Access audit trail of all asset transactions",
		],
	},
	{
		number: 14,
		title: "Return Asset",
		story:
			"As an Employee, I want to return an asset I no longer need so that it can be reallocated to others who need it.",
		criteria: [
			"Submit return request with reason",
			"Department head approval required",
			"Physical inspection by Property Custodian",
			"Update asset condition assessment",
			"Clear accountability from returning employee",
			"Update asset status to 'Available'",
		],
	},
	{
		number: 15,
		title: "Mobile Asset Lookup",
		story:
			"As an Employee, I want to look up asset information on my mobile device so that I can access asset details while away from my desk.",
		criteria: [
			"Search assets by various criteria",
			"View asset details and history",
			"Request asset transfer or return",
			"Report asset issues",
			"Responsive design for all screen sizes",
		],
	},
]

const DEPARTMENT_HEAD_STORIES: UserStory[] = [
	{
		number: 16,
		title: "Search and Filter Assets",
		story:
			"As a Department Head, I want to search and filter assets by various criteria so that I can quickly find specific assets or groups of assets.",
		criteria: [
			"Search by: property number, name, serial number, barcode",
			"Filter by: category, department, location, status, condition",
			"Filter by date range (acquisition date)",
			"Save frequently used filters",
			"Export search results to Excel/PDF",
		],
	},
	{
		number: 17,
		title: "Transfer Asset Between Departments",
		story:
			"As a Department Head, I want to request transfer of an asset to another department so that resources can be optimally distributed across the organization.",
		criteria: [
			"Create transfer request with justification",
			"Requires approval from both sending and receiving departments",
			"Property Custodian verifies transfer",
			"Update asset department and location",
			"Generate transfer documentation (ICS/PAR transfer)",
			"Record transfer in audit trail",
		],
	},
	{
		number: 18,
		title: "Request Asset Disposal",
		story:
			"As a Department Head, I want to request disposal of obsolete or unserviceable assets so that we can clear space and maintain accurate inventory records.",
		criteria: [
			"Specify disposal reason: obsolete, damaged beyond repair, lost",
			"Upload supporting documents (inspection report, photos)",
			"Requires approval from Property Custodian and higher management",
			"Comply with government disposal procedures (if applicable)",
			"Update asset status to 'For Disposal' or 'Disposed'",
		],
	},
]

const INVENTORY_STORIES: UserStory[] = [
	{
		number: 19,
		title: "Scan Asset QR Code",
		story:
			"As an Inventory Clerk, I want to scan an asset's QR code using my mobile device so that I can quickly access asset information and update its status.",
		criteria: [
			"Mobile-responsive QR scanner interface",
			"Display asset details after successful scan",
			"Quick action buttons: Update Location, Report Issue, Transfer",
			"Works offline with sync capability",
		],
	},
	{
		number: 20,
		title: "Conduct Physical Inventory",
		story:
			"As an Inventory Team Member, I want to conduct physical inventory verification so that we can ensure all assets are accounted for and records are accurate.",
		criteria: [
			"Create inventory schedule by department/location",
			"Generate inventory checklist",
			"Mobile app for scanning and verification",
			"Mark assets as: Found, Missing, Damaged",
			"Capture photos and notes during inventory",
			"Generate variance report",
		],
	},
	{
		number: 21,
		title: "Mobile Asset Scanning",
		story:
			"As an Inventory Clerk, I want to use a mobile app to scan and verify assets so that I can conduct inventory efficiently in the field.",
		criteria: [
			"QR code/barcode scanner",
			"Offline capability with sync",
			"Quick asset lookup",
			"Update asset location and status",
			"Add photos and notes",
			"GPS location tagging",
		],
	},
]

const FINANCE_STORIES: UserStory[] = [
	{
		number: 22,
		title: "Automatic Depreciation Calculation",
		story:
			"As a Finance Officer, I want to automatically calculate asset depreciation so that financial reports reflect accurate asset values.",
		criteria: [
			"Support multiple depreciation methods: Straight-line, declining balance",
			"Calculate based on acquisition cost, useful life, and salvage value",
			"Monthly/annual depreciation runs",
			"Generate depreciation schedule",
			"Update book value in asset records",
			"Export depreciation report for accounting",
		],
	},
	{
		number: 23,
		title: "View Depreciation Summary",
		story:
			"As a Finance Officer, I want to view depreciation summaries and reports so that I can analyze asset value trends and prepare financial statements.",
		criteria: [
			"Asset-level depreciation details",
			"Category-wise depreciation summary",
			"Department-wise depreciation summary",
			"Year-to-date and life-to-date depreciation",
			"Graphical visualization of asset value trends",
			"Export to Excel/PDF",
		],
	},
	{
		number: 24,
		title: "Asset Valuation Report",
		story:
			"As a Finance Officer, I want to generate asset valuation reports so that I can determine total asset value for financial statements.",
		criteria: [
			"Summary by category with acquisition cost and book value",
			"Include accumulated depreciation",
			"Filter by date to see valuation at specific point in time",
			"Compare year-over-year changes",
			"Export for integration with accounting system",
		],
	},
]

const MAINTENANCE_STORIES: UserStory[] = [
	{
		number: 25,
		title: "Pull-out Asset for Repair",
		story:
			"As a Maintenance Personnel, I want to pull out an asset for repair or maintenance so that it can be serviced and returned to working condition.",
		criteria: [
			"Create pull-out request with issue description",
			"Approval from accountable officer",
			"Record pull-out date and expected return date",
			"Update asset status to 'Under Repair'",
			"Track repair vendor and cost",
			"Notify accountable officer when repair is complete",
		],
	},
	{
		number: 26,
		title: "Schedule Preventive Maintenance",
		story:
			"As a Maintenance Supervisor, I want to schedule preventive maintenance for assets so that assets remain in good working condition and have longer useful life.",
		criteria: [
			"Define maintenance schedule by asset type",
			"Set recurring maintenance tasks",
			"Send notifications to maintenance personnel",
			"Track maintenance history",
			"Record maintenance costs",
			"Update asset condition after maintenance",
		],
	},
]

const AUDITOR_STORIES: UserStory[] = [
	{
		number: 27,
		title: "Asset Audit Trail",
		story:
			"As an Auditor, I want to view complete audit trail of all asset transactions so that I can verify compliance and accountability.",
		criteria: [
			"Record all asset transactions: create, update, transfer, disposal",
			"Capture: user, timestamp, action, changes made",
			"Filter audit logs by asset, user, date range, action type",
			"Export audit trail report",
			"Immutable audit records",
		],
	},
]

const MANAGEMENT_STORIES: UserStory[] = [
	{
		number: 28,
		title: "Asset Dashboard",
		story:
			"As a Management, I want to view a dashboard with key asset metrics so that I can quickly understand the overall state of organizational assets.",
		criteria: [
			"Total asset count and value",
			"Assets by category, status, condition",
			"Recent acquisitions and disposals",
			"Assets nearing warranty expiry",
			"Depreciation trends",
			"Department-wise asset distribution",
			"Interactive charts and graphs",
		],
	},
	{
		number: 29,
		title: "Generate PPMP Report",
		story:
			"As a Budget Officer, I want to generate Project Procurement Management Plan (PPMP) reports so that I can plan for future asset acquisitions and budget allocation.",
		criteria: [
			"Identify asset replacement needs based on useful life",
			"Estimate replacement costs",
			"Group by category and quarter",
			"Include justification and specifications",
			"Export for budget submission",
		],
	},
]

const SYSTEM_INTEGRATION_STORIES: UserStory[] = [
	{
		number: 30,
		title: "Automated Notifications",
		story:
			"As a System User, I want to receive automated notifications for important events so that I can take timely action on pending tasks.",
		criteria: [
			"Email notifications for: asset transfers, approvals needed, warranty expiration",
			"In-app notifications dashboard",
			"Customizable notification preferences",
			"Notification history log",
		],
	},
	{
		number: 31,
		title: "Approval Workflow Notifications",
		story:
			"As an Approver, I want to receive notifications when my approval is required so that I can promptly review and approve requests.",
		criteria: [
			"Notification for: transfer requests, disposal requests, issuance requests",
			"Direct link to approval page",
			"Reminder notifications for pending approvals",
			"Escalation to higher authority if not approved within timeframe",
		],
	},
	{
		number: 32,
		title: "Export Data",
		story:
			"As a Data Analyst, I want to export asset data in various formats so that I can perform advanced analysis or integrate with other systems.",
		criteria: [
			"Export to: Excel, CSV, PDF",
			"Include all asset fields or selected fields",
			"Apply current filters to export",
			"Schedule automated exports",
		],
	},
	{
		number: 33,
		title: "API Integration",
		story:
			"As a System Integrator, I want to integrate the asset management system with other enterprise systems so that data flows seamlessly between systems.",
		criteria: [
			"RESTful API for asset CRUD operations",
			"API authentication and authorization",
			"Rate limiting and error handling",
			"API documentation",
			"Webhook support for real-time updates",
		],
	},
]

const ROLE_SECTIONS = [
	{
		id: "property-custodian",
		title: "Property Custodian Role",
		stories: PROPERTY_CUSTODIAN_STORIES,
	},
	{ id: "system-admin", title: "System Administrator Role", stories: SYSTEM_ADMIN_STORIES },
	{ id: "employee", title: "Employee Role", stories: EMPLOYEE_STORIES },
	{ id: "department-head", title: "Department Head Role", stories: DEPARTMENT_HEAD_STORIES },
	{ id: "inventory", title: "Inventory Team Role", stories: INVENTORY_STORIES },
	{ id: "finance", title: "Finance Officer Role", stories: FINANCE_STORIES },
	{ id: "maintenance", title: "Maintenance Personnel Role", stories: MAINTENANCE_STORIES },
	{ id: "auditor", title: "Auditor Role", stories: AUDITOR_STORIES },
	{ id: "management", title: "Management & Budget Role", stories: MANAGEMENT_STORIES },
	{
		id: "system-integration",
		title: "System Integration & Notifications",
		stories: SYSTEM_INTEGRATION_STORIES,
	},
]

export default function Page() {
	return (
		<PsmsModulePage title="" description="">
			<div className="bg-background space-y-8 rounded-lg border p-6">
				{/* Header */}
				<div className="flex items-start justify-between border-b pb-4">
					<div className="flex items-start gap-3">
						<Checkbox className="mt-1" />
						<div>
							<h1 className="text-xl font-semibold">Asset Management User Stories</h1>
							<p className="text-muted-foreground mt-1 text-sm">
								This feature supports complete asset lifecycle management from acquisition to
								disposal across all user roles with comprehensive acceptance criteria.
							</p>
						</div>
					</div>
					<Button variant="outline" size="sm">
						<HugeiconsIcon icon={Download} className="mr-2 h-4 w-4" />
						Download PDF
					</Button>
				</div>

				{/* Role Sections */}
				<div className="space-y-10">
					{ROLE_SECTIONS.map(section => (
						<div key={section.id} className="space-y-6">
							<h2 className="border-b pb-2 text-lg font-semibold">{section.title}</h2>

							{section.stories.map(story => (
								<div key={`${section.id}-${story.number}`} className="space-y-3">
									<div>
										<h3 className="font-semibold">
											{story.number}. {story.title}
										</h3>
										<p className="mt-1 text-sm leading-relaxed">{story.story}</p>
									</div>

									<div className="ml-4">
										<ul className="space-y-1.5">
											{story.criteria.map((criterion, idx) => (
												<li key={idx} className="flex items-start gap-2 text-sm">
													<span className="text-muted-foreground mt-1">•</span>
													<span className="flex-1">{criterion}</span>
												</li>
											))}
										</ul>
									</div>
								</div>
							))}
						</div>
					))}
				</div>

				{/* Summary Section */}
				<div className="space-y-4 border-t pt-6">
					<h2 className="text-lg font-semibold">Epic Summary</h2>
					<div className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
						<div className="space-y-2">
							<div className="flex justify-between">
								<span className="text-muted-foreground">Property Custodian:</span>
								<span className="font-medium">1 to 7</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">System Administrator:</span>
								<span className="font-medium">8 to 12</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Employee:</span>
								<span className="font-medium">13 to 15</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Department Head:</span>
								<span className="font-medium">16 to 18</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Inventory Team:</span>
								<span className="font-medium">19 to 21</span>
							</div>
						</div>
						<div className="space-y-2">
							<div className="flex justify-between">
								<span className="text-muted-foreground">Finance Officer:</span>
								<span className="font-medium">22 to 24</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Maintenance Personnel:</span>
								<span className="font-medium">25 to 26</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Auditor:</span>
								<span className="font-medium">27</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">Management & Budget:</span>
								<span className="font-medium">28 to 29</span>
							</div>
							<div className="flex justify-between">
								<span className="text-muted-foreground">System Integration:</span>
								<span className="font-medium">30 to 33</span>
							</div>
						</div>
					</div>
					<div className="border-t pt-4">
						<div className="flex gap-6 text-sm">
							<div>
								<span className="text-muted-foreground">Total User Stories:</span>
								<span className="ml-2 font-semibold">33</span>
							</div>
							<div>
								<span className="text-muted-foreground">Target Roles:</span>
								<span className="ml-2 font-semibold">10</span>
							</div>
						</div>
					</div>
				</div>
			</div>
		</PsmsModulePage>
	)
}
