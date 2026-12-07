/*
    - Created by: Chloe Le
	- Date: Feb 02, 2026
	- Purpose: Check if last week contains any exam or credit recovery dates. If so, skip extracting from D2L and skip updating attendance in PS.

*/

const fs = require('fs');
const path = require('path');

// ---- CONFIG ----
const SKIP_FILE = path.join(__dirname, 'skip_week.txt');

// ---- UTILS ----
function parseDate(str) {
  // str in 'YYYY-MM-DD'
  const parts = str.split('-');
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

// Get Monday to Friday of previous week relative to today
function getPreviousWeekDates() {
  const today = new Date();
  const day = today.getDay(); // 0=Sunday, 1=Monday
  // last Monday = today - day - 6
  const lastMonday = new Date(today);
  lastMonday.setDate(today.getDate() - day - 6);
  const weekDates = [];
  for (let i = 0; i < 5; i++) {
    const d = new Date(lastMonday);
    d.setDate(lastMonday.getDate() + i);
    weekDates.push(d);
  }
  return weekDates;
}

// ---- MAIN ----
function main() {
  // 1. Read skip_week.txt
  if (!fs.existsSync(SKIP_FILE)) {
    console.error(`Skip file not found: ${SKIP_FILE}`);
    process.exit(0); // No file → proceed normally
  }

  const raw = fs.readFileSync(SKIP_FILE, 'utf8');
  const specialDates = raw
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .map(line => {
      const [date, type] = line.split(',').map(s => s.trim());
      return { date: parseDate(date), type: type || 'Special' };
    });

  // 2. Build previous week dates
  const weekDates = getPreviousWeekDates();

  // 3. Check for overlaps
  const overlap = [];
  weekDates.forEach(weekDate => {
    specialDates.forEach(sd => {
      if (sd.date.toDateString() === weekDate.toDateString()) {
        overlap.push({ date: weekDate, type: sd.type });
      }
    });
  });

  if (overlap.length > 0) {
    const msg = overlap
      .map(d => `${d.type} on ${d.date.toISOString().split('T')[0]}`)
      .join(', ');
    console.log('Week skipped due to:', msg);
    process.exit(1); // indicate skip
  } else {
    console.log('No exam or credit recovery dates this week. Proceeding with extraction/update attendance');
    process.exit(0); // proceed
  }
}

main();
