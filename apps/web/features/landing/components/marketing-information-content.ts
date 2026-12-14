import type { ApplicantDocumentKind } from "@repo/contracts"

export const informationPageCopy = {
	howItWorks: {
		eyebrow: "How it works",
		title: "From onboarding to e-invoices",
		description:
			"Create an account and submit your documents for review. Approval unlocks your accounting workspace.",
	},
	pricing: {
		eyebrow: "Pricing",
		title: "Free onboarding. Plans for e-invoicing.",
		description:
			"Getting started with invoices.ph is free. For e-invoicing plans, contact us and we'll recommend the right setup for your business.",
	},
	faq: {
		eyebrow: "invoices.ph",
		title: "FAQs",
		description:
			"Answers to common questions about invoices.ph, grouped by topic. Select a question to expand the answer.",
	},
	about: {
		eyebrow: "About",
		title: "Your e-invoicing provider",
		description:
			"invoices.ph is one of the first 10 BIR-accredited e-invoicing providers in the Philippines. We help businesses get ready for BIR electronic invoicing.",
	},
	privacy: {
		title: "Privacy Policy",
		description: "invoices.ph, operated by Quanby Solutions, Inc.",
		updated: "Effective date: December 8, 2026 · Last updated: December 13, 2026",
	},
	terms: {
		title: "Terms of Use",
		updated: "invoices.ph, operated by Quanby Solutions, Inc. · Last updated: December 12, 2026",
	},
}

export const howItWorksSteps = [
	{
		title: "Create an account",
		description: "Sign in after creating your account to open and save your application.",
	},
	{
		title: "Submit your details and documents",
		description:
			"Fill in your business and contact details at invoices.ph/onboarding. Upload your BIR Certificate of Registration (Form 2303) and your representative’s valid government ID.",
	},
	{
		title: "We review your submission",
		description:
			"Sign in to track the review. If our team asks for changes, update and resubmit your application there.",
	},
	{
		title: "Open your accounting workspace",
		description:
			"When our team approves your application, you can open your workspace and set up e-invoicing.",
	},
	{
		title: "PTI and EIS Certification",
		description:
			"Before your first e-invoice you need a Permit to Issue (PTI) Electronic Invoice from your RDO or Large Taxpayer Office. EIS Certification follows within 6 months of the PTI. We support you through both.",
	},
	{
		title: "Ready for the deadline",
		description: "You issue BIR-compliant electronic invoices before December 31, 2026.",
	},
]

export const documentChecklist = [
	{ kind: "bir-registration", title: "BIR Certificate of Registration (BIR Form 2303)" },
	{ kind: "representative-id", title: "Valid government ID of the authorized representative" },
	{ kind: "system-details", title: "Invoicing system details and branch list" },
	{ kind: "cas-permit", title: "CAS/CBA Acknowledgement Certificate or Permit to Use (if any)" },
	{ kind: "representative-authority", title: "Proof of authority of the representative" },
	{ kind: "business-registration", title: "SEC, DTI or CDA registration" },
	{ kind: "business-permit", title: "Mayor's or business permit (current year)" },
	{ kind: "provider-certification", title: "Provider or developer certification" },
	{ kind: "sample-invoice", title: "Sample invoice from your current system" },
] satisfies { kind: ApplicantDocumentKind; title: string }[]

export const pricingPlans = [
	{
		title: "Free",
		description: "For any Philippine business that wants to get ready for BIR e-invoicing.",
		items: [
			"Online onboarding form and document upload",
			"Review of your documents by our team",
			"Application status and requests for changes in your account",
			"Accounting workspace access after approval",
		],
	},
	{
		title: "Contact us",
		description:
			"Plans depend on your business size, branches and invoicing setup. Talk to us for a quote.",
		items: [
			"Issuing electronic invoices to your customers",
			"Preparing sales data for the BIR EIS",
			"Support with your PTI Electronic Invoice and EIS Certification",
			"Ongoing support from our team",
		],
	},
]

export const aboutParagraphs = [
	"invoices.ph is operated by Quanby Solutions, Inc. We work with businesses that need to issue electronic invoices under the BIR's e-invoicing rules, which come from the TRAIN Law and the Ease of Paying Taxes (EOPT) Act and are implemented through RR No. 11-2025, RR No. 26-2025 and RMC No. 98-2026.",
	"As your e-invoicing provider, we help you issue structured electronic invoices to your customers, prepare sales data for the BIR's EIS, and support you through EIS Certification.",
]

export const aboutDisclaimer =
	"invoices.ph is not the Bureau of Internal Revenue. Learn more about our operator at"

export const aboutCards = [
	{
		title: "Built for BIR e-invoicing",
		description:
			"We help Philippine businesses issue electronic invoices and prepare for the BIR's Electronic Invoicing System (EIS) requirements before the December 31, 2026 deadline.",
	},
	{
		title: "Free onboarding",
		description:
			"Sign in and submit your details for review. Track the application from your account.",
	},
	{
		title: "Support 24/7",
		description:
			"Ask the assistant on this site any time, email support@invoices.ph, or track your support ticket online.",
	},
]

export const faqTopics: {
	id: string
	title: string
	questions: { question: string; answer: string; href?: string; linkLabel?: string }[]
}[] = [
	{
		id: "deadline",
		title: "Compliance dates and who must comply",
		questions: [
			{
				question: "What is BIR e-invoicing?",
				answer:
					"It is issuing invoices electronically, in a structured digital format that computers can read, instead of on paper or by typing them in Word or Excel. The BIR's rules come from Sections 237 and 237-A of the Tax Code, implemented by RR No. 8-2022, RR No. 11-2025 (as amended by RR No. 26-2025) and RMC No. 98-2026.",
			},
			{
				question: 'What does "EIS" mean?',
				answer:
					"EIS stands for the BIR's Electronic Invoicing/Receipting System, which stores and processes the sales data that taxpayers send to the BIR. It also appears in \"EIS Certification\", the BIR's online testing of whether a taxpayer's system can extract, process and transmit sales data. The certification portal is",
				href: "https://eis-cert.bir.gov.ph",
				linkLabel: "https://eis-cert.bir.gov.ph",
			},
			{
				question: "What is the deadline for e-invoicing?",
				answer:
					"Covered taxpayers, except Micro taxpayers, must issue electronic invoices on or before December 31, 2026. RR No. 26-2025 extended the earlier period to this date, and it allows the Commissioner to extend it further. As of the sources checked on Dec 8, 2026, no further extension was found.",
			},
			{
				question: "Who must issue e-invoices by December 31, 2026?",
				answer:
					"Four groups, excluding Micro taxpayers: (1) Small, Medium and Large taxpayers in e-commerce or internet transactions; (2) taxpayers under the Large Taxpayers Service; (3) Large taxpayers under the EOPT Act; and (4) taxpayers using a CAS, CBA with electronic invoicing, or other invoicing software.",
			},
			{
				question: "Who is exempt, and who comes later?",
				answer:
					"Micro taxpayers (gross sales below PHP 3 million) are exempt from mandatory e-invoicing, but may adopt it voluntarily. Exporters, registered business enterprises with tax incentives, and POS users come later, through separate regulations. If they also belong to a covered group, the December 31, 2026 deadline applies.",
			},
			{
				question: "Can I switch to e-invoices even if I'm not required to?",
				answer:
					"Yes. Taxpayers not required to comply by December 31, 2026 may adopt e-invoicing voluntarily, as long as they get a Permit to Issue (PTI) Electronic Invoice from their RDO.",
			},
			{
				question: "Does the deadline cover my branches?",
				answer:
					"Yes. If your business has registered branches, the requirement applies to the business as a whole, so the head office and all branches must issue e-invoices. The head office and each branch get a PTI with the same PTI number.",
			},
			{
				question: "Is issuing e-invoices the same as reporting sales to the BIR?",
				answer:
					"No. Issuing e-invoices to customers and electronically reporting sales to the BIR are separate obligations. The December 31, 2026 deadline is for issuing e-invoices. Electronic sales reporting starts only after the BIR issues separate implementing rules.",
			},
		],
	},
	{
		id: "rules",
		title: "Permits and e-invoice rules",
		questions: [
			{
				question: "What is a Permit to Issue (PTI) Electronic Invoice?",
				answer:
					"It is the BIR's authority for you to issue electronic invoices through a registered and compliant invoicing system. You need it before your first e-invoice. You file it with your RDO or Large Taxpayer Office, and the BIR evaluates it within 20 working days of receiving complete documents.",
			},
			{
				question: "Is my CAS Permit to Use or Acknowledgement Certificate enough?",
				answer:
					"No. A Permit to Use or Acknowledgement Certificate for a CAS lets you use that system, but it does not by itself authorize you to issue electronic invoices. You still need a PTI Electronic Invoice.",
			},
			{
				question: "What is EIS Certification, and when is it due?",
				answer:
					"It is the BIR's online testing of your e-invoicing system's ability to extract, process and transmit sales data. It has five mandatory tests, or seven with an API callback. You must get it within 6 months from the issuance of your PTI, or your PTI can be revoked.",
			},
			{
				question: "What counts as a valid e-invoice?",
				answer:
					"All three must be true: it is generated by a registered, approved or accredited system in a structured electronic format; it is sent to the buyer electronically (email, online viewing, QR code, app or web); and its data can be extracted and sent to the BIR. Invoices made in Word, Excel or Google Sheets, and photos or scans of paper invoices, do not qualify.",
			},
			{
				question: "Do I still have to give a printed invoice if my customer asks?",
				answer:
					"Yes. If the buyer asks for a printed copy of the e-invoice, the seller must provide one. You may also print copies for reference, as long as the original was generated electronically and meets the rules.",
			},
			{
				question: "How do I correct a mistake on an e-invoice?",
				answer:
					"An issued e-invoice cannot be deleted, altered or modified. If the amount is too high, issue a Credit Note/Memo that refers to the original. If it is too low, issue a new e-invoice. Detailed rules on sales adjustments will come in a separate issuance.",
			},
			{
				question: "What if my system goes down?",
				answer:
					"Issue a BIR-authorized manual invoice for each sale. Once the system is back, replace each manual invoice with an e-invoice that shows the manual invoice's reference number. Downtime does not excuse you from issuing an invoice for every sale.",
			},
		],
	},
	{
		id: "onboarding",
		title: "Onboarding with invoices.ph",
		questions: [
			{
				question: "What documents do I need to onboard with invoices.ph?",
				answer:
					"Required: your BIR Certificate of Registration (Form 2303) and a valid government ID of your authorized representative. Other documents, such as SEC/DTI registration, mayor's permit, system details and a sample invoice, are optional for now. The BIR has not yet published its PTI document checklist.",
			},
			{
				question: "Is invoices.ph onboarding free?",
				answer:
					"Yes. Create an account and sign in. Complete your business details, upload your documents, and agree to the privacy notice before submitting.",
			},
			{
				question: "What happens after I submit my onboarding?",
				answer:
					"Our team reviews the application. Sign in to see the status, make any requested changes, and open your accounting workspace after approval.",
			},
			{
				question: "Is invoices.ph a BIR-accredited e-invoicing provider?",
				answer:
					"invoices.ph, operated by Quanby Solutions, Inc., is one of the first 10 BIR-accredited e-invoicing providers in the Philippines. invoices.ph is not the BIR.",
			},
			{
				question: "How is my data protected when I upload documents?",
				answer:
					"You agree to our privacy notice before you submit. Your files are kept in private storage and are available to you after sign-in and to authorized reviewers. Under RMC No. 110-2026, accredited providers must meet BIR data privacy and cybersecurity requirements, and your books, records and invoices remain yours.",
			},
		],
	},
]

type LegalSection = { title: string; paragraphs?: string[]; items?: string[] }

export const privacySections: LegalSection[] = [
	{
		title: "1. Who we are",
		paragraphs: [
			'invoices.ph is operated by Quanby Solutions, Inc. ("Quanby", "we", "us"). We are the personal information controller for the personal data described in this policy. This policy explains what personal data we collect through invoices.ph, the onboarding form, our chat assistant and our support channels, why we collect it, and the choices and rights you have.',
			"We handle personal data in line with the Data Privacy Act of 2012 (Republic Act No. 10173), its Implementing Rules and Regulations, and relevant issuances of the National Privacy Commission (NPC).",
			"Contact:",
		],
		items: [
			"Email: support@invoices.ph",
			"Data Protection Officer: Crisma Maxwell (contact via support@invoices.ph)",
			"Address: 4F DOSC Bldg., Landco Kapantawan, Legazpi City, 4500 Albay, Philippines",
		],
	},
	{
		title: "2. Personal data we collect",
		items: [
			"Onboarding details. When you use the e-invoicing onboarding form, we collect business details (registered name, trade name, TIN and branch code, RDO, registered address, taxpayer size, which BIR e-invoicing categories apply to you, number of branches, and your invoicing system) and contact person details (name, position, email address and phone number).",
			"Uploaded documents. Documents you upload during onboarding or send us by email, which may include your BIR Certificate of Registration (BIR Form 2303), a valid government ID of your authorized representative, proof of authority (for example a Special Power of Attorney or Secretary's Certificate), business registration documents, permits, and sample invoices. These documents can contain personal data such as names, signatures, ID numbers and addresses.",
			"Chat and assistant conversations. Messages you send through the chat assistant on invoices.ph, and any details you choose to share in them.",
			"Support emails and tickets. Emails you send to support@invoices.ph, contact form submissions, and the tickets our support desk creates from them, including attachments and replies.",
			"Technical data and cookies. Basic technical information such as IP address, browser and device type, and pages visited, plus cookies or similar technologies needed to run the site (for example to keep a chat session or remember that you dismissed a notice).",
		],
	},
	{
		title: "Google sign-in",
		paragraphs: [
			"When you choose Continue with Google, Google shares your name, email address, email verification status, Google account identifier, and profile picture URL if available. We save these details to create your invoices.ph account, recognize you when you sign in again, and display your name and profile picture. Authorized reviewers can see your name and email address when reviewing an onboarding application you submit.",
			"We record the permissions you grant for your basic Google identity and profile. We use Google's sign-in tokens to complete authentication and discard the tokens afterward. Your account details are stored with our hosting provider and follow the retention rules below.",
			"You can remove invoices.ph access from your Google Account. To request deletion of Google sign-in data stored by invoices.ph, contact support@invoices.ph.",
		],
	},
	{
		title: "3. Why we use your data",
		paragraphs: ["We use personal data to:"],
		items: [
			"Process your onboarding for BIR electronic invoicing, review your documents, and contact you about your submission.",
			"Provide e-invoicing services to you as your e-invoicing provider, including setting up and supporting your e-invoicing.",
			"Comply with BIR requirements and other laws, including requirements that apply to e-invoicing and to us as a service provider.",
			"Provide support, answer your questions, and follow up on tickets and chats.",
			"Keep the site secure and prevent abuse.",
			"Improve our services, using aggregated information where possible.",
		],
	},
	{
		title: "4. Who we share data with",
		paragraphs: [
			"We share personal data only when needed, and we ask our service providers to protect it:",
		],
		items: [
			"Hosting providers that run the invoices.ph website, databases and private file storage.",
			"Email services used to send and receive email (GoDaddy).",
			"The AI answers provider that helps power the chat assistant's answers.",
			"The Bureau of Internal Revenue (BIR) and other government authorities, when you ask us to submit your application or documents, or when the law requires it.",
			"Professional advisers (for example legal or accounting advisers), when necessary.",
		],
	},
	{
		title: "5. Where and how we store your data",
		paragraphs: [
			"Uploaded onboarding documents are kept in private storage and are available to the applicant after sign-in and to authorized reviewers. We use access controls and secure connections to protect data.",
		],
	},
	{
		title: "6. How long we keep your data",
		paragraphs: [
			"We keep personal data only as long as needed for the purposes above, or as long as the law requires. Saved onboarding drafts remain available under your account while needed to complete your application.",
		],
	},
	{
		title: "7. Your rights",
		paragraphs: ["Under the Data Privacy Act, you have the right to:"],
		items: [
			"be informed about how your personal data is processed;",
			"access your personal data;",
			"object to processing, subject to legal limits;",
			"have inaccurate or incomplete data corrected;",
			"have your data erased or blocked in certain cases;",
			"receive your data in a commonly used format (data portability);",
			"be indemnified for damages from inaccurate, incomplete, outdated, false, unlawfully obtained or unauthorized use of your data;",
			"file a complaint with the National Privacy Commission.",
		],
	},
	{
		title: "8. Complaints to the National Privacy Commission",
		paragraphs: [
			"If you are not satisfied with how we handle your personal data, you may file a complaint with the National Privacy Commission: https://privacy.gov.ph.",
		],
	},
	{
		title: "9. Changes to this policy",
		paragraphs: [
			'We may update this policy from time to time. We will post the updated version on this page and change the "Last updated" date. If a change is significant, we will take reasonable steps to let you know.',
		],
	},
	{
		title: "10. Contact us",
		paragraphs: [
			"Questions about this policy or your personal data: Quanby Solutions, Inc. (operating invoices.ph)",
			"Email: support@invoices.ph",
			"Data Protection Officer: Crisma Maxwell (contact via support@invoices.ph)",
			"Address: 4F DOSC Bldg., Landco Kapantawan, Legazpi City, 4500 Albay, Philippines",
		],
	},
]

export const termsSections: LegalSection[] = [
	{
		title: "1. About these terms",
		paragraphs: [
			"These terms apply when you use invoices.ph, including the free onboarding form, the Help Center, the chat assistant and our support channels. By using the site, you agree to these terms.",
		],
	},
	{
		title: "2. Accounts and workspace access",
		paragraphs: [
			"Sign in before submitting an application. Access to the accounting workspace requires approval by the invoices.ph team.",
		],
	},
	{
		title: "3. Our services",
		paragraphs: [
			"invoices.ph is an e-invoicing provider. Onboarding is free. Our team reviews the business details and documents you submit to decide whether to approve your workspace access. Workspace approval does not grant a BIR permit or certification.",
			"invoices.ph is not the Bureau of Internal Revenue (BIR). BIR rules, deadlines and decisions are set by the BIR.",
		],
	},
	{
		title: "4. Your responsibilities",
		items: [
			"Give accurate and complete information and documents.",
			"Only upload documents you are authorized to share.",
			"Keep your reference numbers and any access links private.",
		],
	},
	{
		title: "5. Fees",
		paragraphs: [
			"Onboarding is free. Fees for e-invoicing plans, if any, will be agreed with you before any service starts. See the Pricing page or contact us.",
		],
	},
	{
		title: "6. Acceptable use",
		paragraphs: [
			"Do not misuse the site, try to access data that is not yours, upload harmful files, or use the site for unlawful purposes.",
		],
	},
	{
		title: "7. Privacy",
		paragraphs: [
			"Our Privacy Policy explains how we handle personal data under the Data Privacy Act of 2012 (RA 10173).",
		],
	},
	{
		title: "8. Information on this site",
		paragraphs: [
			"Help articles and FAQs summarize BIR issuances for general information. They are not legal or tax advice. Always check the official BIR issuances.",
		],
	},
	{
		title: "9. Changes",
		paragraphs: ["We may update these terms. The latest version will be posted on this page."],
	},
	{ title: "10. Contact", paragraphs: ["Questions about these terms: support@invoices.ph."] },
]
