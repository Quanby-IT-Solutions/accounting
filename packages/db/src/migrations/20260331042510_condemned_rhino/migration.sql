CREATE TYPE "item_category" AS ENUM('Supplies', 'Semi-Expendable', 'PPE');--> statement-breakpoint
CREATE TYPE "user_role" AS ENUM('superadmin', 'accounting', 'supply', 'inspection', 'enduser');--> statement-breakpoint
CREATE TYPE "user_type" AS ENUM('SuperAdmin', 'Admin', 'User', 'Head');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" text,
	"account_id" text,
	"provider_id" text,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp,
	"refresh_token_expires_at" timestamp,
	"scope" text,
	"password" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_pkey" PRIMARY KEY("provider_id","account_id")
);
--> statement-breakpoint
CREATE TABLE "approval_workflow_steps" (
	"id" serial PRIMARY KEY,
	"workflow_id" integer NOT NULL,
	"sequence_no" integer NOT NULL,
	"approver_role" "user_role",
	"approver_user_id" text,
	"min_approvals_required" integer DEFAULT 1 NOT NULL,
	"is_required" boolean DEFAULT true NOT NULL,
	"can_return" boolean DEFAULT true NOT NULL,
	"can_reject" boolean DEFAULT true NOT NULL,
	"sla_hours" integer,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approval_workflows" (
	"id" serial PRIMARY KEY,
	"document_type" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "buildings" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"address" text,
	"numberOfFloors" integer,
	"dateConstructed" timestamp
);
--> statement-breakpoint
CREATE TABLE "compile_reports" (
	"id" serial PRIMARY KEY,
	"compile_no" text NOT NULL UNIQUE,
	"period" text NOT NULL,
	"fund_cluster" text NOT NULL,
	"package_name" text NOT NULL,
	"required_reports_approved" integer DEFAULT 0 NOT NULL,
	"package_readiness" text DEFAULT 'Draft' NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"dept_code" text
);
--> statement-breakpoint
CREATE TABLE "document_approval_steps" (
	"id" serial PRIMARY KEY,
	"document_approval_id" integer NOT NULL,
	"sequence_no" integer NOT NULL,
	"approver_role" "user_role",
	"approver_user_id" text,
	"status" text DEFAULT 'Pending' NOT NULL,
	"action_at" timestamp,
	"action_remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "document_approvals" (
	"id" serial PRIMARY KEY,
	"document_type" text NOT NULL,
	"document_no" text NOT NULL,
	"document_pk" text NOT NULL,
	"workflow_id" integer,
	"current_sequence_no" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"submitted_by_id" text,
	"submitted_at" timestamp,
	"final_approved_by_id" text,
	"final_approved_at" timestamp,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gam_activity_logs" (
	"id" serial PRIMARY KEY,
	"module_key" text NOT NULL,
	"collection_key" text NOT NULL,
	"action" text NOT NULL,
	"description" text,
	"actor_id" text,
	"metadata" jsonb DEFAULT '{}' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gam_field_registry" (
	"id" serial PRIMARY KEY,
	"module_key" text NOT NULL,
	"section_key" text NOT NULL,
	"field_key" text NOT NULL,
	"label" text NOT NULL,
	"data_type" text NOT NULL,
	"required" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gam_page_collections" (
	"module_key" text,
	"collection_key" text,
	"payload" jsonb DEFAULT '[]' NOT NULL,
	"updated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "gam_page_collections_pkey" PRIMARY KEY("module_key","collection_key")
);
--> statement-breakpoint
CREATE TABLE "iirup_report_items" (
	"id" serial PRIMARY KEY,
	"iirup_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"inventory" text,
	"date_acquired" timestamp,
	"particulars_articles" text,
	"property_no" text,
	"qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"accumulated_depreciation" numeric(16,2) DEFAULT '0' NOT NULL,
	"carrying_amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "iirup_reports" (
	"id" serial PRIMARY KEY,
	"iirup_no" text NOT NULL UNIQUE,
	"as_at" timestamp,
	"entity_name" text,
	"fund_cluster" text,
	"name_of_accountable_officer" text,
	"designation" text,
	"station" text,
	"disposal" text,
	"sale" text,
	"transfer" text,
	"destruction" text,
	"others_specify" text,
	"total" numeric(16,2) DEFAULT '0' NOT NULL,
	"appraised_value" numeric(16,2) DEFAULT '0' NOT NULL,
	"record_of_sales_or_no" text,
	"record_of_sales_amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"accountable_officer_signatory" text,
	"authorized_official_signatory" text,
	"accountable_officer_designation_footer" text,
	"authorized_official_designation" text,
	"inspection_officer_signatory" text,
	"witness_signatory" text,
	"witness_disposition_day" text,
	"witness_disposition_month" text,
	"property_no" text NOT NULL,
	"description" text NOT NULL,
	"condition" text NOT NULL,
	"recommended_disposition" text NOT NULL,
	"inspection_date" timestamp,
	"committee_lead" text NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"approved_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "iirusp_report_items" (
	"id" serial PRIMARY KEY,
	"iirusp_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"inventory" text,
	"date_acquired" timestamp,
	"particulars_articles" text,
	"property_no" text,
	"qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"accumulated_depreciation" numeric(16,2) DEFAULT '0' NOT NULL,
	"accumulated_impairment_losses" numeric(16,2) DEFAULT '0' NOT NULL,
	"carrying_amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "iirusp_reports" (
	"id" serial PRIMARY KEY,
	"iirusp_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"name_of_accountable_officer" text,
	"designation" text,
	"station" text,
	"fund_cluster" text,
	"disposal" text,
	"sale" text,
	"transfer" text,
	"destruction" text,
	"others" text,
	"total" numeric(16,2) DEFAULT '0' NOT NULL,
	"appraised_value" numeric(16,2) DEFAULT '0' NOT NULL,
	"record_of_sales_or_no" text,
	"record_of_sales_amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"property_no" text NOT NULL,
	"description" text NOT NULL,
	"condition" text NOT NULL,
	"recommended_disposition" text NOT NULL,
	"inspection_date" timestamp,
	"committee_lead" text NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"approved_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inspection_and_acceptance_report_items" (
	"id" serial PRIMARY KEY,
	"inspection_and_acceptance_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"item_id" integer,
	"stock_no" text,
	"description" text NOT NULL,
	"unit" text,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"received_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"total_amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"rejected_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"batch_no" text,
	"manufacturing_date" timestamp,
	"expiry_date" timestamp,
	"warehouse_location" text,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inspection_and_acceptance_reports" (
	"id" serial PRIMARY KEY,
	"iar_no" text NOT NULL UNIQUE,
	"purchase_request_id" integer,
	"purchase_request_ref" text,
	"po_no" text NOT NULL,
	"supplier" text NOT NULL,
	"entity_name" text,
	"fund_cluster" text,
	"invoice_no" text,
	"iar_date" timestamp,
	"delivery_date" timestamp,
	"responsibility_center_code" text,
	"date_received" timestamp,
	"is_complete" boolean DEFAULT true,
	"remarks" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"inspected_by_id" text,
	"approved_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_batches" (
	"id" serial PRIMARY KEY,
	"item_id" integer NOT NULL,
	"iar_id" integer,
	"batch_no" text,
	"manufacturing_date" timestamp,
	"expiry_date" timestamp,
	"initial_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"available_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"acquisition_date" timestamp,
	"accumulated_depreciation" numeric(16,2) DEFAULT '0' NOT NULL,
	"book_value" numeric(16,2) DEFAULT '0' NOT NULL,
	"warehouse_location" text,
	"status" text DEFAULT 'Available' NOT NULL,
	"depreciation_trail" jsonb DEFAULT '[]',
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_custodian_slips" (
	"id" serial PRIMARY KEY,
	"ics_no" text NOT NULL UNIQUE,
	"purchase_request_ref" text,
	"picking_strategy" text,
	"entity_name" text,
	"fund_cluster" text,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"unit" text,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"description" text,
	"inventory_item_no" text,
	"estimated_useful_life" text,
	"custodian" text NOT NULL,
	"office" text NOT NULL,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"custody_date" timestamp,
	"classification" text,
	"source_acquisition" text,
	"registry_ref" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "items" (
	"id" serial PRIMARY KEY,
	"stock_no" text NOT NULL UNIQUE,
	"description" text NOT NULL,
	"unit" text NOT NULL,
	"category" "item_category" NOT NULL,
	"estimated_useful_life_months" integer,
	"picking_criteria" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "itr_report_items" (
	"id" serial PRIMARY KEY,
	"itr_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"date_acquired" timestamp,
	"item_no" text,
	"ics_no" text,
	"ics_date" timestamp,
	"description" text,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"condition_of_inventory" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "itr_reports" (
	"id" serial PRIMARY KEY,
	"itr_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"fund_cluster" text,
	"from_accountable_officer_agency_fund_cluster" text,
	"to_accountable_officer_agency_fund_cluster" text,
	"transfer_type" text,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"from_location" text NOT NULL,
	"to_location" text NOT NULL,
	"transfer_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"transfer_date" timestamp,
	"reason" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"approved_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "offices" (
	"id" text PRIMARY KEY,
	"department_id" text,
	"building_id" text,
	"name" text NOT NULL,
	"roomNumber" text
);
--> statement-breakpoint
CREATE TABLE "ppelc_entries" (
	"id" serial PRIMARY KEY,
	"ppelc_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"entry_date" timestamp,
	"reference" text,
	"qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"receipt_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"accumulated_depreciation" numeric(16,2) DEFAULT '0' NOT NULL,
	"accumulated_impairment_losses" numeric(16,2) DEFAULT '0' NOT NULL,
	"adjustments_issues_transfer" text,
	"adjusted_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"repair_history" text,
	"nature_of_repair" text,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ppelc_reports" (
	"id" serial PRIMARY KEY,
	"ppelc_no" text NOT NULL UNIQUE,
	"inventory_item_id" integer,
	"entity_name" text,
	"fund_cluster" text,
	"property_plant_equipment" text,
	"description" text,
	"object_account_code" text,
	"estimated_useful_life" text,
	"rate_of_depreciation" text,
	"period" text NOT NULL,
	"asset_class" text NOT NULL,
	"beginning_balance" numeric(16,2) DEFAULT '0' NOT NULL,
	"additions" numeric(16,2) DEFAULT '0' NOT NULL,
	"deductions" numeric(16,2) DEFAULT '0' NOT NULL,
	"ending_balance" numeric(16,2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"prepared_by_id" text,
	"certified_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_acknowledgement_receipt_items" (
	"id" serial PRIMARY KEY,
	"par_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit" text,
	"description" text NOT NULL,
	"property_number" text,
	"date_approved" timestamp,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_acknowledgement_receipts" (
	"id" serial PRIMARY KEY,
	"par_no" text NOT NULL UNIQUE,
	"purchase_request_ref" text,
	"picking_strategy" text,
	"entity_name" text,
	"fund_cluster" text,
	"unit" text,
	"date_approved" timestamp,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"property_no" text NOT NULL,
	"description" text NOT NULL,
	"accountable_officer" text NOT NULL,
	"issuing_office" text NOT NULL,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"available_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"issued_date" timestamp,
	"source_doc" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_card_entries" (
	"property_card_id" integer,
	"line_no" integer,
	"entry_date" timestamp,
	"reference_par_no" text,
	"receipt_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"issue_transfer_disposal_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"issue_transfer_disposal_office_officer" text,
	"balance_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "property_card_entries_pkey" PRIMARY KEY("property_card_id","line_no")
);
--> statement-breakpoint
CREATE TABLE "property_cards" (
	"id" serial PRIMARY KEY,
	"property_card_no" text NOT NULL UNIQUE,
	"inventory_item_id" integer,
	"entity_name" text,
	"fund_cluster" text,
	"property_plant_equipment" text,
	"property_number" text,
	"property_no" text NOT NULL,
	"description" text NOT NULL,
	"custodian" text NOT NULL,
	"location" text NOT NULL,
	"action_type" text NOT NULL,
	"reference_doc" text,
	"action_date" timestamp,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_transfer_report_items" (
	"id" serial PRIMARY KEY,
	"ptr_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"date_acquired" timestamp,
	"property_no" text,
	"description" text,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"condition_of_ppe" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_transfer_reports" (
	"id" serial PRIMARY KEY,
	"ptr_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"fund_cluster" text,
	"from_accountable_officer_agency_fund_cluster" text,
	"to_accountable_officer_agency_fund_cluster" text,
	"ptr_date" timestamp,
	"transfer_type" text,
	"others_specify" text,
	"reason_for_transfer" text,
	"approved_by_sig" text,
	"approved_by_name" text,
	"approved_by_designation" text,
	"approved_by_date" timestamp,
	"released_issued_by_sig" text,
	"released_issued_by_name" text,
	"released_issued_by_designation" text,
	"released_issued_by_date" timestamp,
	"received_by_sig" text,
	"received_by_name" text,
	"received_by_designation" text,
	"received_by_date" timestamp,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"approved_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_request_items" (
	"id" serial PRIMARY KEY,
	"purchase_request_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"item_id" integer,
	"stock_no" text,
	"unit" text,
	"item_description" text,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchase_requests" (
	"id" serial PRIMARY KEY,
	"pr_no" text NOT NULL UNIQUE,
	"project_title" text NOT NULL,
	"purpose" text NOT NULL,
	"entity_name" text NOT NULL,
	"fund_cluster" text NOT NULL,
	"fund_source" text NOT NULL,
	"fund_type" text NOT NULL,
	"office_section" text NOT NULL,
	"responsibility_center_code" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"requested_by_id" text,
	"approved_by_id" text,
	"office_id" text,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reg_spi_entries" (
	"id" serial PRIMARY KEY,
	"reg_spi_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"entry_date" timestamp,
	"reference" text,
	"iic_rrsp_no" text,
	"semi_expendable_property_no" text,
	"item_description" text,
	"estimated_useful_life" text,
	"issued_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"issued_office_officer" text,
	"returned_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"returned_office_officer" text,
	"reissued_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"reissued_office_officer" text,
	"disposed_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"balance" numeric(14,2) DEFAULT '0' NOT NULL,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reg_spi_reports" (
	"id" serial PRIMARY KEY,
	"reg_spi_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"semi_expendable_property" text,
	"fund_cluster" text,
	"sheet_number" text,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"stock_no" text,
	"unit" text,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "report_of_supplies_and_materials_issued" (
	"id" serial PRIMARY KEY,
	"rsmi_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"serial_no" text,
	"report_date" timestamp,
	"period" text NOT NULL,
	"office" text NOT NULL,
	"item_category" text NOT NULL,
	"total_issued_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_issued_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"fund_cluster" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"supply_custodian_name" text,
	"accounting_staff_name" text,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requisition_and_issue_slip_items" (
	"id" serial PRIMARY KEY,
	"requisition_and_issue_slip_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"stock_no" text,
	"unit" text,
	"description" text NOT NULL,
	"quantity_requested" numeric(14,2) DEFAULT '0' NOT NULL,
	"stock_available" boolean DEFAULT false NOT NULL,
	"quantity_issued" numeric(14,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "requisition_and_issue_slips" (
	"id" serial PRIMARY KEY,
	"ris_no" text NOT NULL UNIQUE,
	"ris_date" timestamp,
	"purchase_request_ref" text,
	"picking_strategy" text,
	"entity_name" text,
	"fund_cluster" text,
	"division" text,
	"office_name" text,
	"responsibility_center_code" text,
	"purpose" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"office_id" text,
	"processed_by_id" text,
	"remarks" text,
	"requested_by_name" text,
	"requested_by_designation" text,
	"requested_by_date" timestamp,
	"approved_by_name" text,
	"approved_by_designation" text,
	"approved_by_date" timestamp,
	"issued_by_name" text,
	"issued_by_designation" text,
	"issued_by_date" timestamp,
	"received_by_name" text,
	"received_by_designation" text,
	"received_by_date" timestamp,
	"issue_date" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rlsddp_attachments" (
	"id" serial PRIMARY KEY,
	"rlsddp_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"file_name" text NOT NULL,
	"file_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rlsddp_reports" (
	"id" serial PRIMARY KEY,
	"rlsddp_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"fund_cluster" text,
	"department_office" text,
	"designation" text,
	"police_notified" text,
	"police_notified_date" timestamp,
	"rlsddp_date" timestamp,
	"par_no" text,
	"par_date" timestamp,
	"status_of_property" text,
	"circumstance" text,
	"accountable_officer_signature" text,
	"government_issued_id" text,
	"id_no" text,
	"date_issued" timestamp,
	"immediate_supervisor_signature" text,
	"immediate_supervisor_date" timestamp,
	"doc_no" text,
	"page_no" text,
	"book_no" text,
	"notary_public" text,
	"incident_type" text NOT NULL,
	"property_no" text NOT NULL,
	"property_name" text NOT NULL,
	"description" text,
	"acquisition_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"incident_date" timestamp,
	"location" text NOT NULL,
	"accountable_officer" text NOT NULL,
	"narrative" text NOT NULL,
	"flagged_property" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rlsddsp_attachments" (
	"id" serial PRIMARY KEY,
	"rlsddsp_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"file_name" text NOT NULL,
	"file_url" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rlsddsp_reports" (
	"id" serial PRIMARY KEY,
	"rlsddsp_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"fund_cluster" text,
	"department_office" text,
	"accountable_officer" text,
	"designation" text,
	"police_notified" text,
	"police_station" text,
	"police_notified_date" timestamp,
	"rlsddsp_date" timestamp,
	"ics_no" text,
	"ics_date" timestamp,
	"status_of_property" text,
	"property_no" text,
	"description" text,
	"acquisition_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"circumstances" text,
	"accountable_officer_signature" text,
	"accountable_officer_date" timestamp,
	"government_issued_id" text,
	"id_no" text,
	"id_date_issued" timestamp,
	"immediate_supervisor_signature" text,
	"immediate_supervisor_date" timestamp,
	"sworn_date" timestamp,
	"doc_no" text,
	"page_no" text,
	"book_no" text,
	"series_of" text,
	"notary_public" text,
	"incident_type" text NOT NULL,
	"incident_date" timestamp,
	"custodian" text NOT NULL,
	"item_code" text NOT NULL,
	"item_name" text,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"narrative" text NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rpci_report_lines" (
	"id" serial PRIMARY KEY,
	"rpci_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"article" text,
	"description" text,
	"stock_no" text,
	"unit_of_measure" text,
	"balance_per_card" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"on_hand_per_count" numeric(14,2) DEFAULT '0' NOT NULL,
	"shortage_overage" numeric(14,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rpci_reports" (
	"id" serial PRIMARY KEY,
	"rpci_no" text NOT NULL UNIQUE,
	"as_at_date" timestamp,
	"name_of_school" text,
	"school_id_no" text,
	"name_of_accountable_officer" text,
	"official_designation" text,
	"entity_name" text,
	"uacs_object_code" text,
	"type_of_inventory" text,
	"stock_no" text,
	"unit_of_measure" text,
	"balance_per_card" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"on_hand_per_count" numeric(14,2) DEFAULT '0' NOT NULL,
	"shortage_overage" numeric(14,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"period" text NOT NULL,
	"fund_cluster" text NOT NULL,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"warehouse" text NOT NULL,
	"card_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"physical_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"explanation" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rpcppe_lines" (
	"id" serial PRIMARY KEY,
	"rpcppe_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"article" text,
	"description" text,
	"property_number" text,
	"unit_of_measure" text,
	"unit_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"quantity_per_property_card" numeric(14,2) DEFAULT '0' NOT NULL,
	"quantity_per_physical_count" numeric(14,2) DEFAULT '0' NOT NULL,
	"shortage_overage_quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"shortage_overage_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rpcppe_reports" (
	"id" serial PRIMARY KEY,
	"rpcppe_no" text NOT NULL UNIQUE,
	"type_of_property_plant_equipment" text,
	"fund_cluster" text,
	"name_of_accountable_officer" text,
	"official_designation" text,
	"entity_name" text,
	"date_of_assumption" timestamp,
	"inventory_committee_signature" text,
	"head_of_agency_signature" text,
	"coa_representative_signature" text,
	"year" text NOT NULL,
	"property_no" text NOT NULL,
	"asset_name" text NOT NULL,
	"property_type" text NOT NULL,
	"custodian" text NOT NULL,
	"record_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"physical_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"condition" text NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rpcsp_lines" (
	"id" serial PRIMARY KEY,
	"rpcsp_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"article" text,
	"description" text,
	"semi_expendable_property_no" text,
	"unit_of_measure" text,
	"unit_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"balance_per_card_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"on_hand_per_card_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"shortage_overage_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"shortage_overage_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rpcsp_reports" (
	"id" serial PRIMARY KEY,
	"rpcsp_no" text NOT NULL UNIQUE,
	"for_which" text,
	"name_of_accountable_officer" text,
	"official_designation" text,
	"entity_name" text,
	"date_of_assumption" timestamp,
	"certified_correct_by" text,
	"approved_by" text,
	"verified_by" text,
	"period" text NOT NULL,
	"fund_cluster" text NOT NULL,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"card_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"physical_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"explanation" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rrsp_report_items" (
	"id" serial PRIMARY KEY,
	"rrsp_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"item_description" text,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"ics_no" text,
	"end_user" text,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rrsp_reports" (
	"id" serial PRIMARY KEY,
	"rrsp_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"report_date" timestamp,
	"returned_by" text,
	"returned_date" timestamp,
	"received_by" text,
	"received_date" timestamp,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"received_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"inspected_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"accepted_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"rejected_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"inspection_date" timestamp,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rsmi_lines" (
	"id" serial PRIMARY KEY,
	"rsmi_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"ris_no" text,
	"responsibility_center_code" text,
	"stock_no" text,
	"item" text,
	"unit" text,
	"quantity_issued" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rsmi_recapitulation_accounting_rows" (
	"id" serial PRIMARY KEY,
	"rsmi_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"uacs_object_code" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rsmi_recapitulation_supply_rows" (
	"id" serial PRIMARY KEY,
	"rsmi_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"stock_no" text,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rspi_lines" (
	"id" serial PRIMARY KEY,
	"rspi_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"ics_no" text,
	"responsibility_center_code" text,
	"semi_expendable_property_no" text,
	"item_description" text,
	"unit" text,
	"quantity_issued" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rspi_reports" (
	"id" serial PRIMARY KEY,
	"rspi_no" text NOT NULL UNIQUE,
	"entity_name" text,
	"fund_cluster" text,
	"serial_no" text,
	"report_date" timestamp,
	"certified_by" text,
	"posted_by" text,
	"certification_date" timestamp,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"beginning_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"received_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"issued_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"ending_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"period" text NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY,
	"token" text NOT NULL UNIQUE,
	"user_id" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spc_entries" (
	"id" serial PRIMARY KEY,
	"spc_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"entry_date" timestamp,
	"reference" text,
	"receipt_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"receipt_unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"receipt_total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"item_no" text,
	"issue_transfer_disposal_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"issue_transfer_disposal_office_officer" text,
	"balance_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"remarks" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spc_reports" (
	"id" serial PRIMARY KEY,
	"spc_no" text NOT NULL UNIQUE,
	"inventory_item_id" integer,
	"entity_name" text,
	"fund_cluster" text,
	"semi_expendable_property" text,
	"semi_expendable_property_number" text,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"description" text,
	"warehouse" text NOT NULL,
	"stock_no" text,
	"unit" text,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"on_hand_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "splc_entries" (
	"id" serial PRIMARY KEY,
	"splc_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"entry_date" timestamp,
	"reference" text,
	"receipt_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"unit_cost" numeric(14,2) DEFAULT '0' NOT NULL,
	"total_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"issues_transfers_adjustments" text,
	"accumulated_impairment_losses" numeric(16,2) DEFAULT '0' NOT NULL,
	"adjusted_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"nature_of_repair" text,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "splc_reports" (
	"id" serial PRIMARY KEY,
	"splc_no" text NOT NULL UNIQUE,
	"inventory_item_id" integer,
	"entity_name" text,
	"fund_cluster" text,
	"semi_expendable_property" text,
	"uacs_object_code" text,
	"repair_history" text,
	"property_no" text NOT NULL,
	"description" text NOT NULL,
	"location" text NOT NULL,
	"custodian" text NOT NULL,
	"acquisition_cost" numeric(16,2) DEFAULT '0' NOT NULL,
	"accumulated_depreciation" numeric(16,2) DEFAULT '0' NOT NULL,
	"book_value" numeric(16,2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_cards" (
	"id" serial PRIMARY KEY,
	"stock_card_no" text NOT NULL UNIQUE,
	"inventory_item_id" integer,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"warehouse" text NOT NULL,
	"receipt_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"issue_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"balance_qty" numeric(14,2) DEFAULT '0' NOT NULL,
	"reference_doc" text,
	"transaction_date" timestamp,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" serial PRIMARY KEY,
	"name" text NOT NULL,
	"tin" text,
	"philgeps_no" text,
	"address" text,
	"contact_person" text,
	"contact_no" text,
	"email" text,
	"category" text,
	"status" text DEFAULT 'Active' NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "todos" (
	"id" serial PRIMARY KEY,
	"title" text NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"author_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "two_factors" (
	"id" serial PRIMARY KEY,
	"secret" text NOT NULL,
	"backup_codes" text NOT NULL,
	"user_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_esigns" (
	"id" serial PRIMARY KEY,
	"user_id" text NOT NULL UNIQUE,
	"esign" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY,
	"fullname" text DEFAULT '',
	"username" text DEFAULT '',
	"password" text DEFAULT '',
	"position" text,
	"user_type" "user_type" DEFAULT 'User'::"user_type",
	"role" "user_role" DEFAULT 'enduser'::"user_role" NOT NULL,
	"isAdmin" boolean,
	"profile" text DEFAULT '',
	"officeId" text,
	"email" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"firstname" text,
	"lastname" text,
	"image" text,
	"phone_number" text,
	"address" text,
	"nationality" text,
	"birthdate" text,
	"gender" text,
	"email_verified" boolean DEFAULT false NOT NULL,
	"two_factor_enabled" boolean DEFAULT false NOT NULL,
	"last_seen" timestamp,
	"is_suspended" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verifications" (
	"id" text,
	"identifier" text,
	"value" text,
	"expires_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "verifications_pkey" PRIMARY KEY("identifier","value")
);
--> statement-breakpoint
CREATE TABLE "waste_material_report_items" (
	"id" serial PRIMARY KEY,
	"waste_material_report_id" integer NOT NULL,
	"line_no" integer DEFAULT 1 NOT NULL,
	"item" text NOT NULL,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"description" text,
	"record_of_sales" text,
	"official_receipt_no" text,
	"sale_date" timestamp,
	"amount" numeric(16,2) DEFAULT '0' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "waste_material_reports" (
	"id" serial PRIMARY KEY,
	"wmr_no" text NOT NULL UNIQUE,
	"school_storage_name" text,
	"report_date" timestamp,
	"source_process" text NOT NULL,
	"waste_type" text NOT NULL,
	"quantity" numeric(14,2) DEFAULT '0' NOT NULL,
	"assessed_value" numeric(14,2) DEFAULT '0' NOT NULL,
	"disposition" text NOT NULL,
	"reference_doc" text,
	"status" text DEFAULT 'Draft' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "accounts" ("user_id");--> statement-breakpoint
CREATE INDEX "approval_workflow_steps_workflow_idx" ON "approval_workflow_steps" ("workflow_id");--> statement-breakpoint
CREATE INDEX "approval_workflow_steps_sequence_idx" ON "approval_workflow_steps" ("workflow_id","sequence_no");--> statement-breakpoint
CREATE INDEX "approval_workflows_document_idx" ON "approval_workflows" ("document_type");--> statement-breakpoint
CREATE INDEX "approval_workflows_active_idx" ON "approval_workflows" ("is_active");--> statement-breakpoint
CREATE INDEX "document_approval_steps_doc_idx" ON "document_approval_steps" ("document_approval_id");--> statement-breakpoint
CREATE INDEX "document_approval_steps_sequence_idx" ON "document_approval_steps" ("document_approval_id","sequence_no");--> statement-breakpoint
CREATE INDEX "document_approvals_type_docno_idx" ON "document_approvals" ("document_type","document_no");--> statement-breakpoint
CREATE INDEX "document_approvals_status_idx" ON "document_approvals" ("status");--> statement-breakpoint
CREATE INDEX "gam_activity_logs_module_idx" ON "gam_activity_logs" ("module_key","collection_key");--> statement-breakpoint
CREATE INDEX "gam_activity_logs_created_idx" ON "gam_activity_logs" ("created_at");--> statement-breakpoint
CREATE INDEX "gam_field_registry_module_idx" ON "gam_field_registry" ("module_key","section_key");--> statement-breakpoint
CREATE INDEX "gam_field_registry_field_idx" ON "gam_field_registry" ("field_key");--> statement-breakpoint
CREATE INDEX "gam_page_collections_module_idx" ON "gam_page_collections" ("module_key");--> statement-breakpoint
CREATE INDEX "gam_page_collections_updated_idx" ON "gam_page_collections" ("updated_at");--> statement-breakpoint
CREATE INDEX "iirup_items_report_idx" ON "iirup_report_items" ("iirup_report_id");--> statement-breakpoint
CREATE INDEX "iirup_items_line_idx" ON "iirup_report_items" ("iirup_report_id","line_no");--> statement-breakpoint
CREATE INDEX "iirusp_items_report_idx" ON "iirusp_report_items" ("iirusp_report_id");--> statement-breakpoint
CREATE INDEX "iirusp_items_line_idx" ON "iirusp_report_items" ("iirusp_report_id","line_no");--> statement-breakpoint
CREATE INDEX "iar_items_iar_idx" ON "inspection_and_acceptance_report_items" ("inspection_and_acceptance_report_id");--> statement-breakpoint
CREATE INDEX "iar_items_line_idx" ON "inspection_and_acceptance_report_items" ("inspection_and_acceptance_report_id","line_no");--> statement-breakpoint
CREATE INDEX "itr_items_report_idx" ON "itr_report_items" ("itr_report_id");--> statement-breakpoint
CREATE INDEX "itr_items_line_idx" ON "itr_report_items" ("itr_report_id","line_no");--> statement-breakpoint
CREATE INDEX "ppelc_entries_report_idx" ON "ppelc_entries" ("ppelc_id");--> statement-breakpoint
CREATE INDEX "ppelc_entries_line_idx" ON "ppelc_entries" ("ppelc_id","line_no");--> statement-breakpoint
CREATE INDEX "par_items_par_idx" ON "property_acknowledgement_receipt_items" ("par_id");--> statement-breakpoint
CREATE INDEX "par_items_line_idx" ON "property_acknowledgement_receipt_items" ("par_id","line_no");--> statement-breakpoint
CREATE INDEX "ptr_items_ptr_idx" ON "property_transfer_report_items" ("ptr_id");--> statement-breakpoint
CREATE INDEX "ptr_items_line_idx" ON "property_transfer_report_items" ("ptr_id","line_no");--> statement-breakpoint
CREATE INDEX "purchase_request_items_pr_idx" ON "purchase_request_items" ("purchase_request_id");--> statement-breakpoint
CREATE INDEX "purchase_request_items_line_idx" ON "purchase_request_items" ("purchase_request_id","line_no");--> statement-breakpoint
CREATE INDEX "purchase_request_items_item_idx" ON "purchase_request_items" ("item_id");--> statement-breakpoint
CREATE INDEX "regspi_entries_report_idx" ON "reg_spi_entries" ("reg_spi_id");--> statement-breakpoint
CREATE INDEX "regspi_entries_line_idx" ON "reg_spi_entries" ("reg_spi_id","line_no");--> statement-breakpoint
CREATE INDEX "ris_items_slip_idx" ON "requisition_and_issue_slip_items" ("requisition_and_issue_slip_id");--> statement-breakpoint
CREATE INDEX "ris_items_line_idx" ON "requisition_and_issue_slip_items" ("requisition_and_issue_slip_id","line_no");--> statement-breakpoint
CREATE INDEX "rlsddp_attachments_report_idx" ON "rlsddp_attachments" ("rlsddp_report_id");--> statement-breakpoint
CREATE INDEX "rlsddp_attachments_line_idx" ON "rlsddp_attachments" ("rlsddp_report_id","line_no");--> statement-breakpoint
CREATE INDEX "rlsddsp_attachments_report_idx" ON "rlsddsp_attachments" ("rlsddsp_report_id");--> statement-breakpoint
CREATE INDEX "rlsddsp_attachments_line_idx" ON "rlsddsp_attachments" ("rlsddsp_report_id","line_no");--> statement-breakpoint
CREATE INDEX "rpci_lines_report_idx" ON "rpci_report_lines" ("rpci_report_id");--> statement-breakpoint
CREATE INDEX "rpci_lines_line_idx" ON "rpci_report_lines" ("rpci_report_id","line_no");--> statement-breakpoint
CREATE INDEX "rpcppe_lines_report_idx" ON "rpcppe_lines" ("rpcppe_id");--> statement-breakpoint
CREATE INDEX "rpcppe_lines_line_idx" ON "rpcppe_lines" ("rpcppe_id","line_no");--> statement-breakpoint
CREATE INDEX "rpcsp_lines_report_idx" ON "rpcsp_lines" ("rpcsp_id");--> statement-breakpoint
CREATE INDEX "rpcsp_lines_line_idx" ON "rpcsp_lines" ("rpcsp_id","line_no");--> statement-breakpoint
CREATE INDEX "rrsp_items_report_idx" ON "rrsp_report_items" ("rrsp_report_id");--> statement-breakpoint
CREATE INDEX "rrsp_items_line_idx" ON "rrsp_report_items" ("rrsp_report_id","line_no");--> statement-breakpoint
CREATE INDEX "rsmi_lines_rsmi_idx" ON "rsmi_lines" ("rsmi_id");--> statement-breakpoint
CREATE INDEX "rsmi_lines_line_idx" ON "rsmi_lines" ("rsmi_id","line_no");--> statement-breakpoint
CREATE INDEX "rsmi_recap_accounting_rsmi_idx" ON "rsmi_recapitulation_accounting_rows" ("rsmi_id");--> statement-breakpoint
CREATE INDEX "rsmi_recap_accounting_line_idx" ON "rsmi_recapitulation_accounting_rows" ("rsmi_id","line_no");--> statement-breakpoint
CREATE INDEX "rsmi_recap_supply_rsmi_idx" ON "rsmi_recapitulation_supply_rows" ("rsmi_id");--> statement-breakpoint
CREATE INDEX "rsmi_recap_supply_line_idx" ON "rsmi_recapitulation_supply_rows" ("rsmi_id","line_no");--> statement-breakpoint
CREATE INDEX "rspi_lines_report_idx" ON "rspi_lines" ("rspi_id");--> statement-breakpoint
CREATE INDEX "rspi_lines_line_idx" ON "rspi_lines" ("rspi_id","line_no");--> statement-breakpoint
CREATE INDEX "spc_entries_report_idx" ON "spc_entries" ("spc_id");--> statement-breakpoint
CREATE INDEX "spc_entries_line_idx" ON "spc_entries" ("spc_id","line_no");--> statement-breakpoint
CREATE INDEX "splc_entries_report_idx" ON "splc_entries" ("splc_id");--> statement-breakpoint
CREATE INDEX "splc_entries_line_idx" ON "splc_entries" ("splc_id","line_no");--> statement-breakpoint
CREATE INDEX "wmr_items_report_idx" ON "waste_material_report_items" ("waste_material_report_id");--> statement-breakpoint
CREATE INDEX "wmr_items_line_idx" ON "waste_material_report_items" ("waste_material_report_id","line_no");--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "approval_workflow_steps" ADD CONSTRAINT "approval_workflow_steps_workflow_id_approval_workflows_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "approval_workflows"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "approval_workflow_steps" ADD CONSTRAINT "approval_workflow_steps_approver_user_id_users_id_fkey" FOREIGN KEY ("approver_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "approval_workflows" ADD CONSTRAINT "approval_workflows_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "compile_reports" ADD CONSTRAINT "compile_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "document_approval_steps" ADD CONSTRAINT "document_approval_steps_ogq43RShZt1c_fkey" FOREIGN KEY ("document_approval_id") REFERENCES "document_approvals"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "document_approval_steps" ADD CONSTRAINT "document_approval_steps_approver_user_id_users_id_fkey" FOREIGN KEY ("approver_user_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_workflow_id_approval_workflows_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "approval_workflows"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_submitted_by_id_users_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "document_approvals" ADD CONSTRAINT "document_approvals_final_approved_by_id_users_id_fkey" FOREIGN KEY ("final_approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "gam_activity_logs" ADD CONSTRAINT "gam_activity_logs_actor_id_users_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "gam_page_collections" ADD CONSTRAINT "gam_page_collections_updated_by_users_id_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "iirup_report_items" ADD CONSTRAINT "iirup_report_items_iirup_report_id_iirup_reports_id_fkey" FOREIGN KEY ("iirup_report_id") REFERENCES "iirup_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "iirup_reports" ADD CONSTRAINT "iirup_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "iirup_reports" ADD CONSTRAINT "iirup_reports_approved_by_id_users_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "iirusp_report_items" ADD CONSTRAINT "iirusp_report_items_iirusp_report_id_iirusp_reports_id_fkey" FOREIGN KEY ("iirusp_report_id") REFERENCES "iirusp_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "iirusp_reports" ADD CONSTRAINT "iirusp_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "iirusp_reports" ADD CONSTRAINT "iirusp_reports_approved_by_id_users_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "inspection_and_acceptance_report_items" ADD CONSTRAINT "inspection_and_acceptance_report_items_4KSBOmZbksHT_fkey" FOREIGN KEY ("inspection_and_acceptance_report_id") REFERENCES "inspection_and_acceptance_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "inspection_and_acceptance_report_items" ADD CONSTRAINT "inspection_and_acceptance_report_items_item_id_items_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "inspection_and_acceptance_reports" ADD CONSTRAINT "inspection_and_acceptance_reports_j1gxLAK9cJtx_fkey" FOREIGN KEY ("purchase_request_id") REFERENCES "purchase_requests"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "inspection_and_acceptance_reports" ADD CONSTRAINT "inspection_and_acceptance_reports_inspected_by_id_users_id_fkey" FOREIGN KEY ("inspected_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "inspection_and_acceptance_reports" ADD CONSTRAINT "inspection_and_acceptance_reports_approved_by_id_users_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_item_id_items_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "inventory_custodian_slips" ADD CONSTRAINT "inventory_custodian_slips_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "itr_report_items" ADD CONSTRAINT "itr_report_items_itr_report_id_itr_reports_id_fkey" FOREIGN KEY ("itr_report_id") REFERENCES "itr_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "itr_reports" ADD CONSTRAINT "itr_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "itr_reports" ADD CONSTRAINT "itr_reports_approved_by_id_users_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "offices" ADD CONSTRAINT "offices_department_id_departments_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id");--> statement-breakpoint
ALTER TABLE "offices" ADD CONSTRAINT "offices_building_id_buildings_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id");--> statement-breakpoint
ALTER TABLE "ppelc_entries" ADD CONSTRAINT "ppelc_entries_ppelc_id_ppelc_reports_id_fkey" FOREIGN KEY ("ppelc_id") REFERENCES "ppelc_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "ppelc_reports" ADD CONSTRAINT "ppelc_reports_inventory_item_id_items_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "items"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ppelc_reports" ADD CONSTRAINT "ppelc_reports_prepared_by_id_users_id_fkey" FOREIGN KEY ("prepared_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "ppelc_reports" ADD CONSTRAINT "ppelc_reports_certified_by_id_users_id_fkey" FOREIGN KEY ("certified_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "property_acknowledgement_receipt_items" ADD CONSTRAINT "property_acknowledgement_receipt_items_2Otkf7rRVUHz_fkey" FOREIGN KEY ("par_id") REFERENCES "property_acknowledgement_receipts"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "property_acknowledgement_receipts" ADD CONSTRAINT "property_acknowledgement_receipts_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "property_card_entries" ADD CONSTRAINT "property_card_entries_property_card_id_property_cards_id_fkey" FOREIGN KEY ("property_card_id") REFERENCES "property_cards"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "property_cards" ADD CONSTRAINT "property_cards_inventory_item_id_items_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "items"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "property_cards" ADD CONSTRAINT "property_cards_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "property_transfer_report_items" ADD CONSTRAINT "property_transfer_report_items_dA8nAkOOq3DA_fkey" FOREIGN KEY ("ptr_id") REFERENCES "property_transfer_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "property_transfer_reports" ADD CONSTRAINT "property_transfer_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "property_transfer_reports" ADD CONSTRAINT "property_transfer_reports_approved_by_id_users_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "purchase_request_items" ADD CONSTRAINT "purchase_request_items_Ux9VGEdMFJ2l_fkey" FOREIGN KEY ("purchase_request_id") REFERENCES "purchase_requests"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "purchase_request_items" ADD CONSTRAINT "purchase_request_items_item_id_items_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_requested_by_id_users_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_approved_by_id_users_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "purchase_requests" ADD CONSTRAINT "purchase_requests_office_id_offices_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reg_spi_entries" ADD CONSTRAINT "reg_spi_entries_reg_spi_id_reg_spi_reports_id_fkey" FOREIGN KEY ("reg_spi_id") REFERENCES "reg_spi_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reg_spi_reports" ADD CONSTRAINT "reg_spi_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "report_of_supplies_and_materials_issued" ADD CONSTRAINT "report_of_supplies_and_materials_issued_LDr3hVwMmmSn_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "requisition_and_issue_slip_items" ADD CONSTRAINT "requisition_and_issue_slip_items_OYlrPHxUnaRN_fkey" FOREIGN KEY ("requisition_and_issue_slip_id") REFERENCES "requisition_and_issue_slips"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "requisition_and_issue_slips" ADD CONSTRAINT "requisition_and_issue_slips_office_id_offices_id_fkey" FOREIGN KEY ("office_id") REFERENCES "offices"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "requisition_and_issue_slips" ADD CONSTRAINT "requisition_and_issue_slips_processed_by_id_users_id_fkey" FOREIGN KEY ("processed_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "rlsddp_attachments" ADD CONSTRAINT "rlsddp_attachments_rlsddp_report_id_rlsddp_reports_id_fkey" FOREIGN KEY ("rlsddp_report_id") REFERENCES "rlsddp_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rlsddp_reports" ADD CONSTRAINT "rlsddp_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "rlsddsp_attachments" ADD CONSTRAINT "rlsddsp_attachments_rlsddsp_report_id_rlsddsp_reports_id_fkey" FOREIGN KEY ("rlsddsp_report_id") REFERENCES "rlsddsp_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rlsddsp_reports" ADD CONSTRAINT "rlsddsp_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "rpci_report_lines" ADD CONSTRAINT "rpci_report_lines_rpci_report_id_rpci_reports_id_fkey" FOREIGN KEY ("rpci_report_id") REFERENCES "rpci_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rpci_reports" ADD CONSTRAINT "rpci_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "rpcppe_lines" ADD CONSTRAINT "rpcppe_lines_rpcppe_id_rpcppe_reports_id_fkey" FOREIGN KEY ("rpcppe_id") REFERENCES "rpcppe_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rpcppe_reports" ADD CONSTRAINT "rpcppe_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "rpcsp_lines" ADD CONSTRAINT "rpcsp_lines_rpcsp_id_rpcsp_reports_id_fkey" FOREIGN KEY ("rpcsp_id") REFERENCES "rpcsp_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rpcsp_reports" ADD CONSTRAINT "rpcsp_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "rrsp_report_items" ADD CONSTRAINT "rrsp_report_items_rrsp_report_id_rrsp_reports_id_fkey" FOREIGN KEY ("rrsp_report_id") REFERENCES "rrsp_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rrsp_reports" ADD CONSTRAINT "rrsp_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "rsmi_lines" ADD CONSTRAINT "rsmi_lines_offXTpDMEuSH_fkey" FOREIGN KEY ("rsmi_id") REFERENCES "report_of_supplies_and_materials_issued"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rsmi_recapitulation_accounting_rows" ADD CONSTRAINT "rsmi_recapitulation_accounting_rows_PRie6mCLLIEE_fkey" FOREIGN KEY ("rsmi_id") REFERENCES "report_of_supplies_and_materials_issued"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rsmi_recapitulation_supply_rows" ADD CONSTRAINT "rsmi_recapitulation_supply_rows_tPOxkxB3gYmK_fkey" FOREIGN KEY ("rsmi_id") REFERENCES "report_of_supplies_and_materials_issued"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rspi_lines" ADD CONSTRAINT "rspi_lines_rspi_id_rspi_reports_id_fkey" FOREIGN KEY ("rspi_id") REFERENCES "rspi_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "rspi_reports" ADD CONSTRAINT "rspi_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "spc_entries" ADD CONSTRAINT "spc_entries_spc_id_spc_reports_id_fkey" FOREIGN KEY ("spc_id") REFERENCES "spc_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "spc_reports" ADD CONSTRAINT "spc_reports_inventory_item_id_items_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "items"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "spc_reports" ADD CONSTRAINT "spc_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "splc_entries" ADD CONSTRAINT "splc_entries_splc_id_splc_reports_id_fkey" FOREIGN KEY ("splc_id") REFERENCES "splc_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "splc_reports" ADD CONSTRAINT "splc_reports_inventory_item_id_items_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "items"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "splc_reports" ADD CONSTRAINT "splc_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "stock_cards" ADD CONSTRAINT "stock_cards_inventory_item_id_items_id_fkey" FOREIGN KEY ("inventory_item_id") REFERENCES "items"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "stock_cards" ADD CONSTRAINT "stock_cards_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "todos" ADD CONSTRAINT "todos_author_id_users_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "two_factors" ADD CONSTRAINT "two_factors_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_esigns" ADD CONSTRAINT "user_esigns_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_officeId_offices_id_fkey" FOREIGN KEY ("officeId") REFERENCES "offices"("id");--> statement-breakpoint
ALTER TABLE "waste_material_report_items" ADD CONSTRAINT "waste_material_report_items_ffOVA89y8MBh_fkey" FOREIGN KEY ("waste_material_report_id") REFERENCES "waste_material_reports"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "waste_material_reports" ADD CONSTRAINT "waste_material_reports_created_by_id_users_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL;