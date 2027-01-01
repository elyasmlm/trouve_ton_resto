const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const SHORT = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type).value;
  return {
    day: SHORT.indexOf(get('weekday').toLowerCase().slice(0, 3)),
    minutes: (Number(get('hour')) % 24) * 60 + Number(get('minute')),
    dateStr: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/**
 * Le resto est-il ouvert à `date` ?
 * @returns {boolean|null} null si on n'a pas d'horaires exploitables
 * Un créneau dont la fermeture est avant l'ouverture (ex. 18:00-02:00) déborde sur le lendemain.
 * Les fermetures temporaires (from/to inclus, YYYY-MM-DD, dans le fuseau du resto) l'emportent.
 */
function isOpenAt(hours, date = new Date()) {
  if (!hours || !hours.weekly) return null;
  let p;
  try {
    p = localParts(date, hours.timezone || 'UTC');
  } catch {
    return null;
  }

  for (const c of [].concat(hours.temporaryClosures || [])) {
    if (c && c.from && c.to && p.dateStr >= c.from && p.dateStr <= c.to) return false;
  }

  for (const s of hours.weekly[DAYS[p.day]] || []) {
    const open = toMinutes(s.open);
    const close = toMinutes(s.close);
    if (close === open) return true; // 24h/24
    if (close > open ? p.minutes >= open && p.minutes < close : p.minutes >= open) return true;
  }
  for (const s of hours.weekly[DAYS[(p.day + 6) % 7]] || []) {
    const open = toMinutes(s.open);
    const close = toMinutes(s.close);
    if (close < open && p.minutes < close) return true;
  }
  return false;
}

const WEEK = 7 * 1440;
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * Horaires sous une forme que la base sait filtrer : des intervalles [s, e[ en minutes depuis lundi 0 h (heure du resto).
 * Un créneau qui déborde de dimanche sur lundi est coupé en deux.
 */
function openIndex(hours) {
  const slots = [];
  WEEKDAYS.forEach((day, i) => {
    for (const slot of hours?.weekly?.[day] || []) {
      const s = i * 1440 + toMinutes(slot.open);
      let e = i * 1440 + toMinutes(slot.close);
      if (e <= s) e += 1440;
      slots.push({ s, e: Math.min(e, WEEK) });
      if (e > WEEK) slots.push({ s: 0, e: e - WEEK });
    }
  });
  const closure = [].concat(hours?.temporaryClosures || [])[0] || {};
  return { tz: hours?.timezone || 'UTC', slots, ...(closure.from && closure.to && { closed_from: closure.from, closed_to: closure.to }) };
}

/**
 * Ouvert ou non, et quand ça change : { is_open, open_change: { at: 'HH:MM', days } }, days = 0 pour aujourd'hui (heure du resto).
 * Pas de open_change si on n'a pas d'horaires, si le resto ne ferme jamais, ou pendant une fermeture temporaire.
 */
function openState(hours, date = new Date()) {
  const is_open = isOpenAt(hours, date);
  if (is_open === null) return { is_open };
  const p = localParts(date, hours.timezone || 'UTC');
  const now = ((p.day + 6) % 7) * 1440 + p.minutes;
  const { slots } = openIndex(hours);
  let change = null; // minutes d'ici là
  if (is_open) {
    // créneaux qui se suivent (dimanche soir puis lundi 0 h) : on va jusqu'à la vraie fermeture
    let end = now;
    for (let next = end; next !== undefined && end - now <= 1440; ) {
      end = next;
      const m = end % WEEK;
      const slot = slots.find((s) => s.s <= m && s.e > m);
      next = slot && end + slot.e - m;
    }
    if (end - now <= 1440) change = end - now;
  } else {
    const waits = slots.map((s) => (s.s - now + WEEK) % WEEK).filter((w) => w > 0);
    const closure = [].concat(hours.temporaryClosures || []).some((c) => c && p.dateStr >= c.from && p.dateStr <= c.to);
    if (waits.length && !closure) change = Math.min(...waits);
  }
  if (change === null) return { is_open };
  const minute = (now + change) % 1440;
  const two = (n) => String(n).padStart(2, '0');
  return { is_open, open_change: { at: `${two(Math.floor(minute / 60))}:${two(minute % 60)}`, days: Math.floor((p.minutes + change) / 1440) } };
}

/** Condition MongoDB équivalente à isOpenAt(), pour les fuseaux donnés. */
function openFilter(date, timezones) {
  return {
    $or: timezones.map((tz) => {
      const p = localParts(date, tz);
      const minute = ((p.day + 6) % 7) * 1440 + p.minutes;
      return {
        'open_index.tz': tz,
        'open_index.slots': { $elemMatch: { s: { $lte: minute }, e: { $gt: minute } } },
        $nor: [{ 'open_index.closed_from': { $lte: p.dateStr }, 'open_index.closed_to': { $gte: p.dateStr } }],
      };
    }),
  };
}

module.exports = { isOpenAt, openState, openIndex, openFilter };