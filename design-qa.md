# BIR Form 0605 Modal Design QA

- Source visual truth: `/var/folders/gp/8mn3sdb94dl00q2ybjqz29fw0000gn/T/codex-clipboard-ff38c70f-8ff3-4ea9-9e67-476306eb4952.png`
- Implementation screenshot: `/tmp/bir-0605-updated-reference-viewport.png`
- Combined comparison: `/tmp/bir-0605-design-comparison.png`
- Focused PDF render: `/Users/tonzxzzz/apps/quanby/financial/inventory/tmp/pdfs/0605-verification/filled-0605-larger-font-1.png`
- Desktop viewport: 1708 x 972 CSS pixels at device scale factor 1
- Mobile viewport: 390 x 844 CSS pixels at device scale factor 1
- Source pixels: 3420 x 2224, including Chrome browser chrome
- Implementation pixels: 1708 x 972
- State: Create BIR Form modal open with all sample data populated and live PDF preview rendered

## Full-view comparison evidence

The reference and implementation were placed in the same side-by-side comparison artifact. The implementation intentionally changes the original near-even split to the requested 40% form / 60% preview split. Browser measurements report a 39.999% form share and a 60.001% preview share. The form remains the left panel and the preview remains the right panel.

The reference is shown in the light theme while the available in-app Browser follows the current dark theme. Component tokens, borders, hierarchy, and behavior remain consistent with the application's theme system; this is an expected theme difference rather than layout drift.

## Focused-region comparison evidence

The first PDF page was rendered at 300 DPI and inspected at full resolution. Every sample value remains inside its printed target:

- DLN, PSIC, and PSOC align with the official-use header.
- Year ended, due date, return period, TIN, RDO, ZIP, and payment dates align to their segmented cells.
- Checkbox marks sit inside their printed boxes.
- Taxpayer, address, payment computation, signatory, and Part III values remain within their fields.
- The larger overlay type stays legible without clipping.
- Page 2 is pixel-identical to the supplied template.

## Required fidelity surfaces

- Fonts and typography: overlay defaults increased from 8 to 9 points; compact values increased from 7 to 8 points; total amount increased to 10 points; segmented values increased from 7 to 8 points; checkbox marks increased from 8 to 9 points. Long values still shrink only when necessary to stay inside their boxes.
- Spacing and layout rhythm: desktop columns measure 40/60 with a consistent gap; all field grids resolve to one or two columns only; mobile stacks without horizontal overflow.
- Colors and visual tokens: existing application tokens are preserved in both light and dark themes.
- Image quality and asset fidelity: the original BIR PDF is used directly and remains sharp in the embedded browser preview and 300-DPI render.
- Copy and content: all 40 printable controls open with realistic sample data, and all original section labels remain unchanged.

## Findings

No actionable P0, P1, or P2 mismatches remain.

## Comparison history

1. Earlier implementation: form and preview were close to an even split, several field groups used three or four columns, defaults were mostly blank, and overlays used smaller type.
2. Fixes: changed the tracks to 2fr/3fr, reduced every field grid to two columns maximum, populated all printable controls, and increased overlay sizes.
3. Post-fix evidence: browser measurement confirms the 40/60 split and maximum two columns; desktop and mobile screenshots show no clipping or horizontal overflow; the 300-DPI PDF render shows aligned, readable values.

## Follow-up polish

None required for the requested scope.

final result: passed
