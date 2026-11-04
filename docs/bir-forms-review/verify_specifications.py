"""Check BIR specification coverage/arithmetic. Does not test the application."""
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from hashlib import sha256
from pathlib import Path
import json
import re
import sys

DOCS = Path(__file__).resolve().parent
ROOT = DOCS.parent.parent
ERRORS = []


def require(condition, message):
    if not condition:
        ERRORS.append(message)


catalog = (ROOT / 'apps/web/features/accounting-fmis/bir-form-catalog.ts').read_text(encoding='utf-8')
slugs = re.findall(r'\bslug: "([\w-]+)"', catalog)
require(len(slugs) == len(set(slugs)) == 21, 'Catalog must contain exactly 21 distinct forms')
slugs = set(slugs)

manifest = json.loads((DOCS / 'template-manifest.json').read_text(encoding='utf-8'))
require({x['formType'] for x in manifest['templates']} == slugs, 'Template/form coverage mismatch')
require(len(manifest['templates']) == 21, 'Duplicate/missing template records')
actual_pdfs = {p.resolve() for p in (ROOT / 'apps/web/public/bir-forms').glob('*.pdf')}
require({(ROOT / x['path']).resolve() for x in manifest['templates']} == actual_pdfs, 'PDF inventory mismatch')
for item in manifest['templates']:
    target = ROOT / item['path']
    require(target.exists(), f'Missing template: {target}')
    if target.exists():
        require(sha256(target.read_bytes()).hexdigest() == item['sha256'], f'Template changed: {item["formType"]}')

sections = ['Assessment', 'Existing input contract appendix', 'Implementation contract v1']
subsections = ['Supported scenario and source completeness', 'Exact mapping and calculation behavior',
               'Required code changes', 'Blocking and review behavior',
               'Executable acceptance requirements', 'PDF completion requirement']
owners = Counter()
routes = ROOT / 'apps/web/app/(site)/(workspace)/accounting/bir-forms'
for slug in sorted(slugs):
    path = DOCS / f'{slug}.md'
    require(path.exists(), f'Missing note: {slug}')
    if not path.exists():
        continue
    content = path.read_text(encoding='utf-8')
    for heading in sections:
        require(f'## {heading}\n' in content, f'{slug}: missing section {heading}')
    for heading in subsections:
        require(f'### {heading}\n' in content, f'{slug}: missing contract subsection {heading}')
    require(content.count('## Implementation contract v1') == 1, f'{slug}: duplicated contract')
    owner = re.search(r'\*\*Owner:\*\* Developer ([AB])', content)
    require(owner is not None, f'{slug}: missing owner')
    if owner:
        owners[owner[1]] += 1
    require((routes / f'{slug}-model.ts').exists(), f'{slug}: missing model')
    require((routes / f'{slug}-pdf.ts').exists(), f'{slug}: missing renderer')
require(owners == Counter(A=11, B=10), f'Owner distribution incorrect: {owners}')

assignment = (DOCS / 'developer-assignment.md').read_text(encoding='utf-8')
tickets = re.findall(r'^\| FORM-([\w-]+) \| ([AB]) \|', assignment, re.M)
require(len(tickets) == 21, 'Assignment must have 21 form ticket rows')
require({form.lower() for form, _ in tickets} == slugs, 'Assignment form coverage mismatch')
for code, owner in tickets:
    note = (DOCS / f'{code.lower()}.md').read_text(encoding='utf-8')
    require(f'**Owner:** Developer {owner}' in note, f'{code}: assignment owner mismatch')
    require(f'**Ticket:** FORM-{code}' in note, f'{code}: assignment ticket mismatch')

link_count = 0
for path in DOCS.glob('*.md'):
    content = path.read_text(encoding='utf-8')
    links = re.findall(r'\]\(<([^>]+)>\)', content) + re.findall(r'\]\((?!<)([^)]+)\)', content)
    for target in links:
        if target.startswith(('http:', 'https:')):
            continue
        relative, _, anchor = target.partition('#')
        linked = (path.parent / relative).resolve() if relative else path
        link_count += 1
        require(linked.exists(), f'{path.name}: missing link target {target}')
        if linked.exists() and re.fullmatch(r'L\d+', anchor):
            require(int(anchor[1:]) <= len(linked.read_text(encoding='utf-8').splitlines()),
                    f'{path.name}: invalid source line {target}')
        elif linked.exists() and anchor and linked.suffix == '.md':
            headings = re.findall(r'^#{1,6} (.+)$', linked.read_text(encoding='utf-8'), re.M)
            anchors = {re.sub(r'[^\w\- ]', '', h.lower()).replace(' ', '-') for h in headings}
            require(anchor in anchors, f'{path.name}: invalid heading anchor {target}')


def graduated_2023(value):
    """Explicit fixture table, not a live legal-rule lookup."""
    brackets = [(250000, 0, 0), (400000, 250000, '0.15'), (800000, 400000, '0.20'),
                (2000000, 800000, '0.25'), (8000000, 2000000, '0.30')]
    bases = [0, 0, 22500, 102500, 402500]
    for (upper, lower, rate), base in zip(brackets, bases):
        if value <= Decimal(upper):
            return Decimal(base) + max(Decimal(0), value - Decimal(lower)) * Decimal(rate)
    return Decimal(2202500) + (value - Decimal(8000000)) * Decimal('0.35')


fixtures = json.loads((DOCS / 'calculation-fixtures.json').read_text(encoding='utf-8'))
cases = fixtures['cases']
require(len(cases) == 21 and {x['formType'] for x in cases} == slugs, 'Calculation case coverage mismatch')
calculation_count = 0
for case in cases:
    env = {k: Decimal(v) for k, v in case['inputs'].items()}
    precision = Decimal(1).scaleb(-case['precision'])
    require(bool(case['assumptions']), f'{case["id"]}: assumptions missing')
    require({x['name'] for x in case['steps']} == set(case['expected']), f'{case["id"]}: unasserted calculation')
    for step in case['steps']:
        operands = [env[x] for x in step['args']]
        op = step['op']
        if op == 'sum':
            value = sum(operands, Decimal(0))
        elif op == 'subtract':
            value = operands[0] - operands[1]
        elif op == 'multiply':
            value = operands[0] * operands[1]
        elif op == 'percent':
            value = operands[0] * operands[1] / Decimal(100)
        elif op == 'max':
            value = max(operands)
        elif op == 'graduated2023':
            value = graduated_2023(operands[0])
        else:
            raise ValueError(f'Unknown fixture operation: {op}')
        env[step['name']] = value.quantize(precision, rounding=ROUND_HALF_UP)
        expected = Decimal(case['expected'][step['name']])
        require(env[step['name']] == expected, f'{case["id"]}/{step["name"]}: {value} != {expected}')
        calculation_count += 1

if ERRORS:
    print('\n'.join(ERRORS))
    sys.exit(1)
print(f'PASS: 21 forms/models/renderers/templates/fixtures; assignment A=11/B=10; '
      f'{link_count} local links; 21 template SHA-256 hashes; {calculation_count} arithmetic expectations.')
print('Scope: documentation and example arithmetic only; application and PDF rendering tests not executed.')
