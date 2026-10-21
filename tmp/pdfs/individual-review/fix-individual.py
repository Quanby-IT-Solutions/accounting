from pathlib import Path
p=Path('apps/web/app/(site)/(workspace)/accounting/bir-forms')
def upd(slug,changes):
 f=p/(slug+'-pdf.ts');s=f.read_text()
 for old,new in changes:
  if old not in s: print('MISSING',slug,old[:80])
  else:s=s.replace(old,new)
 f.write_text(s)
upd('1701',[
 ('const TAXPAYER_X = 321.5','const TAXPAYER_X = 328.15'),('const SPOUSE_X = 453','const SPOUSE_X = 462.34'),('const AMOUNT_WIDTH = 133','const AMOUNT_WIDTH = 134.1'),
 ('[472.9, 490.8, 506.6, 524.5, 541.8, 558.7, 574.5, 590.8, 608.2, 624.5]','[481.39, 498.43, 515.47, 533.83, 550.99, 568.03, 585.19, 602.23, 619.39, 636.46]'),
 ('379.8, 129.5, 639.8','328.63, 269.81, 652.42'),
 ('[795.6, 811.4, 827.7]','[791.26, 807.22, 823.2]'),
 ('fieldBottom: 263.8','fieldBottom: 269.21'),('4), 263.8','4), 269.21'),
 ('fieldBottom: 289.8','fieldBottom: 295.49'),('fieldBottom: 318.4','fieldBottom: 324.65'),('fieldBottom: 344.4','fieldBottom: 351.41'),
 ('fieldBottom: 850.7','fieldBottom: 849.48'),('115.2, 850.7','134.9, 849.48'),
 ('equalCells(554.9, 595.8, 2), 737','equalCells(569.74, 598.44, 2), 739.3'),
 ('fieldBottom: 191.3','fieldBottom: 194.78'),('fieldBottom: 214','fieldBottom: 209.54'),('fieldBottom: 231.5','fieldBottom: 227.78'),
 ('[378.6, 409.7]','[385.85, 417.77]'),('bottom - 15.2','bottom - 15.96'),
 ('[435.7, 450.5]','[443.45, 459.43]'),
 ('taxpayerComp.gross, 467.3','taxpayerComp.gross, 477.07'),('spouseComp.gross, TAXPAYER_X, AMOUNT_WIDTH, 485.7','spouseComp.gross, TAXPAYER_X, AMOUNT_WIDTH, 494.83'),
 ('taxpayerComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 467.3','taxpayerComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 477.07'),('spouseComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 485.7','spouseComp.withheld, SPOUSE_X, AMOUNT_WIDTH, 494.83'),
 ('[comp.gross, 538.4]','[comp.gross, 532.15]'),('[comp.nonTaxable, 553.8]','[comp.nonTaxable, 548.11]'),('[comp.taxable, 569.1]','[comp.taxable, 564.07]'),('[comp.taxDue, 585.5]','[comp.taxDue, 580.03]'),
 ('623.5, 639.5, 655.5, 670.1, 685.9, 711.4, 726.2, 742, 757.8, 775.7, 792, 822.6, 838.5, 854.5,\n\t\t\t870.1, 886.4, 901.7, 917.5,','619.03, 635.02, 650.98, 666.94, 682.9, 708.46, 724.42, 740.38, 756.34, 782.02, 797.98, 822.48, 837.24, 852,\n\t\t\t866.88, 881.64, 898.08, 918.6,'),
 ('276.7, 822.6','285.6, 822.48'),('276.7, 838.5','285.6, 837.24'),
 ('[131.1, 158.7, 174.5, 192.3, 208.7, 225, 241.3]','[133.46, 161.42, 177.38, 196.22, 212.18, 228.14, 245.06]'),('276.7, 158.7','285.6, 161.42'),
 ('270.4, 286.3, 302.2, 318.1, 334, 349.9, 365.8, 381.7, 397.6, 413.5, 429.4, 445.3, 461.2, 477.1,\n\t\t493, 508.9, 540.7, 556.6, 572.5, 588.4,','275.33, 291.29, 307.25, 323.21, 339.17, 355.13, 371.09, 387.05, 403.01, 418.97, 434.93, 450.79, 466.75, 482.71,\n\t\t498.67, 514.63, 541.99, 559.15, 576.19, 593.35,'),
 ('ordinaryDeductions, 608','ordinaryDeductions, 609.31'),('265, 588.5','278.5, 593.35'),
 ('[654.7, 668.9] : [710.9, 726.6]','[649.3, 665.26] : [707.86, 723.82]'),
 ('row.legalBasis, 321.5, 133','row.legalBasis, 328.75, 134.67'),('row.amount), 453, 133','row.amount), 463.78, 134.67'),
 ('\n\t\t\t453,\n\t\t\t133,\n\t\t\tparty === "taxpayer" ? 685.3 : 742.9','\n\t\t\t463.78,\n\t\t\t134.67,\n\t\t\tparty === "taxpayer" ? 681.22 : 739.78'),
 ('[grad.grossIncome, 789.9]','[grad.grossIncome, 789.46]'),('[grad.ordinaryDeductions, 805.9]','[grad.ordinaryDeductions, 805.42]'),('[Math.max(0, grad.grossIncome - grad.ordinaryDeductions), 821.9]','[Math.max(0, grad.grossIncome - grad.ordinaryDeductions), 821.28]'),
 ('[221.4, 236.7, 251, 265.3, 280]','[224.9, 239.78, 254.54, 269.33, 284.21]'),
 ('307.1 + index * 14.75','[313.37, 328.13, 342.89, 357.77, 372.53, 387.29, 402.17, 416.93, 431.69, 446.57][index]!'),
 ('[488, 504.5, 519.4, 535, 551, 567, 582.5, 609.7, 625.5, 641]','[485.83, 502.99, 517.87, 532.63, 547.39, 562.15, 577.03, 605.71, 622.75, 637.66]'),
 ('reconciliation.netIncomePerBooks), 680','reconciliation.netIncomePerBooks), 676.42'),('[699, 716, 733]','[701.02, 715.78, 730.54]'),('result.totalBeforeDeductions, 749','result.totalBeforeDeductions, 745.42'),('[771, 786]','[769.9, 784.66]'),('[811, 826]','[809.14, 823.92]'),('result.deductions, 840','result.deductions, 838.8'),('result.netTaxableIncome, 856','result.netTaxableIncome, 853.68'),('138, 425.1','154, 431.69'),
 ])
# Amount locations are measured from the template row/tick boundaries.
upd('1701a',[
 ('[458.5, 476.5, 494.5, 513, 531, 549, 567, 585, 603, 621]','[450.31, 468.55, 486.79, 505.15, 523.39, 541.63, 559.87, 578.11, 596.35, 614.59]'),
 ('computed: ComputedPartyTax, x: number','computed: ComputedPartyTax, x: number'),('drawPageOneAmounts(page, font, taxpayer, 365.1)','drawPageOneAmounts(page, font, taxpayer, 358.51)'),('drawPageOneAmounts(page, font, spouse, 480.6)','drawPageOneAmounts(page, font, spouse, 478.9)'),('value, x, 115, bottoms','value, x, 119.4, bottoms'),
 ('407.2, 122.5, 639.2','358.51, 239.93, 632.86'),('131.5,','126.14,'),
 ('fieldBottom: 309.5','fieldBottom: 308.09'),('fieldBottom: 338.5','fieldBottom: 337.13'),('fieldBottom: 370.8','fieldBottom: 366.29'),
 ('equalCells(554.9, 595.8, 2), 734.7','equalCells(569.74, 598.44, 2), 723.22'),
 ('[780.5, 798.8, 817]','[777.46, 795.7, 813.96]'),('fieldBottom: 850','fieldBottom: 842.52'),('115.2, 850','119.54, 842.52'),
 ('const taxX = 365.5','const taxX = 356.23'),('const spouseX = 480.7','const spouseX = 477.7'),('value, x, 115.3, bottom','value, x, 120.74, bottom'),
 ('[amountValue(grad.sales), 164]','[amountValue(grad.sales), 159.62]'),('[amountValue(grad.returns), 181]','[amountValue(grad.returns), 176.66]'),('[computed.graduated.netSales, 198]','[computed.graduated.netSales, 193.58]'),('[computed.graduated.osd, 215]','[computed.graduated.osd, 210.5]'),('[computed.graduated.netIncome, 232]','[computed.graduated.netIncome, 227.42]'),('[amountValue(grad.other1Amount), 262]','[amountValue(grad.other1Amount), 256.58]'),('[amountValue(grad.other2Amount), 280]','[amountValue(grad.other2Amount), 274.85]'),('[amountValue(grad.gppShare), 296]','[amountValue(grad.gppShare), 291.77]'),('[computed.graduated.totalOtherIncome, 312]','[computed.graduated.totalOtherIncome, 307.73]'),('[computed.graduated.totalTaxableIncome, 328]','[computed.graduated.totalTaxableIncome, 323.69]'),('[computed.graduated.taxDue, 345]','[computed.graduated.taxDue, 339.65]'),
 ('[amountValue(eight.sales), 374]','[amountValue(eight.sales), 369.41]'),('[amountValue(eight.returns), 391]','[amountValue(eight.returns), 386.45]'),('[computed.eightPercent.netSales, 408]','[computed.eightPercent.netSales, 403.37]'),('[amountValue(eight.other1Amount), 438]','[amountValue(eight.other1Amount), 432.41]'),('[amountValue(eight.other2Amount), 456]','[amountValue(eight.other2Amount), 450.67]'),('[computed.eightPercent.totalOtherIncome, 472]','[computed.eightPercent.totalOtherIncome, 467.71]'),('[computed.eightPercent.totalTaxableIncome, 486]','[computed.eightPercent.totalTaxableIncome, 484.63]'),('[computed.eightPercent.reduction, 509]','[computed.eightPercent.reduction, 504.07]'),('[computed.eightPercent.taxableIncome, 526]','[computed.eightPercent.taxableIncome, 520.99]'),('[computed.eightPercent.taxDue, 543]','[computed.eightPercent.taxDue, 537.91]'),
 ('[amountValue(credits.priorYearExcess), 570]','[amountValue(credits.priorYearExcess), 565.75]'),('[amountValue(credits.firstThreeQuarterPayments), 586]','[amountValue(credits.firstThreeQuarterPayments), 581.71]'),('[amountValue(credits.firstThreeQuarterWithheld), 602]','[amountValue(credits.firstThreeQuarterWithheld), 597.67]'),('[amountValue(credits.fourthQuarterWithheld), 618]','[amountValue(credits.fourthQuarterWithheld), 613.63]'),('[amountValue(credits.previouslyFiled), 634]','[amountValue(credits.previouslyFiled), 629.59]'),('[amountValue(credits.foreignTaxCredits), 650]','[amountValue(credits.foreignTaxCredits), 645.58]'),('[amountValue(credits.otherAmount), 666]','[amountValue(credits.otherAmount), 661.42]'),('[computed.totalCredits, 682]','[computed.totalCredits, 677.38]'),('[computed.netTaxPayable, 699]','[computed.netTaxPayable, 694.42]'),
 ('\n\t\t262,','\n\t\t256.58,'),('\n\t\t280,','\n\t\t274.85,'),('337.7, 438','337.7, 432.41'),('337.7, 456','337.7, 450.67'),('337.7, 666','337.7, 661.42'),
 ('fieldBottom: 109.5','fieldBottom: 107.66'),('fieldBottom: 800','fieldBottom: 798.46'),('fieldBottom: 817','fieldBottom: 813.36'),('fieldBottom: 833','fieldBottom: 831.12'),
 ])
