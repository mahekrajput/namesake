# Namesake

**Many companies share a name. Find the right one.**

Namesake is a search page for 600 fictional Indian companies. It finds a company by its current name, a previous name or its registration number, and still works when the spelling is slightly wrong.

**Live website:** https://mahekrajput.github.io/namesake/

> [!IMPORTANT]
> All 600 company records are **fictional sample data**, supplied for a take-home assignment. Namesake is not an official company register, is not connected to the Ministry of Corporate Affairs (MCA), and must not be used to check a real company.

![Search results for "Kaveriya Trading", with five companies of the same name grouped together](docs/screenshot.png)

## The problem it solves

In this data, 132 names are shared by 308 companies, and 28 name-and-state pairs repeat. A list of names is not enough to pick the right company. Namesake groups companies with the same name and lines up their state, incorporation date, registration number, status and paid-up capital, so the differences are easy to see.

## Features

- **Search** by current name, previous name, or full or partial registration number
- **Tolerates mistakes:** small misspellings, reversed words, and short forms such as "Pvt Ltd"
- **Honest results:** approximate matches are labelled, and a match on a previous name says so
- **State and status filters** with a live count beside every option
- **Helpful messages** when nothing matches, or when the filters hide a match
- **Shareable searches:** the search and filters are kept in the web address
- **Responsive and accessible:** phone to desktop layouts, keyboard use, and status shown by words and shape as well as colour

## Technology

| Part | Choice | Why |
|---|---|---|
| Page | HTML, CSS and JavaScript modules | One page does not need a framework |
| Data | The original CSV, loaded by the browser | It is about 60 KB, so no database or backend is needed |
| Tests | Node.js built-in test runner | Nothing to install |
| Hosting | GitHub Pages | Free, and serves the files as they are |

There is no build step and there are no package dependencies. The files in this repository are the files the website uses.

## Run it locally

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
git clone https://github.com/mahekrajput/namesake.git
cd namesake
npm start
```

Then open http://localhost:3000. Opening `index.html` by double-clicking will not work, because browsers block it from loading the CSV.

## Run the tests

```bash
npm test
```

47 tests run against the real CSV. They cover exact, reversed, misspelled and previous names, registration numbers, unrelated searches, filters, grouping, formatting and messages.

To try one search in the terminal:

```bash
node try-search.js "Kaveria Tradng"
```

## How the search works

1. **If the text contains a digit**, look for it in the registration numbers.
2. **Otherwise, compare words.** Every important word must be found in the same name. "Private", "Limited" and "India" only affect the order.
3. **If nothing is found, allow small spelling mistakes:** none in words of up to 3 letters, 1 in words of 4 to 6 letters, and 2 in longer words.
4. **If there is still nothing**, show tips and, where possible, suggestions that are clearly marked as not matches.

Results are ordered by fewest spelling changes, whole words before part-words, closest ending, then current names before previous names.

## Searches to try

| Search | What it shows |
|---|---|
| `Kaveriya Trading` | Five companies with the same name, grouped |
| `Kaveria Tradng` | A misspelling, with a "closest spelling" notice |
| `Everline Foods` | A company found by its previous name |
| `100411` | A company found by the last six digits of its number |
| `Tata Steels` | The no-results message |

## Project structure

```
namesake/
├── index.html              the page
├── styles.css              the design
├── data/companies.csv      the supplied data, unchanged
├── src/
│   ├── app.js              connects the page, search and filters
│   ├── search.js           matching and ranking
│   ├── filters.js          filters, counts and grouping
│   ├── render.js           builds results and messages
│   ├── format.js           dates, rupees and registration numbers
│   └── csv.js              reads the CSV
├── tests/                  47 automated tests
├── fonts/                  Anek Latin, with its licence
├── docs/                   the screenshot above
├── serve.js                local web server, for development only
├── try-search.js           search from the terminal
└── .nojekyll               tells GitHub Pages to serve the files as they are
```

## Limitations

- **Very short words get no spelling allowance**, so "gro" does not find "Agro".
- **A misspelled industry word on its own can match many companies.** "Fords" lists the Foods companies, under a notice.
- **The spelling allowance suits this data**, where different name words are at least three letters apart. A test fails if new data breaks that.
- **English letters only.** Names typed in other scripts are not matched.
- **Every visitor downloads the whole CSV.** That is fine for 600 rows, but a much larger register would need search on a server.
- **Browser testing has been in Chrome.** Safari and Firefox still need a check.

## Credits

- Typeface: [Anek Latin](https://github.com/EkType/Anek) by Ek Type, under the SIL Open Font License (see `fonts/LICENSE.txt`)
- Built with help from Claude, an AI assistant, for planning, code and testing
