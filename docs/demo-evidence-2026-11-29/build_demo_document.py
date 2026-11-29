from pathlib import Path
import json
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image

ROOT = Path(__file__).resolve().parent
SHOTS = ROOT / 'screenshots'
OUT = ROOT / 'QAccounting System Demo Guide.docx'
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.2677), Inches(11.6929)
sec.top_margin, sec.bottom_margin = Inches(.58), Inches(.58)
sec.left_margin = sec.right_margin = Inches(.62)
sec.header_distance = sec.footer_distance = Inches(.22)

for name in ['Normal', 'Title', 'Subtitle', 'Heading 1', 'Heading 2', 'Caption']:
    style = doc.styles[name]
    style.font.name = 'Arial'
    style.font.color.rgb = RGBColor(0,0,0)
    style.paragraph_format.space_after = Pt(6)
    style.paragraph_format.line_spacing = 1.08
doc.styles['Normal'].font.size = Pt(10.5)
doc.styles['Title'].font.size = Pt(25)
doc.styles['Title'].font.bold = True
doc.styles['Subtitle'].font.size = Pt(12)
doc.styles['Heading 1'].font.size = Pt(16)
doc.styles['Heading 1'].paragraph_format.space_before = Pt(0)
doc.styles['Heading 2'].font.size = Pt(12)
doc.styles['Caption'].font.size = Pt(8.5)
doc.styles['Caption'].font.italic = False

header = sec.header.paragraphs[0]
header.text = 'QAccounting system demo guide'
header.runs[0].font.size = Pt(8)
header.runs[0].font.color.rgb = RGBColor(0,0,0)
footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
run = footer.add_run('29 November 2026  |  ')
run.font.size = Pt(8)
field = OxmlElement('w:fldSimple')
field.set(qn('w:instr'), 'PAGE')
footer._p.append(field)

def p(text, bold_prefix=None, style=None):
    para = doc.add_paragraph(style=style)
    prior = para._p.getprevious()
    if prior is not None and prior.tag == qn('w:tbl'):
        para.paragraph_format.space_before = Pt(8)
    if bold_prefix and text.startswith(bold_prefix):
        para.add_run(bold_prefix).bold = True
        para.add_run(text[len(bold_prefix):])
    else:
        para.add_run(text)
    return para

def heading(text):
    return doc.add_heading(text, 1)

def newpage():
    doc.add_page_break()

def shot(name, caption, width=7.0, max_height=7.7):
    path = SHOTS / name
    im = Image.open(path)
    w, h = im.size
    shown_width = min(width, max_height*w/h)
    para = doc.add_paragraph()
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    para.paragraph_format.space_after = Pt(3)
    para.paragraph_format.keep_with_next = True
    pic = para.add_run().add_picture(str(path), width=Inches(shown_width))
    pic._inline.docPr.set('descr', caption)
    cap = p(caption, style='Caption')
    cap.paragraph_format.space_after = Pt(7)

def table(headers, rows, widths):
    t = doc.add_table(rows=1, cols=len(headers))
    t.autofit = False
    for col, width in zip(t.columns,widths):
        col.width = Inches(width)
    for cell, text, width in zip(t.rows[0].cells,headers,widths):
        cell.width= Inches(width)
        cell.text=text
        sh=OxmlElement('w:shd'); sh.set(qn('w:fill'),'E7EDF3'); cell._tc.get_or_add_tcPr().append(sh)
    rep=OxmlElement('w:tblHeader'); t.rows[0]._tr.get_or_add_trPr().append(rep)
    for row in rows:
        cells=t.add_row().cells
        for cell,text,width in zip(cells,row,widths):
            cell.width=Inches(width); cell.text=str(text)
    for ri,row in enumerate(t.rows):
        trpr=row._tr.get_or_add_trPr()
        nosplit=OxmlElement('w:cantSplit'); trpr.append(nosplit)
        for ci,cell in enumerate(row.cells):
            cell.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            pr=cell._tc.get_or_add_tcPr()
            mar=OxmlElement('w:tcMar')
            for side in ['top','left','bottom','right']:
                x=OxmlElement('w:'+side); x.set(qn('w:w'),'75'); x.set(qn('w:type'),'dxa'); mar.append(x)
            pr.append(mar)
            borders=OxmlElement('w:tcBorders')
            for side in ['top','left','bottom','right']:
                x=OxmlElement('w:'+side); x.set(qn('w:val'),'single'); x.set(qn('w:sz'),'4'); x.set(qn('w:color'),'D9D9D9'); borders.append(x)
            pr.append(borders)
            for para in cell.paragraphs:
                para.paragraph_format.space_after=Pt(0)
                para.paragraph_format.line_spacing=1.05
                if ci==0: para.alignment=WD_ALIGN_PARAGRAPH.CENTER
                for run in para.runs:
                    run.font.size=Pt(9)
                    if ri==0: run.bold=True
    return t

def invoice_page(title, ref, filename, talk, limitation):
    newpage(); heading(title)
    p(ref,style='Subtitle')
    shot(filename,'Actual QAccounting document renderer using synthetic data at staging source commit 8a1fead2. This is a local output example, not an issued invoice.',width=5.40,max_height=7.64)
    p('Say: '+talk, 'Say:')
    p('Limit: '+limitation, 'Limit:')

doc.add_paragraph('QAccounting System Demo Guide',style='Title')
p('Invoice checklist screenshots and presenter notes',style='Subtitle')
p('Prepared 29 November 2026 for a demonstration of invoice items n through 14c and the BIR EIS certification integration. The guide also shows the automatic posting control and a three dot action menu requested earlier.')
p('Use the screenshots for the demo, and use the short Say paragraphs as your speaking notes. Every checklist item is mapped below. Features with no completed workflow are identified openly.')
shot('staging-dashboard.jpg','S1  Actual staging dashboard at qcas.quanbyit.com captured on 29 November 2026.',max_height=4.0)
p('Evidence sources',style='Heading 2')
p('Staging screens are captures of the running application. Local invoice and report examples use the actual application renderers with synthetic data. Local component previews show application code with fixed test state. They do not prove live posting, delivery or BIR acceptance.')
p('Demo readiness: Staging sign in and the dashboard worked. Invoice records and tax settings did not load, and Sales Return reported missing database setup. Use the labeled examples until those runtime issues are resolved. No live transactions were created for this guide.','Demo readiness:')

newpage(); heading('Checklist coverage for invoice content')
p('Read the evidence label before presenting a feature. Local means implemented output or code without a verified live transaction. Partial means the stated limitation remains. The labels are demo status, not a compliance certification.')
table(['Prompt','Requested behavior','Evidence'],[
('n','Four VAT sales and tax totals','I1  Local output'),
('o','VAT Exempt Sales and Zero Rated Sale labels','I2 and I3  Local outputs'),
('p','Prominent EXEMPT marker','I4  Local output'),
('q','Supplementary document input tax notice','I5 and A1  Local outputs'),
('r','Non VAT SSPT and Exempt Sales','I6  Local output'),
('s','Separate creditable withholding tax','I7  Local output'),
('2a','Beneficiary type and identification number','S2  Staging and I8'),
('2b','Separate discount and VAT exemption detail','I9 through I13'),
('Auto a','Per item 5 or 10 or 20 percent benefit','S3 and I9 through I13'),
('Auto b','BNPC weekly threshold and 5 percent','I12  Local output'),
('Auto c','Regular and statutory discounts','I10 to I14  Local outputs'),
('Auto d','Mixed transaction item tax labels','I1  Local output')],[.65,3.75,2.60])
p('The unnumbered automatic discount questions in your prompts are labeled Auto a through Auto d here. Rates require reviewed products and verified beneficiary facts; choosing an ID is not a benefit approval.')
p('Source boundary: Printed examples demonstrate their displayed fields and arithmetic. They do not independently prove entitlement, weekly cumulative controls, accounting treatment or a deployed server version.','Source boundary:')

newpage(); heading('Checklist coverage for workflows and reports')
table(['Prompt','Requested behavior','Evidence'],[
('5a','Group dining discount allocation','S3  Partial'),
('5b','Correct presentation under cited issuances','I9 to I14  Partial'),
('6','Electronic invoice copy to buyer','D1  Manual PDF only'),
('7','Real time buyer delivery','D1  Not implemented'),
('8','Distinct chronological adjustment serials','A1  Partial'),
('9','Offline drafts and server storage controls','S4 and S5  Staging'),
('10','Timestamp reference and online serial','I14  Local output'),
('11','Void refund and return adjustments','A1 and S7  Partial'),
('12','Named adjustment documents','A1  Local output'),
('13','Original invoice reference on adjustment','A1  Local output'),
('14a','VATable exempt and zero rated summary','S6  Staging and R1'),
('14b','Summary of adjustments','R1  Local output'),
('14c','Reports available when required','S6 and R1  Partial'),
('EIS','Automatic EIS transmission and retries','E1  External access pending'),
('Earlier','Automatic posting and three dot actions','S2 and S6  Staging controls')],[.65,3.75,2.60])
p('Buyer delivery and BIR EIS submission are separate. Neither an internal screen refresh nor a PDF download establishes receipt by the buyer or acceptance by BIR.')
p('The adjustment layouts exist, but a known serial number update conflict can block new adjustment posting. The guide does not present that workflow as completed.')

invoice_page('Mixed VAT sales and item classifications','I1  Prompts n and Auto d','renderer-01-mixed-vat-items.png','The invoice identifies each VATable, exempt and zero rated line. It shows VATable Sales 1,000, VAT Amount 120, VAT Exempt Sales 500 and Zero Rated Sales 200, for a total of 1,820.','Saved classifications drive the display. Unknown historical tax treatment must be reviewed; old issued PDFs retain their original content.')
invoice_page('Separate exempt sales invoice','I2  Prompt o','renderer-02-vat-exempt-sale.png','When the entire recorded sale is exempt, the face of the VAT seller invoice prints VAT Exempt Sales.','A zero VAT amount alone does not establish the exemption or change seller registration.')
invoice_page('Separate zero rated sales invoice','I3  Prompt o','renderer-03-zero-rated-sale.png','A separately classified zero rated invoice prints Zero-Rated Sale on its face.','The example shows the output label. Eligibility for zero rating still requires supporting facts.')
invoice_page('Exemption from VAT and percentage tax','I4  Prompt p','renderer-04-fully-exempt-sale.png','The word EXEMPT is prominent when the recorded NONVAT seller and sale facts establish exemption from both taxes.','Ordinary percentage tax sales and mixed SSPT sales do not receive this marker simply because VAT is zero.')
invoice_page('Supplementary document notice','I5  Prompt q','renderer-05-supplementary-receipt-notice.png','The payment receipt conspicuously prints THIS DOCUMENT IS NOT VALID FOR CLAIM OF INPUT TAX in bold.','This is a supplementary receipt. It is separate from the primary sales invoice and from an adjustment serial.')
invoice_page('Non VAT sales subject to percentage tax','I6  Prompt r','renderer-06-nonvat-sspt-exempt.png','The Non VAT invoice separately shows Sales Subject to Percentage Tax of 1,000 and Exempt Sales of 120.','SSPT is the sales base. It is not an extra percentage tax charge added to this buyer total.')
invoice_page('Creditable withholding tax','I7  Prompt s','renderer-07-vat-creditable-withholding.png','Creditable Withholding Tax is a separate deduction. It reduces the amount due once while preserving the sales and VAT bases.','CWT must be entered from applicable supporting facts. A later payment receipt must not deduct it again.')

newpage(); heading('Beneficiary identification and automatic posting')
p('S2  Prompt 2a and the earlier automatic posting request',style='Subtitle')
shot('staging-beneficiary-options.jpg','Actual staging Create Invoice form showing all six beneficiary categories and the automatic posting explanation.',max_height=4.15)
p('Say: The form supports SC, PWD, NAAC or PNSTM, Solo Parent, MOV Awardee and MOV Dependent identification. ID capture is separate from eligibility verification. The heading explains that new online invoices post automatically when validation succeeds.','Say:')
p('Navigate: Source Documents → Invoice → Create Invoice → Beneficiary Identification Type.','Navigate:')
p('Observed: Tax settings failed to load during this capture, so Create and Post was disabled. The screenshot verifies the controls, not a successful posted transaction.','Observed:')
p('Do not demonstrate a real sale from this empty form until the staging setup error is resolved. For invoice output, use the labeled local examples in this guide.')

invoice_page('Beneficiary ID on the invoice','I8  Prompt 2a','renderer-09-pnstm-id-metadata.png','The invoice carries the beneficiary category and recorded identification number. A long PNSTM number wraps within the customer details area.','This synthetic example intentionally has an ID without a statutory benefit. Identification alone does not trigger a discount.')
invoice_page('PWD discount and VAT exemption','I9  Prompts 2b Auto a and Auto c','renderer-10-pwd-twenty-percent.png','For the qualified 1,120 VAT inclusive example, the base is 1,000. The discount is 200 and the VAT exemption is 120, leaving 800 payable.','SC and PWD benefits require verified use and covered products. This printout does not verify a government ID or every legal eligibility condition.')
invoice_page('National athlete and coach discount','I10  Prompts 2b Auto a and Auto c','renderer-11-naac-twenty-percent.png','The NAAC example discounts 20 percent of the 1,000 net VAT base. It retains the original VAT of 120, leaving 920 payable.','This benefit does not automatically receive the SC or PWD VAT exemption. Supporting PNSTM and personal use facts remain required.')
invoice_page('Solo Parent discount','I11  Prompts 2b Auto a and Auto c','renderer-12-solo-parent-ten-percent.png','The qualified child goods example shows a 10 percent discount of 100 and a separate VAT exemption of 120, leaving 900 payable.','Product, child, income and documentary conditions must be verified. This example does not establish a general Solo Parent restaurant discount.')
invoice_page('Basic necessities and prime commodities','I12  Prompt Auto b and discount breakdown','renderer-13-bnpc-mixed-and-weekly-limits.png','The BNPC item receives a 5 percent retail discount of 56 on 1,120 and retains VAT. A separately covered item receives its own 20 percent benefit and applicable VAT exemption.','The weekly limits are 2,500 in eligible purchases and 125 in actual discount. Booklet and outside merchant purchases require verification; the printout is not a demonstration of cumulative cap enforcement.')
invoice_page('Medal of Valor discount example','I13  Prompts 2a 2b and Auto c','renderer-14-mov-retail-discount.png','The MOV output example shows a 20 percent retail discount of 224 on 1,120, VAT of 96 and 896 payable.','This is the implemented policy example. Legal interpretation and entitlement still need review; it is not a BIR or programme approval.')
invoice_page('Regular promotions and offline provenance','I14  Prompts Auto c and 10','renderer-15-promotion-and-offline-reference.png','The stronger regular promotion is used without stacking another statutory discount. Recorded eligible VAT exemption remains separate. The original OFF reference and capture time are retained beside the final invoice number.','The OFF reference is provisional. It does not issue an official invoice offline or renumber invoices already issued online.')

newpage(); heading('Verification and group customer limits')
p('S3  Prompts Auto a 5a and 5b',style='Subtitle')
shot('staging-benefit-verification.jpg','Actual staging form after selecting Senior Citizen and enabling verified benefits. The form requests evidence instead of applying a benefit from the ID alone.',max_height=4.0)
p('Say: Reviewed product classifications and verified beneficiary context determine which lines receive benefits. Companion portions must be entered on separate excluded lines. Ordinary promotions are compared with statutory benefits.','Say:')
p('Group dining: The supported approach is itemized personal consumption for one verified beneficiary per invoice, with companion lines excluded. Separate invoices can be prepared manually. Automatic MEMC, allocation by headcount, multiple beneficiary IDs on one shared bill and automatic splitting are unfinished.','Group dining:')
p('Accounting limit: Individual line pricing and printouts are implemented. Separate statutory discount expense accounting, required tax report gross bases and complete group compliance remain incomplete. Do not describe the examples as full compliance certification under the issuances in prompt 5b.','Accounting limit:')

newpage(); heading('Offline drafts and synchronization')
p('S4 and S5  Prompt 9',style='Subtitle')
shot('staging-offline-status.jpg','S4  Actual staging Network and saved workspace panel. Posting, payments and official issuance require a connection.',max_height=3.7)
shot('staging-offline-draft-form.jpg','S5  Actual staging saved workspace showing the local draft queue and sales invoice draft form. The queue was empty during capture.',max_height=3.7)
p('Say: Drafts stay on this browser first. On reconnect, the open authenticated app validates and synchronizes them, using duplicate protection and a matching server acknowledgement. Final invoice numbers come from the server.','Say:')
p('Limit: Offline official issuance and closed browser delivery are not supported. Browser data cleanup can lose unsynced drafts. The capture does not demonstrate an actual disconnected save and successful sync.','Limit:')

newpage(); heading('Buyer copies and delivery timing')
p('D1  Prompts 6 and 7',style='Subtitle')
p('Current answer: Authorized staff can preview or download the PDF and send it manually. There is no automatic buyer email sender, buyer portal or measured delivery time guarantee.','Current answer:')
shot('staging-beneficiary-options.jpg','Actual staging invoice preview area includes Open full size and Download or Export PDF. This control is for a staff copy; it is not a buyer delivery confirmation.',max_height=4.1)
p('Say: We can obtain the electronic invoice as a PDF. Sending that copy to the buyer is currently a manual step. Automated delivery and a delivery status trail are future work.','Say:')
p('The BIR EIS connector discussed later is designed to send sales data to the certification service when configured. It does not deliver an invoice copy to the customer.')

newpage(); heading('Adjustment documents and invoice references')
p('A1  Prompts 8 11 12 and 13',style='Subtitle')
if (SHOTS/'local-adjustment-document.jpg').exists():
    shot('local-adjustment-document.jpg','Actual application SALES RETURN or CREDIT MEMO renderer with synthetic data. Output capture only; no posting or API operation occurred.',max_height=5.3)
else:
    p('The adjustment renderer sample is included in the screenshot package when available. No live issued adjustment was available to capture.')
p('Say: The supported layouts are VOID ADJUSTMENT DOCUMENT, REFUND ADJUSTMENT DOCUMENT and SALES RETURN / CREDIT MEMO. They use a separate ADJ reference and show ADJUSTS followed by the original invoice number, with an Original Sale section.','Say:')
p('Workflow: Requests specify the source invoice, reason and amounts or returned lines, then follow applicable approval and posting checks. Posted invoices are not edited directly as ordinary drafts.','Workflow:')
p('Limit: A known ADJ pending to final number update conflicts with an immutable database trigger and can block new posting. The current serial is not guaranteed gapless or timestamp ordered. Two person approval segregation is not enforced.','Limit:')

newpage(); heading('VAT reports and three dot actions')
p('S6  Prompts 14a 14c and the earlier action button request',style='Subtitle')
shot('staging-vat-report-breakdown.jpg','Actual staging saved BIR 2550Q review. Part IV separately shows VATable Sales 5,602.67, Output Tax 672.33, Zero Rated Sales 5,100 and Exempt Sales 4,725.',max_height=3.85)
shot('staging-report-actions.jpg','Actual staging BIR 2550Q list with its three dot row action menu opened. The available action is Open.',max_height=3.85)
p('Say: Saved report snapshots are available for review. BIR 2550Q separates the three sales categories and output VAT for its complete quarter. The action menu keeps row actions under three dots.','Say:')
p('Limit: The saved snapshot and current book totals can differ by generation time. One captured menu does not verify every page. There is no universal arbitrary date range assessment report.','Limit:')

newpage(); heading('Sales and adjustment summaries')
p('R1  Prompts 14a 14b and 14c',style='Subtitle')
if (SHOTS/'local-x-reading.jpg').exists():
    shot('local-x-reading.jpg','Actual X Reading print renderer with synthetic terminal and period data. No report was generated or saved in staging.',max_height=6.4)
else:
    p('The source supports X and Z Reading print layouts. No live terminal reading was available to capture during this session.')
p('Say: X-READING CASHIER ACCOUNTABILITY and Z-READING END-OF-DAY CLOSE contain sales totals and separate Voids, Refunds and Returns activity for the selected terminal period. Net Sales is summed from nonvoided invoice headers; it is not a total after subtracting all displayed adjustment activity.','Say:')
p('Limit: These are terminal period reports. There is no standalone all company adjustment summary for any date range. X and Z generation has no Generate Now screen control. Do not run an end of day close just for this demo.','Limit:')

newpage(); heading('BIR EIS certification integration')
p('E1  Latest request for automatic transmission retries and status tracking',style='Subtitle')
if (SHOTS/'local-eis-status-panel.jpg').exists():
    shot('local-eis-status-panel.jpg','Actual BIR EIS status component rendered locally with a fixed configuration required test state. Synthetic preview only; no BIR request or acceptance.',max_height=4.5)
else:
    p('A live EIS status screenshot is unavailable because the staging invoice detail could not be loaded. Do not substitute a fabricated successful BIR response.')
p('Say: The certification connector queues a saved snapshot when an invoice posts, processes it after commit, retries recoverable failures and tracks per document outcomes. The invoice status panel exposes configuration and submission state.','Say:')
p('Timing: The configured worker checks approximately every five seconds. Delivery depends on service availability, valid configuration and retries, so this is near real time processing rather than a guaranteed acceptance deadline.','Timing:')
p('Pending: Certification access, Application ID, approved specification, keys and company configuration are still required. The integration defaults to disabled. No real BIR authentication, acknowledgement or certification acceptance has been verified.','Pending:')
p('A received acknowledgement is not final acceptance. The implementation queries correlated document results. Unsupported mappings are held for review, and drafts do not transmit until online posting.')

newpage(); heading('Staging issues to resolve before the live demo')
p('S7  Actual observations on 29 November 2026',style='Subtitle')
shot('staging-invoice-records-unavailable.jpg','Actual staging Invoice page reports that invoice records could not be loaded.',max_height=3.25)
shot('staging-adjustment-setup-blocker.jpg','Actual staging Sales Return page reports that the database is missing required application setup.',max_height=3.25)
p('The Create Invoice form also reported that products and tax settings could not be loaded, including after a retry. These errors prevented a live invoice detail, EIS panel and adjustment flow capture. The exact server cause was not diagnosed in this screenshot task.')
p('Before the demo: Confirm the deployed backend and required migrations, load the invoice list and tax settings successfully, verify a safe test invoice flow, then replace any local examples with live test tenant screenshots if desired.','Before the demo:')
p('Use the labeled local outputs for presentation until the runtime issues are resolved. Source commit 8a1fead2 was pushed to staging, but the browser captures do not establish the deployed server commit or migration state.')

newpage(); heading('Suggested presenter sequence')
for text in [
    '1. Open the dashboard and explain how invoices, collections, books and BIR forms share the workspace.',
    '2. Show I1 through I7 for the tax totals, required legends, Non VAT split and CWT.',
    '3. Show the beneficiary choices in S2, then the ID and benefit examples I8 through I13.',
    '4. Explain regular promotion comparison and preserved offline references with I14. Show S4 and S5 for local drafts.',
    '5. State the group dining and buyer delivery limits, then show the adjustment reference layout and the X Reading summary.',
    '6. Open the saved 2550Q report and its three dot action menu. Explain the supported quarter and terminal scopes.',
    '7. Finish with EIS certification preparation, retries and status tracking. State that actual certification access and acceptance remain pending.'
]: p(text)
p('Evidence package',style='Heading 2')
p('The accompanying screenshots folder contains the original captures and the 15 local invoice PDF examples. Renderer manifests identify their source and synthetic fixtures. This guide excludes credentials and private keys.')
p('This document records what can be shown and what remains incomplete. It is a demonstration guide, not a claim of BIR certification or complete regulatory compliance.')

doc.core_properties.title='QAccounting System Demo Guide'
doc.core_properties.subject='Invoice checklist screenshots and presenter notes'
doc.core_properties.author='QAccounting'
doc.core_properties.keywords='QAccounting demo invoice tax discounts offline adjustments EIS'
doc.save(OUT)
print(OUT)
print('Explicit pages',1+sum(1 for x in doc._element.iter(qn('w:br')) if x.get(qn('w:type'))=='page'))
