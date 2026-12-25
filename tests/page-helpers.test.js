// Filters, grouping and formatting: the parts of the page that need no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCsv } from '../src/csv.js';
import { buildIndex, searchCompanies } from '../src/search.js';
import { applyFilters, countOptions, groupByName } from '../src/filters.js';
import * as render from '../src/render.js';
import { escapeHtml, formatCapital, formatDate, formatRupees, splitNumber } from '../src/format.js';

const companies = parseCsv(readFileSync(new URL('../data/companies.csv', import.meta.url), 'utf8'));
const index = buildIndex(companies);
const kaveriya = searchCompanies('Kaveriya Trading', index).results;
const choose = (states = [], statuses = []) => ({ states: new Set(states), statuses: new Set(statuses) });

test('filters: nothing chosen keeps every result', () => {
  assert.equal(applyFilters(kaveriya, choose()).length, 6);
});

test('filters: two states mean either; state and status mean both', () => {
  assert.equal(applyFilters(kaveriya, choose(['Karnataka', 'Maharashtra'])).length, 4);
  const both = applyFilters(kaveriya, choose(['Karnataka'], ['Active']));
  assert.deepEqual(both.map((m) => m.company.company_number), ['U80190KA2024PTC165760']);
});

test('filters: the count beside every option equals what ticking it shows', () => {
  for (const current of [choose(), choose(['Karnataka']), choose([], ['Active'])]) {
    const counts = countOptions(kaveriya, current);
    for (const [state, count] of Object.entries(counts.state)) {
      assert.equal(applyFilters(kaveriya, { ...current, states: new Set([state]) }).length, count);
    }
    for (const [status, count] of Object.entries(counts.status)) {
      assert.equal(applyFilters(kaveriya, { ...current, statuses: new Set([status]) }).length, count);
    }
  }
});

test('grouping: same names together, order and number of results unchanged', () => {
  const groups = groupByName(kaveriya);
  assert.deepEqual(groups.map((g) => [g.name, g.matches.length]), [
    ['Kaveriya Trading Private Limited', 5], ['Kaveriya Trading India Private Limited', 1],
  ]);
  assert.deepEqual(groups.flatMap((g) => g.matches), kaveriya);
});

test('format: dates and Indian currency', () => {
  assert.equal(formatDate('2000-12-05'), '5 Dec 2000');
  assert.equal(formatCapital('32800000'), '₹3.28 crore');
  assert.equal(formatCapital('700000'), '₹7 lakh');
  assert.equal(formatRupees('32800000'), '₹3,28,00,000');
});

test('format: short capital amounts lose no rupees anywhere in the data', () => {
  for (const { paid_up_capital_inr: raw } of companies) {
    const [, number, unit] = formatCapital(raw).match(/^₹([\d.]+) (crore|lakh)$/);
    assert.equal(Math.round(number * (unit === 'crore' ? 1e7 : 1e5)), Number(raw));
  }
});

test('format: every registration number splits into six parts', () => {
  for (const { company_number: number } of companies) {
    assert.equal(splitNumber(number).length, 6);
    assert.equal(splitNumber(number).join(''), number);
  }
});

test('format: typed HTML is made harmless', () => {
  assert.equal(escapeHtml('<img src=x>"&'), '&lt;img src=x&gt;&quot;&amp;');
});

// ---------- Messages people see ----------

const text = (html) => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const nameTotals = new Map();
for (const { name } of companies) nameTotals.set(name, (nameTotals.get(name) ?? 0) + 1);

test('approximate notice: names only the corrected words, not an unrelated company', () => {
  const examples = {
    'Kaveria Tradng': 'Kaveriya Trading',
    'Kaveriya Trading Privet Limted': 'Kaveriya Trading Private Limited',
    'Textiles Privet Limted': 'Textiles Private Limited', // used to say "Bluepeak Textiles..."
    'Everlin Fods': 'Everline Foods', // a previous name
  };
  for (const [typed, closest] of Object.entries(examples)) {
    const notice = text(render.approximateNotice(typed, searchCompanies(typed, index).results[0]));
    assert.ok(notice.endsWith(`closest spelling: ${closest}.`), notice);
  }
});

test('previous name: the row says so in words, not only by highlighting', () => {
  const html = render.resultList(searchCompanies('Everline Foods', index).results, { nameTotals });
  assert.match(text(html), /Quillon Agro India Private Limited Found by its previous name/);
  assert.match(text(html), /Previously Everline Foods Pvt Ltd/);
});

test('status: always written in words, with the shape hidden from screen readers', () => {
  for (const status of new Set(companies.map((c) => c.status))) {
    const html = render.statusLabel(status);
    assert.equal(text(html), status);
    assert.match(html, /<svg[^>]*aria-hidden="true">\s*<(circle|path)/);
  }
});

test('suggestions follow the filters', () => {
  const { suggestions } = searchCompanies('Kaveriya Motors', index);
  const inKerala = applyFilters(suggestions, choose(['Kerala']));
  assert.ok(inKerala.length > 0 && inKerala.every((m) => m.company.state === 'Kerala'));
});

test('messages: other scripts and symbols get their own advice', () => {
  assert.match(text(render.tooShort('कावेरिया')), /English letters/);
  assert.match(text(render.tooShort('a')), /at least two letters/);
});

test('speed: pasting a very long text does not freeze the page', () => {
  const started = performance.now();
  searchCompanies('kaveria tradng '.repeat(2000), index);
  assert.ok(performance.now() - started < 1000);
});
