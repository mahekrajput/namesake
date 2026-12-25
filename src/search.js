// Company search. No page code lives here, so it can be tested on its own.
//
// How a search works:
//   1. If the text contains a digit, look for it in the registration numbers.
//   2. Otherwise compare it, word by word, with current and previous names.
//      EVERY important word typed must be found in the SAME name.
//   3. Only if step 2 finds nothing, try again allowing small spelling mistakes.
//   4. If there is still nothing, return a few "suggestions", kept separate
//      from results so they are never presented as real matches.

// Words found in most names. They affect the order of results, but can never
// make a company match by themselves.
const GENERIC_WORDS = ['private', 'limited', 'india'];

// Every word typed must match, and no name is this long, so reading further
// cannot change the answer. It stops a large paste from freezing the page.
const MAX_WORDS = 10;

// Accepted abbreviations. Misspellings do NOT belong here: anything in this list
// is treated as correct, so it would wrongly be labelled a direct match.
const SHORT_FORMS = { pvt: 'private', prvt: 'private', ltd: 'limited', lmtd: 'limited' };

// ---------- Preparing text ----------

// "Udayan Chemicals Pvt. Ltd." -> ['udayan', 'chemicals', 'private', 'limited']
export function toWords(text) {
  return text
    .toLowerCase()
    .replace(/\(p\)|\bp\.?\s*(?=ltd|limited)/g, ' private ') // "(P) Ltd", "P. Ltd"
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((word) => SHORT_FORMS[word] ?? word);
}

function prepareName(name) {
  const words = toWords(name);
  return {
    important: words.filter((word) => !GENERIC_WORDS.includes(word)),
    generic: words.filter((word) => GENERIC_WORDS.includes(word)),
  };
}

// Run once when the data loads, so each search is fast.
export function buildIndex(companies) {
  return companies.map((company) => ({
    company,
    number: company.company_number.toUpperCase(),
    names: [
      { field: 'name', ...prepareName(company.name) },
      ...(company.old_name ? [{ field: 'old_name', ...prepareName(company.old_name) }] : []),
    ],
  }));
}

// ---------- Comparing words ----------

// Fewest single-letter changes (add, remove, replace, or swap two neighbours)
// that turn a into b. This is the Damerau-Levenshtein distance.
export function letterChanges(a, b) {
  const grid = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) grid[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const replaceCost = a[i - 1] === b[j - 1] ? 0 : 1;
      grid[i][j] = Math.min(
        grid[i - 1][j] + 1,
        grid[i][j - 1] + 1,
        grid[i - 1][j - 1] + replaceCost,
      );
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      if (swapped) grid[i][j] = Math.min(grid[i][j], grid[i - 2][j - 2] + 1);
    }
  }
  return grid[a.length][b.length];
}

// The same few words appear in hundreds of names, so remember each comparison.
const remembered = new Map();
function wordDistance(typed, actual) {
  const key = `${typed}|${actual}`;
  if (!remembered.has(key)) remembered.set(key, letterChanges(typed, actual));
  return remembered.get(key);
}

// Short words get no allowance because one letter can make a different word.
function allowedChanges(word) {
  if (word.length <= 3) return 0;
  if (word.length <= 6) return 1;
  return 2;
}

// Compares one typed word with one word from a name. Returns null if different.
function compareWords(typed, actual, allowTypos, allowed = allowedChanges(typed)) {
  if (typed === actual) return { typos: 0, unfinished: 0 };
  if (actual.startsWith(typed)) return { typos: 0, unfinished: 1 }; // "Textile", "Chem"
  if (!allowTypos) return null;
  if (Math.abs(typed.length - actual.length) > allowed) return null; // cannot be close enough
  const typos = wordDistance(typed, actual);
  return typos <= allowed ? { typos, unfinished: 0 } : null;
}

// Is this typed word "private", "limited" or "india"? With so few possible words
// a guess is safer, so six letters are enough for two changes ("privet").
function findGenericWord(typed, allowTypos) {
  const allowed = typed.length >= 6 ? 2 : allowedChanges(typed);
  for (const word of GENERIC_WORDS) {
    const result = compareWords(typed, word, allowTypos, allowed);
    if (result) return { word, typos: result.typos };
  }
  return null;
}

// ---------- Comparing a whole query with one name ----------

function matchName(typedWords, name, allowTypos) {
  // "manthanlogistics" -> treat as "manthan logistics"
  if (typedWords[0] === name.important.join('')) {
    typedWords = [...name.important, ...typedWords.slice(1)];
  }

  const remaining = [...name.important];
  const match = {
    field: name.field,
    typos: 0, // every letter change, including those in the ending
    endingTypos: 0, // only those in "Private", "Limited" or "India"
    unfinished: 0,
    found: 0,
    foundFirstWord: false,
    missing: 0,
    matchedWords: [], // so the page can highlight them
  };
  const typedGeneric = new Set();

  // Longest first, so a short fragment cannot claim a word that a longer one needs.
  for (const typed of [...typedWords].sort((a, b) => b.length - a.length)) {
    let best = null;
    for (const actual of remaining) {
      const result = compareWords(typed, actual, allowTypos);
      if (result && (!best || result.typos < best.typos)) best = { ...result, actual };
    }

    if (best) {
      remaining.splice(remaining.indexOf(best.actual), 1); // each word is used once
      match.typos += best.typos;
      match.unfinished += best.unfinished;
      match.found += 1;
      match.matchedWords.push(best.actual);
      if (best.actual === name.important[0]) match.foundFirstWord = true;
      continue;
    }

    // Endings follow the same rule as other words: a correction is a typo.
    const generic = findGenericWord(typed, allowTypos);
    if (generic) {
      typedGeneric.add(generic.word);
      match.matchedWords.push(generic.word);
      match.typos += generic.typos;
      match.endingTypos += generic.typos;
    } else {
      match.missing += 1;
    }
  }

  // How far apart are the endings? "India" always counts as a difference.
  // "Private"/"Limited" count only if the user typed one of them.
  const typedLegalForm = typedGeneric.has('private') || typedGeneric.has('limited');
  match.endingDifference =
    [...typedGeneric].filter((word) => !name.generic.includes(word)).length +
    name.generic.filter((word) => !typedGeneric.has(word) && (word === 'india' || typedLegalForm)).length;
  return match;
}

// "blue peak trading" -> also try "bluepeak trading" and "blue peaktrading"
function withJoinedWords(words) {
  const versions = [words];
  for (let i = 0; i < words.length - 1; i++) {
    if (GENERIC_WORDS.includes(words[i]) || GENERIC_WORDS.includes(words[i + 1])) continue;
    versions.push([...words.slice(0, i), words[i] + words[i + 1], ...words.slice(i + 2)]);
  }
  return versions;
}

// ---------- Ranking ----------

// Earlier rules win; later rules only break ties.
function compareMatches(a, b) {
  return (
    a.typos - b.typos ||                       // 1. fewest spelling differences
    a.unfinished - b.unfinished ||             // 2. whole words before part-words
    a.endingDifference - b.endingDifference || // 3. closest ending (Private / India)
    (a.field === 'old_name') - (b.field === 'old_name') || // 4. current before previous name
    a.company.name.localeCompare(b.company.name) ||        // 5. a fixed, predictable order
    a.company.state.localeCompare(b.company.state) ||
    a.company.incorporated.localeCompare(b.company.incorporated)
  );
}

// ---------- The three kinds of search ----------

function searchNames(words, index, allowTypos) {
  const versions = withJoinedWords(words);
  const matches = [];
  for (const { company, names } of index) {
    const candidates = names
      .flatMap((name) => versions.map((version) => matchName(version, name, allowTypos)))
      .filter((match) => match.found > 0 && match.missing === 0)
      // An industry word alone is weak evidence, so be stricter with its spelling:
      // "Training" must not bring up every "Trading" company.
      .filter((match) => match.foundFirstWord || match.typos - match.endingTypos <= 1)
      .map((match) => ({ company, ...match }))
      .sort(compareMatches);
    if (candidates.length) matches.push(candidates[0]); // list each company once
  }
  matches.sort(compareMatches);
  // Keep only the closest spelling, not every spelling that is roughly similar.
  return matches.filter((match) => match.typos === matches[0].typos);
}

function searchNumbers(typed, index) {
  const asResult = ({ company }, typos) => ({ company, field: 'company_number', typos });

  const containing = index.filter(({ number }) => number.includes(typed));
  if (containing.length) {
    // The unique six digits are at the end, so matches there come first.
    containing.sort((a, b) => b.number.endsWith(typed) - a.number.endsWith(typed));
    return containing.map((entry) => asResult(entry, 0));
  }

  // A mistake is tolerated only in a (nearly) complete 21-character number.
  if (Math.abs(typed.length - 21) > 2) return [];
  const close = index
    .map((entry) => asResult(entry, letterChanges(typed, entry.number)))
    .filter((match) => match.typos <= 2)
    .sort((a, b) => a.typos - b.typos);
  return close.filter((match) => match.typos === close[0].typos);
}

// Used only when nothing matched. The first word of the name must be found, so
// "Kaveriya Motors" suggests Kaveriya companies but "Tata Steels" suggests nothing.
function findSuggestions(words, index) {
  const longEnough = words.filter((word) => word.length >= 5); // "Blue Star" is not Bluepeak
  const suggestions = [];
  for (const { company, names } of index) {
    const best = names
      .map((name) => ({ company, ...matchName(longEnough, name, true) }))
      .filter((match) => match.foundFirstWord)
      .sort((a, b) => b.found - a.found || compareMatches(a, b))[0];
    if (best) suggestions.push(best);
  }
  return suggestions.sort((a, b) => b.found - a.found || compareMatches(a, b));
}

// ---------- The one function the page will call ----------

// Returns { kind, results, suggestions }. kind is one of:
//   'empty'       nothing typed, or too short to search
//   'too-general' only words such as "Private Limited" were typed
//   'direct'      results contain what was typed
//   'approximate' results are the closest spelling; the page must say so
//   'none'        no results; suggestions may contain related companies
export function searchCompanies(query, index) {
  const answer = (kind, results = [], suggestions = []) => ({ kind, results, suggestions });
  const words = toWords(query).slice(0, MAX_WORDS);
  if (words.join('').length < 2) return answer('empty');

  if (/\d/.test(query)) {
    const typed = query.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^CIN/, '');
    if (typed.length < 3) return answer('empty');
    const results = searchNumbers(typed, index);
    if (results.length) return answer(results[0].typos ? 'approximate' : 'direct', results);
    return answer('none', [], findSuggestions(words, index));
  }

  if (words.every((word) => GENERIC_WORDS.includes(word))) return answer('too-general');

  const direct = searchNames(words, index, false);
  if (direct.length) return answer('direct', direct);

  const approximate = searchNames(words, index, true);
  if (approximate.length) return answer('approximate', approximate);

  // "Privet Limted" is just as general as "Private Limited".
  if (words.every((word) => findGenericWord(word, true))) return answer('too-general');

  return answer('none', [], findSuggestions(words, index));
}
