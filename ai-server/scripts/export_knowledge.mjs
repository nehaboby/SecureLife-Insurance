// Writes one Markdown file per insurance plan (from the React app's catalog) plus a claims guide
// into ai-server/knowledge. Run from the project root:  node ai-server/scripts/export_knowledge.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_CATEGORIES, SEED_PRODUCTS } from '../../src/data/catalogSeed.js';
import { CLAIM_TYPES } from '../../src/data/claimTypes.js';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'knowledge');
const inr = (n) => 'Rs ' + Number(n).toLocaleString('en-IN');
const nice = (c) => c.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (x) => x.toUpperCase());
const cat = Object.fromEntries(SEED_CATEGORIES.map((c) => [c.code, c]));

mkdirSync(join(out, 'products'), { recursive: true });
for (const p of SEED_PRODUCTS) {
  const travel = p.categoryCode === 'TRAVEL';
  const md = `---
title: ${p.name}
product: ${p.code}
category: ${p.categoryCode}
type: product
---
# ${p.name}

## Overview
${p.name} is a ${cat[p.categoryCode].name} plan. ${p.tagline}. ${p.description}

## Eligibility and limits
- Sum insured: ${inr(p.minSumInsured)} to ${inr(p.maxSumInsured)}
${travel ? '- Cover is bought per trip' : `- Policy term: ${p.minTermYears} to ${p.maxTermYears} years`}
- Entry age: ${p.minEntryAge} to ${p.maxEntryAge} years
- Waiting period: ${p.waitingPeriodDays ? p.waitingPeriodDays + ' days from the policy start date' : 'none'}

## Key features
${p.features.map((f) => '- ' + f).join('\n')}

## What is covered (inclusions)
${p.inclusions.map((i) => `- ${i.title}: ${i.description}`).join('\n')}

## What is not covered (exclusions)
${p.exclusions.map((i) => `- ${i.title}: ${i.description}`).join('\n')}
`;
  writeFileSync(join(out, 'products', `${p.code.toLowerCase()}.md`), md);
}

let claims = `---
title: Claims guide - claim types and required documents
type: claims
---
# Claims guide

Claims can only be filed on policies that are ACTIVE or RENEWAL_PENDING (maturity claims also on EXPIRED life policies, from 30 days before maturity).
After a claim is submitted the customer must upload every required document. A Claims Officer cannot verify a claim while documents are missing, and may request additional documents.
Claim status flow: SUBMITTED, then UNDER_REVIEW. The officer may move it to DOCUMENTS_REQUIRED; once the customer uploads them it becomes DOCUMENTS_SUBMITTED. Then APPROVED or REJECTED. Approved claims go to PROCESSING, then SETTLED (payout by bank transfer), then CLOSED.
`;
for (const c of SEED_CATEGORIES) {
  claims += `\n## ${c.name} claims\n`;
  for (const t of CLAIM_TYPES.filter((x) => x.category === c.code)) {
    claims += `- ${t.label} (${t.code}): documents needed: ${t.docs.map(nice).join(', ')}\n`;
  }
}
writeFileSync(join(out, 'claims-guide.md'), claims);
console.log(`Wrote ${SEED_PRODUCTS.length} product files and claims-guide.md to ${out}`);
