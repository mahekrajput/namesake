// Connects everything: loads the CSV, listens to the page, shows results.
//
// There is one flow. Any change (typing, ticking a filter, pressing a button)
// updates `view`, then calls update(), which redraws the results from it.
import { parseCsv } from './csv.js';
import { buildIndex, searchCompanies } from './search.js';
import { applyFilters, countOptions } from './filters.js';
import { escapeHtml } from './format.js';
import * as render from './render.js';

const GROUPS_PER_PAGE = 30;
const MAX_SUGGESTIONS = 5;
const STATUS_MEANINGS = {
  'Active': 'On the register',
  'Amalgamated': 'Merged into another company',
  'Strike Off': 'Removed from the register',
  'Under Liquidation': 'Being wound up',
};

const page = {
  form: document.querySelector('#search-form'),
  input: document.querySelector('#query'),
  filters: document.querySelector('#filters'),
  filterCount: document.querySelector('#filter-count'),
  summary: document.querySelector('#summary'),
  announcer: document.querySelector('#announcer'),
  clear: document.querySelector('#clear-filters'),
  results: document.querySelector('#results'),
  start: document.querySelector('#start'),
};

const view = { query: '', states: new Set(), statuses: new Set(), limit: GROUPS_PER_PAGE };
let index = [];
let everyone = []; // the full list, A to Z, for using filters with nothing typed
let nameTotals = new Map(); // how many companies have each exact name

// ---------- Drawing the page ----------

function update() {
  const query = view.query.trim();
  const filtersOn = view.states.size + view.statuses.size > 0;
  const search = query ? searchCompanies(query, index) : { kind: 'browse', results: everyone, suggestions: [] };
  const shown = applyFilters(search.results, view);

  page.start.hidden = Boolean(query) || filtersOn;
  page.results.hidden = !page.start.hidden;
  page.results.innerHTML = page.results.hidden ? '' : resultsHtml(query, search, shown);
  page.summary.textContent = page.results.hidden ? '' : summaryText(query, search, shown);
  page.clear.hidden = !filtersOn;
  updateFilterCounts(search.results);
  saveToAddress(query);

  const message = page.results.querySelector('.notice p, .message h2')?.textContent ?? '';
  announce(`${page.summary.textContent}. ${message}`);
}

// Tells screen readers what changed, once typing pauses, so it does not talk
// over every key press.
let announceTimer;
function announce(text) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    page.announcer.textContent = text.replace(/\s+/g, ' ').replace(/^\. /, '');
  }, 600);
}

function resultsHtml(query, { kind, results, suggestions }, shown) {
  if (kind === 'empty') return render.tooShort(query);
  if (kind === 'too-general') return render.tooGeneral(query);
  if (kind === 'none') {
    return render.noResults(query, applyFilters(suggestions, view).slice(0, MAX_SUGGESTIONS), nameTotals);
  }

  const notice = kind === 'approximate' ? render.approximateNotice(query, results[0]) : '';
  if (shown.length === 0) return notice + render.hiddenByFilters(results.length, filterText());

  const typedNumber = shown[0].field === 'company_number' && kind === 'direct'
    ? query.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^CIN/, '')
    : '';
  return notice + render.resultList(shown, { nameTotals, typedNumber, limit: view.limit });
}

function summaryText(query, { kind }, shown) {
  if (kind === 'empty' || kind === 'too-general') return '';
  const count = `${shown.length} ${shown.length === 1 ? 'company' : 'companies'}`;
  const where = filterText() ? `, filtered to ${filterText()}` : '';
  return query ? `${count} for “${query}”${where}` : `${count}${where}`;
}

// "Kerala or Gujarat, Active"
function filterText() {
  return [[...view.states].join(' or '), [...view.statuses].join(' or ')].filter(Boolean).join(', ');
}

// ---------- Filters ----------

function buildFilters(companies) {
  const options = (field) => [...new Set(companies.map((company) => company[field]))].sort();
  const checkbox = (group, value, label) => `<label class="option">
    <input type="checkbox" name="${group}" value="${escapeHtml(value)}">
    <span class="option-label">${label}</span>
    <span class="option-count"></span><span class="visually-hidden">companies</span>
  </label>`;

  document.querySelector('#status-options').innerHTML = options('status').map((status) =>
    checkbox('status', status, `${render.statusLabel(status)}<small>${STATUS_MEANINGS[status] ?? ''}</small>`)).join('');
  document.querySelector('#state-options').innerHTML = options('state').map((state) =>
    checkbox('state', state, escapeHtml(state))).join('');
}

function updateFilterCounts(matches) {
  const counts = countOptions(matches, view);
  for (const box of page.filters.querySelectorAll('input')) {
    const count = counts[box.name][box.value] ?? 0;
    box.checked = (box.name === 'state' ? view.states : view.statuses).has(box.value);
    const option = box.closest('.option');
    option.querySelector('.option-count').textContent = count;
    option.classList.toggle('option-none', count === 0 && !box.checked);
  }
  const chosen = view.states.size + view.statuses.size;
  page.filterCount.textContent = chosen ? `${chosen} on` : '';
}

function clearFilters() {
  view.states.clear();
  view.statuses.clear();
}

// ---------- The address bar, so a search can be shared or bookmarked ----------

function saveToAddress(query) {
  const params = new URLSearchParams();
  if (query) params.set('q', query);
  for (const state of view.states) params.append('state', state);
  for (const status of view.statuses) params.append('status', status);
  history.replaceState(null, '', params.size ? `?${params}` : location.pathname);
}

function readFromAddress(companies) {
  const params = new URLSearchParams(location.search);
  const known = (field) => params.getAll(field).filter((value) => companies.some((c) => c[field] === value));
  view.query = params.get('q') ?? '';
  view.states = new Set(known('state'));
  view.statuses = new Set(known('status'));
  page.input.value = view.query;
}

// ---------- Reacting to people ----------

function searchFor(query) {
  view.query = query;
  view.limit = GROUPS_PER_PAGE;
  if (page.input.value !== query) page.input.value = query;
  update();
}

function listen() {
  page.input.addEventListener('input', () => {
    searchFor(page.input.value);
    // The search box follows you down the page, so bring new results into view.
    if (page.summary.getBoundingClientRect().top < 0) page.summary.scrollIntoView();
  });

  page.form.addEventListener('submit', (event) => {
    event.preventDefault(); // results are already showing
    searchFor(page.input.value);
    // Close the on-screen keyboard. With a real keyboard, keep your place instead.
    if (window.matchMedia('(hover: none)').matches) page.input.blur();
  });

  page.filters.addEventListener('change', ({ target }) => {
    const chosen = target.name === 'state' ? view.states : view.statuses;
    if (target.checked) chosen.add(target.value);
    else chosen.delete(target.value);
    view.limit = GROUPS_PER_PAGE;
    update();
  });

  // Buttons inside results are redrawn often, so listen once for the whole page.
  document.addEventListener('click', ({ target }) => {
    const button = target.closest('button');
    if (!button) return;

    if (button.dataset.search) { // an example, or "Show all 5"
      clearFilters();
      searchFor(button.dataset.search);
      window.scrollTo({ top: 0 });
      page.summary.focus();
    }
    if (button.dataset.action === 'clear-filters') {
      clearFilters();
      update();
      page.summary.focus();
    }
    if (button.dataset.action === 'more') {
      const firstNew = view.limit;
      view.limit += GROUPS_PER_PAGE;
      update();
      const heading = page.results.querySelectorAll('.company-name')[firstNew];
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (button.dataset.copy) copyNumber(button);
  });

  // The filters are always open beside the results on a wide screen.
  const wide = window.matchMedia('(min-width: 60rem)');
  const setOpen = () => { page.filters.open = wide.matches; };
  wide.addEventListener('change', setOpen);
  setOpen();
}

async function copyNumber(button) {
  const label = button.querySelector('span');
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    label.textContent = 'Copied';
    announce('Registration number copied');
  } catch {
    label.textContent = 'Not copied'; // the browser blocked it
    announce('Not copied. Select the number and copy it yourself');
  }
  setTimeout(() => { label.textContent = 'Copy'; }, 1500);
}

// ---------- Start ----------

async function start() {
  try {
    const response = await fetch('data/companies.csv');
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    const companies = parseCsv(await response.text());
    index = buildIndex(companies);
    everyone = companies
      .map((company) => ({ company, field: 'name' }))
      .sort((a, b) => a.company.name.localeCompare(b.company.name));
    for (const { name } of companies) nameTotals.set(name, (nameTotals.get(name) ?? 0) + 1);
    buildFilters(companies);
    readFromAddress(companies);
  } catch (error) {
    console.error(error);
    page.start.hidden = true;
    page.results.hidden = false;
    page.results.innerHTML = `<div class="message">
      <h2>The company list did not load</h2>
      <p>Check your connection, then reload the page.</p>
    </div>`;
    return;
  }
  listen();
  update();
  if (!view.query && window.matchMedia('(hover: hover)').matches) page.input.focus(); // not on phones
}

start();
