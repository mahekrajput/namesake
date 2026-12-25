// Builds the HTML for results and messages. Each function takes data and
// returns a string; app.js decides when to put it on the page.
import { toWords } from './search.js';
import { groupByName } from './filters.js';
import { escapeHtml, formatCapital, formatDate, formatRupees, splitNumber } from './format.js';

// Each status has its own shape, so it never depends on colour alone.
const STATUS_SHAPES = {
  'Active': '<circle cx="8" cy="8" r="6" fill="currentColor"/>',
  'Amalgamated': '<circle cx="5.5" cy="8" r="4.5" fill="currentColor"/><circle cx="10.5" cy="8" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  'Strike Off': '<circle cx="8" cy="8" r="5.7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 12 12 4" stroke="currentColor" stroke-width="1.8"/>',
  'Under Liquidation': '<circle cx="8" cy="8" r="5.7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 8a5.5 5.5 0 0 0 11 0z" fill="currentColor"/>',
};

export function statusLabel(status) {
  const name = status.toLowerCase().replaceAll(' ', '-');
  return `<span class="status status-${name}">
    <svg viewBox="0 0 16 16" aria-hidden="true">${STATUS_SHAPES[status] ?? ''}</svg>${escapeHtml(status)}
  </span>`;
}

// ---------- Highlighting ----------

function highlightName(name, matchedWords = []) {
  return name.split(' ').map((word) => {
    const matched = toWords(word).some((w) => matchedWords.includes(w));
    return matched ? `<mark>${escapeHtml(word)}</mark>` : escapeHtml(word);
  }).join(' ');
}

// Shows the number in its six parts. The gaps are CSS only, so copying the text
// still gives the unbroken number.
function numberParts(number, typed) {
  const start = typed ? number.indexOf(typed) : -1;
  const end = start + (typed?.length ?? 0);
  let position = 0;
  return splitNumber(number).map((part) => {
    const from = Math.max(start - position, 0);
    const to = Math.min(end - position, part.length);
    position += part.length;
    const text = start >= 0 && from < to
      ? `${part.slice(0, from)}<mark>${part.slice(from, to)}</mark>${part.slice(to)}`
      : part;
    return `<span>${text}</span>`;
  }).join('');
}

// ---------- Results ----------

function companyRow({ company: c, field, matchedWords }, typedNumber) {
  const previous = c.old_name && `<p class="previous">
    Previously ${highlightName(c.old_name, field === 'old_name' ? matchedWords : [])}
  </p>`;
  return `<li class="company">
    <dl>
      <div class="cell-state"><dt>State</dt><dd>${escapeHtml(c.state)}</dd></div>
      <div class="cell-date"><dt>Incorporated</dt><dd>${formatDate(c.incorporated)}</dd></div>
      <div class="cell-number"><dt>Registration number</dt><dd>
        <span class="number">${numberParts(c.company_number, typedNumber)}</span>
        <button type="button" class="copy" data-copy="${escapeHtml(c.company_number)}"><span>Copy</span>
          <span class="visually-hidden">registration number ${escapeHtml(c.company_number)}</span></button>
      </dd></div>
      <div class="cell-status"><dt>Status</dt><dd>${statusLabel(c.status)}</dd></div>
      <div class="cell-capital"><dt>Paid-up capital</dt>
        <dd title="${formatRupees(c.paid_up_capital_inr)}">${formatCapital(c.paid_up_capital_inr)}</dd></div>
    </dl>
    ${previous}
  </li>`;
}

// One name as a heading, then a row for each company that has it.
function nameGroup({ name, field, matches }, { nameTotals, typedNumber, headingLevel }) {
  const total = nameTotals.get(name);
  let note = '';
  if (total > 1) {
    note = matches.length === total
      ? `${total} companies share this exact name`
      : `${matches.length} of ${total} companies with this exact name
         <button type="button" class="link" data-search="${escapeHtml(name)}">Show all ${total}</button>`;
  }
  return `<li class="group">
    <div class="group-heading">
      <h${headingLevel} class="company-name">${highlightName(name, field === 'name' ? matches[0].matchedWords : [])}</h${headingLevel}>
      ${field === 'old_name' ? '<p class="found-by">Found by its previous name</p>' : ''}
      ${note ? `<p class="shared">${note}</p>` : ''}
    </div>
    <ul role="list">${matches.map((match) => companyRow(match, typedNumber)).join('')}</ul>
  </li>`;
}

const COLUMN_TITLES = `<div class="columns" aria-hidden="true">
  <span>State</span><span>Incorporated</span><span>Registration number</span><span>Status</span><span>Paid-up capital</span>
</div>`;

export function resultList(matches, { nameTotals, typedNumber, limit = Infinity, headingLevel = 2 }) {
  const groups = groupByName(matches);
  const hidden = groups.slice(limit).reduce((sum, group) => sum + group.matches.length, 0);
  return `${COLUMN_TITLES}
    <ul class="groups" role="list">
      ${groups.slice(0, limit).map((group) => nameGroup(group, { nameTotals, typedNumber, headingLevel })).join('')}
    </ul>
    ${hidden ? `<button type="button" class="more" data-action="more">Show more (${hidden} left)</button>` : ''}`;
}

// ---------- Messages ----------

// Says clearly that the results are not what was typed.
export function approximateNotice(query, best) {
  const typed = `<strong>${escapeHtml(query)}</strong>`;
  if (best.field === 'company_number') {
    return `<div class="notice"><p>No company has the number ${typed}.
      This is the closest one. Check each digit before relying on it.</p></div>`;
  }
  // Only the words that were matched, so it never names a company nobody asked for.
  const closest = best.company[best.field].split(' ')
    .filter((word) => toWords(word).some((w) => best.matchedWords.includes(w))).join(' ');
  return `<div class="notice"><p>No exact match for ${typed}.
    Showing the closest spelling: <strong>${escapeHtml(closest)}</strong>.</p></div>`;
}

export function hiddenByFilters(total, filterText) {
  const one = total === 1;
  return `<div class="message">
    <h2>${one ? '1 company matches your search, but your filters hide it' : `${total} companies match your search, but your filters hide them`}</h2>
    <p>Showing only: ${escapeHtml(filterText)}</p>
    <button type="button" class="button" data-action="clear-filters">Clear filters and show ${one ? 'it' : `all ${total}`}</button>
  </div>`;
}

export function noResults(query, suggestions, nameTotals) {
  return `<div class="message">
    <h2>No company matches “${escapeHtml(query)}”</h2>
    <ul class="tips">
      <li>Try only the first word of the name.</li>
      <li>Check the spelling. One or two wrong letters are fine, but not more.</li>
      <li>Have the registration number? Its last six digits are enough.</li>
    </ul>
  </div>
  ${suggestions.length ? `<section class="suggestions">
    <h2>Names that start in a similar way</h2>
    <p>These are not matches for your search.</p>
    ${resultList(suggestions, { nameTotals, headingLevel: 3 })}
  </section>` : ''}`;
}

export function tooGeneral(query) {
  return `<div class="message">
    <h2>“${escapeHtml(query)}” is part of almost every company name</h2>
    <p>Add a word that is special to the company, such as <strong>Kaveriya</strong> or <strong>Bluepeak Foods</strong>.</p>
  </div>`;
}

export function tooShort(query) {
  if (!/[a-z0-9]/i.test(query)) {
    return `<div class="message">
      <h2>Type the name in English letters</h2>
      <p>Company names here are written in English, such as <strong>Kaveriya Trading</strong>. You can also type a registration number.</p>
    </div>`;
  }
  return `<div class="message">
    <h2>Keep typing to search</h2>
    <p>Enter at least two letters of a name, or three characters of a registration number.</p>
  </div>`;
}
