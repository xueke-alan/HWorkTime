"use strict";
const assert = require("node:assert/strict");

// Embed this small decoder next to the calendar data. The binary search in
// date-info.js still receives the original boundaries and signed month numbers.
function decodeMonths(codes, monthNames, dayNames, seasons) {
  const starts = [],
    months = [];
  let offset = 0;
  for (const code of codes) {
    const long = Math.abs(code) > 12;
    starts.push(offset);
    months.push(long ? code - Math.sign(code) * 12 : code);
    offset += long ? 30 : 29;
  }
  const markerTerms = {};
  seasons.forEach(([winter, autumn], i) => {
    const year = 1900 + i;
    markerTerms[year] = [year + "-12-" + winter, year + "-08-" + autumn];
  });
  return { starts, months, monthNames, dayNames, markerTerms };
}

function lunarTable(data) {
  const { starts, months, monthNames, dayNames, markerTerms } = data;
  // The sign already denotes a leap month. Values above 12 in magnitude
  // denote a 30-day month. The final length has no following boundary.
  const codes = months.map((month, i) =>
    starts[i + 1] - starts[i] === 30 ? month + Math.sign(month) * 12 : month,
  );
  const seasons = Object.values(markerTerms).map((terms) =>
    terms.map((date) => date.slice(-2)),
  );
  const args = [codes, monthNames, dayNames, seasons];
  // Check all dates from the upstream library on every build, including leap
  // months and the exceptional winter-solstice table entry.
  assert.deepEqual(decodeMonths(...args), data);
  const decoder = decodeMonths.toString().replaceAll("\r\n", "\n");
  return `(${decoder})(${args.map((value) => JSON.stringify(value)).join(",")})`;
}
module.exports = { lunarTable };
