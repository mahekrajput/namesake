// Turns raw CSV values into text for people. Nothing here touches the page.

// Text from the CSV or the search box must pass through this before going into HTML.
export function escapeHtml(text) {
  const codes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return text.replace(/[&<>"']/g, (char) => codes[char]);
}

// "2000-12-05" -> "5 Dec 2000"
export function formatDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${day} ${months[month - 1]} ${year}`;
}

// 32800000 -> "₹3.28 crore", 700000 -> "₹7 lakh"
export function formatCapital(rupees) {
  const amount = Number(rupees);
  const [size, unit] = amount >= 1e7 ? [1e7, 'crore'] : [1e5, 'lakh'];
  return `₹${(amount / size).toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${unit}`;
}

// 32800000 -> "₹3,28,00,000"
export function formatRupees(rupees) {
  return `₹${Number(rupees).toLocaleString('en-IN')}`;
}

// A registration number is six facts joined together:
// "U98736TG2000PTC157129" -> ['U', '98736', 'TG', '2000', 'PTC', '157129']
export function splitNumber(number) {
  return number.match(/^([LU])(\d{5})([A-Z]{2})(\d{4})([A-Z]{3})(\d{6})$/)?.slice(1) ?? [number];
}
