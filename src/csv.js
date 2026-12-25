// Turns CSV text into an array of objects, using the first row as the keys.
// Handles quoted values, so a name such as "Rao, Sons & Co" would not break it.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = '';
  let insideQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (insideQuotes) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') insideQuotes = false;
      else value += char;
    }
    else if (char === '"') insideQuotes = true;
    else if (char === ',') { row.push(value); value = ''; }
    else if (char === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
    else if (char !== '\r') value += char;
  }
  if (value || row.length) { row.push(value); rows.push(row); }

  const [headers, ...records] = rows;
  return records
    .filter((record) => record.length === headers.length)
    .map((record) => Object.fromEntries(headers.map((h, i) => [h.trim(), record[i].trim()])));
}
