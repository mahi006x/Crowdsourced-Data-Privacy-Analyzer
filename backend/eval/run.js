/**
 * eval/run.js — Run calculateRisk against synthetic scenarios in sites.json.
 *
 * NOTE: All inputs in sites.json are SYNTHETIC. This script is a sanity check
 * for scoring formula behavior and does NOT prove real-world accuracy.
 */

const fs = require('fs');
const path = require('path');
const { calculateRisk } = require('../src/services/riskEngine');

const dataPath = path.join(__dirname, 'sites.json');
const { sites } = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

let matched = 0;
const mismatches = [];

console.log('=== Synthetic Scoring Evaluation (NOT real-world accuracy) ===\n');

for (const site of sites) {
  const result = calculateRisk(site.input);
  const ok = result.riskLevel === site.expectedLevel;
  if (ok) {
    matched++;
  } else {
    mismatches.push({
      domain: site.domain,
      expected: site.expectedLevel,
      actual: result.riskLevel,
      privacyScore: result.privacyScore,
    });
  }

  console.log(
    `${ok ? 'PASS' : 'MISS'}  ${site.domain.padEnd(34)} expected=${site.expectedLevel.padEnd(8)} actual=${result.riskLevel.padEnd(8)} score=${result.privacyScore}`
  );
}

console.log(`\nMatched: ${matched}/${sites.length}`);
if (mismatches.length > 0) {
  console.log('\nMismatches:');
  for (const m of mismatches) {
    console.log(`  - ${m.domain}: expected ${m.expected}, got ${m.actual} (score ${m.privacyScore})`);
  }
}
