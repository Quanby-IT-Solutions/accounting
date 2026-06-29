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

const SUPERADMIN_STORIES: UserStory[] = [
	{
		number: 1,
		title: "Manage User Roles and Permissions",
		story:
			"As a Super Admin, I want to manage user roles and permissions so that I can control access to system functionalities.",
		criteria: [
			"Super Admin can create, edit, and delete user roles.",
			"Super Admin can assign and modify permissions for each role.",
			"Permission changes are applied in real-time.",
			"System logs all role and permission modifications.",
			"Super Admin can view a complete audit trail of permission changes.",
		],
	},
	{
		number: 2,
		title: "Create, Edit, and Delete Users",
		story:
			"As a Superadmin, I want to create, edit, and delete users so that I can manage access to the system.",
		criteria: [
			"Super Admin can add new users with required information (name, email, role, department).",
			"Super Admin can edit user details and update their roles.",
			"Super Admin can deactivate or delete user accounts.",
			"User actions are validated before saving.",
			"System sends email notifications to new users with login credentials.",
		],
	},
	{
		number: 3,
		title: "View and Update Inventory Items",
		story:
			"As a Superadmin, I want to view and update inventory items so that inventory stays accurate and up-to-date.",
		criteria: [
			"Super Admin can search and filter inventory items.",
			"Super Admin can view detailed item information including stock levels.",
			"Super Admin can edit item details and quantities.",
			"Changes trigger automatic stock level notifications.",
			"System maintains version history of inventory changes.",
		],
	},
	{
		number: 4,
		title: "Manage Special Receiving Processes",
		story:
			"As a Superadmin, I want to manage special receiving processes so that non-standard shipments are properly handled.",
		criteria: [
			"Super Admin can create custom receiving workflows.",
			"Super Admin can assign special receiving to specific users or teams.",
			"System supports documentation upload for special shipments.",
			"Notifications are sent to relevant stakeholders.",
			"Special receiving items are tracked separately in the system.",
		],
	},
	{
		number: 5,
		title: "Manage Supply Stocking",
		story:
			"As a Superadmin, I want to manage supply stocking so that supply levels are maintained efficiently.",
		criteria: [
			"Super Admin can set minimum and maximum stock levels.",
			"System generates automatic reorder alerts.",
			"Super Admin can approve or reject stocking requests.",
			"Stocking actions are logged with timestamps and user details.",
			"Dashboard displays current stock status across all warehouses.",
		],
	},
	{
		number: 6,
		title: "View and Maintain Supplier Directory",
		story:
			"As a Superadmin, I want to view and maintain a directory of suppliers so that I can quickly access supplier information when needed.",
		criteria: [
			"Super Admin can add, edit, and remove suppliers.",
			"Supplier profiles include contact details, products, and rating.",
			"Search and filter capabilities for finding suppliers.",
			"System tracks supplier performance metrics.",
			"Integration with procurement processes for easy selection.",
		],
	},
	{
		number: 7,
		title: "Configure and Manage Warehouse Locations",
		story:
			"As a Superadmin, I want to configure and manage warehouse locations so that inventory can be organized and tracked efficiently.",
		criteria: [
			"Super Admin can create and configure warehouse locations.",
			"Each warehouse can have multiple storage zones and bins.",
			"System supports hierarchical organization (warehouse > zone > bin).",
			"Transfer of items between locations is tracked.",
			"Location capacity and utilization can be monitored.",
		],
	},
	{
		number: 8,
		title: "Monitor Warehouse Stock Levels",
		story:
			"As a Superadmin, I want to monitor warehouse stock levels so that I can ensure availability and prevent stockouts.",
		criteria: [
			"Real-time dashboard shows stock levels per warehouse.",
			"Alerts triggered for low stock or excess inventory.",
			"Super Admin can view historical stock trends.",
			"Reports can be generated for specific time periods.",
			"Stock forecasting tools are available.",
		],
	},
	{
		number: 9,
		title: "Add, Edit, and Delete Assets",
		story:
			"As a Superadmin, I want to add, edit, and delete assets so that property records are kept up to date.",
		criteria: [
			"Super Admin can register new assets with complete details.",
			"Asset information can be updated including location and status.",
			"Assets can be tagged with QR codes or barcodes.",
			"Deletion requires confirmation and creates audit record.",
			"System maintains complete asset lifecycle history.",
		],
	},
]

const ENDUSER_STORIES: UserStory[] = [
	{
		number: 1,
		title: "Submit Supply Request Online",
		story:
			"As an End User, I want to submit a supply request online so that I can request the items I need conveniently.",
		criteria: [
			"User can search and select items from inventory catalog.",
			"Request form captures quantity, justification, and delivery details.",
			"System validates item availability before submission.",
			"Confirmation message displayed after successful submission.",
			"Request is routed to appropriate approver based on department.",
		],
	},
	{
		number: 2,
		title: "Track Supply Request Status",
		story:
			"As an End User, I want to track the status of my supply request so that I am informed about approvals, processing, and delivery updates.",
		criteria: [
			"User can view all submitted requests with current status.",
			"Status includes: Pending, Approved, Processing, In Transit, Delivered.",
			"Timeline view shows request progression.",
			"User can filter requests by date, status, or item.",
			"Estimated delivery date is displayed when available.",
		],
	},
	{
		number: 3,
		title: "Receive Request Status Notifications",
		story:
			"As an End User, I want to receive notifications on my request status so that I am aware of any approvals, rejections, or required actions.",
		criteria: [
			"Email notifications sent for status changes.",
			"In-app notifications appear in real-time.",
			"Notifications include relevant details and next steps.",
			"User can configure notification preferences.",
			"Rejection reasons are clearly communicated.",
		],
	},
	{
		number: 4,
		title: "View and Monitor Inventory Availability",
		story:
			"As an End User, I want to view and monitor inventory availability so that I can check if the items I need are in stock before making a request.",
		criteria: [
			"Public inventory catalog shows available items.",
			"Stock levels displayed with visual indicators (in stock, low stock, out of stock).",
			"Users can search and filter items by category or name.",
			"Item details include specifications and images.",
			"Expected restock dates shown for out-of-stock items.",
		],
	},
	{
		number: 5,
		title: "Send RFQ to Suppliers",
		story:
			"As an End User, I want to send a Request for Quotation (RFQ) directly to suppliers from the system so that I can get pricing and availability information quickly.",
		criteria: [
			"User can select suppliers from directory for RFQ.",
			"RFQ form includes item specifications and required quantity.",
			"System tracks sent RFQs and responses.",
			"Supplier responses are captured in the system.",
			"Comparison view available for multiple supplier quotes.",
		],
	},
]

const SUPPLY_STORIES: UserStory[] = [
	{
		number: 1,
		title: "Create and Send Delivery Receipt",
		story:
			"As a Supply Role user, I want to create a Delivery Receipt and send it to the Inspection and Acceptance team so that they can verify the delivered items.",
		criteria: [
			"Delivery receipt form captures all required information.",
			"Receipt can be linked to purchase order.",
			"Supporting documents can be attached.",
			"System automatically notifies Inspection team upon submission.",
			"Delivery receipt status is trackable.",
		],
	},
	{
		number: 2,
		title: "Stock Items and Choose Warehouse",
		story:
			"As a Supply Role user, I want to stock items into the inventory and choose which warehouse to place them in so that the inventory stays organized.",
		criteria: [
			"User can select target warehouse and specific location.",
			"Barcode/QR scanning supported for item identification.",
			"Quantity verification before stocking confirmation.",
			"System updates stock levels in real-time.",
			"Stocking action creates inventory transaction record.",
		],
	},
	{
		number: 3,
		title: "Record Donated Items",
		story:
			"As a Supply Role user, I want to record donated items in the inventory so that all available supplies are properly documented.",
		criteria: [
			"Donation entry form captures donor information and item details.",
			"Items categorized separately as 'Donated' in the system.",
			"Acknowledgement receipt can be generated for donor.",
			"Donated items tracked separately in reports.",
			"Donor information maintained for recognition purposes.",
		],
	},
	{
		number: 4,
		title: "Manage Supply Requests",
		story:
			"As a Supply Role user, I want to view, approve, return, issue, deliver, and delete supply requests so that I can manage supply operations efficiently.",
		criteria: [
			"Dashboard shows all pending requests with filtering options.",
			"Approval/rejection includes comment field for justification.",
			"Issue process generates picking list for warehouse staff.",
			"Delivery tracking updates request status automatically.",
			"Deletion requires approval and creates audit log.",
		],
	},
	{
		number: 5,
		title: "Manage Delivery Tracking",
		story:
			"As a Supply Role user, I want to view delivery tracking, cancel deliveries, return items to inventory, and delete delivery records so that deliveries stay accurate and manageable.",
		criteria: [
			"Delivery tracking shows real-time location and status.",
			"Cancellation requires reason and sends notifications.",
			"Returns process updates inventory automatically.",
			"Delivery issues can be reported and escalated.",
			"Complete delivery history maintained for reference.",
		],
	},
	{
		number: 6,
		title: "Manage Inventory",
		story:
			"As a Supply Role user, I want to manage inventory, including viewing, editing, and deleting products and stock levels per item so that inventory data remains current.",
		criteria: [
			"Comprehensive inventory view with search and filters.",
			"Bulk editing capabilities for efficient updates.",
			"Stock adjustments require justification and approval.",
			"Low stock alerts can be configured per item.",
			"Inventory audit reports can be generated on demand.",
		],
	},
	{
		number: 7,
		title: "Manage Warehouses and Stock Transfer",
		story:
			"As a Supply Role user, I want to manage warehouses, transfer stock between warehouses, and monitor stock levels to ensure proper storage and distribution.",
		criteria: [
			"Inter-warehouse transfer creates automatic transaction records.",
			"Transfer requests can require approval based on quantity.",
			"Stock levels updated in both source and destination warehouses.",
			"Transfer tracking shows in-transit items.",
			"Reports available for warehouse performance metrics.",
		],
	},
	{
		number: 8,
		title: "Manage Assets and Property Records",
		story:
			"As a Supply Role user, I want to manage assets and property records so that all company-owned items are properly tracked.",
		criteria: [
			"Asset registration includes all required fields.",
			"Asset lifecycle events (acquisition, transfer, disposal) are tracked.",
			"Asset assignment to employees/departments is recorded.",
			"Maintenance schedules can be set for assets.",
			"Asset depreciation calculated automatically.",
		],
	},
	{
		number: 9,
		title: "Generate Reports",
		story:
			"As a Supply Role user, I want to generate reports so that I can provide summaries of inventory, supply activities, and deliveries for management review.",
		criteria: [
			"Multiple report templates available (inventory, deliveries, requests).",
			"Reports can be filtered by date range, warehouse, or category.",
			"Export options include PDF, Excel, and CSV formats.",
			"Scheduled reports can be auto-generated and emailed.",
			"Custom reports can be created with drag-and-drop builder.",
		],
	},
]

const INSPECTION_STORIES: UserStory[] = [
	{
		number: 1,
		title: "Verify Delivered Supplies",
		story:
			"As an Inspection and Acceptance officer, I want to verify the quality and quantity of delivered supplies so that only compliant items are accepted.",
		criteria: [
			"Inspection form includes quality checklist and quantity verification.",
			"Photos can be attached to document condition.",
			"Comparison with purchase order specifications.",
			"Sampling options for large quantity deliveries.",
			"Inspection results recorded with inspector signature.",
		],
	},
	{
		number: 2,
		title: "Document Discrepancies",
		story:
			"As an Inspection and Acceptance officer, I want to document any discrepancies or rejected items so that corrective actions can be taken.",
		criteria: [
			"Discrepancy report captures detailed description and evidence.",
			"Automatic notification sent to supplier and procurement.",
			"Rejected items tracked separately with disposition options.",
			"Follow-up actions can be assigned and tracked.",
			"Resolution timeline monitored with escalation alerts.",
		],
	},
	{
		number: 3,
		title: "Approve Accepted Items",
		story:
			"As an Inspection and Acceptance officer, I want to approve accepted items in the system so that they can be recorded in inventory.",
		criteria: [
			"Approval triggers automatic inventory update.",
			"Acceptance certificate can be generated.",
			"Payment processing can be initiated upon approval.",
			"Supplier performance rating updated based on acceptance.",
			"Complete inspection record maintained for audit purposes.",
		],
	},
]

const SUPPLIER_STORIES: UserStory[] = [
	{
		number: 1,
		title: "Receive Canvas Notifications",
		story:
			"As a Supplier, I want to receive notifications about approved canvases so that I can prepare and deliver the requested items.",
		criteria: [
			"Email notifications sent immediately upon canvas approval.",
			"Notification includes order details and delivery requirements.",
			"Portal access provided to view complete canvas information.",
			"Acknowledgement required within specified timeframe.",
			"Delivery schedule coordination tools available.",
		],
	},
	{
		number: 2,
		title: "View and Respond to RFQ",
		story:
			"As a Supplier, I want to view and respond to Requests for Quotation (RFQ) so that I can engage with procurement opportunities.",
		criteria: [
			"Supplier portal displays all open RFQs.",
			"RFQ details include specifications and submission deadline.",
			"Quote submission form captures pricing and delivery terms.",
			"Supporting documents can be attached to quote.",
			"Submission confirmation and tracking provided.",
		],
	},
	{
		number: 3,
		title: "Manage Inventory",
		story:
			"As a Supplier, I want to manage inventory so that I can update stock levels, ensure product availability, and track my supplied items.",
		criteria: [
			"Supplier can update their product catalog.",
			"Stock availability can be updated in real-time.",
			"Historical supply data available for analysis.",
			"Performance metrics displayed (delivery time, acceptance rate).",
			"Integration with supplier's own inventory system supported.",
		],
	},
]

const ROLE_SECTIONS = [
	{ id: "superadmin", title: "Super Admin Role", stories: SUPERADMIN_STORIES },
	{ id: "enduser", title: "End User Role", stories: ENDUSER_STORIES },
	{ id: "supply", title: "Supply Unit Role", stories: SUPPLY_STORIES },
	{ id: "inspection", title: "Inspection and Acceptance Role", stories: INSPECTION_STORIES },
	{ id: "supplier", title: "Supplier Role", stories: SUPPLIER_STORIES },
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
							<h1 className="text-xl font-semibold">Task Management User Stories</h1>
							<p className="text-muted-foreground mt-1 text-sm">
								This feature supports full task management lifecycle across all user roles with
								acceptance criteria.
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
			</div>
		</PsmsModulePage>
	)
}
