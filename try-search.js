// Try a search from the terminal:  node try-search.js "kaveria tradng"
import { readFileSync } from 'node:fs';
import { parseCsv } from './src/csv.js';
import { buildIndex, searchCompanies } from './src/search.js';

const query = process.argv.slice(2).join(' ');
const csv = readFileSync(new URL('./data/companies.csv', import.meta.url), 'utf8');
const { kind, results, suggestions } = searchCompanies(query, buildIndex(parseCsv(csv)));

const show = ({ company: c, field, typos }) => {
  console.log(`  ${c.name}${c.old_name ? `  (previously ${c.old_name})` : ''}`);
  console.log(`    ${c.company_number} | ${c.state} | ${c.status} | ${c.incorporated}`);
  console.log(`    matched on ${field}${typos ? `, ${typos} letter change(s)` : ''}`);
};

console.log(`\nSearch: "${query}"\nType of match: ${kind}\nResults: ${results.length}\n`);
results.slice(0, 10).forEach(show);
if (results.length > 10) console.log(`  ...and ${results.length - 10} more`);
if (suggestions.length) {
  console.log('Suggestions (not matches):');
  suggestions.slice(0, 5).forEach(show);
}
