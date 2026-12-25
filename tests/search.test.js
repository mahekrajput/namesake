// Run with: npm test
// Every company used here is a real row in data/companies.csv.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/csv.js';
import { buildIndex, letterChanges, searchCompanies, toWords } from '../src/search.js';

const companies = parseCsv(readFileSync(new URL('../data/companies.csv', import.meta.url), 'utf8'));
const index = buildIndex(companies);
const search = (query) => searchCompanies(query, index);
const numbers = (matches) => matches.map((m) => m.company.company_number);

// "Udayan Chemicals Pvt Ltd" -> "udayan chemicals"
const core = (name) =>
  toWords(name).filter((w) => !['private', 'limited', 'india'].includes(w)).join(' ');
const matchedCores = (results) => [...new Set(results.map((m) => core(m.company[m.field])))];

test('data: all 600 rows load with unique registration numbers', () => {
  assert.equal(companies.length, 600);
  assert.equal(new Set(companies.map((c) => c.company_number)).size, 600);
});

// ---------- Exact and similar names ----------

test('exact name: all five identically named companies come first', () => {
  const { kind, results } = search('Kaveriya Trading Private Limited');
  assert.equal(kind, 'direct');
  assert.deepEqual(numbers(results.slice(0, 5)).sort(), [
    'U34950MH2019PTC101370', 'U36548UP1993PTC155348', 'U50182KA1985PTC129592',
    'U66002MH2011PTC161650', 'U80190KA2024PTC165760',
  ]);
  assert.equal(results[5].company.name, 'Kaveriya Trading India Private Limited');
});

test('exact name: every one of the 600 names puts an identical name first', () => {
  for (const { name } of companies) {
    const { kind, results } = search(name);
    const same = companies.filter((c) => toWords(c.name).join() === toWords(name).join()).length;
    assert.equal(kind, 'direct', name);
    for (const m of results.slice(0, same)) {
      assert.equal(toWords(m.company.name).join(), toWords(name).join(), name);
    }
  }
});

test('exact name: no result has a different brand or industry word', () => {
  for (const { name } of companies) {
    assert.deepEqual(matchedCores(search(name).results), [core(name)], name);
  }
});

test('ending: "India" and "Private" decide the order of similar names', () => {
  assert.equal(search('Vasundhra Agro India Limited').results[0].company.name, 'Vasundhra Agro India Limited');
  assert.equal(search('Vasundhra Agro Private Limited').results[0].company.name, 'Vasundhra Agro Private Limited');
});

// ---------- Previous names ----------

test('previous name: finds the renamed company and says why it matched', () => {
  const { results } = search('Everline Foods Pvt Ltd');
  assert.equal(results[0].company.name, 'Quillon Agro India Private Limited');
  assert.equal(results[0].field, 'old_name');
});

test('previous name: a current name ranks above the same previous name', () => {
  const { results } = search('Udayan Healthcare Limited');
  assert.deepEqual(results.slice(0, 3).map((m) => [m.company.name, m.field]), [
    ['Udayan Healthcare Limited', 'name'],
    ['Udayan Healthcare Limited', 'name'],
    ['Vasundhra Packaging Limited', 'old_name'],
  ]);
});

test('previous name: all 90 are findable', () => {
  const renamed = companies.filter((c) => c.old_name);
  assert.equal(renamed.length, 90);
  for (const c of renamed) {
    const hit = search(c.old_name).results.find((m) => m.company === c);
    assert.equal(hit?.field, 'old_name', c.old_name);
  }
});

test('words are never combined from the current and previous names', () => {
  // This company is Quillon Agro, previously Everline Foods. "Quillon Foods" is neither.
  assert.ok(!numbers(search('Quillon Foods').results).includes('U91543WB1991PTC100411'));
});

// ---------- Word order, abbreviations, punctuation, unfinished words ----------

test('reversed words: all 600 names give the same results in the same order', () => {
  for (const { name } of companies) {
    const reversed = name.split(' ').reverse().join(' ');
    assert.deepEqual(numbers(search(reversed).results), numbers(search(name).results), name);
  }
});

test('abbreviations: Pvt, Ltd and (P) mean the same as the full words', () => {
  const expected = numbers(search('Udayan Chemicals Private Limited').results);
  for (const q of ['Udayan Chemicals Pvt Ltd', 'UDAYAN CHEMICALS PVT. LTD.',
    'Udayan Chemicals (P) Ltd', 'Udayan Chemicals P. Ltd']) {
    assert.deepEqual(numbers(search(q).results), expected, q);
  }
});

test('abbreviations: brackets around India make no difference', () => {
  assert.equal(search('girnar infra india limited').results[0].company.name, 'Girnar Infra (India) Limited');
});

test('unfinished words match while typing', () => {
  assert.deepEqual(matchedCores(search('Falconry Chem').results), ['falconry chemicals']);
  assert.deepEqual(matchedCores(search('Kaveriya Trading Priv').results), ['kaveriya trading']);
});

test('spaces: split and joined names both work', () => {
  assert.deepEqual(matchedCores(search('Blue Peak Trading').results), ['bluepeak trading']);
  assert.deepEqual(matchedCores(search('manthanlogistics pvt ltd').results), ['manthan logistics']);
});

// ---------- Misspellings ----------

test('misspellings: only the intended name is returned, marked approximate', () => {
  const examples = {
    'Kaveria Tradng': 'kaveriya trading',
    'Vasundhara Chemicals': 'vasundhra chemicals',
    'Bluepeek Softwear': 'bluepeak software',
    'Zefyrus Logistics': 'zephyrus logistics',
    'Orkidale Steels': 'orchidale steels',
    'Quilon Agro Privet Limted': 'quillon agro',
    'Logistcs Mantan': 'manthan logistics',
  };
  for (const [typed, expected] of Object.entries(examples)) {
    const { kind, results } = search(typed);
    assert.equal(kind, 'approximate', typed);
    assert.deepEqual(matchedCores(results), [expected], typed);
  }
});

test('misspellings: previous names tolerate them too', () => {
  const { results } = search('Everlin Fods');
  assert.ok(results.some((m) => m.company.company_number === 'U91543WB1991PTC100411' && m.field === 'old_name'));
});

test('misspellings: a wrong letter anywhere in any word still finds only that name', () => {
  // Different names that together cover every brand and industry word in the data.
  const covered = new Set();
  for (const name of companies.map((c) => core(c.name))) {
    if (name.split(' ').every((word) => covered.has(word))) continue;
    name.split(' ').forEach((word) => covered.add(word));
    for (let i = 0; i < name.length; i++) {
      if (name[i] === ' ') continue;
      const typed = `${name.slice(0, i)}q${name.slice(i + 1)}`; // one letter replaced by q
      assert.deepEqual(matchedCores(search(typed).results), [name], typed);
    }
  }
  assert.equal(covered.size, 37);
});

// ---------- Misspelled endings: "Private", "Limited" and "India" ----------

test('endings: a misspelled ending is approximate, with its letter changes counted', () => {
  const examples = [
    // typed, expected name, letter changes
    ['Kaveriya Trading Privet Limted', 'Kaveriya Trading Private Limited', 3], // the reported bug
    ['Kaveriya Trading Privet Limited', 'Kaveriya Trading Private Limited', 2],
    ['Kaveriya Trading Private Limted', 'Kaveriya Trading Private Limited', 1],
    ['Kaveriya Trading Pvt Limted', 'Kaveriya Trading Private Limited', 1],
    ['Kaveriya Trading Privaet Limited', 'Kaveriya Trading Private Limited', 1], // two letters swapped
    ['Limted Privet Trading Kaveriya', 'Kaveriya Trading Private Limited', 3], // reversed
    ['Vasundhra Agro Inda Limited', 'Vasundhra Agro India Limited', 1],
    ['Vasundhra Agro Indai Limited', 'Vasundhra Agro India Limited', 1],
    ['Kaveria Trading Private Limted', 'Kaveriya Trading Private Limited', 2], // brand and ending
  ];
  for (const [typed, name, typos] of examples) {
    const { kind, results } = search(typed);
    assert.equal(kind, 'approximate', typed);
    assert.equal(results[0].company.name, name, typed);
    assert.equal(results[0].typos, typos, typed);
  }
});

test('endings: correct, abbreviated or unfinished endings are still direct', () => {
  for (const typed of ['Kaveriya Trading Private Limited', 'Kaveriya Trading Pvt Ltd', 'Kaveriya Trading (P) Ltd.',
    'Kaveriya Trading', 'Kaveriya Trading Priv', 'Kaveriya Trading Private Lim', 'Kaveriya Trading Ind']) {
    const { kind, results } = search(typed);
    assert.equal(kind, 'direct', typed);
    assert.ok(results.every((m) => m.typos === 0), typed);
  }
});

test('endings: misspelling one in any of the 600 names changes the label, not the companies', () => {
  const misspelled = { Private: 'Privte', Limited: 'Limted', India: 'Inda' };
  for (const { name } of companies) {
    const correct = search(name);
    assert.equal(correct.kind, 'direct', name);
    for (const [right, wrong] of Object.entries(misspelled)) {
      if (!name.includes(right)) continue;
      const typed = name.replace(right, wrong);
      const { kind, results } = search(typed);
      assert.equal(kind, 'approximate', typed);
      assert.deepEqual(numbers(results), numbers(correct.results), typed);
    }
  }
});

test('endings: a misspelled ending on a previous name is approximate too', () => {
  const { kind, results } = search('Everline Foods Privet Limted');
  assert.equal(kind, 'approximate');
  assert.deepEqual([results[0].company.name, results[0].field], ['Quillon Agro India Private Limited', 'old_name']);
});

test('endings: misspelled endings do not hide a correctly spelled industry word', () => {
  const { kind, results } = search('Textiles Privet Limted');
  assert.equal(kind, 'approximate');
  assert.deepEqual(new Set(numbers(results)), new Set(numbers(search('Textiles').results)));
});

test('endings: misspelled endings alone are still too general', () => {
  assert.equal(search('Privet Limted').kind, 'too-general');
});

test('endings: a different word is not accepted as a misspelled ending', () => {
  for (const typed of ['Kaveriya Trading United', 'Kaveriya Trading Media']) {
    assert.equal(search(typed).results.length, 0, typed);
  }
});

test('misspellings: approximate matches never appear beside direct matches', () => {
  const { kind, results } = search('Indra');
  assert.equal(kind, 'direct');
  assert.ok(results.every((m) => toWords(m.company[m.field])[0] === 'indrayani')); // not "Infra"
});

test('safety check: words in this data differ by at least three letters', () => {
  // The two-letter allowance relies on this. If new data breaks it, review the allowance.
  const words = [...new Set(companies.flatMap((c) => `${core(c.name)} ${core(c.old_name)}`.trim().split(' ')))];
  for (const a of words) for (const b of words) if (a < b) assert.ok(letterChanges(a, b) >= 3, `${a}/${b}`);
});

// ---------- Unrelated searches ----------

test('unrelated names return nothing at all', () => {
  for (const q of ['Tata Steels', 'Reliance Industries', 'Infosys', 'Mahindra Logistics', 'Evergreen Foods',
    'Mantra Foods', 'Goods Trading', 'Blue Star', 'Training', 'Tracking', 'Indian Oil']) {
    const { kind, results, suggestions } = search(q);
    assert.deepEqual([kind, results.length, suggestions.length], ['none', 0, 0], q);
  }
});

test('one correct word is a suggestion, not a result', () => {
  const { kind, results, suggestions } = search('Kaveriya Motors');
  assert.equal(kind, 'none');
  assert.equal(results.length, 0);
  assert.ok(suggestions.length > 0 && suggestions.every((m) => m.company[m.field].startsWith('Kaveriya')));
});

test('general or empty searches do not list companies', () => {
  assert.equal(search('Private Limited').kind, 'too-general');
  assert.equal(search('Pvt. Ltd.').kind, 'too-general');
  for (const q of ['', '   ', '???', 'a']) assert.equal(search(q).kind, 'empty', q);
});

// ---------- Registration numbers ----------

test('number: every full number, and its last six digits, finds one company', () => {
  for (const c of companies) {
    assert.deepEqual(numbers(search(c.company_number).results), [c.company_number]);
    assert.deepEqual(numbers(search(c.company_number.slice(-6)).results), [c.company_number]);
  }
});

test('number: spaces, dashes, lower case and a "CIN" label are ignored', () => {
  for (const q of ['u91543wb1991ptc100411', 'U91543 WB 1991 PTC 100411', 'CIN: U91543-WB-1991-PTC-100411']) {
    assert.deepEqual(numbers(search(q).results), ['U91543WB1991PTC100411'], q);
  }
});

test('number: a small mistake in a full number is approximate, never direct', () => {
  const { kind, results } = search('U91543WB1991PTC1OO411'); // letter O instead of zero
  assert.equal(kind, 'approximate');
  assert.deepEqual(numbers(results), ['U91543WB1991PTC100411']);
});

test('number: a wrong short number returns nothing rather than a guess', () => {
  assert.equal(search('999999').results.length, 0);
});
