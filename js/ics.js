const RULES = {
  daily: 'FREQ=DAILY',
  weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  weekly: 'FREQ=WEEKLY',
  biweekly: 'FREQ=WEEKLY;INTERVAL=2',
  monthly: 'FREQ=MONTHLY',
  yearly: 'FREQ=YEARLY'
};

function esc(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}

function compact(d) {
  return d.replace(/-/g, '');
}

function nextDay(d) {
  const [y, m, dd] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd + 1));
  return t.getUTCFullYear() + String(t.getUTCMonth() + 1).padStart(2, '0') + String(t.getUTCDate()).padStart(2, '0');
}

export function taskIcs(t, now) {
  if (!t || !t.title || !/^\d{4}-\d{2}-\d{2}$/.test(t.due || '')) return '';
  const stamp = (now || new Date().toISOString()).replace(/[-:]/g, '').replace(/\.\d+/, '').replace(/Z?$/, 'Z');
  const timed = /^\d{2}:\d{2}$/.test(t.time || '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Inkloom//Reminder//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT'];
  L.push('UID:' + (t.id || 'task') + '-' + compact(t.due) + '@inkloom');
  L.push('DTSTAMP:' + stamp);
  if (timed) {
    const s = compact(t.due) + 'T' + t.time.replace(':', '') + '00';
    L.push('DTSTART:' + s);
    const [h, m] = t.time.split(':').map(Number);
    const e = h * 60 + m + 15;
    const eh = Math.min(23, Math.floor(e / 60));
    const em = e >= 24 * 60 ? 59 : e % 60;
    L.push('DTEND:' + compact(t.due) + 'T' + String(eh).padStart(2, '0') + String(em).padStart(2, '0') + '00');
  } else {
    L.push('DTSTART;VALUE=DATE:' + compact(t.due));
    L.push('DTEND;VALUE=DATE:' + nextDay(t.due));
  }
  L.push('SUMMARY:' + esc(t.title));
  if (t.notes) L.push('DESCRIPTION:' + esc(t.notes));
  if (RULES[t.repeat]) L.push('RRULE:' + RULES[t.repeat]);
  L.push('BEGIN:VALARM');
  L.push('ACTION:DISPLAY');
  L.push('DESCRIPTION:' + esc(t.title));
  L.push(timed ? 'TRIGGER:-PT10M' : 'TRIGGER;RELATED=START:PT9H');
  L.push('END:VALARM');
  L.push('END:VEVENT');
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}
