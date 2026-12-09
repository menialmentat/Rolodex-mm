// Rolodex PWA - Version 36 Codebase
const DB_NAME = 'RolodexDB';
const DB_VERSION = 2;
const BACKUP_FILENAME = 'rolodex_backup.json';
const DEFAULT_REMINDER_END_DATE = '2051-10-15';
const THEME_STORAGE_KEY = 'rolodex_theme';
const DEFAULT_APP_NAME = 'Rolodex';
const DEFAULT_APP_DESC = 'Personal Workspace & Timeline';

const THEMES = [
  { key: 'mint', label: 'Mint Light', swatch: '#2fd69e' },
  { key: 'night', label: 'Night Mode', swatch: '#2dd4bf' },
  { key: 'warm', label: 'Warm Sand', swatch: '#e07a3f' },
  { key: 'nordic', label: 'Nordic Slate', swatch: '#3b82f6' },
  { key: 'rose', label: 'Rose Quartz', swatch: '#ec4899' },
  { key: 'oled', label: 'Midnight OLED', swatch: '#38bdf8' }
];

const CSV_TEMPLATES = {
  tasks: {
    label: 'Tasks CSV',
    filename: 'rolodex_tasks_template.csv',
    headers: ['title', 'project', 'assignedPerson', 'deadlineType', 'deadline', 'completed'],
    sample: ['Call Partner', 'Default Tasks', 'John Doe', 'date', '2026-12-15', 'false']
  },
  events: {
    label: 'Events CSV',
    filename: 'rolodex_events_template.csv',
    headers: ['type', 'date', 'persons'],
    sample: ['Birthday', '1992-05-14', 'John Doe; Jane Doe']
  },
  reminders: {
    label: 'Reminders CSV',
    filename: 'rolodex_reminders_template.csv',
    headers: ['title', 'aspect', 'startDate', 'endDate', 'mode', 'repeats', 'repeatMode', 'repeatInterval', 'days'],
    sample: ['Morning Meditation', 'Daily', '2026-12-08', '2051-10-15', 'routine', 'true', 'weekly', '1', '1;3;5']
  },
  people: {
    label: 'People CSV',
    filename: 'rolodex_people_template.csv',
    headers: ['name', 'type', 'phones', 'emails', 'reminderEnabled', 'reminderDays', 'notes'],
    sample: ['Alex Rivera', 'Friends', '+15551234567; +15559876543', 'alex@example.com', 'true', '30', 'Met at conference']
  },
  journal: {
    label: 'Journal CSV',
    filename: 'rolodex_journal_template.csv',
    headers: ['date', 'label', 'text'],
    sample: ['2026-12-08', 'Reflection', 'Completed quarterly planning and followed up with contacts.']
  }
};

let activeCsvTarget = null;
let customEventTypes = ['Birthday', 'Anniversary', 'Death Anniversary', 'Other'];
let currentEventTypeFilter = 'All';

let db = null;
let activeTab = 'home';
let currentWeekOffset = 0;
let currentQuarterOffset = 0;
let currentProject = 'All';
let currentAspect = 'All';
let showReminderSummary = false;
let dayViewShowReminders = false;
let activeDayModalDateStr = null;
let selectedLongPressItem = null;
let selectedEventPersons = [];
let customProjects = ['Default Tasks'];
let customAspects = ['Daily', 'People'];
let customPersonTypes = ['General'];
let currentPersonType = 'All';
let currentTheme = 'mint';
let appName = DEFAULT_APP_NAME;
let appDescription = DEFAULT_APP_DESC;
let editingLogContext = null;
let editingPersonPhoto = null;
let activeDetailPersonId = null;
let isPersonDetailEditing = false;
let personEditDraft = null;
let peopleSearchQuery = '';
let journalSelectedDateStr = null;
let journalSelectedLabels = [];
let journalSearchQuery = '';
let backupDirHandle = null;
let expandedReminderAspect = null;
let activeHabitReminderId = null;
let activeHabitMonthDate = null;

// --- DATE & CALENDAR HELPERS ---
function parseLocalDate(dateStr) {
  if (!dateStr) return null;
  if (dateStr instanceof Date) {
    return new Date(dateStr.getFullYear(), dateStr.getMonth(), dateStr.getDate());
  }
  const parts = String(dateStr).split('-').map(Number);
  if (parts.length === 3 && !parts.some(Number.isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  const d = new Date(dateStr);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function toIsoDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTodayLocal() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function diffDaysLocal(dateA, dateB) {
  const a = parseLocalDate(dateA);
  const b = parseLocalDate(dateB);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcA - utcB) / 86400000);
}

function getDayNameFromDate(dateObj) {
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return dayNames[parseLocalDate(dateObj).getDay()];
}

function getStartOfWeek(d, weekOffset = 0) {
  const base = parseLocalDate(d);
  const day = base.getDay();
  const diff = base.getDate() - day + (weekOffset * 7);
  return new Date(base.getFullYear(), base.getMonth(), diff);
}

function getWeekDateStrings(startDate) {
  const start = parseLocalDate(startDate);
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    dates.push(toIsoDateStr(d));
  }
  return dates;
}

function getIsoWeekStr(dateObj) {
  const localD = parseLocalDate(dateObj);
  const d = new Date(Date.UTC(localD.getFullYear(), localD.getMonth(), localD.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function getIsoWeekRange(weekStr) {
  const match = /^(\d{4})-W(\d{2})$/.exec(String(weekStr || ''));
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const week = parseInt(match[2], 10);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - jan4Day + 1);
  const startUtc = new Date(week1Monday);
  startUtc.setUTCDate(week1Monday.getUTCDate() + (week - 1) * 7);
  const start = new Date(startUtc.getUTCFullYear(), startUtc.getUTCMonth(), startUtc.getUTCDate());
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
  return { start, end };
}

function getMonthRange(refDate) {
  const d = parseLocalDate(refDate);
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { start, end };
}

function getQuarterRange(refDate) {
  const d = parseLocalDate(refDate);
  const qStartMonth = Math.floor(d.getMonth() / 3) * 3;
  const start = new Date(d.getFullYear(), qStartMonth, 1);
  const end = new Date(d.getFullYear(), qStartMonth + 3, 0);
  return { start, end };
}

function isDateWithinRange(dateObj, range) {
  if (!dateObj || !range) return false;
  const d = parseLocalDate(dateObj);
  return d >= range.start && d <= range.end;
}

function getSundayOfWeek(dateObj) {
  const d = parseLocalDate(dateObj);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
}

function getSecondaryCycleStartSunday(dateObj) {
  const d = parseLocalDate(dateObj);
  const year = d.getFullYear();
  const oct16ThisYear = new Date(year, 9, 16);
  const cycleStartThisYear = getSundayOfWeek(oct16ThisYear);

  if (d < cycleStartThisYear) {
    const oct16PrevYear = new Date(year - 1, 9, 16);
    return {
      startSunday: getSundayOfWeek(oct16PrevYear),
      personalYearNum: (year - 1) - 1991
    };
  }

  return {
    startSunday: cycleStartThisYear,
    personalYearNum: year - 1991
  };
}

function getSecondaryCalendarKey(dateObj) {
  const d = parseLocalDate(dateObj);
  const { startSunday, personalYearNum } = getSecondaryCycleStartSunday(d);
  const currentSunday = getSundayOfWeek(d);

  const msPerDay = 1000 * 60 * 60 * 24;
  const diffWeeks = Math.floor((currentSunday - startSunday) / (msPerDay * 7));
  let weekNum = diffWeeks + 1;
  let quarterNum = Math.floor(diffWeeks / 13) + 1;
  let monthNum = Math.floor(diffWeeks / 4) + 1;

  if (quarterNum > 4) quarterNum = 4;
  if (weekNum > 52) {
    weekNum = 0;
    monthNum = 0;
    quarterNum = 4;
  }

  const ww = String(weekNum).padStart(2, '0');
  const qq = String(quarterNum).padStart(2, '0');
  const mm = String(monthNum).padStart(2, '0');
  const yy = String(((personalYearNum % 100) + 100) % 100).padStart(2, '0');

  return `${ww}-${qq}-${mm}-${yy}`;
}

function getRegularCalendarKey(dateObj) {
  const localD = parseLocalDate(dateObj);
  const d = new Date(Date.UTC(localD.getFullYear(), localD.getMonth(), localD.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);

  const dd = String(localD.getDate()).padStart(2, '0');
  const ww = String(weekNo).padStart(2, '0');
  const mm = String(localD.getMonth() + 1).padStart(2, '0');
  const yy = String(localD.getFullYear() % 100).padStart(2, '0');

  return `${dd}-${ww}-${mm}-${yy}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeJsArg(str) {
  return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}


function applyAppBranding(name, desc) {
  appName = (name && String(name).trim()) ? String(name).trim() : DEFAULT_APP_NAME;
  appDescription = (desc && String(desc).trim()) ? String(desc).trim() : DEFAULT_APP_DESC;
  const titleEl = document.getElementById('header-app-title');
  if (titleEl) titleEl.textContent = appName;
  const descEl = document.getElementById('header-context-label');
  if (descEl) descEl.textContent = appDescription;
  const welcomeEl = document.getElementById('onboard-welcome-heading');
  if (welcomeEl) welcomeEl.textContent = `Welcome to ${appName}`;
  document.title = appName;
}

// --- THEME SYSTEM ---
async function applyTheme(themeKey) {
  const valid = THEMES.some(t => t.key === themeKey) ? themeKey : 'mint';
  currentTheme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, valid);
  } catch (_) {}
  if (db) {
    await setMeta('theme', valid);
  }
  renderThemeOptions();
}

function renderThemeOptions() {
  const grid = document.getElementById('theme-options-grid');
  if (!grid) return;
  grid.innerHTML = THEMES.map(t => `
    <button type="button" class="theme-option-btn ${currentTheme === t.key ? 'active' : ''}" onclick="applyTheme('${t.key}')">
      <span class="theme-swatch" style="background:${t.swatch};"></span>
      <span>${escapeHtml(t.label)}</span>
    </button>
  `).join('');
}

// --- INDEXEDDB HELPERS ---
function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };
    request.onupgradeneeded = (e) => {
      const database = e.target.result;
      ['tasks', 'events', 'reminders', 'people'].forEach(store => {
        if (!database.objectStoreNames.contains(store)) {
          database.createObjectStore(store, { keyPath: 'id', autoIncrement: true });
        }
      });
      if (!database.objectStoreNames.contains('meta')) {
        database.createObjectStore('meta', { keyPath: 'key' });
      }
      if (!database.objectStoreNames.contains('dayLogs')) {
        database.createObjectStore('dayLogs', { keyPath: 'date' });
      }
    };
  });
}

function getAll(storeName) {
  return new Promise((resolve) => {
    if (!db || !db.objectStoreNames.contains(storeName)) return resolve([]);
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
  });
}

function getMeta(key) {
  return new Promise((resolve) => {
    if (!db || !db.objectStoreNames.contains('meta')) return resolve(null);
    const tx = db.transaction('meta', 'readonly');
    const req = tx.objectStore('meta').get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
  });
}

function setMeta(key, value) {
  return new Promise((resolve) => {
    if (!db || !db.objectStoreNames.contains('meta')) return resolve();
    const tx = db.transaction('meta', 'readwrite');
    const req = tx.objectStore('meta').put({ key, value });
    req.onsuccess = () => resolve();
  });
}

function saveItem(storeName, item) {
  return new Promise((resolve) => {
    if (item.date) {
      item.secDateKey = getSecondaryCalendarKey(parseLocalDate(item.date));
    }
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = item.id ? store.put(item) : store.add(item);
    req.onsuccess = () => resolve(req.result);
  });
}

function deleteItem(storeName, id) {
  return new Promise((resolve) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(id);
    req.onsuccess = () => resolve();
  });
}

// --- REMINDER MODE & ALERT HELPERS ---
function getReminderMode(reminder) {
  if (!reminder) return 'reminder';
  if (reminder.mode === 'routine' || reminder.mode === 'reminder' || reminder.mode === 'alert') {
    return reminder.mode;
  }
  if (reminder.routine) return 'routine';
  if (reminder.linkedPersonId) return 'alert';
  return 'reminder';
}

function getReminderCycleDays(reminder) {
  const repeatsEnabled = reminder.repeats !== undefined ? Boolean(reminder.repeats) : true;
  if (!repeatsEnabled) return 1;
  const repeatMode = reminder.repeatMode || 'weekly';
  if (repeatMode === 'intervalDays') {
    return Math.max(1, parseInt(reminder.intervalDays || reminder.repeatInterval, 10) || 1);
  }
  if (repeatMode === 'monthly') {
    const mInt = Math.max(1, parseInt(reminder.monthsInterval || reminder.repeatInterval, 10) || 1);
    return mInt * 30;
  }
  const wInt = Math.max(1, parseInt(reminder.weeksInterval || reminder.repeatInterval, 10) || 1);
  const selectedDays = Array.isArray(reminder.days) ? reminder.days : [];
  if (selectedDays.length > 0 && wInt === 1) {
    return Math.max(1, Math.round(7 / selectedDays.length));
  }
  return wInt * 7;
}

/**
 * Evaluates whether an 'alert' mode reminder should surface on Today.
 * Rules:
 * - Shows up ONLY under Today (never Week/Month/Quarter).
 * - Shows up starting 10% of cycle days before the next uncompleted target date
 *   (e.g., 30 days -> at least 3 days before target date), and stays visible if overdue.
 * - Tracks days since last completion (or start date if never completed).
 * - When marked completed on Today, marks completion on Today (instead of the next target date)
 *   and re-anchors the next target date to Today + cycleDays so it disappears until the next lead window.
 */
function getAlertStatusForToday(reminder, todayObj = getTodayLocal()) {
  const today = parseLocalDate(todayObj);
  const todayStr = toIsoDateStr(today);
  const start = parseLocalDate(reminder.startDate) || today;
  const end = parseLocalDate(reminder.endDate || DEFAULT_REMINDER_END_DATE);
  if (today < start || (end && today > end)) return null;

  const occs = getReminderOccurrenceDates(reminder);
  const completedOccs = occs
    .filter(o => Boolean(o.completed) && o.date <= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date));

  const lastCompletedOcc = completedOccs.length ? completedOccs[completedOccs.length - 1] : null;
  const completedToday = Boolean(lastCompletedOcc && lastCompletedOcc.date === todayStr);

  // Days since last completed date (or since startDate if never completed)
  const referencePastDate = lastCompletedOcc ? parseLocalDate(lastCompletedOcc.date) : start;
  const daysSince = Math.max(0, diffDaysLocal(today, referencePastDate));

  // If completed today, still show under Today as checked so user can see/undo it today
  if (completedToday) {
    return {
      visible: true,
      completedToday: true,
      daysSince,
      targetDate: todayStr,
      daysUntilTarget: 0
    };
  }

  // Find next uncompleted scheduled occurrence >= referencePastDate
  const upcomingUncompleted = occs
    .filter(o => !o.completed && o.date >= toIsoDateStr(referencePastDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const nextTargetStr = upcomingUncompleted.length ? upcomingUncompleted[0].date : null;
  if (!nextTargetStr) return null;

  const nextTargetDate = parseLocalDate(nextTargetStr);
  const cycleDays = getReminderCycleDays(reminder);
  const leadDays = Math.max(1, Math.ceil(cycleDays * 0.10));
  const daysUntilTarget = diffDaysLocal(nextTargetDate, today);

  // Show if within the 10% lead window before target date, or on/past target date (overdue)
  if (daysUntilTarget <= leadDays) {
    return {
      visible: true,
      completedToday: false,
      daysSince,
      targetDate: nextTargetStr,
      daysUntilTarget
    };
  }

  return null;
}

// --- PERSON REMINDER GENERATION & SYNC ---
function generateEveryNDaysOccurrences(startDateStr, intervalDays, endDateStr = DEFAULT_REMINDER_END_DATE, preservedPastMap = new Map()) {
  const occurrences = [];
  const start = parseLocalDate(startDateStr);
  const end = parseLocalDate(endDateStr);
  const step = Math.max(1, parseInt(intervalDays, 10) || 30);
  if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return occurrences;

  let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (cursor <= end) {
    const dStr = toIsoDateStr(cursor);
    occurrences.push({
      date: dStr,
      completed: preservedPastMap.has(dStr) ? Boolean(preservedPastMap.get(dStr)) : false
    });
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + step);
  }
  return occurrences;
}

async function syncPersonReminder(person) {
  if (!person || !person.id) return;
  if (!customAspects.includes('People')) {
    customAspects.push('People');
  }

  const reminders = await getAll('reminders');
  const existingRem = reminders.find(r => String(r.linkedPersonId) === String(person.id));
  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);

  if (!person.reminderEnabled) {
    if (existingRem) {
      const pastOccs = getReminderOccurrenceDates(existingRem).filter(occ => occ.date < todayStr);
      if (pastOccs.length > 0) {
        existingRem.occurrences = pastOccs;
        existingRem.endDate = pastOccs[pastOccs.length - 1].date;
        existingRem.repeats = false;
        await saveItem('reminders', existingRem);
      } else {
        await deleteItem('reminders', existingRem.id);
      }
    }
    return;
  }

  const intervalDays = [7, 15, 30, 90].includes(parseInt(person.reminderDays, 10))
    ? parseInt(person.reminderDays, 10)
    : 30;
  const remTitle = `Connect with ${person.name}`;

  if (!existingRem) {
    // First instance on creation is marked completed today; next target date is today + intervalDays
    const firstTarget = new Date(today.getFullYear(), today.getMonth(), today.getDate() + intervalDays);
    const firstTargetStr = toIsoDateStr(firstTarget);
    const futureOccs = generateEveryNDaysOccurrences(firstTargetStr, intervalDays, DEFAULT_REMINDER_END_DATE);
    const newRem = {
      title: remTitle,
      startDate: todayStr,
      endDate: DEFAULT_REMINDER_END_DATE,
      mode: 'alert',
      routine: false,
      repeats: true,
      repeatMode: 'intervalDays',
      intervalDays,
      repeatInterval: intervalDays,
      aspect: 'People',
      linkedPersonId: person.id,
      days: [],
      occurrences: [{ date: todayStr, completed: true }, ...futureOccs]
    };
    await saveItem('reminders', newRem);
    return;
  }

  const oldOccs = getReminderOccurrenceDates(existingRem);
  const pastOccs = oldOccs.filter(occ => occ.date < todayStr || (occ.date === todayStr && occ.completed));
  const nextStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() + intervalDays);
  const futureOccs = generateEveryNDaysOccurrences(toIsoDateStr(nextStart), intervalDays, DEFAULT_REMINDER_END_DATE);

  existingRem.title = remTitle;
  existingRem.aspect = 'People';
  existingRem.mode = 'alert';
  existingRem.routine = false;
  existingRem.repeats = true;
  existingRem.repeatMode = 'intervalDays';
  existingRem.intervalDays = intervalDays;
  existingRem.repeatInterval = intervalDays;
  existingRem.endDate = DEFAULT_REMINDER_END_DATE;
  if (!existingRem.startDate) existingRem.startDate = todayStr;
  existingRem.occurrences = [...pastOccs, ...futureOccs];

  await saveItem('reminders', existingRem);
}

// --- BIDIRECTIONAL RELATIONSHIP SYNC ---
function getInverseRelationshipLabel(relName, sourcePerson, targetPerson) {
  const raw = String(relName || '').trim();
  const lower = raw.toLowerCase();
  const directPairs = {
    'spouse': 'Spouse',
    'husband': 'Wife',
    'wife': 'Husband',
    'partner': 'Partner',
    'father': 'Child',
    'mother': 'Child',
    'dad': 'Child',
    'mom': 'Child',
    'parent': 'Child',
    'son': 'Parent',
    'daughter': 'Parent',
    'child': 'Parent',
    'brother': 'Sibling',
    'sister': 'Sibling',
    'sibling': 'Sibling',
    'friend': 'Friend',
    'colleague': 'Colleague',
    'coworker': 'Coworker',
    'manager': 'Direct Report',
    'boss': 'Direct Report',
    'direct report': 'Manager',
    'mentor': 'Mentee',
    'mentee': 'Mentor',
    'cousin': 'Cousin',
    'grandfather': 'Grandchild',
    'grandmother': 'Grandchild',
    'grandparent': 'Grandchild',
    'grandson': 'Grandparent',
    'granddaughter': 'Grandparent',
    'grandchild': 'Grandparent',
    'uncle': 'Niece/Nephew',
    'aunt': 'Niece/Nephew',
    'nephew': 'Aunt/Uncle',
    'niece': 'Aunt/Uncle',
    'related': 'Related'
  };
  if (directPairs[lower]) return directPairs[lower];
  return raw || 'Related';
}

async function syncBidirectionalRelationships(sourcePerson, previousRelationships = []) {
  if (!sourcePerson || !sourcePerson.id) return;
  const allPeople = await getAll('people');
  const sourceIdStr = String(sourcePerson.id);
  const currentRels = Array.isArray(sourcePerson.relationships) ? sourcePerson.relationships : [];
  const currentTargetIds = new Set(currentRels.map(r => String(r.targetId)));

  // Remove stale reciprocal links that were removed from sourcePerson
  for (const prev of previousRelationships) {
    const prevTargetIdStr = String(prev.targetId);
    if (!currentTargetIds.has(prevTargetIdStr) && prevTargetIdStr !== sourceIdStr) {
      const targetPerson = allPeople.find(p => String(p.id) === prevTargetIdStr);
      if (targetPerson && Array.isArray(targetPerson.relationships)) {
        const filtered = targetPerson.relationships.filter(r => String(r.targetId) !== sourceIdStr);
        if (filtered.length !== targetPerson.relationships.length) {
          targetPerson.relationships = filtered;
          await saveItem('people', targetPerson);
        }
      }
    }
  }

  // Add or update reciprocal links on each currently tagged target person
  for (const rel of currentRels) {
    const targetIdStr = String(rel.targetId);
    if (!targetIdStr || targetIdStr === sourceIdStr) continue;
    const targetPerson = allPeople.find(p => String(p.id) === targetIdStr);
    if (!targetPerson) continue;

    if (!Array.isArray(targetPerson.relationships)) {
      targetPerson.relationships = [];
    }

    const reciprocalLabel = getInverseRelationshipLabel(rel.relName, sourcePerson, targetPerson);
    const existingIdx = targetPerson.relationships.findIndex(r => String(r.targetId) === sourceIdStr);
    if (existingIdx === -1) {
      targetPerson.relationships.push({
        targetId: sourceIdStr,
        relName: reciprocalLabel
      });
      await saveItem('people', targetPerson);
    } else if (!targetPerson.relationships[existingIdx].relName || targetPerson.relationships[existingIdx].relName === 'Related') {
      targetPerson.relationships[existingIdx].relName = reciprocalLabel;
      await saveItem('people', targetPerson);
    }
  }
}

// --- CSV IMPORT / TEMPLATE ENGINE ---
function openCsvImportModal(targetKey) {
  const cfg = CSV_TEMPLATES[targetKey];
  if (!cfg) return;
  activeCsvTarget = targetKey;
  document.getElementById('csv-modal-title').textContent = `Import ${cfg.label}`;
  document.getElementById('csv-modal-desc').textContent =
    `Headers: ${cfg.headers.join(', ')}`;
  const fileInput = document.getElementById('csv-upload-file-input');
  if (fileInput) fileInput.value = '';
  document.getElementById('csv-import-modal')?.classList.remove('hidden');
}

function escapeCsvCell(val) {
  const str = String(val === undefined || val === null ? '' : val);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvTemplateForTarget(targetKey) {
  const cfg = CSV_TEMPLATES[targetKey];
  if (!cfg) return;
  const headerLine = cfg.headers.map(escapeCsvCell).join(',');
  const sampleLine = cfg.sample.map(escapeCsvCell).join(',');
  const csvContent = `${headerLine}\n${sampleLine}\n`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = cfg.filename;
  a.click();
  URL.revokeObjectURL(url);
}

function parseCsvText(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows.filter(r => r.some(cell => cell !== ''));
}

async function handleCsvFileImport() {
  if (!activeCsvTarget) return;
  const fileInput = document.getElementById('csv-upload-file-input');
  const file = fileInput && fileInput.files && fileInput.files[0];
  if (!file) {
    alert('Please select a CSV file first.');
    return;
  }

  const rawText = await file.text();
  const rows = parseCsvText(rawText);
  if (rows.length < 2) {
    alert('CSV file must contain a header row and at least one data row.');
    return;
  }

  const headers = rows[0].map(h => h.toLowerCase().trim());
  const dataRows = rows.slice(1);
  let importedCount = 0;

  const getCol = (r, colName) => {
    const idx = headers.indexOf(colName.toLowerCase());
    return idx !== -1 && r[idx] !== undefined ? r[idx].trim() : '';
  };

  if (activeCsvTarget === 'tasks') {
    const people = await getAll('people');
    for (const r of dataRows) {
      const title = getCol(r, 'title');
      const deadline = getCol(r, 'deadline');
      if (!title || !deadline) continue;
      const project = getCol(r, 'project') || 'Default Tasks';
      if (!customProjects.includes(project)) customProjects.push(project);
      const assignedRaw = getCol(r, 'assignedPerson');
      const matchedPerson = people.find(p =>
        (p.name || '').toLowerCase() === assignedRaw.toLowerCase() ||
        (p.code || '').toLowerCase() === assignedRaw.toLowerCase()
      );
      const deadlineType = getCol(r, 'deadlineType') || inferDeadlineType(deadline);
      const completed = ['true', '1', 'yes', 'done'].includes(getCol(r, 'completed').toLowerCase());

      await saveItem('tasks', {
        title,
        project,
        assigned: matchedPerson ? String(matchedPerson.id) : '',
        deadlineType,
        deadline,
        completed
      });
      importedCount++;
    }
  } else if (activeCsvTarget === 'events') {
    for (const r of dataRows) {
      const type = getCol(r, 'type') || 'Birthday';
      const date = getCol(r, 'date');
      if (!date) continue;
      if (!customEventTypes.includes(type)) {
        customEventTypes.push(type);
        await setMeta('customEventTypes', customEventTypes);
      }
      const personsStr = getCol(r, 'persons');
      const persons = personsStr ? personsStr.split(/[;|]/).map(s => s.trim()).filter(Boolean) : [];
      await saveItem('events', { type, date, persons });
      importedCount++;
    }
  } else if (activeCsvTarget === 'reminders') {
    for (const r of dataRows) {
      const title = getCol(r, 'title');
      const startDate = getCol(r, 'startDate') || toIsoDateStr(getTodayLocal());
      if (!title) continue;
      const aspect = getCol(r, 'aspect') || 'Daily';
      if (!customAspects.includes(aspect)) customAspects.push(aspect);
      const endDate = getCol(r, 'endDate') || DEFAULT_REMINDER_END_DATE;
      const modeRaw = getCol(r, 'mode').toLowerCase();
      const routineLegacy = ['true', '1', 'yes'].includes(getCol(r, 'routine').toLowerCase());
      const mode = ['routine', 'reminder', 'alert'].includes(modeRaw)
        ? modeRaw
        : (routineLegacy ? 'routine' : 'reminder');
      const repeatsRaw = getCol(r, 'repeats').toLowerCase();
      const repeats = repeatsRaw === '' ? true : ['true', '1', 'yes'].includes(repeatsRaw);
      const repeatModeRaw = getCol(r, 'repeatMode').toLowerCase();
      const repeatMode = (repeatModeRaw === 'days' || repeatModeRaw === 'intervaldays')
        ? 'intervalDays'
        : (repeatModeRaw === 'monthly' ? 'monthly' : 'weekly');
      const repeatInterval = Math.max(1, parseInt(getCol(r, 'repeatInterval'), 10) || 1);
      const daysRaw = getCol(r, 'days');
      const days = daysRaw
        ? daysRaw.split(/[;|]/).map(d => parseInt(d.trim(), 10)).filter(n => !Number.isNaN(n) && n >= 0 && n <= 6)
        : [];

      const rem = {
        title,
        startDate,
        endDate,
        mode,
        routine: mode === 'routine',
        repeats,
        repeatMode,
        repeatInterval,
        intervalDays: repeatMode === 'intervalDays' ? repeatInterval : 1,
        weeksInterval: repeatMode === 'weekly' ? repeatInterval : 1,
        monthsInterval: repeatMode === 'monthly' ? repeatInterval : 1,
        aspect,
        days,
        occurrences: []
      };
      rem.occurrences = generateReminderOccurrences(rem);
      await saveItem('reminders', rem);
      importedCount++;
    }
  } else if (activeCsvTarget === 'people') {
    let people = await getAll('people');
    for (const r of dataRows) {
      const name = getCol(r, 'name');
      if (!name) continue;
      const pType = getCol(r, 'type') || 'General';
      if (!customPersonTypes.includes(pType)) customPersonTypes.push(pType);
      const phones = getCol(r, 'phones').split(/[;|]/).map(s => s.trim()).filter(Boolean);
      const emails = getCol(r, 'emails').split(/[;|]/).map(s => s.trim()).filter(Boolean);
      const reminderEnabled = ['true', '1', 'yes'].includes(getCol(r, 'reminderEnabled').toLowerCase());
      const rawDays = parseInt(getCol(r, 'reminderDays'), 10);
      const reminderDays = [7, 15, 30, 90].includes(rawDays) ? rawDays : 30;
      const notesRaw = getCol(r, 'notes');
      const notesList = notesRaw
        ? notesRaw.split(/[;|]/).map(s => s.trim()).filter(Boolean).map((txt, idx) => ({
            id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            text: txt,
            createdAt: Date.now()
          }))
        : [];
      const code = generateNextPersonCode(people);
      const personObj = {
        code,
        name,
        type: pType,
        photo: null,
        phones,
        emails,
        relationships: [],
        reminderEnabled,
        reminderDays,
        notes: notesList.map(n => n.text).join('\n'),
        notesList
      };
      const newId = await saveItem('people', personObj);
      personObj.id = newId;
      people.push(personObj);
      if (reminderEnabled) {
        await syncPersonReminder(personObj);
      }
      importedCount++;
    }
  } else if (activeCsvTarget === 'journal') {
    for (const r of dataRows) {
      const dateStr = getCol(r, 'date') || journalSelectedDateStr || toIsoDateStr(getTodayLocal());
      const text = getCol(r, 'text');
      if (!text) continue;
      const label = getCol(r, 'label') || 'General';
      const existing = await getDayLog(dateStr);
      const entries = normalizeDayLogEntries(existing);
      entries.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        label,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
      const secDateKey = getSecondaryCalendarKey(parseLocalDate(dateStr));
      await putDayLogRecord({ date: dateStr, secDateKey, entries });
      importedCount++;
    }
  }

  document.getElementById('csv-import-modal')?.classList.add('hidden');
  renderAll();
  alert(`Successfully imported ${importedCount} record(s).`);
}

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', async () => {
  let savedLocalTheme = 'mint';
  try {
    savedLocalTheme = localStorage.getItem(THEME_STORAGE_KEY) || 'mint';
  } catch (_) {}
  applyTheme(savedLocalTheme);

  const todayLocal = getTodayLocal();
  journalSelectedDateStr = toIsoDateStr(todayLocal);
  const badgeEl = document.getElementById('header-today-badge');
  if (badgeEl) {
    badgeEl.textContent = todayLocal.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  await initDB();
  const dbTheme = await getMeta('theme');
  if (dbTheme) {
    await applyTheme(dbTheme);
  }
  const savedAppName = await getMeta('appName');
  const savedAppDesc = await getMeta('appDescription');
  applyAppBranding(savedAppName, savedAppDesc);
  const savedEventTypes = await getMeta('customEventTypes');
  if (Array.isArray(savedEventTypes) && savedEventTypes.length) {
    customEventTypes = [...new Set(['Birthday', 'Anniversary', 'Death Anniversary', 'Other', ...savedEventTypes])];
  }

  populateMonthlyDayDropdown(todayLocal.getDate());
  registerServiceWorker();
  setupTabNavigation();
  setupEventListeners();
  await initBackupSystem();
  await checkFirstInstanceSetup();
  renderAll();
});

function showWelcomeSplashFor3Seconds(userName) {
  return new Promise((resolve) => {
    const splash = document.getElementById('welcome-splash-screen');
    const titleEl = document.getElementById('welcome-splash-title');
    const subEl = document.getElementById('welcome-splash-subtitle');
    if (!splash) return resolve();

    const cleanName = String(userName || '').replace(/\s*\(Myself\)\s*$/i, '').trim();
    if (titleEl) {
      titleEl.textContent = cleanName ? `Welcome, ${cleanName}!` : `Welcome to ${appName}`;
    }
    if (subEl) {
      subEl.textContent = appDescription || DEFAULT_APP_DESC;
    }
    splash.classList.remove('hidden');
    setTimeout(() => {
      splash.classList.add('hidden');
      resolve();
    }, 3000);
  });
}

async function checkFirstInstanceSetup() {
  const onboarded = await getMeta('firstInstanceCompleted');
  let userDisplayName = await getMeta('userDisplayName');
  const existingPeople = await getAll('people');

  if (!userDisplayName && existingPeople.length > 0) {
    const myselfCard = existingPeople.find(p => /\(Myself\)/i.test(p.name || '')) || existingPeople[0];
    if (myselfCard && myselfCard.name) {
      userDisplayName = myselfCard.name.replace(/\s*\(Myself\)\s*$/i, '').trim();
      await setMeta('userDisplayName', userDisplayName);
    }
  }

  if (onboarded || existingPeople.length > 0) {
    if (!onboarded) await setMeta('firstInstanceCompleted', true);
    if (userDisplayName) {
      await showWelcomeSplashFor3Seconds(userDisplayName);
    } else {
      document.getElementById('first-instance-modal')?.classList.remove('hidden');
    }
    return;
  }

  document.getElementById('first-instance-modal')?.classList.remove('hidden');
}

async function handleFirstInstanceSubmit(e) {
  e.preventDefault();
  const firstName = document.getElementById('onboard-first-name')?.value.trim() || '';
  const lastName = document.getElementById('onboard-last-name')?.value.trim() || '';
  const email = document.getElementById('onboard-email')?.value.trim() || '';
  if (!firstName || !lastName || !email) return;

  const cleanDisplayName = `${firstName} ${lastName}`.trim();
  const fullName = `${cleanDisplayName} (Myself)`;
  const people = await getAll('people');
  const code = generateNextPersonCode(people);

  if (!customPersonTypes.includes('General')) {
    customPersonTypes.unshift('General');
  }

  const selfPerson = {
    code,
    name: fullName,
    type: 'General',
    photo: null,
    phones: [],
    emails: [email],
    relationships: [],
    reminderEnabled: false,
    reminderDays: 30,
    notes: '',
    notesList: []
  };

  await saveItem('people', selfPerson);
  await setMeta('firstInstanceCompleted', true);
  await setMeta('userDisplayName', cleanDisplayName);
  document.getElementById('first-instance-modal')?.classList.add('hidden');
  renderAll();
  await showWelcomeSplashFor3Seconds(cleanDisplayName);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.error('SW reg error:', err));
  }
}

function setupEventListeners() {
  // Paperclip CSV buttons across Tasks, Events, Reminders, People, Journal
  document.querySelectorAll('.paperclip-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = btn.dataset.csvTarget;
      openCsvImportModal(target);
    });
  });

  document.getElementById('close-csv-import-modal')?.addEventListener('click', () => {
    document.getElementById('csv-import-modal')?.classList.add('hidden');
  });
  document.getElementById('csv-import-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'csv-import-modal') {
      document.getElementById('csv-import-modal').classList.add('hidden');
    }
  });
  document.getElementById('csv-download-template-btn')?.addEventListener('click', () => {
    if (activeCsvTarget) downloadCsvTemplateForTarget(activeCsvTarget);
  });
  document.getElementById('csv-import-submit-btn')?.addEventListener('click', handleCsvFileImport);

  // Person reminder checkbox toggle
  document.getElementById('person-reminder-enabled')?.addEventListener('change', (e) => {
    const sel = document.getElementById('person-reminder-days');
    if (sel) sel.disabled = !e.target.checked;
  });

  document.getElementById('settings-btn').addEventListener('click', async () => {
    renderThemeOptions();
    const nameInp = document.getElementById('settings-app-name');
    const descInp = document.getElementById('settings-app-desc');
    if (nameInp) nameInp.value = appName;
    if (descInp) descInp.value = appDescription;
    await refreshBackupStatusUI();
    document.getElementById('settings-modal').classList.remove('hidden');
  });
  document.getElementById('save-app-branding-btn')?.addEventListener('click', async () => {
    const nameVal = document.getElementById('settings-app-name')?.value.trim() || DEFAULT_APP_NAME;
    const descVal = document.getElementById('settings-app-desc')?.value.trim() || DEFAULT_APP_DESC;
    applyAppBranding(nameVal, descVal);
    await setMeta('appName', appName);
    await setMeta('appDescription', appDescription);
    alert('App name and description saved.');
  });
  document.getElementById('close-settings-modal').addEventListener('click', () => {
    document.getElementById('settings-modal').classList.add('hidden');
  });
  document.getElementById('settings-modal').addEventListener('click', (e) => {
    if (e.target.id === 'settings-modal') {
      document.getElementById('settings-modal').classList.add('hidden');
    }
  });

  document.getElementById('push-backup-btn').addEventListener('click', () => {
    pushBackupToFolder(false);
  });
  document.getElementById('share-backup-btn')?.addEventListener('click', openShareBackupModal);
  document.getElementById('close-share-backup-modal')?.addEventListener('click', () => {
    document.getElementById('share-backup-modal').classList.add('hidden');
  });
  document.getElementById('share-option-cancel-btn')?.addEventListener('click', () => {
    document.getElementById('share-backup-modal').classList.add('hidden');
  });
  document.getElementById('share-option-system-btn')?.addEventListener('click', async () => {
    document.getElementById('share-backup-modal').classList.add('hidden');
    await shareBackupFile();
  });
  document.getElementById('share-option-download-btn')?.addEventListener('click', async () => {
    document.getElementById('share-backup-modal').classList.add('hidden');
    const payload = await buildFullBackupPayload();
    downloadJsonFile(JSON.stringify(payload, null, 2), BACKUP_FILENAME);
  });
  document.getElementById('share-option-copy-btn')?.addEventListener('click', async () => {
    document.getElementById('share-backup-modal').classList.add('hidden');
    const payload = await buildFullBackupPayload();
    const jsonText = JSON.stringify(payload, null, 2);
    try {
      await navigator.clipboard.writeText(jsonText);
      alert('Backup JSON copied to clipboard.');
    } catch (_) {
      downloadJsonFile(jsonText, BACKUP_FILENAME);
    }
  });

  document.getElementById('update-from-backup-btn')?.addEventListener('click', updateDataFromBackup);

  const summaryToggle = document.getElementById('home-summary-toggle');
  if (summaryToggle) {
    summaryToggle.addEventListener('change', (e) => {
      showReminderSummary = e.target.checked;
      const sub = document.getElementById('agenda-mode-subtitle');
      if (sub) sub.textContent = showReminderSummary ? 'Reminders, Routines & Alerts' : 'Tasks & Events';
      renderHome();
    });
  }

  // Day modal controls
  const dayModal = document.getElementById('day-details-modal');
  dayModal.addEventListener('click', (e) => {
    if (e.target.id === 'day-details-modal') {
      dayModal.classList.add('hidden');
    }
  });

  document.getElementById('day-prev-btn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    await stepDayDetailsModal(-1);
  });
  document.getElementById('day-next-btn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    await stepDayDetailsModal(1);
  });

  const dayRemindersToggle = document.getElementById('day-view-reminders-toggle');
  if (dayRemindersToggle) {
    dayRemindersToggle.addEventListener('change', async (e) => {
      dayViewShowReminders = e.target.checked;
      const modeLbl = document.getElementById('day-view-mode-label');
      if (modeLbl) modeLbl.textContent = dayViewShowReminders ? 'Reminders' : 'Tasks & Events';
      if (activeDayModalDateStr) {
        const dObj = parseLocalDate(activeDayModalDateStr);
        await showDayDetails(getDayNameFromDate(dObj), activeDayModalDateStr, null, null, null, dObj);
      }
    });
  }

  // Tasks Modal Controls
  document.getElementById('open-new-task-modal-btn')?.addEventListener('click', () => {
    resetTaskForm();
    document.getElementById('task-modal')?.classList.remove('hidden');
  });
  document.getElementById('close-task-modal')?.addEventListener('click', () => {
    document.getElementById('task-modal')?.classList.add('hidden');
  });
  document.getElementById('task-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'task-modal') {
      document.getElementById('task-modal').classList.add('hidden');
    }
  });

  // Events Modal Controls
  document.getElementById('open-new-event-modal-btn')?.addEventListener('click', () => {
    resetEventForm();
    document.getElementById('event-modal')?.classList.remove('hidden');
  });
  document.getElementById('close-event-modal')?.addEventListener('click', () => {
    document.getElementById('event-modal')?.classList.add('hidden');
  });
  document.getElementById('event-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'event-modal') {
      document.getElementById('event-modal').classList.add('hidden');
    }
  });

  // Reminders Modal Controls
  document.getElementById('open-new-reminder-modal-btn')?.addEventListener('click', () => {
    resetReminderForm();
    document.getElementById('reminder-modal')?.classList.remove('hidden');
  });
  document.getElementById('close-reminder-modal')?.addEventListener('click', () => {
    document.getElementById('reminder-modal')?.classList.add('hidden');
  });
  document.getElementById('reminder-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'reminder-modal') {
      document.getElementById('reminder-modal').classList.add('hidden');
    }
  });

  // Three-state pill toggle for Reminder Mode (Routine / Reminder / Alert)
  const triToggleBtn = document.getElementById('reminder-mode-toggle');
  if (triToggleBtn) {
    triToggleBtn.querySelectorAll('.tri-zone').forEach(zone => {
      zone.addEventListener('click', (e) => {
        e.stopPropagation();
        setReminderModeToggle(zone.dataset.mode);
      });
    });
    triToggleBtn.addEventListener('click', () => {
      const order = ['routine', 'reminder', 'alert'];
      const cur = document.getElementById('reminder-mode')?.value || 'reminder';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      setReminderModeToggle(next);
    });
  }

  document.getElementById('first-instance-form')?.addEventListener('submit', handleFirstInstanceSubmit);

  // People modal controls
  document.getElementById('toggle-person-form-btn')?.addEventListener('click', () => {
    resetPersonFormForCreate();
    document.getElementById('add-person-modal')?.classList.remove('hidden');
  });
  document.getElementById('close-add-person-modal')?.addEventListener('click', () => {
    document.getElementById('add-person-modal')?.classList.add('hidden');
  });
  document.getElementById('add-person-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'add-person-modal') {
      document.getElementById('add-person-modal').classList.add('hidden');
    }
  });
  document.getElementById('person-details-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'person-details-modal') {
      isPersonDetailEditing = false;
      personEditDraft = null;
      document.getElementById('person-details-modal').classList.add('hidden');
    }
  });

  attachAtMentionAutocomplete(
    document.getElementById('journal-quick-text'),
    document.getElementById('journal-mention-dropdown')
  );

  document.getElementById('journal-quick-add-btn')?.addEventListener('click', async () => {
    window.cachedPeople = await getAll('people');
    const qf = document.getElementById('journal-quick-form');
    if (qf) {
      qf.classList.remove('hidden');
      document.getElementById('journal-quick-text')?.focus();
    }
  });

  document.getElementById('journal-quick-cancel-btn')?.addEventListener('click', () => {
    document.getElementById('journal-quick-form')?.classList.add('hidden');
  });

  document.getElementById('journal-quick-save-btn')?.addEventListener('click', async () => {
    const labelEl = document.getElementById('journal-quick-label');
    const textEl = document.getElementById('journal-quick-text');
    const text = textEl ? textEl.value.trim() : '';
    if (!text) return;
    const label = (labelEl && labelEl.value.trim()) ? labelEl.value.trim() : 'General';
    const dateStr = journalSelectedDateStr || toIsoDateStr(getTodayLocal());
    const existing = await getDayLog(dateStr);
    const entries = normalizeDayLogEntries(existing);
    entries.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      label,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    const secDateKey = getSecondaryCalendarKey(parseLocalDate(dateStr));
    await putDayLogRecord({ date: dateStr, secDateKey, entries });
    await syncTaggedPeopleNotesFromLog(dateStr, text);
    if (labelEl) labelEl.value = '';
    if (textEl) textEl.value = '';
    document.getElementById('journal-quick-form')?.classList.add('hidden');
    renderPeople();
    renderJournal();
  });

  document.getElementById('prev-week-btn').addEventListener('click', () => { currentWeekOffset--; renderHome(); });
  document.getElementById('next-week-btn').addEventListener('click', () => { currentWeekOffset++; renderHome(); });
  document.getElementById('reset-week-btn').addEventListener('click', () => { currentWeekOffset = 0; renderHome(); });
  setupSwipeToCloseModal('day-details-modal');

  document.getElementById('close-reminder-calendar-modal')?.addEventListener('click', () => {
    document.getElementById('reminder-calendar-modal').classList.add('hidden');
    activeHabitReminderId = null;
  });
  document.getElementById('habit-prev-month-btn')?.addEventListener('click', async () => {
    if (!activeHabitMonthDate) activeHabitMonthDate = getTodayLocal();
    activeHabitMonthDate = new Date(activeHabitMonthDate.getFullYear(), activeHabitMonthDate.getMonth() - 1, 1);
    await renderReminderHabitCalendarModal();
  });
  document.getElementById('habit-next-month-btn')?.addEventListener('click', async () => {
    if (!activeHabitMonthDate) activeHabitMonthDate = getTodayLocal();
    activeHabitMonthDate = new Date(activeHabitMonthDate.getFullYear(), activeHabitMonthDate.getMonth() + 1, 1);
    await renderReminderHabitCalendarModal();
  });

  document.getElementById('task-deadline-type').addEventListener('change', updateTaskDeadlineInput);
  document.getElementById('task-form').addEventListener('submit', handleTaskSubmit);
  document.getElementById('add-project-btn').addEventListener('click', () => addProjectPrompt());

  document.getElementById('event-form').addEventListener('submit', handleEventSubmit);
  document.getElementById('add-event-type-btn')?.addEventListener('click', () => addEventTypePrompt());
  document.getElementById('prev-quarter-btn')?.addEventListener('click', () => { currentQuarterOffset--; renderEvents(); });
  document.getElementById('next-quarter-btn')?.addEventListener('click', () => { currentQuarterOffset++; renderEvents(); });
  document.getElementById('reset-quarter-btn')?.addEventListener('click', () => { currentQuarterOffset = 0; renderEvents(); });

  // Reminder repeat controls
  document.getElementById('reminder-repeats-toggle')?.addEventListener('change', (e) => {
    document.getElementById('reminder-repeat-options')?.classList.toggle('hidden', !e.target.checked);
  });
  document.getElementById('reminder-repeat-unit')?.addEventListener('change', (e) => {
    setReminderRepeatMode(e.target.value);
  });
  document.getElementById('reminder-start-date')?.addEventListener('change', (e) => {
    const startObj = parseLocalDate(e.target.value);
    if (startObj) {
      populateMonthlyDayDropdown(startObj.getDate());
      const weekNum = Math.min(4, Math.ceil(startObj.getDate() / 7));
      const wnSel = document.getElementById('monthly-week-num-select');
      const wdSel = document.getElementById('monthly-weekday-select');
      if (wnSel) wnSel.value = String(weekNum);
      if (wdSel) wdSel.value = String(startObj.getDay());
    }
  });

  document.getElementById('reminder-form').addEventListener('submit', handleReminderSubmit);
  document.querySelectorAll('.day-chip').forEach(chip => {
    chip.addEventListener('click', () => chip.classList.toggle('selected'));
  });
  document.getElementById('add-aspect-btn').addEventListener('click', () => addAspectPrompt());

  document.getElementById('add-person-type-btn')?.addEventListener('click', () => addPersonTypePrompt());
  document.getElementById('add-phone-btn').addEventListener('click', () => addDynamicField('phones-container', 'phone', ''));
  document.getElementById('add-email-btn').addEventListener('click', () => addDynamicField('emails-container', 'email', ''));
  document.getElementById('add-relationship-btn').addEventListener('click', () => addRelationshipField());
  document.getElementById('person-photo-input').addEventListener('change', handlePersonPhotoInputChange);
  document.getElementById('person-form').addEventListener('submit', handlePersonSubmit);
  document.getElementById('close-person-modal').addEventListener('click', () => {
    isPersonDetailEditing = false;
    personEditDraft = null;
    document.getElementById('person-details-modal').classList.add('hidden');
  });

  const peopleSearch = document.getElementById('people-search-input');
  if (peopleSearch) {
    peopleSearch.addEventListener('input', (e) => {
      peopleSearchQuery = e.target.value.trim().toLowerCase();
      renderPeople();
    });
  }

  document.getElementById('close-photo-viewer-modal').addEventListener('click', () => {
    document.getElementById('photo-viewer-modal').classList.add('hidden');
  });

  const jDatePicker = document.getElementById('journal-date-picker');
  const jCalBtn = document.getElementById('journal-calendar-btn');
  if (jCalBtn && jDatePicker) {
    jCalBtn.addEventListener('click', () => {
      if (typeof jDatePicker.showPicker === 'function') {
        try {
          jDatePicker.showPicker();
        } catch (_) {
          jDatePicker.focus();
          jDatePicker.click();
        }
      } else {
        jDatePicker.focus();
        jDatePicker.click();
      }
    });
  }
  if (jDatePicker) {
    jDatePicker.addEventListener('change', (e) => {
      if (e.target.value) {
        journalSelectedDateStr = e.target.value;
        renderJournal();
      }
    });
  }

  document.getElementById('action-cancel-btn').addEventListener('click', () => {
    document.getElementById('action-modal').classList.add('hidden');
  });
  document.getElementById('action-create-event-btn')?.addEventListener('click', handleLongPressCreateEvent);
  document.getElementById('action-duplicate-btn').addEventListener('click', handleLongPressDuplicate);
  document.getElementById('action-delete-btn').addEventListener('click', handleLongPressDelete);
  document.getElementById('action-edit-btn').addEventListener('click', handleLongPressEdit);

  setupTaskPersonSearch();
  setupEventPersonSearch();
  setupAllStandardDropdowns();
}

function setReminderModeToggle(mode) {
  const validMode = ['routine', 'reminder', 'alert'].includes(mode) ? mode : 'reminder';
  const hiddenEl = document.getElementById('reminder-mode');
  if (hiddenEl) hiddenEl.value = validMode;

  const toggleBtn = document.getElementById('reminder-mode-toggle');
  if (toggleBtn) toggleBtn.setAttribute('data-state', validMode);

  const labelEl = document.getElementById('reminder-mode-label');
  if (labelEl) {
    labelEl.textContent = validMode === 'routine' ? 'Routine' : (validMode === 'alert' ? 'Alert' : 'Reminder');
  }

  const hintEl = document.getElementById('reminder-mode-hint');
  if (hintEl) {
    if (validMode === 'routine') {
      hintEl.textContent = 'Shows only on scheduled days; completion can only be marked on that day.';
    } else if (validMode === 'alert') {
      hintEl.textContent = 'Shows only under Today starting 10% of cycle days before target date, with days since.';
    } else {
      hintEl.textContent = 'Shows for today, this week, this month, and this quarter.';
    }
  }
}

function populateMonthlyDayDropdown(selectedDay = 1) {
  const sel = document.getElementById('monthly-day-select');
  if (!sel) return;
  const currentVal = selectedDay || parseInt(sel.value, 10) || 1;
  let opts = '';
  for (let d = 1; d <= 31; d++) {
    opts += `<option value="${d}" ${d === currentVal ? 'selected' : ''}>Day ${d}</option>`;
  }
  sel.innerHTML = opts;
}

function setReminderRepeatMode(mode) {
  let normalized = 'weekly';
  let unitVal = 'week';
  if (mode === 'days' || mode === 'intervalDays') {
    normalized = 'days';
    unitVal = 'days';
  } else if (mode === 'month' || mode === 'monthly') {
    normalized = 'monthly';
    unitVal = 'month';
  }

  const unitSel = document.getElementById('reminder-repeat-unit');
  if (unitSel) unitSel.value = unitVal;

  document.getElementById('days-repeat-panel')?.classList.toggle('hidden', normalized !== 'days');
  document.getElementById('weekly-repeat-panel')?.classList.toggle('hidden', normalized !== 'weekly');
  document.getElementById('monthly-repeat-panel')?.classList.toggle('hidden', normalized !== 'monthly');
}

function setupTabNavigation() {
  const tabs = document.querySelectorAll('.tab-btn');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      activeTab = tab.dataset.tab;
      document.getElementById(`tab-${activeTab}`).classList.add('active');
      renderAll();
    });
  });
}

function renderAll() {
  renderHome();
  renderTasks();
  renderEvents();
  renderReminders();
  renderPeople();
  renderJournal();
}

// --- UNIFIED SEARCHABLE SINGLE-SELECT DROPDOWN ---
function setupSearchableDropdown({ searchId, hiddenId, resultsId, getOptions, onSelect, createLabel, onCreate }) {
  const searchInput = document.getElementById(searchId);
  const hiddenInput = document.getElementById(hiddenId);
  const resultsDiv = document.getElementById(resultsId);
  if (!searchInput || !hiddenInput || !resultsDiv) return;

  const renderList = (query = '') => {
    const q = query.toLowerCase().trim();
    const currentVal = hiddenInput.value;
    const options = getOptions();
    const filtered = q ? options.filter(opt => opt.toLowerCase().includes(q)) : options;

    let html = '';
    if (filtered.length === 0) {
      html += '<div class="search-result-item text-muted">No matches</div>';
    } else {
      html += filtered.map(opt => `
        <div class="search-result-item ${opt === currentVal ? 'selected' : ''}" data-val="${escapeHtml(opt)}">
          ${escapeHtml(opt)}
        </div>
      `).join('');
    }

    if (createLabel && typeof onCreate === 'function') {
      html += `<div class="search-result-item create-option" data-create="1">${escapeHtml(createLabel)}</div>`;
    }

    resultsDiv.innerHTML = html;
    resultsDiv.querySelectorAll('.search-result-item[data-val]').forEach(el => {
      el.addEventListener('click', () => {
        const val = el.dataset.val;
        hiddenInput.value = val;
        searchInput.value = val;
        resultsDiv.classList.add('hidden');
        if (typeof onSelect === 'function') onSelect(val);
      });
    });

    const createEl = resultsDiv.querySelector('.search-result-item[data-create="1"]');
    if (createEl) {
      createEl.addEventListener('click', () => {
        resultsDiv.classList.add('hidden');
        onCreate(searchInput.value.trim());
      });
    }
    resultsDiv.classList.remove('hidden');
  };

  searchInput.addEventListener('focus', () => renderList(''));
  searchInput.addEventListener('input', () => renderList(searchInput.value));

  document.addEventListener('click', (e) => {
    if (!e.target.closest(`#${searchId}`) && !e.target.closest(`#${resultsId}`)) {
      resultsDiv.classList.add('hidden');
    }
  });
}

function setDropdownValue(searchId, hiddenId, value, fallback = '') {
  const searchInput = document.getElementById(searchId);
  const hiddenInput = document.getElementById(hiddenId);
  const finalVal = value || fallback;
  if (hiddenInput) hiddenInput.value = finalVal;
  if (searchInput) searchInput.value = finalVal;
}

function setupAllStandardDropdowns() {
  setupSearchableDropdown({
    searchId: 'task-project-search',
    hiddenId: 'task-project',
    resultsId: 'task-project-results',
    getOptions: () => customProjects,
    createLabel: '+ Add New Project...',
    onCreate: (prefill) => addProjectPrompt(prefill)
  });

  setupSearchableDropdown({
    searchId: 'event-type-search',
    hiddenId: 'event-type',
    resultsId: 'event-type-results',
    getOptions: () => customEventTypes,
    createLabel: '+ Add New Event Type...',
    onCreate: (prefill) => addEventTypePrompt(prefill)
  });

  setupSearchableDropdown({
    searchId: 'reminder-aspect-search',
    hiddenId: 'reminder-aspect',
    resultsId: 'reminder-aspect-results',
    getOptions: () => customAspects,
    createLabel: '+ Add New Aspect...',
    onCreate: (prefill) => addAspectPrompt(prefill)
  });

  setupSearchableDropdown({
    searchId: 'person-type-search',
    hiddenId: 'person-type',
    resultsId: 'person-type-results',
    getOptions: () => customPersonTypes,
    createLabel: '+ Add New Type...',
    onCreate: (prefill) => addPersonTypePrompt(prefill)
  });

  setDropdownValue('task-project-search', 'task-project', 'Default Tasks');
  setDropdownValue('event-type-search', 'event-type', customEventTypes[0] || 'Birthday');
  setDropdownValue('reminder-aspect-search', 'reminder-aspect', 'Daily');
  setDropdownValue('person-type-search', 'person-type', 'General');
}

// --- TASK PERIOD MATCHING ---
function isTaskOnDate(task, targetDate) {
  if (!task || !task.deadline) return false;
  const targetStr = toIsoDateStr(parseLocalDate(targetDate));
  if (task.deadlineType === 'date' || /^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) {
    return task.deadline === targetStr;
  }
  return false;
}

function isTaskInWeek(task, startDate, minDateObj = null) {
  if (!task || !task.deadline) return false;
  const minStr = minDateObj ? toIsoDateStr(parseLocalDate(minDateObj)) : null;
  const weekDates = getWeekDateStrings(startDate);
  if (task.deadlineType === 'week' || /^\d{4}-W\d{2}$/.test(task.deadline)) {
    const wr = getIsoWeekRange(task.deadline);
    if (!wr) return false;
    if (minDateObj && wr.end < parseLocalDate(minDateObj)) return false;
    return weekDates.some(dStr => getIsoWeekStr(dStr) === task.deadline);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) {
    if (minStr && task.deadline < minStr) return false;
    return weekDates.includes(task.deadline);
  }
  return false;
}

function isTaskInMonth(task, targetDate, minDateObj = null) {
  if (!task || !task.deadline) return false;
  const ref = parseLocalDate(targetDate);
  const monthRange = getMonthRange(ref);
  const minDate = minDateObj ? parseLocalDate(minDateObj) : null;
  const minStr = minDate ? toIsoDateStr(minDate) : null;
  const ym = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}`;

  if (task.deadlineType === 'month' || /^\d{4}-\d{2}$/.test(task.deadline)) {
    return task.deadline === ym;
  }
  if (task.deadlineType === 'week' || /^\d{4}-W\d{2}$/.test(task.deadline)) {
    const wr = getIsoWeekRange(task.deadline);
    if (!wr) return false;
    if (minDate && wr.end < minDate) return false;
    return wr.start <= monthRange.end && wr.end >= monthRange.start;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) {
    if (minStr && task.deadline < minStr) return false;
    return isDateWithinRange(task.deadline, monthRange);
  }
  return false;
}

function isTaskInQuarter(task, targetDate, minDateObj = null) {
  if (!task || !task.deadline) return false;
  const ref = parseLocalDate(targetDate);
  const qNum = Math.floor(ref.getMonth() / 3) + 1;
  const qRange = getQuarterRange(ref);
  const minDate = minDateObj ? parseLocalDate(minDateObj) : null;
  const minStr = minDate ? toIsoDateStr(minDate) : null;

  if (task.deadlineType === 'quarter' || /^Q[1-4]$/i.test(task.deadline)) {
    return task.deadline.toUpperCase() === `Q${qNum}`;
  }
  if (task.deadlineType === 'month' || /^\d{4}-\d{2}$/.test(task.deadline)) {
    const [y, m] = task.deadline.split('-').map(Number);
    const mStart = new Date(y, m - 1, 1);
    const mEnd = new Date(y, m, 0);
    if (minDate && mEnd < minDate) return false;
    return mStart <= qRange.end && mEnd >= qRange.start;
  }
  if (task.deadlineType === 'week' || /^\d{4}-W\d{2}$/.test(task.deadline)) {
    const wr = getIsoWeekRange(task.deadline);
    if (!wr) return false;
    if (minDate && wr.end < minDate) return false;
    return wr.start <= qRange.end && wr.end >= qRange.start;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) {
    if (minStr && task.deadline < minStr) return false;
    return isDateWithinRange(task.deadline, qRange);
  }
  return false;
}

// --- HOME TAB ---
async function renderHome() {
  const tasks = await getAll('tasks');
  const events = await getAll('events');
  const reminders = await getAll('reminders');

  renderAgendaSummary(tasks, events, reminders);

  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);
  const startOfWeek = getStartOfWeek(today, currentWeekOffset);
  const weekDaysContainer = document.getElementById('week-days-container');
  weekDaysContainer.innerHTML = '';

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const shortDayNames = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const weekEnd = new Date(startOfWeek);
  weekEnd.setDate(weekEnd.getDate() + 6);

  document.getElementById('week-range-label').textContent =
    `${startOfWeek.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${weekEnd.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  const secRangeEl = document.getElementById('week-sec-range-label');
  if (secRangeEl) {
    secRangeEl.textContent = getSecondaryCalendarKey(startOfWeek);
  }

  for (let i = 0; i < 7; i++) {
    const dayDate = new Date(startOfWeek);
    dayDate.setDate(dayDate.getDate() + i);
    const dateStr = toIsoDateStr(dayDate);
    const isToday = dayDate.getTime() === today.getTime();

    const dayTasks = tasks.filter(t => isTaskOnDate(t, dayDate));
    const dayEvents = events.filter(ev => isEventOnDate(ev, dayDate));
    const dayReminders = reminders.filter(r => {
      const mode = getReminderMode(r);
      if (mode === 'alert') {
        if (dateStr !== todayStr) return false;
        return Boolean(getAlertStatusForToday(r, today));
      }
      return isReminderOnDate(r, dayDate);
    });

    const itemCount = showReminderSummary
      ? dayReminders.length
      : (dayTasks.length + dayEvents.length);

    const dotsHtml = itemCount > 0
      ? Array.from({ length: Math.min(itemCount, 3) }).map(() => `<span class="day-mini-dot"></span>`).join('')
      : '';

    const card = document.createElement('div');
    card.className = `day-pill-card ${isToday ? 'today-highlight' : ''}`;
    card.innerHTML = `
      <span class="day-pill-dow">${shortDayNames[i]}</span>
      <span class="day-pill-num">${dayDate.getDate()}</span>
      <div class="day-pill-dots">${dotsHtml}</div>
    `;
    card.addEventListener('click', () => showDayDetails(dayNames[i], dateStr, tasks, dayEvents, dayReminders, dayDate));
    weekDaysContainer.appendChild(card);
  }
}

function renderAgendaSummary(tasks, events, reminders) {
  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);
  const weekStart = getStartOfWeek(today, 0);
  const weekDateSet = new Set(getWeekDateStrings(weekStart));
  const monthRange = getMonthRange(today);
  const quarterRange = getQuarterRange(today);

  if (showReminderSummary) {
    const todayEntries = [];
    const weekEntries = [];
    const monthEntries = [];
    const quarterEntries = [];

    reminders.forEach(r => {
      const mode = getReminderMode(r);

      // Alert mode: shows ONLY under Today starting 10% of days before deadline, with days since
      if (mode === 'alert') {
        const alertStatus = getAlertStatusForToday(r, today);
        if (alertStatus && alertStatus.visible) {
          todayEntries.push({
            reminder: r,
            mode: 'alert',
            occ: {
              date: todayStr,
              completed: alertStatus.completedToday
            },
            daysSince: alertStatus.daysSince,
            targetDate: alertStatus.targetDate
          });
        }
        return;
      }

      const allOccs = getReminderOccurrenceDates(r)
        .filter(occ => occ && occ.date)
        .sort((a, b) => a.date.localeCompare(b.date));

      // Today: only if scheduled today
      const todayOcc = allOccs.find(occ => occ.date === todayStr);
      if (todayOcc) {
        todayEntries.push({ reminder: r, mode, occ: todayOcc });
      }

      // Routine mode: shows ONLY on those specific days (Today), never in Week/Month/Quarter buckets
      if (mode === 'routine') return;

      // Only the single next upcoming instance strictly after today
      const nextOcc = allOccs.find(occ => occ.date > todayStr && !occ.completed)
        || allOccs.find(occ => occ.date > todayStr);
      if (!nextOcc) return;

      const dObj = parseLocalDate(nextOcc.date);
      const isThisWeekDate = weekDateSet.has(nextOcc.date);
      const isThisMonthDate = isDateWithinRange(dObj, monthRange);
      const isThisQuarterDate = isDateWithinRange(dObj, quarterRange);

      if (isThisWeekDate) {
        weekEntries.push({ reminder: r, mode, occ: nextOcc });
      } else if (isThisMonthDate) {
        monthEntries.push({ reminder: r, mode, occ: nextOcc });
      } else if (isThisQuarterDate) {
        quarterEntries.push({ reminder: r, mode, occ: nextOcc });
      }
    });

    weekEntries.sort((a, b) => a.occ.date.localeCompare(b.occ.date));
    monthEntries.sort((a, b) => a.occ.date.localeCompare(b.occ.date));
    quarterEntries.sort((a, b) => a.occ.date.localeCompare(b.occ.date));

    renderAgendaList('agenda-today', todayEntries, 'reminder');
    renderAgendaList('agenda-week', weekEntries, 'reminder');
    renderAgendaList('agenda-month', monthEntries, 'reminder');
    renderAgendaList('agenda-quarter', quarterEntries, 'reminder');
  } else {
    // Future-only filter (>= today) for This Week, This Month, and This Quarter
    const todayEvents = events.filter(ev => isEventOnDate(ev, today));
    const weekEvents = events.filter(ev => isEventInWeek(ev, weekStart, today) && !isEventOnDate(ev, today));
    const monthEvents = events.filter(ev => isEventInMonth(ev, today, today) && !isEventInWeek(ev, weekStart, today));
    const quarterEvents = events.filter(ev => isEventInQuarter(ev, today, today) && !isEventInMonth(ev, today, today));

    const todayCombined = [
      ...tasks.filter(t => isTaskOnDate(t, today)).map(t => ({ kind: 'task', item: t })),
      ...todayEvents.map(ev => ({ kind: 'event', item: ev }))
    ];
    const weekCombined = [
      ...tasks.filter(t => isTaskInWeek(t, weekStart, today) && !isTaskOnDate(t, today)).map(t => ({ kind: 'task', item: t })),
      ...weekEvents.map(ev => ({ kind: 'event', item: ev }))
    ];
    const monthCombined = [
      ...tasks.filter(t => isTaskInMonth(t, today, today) && !isTaskInWeek(t, weekStart, today)).map(t => ({ kind: 'task', item: t })),
      ...monthEvents.map(ev => ({ kind: 'event', item: ev }))
    ];
    const quarterCombined = [
      ...tasks.filter(t => isTaskInQuarter(t, today, today) && !isTaskInMonth(t, today, today)).map(t => ({ kind: 'task', item: t })),
      ...quarterEvents.map(ev => ({ kind: 'event', item: ev }))
    ];

    renderAgendaList('agenda-today', todayCombined, 'tasksEvents');
    renderAgendaList('agenda-week', weekCombined, 'tasksEvents');
    renderAgendaList('agenda-month', monthCombined, 'tasksEvents');
    renderAgendaList('agenda-quarter', quarterCombined, 'tasksEvents');
  }
}

function renderAgendaList(containerId, items, mode = 'tasksEvents') {
  const container = document.getElementById(containerId);
  if (items.length === 0) {
    const emptyText = mode === 'reminder' ? 'No reminders' : 'No tasks or events';
    container.innerHTML = `<div class="agenda-item empty-state">${emptyText}</div>`;
    return;
  }
  if (mode === 'reminder') {
    container.innerHTML = '';
    const todayStr = toIsoDateStr(getTodayLocal());

    items.forEach(entry => {
      const rem = entry.reminder || entry;
      const remMode = entry.mode || getReminderMode(rem);
      const occ = entry.occ || { date: '', completed: false };
      const isRoutineNotToday = remMode === 'routine' && occ.date !== todayStr;

      const row = document.createElement('div');
      row.className = `occurrence-item ${occ.completed ? 'completed' : ''} ${isRoutineNotToday ? 'disabled-day' : ''}`;

      const left = document.createElement('label');
      left.className = 'occurrence-left';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = Boolean(occ.completed);
      cb.disabled = isRoutineNotToday;
      cb.addEventListener('change', (ev) => {
        ev.stopPropagation();
        toggleReminderOccurrenceCompletion(rem.id, occ.date);
      });

      const span = document.createElement('span');
      span.className = 'occurrence-label';
      if (remMode === 'alert') {
        const daysTxt = entry.daysSince === 1 ? '1 day since' : `${entry.daysSince} days since`;
        span.innerHTML = `<strong>${escapeHtml(rem.title)}</strong> (${daysTxt}) <span class="alert-badge">Alert</span>`;
      } else if (remMode === 'routine') {
        span.innerHTML = `<strong>${escapeHtml(rem.title)}</strong> (${escapeHtml(occ.date || rem.aspect || 'Daily')}) <span class="routine-badge">Routine</span>`;
      } else {
        span.innerHTML = `<strong>${escapeHtml(rem.title)}</strong> (${escapeHtml(occ.date || rem.aspect || 'Daily')})`;
      }

      left.appendChild(cb);
      left.appendChild(span);
      row.appendChild(left);
      container.appendChild(row);
    });
  } else {
    container.innerHTML = items.map(entry => {
      if (entry.kind === 'task') {
        const dotClass = entry.item.completed ? 'mint' : 'hollow';
        return `<div class="agenda-item"><span class="status-dot ${dotClass}"></span><span><strong>Task:</strong> ${escapeHtml(entry.item.title)} <span class="text-muted">(${escapeHtml(entry.item.deadline || '')})</span></span></div>`;
      }
      const ev = entry.item;
      const peopleText = ev.persons && ev.persons.length ? ev.persons.join(', ') : 'Event';
      return `<div class="agenda-item"><span class="status-dot mint"></span><span><strong>${escapeHtml(ev.type)}:</strong> ${escapeHtml(peopleText)} <span class="text-muted">(${escapeHtml(ev.date || '')})</span></span></div>`;
    }).join('');
  }
}

// --- TASKS TAB ---
function resetTaskForm() {
  document.getElementById('task-modal-heading').textContent = 'New Task';
  document.getElementById('task-form').reset();
  document.getElementById('task-id').value = '';
  document.getElementById('task-assigned').value = '';
  document.getElementById('task-assigned-search').value = '';
  const defaultProj = currentProject !== 'All' ? currentProject : (customProjects[0] || 'Default Tasks');
  setDropdownValue('task-project-search', 'task-project', defaultProj);
  document.getElementById('task-deadline-type').value = 'date';
  updateTaskDeadlineInput();
}

async function renderTasks() {
  const tasks = await getAll('tasks');
  const people = await getAll('people');
  window.cachedPeople = people;

  customProjects = [...new Set(['Default Tasks', ...tasks.map(t => t.project).filter(Boolean), ...customProjects])];

  const chipsContainer = document.getElementById('project-chips');
  chipsContainer.innerHTML = ['All', ...customProjects].map(p => `
    <div class="chip ${currentProject === p ? 'active' : ''}" onclick="selectProject('${escapeJsArg(p)}')">${escapeHtml(p)}</div>
  `).join('');

  const currentProjectVal = document.getElementById('task-project')?.value;
  if (!currentProjectVal || !customProjects.includes(currentProjectVal)) {
    setDropdownValue('task-project-search', 'task-project', customProjects[0] || 'Default Tasks');
  }

  const filteredTasks = currentProject === 'All' ? tasks : tasks.filter(t => t.project === currentProject);
  const tasksList = document.getElementById('tasks-list');
  tasksList.innerHTML = '';

  if (!filteredTasks.length) {
    tasksList.innerHTML = '<div class="text-muted" style="font-size:13px; padding:4px 0;">No tasks scheduled. Tap "+ New Task" to add one.</div>';
    return;
  }

  filteredTasks.forEach(t => {
    const person = people.find(p => p.id == t.assigned);
    const item = document.createElement('div');
    item.className = `list-item ${t.completed ? 'completed' : ''}`;
    item.innerHTML = `
      <div>
        <div class="item-title">${escapeHtml(t.title)}</div>
        <div class="item-details">Project: ${escapeHtml(t.project || 'Default Tasks')} | Assigned: ${person ? escapeHtml(person.name) : 'None'} | Deadline: ${escapeHtml(t.deadline)}</div>
      </div>
    `;

    item.addEventListener('click', async () => {
      t.completed = !t.completed;
      await saveItem('tasks', t);
      renderTasks();
      renderHome();
    });

    addLongPressHandler(item, () => openActionModal('tasks', t));
    tasksList.appendChild(item);
  });
}

function updateTaskDeadlineInput() {
  const type = document.getElementById('task-deadline-type').value;
  const container = document.getElementById('task-deadline-input-container');
  if (type === 'date') {
    container.innerHTML = `<input type="date" id="task-deadline-val" required>`;
  } else if (type === 'week') {
    container.innerHTML = `<input type="week" id="task-deadline-val" required>`;
  } else if (type === 'month') {
    container.innerHTML = `<input type="month" id="task-deadline-val" required>`;
  } else {
    container.innerHTML = `
      <select id="task-deadline-val" required>
        <option value="Q1">Q1 (Jan-Mar)</option>
        <option value="Q2">Q2 (Apr-Jun)</option>
        <option value="Q3">Q3 (Jul-Sep)</option>
        <option value="Q4">Q4 (Oct-Dec)</option>
      </select>`;
  }
}

async function handleTaskSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('task-id').value;
  const projectSearchVal = document.getElementById('task-project-search')?.value.trim();
  const projectVal = document.getElementById('task-project')?.value || projectSearchVal || 'Default Tasks';
  const deadlineType = document.getElementById('task-deadline-type').value;
  const deadlineVal = document.getElementById('task-deadline-val').value;

  if (projectVal && !customProjects.includes(projectVal)) {
    customProjects.push(projectVal);
  }

  let existingCompleted = false;
  if (id) {
    const allTasks = await getAll('tasks');
    const found = allTasks.find(t => t.id == parseInt(id, 10));
    if (found) existingCompleted = Boolean(found.completed);
  }

  const task = {
    title: document.getElementById('task-title').value,
    assigned: document.getElementById('task-assigned').value,
    project: projectVal,
    deadlineType: deadlineType || inferDeadlineType(deadlineVal),
    deadline: deadlineVal,
    completed: existingCompleted
  };
  if (id) task.id = parseInt(id, 10);

  await saveItem('tasks', task);
  resetTaskForm();
  document.getElementById('task-modal')?.classList.add('hidden');
  renderTasks();
  renderHome();
}

function inferDeadlineType(val) {
  if (/^\d{4}-W\d{2}$/.test(val)) return 'week';
  if (/^\d{4}-\d{2}$/.test(val)) return 'month';
  if (/^Q[1-4]$/i.test(val)) return 'quarter';
  return 'date';
}

function selectProject(p) {
  currentProject = p;
  renderTasks();
}

function addProjectPrompt(prefill = '') {
  const name = prompt('Enter new project name:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customProjects.includes(clean)) customProjects.push(clean);
    currentProject = clean;
    setDropdownValue('task-project-search', 'task-project', clean);
    renderTasks();
  }
}

// --- EVENTS TAB ---
function resetEventForm() {
  document.getElementById('event-modal-heading').textContent = 'New Event';
  document.getElementById('event-form').reset();
  selectedEventPersons = [];
  renderEventPersonTags();
  document.getElementById('event-id').value = '';
  const defaultType = currentEventTypeFilter !== 'All' ? currentEventTypeFilter : (customEventTypes[0] || 'Birthday');
  setDropdownValue('event-type-search', 'event-type', defaultType);
}

function getTargetQuarterDate(baseDate, quarterOffset = 0) {
  const d = parseLocalDate(baseDate);
  const currentQ = Math.floor(d.getMonth() / 3);
  return new Date(d.getFullYear(), currentQ * 3 + (quarterOffset * 3), 1);
}

function formatQuarterMeta(targetQuarterDate, quarterOffset) {
  const qNum = Math.floor(targetQuarterDate.getMonth() / 3) + 1;
  const year = targetQuarterDate.getFullYear();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const startMonth = monthNames[qNum * 3 - 3];
  const endMonth = monthNames[qNum * 3 - 1];
  const suffix = quarterOffset === 0 ? ' (Current Quarter)' : '';
  return {
    subLabel: `Q${qNum} ${year} (${startMonth} - ${endMonth})${suffix}`,
    emptyText: `No events scheduled in Q${qNum} ${year}.`
  };
}

function isEventInTargetQuarter(ev, targetQuarterDate, includeLeadForCurrent = false) {
  if (!ev.date) return false;
  const eDate = parseLocalDate(ev.date);
  const targetQ = Math.floor(targetQuarterDate.getMonth() / 3);
  const matchesQ = eDate.getMonth() >= targetQ * 3 && eDate.getMonth() < targetQ * 3 + 3;
  if (matchesQ) return true;
  if (includeLeadForCurrent) {
    const today = getTodayLocal();
    const leadStart = new Date(today);
    leadStart.setDate(leadStart.getDate() - 3);
    return eDate >= leadStart && eDate <= today;
  }
  return false;
}

function getEventChronologicalKey(ev) {
  const d = parseLocalDate(ev.date);
  if (!d || Number.isNaN(d.getTime())) return 9999;
  return (d.getMonth() + 1) * 100 + d.getDate();
}

function selectEventTypeFilter(typeName) {
  currentEventTypeFilter = typeName;
  renderEvents();
}

async function addEventTypePrompt(prefill = '') {
  const name = prompt('Enter new event type:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customEventTypes.includes(clean)) {
      customEventTypes.push(clean);
      await setMeta('customEventTypes', customEventTypes);
    }
    setDropdownValue('event-type-search', 'event-type', clean);
    renderEvents();
  }
}

async function renderEvents() {
  const events = await getAll('events');
  const people = await getAll('people');
  window.cachedPeople = people;

  customEventTypes = [...new Set([
    'Birthday',
    'Anniversary',
    'Death Anniversary',
    'Other',
    ...events.map(ev => ev.type).filter(Boolean),
    ...customEventTypes
  ])];

  const typeChips = document.getElementById('event-type-chips');
  if (typeChips) {
    typeChips.innerHTML = ['All', ...customEventTypes].map(t => `
      <div class="chip ${currentEventTypeFilter === t ? 'active' : ''}" onclick="selectEventTypeFilter('${escapeJsArg(t)}')">${escapeHtml(t)}</div>
    `).join('');
  }

  if (!document.getElementById('event-type').value) {
    setDropdownValue('event-type-search', 'event-type', customEventTypes[0] || 'Birthday');
  }

  const now = getTodayLocal();
  const targetQuarterDate = getTargetQuarterDate(now, currentQuarterOffset);
  const meta = formatQuarterMeta(targetQuarterDate, currentQuarterOffset);

  const subEl = document.getElementById('events-quarter-sub');
  if (subEl) subEl.textContent = meta.subLabel;

  const resetWrap = document.getElementById('events-quarter-reset-wrap');
  if (resetWrap) resetWrap.classList.toggle('hidden', currentQuarterOffset === 0);

  // Sort chronologically (month/day ascending, then original date ascending)
  const filteredEvents = events
    .filter(ev => isEventInTargetQuarter(ev, targetQuarterDate, currentQuarterOffset === 0))
    .filter(ev => currentEventTypeFilter === 'All' || ev.type === currentEventTypeFilter)
    .sort((a, b) => {
      const keyDiff = getEventChronologicalKey(a) - getEventChronologicalKey(b);
      if (keyDiff !== 0) return keyDiff;
      return String(a.date || '').localeCompare(String(b.date || ''));
    });

  const eventsList = document.getElementById('events-list');
  eventsList.innerHTML = '';

  if (!filteredEvents.length) {
    eventsList.innerHTML = `<div class="text-muted" style="font-size:13px; padding:4px 0;">${escapeHtml(meta.emptyText)}</div>`;
    return;
  }

  filteredEvents.forEach(ev => {
    const item = document.createElement('div');
    item.className = 'list-item';
    item.innerHTML = `
      <div>
        <div class="item-title">${escapeHtml(ev.type)} - ${ev.persons && ev.persons.length ? escapeHtml(ev.persons.join(', ')) : 'Event'}</div>
        <div class="item-details">Recurring Date: ${escapeHtml(ev.date)}</div>
      </div>
    `;
    addLongPressHandler(item, () => openActionModal('events', ev));
    eventsList.appendChild(item);
  });
}

async function handleEventSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('event-id').value;
  const checkedPersons = [...selectedEventPersons];
  const eventTypeVal = document.getElementById('event-type').value || document.getElementById('event-type-search').value || 'Birthday';
  if (eventTypeVal && !customEventTypes.includes(eventTypeVal)) {
    customEventTypes.push(eventTypeVal);
    await setMeta('customEventTypes', customEventTypes);
  }
  const eventObj = {
    persons: checkedPersons,
    type: eventTypeVal,
    date: document.getElementById('event-date').value,
  };
  if (id) eventObj.id = parseInt(id, 10);
  await saveItem('events', eventObj);
  resetEventForm();
  document.getElementById('event-modal')?.classList.add('hidden');
  renderEvents();
  renderHome();
}

function isEventOnDate(ev, targetDate) {
  if (!ev.date) return false;
  const eDate = parseLocalDate(ev.date);
  const tDate = parseLocalDate(targetDate);
  return eDate.getMonth() === tDate.getMonth() && eDate.getDate() === tDate.getDate();
}

function isEventInWeek(ev, startDate, minDateObj = null) {
  const minStr = minDateObj ? toIsoDateStr(parseLocalDate(minDateObj)) : null;
  const dates = getWeekDateStrings(startDate);
  return dates.some(dStr => {
    if (minStr && dStr < minStr) return false;
    return isEventOnDate(ev, dStr);
  });
}

function isEventInMonth(ev, targetDate, minDateObj = null) {
  if (!ev.date) return false;
  const eDate = parseLocalDate(ev.date);
  const tDate = parseLocalDate(targetDate);
  if (eDate.getMonth() !== tDate.getMonth()) return false;
  if (minDateObj) {
    const minDate = parseLocalDate(minDateObj);
    const occurrenceThisYear = new Date(tDate.getFullYear(), eDate.getMonth(), eDate.getDate());
    if (occurrenceThisYear < minDate) return false;
  }
  return true;
}

function isEventInQuarter(ev, targetDate, minDateObj = null) {
  if (!ev.date) return false;
  const eDate = parseLocalDate(ev.date);
  const tDate = parseLocalDate(targetDate);
  if (Math.floor(eDate.getMonth() / 3) !== Math.floor(tDate.getMonth() / 3)) return false;
  if (minDateObj) {
    const minDate = parseLocalDate(minDateObj);
    const occurrenceThisYear = new Date(tDate.getFullYear(), eDate.getMonth(), eDate.getDate());
    if (occurrenceThisYear < minDate) return false;
  }
  return true;
}

// --- REMINDERS TAB ---
function getNthWeekdayOfMonth(year, month, weekNum, targetWeekday) {
  if (weekNum === -1) {
    const lastDay = new Date(year, month + 1, 0);
    const diff = (lastDay.getDay() - targetWeekday + 7) % 7;
    return new Date(year, month, lastDay.getDate() - diff);
  }
  const firstDay = new Date(year, month, 1);
  const firstDiff = (targetWeekday - firstDay.getDay() + 7) % 7;
  const dayOfMonth = 1 + firstDiff + (weekNum - 1) * 7;
  const lastDateOfMonth = new Date(year, month + 1, 0).getDate();
  if (dayOfMonth > lastDateOfMonth) return null;
  return new Date(year, month, dayOfMonth);
}

function resetReminderForm() {
  document.getElementById('reminder-modal-heading').textContent = 'New Reminder';
  document.getElementById('reminder-form').reset();
  document.getElementById('reminder-id').value = '';
  const todayObj = getTodayLocal();
  const startInput = document.getElementById('reminder-start-date');
  if (startInput) startInput.value = toIsoDateStr(todayObj);
  if (document.getElementById('reminder-end-date')) {
    document.getElementById('reminder-end-date').value = DEFAULT_REMINDER_END_DATE;
  }
  setReminderModeToggle('reminder');
  if (document.getElementById('reminder-repeats-toggle')) {
    document.getElementById('reminder-repeats-toggle').checked = true;
    document.getElementById('reminder-repeat-options')?.classList.remove('hidden');
  }
  if (document.getElementById('reminder-repeat-interval')) {
    document.getElementById('reminder-repeat-interval').value = 1;
  }
  setReminderRepeatMode('days');
  populateMonthlyDayDropdown(todayObj.getDate());
  if (document.getElementById('monthly-pattern-day')) {
    document.getElementById('monthly-pattern-day').checked = true;
  }
  const defaultWeekNum = Math.min(4, Math.ceil(todayObj.getDate() / 7));
  if (document.getElementById('monthly-week-num-select')) {
    document.getElementById('monthly-week-num-select').value = String(defaultWeekNum);
  }
  if (document.getElementById('monthly-weekday-select')) {
    document.getElementById('monthly-weekday-select').value = String(todayObj.getDay());
  }
  document.querySelectorAll('.day-chip').forEach(c => c.classList.remove('selected'));
  setDropdownValue('reminder-aspect-search', 'reminder-aspect', (currentAspect && currentAspect !== 'All') ? currentAspect : (customAspects[0] || 'Daily'));
}

function generateReminderOccurrences(reminder) {
  const occurrences = [];
  const start = parseLocalDate(reminder.startDate);
  if (!start || Number.isNaN(start.getTime())) return occurrences;

  const end = parseLocalDate(reminder.endDate || DEFAULT_REMINDER_END_DATE);
  if (!end || Number.isNaN(end.getTime()) || end < start) return occurrences;

  const existingMap = new Map();
  if (Array.isArray(reminder.occurrences)) {
    reminder.occurrences.forEach(occ => {
      if (occ && occ.date) existingMap.set(occ.date, Boolean(occ.completed));
    });
  }

  const repeatsEnabled = reminder.repeats !== undefined ? Boolean(reminder.repeats) : true;
  if (!repeatsEnabled) {
    const dateStr = toIsoDateStr(start);
    occurrences.push({
      date: dateStr,
      completed: existingMap.has(dateStr) ? existingMap.get(dateStr) : false
    });
    return occurrences;
  }

  const repeatMode = reminder.repeatMode || 'weekly';

  if (repeatMode === 'intervalDays' || repeatMode === 'days') {
    const stepDays = Math.max(1, parseInt(reminder.intervalDays || reminder.repeatInterval, 10) || 1);
    return generateEveryNDaysOccurrences(toIsoDateStr(start), stepDays, toIsoDateStr(end), existingMap);
  }

  if (repeatMode === 'monthly') {
    const monthsInterval = Math.max(1, parseInt(reminder.monthsInterval || reminder.repeatInterval, 10) || 1);
    const monthlyPattern = reminder.monthlyPattern || 'dayOfMonth';
    const targetDayOfMonth = Math.min(31, Math.max(1, parseInt(reminder.monthlyDayOfMonth, 10) || start.getDate()));
    const targetWeekNum = parseInt(reminder.monthlyWeekNum, 10) || 1;
    const targetWeekday = parseInt(reminder.monthlyWeekday, 10);

    let year = start.getFullYear();
    let month = start.getMonth();
    let monthIndex = 0;

    while (true) {
      if (monthIndex % monthsInterval === 0) {
        let occDate = null;
        if (monthlyPattern === 'nthWeekday' && !Number.isNaN(targetWeekday)) {
          occDate = getNthWeekdayOfMonth(year, month, targetWeekNum, targetWeekday);
        } else {
          const lastDayInMonth = new Date(year, month + 1, 0).getDate();
          const dayToUse = Math.min(targetDayOfMonth, lastDayInMonth);
          occDate = new Date(year, month, dayToUse);
        }

        if (occDate) {
          if (occDate > end) break;
          if (occDate >= start) {
            const dateStr = toIsoDateStr(occDate);
            occurrences.push({
              date: dateStr,
              completed: existingMap.has(dateStr) ? existingMap.get(dateStr) : false
            });
          }
        }
      }
      month += 1;
      if (month > 11) {
        month = 0;
        year += 1;
      }
      monthIndex += 1;
      if (new Date(year, month, 1) > end) break;
    }

    return occurrences;
  }

  const interval = Math.max(1, parseInt(reminder.weeksInterval || reminder.repeatInterval, 10) || 1);
  const selectedDays = Array.isArray(reminder.days) ? reminder.days : [];

  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  while (cursor <= end) {
    const diffDays = Math.floor((cursor - start) / (1000 * 60 * 60 * 24));
    const weeksDiff = Math.floor(diffDays / 7);
    const weekMatches = (weeksDiff % interval) === 0;
    const dayMatches = selectedDays.length === 0 ? true : selectedDays.includes(cursor.getDay());

    if (weekMatches && dayMatches) {
      const dateStr = toIsoDateStr(cursor);
      occurrences.push({
        date: dateStr,
        completed: existingMap.has(dateStr) ? existingMap.get(dateStr) : false
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return occurrences;
}

function getReminderOccurrenceDates(r) {
  if (Array.isArray(r.occurrences) && r.occurrences.length) {
    return r.occurrences;
  }
  return generateReminderOccurrences(r);
}

function getReminderOccurrencesOnDate(r, dateObj) {
  const targetStr = toIsoDateStr(parseLocalDate(dateObj));
  return getReminderOccurrenceDates(r).filter(occ => occ.date === targetStr);
}

function isReminderOnDate(r, date) {
  return getReminderOccurrencesOnDate(r, date).length > 0;
}

async function toggleReminderOccurrenceCompletion(reminderId, occDate) {
  const reminders = await getAll('reminders');
  const rem = reminders.find(item => item.id == reminderId);
  if (!rem) return;

  const mode = getReminderMode(rem);
  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);

  // Routine mode: completion is possible ONLY for the current day (Today)
  if (mode === 'routine' && occDate !== todayStr) {
    return;
  }

  // Alert mode: completion is marked under the day it was marked completed (Today) instead of the next target instance
  if (mode === 'alert') {
    const occs = getReminderOccurrenceDates(rem);
    const existingTodayIdx = occs.findIndex(o => o.date === todayStr);
    const isCurrentlyCompletedToday = existingTodayIdx !== -1 && Boolean(occs[existingTodayIdx].completed);

    const cycleDays = getReminderCycleDays(rem);
    const endStr = rem.endDate || DEFAULT_REMINDER_END_DATE;

    if (!isCurrentlyCompletedToday) {
      // Mark completed on todayStr (the day it was marked) instead of the upcoming target instance
      const pastOccs = occs.filter(o => o.date < todayStr);
      pastOccs.push({ date: todayStr, completed: true });

      const repeatsEnabled = rem.repeats !== undefined ? Boolean(rem.repeats) : true;
      let futureOccs = [];
      if (repeatsEnabled) {
        const nextTarget = new Date(today.getFullYear(), today.getMonth(), today.getDate() + cycleDays);
        futureOccs = generateEveryNDaysOccurrences(toIsoDateStr(nextTarget), cycleDays, endStr);
      }
      rem.occurrences = [...pastOccs, ...futureOccs];
    } else {
      // Undo completion on todayStr and restore target cadence from today
      const pastOccs = occs.filter(o => o.date < todayStr);
      const repeatsEnabled = rem.repeats !== undefined ? Boolean(rem.repeats) : true;
      const restoredOccs = repeatsEnabled
        ? generateEveryNDaysOccurrences(todayStr, cycleDays, endStr)
        : [{ date: todayStr, completed: false }];
      rem.occurrences = [...pastOccs, ...restoredOccs];
    }

    await saveItem('reminders', rem);
    renderReminders();
    renderPeople();
    renderHome();
    if (activeHabitReminderId == reminderId && !document.getElementById('reminder-calendar-modal').classList.contains('hidden')) {
      await renderReminderHabitCalendarModal();
    }
    if (!document.getElementById('day-details-modal').classList.contains('hidden') && activeDayModalDateStr) {
      const dObj = parseLocalDate(activeDayModalDateStr);
      await showDayDetails(getDayNameFromDate(dObj), activeDayModalDateStr, null, null, null, dObj);
    }
    return;
  }

  // Standard reminder or routine on Today
  rem.occurrences = getReminderOccurrenceDates(rem).map(occ =>
    occ.date === occDate ? { ...occ, completed: !occ.completed } : occ
  );
  await saveItem('reminders', rem);
  renderReminders();
  renderPeople();
  renderHome();
  if (activeHabitReminderId == reminderId && !document.getElementById('reminder-calendar-modal').classList.contains('hidden')) {
    await renderReminderHabitCalendarModal();
  }
  if (!document.getElementById('day-details-modal').classList.contains('hidden') && activeDayModalDateStr) {
    const dObj = parseLocalDate(activeDayModalDateStr);
    await showDayDetails(getDayNameFromDate(dObj), activeDayModalDateStr, null, null, null, dObj);
  }
}

function getReminderCompletionScoreThroughYesterday(reminder) {
  const start = parseLocalDate(reminder.startDate);
  if (!start || Number.isNaN(start.getTime())) return 0;

  const today = getTodayLocal();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (yesterday < start) return 0;

  const yesterdayStr = toIsoDateStr(yesterday);
  const occs = getReminderOccurrenceDates(reminder).filter(occ => occ.date <= yesterdayStr);
  if (!occs.length) return 0;

  const completedCount = occs.filter(occ => Boolean(occ.completed)).length;
  return Math.round((completedCount / occs.length) * 100);
}

function getPersonReminderCompletionStats(person, allReminders) {
  const rem = allReminders.find(r => String(r.linkedPersonId) === String(person.id));
  if (!rem) return null;
  const todayStr = toIsoDateStr(getTodayLocal());
  const allOccs = getReminderOccurrenceDates(rem);
  const dueOccs = allOccs.filter(occ => occ.date <= todayStr);
  const completedCount = dueOccs.filter(occ => Boolean(occ.completed)).length;
  const pct = dueOccs.length > 0 ? Math.round((completedCount / dueOccs.length) * 100) : 0;
  return {
    reminderId: rem.id,
    pct,
    completedCount,
    dueCount: dueOccs.length
  };
}

async function duplicateReminderItem(reminder) {
  const mode = getReminderMode(reminder);
  const copy = {
    title: `${reminder.title} (Copy)`,
    startDate: reminder.startDate,
    endDate: reminder.endDate || DEFAULT_REMINDER_END_DATE,
    mode,
    routine: mode === 'routine',
    repeats: reminder.repeats !== undefined ? Boolean(reminder.repeats) : true,
    repeatMode: reminder.repeatMode || 'weekly',
    repeatInterval: reminder.repeatInterval || reminder.weeksInterval || 1,
    intervalDays: reminder.intervalDays || 30,
    monthsInterval: reminder.monthsInterval || 1,
    monthlyPattern: reminder.monthlyPattern || 'dayOfMonth',
    monthlyDayOfMonth: reminder.monthlyDayOfMonth || (parseLocalDate(reminder.startDate)?.getDate() || 1),
    monthlyWeekNum: reminder.monthlyWeekNum || 1,
    monthlyWeekday: reminder.monthlyWeekday !== undefined ? reminder.monthlyWeekday : 0,
    aspect: reminder.aspect || 'Daily',
    weeksInterval: reminder.weeksInterval || 1,
    days: Array.isArray(reminder.days) ? [...reminder.days] : [],
    occurrences: []
  };
  copy.occurrences = generateReminderOccurrences(copy);
  await saveItem('reminders', copy);
  renderReminders();
  renderHome();
}

function getNearestReminderInstanceDate(reminder) {
  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);
  const occs = getReminderOccurrenceDates(reminder)
    .filter(o => o && o.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!occs.length) return today;

  // Prefer nearest uncompleted instance on or after today
  const upcomingUncompleted = occs.find(o => o.date >= todayStr && !o.completed);
  if (upcomingUncompleted) return parseLocalDate(upcomingUncompleted.date);

  // Fallback to any instance on or after today
  const upcomingAny = occs.find(o => o.date >= todayStr);
  if (upcomingAny) return parseLocalDate(upcomingAny.date);

  // Otherwise nearest past instance (closest to today)
  let nearestPast = occs[occs.length - 1];
  let bestDiff = Math.abs(diffDaysLocal(parseLocalDate(nearestPast.date), today));
  for (const o of occs) {
    const d = Math.abs(diffDaysLocal(parseLocalDate(o.date), today));
    if (d < bestDiff) {
      bestDiff = d;
      nearestPast = o;
    }
  }
  return parseLocalDate(nearestPast.date);
}

async function openReminderHabitCalendar(reminderId) {
  const reminders = await getAll('reminders');
  const rem = reminders.find(r => r.id == reminderId);
  if (!rem) return;
  activeHabitReminderId = rem.id;
  const nearestDate = getNearestReminderInstanceDate(rem);
  activeHabitMonthDate = new Date(nearestDate.getFullYear(), nearestDate.getMonth(), 1);
  document.getElementById('reminder-calendar-modal').classList.remove('hidden');
  await renderReminderHabitCalendarModal();
}

async function renderReminderHabitCalendarModal() {
  if (!activeHabitReminderId) return;
  const reminders = await getAll('reminders');
  const rem = reminders.find(r => r.id == activeHabitReminderId);
  if (!rem) return;

  const remMode = getReminderMode(rem);
  const todayStr = toIsoDateStr(getTodayLocal());

  document.getElementById('reminder-cal-title').textContent = rem.title;
  const baseDate = activeHabitMonthDate || getTodayLocal();
  const year = baseDate.getFullYear();
  const month = baseDate.getMonth();

  document.getElementById('habit-month-label').textContent =
    new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const occs = getReminderOccurrenceDates(rem);
  const occMap = new Map();
  occs.forEach(o => occMap.set(o.date, Boolean(o.completed)));

  const grid = document.getElementById('habit-calendar-grid');
  grid.innerHTML = '';

  ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach(d => {
    const el = document.createElement('div');
    el.className = 'habit-cal-dow';
    el.textContent = d;
    grid.appendChild(el);
  });

  const firstOfMonth = new Date(year, month, 1);
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - mondayOffset);

  let monthDoneCount = 0;
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const dateStr = toIsoDateStr(cellDate);
    const inCurrentMonth = cellDate.getMonth() === month;
    const isScheduled = occMap.has(dateStr);
    const isDone = isScheduled && occMap.get(dateStr);

    if (inCurrentMonth && isDone) monthDoneCount++;

    const cell = document.createElement('div');
    cell.className = 'habit-cal-day';
    if (!inCurrentMonth) cell.classList.add('muted-day');
    if (isScheduled) {
      cell.classList.add('scheduled');
      if (isDone) cell.classList.add('completed');
      const canToggle = remMode !== 'routine' || dateStr === todayStr;
      if (canToggle) {
        cell.title = 'Click to toggle completion';
        cell.addEventListener('click', async () => {
          await toggleReminderOccurrenceCompletion(rem.id, dateStr);
        });
      } else {
        cell.title = 'Routine completion can only be marked on the current day';
      }
    }
    cell.textContent = cellDate.getDate();
    grid.appendChild(cell);
  }

  const totalDoneCount = occs.filter(o => Boolean(o.completed)).length;
  document.getElementById('habit-month-done').textContent = String(monthDoneCount);
  document.getElementById('habit-total-done').textContent = String(totalDoneCount);
}

function toggleReminderAspectAccordion(aspectName) {
  expandedReminderAspect = expandedReminderAspect === aspectName ? null : aspectName;
  renderReminders();
}

async function renderReminders() {
  const reminders = await getAll('reminders');
  customAspects = [...new Set(['Daily', 'People', ...reminders.map(r => r.aspect).filter(Boolean), ...customAspects])];

  const chipsContainer = document.getElementById('aspect-chips');
  chipsContainer.innerHTML = ['All', ...customAspects].map(a => `
    <div class="chip ${currentAspect === a ? 'active' : ''}" onclick="selectAspect('${escapeJsArg(a)}')">${escapeHtml(a)}</div>
  `).join('');

  const curAspectVal = document.getElementById('reminder-aspect')?.value;
  if (!curAspectVal || !customAspects.includes(curAspectVal)) {
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', customAspects[0] || 'Daily');
  }

  const remindersList = document.getElementById('reminders-list');
  remindersList.innerHTML = '';

  const aspectsToRender = currentAspect === 'All'
    ? customAspects
    : [currentAspect];

  aspectsToRender.forEach(aspectName => {
    const groupReminders = reminders.filter(r => (r.aspect || 'Daily') === aspectName);
    const isExpanded = expandedReminderAspect === aspectName;

    const groupBox = document.createElement('div');
    groupBox.className = 'aspect-group';

    const groupHeader = document.createElement('div');
    groupHeader.className = 'aspect-group-header';
    groupHeader.innerHTML = `
      <span>${escapeHtml(aspectName)} (${groupReminders.length})</span>
      <span>${isExpanded ? '▾' : '▸'}</span>
    `;
    groupHeader.addEventListener('click', () => toggleReminderAspectAccordion(aspectName));
    groupBox.appendChild(groupHeader);

    const groupBody = document.createElement('div');
    groupBody.className = `aspect-group-body ${isExpanded ? '' : 'hidden'}`;

    if (!groupReminders.length) {
      groupBody.innerHTML = `<div class="text-muted" style="font-size:13px;">No reminders in ${escapeHtml(aspectName)}.</div>`;
    } else {
      groupReminders.forEach(r => {
        const scorePct = getReminderCompletionScoreThroughYesterday(r);
        const mode = getReminderMode(r);
        const modeBadge = mode === 'routine'
          ? '<span class="routine-badge">Routine</span>'
          : (mode === 'alert' ? '<span class="alert-badge">Alert</span>' : '');
        const row = document.createElement('div');
        row.className = 'list-item reminder-list-row';
        row.innerHTML = `
          <div class="item-title">${escapeHtml(r.title)}${modeBadge}</div>
          <span class="reminder-completion-score">${scorePct}%</span>
        `;
        row.addEventListener('click', () => openReminderHabitCalendar(r.id));
        addLongPressHandler(row, () => openActionModal('reminders', r));
        groupBody.appendChild(row);
      });
    }

    groupBox.appendChild(groupBody);
    remindersList.appendChild(groupBox);
  });
}

function selectAspect(a) {
  currentAspect = a;
  if (a !== 'All') {
    expandedReminderAspect = a;
  }
  renderReminders();
}

function addAspectPrompt(prefill = '') {
  const name = prompt('Enter new Aspect / List name:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customAspects.includes(clean)) customAspects.push(clean);
    currentAspect = clean;
    expandedReminderAspect = clean;
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', clean);
    renderReminders();
  }
}

async function handleReminderSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('reminder-id').value;
  const selectedDays = Array.from(document.querySelectorAll('.day-chip.selected')).map(chip => parseInt(chip.dataset.day, 10));
  const modeVal = document.getElementById('reminder-mode')?.value || 'reminder';
  const repeatsEnabled = Boolean(document.getElementById('reminder-repeats-toggle')?.checked);
  const unitVal = document.getElementById('reminder-repeat-unit')?.value || 'days';
  const repeatMode = unitVal === 'days'
    ? 'intervalDays'
    : (unitVal === 'month' ? 'monthly' : 'weekly');
  const repeatInterval = Math.max(1, parseInt(document.getElementById('reminder-repeat-interval')?.value, 10) || 1);

  const monthlyPatternRadio = document.querySelector('input[name="monthly-pattern-type"]:checked');
  const monthlyPattern = monthlyPatternRadio ? monthlyPatternRadio.value : 'dayOfMonth';
  const monthlyDayOfMonth = parseInt(document.getElementById('monthly-day-select')?.value, 10) || 1;
  const monthlyWeekNum = parseInt(document.getElementById('monthly-week-num-select')?.value, 10) || 1;
  const monthlyWeekday = parseInt(document.getElementById('monthly-weekday-select')?.value, 10) || 0;

  const aspectVal = document.getElementById('reminder-aspect').value || document.getElementById('reminder-aspect-search').value || 'Daily';

  if (aspectVal && !customAspects.includes(aspectVal)) {
    customAspects.push(aspectVal);
  }

  let existingOccurrences = [];
  let linkedPersonId = undefined;
  if (id) {
    const existingAll = await getAll('reminders');
    const found = existingAll.find(item => item.id == parseInt(id, 10));
    if (found) {
      if (Array.isArray(found.occurrences)) existingOccurrences = found.occurrences;
      if (found.linkedPersonId !== undefined) linkedPersonId = found.linkedPersonId;
    }
  }

  const reminder = {
    title: document.getElementById('reminder-title').value,
    startDate: document.getElementById('reminder-start-date').value,
    endDate: document.getElementById('reminder-end-date')?.value || DEFAULT_REMINDER_END_DATE,
    mode: modeVal,
    routine: modeVal === 'routine',
    repeats: repeatsEnabled,
    repeatMode,
    repeatInterval,
    intervalDays: repeatMode === 'intervalDays' ? repeatInterval : 1,
    monthsInterval: repeatMode === 'monthly' ? repeatInterval : 1,
    weeksInterval: repeatMode === 'weekly' ? repeatInterval : 1,
    monthlyPattern,
    monthlyDayOfMonth,
    monthlyWeekNum,
    monthlyWeekday,
    aspect: aspectVal,
    days: selectedDays,
    occurrences: existingOccurrences
  };
  if (linkedPersonId !== undefined) {
    reminder.linkedPersonId = linkedPersonId;
  }
  reminder.occurrences = generateReminderOccurrences(reminder);

  if (id) reminder.id = parseInt(id, 10);
  await saveItem('reminders', reminder);
  expandedReminderAspect = reminder.aspect;
  resetReminderForm();
  document.getElementById('reminder-modal')?.classList.add('hidden');
  renderReminders();
  renderHome();
}

// --- PEOPLE TAB ---
function normalizePersonNotes(person) {
  if (!person) return [];
  if (Array.isArray(person.notesList) && person.notesList.length) {
    return person.notesList.map((n, i) => typeof n === 'string'
      ? { id: `note-${i}`, text: n, createdAt: Date.now() }
      : { id: n.id || `note-${i}`, text: n.text || '', createdAt: n.createdAt || Date.now() }
    ).filter(n => n.text && n.text.trim());
  }
  if (person.notes && String(person.notes).trim()) {
    return String(person.notes)
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean)
      .map((line, i) => ({ id: `legacy-${i}`, text: line, createdAt: Date.now() }));
  }
  return [];
}

function resetPersonFormForCreate() {
  editingPersonPhoto = null;
  document.getElementById('person-form-heading').textContent = 'Add Person';
  document.getElementById('person-form').reset();
  setDropdownValue('person-type-search', 'person-type', customPersonTypes[0] || 'General');
  document.getElementById('person-id').value = '';
  document.getElementById('person-serial-code').value = '';
  const remCb = document.getElementById('person-reminder-enabled');
  const remSel = document.getElementById('person-reminder-days');
  if (remCb) remCb.checked = false;
  if (remSel) {
    remSel.value = '30';
    remSel.disabled = true;
  }
  document.getElementById('person-photo-preview').innerHTML = '';
  document.getElementById('phones-container').innerHTML = '';
  document.getElementById('emails-container').innerHTML = '';
  document.getElementById('relationships-container').innerHTML = '';
}

function openFullPhotoModal(src, title = 'Photo') {
  if (!src) return;
  document.getElementById('photo-viewer-title').textContent = title;
  document.getElementById('photo-viewer-img').src = src;
  document.getElementById('photo-viewer-modal').classList.remove('hidden');
}

async function handlePersonPhotoInputChange(e) {
  const preview = document.getElementById('person-photo-preview');
  const file = e.target.files && e.target.files[0];
  const imgSrc = file ? await readAsDataURL(file) : editingPersonPhoto;
  if (imgSrc) {
    preview.innerHTML = `<img src="${imgSrc}" alt="Photo preview" onclick="openFullPhotoModal('${escapeJsArg(imgSrc)}', 'Photo Preview')">`;
  } else {
    preview.innerHTML = '';
  }
}

function selectPersonType(typeName) {
  currentPersonType = typeName;
  renderPeople();
}

function addPersonTypePrompt(prefill = '') {
  const name = prompt('Enter new Person Type:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customPersonTypes.includes(clean)) {
      customPersonTypes.push(clean);
    }
    currentPersonType = clean;
    setDropdownValue('person-type-search', 'person-type', clean);
    renderPeople();
  }
}

function renderPersonTypeChips() {
  const chipsContainer = document.getElementById('person-type-chips');
  if (!chipsContainer) return;
  const allTypes = ['All', ...customPersonTypes];
  chipsContainer.innerHTML = allTypes.map(t => `
    <div class="chip ${currentPersonType === t ? 'active' : ''}" onclick="selectPersonType('${escapeJsArg(t)}')">${escapeHtml(t)}</div>
  `).join('');
}

async function renderPeople() {
  const [people, tasks, events, reminders] = await Promise.all([
    getAll('people'),
    getAll('tasks'),
    getAll('events'),
    getAll('reminders')
  ]);

  customPersonTypes = [...new Set([
    'General',
    ...people.map(p => p.type).filter(Boolean),
    ...customPersonTypes
  ])];

  renderPersonTypeChips();

  const curTypeVal = document.getElementById('person-type')?.value;
  if (!curTypeVal || !customPersonTypes.includes(curTypeVal)) {
    setDropdownValue('person-type-search', 'person-type', customPersonTypes[0] || 'General');
  }

  const q = peopleSearchQuery;
  const filteredPeople = people
    .filter(p => currentPersonType === 'All' || (p.type || 'General') === currentPersonType)
    .filter(p => {
      if (!q) return true;
      const inName = (p.name || '').toLowerCase().includes(q);
      const inCode = (p.code || '').toLowerCase().includes(q);
      const inType = (p.type || '').toLowerCase().includes(q);
      const inPhones = Array.isArray(p.phones) && p.phones.some(ph => String(ph).toLowerCase().includes(q));
      const inEmails = Array.isArray(p.emails) && p.emails.some(em => String(em).toLowerCase().includes(q));
      return inName || inCode || inType || inPhones || inEmails;
    })
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  const peopleList = document.getElementById('people-list');
  peopleList.innerHTML = '';

  if (!filteredPeople.length) {
    peopleList.innerHTML = `<div class="text-muted" style="font-size:13px;">${(q || currentPersonType !== 'All') ? 'No matching people found.' : 'No contacts added yet.'}</div>`;
    window.cachedPeople = people;
    return;
  }

  filteredPeople.forEach(p => {
    const item = document.createElement('div');
    item.className = 'person-row-card';

    const header = document.createElement('div');
    header.className = 'person-card-header';

    if (p.photo) {
      const img = document.createElement('img');
      img.src = p.photo;
      img.className = 'photo-avatar clickable-photo';
      img.alt = p.name;
      img.title = 'View full photo';
      img.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openFullPhotoModal(p.photo, `${p.name} (${p.code})`);
      });
      header.appendChild(img);
    } else {
      const avatar = document.createElement('div');
      avatar.className = 'photo-avatar';
      const initials = (p.name || 'P').split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase();
      avatar.textContent = initials || '👤';
      header.appendChild(avatar);
    }

    const hasDirectRel = Array.isArray(p.relationships) && p.relationships.length > 0;
    const hasIncomingRel = people.some(other =>
      String(other.id) !== String(p.id) &&
      Array.isArray(other.relationships) &&
      other.relationships.some(r => String(r.targetId) === String(p.id))
    );
    const hasRelationship = hasDirectRel || hasIncomingRel;

    const pNameLower = String(p.name || '').trim().toLowerCase();
    const personMatchingEvents = events.filter(ev =>
      Array.isArray(ev.persons) && ev.persons.some(pn => String(pn).trim().toLowerCase() === pNameLower)
    );
    const hasBirthday = personMatchingEvents.some(ev => String(ev.type || '').trim().toLowerCase() === 'birthday');
    const hasAnniversary = personMatchingEvents.some(ev => String(ev.type || '').trim().toLowerCase() === 'anniversary');

    const infoCol = document.createElement('div');
    const titleDiv = document.createElement('div');
    titleDiv.className = 'item-title';
    titleDiv.textContent = p.name;
    const codeDiv = document.createElement('div');
    codeDiv.className = 'person-code-subline';
    codeDiv.textContent = `${p.code || ''} • ${p.type || 'General'}`;
    const rbaRow = document.createElement('div');
    rbaRow.className = 'person-rba-row';
    rbaRow.innerHTML = `
      <span class="rba-circle ${hasRelationship ? 'active-r' : ''}" title="Relationship">R</span>
      <span class="rba-circle ${hasBirthday ? 'active-b' : ''}" title="Birthday">B</span>
      <span class="rba-circle ${hasAnniversary ? 'active-a' : ''}" title="Anniversary">A</span>
    `;
    infoCol.appendChild(titleDiv);
    infoCol.appendChild(codeDiv);
    infoCol.appendChild(rbaRow);
    header.appendChild(infoCol);

    const rightCol = document.createElement('div');
    rightCol.className = 'person-right-actions';

    const topBadgesRow = document.createElement('div');
    topBadgesRow.className = 'person-top-badges';

    const remStats = getPersonReminderCompletionStats(p, reminders);
    if (remStats) {
      const scoreBadge = document.createElement('button');
      scoreBadge.type = 'button';
      scoreBadge.className = 'person-score-pill';
      scoreBadge.textContent = `${remStats.pct}%`;
      scoreBadge.title = `${remStats.completedCount}/${remStats.dueCount} instances completed — Tap to open month view`;
      scoreBadge.addEventListener('click', (ev) => {
        ev.stopPropagation();
        openReminderHabitCalendar(remStats.reminderId);
      });
      topBadgesRow.appendChild(scoreBadge);
    }

    let resolvedRelLabel = (Array.isArray(p.relationships) && p.relationships.length && p.relationships[0].relName)
      ? p.relationships[0].relName
      : '';
    if (!resolvedRelLabel) {
      const incomingOwner = people.find(other =>
        String(other.id) !== String(p.id) &&
        Array.isArray(other.relationships) &&
        other.relationships.some(r => String(r.targetId) === String(p.id))
      );
      if (incomingOwner) {
        const incRel = incomingOwner.relationships.find(r => String(r.targetId) === String(p.id));
        resolvedRelLabel = getInverseRelationshipLabel(incRel.relName, incomingOwner, p);
      }
    }
    const primaryRel = resolvedRelLabel || (p.type || 'General');
    const relBadge = document.createElement('span');
    relBadge.className = 'person-rel-badge';
    relBadge.textContent = primaryRel;
    topBadgesRow.appendChild(relBadge);

    rightCol.appendChild(topBadgesRow);

    const iconsRow = document.createElement('div');
    iconsRow.className = 'quick-contact-icons';

    const firstPhone = Array.isArray(p.phones) && p.phones.length ? String(p.phones[0]).replace(/[^+\d]/g, '') : '';
    const telLink = document.createElement('a');
    telLink.className = `quick-icon-pill ${firstPhone ? '' : 'disabled'}`;
    telLink.href = firstPhone ? `tel:${encodeURIComponent(firstPhone)}` : '#';
    telLink.title = firstPhone ? `Call ${p.phones[0]}` : 'No phone';
    telLink.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>';
    telLink.addEventListener('click', (ev) => ev.stopPropagation());

    const firstEmail = Array.isArray(p.emails) && p.emails.length ? String(p.emails[0]).trim() : '';
    const mailLink = document.createElement('a');
    mailLink.className = `quick-icon-pill ${firstEmail ? '' : 'disabled'}`;
    mailLink.href = firstEmail ? `mailto:${encodeURIComponent(firstEmail)}` : '#';
    mailLink.title = firstEmail ? `Email ${firstEmail}` : 'No email';
    mailLink.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>';
    mailLink.addEventListener('click', (ev) => ev.stopPropagation());

    iconsRow.appendChild(telLink);
    iconsRow.appendChild(mailLink);
    rightCol.appendChild(iconsRow);

    item.appendChild(header);
    item.appendChild(rightCol);
    item.addEventListener('click', () => {
      isPersonDetailEditing = false;
      personEditDraft = null;
      showPersonDetails(p, people, tasks, events, reminders);
    });
    addLongPressHandler(item, () => openActionModal('people', p));
    peopleList.appendChild(item);
  });

  window.cachedPeople = people;
}

function addDynamicField(containerId, name, value = '') {
  const container = document.getElementById(containerId);
  const row = document.createElement('div');
  row.className = 'dynamic-row';
  row.innerHTML = `
    <input type="text" name="${name}" value="${escapeHtml(value)}" placeholder="Enter ${name}...">
    <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  container.appendChild(row);
}

// Searchable relationship person picker row
function createSearchableRelationshipRowHtml({ targetId = '', targetName = '', relName = '', rowIndex = 0, mode = 'modal' }) {
  const uid = `${mode}-rel-${rowIndex}-${Math.random().toString(36).slice(2, 6)}`;
  return `
    <div class="dynamic-row rel-dynamic-row" data-rel-uid="${uid}">
      <div class="searchable-select-container" style="flex:1;">
        <input
          type="text"
          class="rel-person-search-input"
          id="${uid}-search"
          value="${escapeHtml(targetName)}"
          placeholder="Search person..."
          autocomplete="off"
          onfocus="renderRelPersonDropdown('${uid}')"
          oninput="renderRelPersonDropdown('${uid}')"
        >
        <input type="hidden" class="rel-target-hidden" name="rel-target" id="${uid}-hidden" value="${escapeHtml(targetId)}">
        <div id="${uid}-results" class="search-results-dropdown hidden"></div>
      </div>
      <input type="text" class="rel-name-input" name="rel-name" value="${escapeHtml(relName)}" placeholder="Relationship (e.g. Spouse)" style="flex:1;">
      <button type="button" class="btn-sm" onclick="this.closest('.rel-dynamic-row').remove()">X</button>
    </div>
  `;
}

function renderRelPersonDropdown(uid) {
  const searchEl = document.getElementById(`${uid}-search`);
  const hiddenEl = document.getElementById(`${uid}-hidden`);
  const resultsEl = document.getElementById(`${uid}-results`);
  if (!searchEl || !hiddenEl || !resultsEl) return;

  const q = searchEl.value.toLowerCase().trim();
  const people = window.cachedPeople || [];
  const filtered = people.filter(p =>
    (p.name || '').toLowerCase().includes(q) ||
    (p.code || '').toLowerCase().includes(q)
  );

  if (!filtered.length) {
    resultsEl.innerHTML = '<div class="search-result-item text-muted">No matching person</div>';
  } else {
    resultsEl.innerHTML = filtered.map(p => `
      <div class="search-result-item ${String(p.id) === String(hiddenEl.value) ? 'selected' : ''}"
           onclick="selectRelPersonOption('${uid}', '${p.id}', '${escapeJsArg(p.name)}')">
        ${escapeHtml(p.name)} (${escapeHtml(p.code || '')})
      </div>
    `).join('');
  }
  resultsEl.classList.remove('hidden');
}

function selectRelPersonOption(uid, personId, personName) {
  const searchEl = document.getElementById(`${uid}-search`);
  const hiddenEl = document.getElementById(`${uid}-hidden`);
  const resultsEl = document.getElementById(`${uid}-results`);
  if (searchEl) searchEl.value = personName;
  if (hiddenEl) hiddenEl.value = personId;
  if (resultsEl) resultsEl.classList.add('hidden');
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('.rel-dynamic-row')) {
    document.querySelectorAll('.rel-dynamic-row .search-results-dropdown').forEach(el => el.classList.add('hidden'));
  }
});

function addRelationshipField(targetId = '', relName = '') {
  const container = document.getElementById('relationships-container');
  const people = window.cachedPeople || [];
  const targetPerson = people.find(p => String(p.id) === String(targetId));
  const targetName = targetPerson ? targetPerson.name : '';
  const wrapper = document.createElement('div');
  wrapper.innerHTML = createSearchableRelationshipRowHtml({
    targetId,
    targetName,
    relName,
    rowIndex: container.children.length,
    mode: 'modal'
  });
  container.appendChild(wrapper.firstElementChild);
}

async function handlePersonSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('person-id').value;
  const people = await getAll('people');

  let code = document.getElementById('person-serial-code').value;
  if (!code) code = generateNextPersonCode(people);

  const photoInput = document.getElementById('person-photo-input');
  let photoData = id ? editingPersonPhoto : null;
  if (photoInput.files && photoInput.files[0]) {
    photoData = await readAsDataURL(photoInput.files[0]);
  }

  const phones = Array.from(document.querySelectorAll('#person-form input[name="phone"]')).map(i => i.value.trim()).filter(Boolean);
  const emails = Array.from(document.querySelectorAll('#person-form input[name="email"]')).map(i => i.value.trim()).filter(Boolean);

  const relRows = document.querySelectorAll('#person-form .rel-dynamic-row');
  const relationships = [];
  relRows.forEach(row => {
    const targetId = row.querySelector('.rel-target-hidden')?.value;
    const relName = row.querySelector('.rel-name-input')?.value.trim();
    if (targetId) {
      relationships.push({ targetId, relName: relName || 'Related' });
    }
  });

  const personType = document.getElementById('person-type')?.value || document.getElementById('person-type-search')?.value.trim() || 'General';
  if (!customPersonTypes.includes(personType)) {
    customPersonTypes.push(personType);
  }

  const reminderEnabled = Boolean(document.getElementById('person-reminder-enabled')?.checked);
  const reminderDays = parseInt(document.getElementById('person-reminder-days')?.value, 10) || 30;

  const notesText = document.getElementById('person-notes').value || '';
  const existingPerson = id ? people.find(item => item.id == parseInt(id, 10)) : null;
  const previousRelationships = existingPerson && Array.isArray(existingPerson.relationships)
    ? existingPerson.relationships.map(r => ({ ...r }))
    : [];

  let notesList = existingPerson ? normalizePersonNotes(existingPerson) : [];
  if (!id && notesText.trim()) {
    notesList = notesText.trim().split('\n').map(s => s.trim()).filter(Boolean).map((line, i) => ({
      id: `${Date.now()}-${i}`,
      text: line,
      createdAt: Date.now()
    }));
  } else if (existingPerson && notesText.trim() !== (existingPerson.notes || '').trim()) {
    notesList = notesText.trim().split('\n').map(s => s.trim()).filter(Boolean).map((line, i) => ({
      id: `${Date.now()}-${i}`,
      text: line,
      createdAt: Date.now()
    }));
  }

  const person = {
    code,
    name: document.getElementById('person-name').value.trim(),
    type: personType,
    photo: photoData,
    phones,
    emails,
    relationships,
    reminderEnabled,
    reminderDays,
    notes: notesList.map(n => n.text).join('\n'),
    notesList
  };
  if (id) person.id = parseInt(id, 10);

  const savedId = await saveItem('people', person);
  person.id = id ? parseInt(id, 10) : savedId;
  await syncBidirectionalRelationships(person, previousRelationships);
  await syncPersonReminder(person);

  resetPersonFormForCreate();
  document.getElementById('add-person-modal')?.classList.add('hidden');
  renderPeople();
  renderReminders();
  renderHome();
}

function generateNextPersonCode(people) {
  if (people.length === 0) return 'P00001';
  const codes = people.map(p => p.code).filter(Boolean).sort();
  const lastCode = codes[codes.length - 1];
  const prefix = lastCode.charAt(0);
  const num = parseInt(lastCode.slice(1), 10) + 1;
  if (num > 99999) {
    return `${String.fromCharCode(prefix.charCodeAt(0) + 1)}00001`;
  }
  return `${prefix}${String(num).padStart(5, '0')}`;
}

function readAsDataURL(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

// --- UNIFIED PERSON VIEW & DIRECT IN-BOX EDIT ---
function showPersonDetails(p, allPeople, tasks, events, allReminders = []) {
  activeDetailPersonId = p.id;
  window.cachedPeople = allPeople;
  const modal = document.getElementById('person-details-modal');
  const body = document.getElementById('person-details-body');

  const personTasks = tasks.filter(t => t.assigned == p.id);
  const personEvents = events.filter(ev => ev.persons && ev.persons.includes(p.name));
  const notesList = normalizePersonNotes(p);
  const remStats = getPersonReminderCompletionStats(p, allReminders);

  if (isPersonDetailEditing) {
    const draft = personEditDraft || {
      name: p.name || '',
      type: p.type || 'General',
      photo: p.photo || null,
      reminderEnabled: Boolean(p.reminderEnabled),
      reminderDays: p.reminderDays || 30,
      phones: Array.isArray(p.phones) ? [...p.phones] : [],
      emails: Array.isArray(p.emails) ? [...p.emails] : [],
      relationships: Array.isArray(p.relationships) ? p.relationships.map(r => ({ ...r })) : [],
      notesList: notesList.map(n => ({ ...n }))
    };
    personEditDraft = draft;

    const photoPreviewHtml = draft.photo
      ? `<img id="direct-edit-photo-img" src="${draft.photo}" style="width:88px;height:88px;border-radius:50%;object-fit:cover;" class="clickable-photo" alt="${escapeHtml(draft.name)}" onclick="openFullPhotoModal('${escapeJsArg(draft.photo)}', '${escapeJsArg(draft.name)}')">`
      : `<div id="direct-edit-photo-placeholder" style="font-size:40px;">👤</div>`;

    const phonesEditHtml = draft.phones.map((ph, idx) => `
      <div class="dynamic-row" data-phone-row="${idx}">
        <input type="text" class="direct-edit-phone-input" value="${escapeHtml(ph)}" placeholder="Phone number...">
        <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
      </div>
    `).join('');

    const emailsEditHtml = draft.emails.map((em, idx) => `
      <div class="dynamic-row" data-email-row="${idx}">
        <input type="text" class="direct-edit-email-input" value="${escapeHtml(em)}" placeholder="Email address...">
        <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
      </div>
    `).join('');

    const relsEditHtml = draft.relationships.map((r, idx) => {
      const target = allPeople.find(ap => String(ap.id) === String(r.targetId));
      return createSearchableRelationshipRowHtml({
        targetId: r.targetId || '',
        targetName: target ? target.name : '',
        relName: r.relName || '',
        rowIndex: idx,
        mode: 'direct'
      });
    }).join('');

    const notesEditHtml = draft.notesList.map((n, idx) => `
      <div class="dynamic-row" data-note-row="${idx}">
        <input type="text" class="direct-edit-note-input" value="${escapeHtml(n.text)}" placeholder="Note...">
        <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
      </div>
    `).join('');

    body.innerHTML = `
      <div style="text-align:center; margin-bottom:14px;">
        <div id="direct-edit-photo-wrap">${photoPreviewHtml}</div>
        <div style="margin-top:8px;">
          <label class="btn-sm" style="display:inline-block; cursor:pointer;">
            Change Photo
            <input type="file" id="direct-edit-photo-input" accept="image/*" class="hidden" onchange="handleDirectPersonPhotoChange(event)">
          </label>
        </div>
        <div style="margin-top:10px;">
          <input type="text" id="direct-edit-name" value="${escapeHtml(draft.name)}" placeholder="Full Name" style="text-align:center; font-weight:700; font-size:16px;">
        </div>
        <div style="margin-top:6px;">
          <input type="text" id="direct-edit-type" list="direct-person-types-datalist" value="${escapeHtml(draft.type)}" placeholder="Type (e.g. Family, Friends)" style="text-align:center; font-size:12px;">
          <datalist id="direct-person-types-datalist">
            ${customPersonTypes.map(t => `<option value="${escapeHtml(t)}"></option>`).join('')}
          </datalist>
        </div>
      </div>

      <div class="person-box-section">
        <h4>Connect Reminder (Alert)</h4>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
          <label class="checkbox-inline" for="direct-edit-reminder-enabled">
            <input type="checkbox" id="direct-edit-reminder-enabled" ${draft.reminderEnabled ? 'checked' : ''} onchange="document.getElementById('direct-edit-reminder-days').disabled = !this.checked">
            <span>Reminder</span>
          </label>
          <select id="direct-edit-reminder-days" class="compact-days-select" ${draft.reminderEnabled ? '' : 'disabled'}>
            <option value="7" ${Number(draft.reminderDays) === 7 ? 'selected' : ''}>7 days</option>
            <option value="15" ${Number(draft.reminderDays) === 15 ? 'selected' : ''}>15 days</option>
            <option value="30" ${Number(draft.reminderDays) === 30 ? 'selected' : ''}>30 days</option>
            <option value="90" ${Number(draft.reminderDays) === 90 ? 'selected' : ''}>90 days</option>
          </select>
        </div>
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Phone Numbers</h4>
          <button type="button" class="plus-mini-btn" onclick="addDirectEditPhoneRow()">+</button>
        </div>
        <div id="direct-edit-phones-list">${phonesEditHtml}</div>
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Email Addresses</h4>
          <button type="button" class="plus-mini-btn" onclick="addDirectEditEmailRow()">+</button>
        </div>
        <div id="direct-edit-emails-list">${emailsEditHtml}</div>
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Relationships</h4>
          <button type="button" class="plus-mini-btn" onclick="addDirectEditRelationshipRow()">+</button>
        </div>
        <div id="direct-edit-rels-list">${relsEditHtml}</div>
      </div>

      <div class="person-box-section">
        <h4>Associated Tasks</h4>
        ${personTasks.length ? personTasks.map(t => `<p>• ${escapeHtml(t.title)} (${escapeHtml(t.deadline)})</p>`).join('') : '<p class="text-muted">None</p>'}
      </div>

      <div class="person-box-section">
        <h4>Associated Events</h4>
        ${personEvents.length ? personEvents.map(ev => `<p>• ${escapeHtml(ev.type)} (${escapeHtml(ev.date)})</p>`).join('') : '<p class="text-muted">None</p>'}
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Notes</h4>
          <button type="button" class="plus-mini-btn" onclick="addDirectEditNoteRow()">+</button>
        </div>
        <div id="direct-edit-notes-list">${notesEditHtml}</div>
      </div>

      <div style="margin-top:16px; display:flex; gap:8px;">
        <button type="button" class="btn btn-mint" onclick="saveDirectPersonChanges(${p.id})">Save Changes</button>
        <button type="button" class="btn btn-secondary" onclick="cancelDirectPersonEdit(${p.id})">Cancel</button>
      </div>
    `;
    modal.classList.remove('hidden');
    return;
  }

  // View Mode - Combine explicit relationships + any incoming reciprocal relationships
  const combinedRels = [];
  const seenRelTargetIds = new Set();
  if (Array.isArray(p.relationships)) {
    p.relationships.forEach(r => {
      if (r && r.targetId && !seenRelTargetIds.has(String(r.targetId))) {
        seenRelTargetIds.add(String(r.targetId));
        combinedRels.push({ targetId: String(r.targetId), relName: r.relName || 'Related' });
      }
    });
  }
  allPeople.forEach(other => {
    if (String(other.id) === String(p.id) || !Array.isArray(other.relationships)) return;
    const match = other.relationships.find(r => String(r.targetId) === String(p.id));
    if (match && !seenRelTargetIds.has(String(other.id))) {
      seenRelTargetIds.add(String(other.id));
      combinedRels.push({
        targetId: String(other.id),
        relName: getInverseRelationshipLabel(match.relName, other, p)
      });
    }
  });

  const relHtml = combinedRels.length
    ? combinedRels.map(r => {
        const target = allPeople.find(ap => String(ap.id) === String(r.targetId));
        return target ? `<div class="person-note-item">• ${escapeHtml(r.relName)}: <span class="rel-link" onclick="openLinkedPerson(${target.id})">${escapeHtml(target.name)}</span></div>` : '';
      }).join('') || '<p class="text-muted">None</p>'
    : '<p class="text-muted">None</p>';

  const phonesHtml = (p.phones && p.phones.length)
    ? p.phones.map(ph => `<div class="person-note-item">• <a href="tel:${encodeURIComponent(String(ph).replace(/[^+\d]/g, ''))}" class="contact-link">${escapeHtml(ph)}</a></div>`).join('')
    : '<p class="text-muted">None</p>';

  const emailsHtml = (p.emails && p.emails.length)
    ? p.emails.map(em => `<div class="person-note-item">• <a href="mailto:${encodeURIComponent(String(em).trim())}" class="contact-link">${escapeHtml(em)}</a></div>`).join('')
    : '<p class="text-muted">None</p>';

  const photoHtml = p.photo
    ? `<img src="${p.photo}" style="width:88px;height:88px;border-radius:50%;object-fit:cover;" class="clickable-photo" alt="${escapeHtml(p.name)}" title="Tap for full image" onclick="openFullPhotoModal('${escapeJsArg(p.photo)}', '${escapeJsArg(`${p.name} (${p.code})`)}')">`
    : `<div style="font-size:40px;">👤</div>`;

  const notesItemsHtml = notesList.length
    ? notesList.map(n => `<div class="person-note-item">${escapeHtml(n.text)}</div>`).join('')
    : '<p class="text-muted">No notes added.</p>';

  const reminderViewHtml = p.reminderEnabled
    ? `<div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
         <span>Alert every <strong>${escapeHtml(String(p.reminderDays || 30))} days</strong> (People aspect)</span>
         ${remStats ? `<button type="button" class="person-score-pill" onclick="openReminderHabitCalendar(${remStats.reminderId})">${remStats.pct}% (${remStats.completedCount}/${remStats.dueCount})</button>` : ''}
       </div>`
    : '<p class="text-muted">Off</p>';

  body.innerHTML = `
    <div style="text-align:center; margin-bottom:14px;">
      ${photoHtml}
      <h2 style="margin-top:6px;">${escapeHtml(p.name)} (${escapeHtml(p.code)})</h2>
      <p class="text-muted" style="font-size:12px;">Type: ${escapeHtml(p.type || 'General')}</p>
    </div>

    <div class="person-box-section">
      <h4>Connect Reminder</h4>
      ${reminderViewHtml}
    </div>

    <div class="person-box-section">
      <h4>Phone Numbers</h4>
      ${phonesHtml}
    </div>

    <div class="person-box-section">
      <h4>Email Addresses</h4>
      ${emailsHtml}
    </div>

    <div class="person-box-section">
      <h4>Relationships</h4>
      ${relHtml}
    </div>

    <div class="person-box-section">
      <h4>Associated Tasks</h4>
      ${personTasks.length ? personTasks.map(t => `<p>• ${escapeHtml(t.title)} (${escapeHtml(t.deadline)})</p>`).join('') : '<p class="text-muted">None</p>'}
    </div>

    <div class="person-box-section">
      <h4>Associated Events</h4>
      ${personEvents.length ? personEvents.map(ev => `<p>• ${escapeHtml(ev.type)} (${escapeHtml(ev.date)})</p>`).join('') : '<p class="text-muted">None</p>'}
    </div>

    <div class="person-box-section">
      <div class="person-notes-header">
        <h4>Notes</h4>
        <button type="button" class="plus-mini-btn" title="Add note" aria-label="Add note" onclick="openPersonAddNoteInput(${p.id})">+</button>
      </div>
      <div id="person-add-note-box" class="hidden" style="margin-bottom:8px;">
        <textarea id="person-new-note-text" rows="2" placeholder="Add another note..."></textarea>
        <div style="display:flex; gap:8px; margin-top:6px;">
          <button type="button" class="btn btn-mint btn-sm" onclick="savePersonAdditionalNote(${p.id})">Save Note</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick="document.getElementById('person-add-note-box').classList.add('hidden')">Cancel</button>
        </div>
      </div>
      <div id="person-notes-list-view">${notesItemsHtml}</div>
    </div>

    <div style="margin-top:16px; display:flex; gap:8px;">
      <button type="button" class="btn btn-mint" onclick="enterDirectPersonEdit(${p.id})">Edit Person</button>
      <button type="button" class="btn btn-danger" onclick="deletePersonFromDetails(${p.id})">Delete</button>
    </div>
  `;
  modal.classList.remove('hidden');
}

async function enterDirectPersonEdit(personId) {
  const [people, tasks, events, reminders] = await Promise.all([
    getAll('people'), getAll('tasks'), getAll('events'), getAll('reminders')
  ]);
  const p = people.find(item => item.id == personId);
  if (!p) return;
  isPersonDetailEditing = true;
  const mergedRels = Array.isArray(p.relationships) ? p.relationships.map(r => ({ ...r })) : [];
  const seenTargets = new Set(mergedRels.map(r => String(r.targetId)));
  people.forEach(other => {
    if (String(other.id) === String(p.id) || !Array.isArray(other.relationships)) return;
    const incoming = other.relationships.find(r => String(r.targetId) === String(p.id));
    if (incoming && !seenTargets.has(String(other.id))) {
      seenTargets.add(String(other.id));
      mergedRels.push({
        targetId: String(other.id),
        relName: getInverseRelationshipLabel(incoming.relName, other, p)
      });
    }
  });

  personEditDraft = {
    name: p.name || '',
    type: p.type || 'General',
    photo: p.photo || null,
    reminderEnabled: Boolean(p.reminderEnabled),
    reminderDays: p.reminderDays || 30,
    phones: Array.isArray(p.phones) ? [...p.phones] : [],
    emails: Array.isArray(p.emails) ? [...p.emails] : [],
    relationships: mergedRels,
    notesList: normalizePersonNotes(p)
  };
  showPersonDetails(p, people, tasks, events, reminders);
}

async function cancelDirectPersonEdit(personId) {
  const [people, tasks, events, reminders] = await Promise.all([
    getAll('people'), getAll('tasks'), getAll('events'), getAll('reminders')
  ]);
  const p = people.find(item => item.id == personId);
  isPersonDetailEditing = false;
  personEditDraft = null;
  if (p) showPersonDetails(p, people, tasks, events, reminders);
}

async function handleDirectPersonPhotoChange(e) {
  const file = e.target.files && e.target.files[0];
  if (!file || !personEditDraft) return;
  const dataUrl = await readAsDataURL(file);
  personEditDraft.photo = dataUrl;
  const wrap = document.getElementById('direct-edit-photo-wrap');
  if (wrap) {
    wrap.innerHTML = `<img id="direct-edit-photo-img" src="${dataUrl}" style="width:88px;height:88px;border-radius:50%;object-fit:cover;" class="clickable-photo" alt="Photo">`;
  }
}

function addDirectEditPhoneRow() {
  const list = document.getElementById('direct-edit-phones-list');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'dynamic-row';
  row.innerHTML = `
    <input type="text" class="direct-edit-phone-input" value="" placeholder="Phone number...">
    <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  list.appendChild(row);
  row.querySelector('input')?.focus();
}

function addDirectEditEmailRow() {
  const list = document.getElementById('direct-edit-emails-list');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'dynamic-row';
  row.innerHTML = `
    <input type="text" class="direct-edit-email-input" value="" placeholder="Email address...">
    <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  list.appendChild(row);
  row.querySelector('input')?.focus();
}

function addDirectEditRelationshipRow() {
  const list = document.getElementById('direct-edit-rels-list');
  if (!list) return;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = createSearchableRelationshipRowHtml({
    targetId: '',
    targetName: '',
    relName: '',
    rowIndex: list.children.length,
    mode: 'direct'
  });
  const rowEl = wrapper.firstElementChild;
  list.appendChild(rowEl);
  rowEl.querySelector('.rel-person-search-input')?.focus();
}

function addDirectEditNoteRow() {
  const list = document.getElementById('direct-edit-notes-list');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'dynamic-row';
  row.innerHTML = `
    <input type="text" class="direct-edit-note-input" value="" placeholder="Note...">
    <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  list.appendChild(row);
  row.querySelector('input')?.focus();
}

async function saveDirectPersonChanges(personId) {
  const [people, tasks, events] = await Promise.all([getAll('people'), getAll('tasks'), getAll('events')]);
  const person = people.find(item => item.id == personId);
  if (!person) return;

  const previousRelationships = Array.isArray(person.relationships)
    ? person.relationships.map(r => ({ ...r }))
    : [];

  const name = document.getElementById('direct-edit-name')?.value.trim();
  if (!name) return;

  const pType = document.getElementById('direct-edit-type')?.value.trim() || 'General';
  if (!customPersonTypes.includes(pType)) customPersonTypes.push(pType);

  const reminderEnabled = Boolean(document.getElementById('direct-edit-reminder-enabled')?.checked);
  const reminderDays = parseInt(document.getElementById('direct-edit-reminder-days')?.value, 10) || 30;

  const phones = Array.from(document.querySelectorAll('#direct-edit-phones-list .direct-edit-phone-input'))
    .map(inp => inp.value.trim())
    .filter(Boolean);

  const emails = Array.from(document.querySelectorAll('#direct-edit-emails-list .direct-edit-email-input'))
    .map(inp => inp.value.trim())
    .filter(Boolean);

  const relRows = document.querySelectorAll('#direct-edit-rels-list .rel-dynamic-row');
  const relationships = [];
  relRows.forEach(row => {
    const targetId = row.querySelector('.rel-target-hidden')?.value;
    const relName = row.querySelector('.rel-name-input')?.value.trim();
    if (targetId) {
      relationships.push({ targetId, relName: relName || 'Related' });
    }
  });

  const notesList = Array.from(document.querySelectorAll('#direct-edit-notes-list .direct-edit-note-input'))
    .map(inp => inp.value.trim())
    .filter(Boolean)
    .map((text, idx) => ({
      id: `${Date.now()}-${idx}`,
      text,
      createdAt: Date.now()
    }));

  person.name = name;
  person.type = pType;
  person.reminderEnabled = reminderEnabled;
  person.reminderDays = reminderDays;
  if (personEditDraft && personEditDraft.photo !== undefined) {
    person.photo = personEditDraft.photo;
  }
  person.phones = phones;
  person.emails = emails;
  person.relationships = relationships;
  person.notesList = notesList;
  person.notes = notesList.map(n => n.text).join('\n');

  await saveItem('people', person);
  await syncBidirectionalRelationships(person, previousRelationships);
  await syncPersonReminder(person);
  const [updatedPeople, updatedReminders] = await Promise.all([getAll('people'), getAll('reminders')]);

  isPersonDetailEditing = false;
  personEditDraft = null;
  renderPeople();
  renderReminders();
  renderHome();
  showPersonDetails(person, updatedPeople, tasks, events, updatedReminders);
}

function openPersonAddNoteInput() {
  const box = document.getElementById('person-add-note-box');
  if (!box) return;
  box.classList.remove('hidden');
  document.getElementById('person-new-note-text')?.focus();
}

async function savePersonAdditionalNote(personId) {
  const textarea = document.getElementById('person-new-note-text');
  const noteText = textarea ? textarea.value.trim() : '';
  if (!noteText) return;

  const [people, tasks, events, reminders] = await Promise.all([
    getAll('people'), getAll('tasks'), getAll('events'), getAll('reminders')
  ]);
  const person = people.find(p => p.id == personId);
  if (!person) return;

  const updatedList = normalizePersonNotes(person);
  updatedList.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: noteText,
    createdAt: Date.now()
  });

  person.notesList = updatedList;
  person.notes = updatedList.map(n => n.text).join('\n');
  await saveItem('people', person);
  renderPeople();
  showPersonDetails(person, people, tasks, events, reminders);
}

async function openLinkedPerson(targetId) {
  const [people, tasks, events, reminders] = await Promise.all([
    getAll('people'), getAll('tasks'), getAll('events'), getAll('reminders')
  ]);
  const person = people.find(p => p.id == targetId);
  isPersonDetailEditing = false;
  personEditDraft = null;
  if (person) showPersonDetails(person, people, tasks, events, reminders);
}

async function deletePersonFromDetails(id) {
  if (confirm('Delete this person?')) {
    const [reminders, allPeople] = await Promise.all([getAll('reminders'), getAll('people')]);
    const linkedRem = reminders.find(r => String(r.linkedPersonId) === String(id));
    if (linkedRem) {
      await deleteItem('reminders', linkedRem.id);
    }
    const deletedIdStr = String(id);
    for (const other of allPeople) {
      if (String(other.id) !== deletedIdStr && Array.isArray(other.relationships)) {
        const filtered = other.relationships.filter(r => String(r.targetId) !== deletedIdStr);
        if (filtered.length !== other.relationships.length) {
          other.relationships = filtered;
          await saveItem('people', other);
        }
      }
    }
    await deleteItem('people', id);
    isPersonDetailEditing = false;
    personEditDraft = null;
    document.getElementById('person-details-modal').classList.add('hidden');
    renderPeople();
    renderReminders();
    renderHome();
  }
}

// --- LONG PRESS & EDIT / DELETE ---
function addLongPressHandler(element, callback) {
  let timer;
  element.addEventListener('touchstart', (e) => {
    timer = setTimeout(() => {
      e.preventDefault();
      callback();
    }, 600);
  });
  element.addEventListener('touchend', () => clearTimeout(timer));
  element.addEventListener('touchmove', () => clearTimeout(timer));
  element.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    callback();
  });
}

function openActionModal(storeName, item) {
  selectedLongPressItem = { storeName, item };
  const titleMap = {
    people: 'Manage People',
    tasks: 'Manage Task',
    events: 'Manage Event',
    reminders: 'Manage Reminder',
    dayLogs: 'Manage Log Entry'
  };
  document.getElementById('action-modal-title').textContent =
    titleMap[storeName] || `Manage ${storeName.slice(0, -1)}`;
  document.getElementById('action-create-event-btn')?.classList.toggle('hidden', storeName !== 'people');
  document.getElementById('action-duplicate-btn')?.classList.toggle('hidden', storeName !== 'reminders');
  document.getElementById('action-modal').classList.remove('hidden');
}

function handleLongPressCreateEvent() {
  if (!selectedLongPressItem || selectedLongPressItem.storeName !== 'people') return;
  const person = selectedLongPressItem.item;
  document.getElementById('action-modal').classList.add('hidden');
  selectedLongPressItem = null;

  resetEventForm();
  if (person && person.name) {
    selectedEventPersons = [person.name];
    renderEventPersonTags();
  }
  document.getElementById('event-modal')?.classList.remove('hidden');
}

async function handleLongPressDuplicate() {
  if (!selectedLongPressItem) return;
  const { storeName, item } = selectedLongPressItem;
  document.getElementById('action-modal').classList.add('hidden');
  selectedLongPressItem = null;
  if (storeName === 'reminders') await duplicateReminderItem(item);
}

async function handleLongPressDelete() {
  if (!selectedLongPressItem) return;
  const { storeName, item } = selectedLongPressItem;

  if (storeName === 'dayLogs') {
    const existing = await getDayLog(item.date);
    const entries = normalizeDayLogEntries(existing).filter(entry => entry.id !== item.id);
    const secDateKey = getSecondaryCalendarKey(parseLocalDate(item.date));
    await putDayLogRecord({ date: item.date, secDateKey, entries });
    if (document.getElementById('day-log-entries-list')) {
      renderDayLogEntriesList(item.date, entries);
    }
    document.getElementById('action-modal').classList.add('hidden');
    selectedLongPressItem = null;
    renderJournal();
    return;
  }

  if (storeName === 'people') {
    const [reminders, allPeople] = await Promise.all([getAll('reminders'), getAll('people')]);
    const linkedRem = reminders.find(r => String(r.linkedPersonId) === String(item.id));
    if (linkedRem) {
      await deleteItem('reminders', linkedRem.id);
    }
    const deletedIdStr = String(item.id);
    for (const other of allPeople) {
      if (String(other.id) !== deletedIdStr && Array.isArray(other.relationships)) {
        const filtered = other.relationships.filter(r => String(r.targetId) !== deletedIdStr);
        if (filtered.length !== other.relationships.length) {
          other.relationships = filtered;
          await saveItem('people', other);
        }
      }
    }
  }

  await deleteItem(storeName, item.id);
  document.getElementById('action-modal').classList.add('hidden');
  selectedLongPressItem = null;
  renderAll();
}

function handleLongPressEdit() {
  if (!selectedLongPressItem) return;
  const { storeName, item } = selectedLongPressItem;
  document.getElementById('action-modal').classList.add('hidden');

  if (storeName === 'dayLogs') {
    if (activeTab === 'journal') {
      journalSelectedDateStr = item.date;
      renderJournal().then(() => {
        const cards = document.querySelectorAll('#journal-timeline-container .journal-entry-card');
        for (const c of cards) {
          if (c.textContent && c.textContent.includes(item.text)) {
            openInlineJournalEntryEditor(c, item);
            break;
          }
        }
      });
      return;
    }
    openNewDayLogInput(item.text, item.id, item.date, item.label || '');
    return;
  }

  editItem(storeName, item);
}

async function editItem(storeName, item) {
  if (storeName === 'tasks') {
    document.getElementById('task-modal-heading').textContent = 'Edit Task';
    document.getElementById('task-id').value = item.id;
    document.getElementById('task-title').value = item.title;
    document.getElementById('task-assigned').value = item.assigned || '';
    const assignedPerson = (window.cachedPeople || []).find(p => p.id == item.assigned);
    document.getElementById('task-assigned-search').value = assignedPerson ? assignedPerson.name : '';
    const proj = item.project || 'Default Tasks';
    if (!customProjects.includes(proj)) customProjects.push(proj);
    setDropdownValue('task-project-search', 'task-project', proj);
    document.getElementById('task-deadline-type').value = item.deadlineType || inferDeadlineType(item.deadline);
    updateTaskDeadlineInput();
    document.getElementById('task-deadline-val').value = item.deadline;
    document.getElementById('task-modal')?.classList.remove('hidden');
  } else if (storeName === 'events') {
    document.getElementById('event-modal-heading').textContent = 'Edit Event';
    document.getElementById('event-id').value = item.id;
    const evType = item.type || 'Birthday';
    if (!customEventTypes.includes(evType)) customEventTypes.push(evType);
    setDropdownValue('event-type-search', 'event-type', evType);
    document.getElementById('event-date').value = item.date;
    selectedEventPersons = Array.isArray(item.persons) ? [...item.persons] : [];
    renderEventPersonTags();
    document.getElementById('event-modal')?.classList.remove('hidden');
  } else if (storeName === 'reminders') {
    document.getElementById('reminder-modal-heading').textContent = 'Edit Reminder';
    document.getElementById('reminder-id').value = item.id;
    document.getElementById('reminder-title').value = item.title;
    document.getElementById('reminder-start-date').value = item.startDate || '';
    if (document.getElementById('reminder-end-date')) {
      document.getElementById('reminder-end-date').value = item.endDate || DEFAULT_REMINDER_END_DATE;
    }

    setReminderModeToggle(getReminderMode(item));

    const repeatsVal = item.repeats !== undefined ? Boolean(item.repeats) : true;
    const repeatsToggle = document.getElementById('reminder-repeats-toggle');
    if (repeatsToggle) {
      repeatsToggle.checked = repeatsVal;
      document.getElementById('reminder-repeat-options')?.classList.toggle('hidden', !repeatsVal);
    }

    const isDays = item.repeatMode === 'intervalDays' || item.repeatMode === 'days';
    const isMonthly = item.repeatMode === 'monthly';
    const modeKey = isDays ? 'days' : (isMonthly ? 'monthly' : 'weekly');
    setReminderRepeatMode(modeKey);

    const intervalVal = isDays
      ? (item.intervalDays || item.repeatInterval || 1)
      : (isMonthly
          ? (item.monthsInterval || item.repeatInterval || 1)
          : (item.weeksInterval || item.repeatInterval || 1));
    if (document.getElementById('reminder-repeat-interval')) {
      document.getElementById('reminder-repeat-interval').value = intervalVal;
    }

    const startObj = parseLocalDate(item.startDate) || getTodayLocal();
    const dayOfMonthVal = item.monthlyDayOfMonth || startObj.getDate();
    populateMonthlyDayDropdown(dayOfMonthVal);

    if (item.monthlyPattern === 'nthWeekday') {
      const nthRadio = document.getElementById('monthly-pattern-nth');
      if (nthRadio) nthRadio.checked = true;
    } else {
      const dayRadio = document.getElementById('monthly-pattern-day');
      if (dayRadio) dayRadio.checked = true;
    }
    if (document.getElementById('monthly-week-num-select')) {
      document.getElementById('monthly-week-num-select').value = String(item.monthlyWeekNum || Math.min(4, Math.ceil(startObj.getDate() / 7)));
    }
    if (document.getElementById('monthly-weekday-select')) {
      document.getElementById('monthly-weekday-select').value = String(item.monthlyWeekday !== undefined ? item.monthlyWeekday : startObj.getDay());
    }

    const asp = item.aspect || 'Daily';
    if (!customAspects.includes(asp)) customAspects.push(asp);
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', asp);
    const activeDays = Array.isArray(item.days) ? item.days : [];
    document.querySelectorAll('.day-chip').forEach(chip => {
      chip.classList.toggle('selected', activeDays.includes(parseInt(chip.dataset.day, 10)));
    });
    document.getElementById('reminder-modal')?.classList.remove('hidden');
  } else if (storeName === 'people') {
    await enterDirectPersonEdit(item.id);
  }
}

// --- SETTINGS & BACKUP ---
function downloadJsonFile(jsonText, filename = BACKUP_FILENAME) {
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function buildFullBackupPayload() {
  const [tasks, events, reminders, people, dayLogs] = await Promise.all([
    getAll('tasks'),
    getAll('events'),
    getAll('reminders'),
    getAll('people'),
    getAll('dayLogs')
  ]);
  return {
    version: DB_VERSION,
    exportedAt: new Date().toISOString(),
    appName,
    appDescription,
    theme: currentTheme,
    customProjects,
    customAspects,
    customPersonTypes,
    customEventTypes,
    tasks,
    events,
    reminders,
    people,
    dayLogs
  };
}

async function applyBackupPayload(data) {
  if (!data || typeof data !== 'object') throw new Error('Invalid backup data');
  if (data.appName || data.appDescription) {
    applyAppBranding(data.appName, data.appDescription);
    await setMeta('appName', appName);
    await setMeta('appDescription', appDescription);
  }
  if (data.theme) await applyTheme(data.theme);
  if (Array.isArray(data.customProjects) && data.customProjects.length) {
    customProjects = [...new Set(['Default Tasks', ...data.customProjects])];
  }
  if (Array.isArray(data.customAspects) && data.customAspects.length) {
    customAspects = [...new Set(['Daily', 'People', ...data.customAspects])];
  }
  if (Array.isArray(data.customPersonTypes) && data.customPersonTypes.length) {
    customPersonTypes = [...new Set(['General', ...data.customPersonTypes])];
  }
  if (Array.isArray(data.customEventTypes) && data.customEventTypes.length) {
    customEventTypes = [...new Set(['Birthday', 'Anniversary', 'Death Anniversary', 'Other', ...data.customEventTypes])];
    await setMeta('customEventTypes', customEventTypes);
  }
  for (const store of ['tasks', 'events', 'reminders', 'people']) {
    if (Array.isArray(data[store])) {
      for (const item of data[store]) await saveItem(store, item);
    }
  }
  if (Array.isArray(data.people) && data.people.length > 0) {
    const myselfCard = data.people.find(p => /\(Myself\)/i.test(p.name || '')) || data.people[0];
    if (myselfCard && myselfCard.name) {
      const cleanName = myselfCard.name.replace(/\s*\(Myself\)\s*$/i, '').trim();
      if (cleanName) {
        await setMeta('userDisplayName', cleanName);
        await setMeta('firstInstanceCompleted', true);
      }
    }
  }
  if (Array.isArray(data.dayLogs)) {
    for (const log of data.dayLogs) {
      if (log && log.date) {
        await putDayLogRecord({
          date: log.date,
          secDateKey: log.secDateKey || getSecondaryCalendarKey(parseLocalDate(log.date)),
          entries: normalizeDayLogEntries(log)
        });
      }
    }
  }
  renderAll();
}

async function verifyDirPermission(handle, mode = 'readwrite') {
  if (!handle || !handle.queryPermission) return true;
  const opts = { mode };
  if ((await handle.queryPermission(opts)) === 'granted') return true;
  if (handle.requestPermission && (await handle.requestPermission(opts)) === 'granted') return true;
  return false;
}

async function initBackupSystem() {
  const savedHandle = await getMeta('backupDirHandle');
  if (savedHandle) backupDirHandle = savedHandle;
  await refreshBackupStatusUI();
  await runDailyAutoBackupIfNeeded();
}

async function refreshBackupStatusUI() {
  const folderStatus = document.getElementById('backup-folder-status');
  const lastRunStatus = document.getElementById('backup-last-run-status');
  if (!folderStatus || !lastRunStatus) return;

  if (backupDirHandle && backupDirHandle.name) {
    folderStatus.textContent = `Default backup folder: ${backupDirHandle.name} (${BACKUP_FILENAME})`;
  } else if (window.showDirectoryPicker) {
    folderStatus.textContent = 'Default backup folder: Asked on first Push Backup';
  } else {
    folderStatus.textContent = 'Folder picker not supported in this browser; downloads backup file.';
  }

  const lastAutoDate = await getMeta('lastAutoBackupDate');
  lastRunStatus.textContent = `Last daily auto-backup: ${lastAutoDate || 'Never'}`;
}

async function promptForDefaultBackupFolder() {
  if (!window.showDirectoryPicker) return null;
  try {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    backupDirHandle = handle;
    await setMeta('backupDirHandle', handle);
    await refreshBackupStatusUI();
    return handle;
  } catch (err) {
    if (err && err.name !== 'AbortError') alert('Could not select default backup folder.');
    return null;
  }
}

async function pushBackupToFolder(isAuto = false) {
  if (!isAuto && !backupDirHandle && window.showDirectoryPicker) {
    const picked = await promptForDefaultBackupFolder();
    if (!picked) return false;
  }

  if (!isAuto && !confirm('Push current app data to backup?')) {
    return false;
  }

  const payload = await buildFullBackupPayload();
  const jsonText = JSON.stringify(payload, null, 2);

  if (backupDirHandle && await verifyDirPermission(backupDirHandle, 'readwrite')) {
    try {
      const fileHandle = await backupDirHandle.getFileHandle(BACKUP_FILENAME, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(jsonText);
      await writable.close();
      if (!isAuto) alert(`Backup pushed to ${backupDirHandle.name}/${BACKUP_FILENAME}`);
      return true;
    } catch (_) {
      if (!isAuto) alert('Failed to write backup to folder.');
      return false;
    }
  }

  if (!isAuto) downloadJsonFile(jsonText, BACKUP_FILENAME);
  return false;
}

async function runDailyAutoBackupIfNeeded() {
  const todayStr = toIsoDateStr(getTodayLocal());
  const lastAutoDate = await getMeta('lastAutoBackupDate');
  if (lastAutoDate === todayStr) return;

  if (backupDirHandle && await verifyDirPermission(backupDirHandle, 'readwrite')) {
    const ok = await pushBackupToFolder(true);
    if (ok) {
      await setMeta('lastAutoBackupDate', todayStr);
      await refreshBackupStatusUI();
    }
  }
}

async function updateDataFromBackup() {
  if (!confirm('Update app data from backup? This may overwrite existing records.')) return;
  const tempInput = document.createElement('input');
  tempInput.type = 'file';
  tempInput.accept = '.json';
  tempInput.addEventListener('change', handleFallbackBackupFileSelected);
  tempInput.click();
}

async function handleFallbackBackupFileSelected(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    await applyBackupPayload(JSON.parse(await file.text()));
    alert('Data updated from backup file!');
  } catch (_) {
    alert('Invalid backup JSON file.');
  }
}

function openShareBackupModal() {
  document.getElementById('share-backup-modal')?.classList.remove('hidden');
}

async function shareBackupFile() {
  const payload = await buildFullBackupPayload();
  const jsonText = JSON.stringify(payload, null, 2);
  const file = new File([jsonText], BACKUP_FILENAME, { type: 'application/json' });

  if (typeof navigator.share === 'function') {
    const shareDataWithFile = {
      title: 'Rolodex Backup',
      text: `Rolodex backup (${BACKUP_FILENAME})`,
      files: [file]
    };

    try {
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share(shareDataWithFile);
        return;
      }
      await navigator.share({
        title: 'Rolodex Backup',
        text: `${BACKUP_FILENAME}\n\n${jsonText}`
      });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  downloadJsonFile(jsonText, BACKUP_FILENAME);
}

// --- PEOPLE SEARCH PICKERS (TASK & EVENT) ---
function setupTaskPersonSearch() {
  const searchInput = document.getElementById('task-assigned-search');
  const resultsDiv = document.getElementById('task-assigned-results');
  if (!searchInput || !resultsDiv) return;

  searchInput.addEventListener('input', () => {
    const query = searchInput.value.toLowerCase().trim();
    const people = window.cachedPeople || [];
    const filtered = people.filter(p => p.name.toLowerCase().includes(query) || (p.code && p.code.toLowerCase().includes(query)));

    resultsDiv.innerHTML = filtered.length === 0
      ? '<div class="search-result-item text-muted">No matches</div>'
      : filtered.map(p => `
          <div class="search-result-item" onclick="selectTaskPerson('${p.id}', '${escapeJsArg(p.name)}')">
            ${escapeHtml(p.name)} (${escapeHtml(p.code)})
          </div>
        `).join('');
    resultsDiv.classList.remove('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.searchable-select-container')) resultsDiv.classList.add('hidden');
  });
}

function selectTaskPerson(id, name) {
  document.getElementById('task-assigned').value = id;
  document.getElementById('task-assigned-search').value = name;
  document.getElementById('task-assigned-results').classList.add('hidden');
}

function setupEventPersonSearch() {
  const searchInput = document.getElementById('event-person-search');
  const resultsDiv = document.getElementById('event-person-results');
  if (!searchInput || !resultsDiv) return;

  searchInput.addEventListener('input', () => {
    const query = searchInput.value.toLowerCase().trim();
    const people = window.cachedPeople || [];
    const filtered = people.filter(p => p.name.toLowerCase().includes(query) || (p.code && p.code.toLowerCase().includes(query)));

    resultsDiv.innerHTML = filtered.length === 0
      ? '<div class="search-result-item text-muted">No matches</div>'
      : filtered.map(p => `
          <div class="search-result-item" onclick="addEventPersonTag('${escapeJsArg(p.name)}')">
            ${escapeHtml(p.name)} (${escapeHtml(p.code)})
          </div>
        `).join('');
    resultsDiv.classList.remove('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.searchable-multi-select')) resultsDiv.classList.add('hidden');
  });
}

function addEventPersonTag(name) {
  if (!selectedEventPersons.includes(name)) {
    selectedEventPersons.push(name);
    renderEventPersonTags();
  }
  document.getElementById('event-person-search').value = '';
  document.getElementById('event-person-results').classList.add('hidden');
}

function removeEventPersonTag(name) {
  selectedEventPersons = selectedEventPersons.filter(n => n !== name);
  renderEventPersonTags();
}

function renderEventPersonTags() {
  const container = document.getElementById('event-selected-tags');
  if (!container) return;
  container.innerHTML = selectedEventPersons.map(n => `
    <span class="tag-chip">${escapeHtml(n)} <span class="remove-tag" onclick="removeEventPersonTag('${escapeJsArg(n)}')">&times;</span></span>
  `).join('');
}


// --- @MENTION SEARCH & PERSON NOTES SYNC ---
function extractMentionsFromText(text) {
  if (!text) return [];
  const people = (window.cachedPeople || [])
    .filter(p => p && p.name)
    .sort((a, b) => b.name.length - a.name.length);
  const found = [];
  const lower = text.toLowerCase();

  for (const p of people) {
    const token = `@${p.name}`;
    const tokenLower = token.toLowerCase();
    let idx = 0;
    while ((idx = lower.indexOf(tokenLower, idx)) !== -1) {
      const beforeOk = idx === 0 || /\s/.test(text[idx - 1]);
      const afterChar = text[idx + token.length] || '';
      const afterOk = afterChar === '' || /[\s.,!?;:()\[\]]/.test(afterChar);
      if (beforeOk && afterOk) {
        found.push(text.slice(idx, idx + token.length));
      }
      idx += token.length;
    }
  }

  // Also capture single-token @mentions separated by space
  const singleRegex = /(?:^|\s)(@[A-Za-z0-9_.'-]+)(?=\s|$)/g;
  let m;
  while ((m = singleRegex.exec(text)) !== null) {
    if (!found.some(f => f.toLowerCase() === m[1].toLowerCase())) {
      found.push(m[1]);
    }
  }
  return found;
}

function formatTextWithMentionHighlights(text) {
  const raw = String(text || '');
  const people = (window.cachedPeople || [])
    .filter(p => p && p.name)
    .sort((a, b) => b.name.length - a.name.length);

  if (!raw.includes('@')) return escapeHtml(raw);

  // Build non-overlapping ranges of matched @Person Name (terminated by space/punctuation/end)
  const ranges = [];
  const lower = raw.toLowerCase();

  for (const p of people) {
    const needle = `@${p.name.toLowerCase()}`;
    let pos = 0;
    while ((pos = lower.indexOf(needle, pos)) !== -1) {
      const end = pos + needle.length;
      const beforeOk = pos === 0 || /\s/.test(raw[pos - 1]);
      const afterChar = raw[end] || '';
      const afterOk = afterChar === '' || /[\s.,!?;:()\[\]]/.test(afterChar);
      if (beforeOk && afterOk && !ranges.some(r => pos < r.end && end > r.start)) {
        ranges.push({ start: pos, end });
      }
      pos = end;
    }
  }

  // Fallback for any other @token separated by space
  const tokenRegex = /(?:^|\s)(@[A-Za-z0-9_.'-]+)(?=\s|$)/g;
  let m;
  while ((m = tokenRegex.exec(raw)) !== null) {
    const start = m.index + (m[0].length - m[1].length);
    const end = start + m[1].length;
    if (!ranges.some(r => start < r.end && end > r.start)) {
      ranges.push({ start, end });
    }
  }

  ranges.sort((a, b) => a.start - b.start);
  let out = '';
  let cursor = 0;
  for (const r of ranges) {
    out += escapeHtml(raw.slice(cursor, r.start));
    out += `<span class="mention-tag-pill">${escapeHtml(raw.slice(r.start, r.end))}</span>`;
    cursor = r.end;
  }
  out += escapeHtml(raw.slice(cursor));
  return out;
}

function attachAtMentionAutocomplete(textareaEl, dropdownEl) {
  if (!textareaEl || !dropdownEl || textareaEl.dataset.mentionBound === '1') return;
  textareaEl.dataset.mentionBound = '1';

  const hideDropdown = () => dropdownEl.classList.add('hidden');

  const updateSuggestions = () => {
    const pos = textareaEl.selectionStart || 0;
    const beforeCursor = textareaEl.value.slice(0, pos);
    const match = beforeCursor.match(/(?:^|\s)@([^@\n]*)$/);
    if (!match) {
      hideDropdown();
      return;
    }

    const rawAfterAt = match[1];
    const people = window.cachedPeople || [];

    // The moment user enters a space after a matching person name (or single word without multi-word match), separate & close dropdown
    if (/\s$/.test(rawAfterAt)) {
      const typedTrimmed = rawAfterAt.trim().toLowerCase();
      const exactPerson = people.find(p => (p.name || '').toLowerCase() === typedTrimmed);
      const hasMultiWordMatch = people.some(p => (p.name || '').toLowerCase().startsWith(rawAfterAt.toLowerCase()));
      if (exactPerson || !hasMultiWordMatch) {
        hideDropdown();
        return;
      }
    }

    const query = rawAfterAt.toLowerCase().trim();
    const filtered = people.filter(p =>
      (p.name || '').toLowerCase().includes(query) ||
      (p.code || '').toLowerCase().includes(query)
    ).slice(0, 8);

    if (!filtered.length) {
      hideDropdown();
      return;
    }

    dropdownEl.innerHTML = filtered.map(p => `
      <div class="mention-item" data-person-name="${escapeHtml(p.name)}">
        <span><strong>@${escapeHtml(p.name)}</strong></span>
        <span class="text-muted" style="font-size:11px;">${escapeHtml(p.code || '')}</span>
      </div>
    `).join('');

    dropdownEl.querySelectorAll('.mention-item[data-person-name]').forEach(itemEl => {
      itemEl.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        const chosenName = itemEl.dataset.personName;
        const curPos = textareaEl.selectionStart || 0;
        const pre = textareaEl.value.slice(0, curPos);
        const post = textareaEl.value.slice(curPos);
        const replacedPre = pre.replace(/((?:^|\s))@([^@\n]*)$/, `$1@${chosenName} `);
        textareaEl.value = replacedPre + post;
        const newCursor = replacedPre.length;
        textareaEl.focus();
        textareaEl.setSelectionRange(newCursor, newCursor);
        hideDropdown();
      });
    });

    dropdownEl.classList.remove('hidden');
  };

  textareaEl.addEventListener('input', updateSuggestions);
  textareaEl.addEventListener('click', updateSuggestions);
  textareaEl.addEventListener('keyup', (e) => {
    if (e.key === 'Escape') hideDropdown();
    else updateSuggestions();
  });
  textareaEl.addEventListener('blur', () => setTimeout(hideDropdown, 160));
}

async function syncTaggedPeopleNotesFromLog(dateStr, logText) {
  if (!logText || !logText.includes('@')) return;
  const people = await getAll('people');
  if (!people.length) return;

  const lowerText = logText.toLowerCase();
  const formattedNote = `[${dateStr}] ${logText.trim()}`;

  for (const person of people) {
    if (!person.name) continue;
    const mentionNeedle = `@${person.name.toLowerCase()}`;
    const idx = lowerText.indexOf(mentionNeedle);
    if (idx === -1) continue;

    // Ensure word boundary after person name
    const afterChar = lowerText.charAt(idx + mentionNeedle.length);
    if (afterChar && /[a-z0-9_]/.test(afterChar)) continue;

    const existingNotes = normalizePersonNotes(person);
    if (existingNotes.some(n => n.text === formattedNote)) continue;

    existingNotes.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: formattedNote,
      createdAt: Date.now()
    });
    person.notesList = existingNotes;
    person.notes = existingNotes.map(n => n.text).join('\n');
    await saveItem('people', person);
  }
}

// --- DAY LOGS & JOURNAL TIMELINE ---
function normalizeDayLogEntries(dayLog) {
  if (!dayLog) return [];
  if (Array.isArray(dayLog.entries)) {
    return dayLog.entries.map((entry, i) => ({
      id: entry.id || `entry-${i}`,
      text: entry.text || '',
      label: entry.label || 'General',
      createdAt: entry.createdAt || entry.updatedAt || Date.now(),
      updatedAt: entry.updatedAt || entry.createdAt || Date.now()
    }));
  }
  if (dayLog.notes) {
    return [{
      id: 'legacy-1',
      text: dayLog.notes,
      label: 'General',
      createdAt: Date.now(),
      updatedAt: Date.now()
    }];
  }
  return [];
}

function formatEntryTime(ts) {
  return new Date(ts || Date.now()).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function renderDayLogEntriesList(dateStr, entries) {
  const listEl = document.getElementById('day-log-entries-list');
  if (!listEl) return;

  if (!entries.length) {
    listEl.innerHTML = '<div class="text-muted" style="font-size:13px; padding:4px 0;">No logs added for this day.</div>';
    return;
  }

  listEl.innerHTML = '';
  entries.forEach((entry) => {
    const row = document.createElement('div');
    row.className = 'day-log-entry';
    row.innerHTML = `
      <div class="day-log-entry-header">
        <span class="journal-label-badge">${escapeHtml(entry.label || 'General')}</span>
        <span class="text-muted" style="font-size:11px;">${escapeHtml(formatEntryTime(entry.createdAt))}</span>
      </div>
      <div>${formatTextWithMentionHighlights(entry.text)}</div>
    `;
    row.addEventListener('click', () => {
      openNewDayLogInput(entry.text, entry.id, dateStr, entry.label || 'General');
    });
    addLongPressHandler(row, () => {
      openActionModal('dayLogs', {
        id: entry.id,
        date: dateStr,
        text: entry.text,
        label: entry.label || 'General'
      });
    });
    listEl.appendChild(row);
  });
}

async function toggleTaskFinishedFromDayModal(taskId, dayName, dateStr, dayEvents, dayReminders, targetDateObj) {
  const allTasks = await getAll('tasks');
  const t = allTasks.find(item => item.id == taskId);
  if (!t) return;
  t.completed = !t.completed;
  await saveItem('tasks', t);
  renderTasks();
  renderHome();
  await showDayDetails(dayName, dateStr, allTasks, dayEvents, dayReminders, targetDateObj);
}

function renderClickableTasksHtml(taskList, dayName, dateStr) {
  if (!taskList.length) return '<p class="text-muted">None</p>';
  return taskList.map(t => `
    <div class="day-task-clickable ${t.completed ? 'completed' : ''}" onclick="toggleTaskFinishedFromDayModal(${t.id}, '${escapeJsArg(dayName)}', '${dateStr}', window._lastDayModalEvents || [], window._lastDayModalReminders || [], window._lastDayModalDateObj || null)">
      ${t.completed ? '✓ ' : '• '}<strong>${escapeHtml(t.title)}</strong> [${escapeHtml(t.project)}]
    </div>
  `).join('');
}

async function stepDayDetailsModal(deltaDays) {
  if (!activeDayModalDateStr) return;
  const current = parseLocalDate(activeDayModalDateStr);
  const next = new Date(current.getFullYear(), current.getMonth(), current.getDate() + deltaDays);
  const nextStr = toIsoDateStr(next);
  await showDayDetails(getDayNameFromDate(next), nextStr, null, null, null, next);
}

async function showDayDetails(dayName, dateStr, allOrDayTasks, events, reminders, targetDateObj = null) {
  activeDayModalDateStr = dateStr;
  const modal = document.getElementById('day-details-modal');
  const dateObj = targetDateObj ? parseLocalDate(targetDateObj) : parseLocalDate(dateStr);
  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);

  const [allTasks, allEvents, allReminders] = await Promise.all([
    Array.isArray(allOrDayTasks) ? Promise.resolve(allOrDayTasks) : getAll('tasks'),
    Array.isArray(events) ? Promise.resolve(events) : getAll('events').then(list => list.filter(ev => isEventOnDate(ev, dateObj))),
    Array.isArray(reminders) ? Promise.resolve(reminders) : getAll('reminders').then(list => list.filter(r => {
      const mode = getReminderMode(r);
      if (mode === 'alert') {
        if (dateStr !== todayStr) return false;
        return Boolean(getAlertStatusForToday(r, today));
      }
      return isReminderOnDate(r, dateObj);
    }))
  ]);

  window._lastDayModalEvents = allEvents;
  window._lastDayModalReminders = allReminders;
  window._lastDayModalDateObj = dateObj;

  const toggleEl = document.getElementById('day-view-reminders-toggle');
  if (toggleEl) toggleEl.checked = dayViewShowReminders;
  const modeLbl = document.getElementById('day-view-mode-label');
  if (modeLbl) modeLbl.textContent = dayViewShowReminders ? 'Reminders' : 'Tasks & Events';

  const dayOnlyTasks = allTasks.filter(t => isTaskOnDate(t, dateObj));
  const dayOnlyIds = new Set(dayOnlyTasks.map(t => t.id));

  const weekStart = getStartOfWeek(dateObj, 0);
  const weekTasks = allTasks.filter(t => isTaskInWeek(t, weekStart) && !dayOnlyIds.has(t.id));
  const weekIds = new Set(weekTasks.map(t => t.id));

  const monthTasks = allTasks.filter(t => isTaskInMonth(t, dateObj) && !dayOnlyIds.has(t.id) && !weekIds.has(t.id));
  const monthIds = new Set(monthTasks.map(t => t.id));

  const quarterTasks = allTasks.filter(t =>
    isTaskInQuarter(t, dateObj) && !dayOnlyIds.has(t.id) && !weekIds.has(t.id) && !monthIds.has(t.id)
  );

  const leftEl = document.getElementById('day-modal-date-left');
  const centerEl = document.getElementById('day-modal-day-center');
  const rightEl = document.getElementById('day-modal-sec-right');
  if (leftEl) leftEl.textContent = getRegularCalendarKey(dateObj);
  if (centerEl) centerEl.textContent = dayName;
  if (rightEl) rightEl.textContent = getSecondaryCalendarKey(dateObj);

  const dayLog = await getDayLog(dateStr);
  const entries = normalizeDayLogEntries(dayLog);
  editingLogContext = null;

  let html = `
    <div id="day-log-top-edit-container" class="day-log-top-edit-box hidden">
      <h4 style="margin-bottom:6px; color:var(--mint-dark);">Edit Log Entry</h4>
      <input type="text" id="day-log-top-label-input" placeholder="Custom label (e.g. Work, Health, Reflection)...">
      <div class="mention-textarea-wrap">
        <textarea id="day-log-top-input" class="day-log-textarea" placeholder="Edit log entry... (type @ to tag someone)"></textarea>
        <div id="day-log-top-mention-dropdown" class="mention-dropdown hidden"></div>
      </div>
      <div class="day-log-actions">
        <button type="button" id="save-day-log-top-btn" class="btn btn-primary btn-sm" onclick="saveTopDayLogEdit('${dateStr}')">Update Log</button>
        <button type="button" id="cancel-day-log-top-btn" class="btn btn-secondary btn-sm" onclick="cancelDayLogEdit()">Cancel</button>
      </div>
    </div>
  `;

  if (dayViewShowReminders) {
    html += `<h4>Reminders</h4>`;
    if (!allReminders.length) {
      html += '<p class="text-muted">None</p>';
    } else {
      html += '<div class="agenda-list">';
      allReminders.forEach(r => {
        const remMode = getReminderMode(r);
        if (remMode === 'alert') {
          if (dateStr === todayStr) {
            const st = getAlertStatusForToday(r, today);
            if (st && st.visible) {
              const checkedAttr = st.completedToday ? 'checked' : '';
              const daysTxt = st.daysSince === 1 ? '1 day since' : `${st.daysSince} days since`;
              html += `
                <div class="occurrence-item ${st.completedToday ? 'completed' : ''}">
                  <label class="occurrence-left">
                    <input type="checkbox" ${checkedAttr} onchange="toggleReminderOccurrenceCompletion(${r.id}, '${todayStr}')">
                    <span class="occurrence-label"><strong>${escapeHtml(r.title)}</strong> (${daysTxt}) <span class="alert-badge">Alert</span></span>
                  </label>
                </div>
              `;
            }
          }
          return;
        }

        const occs = getReminderOccurrencesOnDate(r, dateObj);
        occs.forEach(occ => {
          const isRoutineNotToday = remMode === 'routine' && occ.date !== todayStr;
          const checkedAttr = occ.completed ? 'checked' : '';
          const disabledAttr = isRoutineNotToday ? 'disabled' : '';
          const badgeHtml = remMode === 'routine' ? ' <span class="routine-badge">Routine</span>' : '';
          html += `
            <div class="occurrence-item ${occ.completed ? 'completed' : ''} ${isRoutineNotToday ? 'disabled-day' : ''}">
              <label class="occurrence-left">
                <input type="checkbox" ${checkedAttr} ${disabledAttr} onchange="toggleReminderOccurrenceCompletion(${r.id}, '${escapeJsArg(occ.date)}')">
                <span class="occurrence-label"><strong>${escapeHtml(r.title)}</strong> (${escapeHtml(r.aspect || 'Daily')})${badgeHtml}</span>
              </label>
            </div>
          `;
        });
      });
      html += '</div>';
    }
  } else {
    html += `<h4>Day Tasks</h4>${renderClickableTasksHtml(dayOnlyTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Week Tasks</h4>${renderClickableTasksHtml(weekTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Month Tasks</h4>${renderClickableTasksHtml(monthTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Quarter Tasks</h4>${renderClickableTasksHtml(quarterTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Events</h4>`;
    html += allEvents.length
      ? allEvents.map(ev => `<p>• ${escapeHtml(ev.type)}: ${escapeHtml(ev.persons ? ev.persons.join(', ') : '')}</p>`).join('')
      : '<p class="text-muted">None</p>';
  }

  html += `
    <div class="day-log-box">
      <h4>Day Logs</h4>
      <div id="day-log-entries-list"></div>
      <div id="day-log-edit-form" style="margin-top:8px;">
        <input type="text" id="day-log-label-input" placeholder="Custom label (e.g. Work, Health, Reflection)...">
        <div class="mention-textarea-wrap">
          <textarea id="day-log-input" class="day-log-textarea" placeholder="Write a log entry... (type @ to tag someone)"></textarea>
          <div id="day-log-mention-dropdown" class="mention-dropdown hidden"></div>
        </div>
        <div class="day-log-actions">
          <button type="button" id="save-day-log-btn" class="btn btn-primary btn-sm" onclick="saveDayLogEntry('${dateStr}')">Save Log</button>
          <button type="button" id="cancel-day-log-btn" class="btn btn-secondary btn-sm hidden" onclick="cancelDayLogEdit()">Cancel Edit</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('day-modal-body').innerHTML = html;
  window.cachedPeople = await getAll('people');
  attachAtMentionAutocomplete(
    document.getElementById('day-log-input'),
    document.getElementById('day-log-mention-dropdown')
  );
  attachAtMentionAutocomplete(
    document.getElementById('day-log-top-input'),
    document.getElementById('day-log-top-mention-dropdown')
  );
  renderDayLogEntriesList(dateStr, entries);
  modal.classList.remove('hidden');
}

function openNewDayLogInput(prefillText = '', logId = null, dateStr = null, prefillLabel = '') {
  editingLogContext = logId && dateStr ? { id: logId, date: dateStr } : null;
  const topBox = document.getElementById('day-log-top-edit-container');
  const topLabel = document.getElementById('day-log-top-label-input');
  const topInput = document.getElementById('day-log-top-input');
  const modalBody = document.getElementById('day-modal-body');
  const modalContent = document.querySelector('#day-details-modal .modal-content');

  if (editingLogContext && topBox && topInput) {
    if (topLabel) topLabel.value = prefillLabel || '';
    topInput.value = prefillText;
    topBox.classList.remove('hidden');
    if (modalBody) modalBody.scrollTop = 0;
    if (modalContent) modalContent.scrollTop = 0;
    topInput.focus();
    return;
  }

  const form = document.getElementById('day-log-edit-form');
  const labelInput = document.getElementById('day-log-label-input');
  const input = document.getElementById('day-log-input');
  const cancelBtn = document.getElementById('cancel-day-log-btn');
  if (!form || !input) return;

  if (labelInput) labelInput.value = prefillLabel || '';
  input.value = prefillText;
  cancelBtn?.classList.toggle('hidden', !editingLogContext);
  form.classList.remove('hidden');
  input.focus();
}

function cancelDayLogEdit() {
  editingLogContext = null;
  const topBox = document.getElementById('day-log-top-edit-container');
  const topLabel = document.getElementById('day-log-top-label-input');
  const topInput = document.getElementById('day-log-top-input');
  if (topBox) topBox.classList.add('hidden');
  if (topLabel) topLabel.value = '';
  if (topInput) topInput.value = '';

  const labelInput = document.getElementById('day-log-label-input');
  const input = document.getElementById('day-log-input');
  if (labelInput) labelInput.value = '';
  if (input) input.value = '';
  document.getElementById('cancel-day-log-btn')?.classList.add('hidden');
}

async function saveTopDayLogEdit(dateStr) {
  if (!editingLogContext || editingLogContext.date !== dateStr) return;
  const topLabel = document.getElementById('day-log-top-label-input');
  const topInput = document.getElementById('day-log-top-input');
  const label = (topLabel && topLabel.value.trim()) ? topLabel.value.trim() : 'General';
  const text = topInput ? topInput.value.trim() : '';
  if (!text) return;

  const existing = await getDayLog(dateStr);
  const entries = normalizeDayLogEntries(existing);
  const idx = entries.findIndex(entry => entry.id === editingLogContext.id);
  if (idx !== -1) {
    entries[idx] = { ...entries[idx], text, label, updatedAt: Date.now() };
  }

  const secDateKey = getSecondaryCalendarKey(parseLocalDate(dateStr));
  await putDayLogRecord({ date: dateStr, secDateKey, entries });
  await syncTaggedPeopleNotesFromLog(dateStr, text);

  cancelDayLogEdit();
  if (document.getElementById('day-log-entries-list')) {
    renderDayLogEntriesList(dateStr, entries);
  }
  renderPeople();
  renderJournal();
}

function putDayLogRecord(record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('dayLogs', 'readwrite');
    const req = tx.objectStore('dayLogs').put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function saveDayLogEntry(dateStr) {
  const labelInput = document.getElementById('day-log-label-input');
  const input = document.getElementById('day-log-input');
  const label = (labelInput && labelInput.value.trim()) ? labelInput.value.trim() : 'General';
  const text = input ? input.value.trim() : '';
  if (!text) return;

  const existing = await getDayLog(dateStr);
  const entries = normalizeDayLogEntries(existing);

  if (editingLogContext && editingLogContext.date === dateStr) {
    const idx = entries.findIndex(entry => entry.id === editingLogContext.id);
    if (idx !== -1) {
      entries[idx] = { ...entries[idx], text, label, updatedAt: Date.now() };
    }
  } else {
    entries.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      label,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
  }

  const secDateKey = getSecondaryCalendarKey(parseLocalDate(dateStr));
  await putDayLogRecord({ date: dateStr, secDateKey, entries });
  await syncTaggedPeopleNotesFromLog(dateStr, text);

  cancelDayLogEdit();
  if (document.getElementById('day-log-entries-list')) {
    renderDayLogEntriesList(dateStr, entries);
  }
  renderPeople();
  renderJournal();
}

function getDayLog(dateStr) {
  return new Promise((resolve) => {
    if (!db || !db.objectStoreNames.contains('dayLogs')) return resolve(null);
    const tx = db.transaction('dayLogs', 'readonly');
    const req = tx.objectStore('dayLogs').get(dateStr);
    req.onsuccess = () => resolve(req.result);
  });
}

function toggleJournalLabelFilter(label) {
  if (label === '__ALL__') {
    journalSelectedLabels = [];
  } else if (journalSelectedLabels.includes(label)) {
    journalSelectedLabels = journalSelectedLabels.filter(l => l !== label);
  } else {
    journalSelectedLabels.push(label);
  }
  renderJournal();
}

async function renderJournal() {
  const stripEl = document.getElementById('journal-week-strip');
  const chipsEl = document.getElementById('journal-label-chips');
  const timelineEl = document.getElementById('journal-timeline-container');
  const headingEl = document.getElementById('journal-selected-day-heading');
  const datePicker = document.getElementById('journal-date-picker');
  if (!stripEl || !chipsEl || !timelineEl) return;

  const allLogs = await getAll('dayLogs');
  const logsByDate = new Map();
  const allLabelsSet = new Set();

  allLogs.forEach(rec => {
    const entries = normalizeDayLogEntries(rec);
    logsByDate.set(rec.date, entries);
    entries.forEach(en => { if (en.label) allLabelsSet.add(en.label); });
  });

  const selectedDate = parseLocalDate(journalSelectedDateStr || toIsoDateStr(getTodayLocal()));
  const selectedStr = toIsoDateStr(selectedDate);
  if (datePicker && datePicker.value !== selectedStr) datePicker.value = selectedStr;

  const weekStart = getStartOfWeek(selectedDate, 0);
  const shortDays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  stripEl.innerHTML = '';

  for (let i = 0; i < 7; i++) {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    const dStr = toIsoDateStr(d);
    const hasLogs = (logsByDate.get(dStr) || []).length > 0;
    const isSelected = dStr === selectedStr;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `journal-day-pill ${isSelected ? 'selected' : ''} ${hasLogs ? 'has-logs' : ''}`;
    btn.innerHTML = `
      <span class="j-dow">${shortDays[d.getDay()]}</span>
      <span class="j-num">${d.getDate()}</span>
      <span class="j-dot"></span>
    `;
    btn.addEventListener('click', () => {
      journalSelectedDateStr = dStr;
      renderJournal();
    });
    stripEl.appendChild(btn);
  }

  const labels = [...allLabelsSet].sort((a, b) => a.localeCompare(b));
  const isAllActive = journalSelectedLabels.length === 0;
  chipsEl.innerHTML = `
    <button type="button" class="chip ${isAllActive ? 'active' : ''}" onclick="toggleJournalLabelFilter('__ALL__')">All</button>
    ${labels.map(lbl => `
      <button type="button" class="chip ${journalSelectedLabels.includes(lbl) ? 'active' : ''}" onclick="toggleJournalLabelFilter('${escapeJsArg(lbl)}')">${escapeHtml(lbl)}</button>
    `).join('')}
  `;

  if (headingEl) {
    headingEl.textContent = 'Journal Entries';
  }

  let allEntries = [];
  allLogs.forEach(rec => {
    if (!rec || !rec.date) return;
    const entries = normalizeDayLogEntries(rec);
    entries.forEach(en => {
      allEntries.push({ ...en, date: rec.date });
    });
  });

  if (journalSelectedLabels.length > 0) {
    allEntries = allEntries.filter(en => journalSelectedLabels.includes(en.label || 'General'));
  }
  if (journalSearchQuery) {
    allEntries = allEntries.filter(en =>
      (en.text || '').toLowerCase().includes(journalSearchQuery) ||
      (en.label || '').toLowerCase().includes(journalSearchQuery) ||
      (en.date || '').toLowerCase().includes(journalSearchQuery)
    );
  }

  // Sort latest entries first (by date descending, then createdAt descending)
  allEntries.sort((a, b) => {
    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  timelineEl.innerHTML = '';
  if (!allEntries.length) {
    timelineEl.innerHTML = '<div class="text-muted" style="font-size:13px; padding:6px 0;">No journal entries match the selected filter.</div>';
    return;
  }

  window.cachedPeople = await getAll('people');

  allEntries.forEach(en => {
    const entryDateObj = parseLocalDate(en.date);
    const formattedDate = entryDateObj
      ? entryDateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })
      : en.date;
    const itemEl = document.createElement('div');
    itemEl.className = 'journal-timeline-item';
    itemEl.innerHTML = `
      <div class="journal-timeline-node">${escapeHtml(en.label || 'General')}</div>
      <div class="journal-entry-card">
        <div class="journal-timeline-time"><span class="journal-entry-date-chip">${escapeHtml(formattedDate)}</span> • ${escapeHtml(formatEntryTime(en.createdAt))}</div>
        <div class="journal-entry-text">${formatTextWithMentionHighlights(en.text)}</div>
      </div>
    `;
    const cardEl = itemEl.querySelector('.journal-entry-card');
    cardEl.addEventListener('click', (ev) => {
      if (cardEl.dataset.editing === '1') return;
      if (ev.target.closest('input, textarea, button')) return;
      openInlineJournalEntryEditor(cardEl, en);
    });
    addLongPressHandler(cardEl, () => {
      openActionModal('dayLogs', {
        id: en.id,
        date: en.date,
        text: en.text,
        label: en.label || 'General'
      });
    });
    timelineEl.appendChild(itemEl);
  });
}

function stripMentionTokensFromText(text, lockedMentions) {
  let result = String(text || '');
  for (const tag of lockedMentions) {
    const escapedTag = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(`(?:^|\\s)${escapedTag}(?=\\s|$|[.,!?;:])`, 'gi'), ' ');
  }
  return result.replace(/\s{2,}/g, ' ').trim();
}

function openInlineJournalEntryEditor(cardEl, entry) {
  if (!cardEl || !entry) return;
  cardEl.dataset.editing = '1';

  const lockedMentions = extractMentionsFromText(entry.text);
  const editableBodyText = lockedMentions.length > 0
    ? stripMentionTokensFromText(entry.text, lockedMentions)
    : entry.text;

  const lockedBarHtml = lockedMentions.length > 0
    ? `<div class="journal-locked-mentions-bar">
         <span>Tagged (locked):</span>
         ${lockedMentions.map(tag => `<span class="mention-tag-pill">${escapeHtml(tag)}</span>`).join('')}
       </div>`
    : '';

  cardEl.innerHTML = `
    <div class="journal-inline-edit-box">
      <input type="text" class="j-inline-label" value="${escapeHtml(entry.label || 'General')}" placeholder="Label...">
      ${lockedBarHtml}
      <textarea class="j-inline-text" rows="3" placeholder="Edit entry text...">${escapeHtml(editableBodyText)}</textarea>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn btn-mint btn-sm j-inline-save">Save</button>
        <button type="button" class="btn btn-secondary btn-sm j-inline-cancel">Cancel</button>
      </div>
    </div>
  `;

  const labelInput = cardEl.querySelector('.j-inline-label');
  const textInput = cardEl.querySelector('.j-inline-text');
  const saveBtn = cardEl.querySelector('.j-inline-save');
  const cancelBtn = cardEl.querySelector('.j-inline-cancel');

  textInput?.focus();

  cancelBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    renderJournal();
  });

  saveBtn?.addEventListener('click', async (e) => {
    e.stopPropagation();
    const newLabel = (labelInput && labelInput.value.trim()) ? labelInput.value.trim() : 'General';
    // Strip any newly typed @ tags so tagged person names cannot be changed
    const rawBody = (textInput ? textInput.value : '').replace(/@[A-Za-z0-9_.'-]+/g, '').replace(/\s{2,}/g, ' ').trim();
    const finalText = lockedMentions.length > 0
      ? (rawBody ? `${lockedMentions.join(' ')} ${rawBody}` : lockedMentions.join(' '))
      : rawBody;
    if (!finalText) return;

    const existing = await getDayLog(entry.date);
    const entries = normalizeDayLogEntries(existing);
    const idx = entries.findIndex(item => item.id === entry.id);
    if (idx !== -1) {
      entries[idx] = { ...entries[idx], label: newLabel, text: finalText, updatedAt: Date.now() };
    }
    const secDateKey = getSecondaryCalendarKey(parseLocalDate(entry.date));
    await putDayLogRecord({ date: entry.date, secDateKey, entries });
    await syncTaggedPeopleNotesFromLog(entry.date, finalText);
    renderPeople();
    renderJournal();
  });
}

function setupSwipeToCloseModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  const content = modal.querySelector('.modal-content');
  if (!content) return;

  let startX = 0, startY = 0, currentX = 0, currentY = 0, isTracking = false;

  const resetTransform = () => {
    content.classList.remove('dragging');
    content.style.transform = '';
    content.style.opacity = '';
  };

  modal.addEventListener('touchstart', (e) => {
    if (modal.classList.contains('hidden') || !e.touches || e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    currentX = 0;
    currentY = 0;
    isTracking = true;
    content.classList.add('dragging');
  }, { passive: true });

  modal.addEventListener('touchmove', (e) => {
    if (!isTracking || !e.touches || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    const atTopOrSwipeDown = dy > 0 && content.scrollTop <= 2;
    const isHorizontalSwipe = Math.abs(dx) > Math.abs(dy) * 1.4 && Math.abs(dx) > 16;

    if (atTopOrSwipeDown || isHorizontalSwipe) {
      currentX = isHorizontalSwipe ? dx : 0;
      currentY = dy > 0 ? dy : 0;
      content.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;
      content.style.opacity = String(Math.max(0.45, 1 - Math.hypot(currentX, currentY) / 420));
    }
  }, { passive: true });

  const finishGesture = () => {
    if (!isTracking) return;
    isTracking = false;
    content.classList.remove('dragging');
    if (currentY > 110 || Math.abs(currentX) > 110) {
      content.style.transform = currentY > 110
        ? 'translate3d(0, 100%, 0)'
        : `translate3d(${currentX > 0 ? '100%' : '-100%'}, 0, 0)`;
      content.style.opacity = '0';
      setTimeout(() => {
        modal.classList.add('hidden');
        resetTransform();
      }, 180);
    } else {
      resetTransform();
    }
  };

  modal.addEventListener('touchend', finishGesture);
  modal.addEventListener('touchcancel', resetTransform);
}
