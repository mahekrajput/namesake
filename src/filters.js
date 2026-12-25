// State and status filters. Within one filter the choices mean "or"
// (Kerala or Gujarat); the two filters together mean "and".

export function applyFilters(matches, { states, statuses }) {
  return matches.filter(({ company }) =>
    (states.size === 0 || states.has(company.state)) &&
    (statuses.size === 0 || statuses.has(company.status)));
}

// How many results each option would show. A filter ignores its own choices
// when counting, so with Kerala ticked you can still see how many Gujarat has.
export function countOptions(matches, { states, statuses }) {
  const count = (list, field) => {
    const totals = {};
    for (const { company } of list) totals[company[field]] = (totals[company[field]] ?? 0) + 1;
    return totals;
  };
  return {
    state: count(applyFilters(matches, { states: new Set(), statuses }), 'state'),
    status: count(applyFilters(matches, { states, statuses: new Set() }), 'status'),
  };
}

// Puts neighbouring results with an identical name into one group. The order
// from the search is kept, so grouping never changes the ranking.
export function groupByName(matches) {
  const groups = [];
  for (const match of matches) {
    const last = groups.at(-1);
    if (last && last.name === match.company.name && last.field === match.field) last.matches.push(match);
    else groups.push({ name: match.company.name, field: match.field, matches: [match] });
  }
  return groups;
}
