/**
 * Static BIR expanded withholding tax (EWT) ATC reference table.
 *
 * Source data: packages/db/test/expanding-withholding-tax-data.json (109 rows, 1:1).
 * This is a read-only, hardcoded data source: it performs no I/O, opens no database
 * connection, seeds nothing, and never writes anywhere.
 *
 * The ATC code is the unique key. Several natures of payment have two variants whose
 * rates differ by the gross income condition, so callers must supply the condition
 * (see resolveWithholding) to avoid picking the wrong rate.
 *
 * Verify the ATC pairings against the current BIR ATC listing before relying on them
 * for actual withholding.
 */

export type PayeeClassification = "individual" | "corporate"

export type ExpandedWithholdingTaxRow = {
	readonly natureOfPayment: string
	readonly payeeClassification: PayeeClassification
	readonly atc: string
	readonly grossIncomeCondition: string
	readonly taxRate: number
}

/* Natures of payment (repeated across individual/corporate and rate variants). */
const PROFESSIONAL_FEES = "Professional fees (Lawyers, CPAs, Engineers, etc.)"
const PROFESSIONAL_ENTERTAINER =
	"Professional entertainer such as, but not limited to actors and actresses, singers, lyricist, composers, emcees"
const PROFESSIONAL_ATHLETES =
	"Professional athletes including basketball players, pelotaris and jockeys"
const FILM_DIRECTORS_PRODUCERS =
	"All directors and producers involved in movies, stage, television and musical productions"
const MANAGEMENT_CONSULTANTS = "Management and technical consultants"
const BUSINESS_BOOKKEEPING_AGENTS = "Business and Bookkeeping agents and agencies"
const INSURANCE_AGENTS_ADJUSTERS = "Insurance agents and insurance adjusters"
const TALENT_FEES = "Other Recipients of Talent Fees"
const NON_EMPLOYEE_DIRECTOR_FEES = "Fees of Director who are not employees of the company"
const RENTALS =
	"Rentals: On gross rental or lease for the continued use or possession of personal property in excess of 10,000.00 PHP annually and real property used in business which the payor or obligor has not taken title or is not taking title, or in which has no equity; poles, satellites, transmission facilities and billboards"
const FILM_RENTALS =
	"Cinematographic film rentals and other payments to resident individuals and corporate cinematographic film owners, lessors and distributors"
const CERTAIN_CONTRACTORS = "Income payments to certain contractors"
const ESTATE_TRUST_DISTRIBUTIONS = "Income distribution to the beneficiaries of estate and trusts"
const BROKER_COMMISSIONS =
	"Gross Commission of service fees of customs, insurance, stock, immigration and commercial brokers, fees of agents of professional entertainers and real estate service practitioners (RESPs)(i.e. real estate consultants, real estate appraisers and real estate brokers"
const MEDICAL_PRACTITIONER_FEES =
	"Professional fees paid to medical practitioners (includes doctors of medicine, doctors of veterinary science & dentist) by hospitals & clinics or paid directly by HMO and/or other similar establishments"
const GPP_PARTNER_PAYMENTS = "Payment by the General Professional Partnership (GPPs) to its partners"
const CREDIT_CARD_PAYMENTS = "Income payments made by credit card companies"
const GOVT_OVERTIME_PAYMENTS =
	"Additional Income Payments to govt personnel from importers, shipping and airline companies or their agents for overtime services"
const NGA_GOODS_SUPPLIERS =
	"Income Payment made by NGAs, LGU, & etc to its local/resident suppliers of goods other than those covered by other rates of withholding tax"
const NGA_SERVICE_SUPPLIERS =
	"Income Payment made by NGAs, LGU, & etc to its local/resident suppliers of services other than those covered by other rates of withholding tax"
const TWA_GOODS_SUPPLIERS =
	"Income Payment made by top withholding agents to their local/resident suppliers of goods other than those covered by other rates of withholding tax"
const TWA_SERVICE_SUPPLIERS =
	"Income Payment made by top withholding agents to their local/resident suppliers of services other than those covered by other rates of withholding tax"
const SALES_AGENT_COMMISSIONS =
	"Commissions, rebates, discounts and other similar considerations paid/granted to independent and/or exclusive sales representatives and marketing agents and sub-agents of companies, including multi-level marketing companies"
const EMBALMER_PAYMENTS = "Gross payments to embalmers by funeral parlors"
const PRE_NEED_FUNERAL_PAYMENTS = "Payments made by pre-need companies to funeral parlors"
const REFINERY_TOLLING_FEES = "Tolling fees paid to refineries"
const AGRICULTURAL_SUPPLIER_PAYMENTS =
	"Income payments made to suppliers of agricultural supplier products in excess of cumulative amount of 300,000 PHP within the same taxable year"
const MINERAL_PURCHASES =
	"Income payments on purchases of minerals, mineral products and quarry resources, such as but not limited to silver, gold, granite, gravel, sand, boulders and other mineral products except purchases by Bangko Sentral ng Pilipinas"
const BSP_GOLD_PURCHASES =
	"Income payments on purchases of minerals, mineral products and quarry resources by Bangko Sentral ng Pilipinas ((BSP) from gold miners/suppliers under PD 1899, as amended by RA No. 7076"
const MERALCO_ACTIVE_CONTRACT_REFUNDS =
	"On gross amount of refund given by MERALCO to customers with active contracts as classified by MERALCO"
const MERALCO_TERMINATED_CONTRACT_REFUNDS =
	"On gross amount of refund given by MERALCO to customers with terminated contracts as classified by MERALCO"
const MERALCO_METER_DEPOSIT_INTEREST_RESIDENTIAL =
	"On gross amount of interest on the refund of meter deposits whether paid directly to the customers or applied against customer's billings of Residential and General Service customers whose monthly electricity consumption exceeds 200 kwh as classified by MERALCO"
const MERALCO_METER_DEPOSIT_INTEREST_NON_RESIDENTIAL =
	"On gross amount of interest on the refund of meter deposits whether paid directly to the customers or applied against customer's billings of Non-Residential customers whose monthly electricity consumption exceeds 200 kwh as classified by MERALCO"
const DU_METER_DEPOSIT_INTEREST_RESIDENTIAL =
	"On gross amount of interest on the refund of meter deposits whether paid directly to the customers or applied against customer's billings of Residential and General Service customers whose monthly electricity consumption exceeds 200 kwh as classified by other electric Distribution Utilities (DU)"
const DU_METER_DEPOSIT_INTEREST_NON_RESIDENTIAL =
	"On gross amount of interest on the refund of meter deposits whether paid directly to the customers or applied against customer's billings of Non-Residential customers whose monthly electricity consumption exceeds 200 kwh as classified by other electric Distribution Utilities (DU)"
const ELECTION_CAMPAIGN_PAYMENTS =
	"Income payments made by political parties and candidates of local and national elections on all their purchases of goods and services related to campaign expenditures, and income payments made by individuals or juridical persons for their purchases of goods and services intented to be given as campaign contribution to political parties and candidates"
const REIT_INCOME_PAYMENTS = "Income payments received by Real Estate Investment Trust (REIT)"
const DEBT_INSTRUMENT_INTEREST =
	"Interest income derived from any other debt instruments not within the coverage of deposit substitutes and Revenue Regulations 14-2012"
const RAW_SUGAR_PAYMENTS = "Income payments on locally produced raw sugar"
const JOINT_VENTURE_GOODS =
	"Income payments made by joint ventures, whether incorporated or not, taxable or non-taxable, to their local/resident supplier of goods"
const JOINT_VENTURE_SERVICES =
	"Income payments made by joint ventures, whether incorporated or not, taxable or non-taxable, to their local/resident supplier of services"
const CO_VENTURER_SHARE =
	"On the share of each co-venturer/member from the net income of the joint venture/consortium not taxable as corporation prior to actual or constructive distribution thereof"
const E_MARKETPLACE_REMITTANCES =
	"On the gross remittances by e-marketplace operators to the sellers/merchants for the goods or services sold/paid through their platform/facility"
const DIGITAL_FINANCIAL_SERVICES_REMITTANCES =
	"On the gross remittances by digital financial services providers to the sellers/merchants for the goods or services sold/paid through their platform/facility"
const MOTOR_VEHICLE_MANUFACTURER_PAYMENTS =
	"Income payments made by top withholding agents, either private corporations or individuals, to the manufacturers and direct importers of motor vehicles in Completely Built Units (CBUs) or Semi-Knockdown (SKD) units, motor vehicle parts and accessories."
const MEDICINE_MANUFACTURER_PAYMENTS =
	"Income payments made by top withholding agents, either private corporations or individuals, to the manufacturers and direct importers of medicine/pharmaceutical products"
const FUEL_MANUFACTURER_PAYMENTS =
	"Income payments made by top withholding agents, either private corporations or individuals, to the manufacturers and direct importers of solid or liquid fuels and related products"

/* Gross income conditions. */
const COND_LE_3M = "Current year gross income did not exceed 3,000,000 PHP"
const COND_GT_3M =
	"Current year gross income is more than 3,000,000 PHP or VAT registered regardless of amount"
const COND_LE_720K = "Current year gross income did not exceed 720,000.00 PHP"
const COND_GT_720K = "Current year gross income exceeds 720,000.00 PHP"
const COND_NONE = "No threshold specified"
const COND_CUMULATIVE_300K = "In excess of cumulative amount of 300,000 PHP within the same taxable year"
const COND_ELECTRICITY_200KWH = "Monthly electricity consumption exceeds 200 kWh"

/** Every gross income condition that appears in the table, in first-seen order. */
export const GROSS_INCOME_CONDITIONS = [
	COND_LE_3M,
	COND_GT_3M,
	COND_LE_720K,
	COND_GT_720K,
	COND_NONE,
	COND_CUMULATIVE_300K,
	COND_ELECTRICITY_200KWH,
] as const

export const EXPANDED_WITHHOLDING_TAX = [
	/* Professional fees */
	{ natureOfPayment: PROFESSIONAL_FEES, payeeClassification: "individual", atc: "WI010", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: PROFESSIONAL_FEES, payeeClassification: "individual", atc: "WI011", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: PROFESSIONAL_FEES, payeeClassification: "corporate", atc: "WC010", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: PROFESSIONAL_FEES, payeeClassification: "corporate", atc: "WC011", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Professional entertainers */
	{ natureOfPayment: PROFESSIONAL_ENTERTAINER, payeeClassification: "individual", atc: "WI020", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: PROFESSIONAL_ENTERTAINER, payeeClassification: "individual", atc: "WI021", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: PROFESSIONAL_ENTERTAINER, payeeClassification: "corporate", atc: "WC020", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: PROFESSIONAL_ENTERTAINER, payeeClassification: "corporate", atc: "WC021", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Professional athletes */
	{ natureOfPayment: PROFESSIONAL_ATHLETES, payeeClassification: "individual", atc: "WI030", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: PROFESSIONAL_ATHLETES, payeeClassification: "individual", atc: "WI031", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: PROFESSIONAL_ATHLETES, payeeClassification: "corporate", atc: "WC030", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: PROFESSIONAL_ATHLETES, payeeClassification: "corporate", atc: "WC031", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Film directors and producers */
	{ natureOfPayment: FILM_DIRECTORS_PRODUCERS, payeeClassification: "individual", atc: "WI040", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: FILM_DIRECTORS_PRODUCERS, payeeClassification: "individual", atc: "WI041", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: FILM_DIRECTORS_PRODUCERS, payeeClassification: "corporate", atc: "WC040", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: FILM_DIRECTORS_PRODUCERS, payeeClassification: "corporate", atc: "WC041", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Management and technical consultants */
	{ natureOfPayment: MANAGEMENT_CONSULTANTS, payeeClassification: "individual", atc: "WI050", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: MANAGEMENT_CONSULTANTS, payeeClassification: "individual", atc: "WI051", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: MANAGEMENT_CONSULTANTS, payeeClassification: "corporate", atc: "WC050", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: MANAGEMENT_CONSULTANTS, payeeClassification: "corporate", atc: "WC051", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Business and bookkeeping agents */
	{ natureOfPayment: BUSINESS_BOOKKEEPING_AGENTS, payeeClassification: "individual", atc: "WI060", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: BUSINESS_BOOKKEEPING_AGENTS, payeeClassification: "individual", atc: "WI061", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: BUSINESS_BOOKKEEPING_AGENTS, payeeClassification: "corporate", atc: "WC060", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: BUSINESS_BOOKKEEPING_AGENTS, payeeClassification: "corporate", atc: "WC061", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Insurance agents and adjusters */
	{ natureOfPayment: INSURANCE_AGENTS_ADJUSTERS, payeeClassification: "individual", atc: "WI070", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: INSURANCE_AGENTS_ADJUSTERS, payeeClassification: "individual", atc: "WI071", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: INSURANCE_AGENTS_ADJUSTERS, payeeClassification: "corporate", atc: "WC070", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: INSURANCE_AGENTS_ADJUSTERS, payeeClassification: "corporate", atc: "WC071", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Other recipients of talent fees */
	{ natureOfPayment: TALENT_FEES, payeeClassification: "individual", atc: "WI080", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: TALENT_FEES, payeeClassification: "individual", atc: "WI081", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: TALENT_FEES, payeeClassification: "corporate", atc: "WC080", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: TALENT_FEES, payeeClassification: "corporate", atc: "WC081", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Non-employee directors */
	{ natureOfPayment: NON_EMPLOYEE_DIRECTOR_FEES, payeeClassification: "individual", atc: "WI090", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: NON_EMPLOYEE_DIRECTOR_FEES, payeeClassification: "individual", atc: "WI091", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },

	/* Rentals */
	{ natureOfPayment: RENTALS, payeeClassification: "individual", atc: "WI100", grossIncomeCondition: COND_NONE, taxRate: 0.05 },
	{ natureOfPayment: RENTALS, payeeClassification: "corporate", atc: "WC100", grossIncomeCondition: COND_NONE, taxRate: 0.05 },

	/* Cinematographic film rentals */
	{ natureOfPayment: FILM_RENTALS, payeeClassification: "individual", atc: "WI110", grossIncomeCondition: COND_NONE, taxRate: 0.05 },
	{ natureOfPayment: FILM_RENTALS, payeeClassification: "corporate", atc: "WC110", grossIncomeCondition: COND_NONE, taxRate: 0.05 },

	/* Certain contractors */
	{ natureOfPayment: CERTAIN_CONTRACTORS, payeeClassification: "individual", atc: "WI120", grossIncomeCondition: COND_NONE, taxRate: 0.02 },
	{ natureOfPayment: CERTAIN_CONTRACTORS, payeeClassification: "corporate", atc: "WC120", grossIncomeCondition: COND_NONE, taxRate: 0.02 },

	/* Estate and trust beneficiaries */
	{ natureOfPayment: ESTATE_TRUST_DISTRIBUTIONS, payeeClassification: "individual", atc: "WI130", grossIncomeCondition: COND_NONE, taxRate: 0.15 },

	/* Broker commissions and real estate service practitioners */
	{ natureOfPayment: BROKER_COMMISSIONS, payeeClassification: "individual", atc: "WI139", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: BROKER_COMMISSIONS, payeeClassification: "individual", atc: "WI140", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: BROKER_COMMISSIONS, payeeClassification: "corporate", atc: "WC139", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: BROKER_COMMISSIONS, payeeClassification: "corporate", atc: "WC140", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Medical practitioners */
	{ natureOfPayment: MEDICAL_PRACTITIONER_FEES, payeeClassification: "individual", atc: "WI151", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: MEDICAL_PRACTITIONER_FEES, payeeClassification: "individual", atc: "WI150", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },
	{ natureOfPayment: MEDICAL_PRACTITIONER_FEES, payeeClassification: "corporate", atc: "WC151", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: MEDICAL_PRACTITIONER_FEES, payeeClassification: "corporate", atc: "WC150", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* General Professional Partnership partners */
	{ natureOfPayment: GPP_PARTNER_PAYMENTS, payeeClassification: "individual", atc: "WI152", grossIncomeCondition: COND_LE_720K, taxRate: 0.1 },
	{ natureOfPayment: GPP_PARTNER_PAYMENTS, payeeClassification: "individual", atc: "WI153", grossIncomeCondition: COND_GT_720K, taxRate: 0.15 },

	/* Credit card companies */
	{ natureOfPayment: CREDIT_CARD_PAYMENTS, payeeClassification: "individual", atc: "WI156", grossIncomeCondition: COND_NONE, taxRate: 0.005 },
	{ natureOfPayment: CREDIT_CARD_PAYMENTS, payeeClassification: "corporate", atc: "WC156", grossIncomeCondition: COND_NONE, taxRate: 0.005 },

	/* Government overtime services */
	{ natureOfPayment: GOVT_OVERTIME_PAYMENTS, payeeClassification: "individual", atc: "WI159", grossIncomeCondition: COND_NONE, taxRate: 0.15 },

	/* NGAs / LGUs to suppliers of goods */
	{ natureOfPayment: NGA_GOODS_SUPPLIERS, payeeClassification: "individual", atc: "WI640", grossIncomeCondition: COND_NONE, taxRate: 0.01 },
	{ natureOfPayment: NGA_GOODS_SUPPLIERS, payeeClassification: "corporate", atc: "WC640", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* NGAs / LGUs to suppliers of services */
	{ natureOfPayment: NGA_SERVICE_SUPPLIERS, payeeClassification: "individual", atc: "WI157", grossIncomeCondition: COND_NONE, taxRate: 0.02 },
	{ natureOfPayment: NGA_SERVICE_SUPPLIERS, payeeClassification: "corporate", atc: "WC157", grossIncomeCondition: COND_NONE, taxRate: 0.02 },

	/* Top withholding agents to suppliers of goods */
	{ natureOfPayment: TWA_GOODS_SUPPLIERS, payeeClassification: "individual", atc: "WI158", grossIncomeCondition: COND_NONE, taxRate: 0.01 },
	{ natureOfPayment: TWA_GOODS_SUPPLIERS, payeeClassification: "corporate", atc: "WC158", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* Top withholding agents to suppliers of services */
	{ natureOfPayment: TWA_SERVICE_SUPPLIERS, payeeClassification: "individual", atc: "WI160", grossIncomeCondition: COND_NONE, taxRate: 0.02 },
	{ natureOfPayment: TWA_SERVICE_SUPPLIERS, payeeClassification: "corporate", atc: "WC160", grossIncomeCondition: COND_NONE, taxRate: 0.02 },

	/* Sales representatives and marketing agents */
	{ natureOfPayment: SALES_AGENT_COMMISSIONS, payeeClassification: "individual", atc: "WI515", grossIncomeCondition: COND_LE_3M, taxRate: 0.05 },
	{ natureOfPayment: SALES_AGENT_COMMISSIONS, payeeClassification: "individual", atc: "WI516", grossIncomeCondition: COND_GT_3M, taxRate: 0.1 },

	/* Embalmers */
	{ natureOfPayment: EMBALMER_PAYMENTS, payeeClassification: "individual", atc: "WI530", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* Pre-need companies to funeral parlors */
	{ natureOfPayment: PRE_NEED_FUNERAL_PAYMENTS, payeeClassification: "individual", atc: "WI535", grossIncomeCondition: COND_NONE, taxRate: 0.01 },
	{ natureOfPayment: PRE_NEED_FUNERAL_PAYMENTS, payeeClassification: "corporate", atc: "WC535", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* Refinery tolling fees */
	{ natureOfPayment: REFINERY_TOLLING_FEES, payeeClassification: "individual", atc: "WI540", grossIncomeCondition: COND_NONE, taxRate: 0.05 },
	{ natureOfPayment: REFINERY_TOLLING_FEES, payeeClassification: "corporate", atc: "WC540", grossIncomeCondition: COND_NONE, taxRate: 0.05 },

	/* Agricultural supplier products */
	{ natureOfPayment: AGRICULTURAL_SUPPLIER_PAYMENTS, payeeClassification: "individual", atc: "WI610", grossIncomeCondition: COND_CUMULATIVE_300K, taxRate: 0.01 },
	{ natureOfPayment: AGRICULTURAL_SUPPLIER_PAYMENTS, payeeClassification: "corporate", atc: "WC610", grossIncomeCondition: COND_CUMULATIVE_300K, taxRate: 0.01 },

	/* Minerals and quarry resources */
	{ natureOfPayment: MINERAL_PURCHASES, payeeClassification: "individual", atc: "WI630", grossIncomeCondition: COND_NONE, taxRate: 0.05 },
	{ natureOfPayment: MINERAL_PURCHASES, payeeClassification: "corporate", atc: "WC630", grossIncomeCondition: COND_NONE, taxRate: 0.05 },

	/* Bangko Sentral ng Pilipinas gold purchases */
	{ natureOfPayment: BSP_GOLD_PURCHASES, payeeClassification: "individual", atc: "WI632", grossIncomeCondition: COND_NONE, taxRate: 0.01 },
	{ natureOfPayment: BSP_GOLD_PURCHASES, payeeClassification: "corporate", atc: "WC632", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* MERALCO refunds, active contracts */
	{ natureOfPayment: MERALCO_ACTIVE_CONTRACT_REFUNDS, payeeClassification: "individual", atc: "WI650", grossIncomeCondition: COND_NONE, taxRate: 0.15 },
	{ natureOfPayment: MERALCO_ACTIVE_CONTRACT_REFUNDS, payeeClassification: "corporate", atc: "WC650", grossIncomeCondition: COND_NONE, taxRate: 0.15 },

	/* MERALCO refunds, terminated contracts */
	{ natureOfPayment: MERALCO_TERMINATED_CONTRACT_REFUNDS, payeeClassification: "individual", atc: "WI651", grossIncomeCondition: COND_NONE, taxRate: 0.15 },
	{ natureOfPayment: MERALCO_TERMINATED_CONTRACT_REFUNDS, payeeClassification: "corporate", atc: "WC651", grossIncomeCondition: COND_NONE, taxRate: 0.15 },

	/* Meter deposit interest, MERALCO residential and general service */
	{ natureOfPayment: MERALCO_METER_DEPOSIT_INTEREST_RESIDENTIAL, payeeClassification: "individual", atc: "WI660", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.1 },
	{ natureOfPayment: MERALCO_METER_DEPOSIT_INTEREST_RESIDENTIAL, payeeClassification: "corporate", atc: "WC660", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.1 },

	/* Meter deposit interest, MERALCO non-residential */
	{ natureOfPayment: MERALCO_METER_DEPOSIT_INTEREST_NON_RESIDENTIAL, payeeClassification: "individual", atc: "WI661", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.15 },
	{ natureOfPayment: MERALCO_METER_DEPOSIT_INTEREST_NON_RESIDENTIAL, payeeClassification: "corporate", atc: "WC661", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.15 },

	/* Meter deposit interest, other distribution utilities residential and general service */
	{ natureOfPayment: DU_METER_DEPOSIT_INTEREST_RESIDENTIAL, payeeClassification: "individual", atc: "WI662", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.1 },
	{ natureOfPayment: DU_METER_DEPOSIT_INTEREST_RESIDENTIAL, payeeClassification: "corporate", atc: "WC662", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.1 },

	/* Meter deposit interest, other distribution utilities non-residential */
	{ natureOfPayment: DU_METER_DEPOSIT_INTEREST_NON_RESIDENTIAL, payeeClassification: "individual", atc: "WI663", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.15 },
	{ natureOfPayment: DU_METER_DEPOSIT_INTEREST_NON_RESIDENTIAL, payeeClassification: "corporate", atc: "WC663", grossIncomeCondition: COND_ELECTRICITY_200KWH, taxRate: 0.15 },

	/* Political parties and campaign contributions */
	{ natureOfPayment: ELECTION_CAMPAIGN_PAYMENTS, payeeClassification: "individual", atc: "WI680", grossIncomeCondition: COND_NONE, taxRate: 0.05 },
	{ natureOfPayment: ELECTION_CAMPAIGN_PAYMENTS, payeeClassification: "corporate", atc: "WC680", grossIncomeCondition: COND_NONE, taxRate: 0.05 },

	/* Real Estate Investment Trust */
	{ natureOfPayment: REIT_INCOME_PAYMENTS, payeeClassification: "corporate", atc: "WC690", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* Interest on other debt instruments */
	{ natureOfPayment: DEBT_INSTRUMENT_INTEREST, payeeClassification: "individual", atc: "WI710", grossIncomeCondition: COND_NONE, taxRate: 0.15 },
	{ natureOfPayment: DEBT_INSTRUMENT_INTEREST, payeeClassification: "corporate", atc: "WC710", grossIncomeCondition: COND_NONE, taxRate: 0.15 },

	/* Locally produced raw sugar */
	{ natureOfPayment: RAW_SUGAR_PAYMENTS, payeeClassification: "individual", atc: "WI720", grossIncomeCondition: COND_NONE, taxRate: 0.01 },
	{ natureOfPayment: RAW_SUGAR_PAYMENTS, payeeClassification: "corporate", atc: "WC720", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* Joint ventures, suppliers of goods */
	{ natureOfPayment: JOINT_VENTURE_GOODS, payeeClassification: "individual", atc: "WI770", grossIncomeCondition: COND_NONE, taxRate: 0.01 },
	{ natureOfPayment: JOINT_VENTURE_GOODS, payeeClassification: "corporate", atc: "WC770", grossIncomeCondition: COND_NONE, taxRate: 0.01 },

	/* Joint ventures, suppliers of services */
	{ natureOfPayment: JOINT_VENTURE_SERVICES, payeeClassification: "individual", atc: "WI780", grossIncomeCondition: COND_NONE, taxRate: 0.02 },
	{ natureOfPayment: JOINT_VENTURE_SERVICES, payeeClassification: "corporate", atc: "WC780", grossIncomeCondition: COND_NONE, taxRate: 0.02 },

	/* Joint venture co-venturer share */
	{ natureOfPayment: CO_VENTURER_SHARE, payeeClassification: "corporate", atc: "WC790", grossIncomeCondition: COND_NONE, taxRate: 0.15 },

	/* E-marketplace operators */
	{ natureOfPayment: E_MARKETPLACE_REMITTANCES, payeeClassification: "individual", atc: "WI820", grossIncomeCondition: COND_NONE, taxRate: 0.005 },
	{ natureOfPayment: E_MARKETPLACE_REMITTANCES, payeeClassification: "corporate", atc: "WC820", grossIncomeCondition: COND_NONE, taxRate: 0.005 },

	/* Digital financial services providers */
	{ natureOfPayment: DIGITAL_FINANCIAL_SERVICES_REMITTANCES, payeeClassification: "individual", atc: "WI830", grossIncomeCondition: COND_NONE, taxRate: 0.005 },
	{ natureOfPayment: DIGITAL_FINANCIAL_SERVICES_REMITTANCES, payeeClassification: "corporate", atc: "WC830", grossIncomeCondition: COND_NONE, taxRate: 0.005 },

	/* Motor vehicle manufacturers and direct importers */
	{ natureOfPayment: MOTOR_VEHICLE_MANUFACTURER_PAYMENTS, payeeClassification: "individual", atc: "WI840", grossIncomeCondition: COND_NONE, taxRate: 0.005 },
	{ natureOfPayment: MOTOR_VEHICLE_MANUFACTURER_PAYMENTS, payeeClassification: "corporate", atc: "WC840", grossIncomeCondition: COND_NONE, taxRate: 0.005 },

	/* Medicine and pharmaceutical manufacturers */
	{ natureOfPayment: MEDICINE_MANUFACTURER_PAYMENTS, payeeClassification: "individual", atc: "WI850", grossIncomeCondition: COND_NONE, taxRate: 0.005 },
	{ natureOfPayment: MEDICINE_MANUFACTURER_PAYMENTS, payeeClassification: "corporate", atc: "WC850", grossIncomeCondition: COND_NONE, taxRate: 0.005 },

	/* Fuel manufacturers and direct importers */
	{ natureOfPayment: FUEL_MANUFACTURER_PAYMENTS, payeeClassification: "individual", atc: "WI860", grossIncomeCondition: COND_NONE, taxRate: 0.005 },
	{ natureOfPayment: FUEL_MANUFACTURER_PAYMENTS, payeeClassification: "corporate", atc: "WC860", grossIncomeCondition: COND_NONE, taxRate: 0.005 },
] as const satisfies readonly ExpandedWithholdingTaxRow[]

function normalize(value: string): string {
	return value.trim().replace(/\s+/g, " ").toLowerCase()
}

/** Look up a single row by ATC code (case-insensitive). */
export function findWithholdingAtc(atc: string): ExpandedWithholdingTaxRow | undefined {
	const key = atc.trim().toUpperCase()
	return EXPANDED_WITHHOLDING_TAX.find(row => row.atc === key)
}

export type WithholdingResolution =
	| { readonly status: "resolved"; readonly row: ExpandedWithholdingTaxRow }
	| {
			readonly status: "ambiguous"
			readonly candidates: readonly ExpandedWithholdingTaxRow[]
	  }
	| { readonly status: "not_found" }

/**
 * Resolve the ATC and rate for a payment.
 *
 * Several natures of payment have two variants that differ only by the gross income
 * condition, so omitting `grossIncomeCondition` can return `ambiguous` instead of
 * guessing a rate.
 */
export function resolveWithholding(input: {
	readonly payeeClassification: PayeeClassification
	readonly natureOfPayment: string
	readonly grossIncomeCondition?: string
}): WithholdingResolution {
	const nature = normalize(input.natureOfPayment)
	const condition = input.grossIncomeCondition ? normalize(input.grossIncomeCondition) : null
	const candidates = EXPANDED_WITHHOLDING_TAX.filter(
		row =>
			row.payeeClassification === input.payeeClassification &&
			normalize(row.natureOfPayment) === nature &&
			(condition === null || normalize(row.grossIncomeCondition) === condition)
	)
	if (candidates.length === 1) return { status: "resolved", row: candidates[0]! }
	if (candidates.length > 1) return { status: "ambiguous", candidates }
	return { status: "not_found" }
}

/** Distinct natures of payment for one payee classification, in source order. */
export function listWithholdingNatures(classification: PayeeClassification): string[] {
	return [
		...new Set(
			EXPANDED_WITHHOLDING_TAX.filter(row => row.payeeClassification === classification).map(
				row => row.natureOfPayment
			)
		),
	]
}

/** Format a rate the way the database stores it, e.g. 0.05 -> "0.0500". */
export function withholdingRateString(rate: number): string {
	if (!Number.isFinite(rate) || rate < 0) throw new Error("Invalid withholding tax rate")
	return rate.toFixed(4)
}
