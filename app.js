// Rolodex PWA - Version 37 Codebase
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
    headers: ['title', 'project', 'subType', 'assignedPerson', 'completed', 'completedDate'],
    sample: ['Call Partner', 'Default Tasks', 'Follow-up', 'John Doe', 'false', '']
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
let customTaskSubTypes = ['General', 'Urgent', 'Follow-up'];
let customAspects = ['Daily', 'People'];
let hiddenAspects = [];
let aspectOrder = ['Daily', 'People'];
let isReminderReorderMode = false;
let isTaskReorderMode = false;
let expandedTaskSubType = null;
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
  if (repeatMode === 'intervalDays' || repeatMode === 'days') {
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
 * Requirement 2:
 * When an alert reminder is repeated:
 * - If the previous instance IS completed:
 *   Do NOT show the alert until 10% of cycle days before the next instance
 *   (i.e. daysUntilTarget <= ceil(cycleDays * 0.10)).
 * - If the previous instance is NOT completed:
 *   Keep showing the alert after its scheduled/missed date for up to 30% of cycle days
 *   into the cycle toward the next event (daysSincePrev <= floor(cycleDays * 0.30)),
 *   then STOP showing it in the agenda between 30% and 90% of the cycle,
 *   and start showing it again at 10% of cycle days before the next instance
 *   (daysUntilNext <= ceil(cycleDays * 0.10)).
 */
function getAlertStatusForToday(reminder, todayObj = getTodayLocal()) {
  const today = parseLocalDate(todayObj);
  const todayStr = toIsoDateStr(today);
  const start = parseLocalDate(reminder.startDate) || today;
  const end = parseLocalDate(reminder.endDate || DEFAULT_REMINDER_END_DATE);
  if (today < start || (end && today > end)) return null;

  const occs = getReminderOccurrenceDates(reminder)
    .filter(o => o && o.date)
    .sort((a, b) => a.date.localeCompare(b.date));

  const completedOccs = occs.filter(o => Boolean(o.completed) && o.date <= todayStr);
  const lastCompletedOcc = completedOccs.length ? completedOccs[completedOccs.length - 1] : null;
  const completedToday = Boolean(lastCompletedOcc && lastCompletedOcc.date === todayStr);

  const referencePastDate = lastCompletedOcc ? parseLocalDate(lastCompletedOcc.date) : start;
  const daysSince = Math.max(0, diffDaysLocal(today, referencePastDate));

  // If completed today, keep visible on Today as checked so user can see/undo it today
  if (completedToday) {
    return {
      visible: true,
      completedToday: true,
      daysSince,
      targetDate: todayStr,
      daysUntilTarget: 0
    };
  }

  const cycleDays = getReminderCycleDays(reminder);
  const leadDays = Math.max(1, Math.ceil(cycleDays * 0.10));
  const graceDays = Math.max(0, Math.floor(cycleDays * 0.30));

  // Find the most recent past/today uncompleted scheduled occurrence (if any)
  const pastOrTodayUncompleted = occs.filter(o => !o.completed && o.date <= todayStr);
  const latestMissedOcc = pastOrTodayUncompleted.length
    ? pastOrTodayUncompleted[pastOrTodayUncompleted.length - 1]
    : null;

  // Find the next upcoming uncompleted scheduled occurrence strictly after today
  const futureUncompleted = occs.filter(o => !o.completed && o.date > todayStr);
  const nextUpcomingOcc = futureUncompleted.length ? futureUncompleted[0] : null;

  // Case A: There is an uncompleted previous instance (<= todayStr)
  if (latestMissedOcc) {
    const missedDate = parseLocalDate(latestMissedOcc.date);
    const daysOverdue = diffDaysLocal(today, missedDate);

    // Within 30% grace window after the uncompleted instance -> keep showing
    if (daysOverdue <= graceDays) {
      return {
        visible: true,
        completedToday: false,
        daysSince,
        targetDate: latestMissedOcc.date,
        daysUntilTarget: -daysOverdue
      };
    }

    // Past 30% grace window: hide until within 10% lead window of the next instance
    if (nextUpcomingOcc) {
      const nextDate = parseLocalDate(nextUpcomingOcc.date);
      const daysUntilNext = diffDaysLocal(nextDate, today);
      if (daysUntilNext <= leadDays) {
        return {
          visible: true,
          completedToday: false,
          daysSince,
          targetDate: nextUpcomingOcc.date,
          daysUntilTarget: daysUntilNext
        };
      }
    }
    return null;
  }

  // Case B: Previous instance was completed (or none missed yet) -> show only within 10% lead window before next instance
  if (nextUpcomingOcc) {
    const nextDate = parseLocalDate(nextUpcomingOcc.date);
    const daysUntilNext = diffDaysLocal(nextDate, today);
    if (daysUntilNext <= leadDays) {
      return {
        visible: true,
        completedToday: false,
        daysSince,
        targetDate: nextUpcomingOcc.date,
        daysUntilTarget: daysUntilNext
      };
    }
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
function getInverseRelationshipLabel(relName) {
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

  for (const rel of currentRels) {
    const targetIdStr = String(rel.targetId);
    if (!targetIdStr || targetIdStr === sourceIdStr) continue;
    const targetPerson = allPeople.find(p => String(p.id) === targetIdStr);
    if (!targetPerson) continue;

    if (!Array.isArray(targetPerson.relationships)) {
      targetPerson.relationships = [];
    }

    const reciprocalLabel = getInverseRelationshipLabel(rel.relName);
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
    const existingTasks = await getAll('tasks');
    let maxOrder = existingTasks.reduce((m, t) => Math.max(m, Number(t.sortOrder) || 0), 0);
    for (const r of dataRows) {
      const title = getCol(r, 'title');
      if (!title) continue;
      const project = getCol(r, 'project') || 'Default Tasks';
      const subType = getCol(r, 'subType') || getCol(r, 'subtype') || 'General';
      if (!customProjects.includes(project)) customProjects.push(project);
      if (!customTaskSubTypes.includes(subType)) {
        customTaskSubTypes.push(subType);
        await setMeta('customTaskSubTypes', customTaskSubTypes);
      }
      const assignedRaw = getCol(r, 'assignedPerson');
      const matchedPerson = people.find(p =>
        (p.name || '').toLowerCase() === assignedRaw.toLowerCase() ||
        (p.code || '').toLowerCase() === assignedRaw.toLowerCase()
      );
      const completed = ['true', '1', 'yes', 'done'].includes(getCol(r, 'completed').toLowerCase());
      const completedDateRaw = getCol(r, 'completedDate') || getCol(r, 'completeddate');
      const completedDate = completed ? (completedDateRaw || toIsoDateStr(getTodayLocal())) : null;
      maxOrder += 1;

      await saveItem('tasks', {
        title,
        project,
        subType,
        assigned: matchedPerson ? String(matchedPerson.id) : '',
        completed,
        completedDate,
        sortOrder: maxOrder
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
      await saveItem('events', { type, date, persons, completedDates: [] });
      importedCount++;
    }
  } else if (activeCsvTarget === 'reminders') {
    const existingRems = await getAll('reminders');
    let maxOrder = existingRems.reduce((m, rem) => Math.max(m, Number(rem.sortOrder) || 0), 0);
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
      maxOrder += 1;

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
        sortOrder: maxOrder,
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
  const savedSubTypes = await getMeta('customTaskSubTypes');
  if (Array.isArray(savedSubTypes) && savedSubTypes.length) {
    customTaskSubTypes = [...new Set(['General', 'Urgent', 'Follow-up', ...savedSubTypes])];
  }
  const savedHiddenAspects = await getMeta('hiddenAspects');
  if (Array.isArray(savedHiddenAspects)) {
    hiddenAspects = [...new Set(savedHiddenAspects)];
  }
  const savedAspectOrder = await getMeta('aspectOrder');
  if (Array.isArray(savedAspectOrder) && savedAspectOrder.length) {
    aspectOrder = [...new Set(savedAspectOrder)];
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

  // Tasks Modal & Reorder Controls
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
  document.getElementById('toggle-task-reorder-btn')?.addEventListener('click', () => {
    isTaskReorderMode = !isTaskReorderMode;
    renderTasks();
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

  // Reminders Modal, Reorder & Hidden Aspects Controls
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
  document.getElementById('toggle-reminder-reorder-btn')?.addEventListener('click', () => {
    isReminderReorderMode = !isReminderReorderMode;
    renderReminders();
  });
  document.getElementById('toggle-hidden-aspects-btn')?.addEventListener('click', () => {
    document.getElementById('hidden-aspects-drawer')?.classList.toggle('hidden');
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
  document.getElementById('action-hide-aspect-btn')?.addEventListener('click', handleLongPressHideAspect);
  document.getElementById('action-sort-mode-btn')?.addEventListener('click', handleLongPressSortMode);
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
      hintEl.textContent = 'Shows only under Today starting 10% of cycle days before target date (or up to 30% past missed date).';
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
    searchId: 'task-subtype-search',
    hiddenId: 'task-subtype',
    resultsId: 'task-subtype-results',
    getOptions: () => customTaskSubTypes,
    createLabel: '+ Add New Sub Type...',
    onCreate: (prefill) => addTaskSubTypePrompt(prefill)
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
  setDropdownValue('task-subtype-search', 'task-subtype', 'General');
  setDropdownValue('event-type-search', 'event-type', customEventTypes[0] || 'Birthday');
  setDropdownValue('reminder-aspect-search', 'reminder-aspect', 'Daily');
  setDropdownValue('person-type-search', 'person-type', 'General');
}

// --- EVENT COMPLETION HELPERS (Requirement 1) ---
function getEventOccurrenceYearForDate(ev, dateObj) {
  const d = parseLocalDate(dateObj);
  return String(d.getFullYear());
}

function isEventCompletedForDate(ev, dateObj) {
  if (!ev) return false;
  if (ev.completed) return true;
  const targetStr = toIsoDateStr(parseLocalDate(dateObj));
  const yearStr = getEventOccurrenceYearForDate(ev, dateObj);
  if (Array.isArray(ev.completedDates)) {
    return ev.completedDates.includes(targetStr) || ev.completedDates.includes(yearStr);
  }
  return false;
}

function getNextUpcomingEventDate(ev, todayObj = getTodayLocal()) {
  if (!ev || !ev.date) return null;
  const eDate = parseLocalDate(ev.date);
  const tDate = parseLocalDate(todayObj);
  let cand = new Date(tDate.getFullYear(), eDate.getMonth(), eDate.getDate());
  if (cand < tDate) {
    cand = new Date(tDate.getFullYear() + 1, eDate.getMonth(), eDate.getDate());
  }
  return cand;
}

async function toggleEventCompletion(eventId, dateStr) {
  const events = await getAll('events');
  const ev = events.find(item => item.id == eventId);
  if (!ev) return;
  const dateObj = parseLocalDate(dateStr);
  const yearStr = getEventOccurrenceYearForDate(ev, dateObj);
  if (!Array.isArray(ev.completedDates)) ev.completedDates = [];

  const isDone = ev.completedDates.includes(dateStr) || ev.completedDates.includes(yearStr) || Boolean(ev.completed);
  if (isDone) {
    ev.completed = false;
    ev.completedDates = ev.completedDates.filter(d => d !== dateStr && d !== yearStr);
  } else {
    if (!ev.completedDates.includes(dateStr)) ev.completedDates.push(dateStr);
    if (!ev.completedDates.includes(yearStr)) ev.completedDates.push(yearStr);
  }

  await saveItem('events', ev);
  renderHome();
  renderEvents();
  if (!document.getElementById('day-details-modal').classList.contains('hidden') && activeDayModalDateStr) {
    const dObj = parseLocalDate(activeDayModalDateStr);
    await showDayDetails(getDayNameFromDate(dObj), activeDayModalDateStr, null, null, null, dObj);
  }
}

// --- TASK HELPERS (Requirement 6: No deadline; Sub Type; completedDate) ---
function isTaskVisibleInList(task, todayObj = getTodayLocal()) {
  if (!task) return false;
  if (!task.completed) return true;
  if (!task.completedDate) return true;
  const daysElapsed = diffDaysLocal(todayObj, parseLocalDate(task.completedDate));
  return daysElapsed >= 0 && daysElapsed <= 3;
}

function isTaskCompletedOnDate(task, dateStr) {
  if (!task || !task.completed) return false;
  if (task.completedDate) return task.completedDate === dateStr;
  return false;
}

async function toggleTaskCompletionState(taskId, targetDateStr = null) {
  const tasks = await getAll('tasks');
  const t = tasks.find(item => item.id == taskId);
  if (!t) return;
  const todayStr = targetDateStr || toIsoDateStr(getTodayLocal());
  t.completed = !t.completed;
  t.completedDate = t.completed ? todayStr : null;
  await saveItem('tasks', t);
  renderTasks();
  renderHome();
  if (!document.getElementById('day-details-modal').classList.contains('hidden') && activeDayModalDateStr) {
    const dObj = parseLocalDate(activeDayModalDateStr);
    await showDayDetails(getDayNameFromDate(dObj), activeDayModalDateStr, null, null, null, dObj);
  }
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

    // Requirement 6: Completed tasks appear under the day they were completed
    const dayCompletedTasks = tasks.filter(t => isTaskCompletedOnDate(t, dateStr));
    // Requirement 1: Events appear on their day (including completed events on their day)
    const dayEvents = events.filter(ev => isEventOnDate(ev, dayDate));
    // Requirement 5: In day view, show reminders ONLY on any day an instance deadline falls on
    const dayReminders = reminders.filter(r => isReminderOnDate(r, dayDate));

    const itemCount = showReminderSummary
      ? dayReminders.length
      : (dayCompletedTasks.length + dayEvents.length);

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

  const secToday = document.getElementById('agenda-sec-today');
  const secWeek = document.getElementById('agenda-sec-week');
  const secMonth = document.getElementById('agenda-sec-month');
  const secQuarter = document.getElementById('agenda-sec-quarter');
  const headingToday = document.getElementById('agenda-heading-today');

  if (showReminderSummary) {
    if (headingToday) headingToday.textContent = 'Today';
    secWeek?.classList.remove('hidden');
    secMonth?.classList.remove('hidden');
    secQuarter?.classList.remove('hidden');

    const todayEntries = [];
    const weekEntries = [];
    const monthEntries = [];
    const quarterEntries = [];

    reminders.forEach(r => {
      const mode = getReminderMode(r);

      // Alert mode: Requirement 2 visibility rules under Today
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

      const todayOcc = allOccs.find(occ => occ.date === todayStr);
      if (todayOcc) {
        todayEntries.push({ reminder: r, mode, occ: todayOcc });
      }

      if (mode === 'routine') return;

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
    // Requirement 1: Completed events are NOT shown in the agenda window
    const uncompletedEvents = events.filter(ev => {
      const nextDate = getNextUpcomingEventDate(ev, today);
      if (!nextDate) return false;
      return !isEventCompletedForDate(ev, nextDate);
    });

    const todayEvents = uncompletedEvents.filter(ev => isEventOnDate(ev, today));
    const weekEvents = uncompletedEvents.filter(ev => isEventInWeek(ev, weekStart, today) && !isEventOnDate(ev, today));
    const monthEvents = uncompletedEvents.filter(ev => isEventInMonth(ev, today, today) && !isEventInWeek(ev, weekStart, today));
    const quarterEvents = uncompletedEvents.filter(ev => isEventInQuarter(ev, today, today) && !isEventInMonth(ev, today, today));

    // Requirement 6: Tasks have no deadline; all active (uncompleted) tasks show in agenda alone (under Today / Tasks)
    const activeTasks = [...tasks]
      .filter(t => !t.completed)
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));

    if (headingToday) headingToday.textContent = 'Today & Active Tasks';
    secWeek?.classList.remove('hidden');
    secMonth?.classList.remove('hidden');
    secQuarter?.classList.remove('hidden');

    const todayCombined = [
      ...activeTasks.map(t => ({ kind: 'task', item: t })),
      ...todayEvents.map(ev => ({ kind: 'event', item: ev, occDateStr: todayStr }))
    ];
    const weekCombined = weekEvents.map(ev => {
      const nextDate = getNextUpcomingEventDate(ev, today);
      return { kind: 'event', item: ev, occDateStr: nextDate ? toIsoDateStr(nextDate) : ev.date };
    });
    const monthCombined = monthEvents.map(ev => {
      const nextDate = getNextUpcomingEventDate(ev, today);
      return { kind: 'event', item: ev, occDateStr: nextDate ? toIsoDateStr(nextDate) : ev.date };
    });
    const quarterCombined = quarterEvents.map(ev => {
      const nextDate = getNextUpcomingEventDate(ev, today);
      return { kind: 'event', item: ev, occDateStr: nextDate ? toIsoDateStr(nextDate) : ev.date };
    });

    renderAgendaList('agenda-today', todayCombined, 'tasksEvents');
    renderAgendaList('agenda-week', weekCombined, 'tasksEvents');
    renderAgendaList('agenda-month', monthCombined, 'tasksEvents');
    renderAgendaList('agenda-quarter', quarterCombined, 'tasksEvents');
  }
}

function renderAgendaList(containerId, items, mode = 'tasksEvents') {
  const container = document.getElementById(containerId);
  if (!container) return;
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
    container.innerHTML = '';
    items.forEach(entry => {
      if (entry.kind === 'task') {
        const t = entry.item;
        const row = document.createElement('div');
        row.className = 'occurrence-item';
        row.innerHTML = `
          <label class="occurrence-left">
            <input type="checkbox" ${t.completed ? 'checked' : ''}>
            <span class="occurrence-label"><strong>Task:</strong> ${escapeHtml(t.title)} <span class="text-muted">[${escapeHtml(t.subType || 'General')}]</span></span>
          </label>
        `;
        row.querySelector('input')?.addEventListener('change', (e) => {
          e.stopPropagation();
          toggleTaskCompletionState(t.id);
        });
        container.appendChild(row);
      } else {
        const ev = entry.item;
        const occDateStr = entry.occDateStr || ev.date;
        const peopleText = ev.persons && ev.persons.length ? ev.persons.join(', ') : 'Event';
        const row = document.createElement('div');
        row.className = 'occurrence-item';
        row.innerHTML = `
          <label class="occurrence-left">
            <input type="checkbox">
            <span class="occurrence-label"><strong>${escapeHtml(ev.type)}:</strong> ${escapeHtml(peopleText)} <span class="text-muted">(${escapeHtml(ev.date || '')})</span></span>
          </label>
        `;
        row.querySelector('input')?.addEventListener('change', (e) => {
          e.stopPropagation();
          toggleEventCompletion(ev.id, occDateStr);
        });
        container.appendChild(row);
      }
    });
  }
}

// --- TASKS TAB (Requirements 4 & 6) ---
function resetTaskForm() {
  document.getElementById('task-modal-heading').textContent = 'New Task';
  document.getElementById('task-form').reset();
  document.getElementById('task-id').value = '';
  document.getElementById('task-assigned').value = '';
  document.getElementById('task-assigned-search').value = '';
  const defaultProj = currentProject !== 'All' ? currentProject : (customProjects[0] || 'Default Tasks');
  setDropdownValue('task-project-search', 'task-project', defaultProj);
  setDropdownValue('task-subtype-search', 'task-subtype', customTaskSubTypes[0] || 'General');
}

function toggleTaskSubTypeAccordion(subTypeName) {
  expandedTaskSubType = expandedTaskSubType === subTypeName ? null : subTypeName;
  renderTasks();
}

async function moveTaskOrder(taskId, direction) {
  const tasks = await getAll('tasks');
  const sorted = [...tasks].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  const idx = sorted.findIndex(t => t.id == taskId);
  if (idx === -1) return;
  const swapIdx = idx + direction;
  if (swapIdx < 0 || swapIdx >= sorted.length) return;
  const temp = sorted[idx];
  sorted[idx] = sorted[swapIdx];
  sorted[swapIdx] = temp;
  for (let i = 0; i < sorted.length; i++) {
    sorted[i].sortOrder = i + 1;
    await saveItem('tasks', sorted[i]);
  }
  renderTasks();
  renderHome();
}

async function reorderTasksByDrop(draggedTaskId, targetTaskId) {
  if (String(draggedTaskId) === String(targetTaskId)) return;
  const tasks = await getAll('tasks');
  const sorted = [...tasks].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  const fromIdx = sorted.findIndex(t => String(t.id) === String(draggedTaskId));
  const toIdx = sorted.findIndex(t => String(t.id) === String(targetTaskId));
  if (fromIdx === -1 || toIdx === -1) return;
  const [moved] = sorted.splice(fromIdx, 1);
  sorted.splice(toIdx, 0, moved);
  for (let i = 0; i < sorted.length; i++) {
    sorted[i].sortOrder = i + 1;
    await saveItem('tasks', sorted[i]);
  }
  renderTasks();
  renderHome();
}

async function renderTasks() {
  const tasks = await getAll('tasks');
  const people = await getAll('people');
  window.cachedPeople = people;
  const today = getTodayLocal();

  customProjects = [...new Set(['Default Tasks', ...tasks.map(t => t.project).filter(Boolean), ...customProjects])];
  customTaskSubTypes = [...new Set(['General', 'Urgent', 'Follow-up', ...tasks.map(t => t.subType).filter(Boolean), ...customTaskSubTypes])];

  const reorderBtn = document.getElementById('toggle-task-reorder-btn');
  if (reorderBtn) {
    reorderBtn.classList.toggle('active-reorder', isTaskReorderMode);
    reorderBtn.textContent = isTaskReorderMode ? 'Done' : 'Reorder';
  }

  const chipsContainer = document.getElementById('project-chips');
  chipsContainer.innerHTML = ['All', ...customProjects].map(p => `
    <div class="chip ${currentProject === p ? 'active' : ''}" onclick="selectProject('${escapeJsArg(p)}')">${escapeHtml(p)}</div>
  `).join('');

  const currentProjectVal = document.getElementById('task-project')?.value;
  if (!currentProjectVal || !customProjects.includes(currentProjectVal)) {
    setDropdownValue('task-project-search', 'task-project', customProjects[0] || 'Default Tasks');
  }
  const currentSubVal = document.getElementById('task-subtype')?.value;
  if (!currentSubVal || !customTaskSubTypes.includes(currentSubVal)) {
    setDropdownValue('task-subtype-search', 'task-subtype', customTaskSubTypes[0] || 'General');
  }

  // Requirement 6: Completed tasks show in task list ONLY for 3 days; older completed tasks are not visible
  const visibleTasks = tasks
    .filter(t => isTaskVisibleInList(t, today))
    .filter(t => currentProject === 'All' || (t.project || 'Default Tasks') === currentProject)
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));

  const tasksList = document.getElementById('tasks-list');
  tasksList.innerHTML = '';

  if (!visibleTasks.length) {
    tasksList.innerHTML = '<div class="text-muted" style="font-size:13px; padding:4px 0;">No active tasks. Tap "+ New Task" to add one.</div>';
    return;
  }

  // Requirement 6: Collapsible list by Sub Type (similar to Reminders) and reorderable
  const subTypesPresent = [...new Set([
    ...customTaskSubTypes.filter(st => visibleTasks.some(t => (t.subType || 'General') === st)),
    ...visibleTasks.map(t => t.subType || 'General')
  ])];

  if (!expandedTaskSubType && subTypesPresent.length > 0) {
    expandedTaskSubType = subTypesPresent[0];
  }

  let draggedTaskId = null;

  subTypesPresent.forEach(subTypeName => {
    const groupTasks = visibleTasks.filter(t => (t.subType || 'General') === subTypeName);
    const isExpanded = isTaskReorderMode ? true : (expandedTaskSubType === subTypeName);

    const groupBox = document.createElement('div');
    groupBox.className = 'aspect-group';

    const groupHeader = document.createElement('div');
    groupHeader.className = 'aspect-group-header';
    groupHeader.innerHTML = `
      <span>${escapeHtml(subTypeName)} (${groupTasks.length})</span>
      <span>${isExpanded ? '▾' : '▸'}</span>
    `;
    groupHeader.addEventListener('click', () => toggleTaskSubTypeAccordion(subTypeName));
    groupBox.appendChild(groupHeader);

    const groupBody = document.createElement('div');
    groupBody.className = `aspect-group-body ${isExpanded ? '' : 'hidden'}`;

    groupTasks.forEach(t => {
      const person = people.find(p => p.id == t.assigned);
      const item = document.createElement('div');
      item.className = `list-item ${t.completed ? 'completed' : ''}`;
      item.dataset.taskId = String(t.id);

      const leftInfo = document.createElement('div');
      leftInfo.style.flex = '1';
      leftInfo.innerHTML = `
        <div class="item-title">${escapeHtml(t.title)}</div>
        <div class="item-details">Project: ${escapeHtml(t.project || 'Default Tasks')} | Assigned: ${person ? escapeHtml(person.name) : 'None'}${t.completed && t.completedDate ? ` | Done: ${escapeHtml(t.completedDate)}` : ''}</div>
      `;
      item.appendChild(leftInfo);

      if (isTaskReorderMode) {
        item.draggable = true;
        const controls = document.createElement('div');
        controls.className = 'reorder-controls';
        controls.innerHTML = `
          <button type="button" class="reorder-arrow-btn" title="Move Up" aria-label="Move Up">&uarr;</button>
          <button type="button" class="reorder-arrow-btn" title="Move Down" aria-label="Move Down">&darr;</button>
          <span class="drag-handle-pill" title="Drag to reorder">&#9776;</span>
        `;
        const [upBtn, downBtn] = controls.querySelectorAll('.reorder-arrow-btn');
        upBtn.addEventListener('click', (e) => { e.stopPropagation(); moveTaskOrder(t.id, -1); });
        downBtn.addEventListener('click', (e) => { e.stopPropagation(); moveTaskOrder(t.id, 1); });
        item.appendChild(controls);

        item.addEventListener('dragstart', (e) => {
          draggedTaskId = t.id;
          item.classList.add('dragging-item');
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
        });
        item.addEventListener('dragend', () => {
          item.classList.remove('dragging-item');
          groupBody.querySelectorAll('.list-item').forEach(el => el.classList.remove('drag-over-target'));
        });
        item.addEventListener('dragover', (e) => {
          e.preventDefault();
          item.classList.add('drag-over-target');
        });
        item.addEventListener('dragleave', () => {
          item.classList.remove('drag-over-target');
        });
        item.addEventListener('drop', async (e) => {
          e.preventDefault();
          item.classList.remove('drag-over-target');
          if (draggedTaskId !== null) {
            await reorderTasksByDrop(draggedTaskId, t.id);
          }
        });
      } else {
        item.addEventListener('click', async () => {
          await toggleTaskCompletionState(t.id);
        });
        addLongPressHandler(item, () => openActionModal('tasks', t));
      }

      groupBody.appendChild(item);
    });

    groupBox.appendChild(groupBody);
    tasksList.appendChild(groupBox);
  });
}

async function handleTaskSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('task-id').value;
  const projectSearchVal = document.getElementById('task-project-search')?.value.trim();
  const projectVal = document.getElementById('task-project')?.value || projectSearchVal || 'Default Tasks';
  const subTypeSearchVal = document.getElementById('task-subtype-search')?.value.trim();
  const subTypeVal = document.getElementById('task-subtype')?.value || subTypeSearchVal || 'General';

  if (projectVal && !customProjects.includes(projectVal)) {
    customProjects.push(projectVal);
  }
  if (subTypeVal && !customTaskSubTypes.includes(subTypeVal)) {
    customTaskSubTypes.push(subTypeVal);
    await setMeta('customTaskSubTypes', customTaskSubTypes);
  }

  const allTasks = await getAll('tasks');
  let existingCompleted = false;
  let existingCompletedDate = null;
  let sortOrder = allTasks.reduce((m, item) => Math.max(m, Number(item.sortOrder) || 0), 0) + 1;

  if (id) {
    const found = allTasks.find(t => t.id == parseInt(id, 10));
    if (found) {
      existingCompleted = Boolean(found.completed);
      existingCompletedDate = found.completedDate || null;
      if (found.sortOrder !== undefined) sortOrder = found.sortOrder;
    }
  }

  const task = {
    title: document.getElementById('task-title').value,
    assigned: document.getElementById('task-assigned').value,
    project: projectVal,
    subType: subTypeVal,
    completed: existingCompleted,
    completedDate: existingCompletedDate,
    sortOrder
  };
  if (id) task.id = parseInt(id, 10);

  await saveItem('tasks', task);
  expandedTaskSubType = subTypeVal;
  resetTaskForm();
  document.getElementById('task-modal')?.classList.add('hidden');
  renderTasks();
  renderHome();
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

async function addTaskSubTypePrompt(prefill = '') {
  const name = prompt('Enter new task sub type:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customTaskSubTypes.includes(clean)) {
      customTaskSubTypes.push(clean);
      await setMeta('customTaskSubTypes', customTaskSubTypes);
    }
    setDropdownValue('task-subtype-search', 'task-subtype', clean);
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
    const occDate = new Date(targetQuarterDate.getFullYear(), parseLocalDate(ev.date).getMonth(), parseLocalDate(ev.date).getDate());
    const occDateStr = toIsoDateStr(occDate);
    const isDone = isEventCompletedForDate(ev, occDate);

    const item = document.createElement('div');
    item.className = `list-item ${isDone ? 'completed' : ''}`;
    item.innerHTML = `
      <div>
        <div class="item-title">${escapeHtml(ev.type)} - ${ev.persons && ev.persons.length ? escapeHtml(ev.persons.join(', ')) : 'Event'}</div>
        <div class="item-details">Recurring Date: ${escapeHtml(ev.date)}</div>
      </div>
    `;
    item.addEventListener('click', () => toggleEventCompletion(ev.id, occDateStr));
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
  let existingCompletedDates = [];
  if (id) {
    const allEvs = await getAll('events');
    const found = allEvs.find(item => item.id == parseInt(id, 10));
    if (found && Array.isArray(found.completedDates)) {
      existingCompletedDates = [...found.completedDates];
    }
  }
  const eventObj = {
    persons: checkedPersons,
    type: eventTypeVal,
    date: document.getElementById('event-date').value,
    completedDates: existingCompletedDates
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

// --- REMINDERS TAB (Requirements 2, 3, 4) ---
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

  // Alert mode: when toggled on Today, mark completed on Today and re-anchor next cadence
  if (mode === 'alert' && occDate === todayStr) {
    const occs = getReminderOccurrenceDates(rem);
    const existingTodayIdx = occs.findIndex(o => o.date === todayStr);
    const isCurrentlyCompletedToday = existingTodayIdx !== -1 && Boolean(occs[existingTodayIdx].completed);

    const cycleDays = getReminderCycleDays(rem);
    const endStr = rem.endDate || DEFAULT_REMINDER_END_DATE;

    if (!isCurrentlyCompletedToday) {
      const pastOccs = occs.filter(o => o.date < todayStr).map(o => ({ ...o, completed: true }));
      pastOccs.push({ date: todayStr, completed: true });

      const repeatsEnabled = rem.repeats !== undefined ? Boolean(rem.repeats) : true;
      let futureOccs = [];
      if (repeatsEnabled) {
        const nextTarget = new Date(today.getFullYear(), today.getMonth(), today.getDate() + cycleDays);
        futureOccs = generateEveryNDaysOccurrences(toIsoDateStr(nextTarget), cycleDays, endStr);
      }
      rem.occurrences = [...pastOccs, ...futureOccs];
    } else {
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

  // Standard reminder, routine on Today, or specific instance date in Day View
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
    sortOrder: (Number(reminder.sortOrder) || 0) + 1,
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

  const upcomingUncompleted = occs.find(o => o.date >= todayStr && !o.completed);
  if (upcomingUncompleted) return parseLocalDate(upcomingUncompleted.date);

  const upcomingAny = occs.find(o => o.date >= todayStr);
  if (upcomingAny) return parseLocalDate(upcomingAny.date);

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

// --- ASPECT HIDE & REORDER HELPERS (Requirements 3 & 4) ---
async function hideAspect(aspectName) {
  if (!aspectName) return;
  if (!hiddenAspects.includes(aspectName)) {
    hiddenAspects.push(aspectName);
    await setMeta('hiddenAspects', hiddenAspects);
  }
  if (currentAspect === aspectName) {
    currentAspect = 'All';
  }
  if (expandedReminderAspect === aspectName) {
    expandedReminderAspect = null;
  }
  renderReminders();
}

async function unhideAspect(aspectName) {
  hiddenAspects = hiddenAspects.filter(a => a !== aspectName);
  await setMeta('hiddenAspects', hiddenAspects);
  renderReminders();
}

async function moveAspectOrder(aspectName, direction) {
  const visibleAspects = aspectOrder.filter(a => !hiddenAspects.includes(a));
  const idx = visibleAspects.indexOf(aspectName);
  if (idx === -1) return;
  const swapIdx = idx + direction;
  if (swapIdx < 0 || swapIdx >= visibleAspects.length) return;
  const targetName = visibleAspects[swapIdx];

  const fullIdxA = aspectOrder.indexOf(aspectName);
  const fullIdxB = aspectOrder.indexOf(targetName);
  if (fullIdxA !== -1 && fullIdxB !== -1) {
    const tmp = aspectOrder[fullIdxA];
    aspectOrder[fullIdxA] = aspectOrder[fullIdxB];
    aspectOrder[fullIdxB] = tmp;
    await setMeta('aspectOrder', aspectOrder);
  }
  renderReminders();
}

async function reorderAspectByDrop(draggedAspect, targetAspect) {
  if (!draggedAspect || !targetAspect || draggedAspect === targetAspect) return;
  const fromIdx = aspectOrder.indexOf(draggedAspect);
  const toIdx = aspectOrder.indexOf(targetAspect);
  if (fromIdx === -1 || toIdx === -1) return;
  const [moved] = aspectOrder.splice(fromIdx, 1);
  aspectOrder.splice(toIdx, 0, moved);
  await setMeta('aspectOrder', aspectOrder);
  renderReminders();
}

async function moveReminderOrderWithinAspect(aspectName, reminderId, direction) {
  const reminders = await getAll('reminders');
  const group = reminders
    .filter(r => (r.aspect || 'Daily') === aspectName)
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  const idx = group.findIndex(r => r.id == reminderId);
  if (idx === -1) return;
  const swapIdx = idx + direction;
  if (swapIdx < 0 || swapIdx >= group.length) return;
  const tmp = group[idx];
  group[idx] = group[swapIdx];
  group[swapIdx] = tmp;
  for (let i = 0; i < group.length; i++) {
    group[i].sortOrder = i + 1;
    await saveItem('reminders', group[i]);
  }
  renderReminders();
}

async function reorderRemindersInAspectByDrop(aspectName, draggedRemId, targetRemId) {
  if (String(draggedRemId) === String(targetRemId)) return;
  const reminders = await getAll('reminders');
  const group = reminders
    .filter(r => (r.aspect || 'Daily') === aspectName)
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  const fromIdx = group.findIndex(r => String(r.id) === String(draggedRemId));
  const toIdx = group.findIndex(r => String(r.id) === String(targetRemId));
  if (fromIdx === -1 || toIdx === -1) return;
  const [moved] = group.splice(fromIdx, 1);
  group.splice(toIdx, 0, moved);
  for (let i = 0; i < group.length; i++) {
    group[i].sortOrder = i + 1;
    await saveItem('reminders', group[i]);
  }
  renderReminders();
}

function toggleReminderAspectAccordion(aspectName) {
  expandedReminderAspect = expandedReminderAspect === aspectName ? null : aspectName;
  renderReminders();
}

async function renderReminders() {
  const reminders = await getAll('reminders');
  customAspects = [...new Set(['Daily', 'People', ...reminders.map(r => r.aspect).filter(Boolean), ...customAspects])];

  // Keep aspectOrder synchronized with customAspects
  customAspects.forEach(a => {
    if (!aspectOrder.includes(a)) aspectOrder.push(a);
  });
  aspectOrder = aspectOrder.filter(a => customAspects.includes(a));

  const visibleOrderedAspects = aspectOrder.filter(a => !hiddenAspects.includes(a));

  const reorderBtn = document.getElementById('toggle-reminder-reorder-btn');
  if (reorderBtn) {
    reorderBtn.classList.toggle('active-reorder', isReminderReorderMode);
    reorderBtn.textContent = isReminderReorderMode ? 'Done' : 'Reorder';
  }

  // Hidden aspects badge & drawer
  const hiddenBtn = document.getElementById('toggle-hidden-aspects-btn');
  const hiddenDrawer = document.getElementById('hidden-aspects-drawer');
  if (hiddenBtn && hiddenDrawer) {
    if (hiddenAspects.length > 0) {
      hiddenBtn.classList.remove('hidden');
      hiddenBtn.textContent = `Hidden (${hiddenAspects.length})`;
      hiddenDrawer.innerHTML = `
        <div class="hidden-aspects-drawer-title">Hidden Aspects (tap to unhide)</div>
        <div class="hidden-aspects-list">
          ${hiddenAspects.map(ha => `
            <button type="button" class="hidden-aspect-pill" onclick="unhideAspect('${escapeJsArg(ha)}')">
              <span>${escapeHtml(ha)}</span>
              <span style="color:var(--mint-dark); font-weight:700;">+ Show</span>
            </button>
          `).join('')}
        </div>
      `;
    } else {
      hiddenBtn.classList.add('hidden');
      hiddenDrawer.classList.add('hidden');
      hiddenDrawer.innerHTML = '';
    }
  }

  if (currentAspect !== 'All' && hiddenAspects.includes(currentAspect)) {
    currentAspect = 'All';
  }

  const chipsContainer = document.getElementById('aspect-chips');
  chipsContainer.innerHTML = ['All', ...visibleOrderedAspects].map(a => `
    <div class="chip ${currentAspect === a ? 'active' : ''}" onclick="selectAspect('${escapeJsArg(a)}')">${escapeHtml(a)}</div>
  `).join('');

  const curAspectVal = document.getElementById('reminder-aspect')?.value;
  if (!curAspectVal || !customAspects.includes(curAspectVal)) {
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', visibleOrderedAspects[0] || customAspects[0] || 'Daily');
  }

  const remindersList = document.getElementById('reminders-list');
  remindersList.innerHTML = '';

  const aspectsToRender = currentAspect === 'All'
    ? visibleOrderedAspects
    : [currentAspect];

  let draggedAspectName = null;

  aspectsToRender.forEach(aspectName => {
    const groupReminders = reminders
      .filter(r => (r.aspect || 'Daily') === aspectName)
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
    const isExpanded = expandedReminderAspect === aspectName;

    const groupBox = document.createElement('div');
    groupBox.className = 'aspect-group';
    groupBox.dataset.aspectName = aspectName;

    const groupHeader = document.createElement('div');
    groupHeader.className = 'aspect-group-header';

    const titleSpan = document.createElement('span');
    titleSpan.textContent = `${aspectName} (${groupReminders.length})`;
    groupHeader.appendChild(titleSpan);

    if (isReminderReorderMode && !isExpanded) {
      // Requirement 4: Reorder collapsed aspect headers
      groupBox.draggable = true;
      const headerControls = document.createElement('div');
      headerControls.className = 'reorder-controls';
      headerControls.innerHTML = `
        <button type="button" class="reorder-arrow-btn" title="Move Aspect Up" aria-label="Move Aspect Up">&uarr;</button>
        <button type="button" class="reorder-arrow-btn" title="Move Aspect Down" aria-label="Move Aspect Down">&darr;</button>
        <span class="drag-handle-pill" title="Drag to reorder">&#9776;</span>
      `;
      const [upBtn, downBtn] = headerControls.querySelectorAll('.reorder-arrow-btn');
      upBtn.addEventListener('click', (e) => { e.stopPropagation(); moveAspectOrder(aspectName, -1); });
      downBtn.addEventListener('click', (e) => { e.stopPropagation(); moveAspectOrder(aspectName, 1); });
      groupHeader.appendChild(headerControls);

      groupBox.addEventListener('dragstart', (e) => {
        if (e.target !== groupBox) return;
        draggedAspectName = aspectName;
        groupBox.classList.add('dragging-item');
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      });
      groupBox.addEventListener('dragend', () => {
        groupBox.classList.remove('dragging-item');
        remindersList.querySelectorAll('.aspect-group').forEach(el => el.classList.remove('drag-over-target'));
      });
      groupBox.addEventListener('dragover', (e) => {
        if (!draggedAspectName) return;
        e.preventDefault();
        groupBox.classList.add('drag-over-target');
      });
      groupBox.addEventListener('dragleave', () => {
        groupBox.classList.remove('drag-over-target');
      });
      groupBox.addEventListener('drop', async (e) => {
        if (!draggedAspectName) return;
        e.preventDefault();
        groupBox.classList.remove('drag-over-target');
        await reorderAspectByDrop(draggedAspectName, aspectName);
        draggedAspectName = null;
      });
    } else {
      const chevronSpan = document.createElement('span');
      chevronSpan.textContent = isExpanded ? '▾' : '▸';
      groupHeader.appendChild(chevronSpan);
    }

    groupHeader.addEventListener('click', () => toggleReminderAspectAccordion(aspectName));
    // Requirement 3 & 4: Long press on aspect header opens options to Hide Aspect or Reorder
    addLongPressHandler(groupHeader, () => openActionModal('aspectHeader', { aspectName }));
    groupBox.appendChild(groupHeader);

    const groupBody = document.createElement('div');
    groupBody.className = `aspect-group-body ${isExpanded ? '' : 'hidden'}`;

    if (!groupReminders.length) {
      groupBody.innerHTML = `<div class="text-muted" style="font-size:13px;">No reminders in ${escapeHtml(aspectName)}.</div>`;
    } else {
      let draggedRemId = null;
      groupReminders.forEach(r => {
        const scorePct = getReminderCompletionScoreThroughYesterday(r);
        const mode = getReminderMode(r);
        const modeBadge = mode === 'routine'
          ? '<span class="routine-badge">Routine</span>'
          : (mode === 'alert' ? '<span class="alert-badge">Alert</span>' : '');
        const row = document.createElement('div');
        row.className = 'list-item reminder-list-row';
        row.dataset.reminderId = String(r.id);

        const titleDiv = document.createElement('div');
        titleDiv.className = 'item-title';
        titleDiv.innerHTML = `${escapeHtml(r.title)}${modeBadge}`;
        row.appendChild(titleDiv);

        if (isReminderReorderMode) {
          // Requirement 4: Reorder individual reminders inside the aspect tab
          row.draggable = true;
          const remControls = document.createElement('div');
          remControls.className = 'reorder-controls';
          remControls.innerHTML = `
            <button type="button" class="reorder-arrow-btn" title="Move Up" aria-label="Move Up">&uarr;</button>
            <button type="button" class="reorder-arrow-btn" title="Move Down" aria-label="Move Down">&darr;</button>
            <span class="drag-handle-pill" title="Drag to reorder">&#9776;</span>
          `;
          const [upBtn, downBtn] = remControls.querySelectorAll('.reorder-arrow-btn');
          upBtn.addEventListener('click', (e) => { e.stopPropagation(); moveReminderOrderWithinAspect(aspectName, r.id, -1); });
          downBtn.addEventListener('click', (e) => { e.stopPropagation(); moveReminderOrderWithinAspect(aspectName, r.id, 1); });
          row.appendChild(remControls);

          row.addEventListener('dragstart', (e) => {
            e.stopPropagation();
            draggedRemId = r.id;
            row.classList.add('dragging-item');
            if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
          });
          row.addEventListener('dragend', () => {
            row.classList.remove('dragging-item');
            groupBody.querySelectorAll('.reminder-list-row').forEach(el => el.classList.remove('drag-over-target'));
          });
          row.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.stopPropagation();
            row.classList.add('drag-over-target');
          });
          row.addEventListener('dragleave', () => {
            row.classList.remove('drag-over-target');
          });
          row.addEventListener('drop', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            row.classList.remove('drag-over-target');
            if (draggedRemId !== null) {
              await reorderRemindersInAspectByDrop(aspectName, draggedRemId, r.id);
              draggedRemId = null;
            }
          });
        } else {
          const scoreSpan = document.createElement('span');
          scoreSpan.className = 'reminder-completion-score';
          scoreSpan.textContent = `${scorePct}%`;
          row.appendChild(scoreSpan);

          row.addEventListener('click', () => openReminderHabitCalendar(r.id));
          addLongPressHandler(row, () => openActionModal('reminders', r));
        }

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
    if (!aspectOrder.includes(clean)) aspectOrder.push(clean);
    hiddenAspects = hiddenAspects.filter(a => a !== clean);
    setMeta('hiddenAspects', hiddenAspects);
    setMeta('aspectOrder', aspectOrder);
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
  if (aspectVal && !aspectOrder.includes(aspectVal)) {
    aspectOrder.push(aspectVal);
    await setMeta('aspectOrder', aspectOrder);
  }

  const existingAll = await getAll('reminders');
  let existingOccurrences = [];
  let linkedPersonId = undefined;
  let sortOrder = existingAll.reduce((m, r) => Math.max(m, Number(r.sortOrder) || 0), 0) + 1;

  if (id) {
    const found = existingAll.find(item => item.id == parseInt(id, 10));
    if (found) {
      if (Array.isArray(found.occurrences)) existingOccurrences = found.occurrences;
      if (found.linkedPersonId !== undefined) linkedPersonId = found.linkedPersonId;
      if (found.sortOrder !== undefined) sortOrder = found.sortOrder;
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
    sortOrder,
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
        resolvedRelLabel = getInverseRelationshipLabel(incRel.relName);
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
        ${personTasks.length ? personTasks.map(t => `<p>• ${escapeHtml(t.title)} [${escapeHtml(t.subType || 'General')}]</p>`).join('') : '<p class="text-muted">None</p>'}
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
        relName: getInverseRelationshipLabel(match.relName)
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
      ${personTasks.length ? personTasks.map(t => `<p>• ${escapeHtml(t.title)} [${escapeHtml(t.subType || 'General')}]</p>`).join('') : '<p class="text-muted">None</p>'}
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
        relName: getInverseRelationshipLabel(incoming.relName)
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

// --- LONG PRESS & EDIT / DELETE / HIDE / SORT ---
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
    dayLogs: 'Manage Log Entry',
    aspectHeader: `Aspect: ${item.aspectName}`
  };
  document.getElementById('action-modal-title').textContent =
    titleMap[storeName] || `Manage ${storeName.slice(0, -1)}`;

  const isAspect = storeName === 'aspectHeader';
  const isSortCapable = storeName === 'tasks' || storeName === 'reminders' || isAspect;

  document.getElementById('action-create-event-btn')?.classList.toggle('hidden', storeName !== 'people');
  document.getElementById('action-hide-aspect-btn')?.classList.toggle('hidden', !isAspect);
  document.getElementById('action-sort-mode-btn')?.classList.toggle('hidden', !isSortCapable);
  document.getElementById('action-edit-btn')?.classList.toggle('hidden', isAspect);
  document.getElementById('action-duplicate-btn')?.classList.toggle('hidden', storeName !== 'reminders');
  document.getElementById('action-delete-btn')?.classList.toggle('hidden', isAspect);
  document.getElementById('action-modal').classList.remove('hidden');
}

async function handleLongPressHideAspect() {
  if (!selectedLongPressItem || selectedLongPressItem.storeName !== 'aspectHeader') return;
  const { aspectName } = selectedLongPressItem.item;
  document.getElementById('action-modal').classList.add('hidden');
  selectedLongPressItem = null;
  await hideAspect(aspectName);
}

function handleLongPressSortMode() {
  if (!selectedLongPressItem) return;
  const { storeName } = selectedLongPressItem;
  document.getElementById('action-modal').classList.add('hidden');
  selectedLongPressItem = null;
  if (storeName === 'tasks') {
    isTaskReorderMode = !isTaskReorderMode;
    renderTasks();
  } else if (storeName === 'reminders' || storeName === 'aspectHeader') {
    isReminderReorderMode = !isReminderReorderMode;
    renderReminders();
  }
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
    const subType = item.subType || 'General';
    if (!customTaskSubTypes.includes(subType)) customTaskSubTypes.push(subType);
    setDropdownValue('task-subtype-search', 'task-subtype', subType);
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

    const aspectVal = item.aspect || 'Daily';
    if (!customAspects.includes(aspectVal)) customAspects.push(aspectVal);
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', aspectVal);
    document.querySelectorAll('.day-chip').forEach(chip => {
      chip.classList.toggle('selected', Array.isArray(item.days) && item.days.includes(parseInt(chip.dataset.day, 10)));
    });
    document.getElementById('reminder-modal')?.classList.remove('hidden');
  } else if (storeName === 'people') {
    const [people, tasks, events, reminders] = await Promise.all([
      getAll('people'), getAll('tasks'), getAll('events'), getAll('reminders')
    ]);
    const freshPerson = people.find(p => p.id == item.id) || item;
    isPersonDetailEditing = true;
    personEditDraft = {
      name: freshPerson.name || '',
      type: freshPerson.type || 'General',
      photo: freshPerson.photo || null,
      reminderEnabled: Boolean(freshPerson.reminderEnabled),
      reminderDays: freshPerson.reminderDays || 30,
      phones: Array.isArray(freshPerson.phones) ? [...freshPerson.phones] : [],
      emails: Array.isArray(freshPerson.emails) ? [...freshPerson.emails] : [],
      relationships: Array.isArray(freshPerson.relationships) ? freshPerson.relationships.map(r => ({ ...r })) : [],
      notesList: normalizePersonNotes(freshPerson)
    };
    showPersonDetails(freshPerson, people, tasks, events, reminders);
  }
}

// --- SEARCHABLE PEOPLE DROPDOWNS ---
function setupTaskPersonSearch() {
  const searchInput = document.getElementById('task-assigned-search');
  const hiddenInput = document.getElementById('task-assigned');
  const resultsDiv = document.getElementById('task-assigned-results');
  if (!searchInput || !hiddenInput || !resultsDiv) return;

  searchInput.addEventListener('input', () => {
    const query = searchInput.value.toLowerCase().trim();
    const people = window.cachedPeople || [];
    if (!query) {
      hiddenInput.value = '';
      resultsDiv.classList.add('hidden');
      return;
    }
    const filtered = people.filter(p => p.name.toLowerCase().includes(query) || (p.code && p.code.toLowerCase().includes(query)));
    resultsDiv.innerHTML = filtered.length === 0
      ? '<div class="search-result-item text-muted">No matching person</div>'
      : filtered.map(p => `<div class="search-result-item" data-id="${p.id}" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} (${escapeHtml(p.code)})</div>`).join('');

    resultsDiv.querySelectorAll('.search-result-item[data-id]').forEach(el => {
      el.addEventListener('click', () => {
        hiddenInput.value = el.dataset.id;
        searchInput.value = el.dataset.name;
        resultsDiv.classList.add('hidden');
      });
    });
    resultsDiv.classList.remove('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#task-assigned-search') && !e.target.closest('#task-assigned-results')) {
      resultsDiv.classList.add('hidden');
    }
  });
}

function setupEventPersonSearch() {
  const searchInput = document.getElementById('event-person-search');
  const resultsDiv = document.getElementById('event-person-results');
  if (!searchInput || !resultsDiv) return;

  searchInput.addEventListener('input', () => {
    const query = searchInput.value.toLowerCase().trim();
    const people = window.cachedPeople || [];
    if (!query) {
      resultsDiv.classList.add('hidden');
      return;
    }
    const filtered = people.filter(p =>
      !selectedEventPersons.includes(p.name) &&
      (p.name.toLowerCase().includes(query) || (p.code && p.code.toLowerCase().includes(query)))
    );
    resultsDiv.innerHTML = filtered.length === 0
      ? '<div class="search-result-item text-muted">No matching person</div>'
      : filtered.map(p => `<div class="search-result-item" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} (${escapeHtml(p.code)})</div>`).join('');

    resultsDiv.querySelectorAll('.search-result-item[data-name]').forEach(el => {
      el.addEventListener('click', () => {
        const personName = el.dataset.name;
        if (!selectedEventPersons.includes(personName)) {
          selectedEventPersons.push(personName);
          renderEventPersonTags();
        }
        searchInput.value = '';
        resultsDiv.classList.add('hidden');
      });
    });
    resultsDiv.classList.remove('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.searchable-multi-select')) {
      resultsDiv.classList.add('hidden');
    }
  });
}

function renderEventPersonTags() {
  const container = document.getElementById('event-selected-tags');
  if (!container) return;
  container.innerHTML = selectedEventPersons.map(name => `
    <span class="tag-chip">${escapeHtml(name)} <span class="remove-tag" onclick="removeEventPersonTag('${escapeJsArg(name)}')">&times;</span></span>
  `).join('');
}

function removeEventPersonTag(name) {
  selectedEventPersons = selectedEventPersons.filter(n => n !== name);
  renderEventPersonTags();
}

// --- DAY DETAILS MODAL & SWIPE-TO-CLOSE ---
function setupSwipeToCloseModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  const content = modal.querySelector('.swipeable-modal-content');
  if (!content) return;

  let startY = 0;
  let currentY = 0;
  let isDragging = false;

  content.addEventListener('touchstart', (e) => {
    if (content.scrollTop <= 0 && e.touches.length === 1) {
      startY = e.touches[0].clientY;
      currentY = startY;
      isDragging = true;
      content.classList.add('dragging');
    }
  }, { passive: true });

  content.addEventListener('touchmove', (e) => {
    if (!isDragging) return;
    currentY = e.touches[0].clientY;
    const deltaY = currentY - startY;
    if (deltaY > 0 && content.scrollTop <= 0) {
      content.style.transform = `translateY(${deltaY}px)`;
      content.style.opacity = `${Math.max(0.35, 1 - deltaY / 320)}`;
    }
  }, { passive: true });

  content.addEventListener('touchend', () => {
    if (!isDragging) return;
    isDragging = false;
    content.classList.remove('dragging');
    const deltaY = currentY - startY;
    if (deltaY > 110) {
      modal.classList.add('hidden');
    }
    content.style.transform = '';
    content.style.opacity = '';
  });
}

async function stepDayDetailsModal(deltaDays) {
  const baseDate = activeDayModalDateStr ? parseLocalDate(activeDayModalDateStr) : getTodayLocal();
  const nextDate = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + deltaDays);
  const nextDateStr = toIsoDateStr(nextDate);
  const dayName = getDayNameFromDate(nextDate);
  await showDayDetails(dayName, nextDateStr, null, null, null, nextDate);
}

async function showDayDetails(dayName, dateStr, tasks, events, reminders, dateObj) {
  activeDayModalDateStr = dateStr;
  editingLogContext = null;
  const localDate = dateObj ? parseLocalDate(dateObj) : parseLocalDate(dateStr);
  const regKey = getRegularCalendarKey(localDate);
  const secKey = getSecondaryCalendarKey(localDate);

  const [allTasks, allEvents, allReminders] = await Promise.all([
    tasks ? Promise.resolve(tasks) : getAll('tasks'),
    events ? Promise.resolve(events) : getAll('events'),
    reminders ? Promise.resolve(reminders) : getAll('reminders')
  ]);

  // Requirement 6: Show tasks completed on this specific day under the day in day view
  const dayCompletedTasks = allTasks.filter(t => isTaskCompletedOnDate(t, dateStr));
  // Requirement 1: Show events (including completed events on their day)
  const dayEvents = allEvents.filter(ev => isEventOnDate(ev, localDate));

  // Requirement 5: In day view in home tab for reminders, for any day the instance deadline is there
  // ONLY show on that day and let me mark complete
  const dayReminderEntries = [];
  allReminders.forEach(r => {
    const mode = getReminderMode(r);
    const occs = getReminderOccurrencesOnDate(r, localDate);
    occs.forEach(occ => {
      dayReminderEntries.push({ reminder: r, occ, mode });
    });
  });

  document.getElementById('day-modal-date-left').textContent = regKey;
  document.getElementById('day-modal-day-center').textContent = dayName;
  document.getElementById('day-modal-sec-right').textContent = secKey;

  const dayToggle = document.getElementById('day-view-reminders-toggle');
  if (dayToggle) dayToggle.checked = dayViewShowReminders;
  const modeLbl = document.getElementById('day-view-mode-label');
  if (modeLbl) modeLbl.textContent = dayViewShowReminders ? 'Reminders' : 'Tasks & Events';

  const body = document.getElementById('day-modal-body');
  body.innerHTML = '';

  const topEditContainer = document.createElement('div');
  topEditContainer.id = 'day-log-top-edit-container';
  body.appendChild(topEditContainer);

  if (dayViewShowReminders) {
    const remSection = document.createElement('div');
    const h4 = document.createElement('h4');
    h4.textContent = 'Reminders Due on This Day';
    h4.style.marginBottom = '8px';
    remSection.appendChild(h4);

    if (!dayReminderEntries.length) {
      const p = document.createElement('p');
      p.className = 'text-muted';
      p.textContent = 'No reminders due on this day.';
      remSection.appendChild(p);
    } else {
      const list = document.createElement('div');
      list.style.display = 'flex';
      list.style.flexDirection = 'column';
      list.style.gap = '6px';

      dayReminderEntries.forEach(entry => {
        const r = entry.reminder;
        const occ = entry.occ;
        const rMode = entry.mode;
        const row = document.createElement('div');
        row.className = `occurrence-item ${occ.completed ? 'completed' : ''}`;

        const left = document.createElement('label');
        left.className = 'occurrence-left';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(occ.completed);
        cb.addEventListener('change', () => toggleReminderOccurrenceCompletion(r.id, occ.date));

        const span = document.createElement('span');
        span.className = 'occurrence-label';
        const badgeHtml = rMode === 'routine'
          ? '<span class="routine-badge">Routine</span>'
          : (rMode === 'alert' ? '<span class="alert-badge">Alert</span>' : '');
        span.innerHTML = `${escapeHtml(r.title)} (${escapeHtml(r.aspect || 'Daily')}) ${badgeHtml}`;

        left.appendChild(cb);
        left.appendChild(span);
        row.appendChild(left);
        list.appendChild(row);
      });

      remSection.appendChild(list);
    }
    body.appendChild(remSection);
  } else {
    const teSection = document.createElement('div');

    // Completed Tasks on this day
    const h4Tasks = document.createElement('h4');
    h4Tasks.textContent = 'Completed Tasks';
    h4Tasks.style.marginBottom = '8px';
    teSection.appendChild(h4Tasks);

    if (!dayCompletedTasks.length) {
      const p = document.createElement('p');
      p.className = 'text-muted';
      p.textContent = 'No tasks completed on this day.';
      teSection.appendChild(p);
    } else {
      dayCompletedTasks.forEach(t => {
        const tDiv = document.createElement('div');
        tDiv.className = 'day-task-clickable completed';
        tDiv.textContent = `✓ ${t.title} [${t.subType || 'General'}]`;
        tDiv.title = 'Tap to mark incomplete';
        tDiv.addEventListener('click', async () => {
          await toggleTaskCompletionState(t.id, dateStr);
        });
        teSection.appendChild(tDiv);
      });
    }

    // Events on this day (including completed events shown in day view)
    const h4Events = document.createElement('h4');
    h4Events.textContent = 'Events';
    h4Events.style.marginTop = '12px';
    h4Events.style.marginBottom = '8px';
    teSection.appendChild(h4Events);

    if (!dayEvents.length) {
      const p = document.createElement('p');
      p.className = 'text-muted';
      p.textContent = 'None';
      teSection.appendChild(p);
    } else {
      dayEvents.forEach(ev => {
        const isDone = isEventCompletedForDate(ev, localDate);
        const evRow = document.createElement('div');
        evRow.className = `occurrence-item ${isDone ? 'completed' : ''}`;
        evRow.style.marginBottom = '6px';
        evRow.innerHTML = `
          <label class="occurrence-left">
            <input type="checkbox" ${isDone ? 'checked' : ''}>
            <span class="occurrence-label">${escapeHtml(ev.type)}: ${escapeHtml(ev.persons ? ev.persons.join(', ') : '')}</span>
          </label>
        `;
        evRow.querySelector('input')?.addEventListener('change', () => {
          toggleEventCompletion(ev.id, dateStr);
        });
        teSection.appendChild(evRow);
      });
    }

    body.appendChild(teSection);
  }

  const logRecord = await getDayLog(dateStr);
  const logEntries = normalizeDayLogEntries(logRecord);
  const logSection = document.createElement('div');
  logSection.className = 'day-log-box';
  logSection.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <h4>Day Log</h4>
      <button type="button" class="btn-sm" id="add-day-log-btn">+ Log</button>
    </div>
    <div id="day-log-entries-list"></div>
    <div id="day-log-editor-container"></div>
  `;
  body.appendChild(logSection);

  renderDayLogEntriesList(dateStr, logEntries);

  document.getElementById('add-day-log-btn').addEventListener('click', () => {
    openNewDayLogInput('', null, dateStr, '');
  });

  document.getElementById('day-details-modal').classList.remove('hidden');
}

// --- DAY LOGS & @MENTION PEOPLE SYNC ---
function getDayLog(dateStr) {
  return new Promise((resolve) => {
    if (!db || !db.objectStoreNames.contains('dayLogs')) return resolve(null);
    const tx = db.transaction('dayLogs', 'readonly');
    const req = tx.objectStore('dayLogs').get(dateStr);
    req.onsuccess = () => resolve(req.result || null);
  });
}

function putDayLogRecord(record) {
  return new Promise((resolve) => {
    if (!db || !db.objectStoreNames.contains('dayLogs')) return resolve();
    const tx = db.transaction('dayLogs', 'readwrite');
    const req = tx.objectStore('dayLogs').put(record);
    req.onsuccess = () => resolve();
  });
}

function normalizeDayLogEntries(record) {
  if (!record) return [];
  if (Array.isArray(record.entries)) {
    return record.entries.map(e => ({
      id: e.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text: e.text || '',
      label: e.label || 'General',
      createdAt: e.createdAt || record.updatedAt || Date.now(),
      updatedAt: e.updatedAt || record.updatedAt || Date.now()
    }));
  }
  if (record.text && record.text.trim()) {
    return [{
      id: 'legacy-entry-1',
      text: record.text.trim(),
      label: record.label || 'General',
      createdAt: record.updatedAt || Date.now(),
      updatedAt: record.updatedAt || Date.now()
    }];
  }
  return [];
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractMentionedPeopleFromText(text, peopleList) {
  if (!text || !Array.isArray(peopleList) || !peopleList.length) return [];
  const lower = text.toLowerCase();
  const matched = [];
  const seen = new Set();

  const sortedPeople = [...peopleList]
    .filter(p => p && p.name && p.name.trim())
    .sort((a, b) => b.name.trim().length - a.name.trim().length);

  for (const p of sortedPeople) {
    const cleanName = p.name.trim();
    const needle = `@${cleanName.toLowerCase()}`;
    if (lower.includes(needle) && !seen.has(p.id)) {
      seen.add(p.id);
      matched.push(p);
    }
  }
  return matched;
}

function formatLogTextWithMentionsHtml(text, peopleList) {
  const raw = String(text || '');
  const people = Array.isArray(peopleList) ? peopleList : [];
  if (!people.length || !raw.includes('@')) return escapeHtml(raw);

  const sortedPeople = [...people]
    .filter(p => p && p.name && p.name.trim())
    .sort((a, b) => b.name.trim().length - a.name.trim().length);

  const patterns = sortedPeople.map(p => `@${escapeRegExp(p.name.trim())}`);
  if (!patterns.length) return escapeHtml(raw);

  const regex = new RegExp(`(${patterns.join('|')})`, 'gi');
  const parts = raw.split(regex);
  return parts.map((part, idx) => {
    if (idx % 2 === 1 && part.startsWith('@')) {
      return `<span class="mention-tag-pill">${escapeHtml(part)}</span>`;
    }
    return escapeHtml(part);
  }).join('');
}

function attachAtMentionAutocomplete(textareaEl, dropdownEl) {
  if (!textareaEl || !dropdownEl || textareaEl.dataset.mentionBound === '1') return;
  textareaEl.dataset.mentionBound = '1';

  const closeDropdown = () => dropdownEl.classList.add('hidden');

  const updateDropdown = async () => {
    const pos = textareaEl.selectionStart || 0;
    const beforeCursor = textareaEl.value.slice(0, pos);
    const atIndex = beforeCursor.lastIndexOf('@');
    if (atIndex === -1) {
      closeDropdown();
      return;
    }
    if (atIndex > 0 && !/\s/.test(beforeCursor[atIndex - 1])) {
      closeDropdown();
      return;
    }
    const query = beforeCursor.slice(atIndex + 1);
    if (query.includes('\n') || query.length > 40) {
      closeDropdown();
      return;
    }

    const people = window.cachedPeople || await getAll('people');
    window.cachedPeople = people;
    const qLower = query.toLowerCase();
    const matches = people.filter(p =>
      (p.name || '').toLowerCase().includes(qLower) ||
      (p.code || '').toLowerCase().includes(qLower)
    );

    if (!matches.length) {
      closeDropdown();
      return;
    }

    dropdownEl.innerHTML = matches.map(p => `
      <div class="mention-item" data-person-name="${escapeHtml(p.name)}">
        <span><strong>@${escapeHtml(p.name)}</strong></span>
        <span class="text-muted" style="font-size:11px;">${escapeHtml(p.code || '')}</span>
      </div>
    `).join('');

    dropdownEl.querySelectorAll('.mention-item').forEach(item => {
      item.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        const name = item.dataset.personName;
        const afterCursor = textareaEl.value.slice(pos);
        const prefix = textareaEl.value.slice(0, atIndex);
        const inserted = `@${name} `;
        textareaEl.value = prefix + inserted + afterCursor;
        const newPos = (prefix + inserted).length;
        textareaEl.focus();
        textareaEl.setSelectionRange(newPos, newPos);
        closeDropdown();
      });
    });

    dropdownEl.classList.remove('hidden');
  };

  textareaEl.addEventListener('input', updateDropdown);
  textareaEl.addEventListener('click', updateDropdown);
  textareaEl.addEventListener('blur', () => {
    setTimeout(closeDropdown, 160);
  });
}

async function syncTaggedPeopleNotesFromLog(dateStr, text) {
  const people = await getAll('people');
  window.cachedPeople = people;
  const mentioned = extractMentionedPeopleFromText(text, people);
  if (!mentioned.length) return;

  const formattedNote = `[${dateStr}] ${text.trim()}`;
  for (const person of mentioned) {
    const notesList = normalizePersonNotes(person);
    const alreadyExists = notesList.some(n => n.text.trim() === formattedNote);
    if (!alreadyExists) {
      notesList.push({
        id: `log-${dateStr}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        text: formattedNote,
        createdAt: Date.now()
      });
      person.notesList = notesList;
      person.notes = notesList.map(n => n.text).join('\n');
      await saveItem('people', person);
    }
  }
}

function renderDayLogEntriesList(dateStr, entries) {
  const listEl = document.getElementById('day-log-entries-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (!entries.length) {
    listEl.innerHTML = '<p class="text-muted" style="font-size:13px;">No logs recorded for this day.</p>';
    return;
  }

  const people = window.cachedPeople || [];

  entries.forEach(entry => {
    const row = document.createElement('div');
    row.className = 'day-log-entry';
    const timeLabel = new Date(entry.updatedAt || entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const formattedHtml = formatLogTextWithMentionsHtml(entry.text, people);
    row.innerHTML = `
      <div class="day-log-entry-header">
        <span class="journal-label-badge">${escapeHtml(entry.label || 'General')}</span>
        <span class="text-muted" style="font-size:11px;">${timeLabel}</span>
      </div>
      <div style="white-space:pre-wrap; user-select:text;">${formattedHtml}</div>
    `;
    addLongPressHandler(row, () => openActionModal('dayLogs', {
      id: entry.id,
      date: dateStr,
      text: entry.text,
      label: entry.label || 'General'
    }));
    listEl.appendChild(row);
  });
}

function openNewDayLogInput(initialText = '', entryId = null, targetDateStr = null, initialLabel = '') {
  const dateStr = targetDateStr || activeDayModalDateStr || toIsoDateStr(getTodayLocal());
  const topContainer = document.getElementById('day-log-top-edit-container');
  const bottomContainer = document.getElementById('day-log-editor-container');

  if (entryId && topContainer) {
    if (bottomContainer) bottomContainer.innerHTML = '';
    const people = window.cachedPeople || [];
    const lockedPeople = extractMentionedPeopleFromText(initialText, people);
    const lockedMentionsHtml = lockedPeople.length
      ? `<div class="journal-locked-mentions-bar">
           <span>Tagged (locked):</span>
           ${lockedPeople.map(p => `<span class="mention-tag-pill">@${escapeHtml(p.name)}</span>`).join('')}
         </div>`
      : '';

    topContainer.innerHTML = `
      <div class="day-log-top-edit-box">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <strong style="font-size:13px;">Edit Day Log</strong>
          <span class="badge-mint">Editing</span>
        </div>
        <input type="text" id="day-log-label-input" value="${escapeHtml(initialLabel)}" placeholder="Label (e.g., General, Health, Work)..." style="margin-bottom:6px;">
        ${lockedMentionsHtml}
        <div class="mention-textarea-wrap" style="margin-top:6px;">
          <textarea id="day-log-textarea" class="day-log-textarea" placeholder="Write log for this day... (type @ to tag someone)">${escapeHtml(initialText)}</textarea>
          <div id="day-log-mention-dropdown" class="mention-dropdown hidden"></div>
        </div>
        <div class="day-log-actions">
          <button type="button" class="btn btn-mint btn-sm" id="save-day-log-btn">Save Changes</button>
          <button type="button" class="btn btn-secondary btn-sm" id="cancel-day-log-btn">Cancel</button>
        </div>
      </div>
    `;
    const bodyEl = document.getElementById('day-details-modal')?.querySelector('.modal-content');
    if (bodyEl) bodyEl.scrollTop = 0;
  } else if (bottomContainer) {
    if (topContainer) topContainer.innerHTML = '';
    bottomContainer.innerHTML = `
      <input type="text" id="day-log-label-input" value="${escapeHtml(initialLabel)}" placeholder="Label (e.g., General, Health, Work)..." style="margin-top:6px;">
      <div class="mention-textarea-wrap">
        <textarea id="day-log-textarea" class="day-log-textarea" placeholder="Write log for this day... (type @ to tag someone)">${escapeHtml(initialText)}</textarea>
        <div id="day-log-mention-dropdown" class="mention-dropdown hidden"></div>
      </div>
      <div class="day-log-actions">
        <button type="button" class="btn btn-mint btn-sm" id="save-day-log-btn">Save Log</button>
        <button type="button" class="btn btn-secondary btn-sm" id="cancel-day-log-btn">Cancel</button>
      </div>
    `;
  }

  editingLogContext = { dateStr, entryId, originalText: initialText };
  const ta = document.getElementById('day-log-textarea');
  const dd = document.getElementById('day-log-mention-dropdown');
  attachAtMentionAutocomplete(ta, dd);
  if (ta) ta.focus();

  document.getElementById('cancel-day-log-btn')?.addEventListener('click', () => {
    if (topContainer) topContainer.innerHTML = '';
    if (bottomContainer) bottomContainer.innerHTML = '';
    editingLogContext = null;
  });

  document.getElementById('save-day-log-btn')?.addEventListener('click', async () => {
    const labelVal = (document.getElementById('day-log-label-input')?.value || '').trim() || 'General';
    let textVal = (document.getElementById('day-log-textarea')?.value || '').trim();
    if (!textVal) return;

    if (entryId) {
      const people = window.cachedPeople || await getAll('people');
      const originallyTagged = extractMentionedPeopleFromText(initialText, people);
      for (const person of originallyTagged) {
        const tagToken = `@${person.name.trim()}`;
        if (!textVal.toLowerCase().includes(tagToken.toLowerCase())) {
          textVal = `${textVal} ${tagToken}`.trim();
        }
      }
    }

    const existing = await getDayLog(dateStr);
    const entries = normalizeDayLogEntries(existing);
    if (entryId) {
      const idx = entries.findIndex(e => e.id === entryId);
      if (idx !== -1) {
        entries[idx].text = textVal;
        entries[idx].label = labelVal;
        entries[idx].updatedAt = Date.now();
      } else {
        entries.push({ id: entryId, text: textVal, label: labelVal, createdAt: Date.now(), updatedAt: Date.now() });
      }
    } else {
      entries.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text: textVal,
        label: labelVal,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
    }

    const secDateKey = getSecondaryCalendarKey(parseLocalDate(dateStr));
    await putDayLogRecord({ date: dateStr, secDateKey, entries });
    await syncTaggedPeopleNotesFromLog(dateStr, textVal);

    if (topContainer) topContainer.innerHTML = '';
    if (bottomContainer) bottomContainer.innerHTML = '';
    editingLogContext = null;
    renderDayLogEntriesList(dateStr, entries);
    renderPeople();
    renderJournal();
  });
}

// --- JOURNAL TAB ---
function openInlineJournalEntryEditor(cardEl, item) {
  if (!cardEl || !item) return;
  const people = window.cachedPeople || [];
  const lockedPeople = extractMentionedPeopleFromText(item.text, people);
  const lockedMentionsHtml = lockedPeople.length
    ? `<div class="journal-locked-mentions-bar">
         <span>Tagged (locked):</span>
         ${lockedPeople.map(p => `<span class="mention-tag-pill">@${escapeHtml(p.name)}</span>`).join('')}
       </div>`
    : '';

  cardEl.innerHTML = `
    <div class="journal-inline-edit-box">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <span class="journal-entry-date-chip">${escapeHtml(item.date)}</span>
        <span class="badge-mint">Editing</span>
      </div>
      <input type="text" class="inline-j-label" value="${escapeHtml(item.label || 'General')}" placeholder="Label...">
      ${lockedMentionsHtml}
      <div class="mention-textarea-wrap">
        <textarea class="inline-j-text" rows="3" placeholder="Update entry... (type @ to tag someone)">${escapeHtml(item.text)}</textarea>
        <div class="mention-dropdown inline-j-dd hidden"></div>
      </div>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn btn-mint btn-sm inline-j-save">Save</button>
        <button type="button" class="btn btn-secondary btn-sm inline-j-cancel">Cancel</button>
      </div>
    </div>
  `;

  const ta = cardEl.querySelector('.inline-j-text');
  const dd = cardEl.querySelector('.inline-j-dd');
  attachAtMentionAutocomplete(ta, dd);
  if (ta) ta.focus();

  cardEl.querySelector('.inline-j-cancel')?.addEventListener('click', (ev) => {
    ev.stopPropagation();
    renderJournal();
  });

  cardEl.querySelector('.inline-j-save')?.addEventListener('click', async (ev) => {
    ev.stopPropagation();
    const newLabel = (cardEl.querySelector('.inline-j-label')?.value || '').trim() || 'General';
    let newText = (cardEl.querySelector('.inline-j-text')?.value || '').trim();
    if (!newText) return;

    for (const person of lockedPeople) {
      const tagToken = `@${person.name.trim()}`;
      if (!newText.toLowerCase().includes(tagToken.toLowerCase())) {
        newText = `${newText} ${tagToken}`.trim();
      }
    }

    const existing = await getDayLog(item.date);
    const entries = normalizeDayLogEntries(existing);
    const idx = entries.findIndex(e => e.id === item.id);
    if (idx !== -1) {
      entries[idx].label = newLabel;
      entries[idx].text = newText;
      entries[idx].updatedAt = Date.now();
    }
    const secDateKey = getSecondaryCalendarKey(parseLocalDate(item.date));
    await putDayLogRecord({ date: item.date, secDateKey, entries });
    await syncTaggedPeopleNotesFromLog(item.date, newText);
    renderPeople();
    renderJournal();
  });
}

function toggleJournalLabelFilter(label) {
  if (label === 'All') {
    journalSelectedLabels = [];
  } else {
    const idx = journalSelectedLabels.indexOf(label);
    if (idx === -1) {
      journalSelectedLabels.push(label);
    } else {
      journalSelectedLabels.splice(idx, 1);
    }
  }
  renderJournal();
}

async function renderJournal() {
  const [dayLogRecords, people] = await Promise.all([getAll('dayLogs'), getAll('people')]);
  window.cachedPeople = people;
  const today = getTodayLocal();
  if (!journalSelectedDateStr) {
    journalSelectedDateStr = toIsoDateStr(today);
  }

  const datePicker = document.getElementById('journal-date-picker');
  if (datePicker) datePicker.value = journalSelectedDateStr;

  const logDatesSet = new Set();
  const labelSet = new Set(['General']);
  const allEntries = [];

  dayLogRecords.forEach(rec => {
    const entries = normalizeDayLogEntries(rec);
    if (entries.length) {
      logDatesSet.add(rec.date);
      entries.forEach(e => {
        const lbl = e.label || 'General';
        labelSet.add(lbl);
        allEntries.push({ ...e, label: lbl, date: rec.date });
      });
    }
  });

  const selectedDateObj = parseLocalDate(journalSelectedDateStr);
  const weekStart = getStartOfWeek(selectedDateObj, 0);
  const weekDates = getWeekDateStrings(weekStart);
  const shortDays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const weekStrip = document.getElementById('journal-week-strip');
  if (weekStrip) {
    weekStrip.innerHTML = '';
    weekDates.forEach((dStr, idx) => {
      const dObj = parseLocalDate(dStr);
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `journal-day-pill ${dStr === journalSelectedDateStr ? 'selected' : ''} ${logDatesSet.has(dStr) ? 'has-logs' : ''}`;
      pill.innerHTML = `
        <span class="j-dow">${shortDays[idx]}</span>
        <span class="j-num">${dObj.getDate()}</span>
        <span class="j-dot"></span>
      `;
      pill.addEventListener('click', () => {
        journalSelectedDateStr = dStr;
        renderJournal();
      });
      weekStrip.appendChild(pill);
    });
  }

  journalSelectedLabels = journalSelectedLabels.filter(l => labelSet.has(l));
  const chipsContainer = document.getElementById('journal-label-chips');
  if (chipsContainer) {
    const isAllActive = journalSelectedLabels.length === 0;
    const allLabels = ['All', ...Array.from(labelSet)];
    chipsContainer.innerHTML = allLabels.map(lbl => {
      const active = lbl === 'All' ? isAllActive : journalSelectedLabels.includes(lbl);
      return `<div class="chip ${active ? 'active' : ''}" onclick="toggleJournalLabelFilter('${escapeJsArg(lbl)}')">${escapeHtml(lbl)}</div>`;
    }).join('');
  }

  const headingEl = document.getElementById('journal-selected-day-heading');
  const isLabelFiltering = journalSelectedLabels.length > 0;
  if (headingEl) {
    if (isLabelFiltering) {
      headingEl.textContent = `Filtered (${journalSelectedLabels.join(', ')})`;
    } else {
      headingEl.textContent = `Logs — ${selectedDateObj.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
  }

  let matchingEntries = isLabelFiltering
    ? allEntries.filter(e => journalSelectedLabels.includes(e.label))
    : allEntries.filter(e => e.date === journalSelectedDateStr);

  matchingEntries.sort((a, b) => {
    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
  });

  const timelineContainer = document.getElementById('journal-timeline-container');
  if (!timelineContainer) return;
  timelineContainer.innerHTML = '';

  if (!matchingEntries.length) {
    const emptyMsg = isLabelFiltering
      ? 'No journal logs match the selected label(s).'
      : 'No journal logs for this day. Tap "+ Log" to add an entry.';
    timelineContainer.innerHTML = `<div class="text-muted" style="font-size:13px; padding:4px 0;">${emptyMsg}</div>`;
    return;
  }

  matchingEntries.forEach(item => {
    const row = document.createElement('div');
    row.className = 'journal-timeline-item';

    const node = document.createElement('div');
    node.className = 'journal-timeline-node';
    node.textContent = item.label || 'General';

    const card = document.createElement('div');
    card.className = 'journal-entry-card';
    const timeStr = new Date(item.updatedAt || item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const entryDateDisplay = parseLocalDate(item.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const formattedEntryHtml = formatLogTextWithMentionsHtml(item.text, people);
    card.innerHTML = `
      <div class="journal-timeline-time">${timeStr} &bull; <span class="journal-entry-date-chip">${escapeHtml(entryDateDisplay)}</span></div>
      <div class="journal-entry-text">${formattedEntryHtml}</div>
    `;

    card.addEventListener('click', (e) => {
      if (card.querySelector('.journal-inline-edit-box')) return;
      openInlineJournalEntryEditor(card, item);
    });

    addLongPressHandler(card, () => openActionModal('dayLogs', {
      id: item.id,
      date: item.date,
      text: item.text,
      label: item.label || 'General'
    }));

    row.appendChild(node);
    row.appendChild(card);
    timelineContainer.appendChild(row);
  });
}

// --- BACKUP & RESTORE SYSTEM ---
async function initBackupSystem() {
  try {
    const savedHandle = await getMeta('backupDirHandle');
    if (savedHandle) {
      backupDirHandle = savedHandle;
    }
  } catch (err) {
    console.warn('Backup folder handle load:', err);
  }
  await refreshBackupStatusUI();
  await checkAndRunDailyAutoBackup();
}

async function refreshBackupStatusUI() {
  const folderStatus = document.getElementById('backup-folder-status');
  const lastRunStatus = document.getElementById('backup-last-run-status');
  const lastDate = await getMeta('lastAutoBackupDate');
  const savedFolderName = await getMeta('backupFolderName');

  if (folderStatus) {
    if (backupDirHandle) {
      folderStatus.textContent = `Default folder: ${backupDirHandle.name}`;
    } else if (savedFolderName) {
      folderStatus.textContent = `Default folder: ${savedFolderName}`;
    } else {
      folderStatus.textContent = 'Default folder: Browser Downloads (or pick folder on Push)';
    }
  }
  if (lastRunStatus) {
    lastRunStatus.textContent = `Last backup: ${lastDate || 'Never'}`;
  }
}

async function buildFullBackupPayload() {
  const [tasks, events, reminders, people, dayLogs, metaList] = await Promise.all([
    getAll('tasks'),
    getAll('events'),
    getAll('reminders'),
    getAll('people'),
    getAll('dayLogs'),
    getAll('meta')
  ]);
  const metaClean = {};
  metaList.forEach(m => {
    if (m.key !== 'backupDirHandle') {
      metaClean[m.key] = m.value;
    }
  });
  return {
    app: appName,
    appName,
    appDescription,
    version: 37,
    exportedAt: new Date().toISOString(),
    data: { tasks, events, reminders, people, dayLogs, meta: metaClean }
  };
}

function downloadJsonFile(jsonStr, filename) {
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function pushBackupToFolder(silent = false) {
  const payload = await buildFullBackupPayload();
  const jsonStr = JSON.stringify(payload, null, 2);
  const todayStr = toIsoDateStr(getTodayLocal());

  try {
    if (!backupDirHandle && window.showDirectoryPicker) {
      if (silent) return false;
      backupDirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      await setMeta('backupDirHandle', backupDirHandle);
      await setMeta('backupFolderName', backupDirHandle.name);
    }

    if (backupDirHandle) {
      let perm = await backupDirHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        if (silent) return false;
        perm = await backupDirHandle.requestPermission({ mode: 'readwrite' });
      }
      if (perm === 'granted') {
        const fileHandle = await backupDirHandle.getFileHandle(BACKUP_FILENAME, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(jsonStr);
        await writable.close();
        await setMeta('lastAutoBackupDate', todayStr);
        await refreshBackupStatusUI();
        if (!silent) alert(`Backup saved to ${backupDirHandle.name}/${BACKUP_FILENAME}`);
        return true;
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return false;
    console.warn('Directory backup fallback to download:', err);
  }

  if (!silent) {
    downloadJsonFile(jsonStr, BACKUP_FILENAME);
    await setMeta('lastAutoBackupDate', todayStr);
    await refreshBackupStatusUI();
  }
  return false;
}

function openShareBackupModal() {
  document.getElementById('share-backup-modal')?.classList.remove('hidden');
}

async function shareBackupFile() {
  const payload = await buildFullBackupPayload();
  const jsonStr = JSON.stringify(payload, null, 2);
  const file = new File([jsonStr], BACKUP_FILENAME, { type: 'application/json' });

  try {
    if (navigator.share) {
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${appName} Backup`,
          text: `${appName} workspace backup`,
          files: [file]
        });
        return;
      }
      await navigator.share({
        title: `${appName} Backup`,
        text: jsonStr
      });
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    console.warn('Web Share fallback to file download:', err);
  }

  downloadJsonFile(jsonStr, BACKUP_FILENAME);
}

async function updateDataFromBackup() {
  try {
    let file = null;
    if (backupDirHandle) {
      try {
        let perm = await backupDirHandle.queryPermission({ mode: 'read' });
        if (perm !== 'granted') {
          perm = await backupDirHandle.requestPermission({ mode: 'read' });
        }
        if (perm === 'granted') {
          const fh = await backupDirHandle.getFileHandle(BACKUP_FILENAME);
          file = await fh.getFile();
        }
      } catch (_) {}
    }

    if (!file) {
      file = await new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = () => resolve(input.files && input.files[0] ? input.files[0] : null);
        input.click();
      });
    }

    if (!file) return;
    const rawText = await file.text();
    const parsed = JSON.parse(rawText);
    const data = parsed.data || parsed;

    const storeNames = ['tasks', 'events', 'reminders', 'people', 'dayLogs'];
    for (const sName of storeNames) {
      if (Array.isArray(data[sName]) && db.objectStoreNames.contains(sName)) {
        const tx = db.transaction(sName, 'readwrite');
        const store = tx.objectStore(sName);
        store.clear();
        data[sName].forEach(item => store.put(item));
        await new Promise(res => { tx.oncomplete = res; });
      }
    }

    if (data.meta && typeof data.meta === 'object') {
      for (const [k, v] of Object.entries(data.meta)) {
        if (k !== 'backupDirHandle') {
          await setMeta(k, v);
        }
      }
      if (data.meta.theme) {
        await applyTheme(data.meta.theme);
      }
      if (data.meta.appName || data.meta.appDescription) {
        applyAppBranding(data.meta.appName, data.meta.appDescription);
      }
      if (Array.isArray(data.meta.customTaskSubTypes)) {
        customTaskSubTypes = [...new Set(data.meta.customTaskSubTypes)];
      }
      if (Array.isArray(data.meta.hiddenAspects)) {
        hiddenAspects = [...new Set(data.meta.hiddenAspects)];
      }
      if (Array.isArray(data.meta.aspectOrder)) {
        aspectOrder = [...new Set(data.meta.aspectOrder)];
      }
    }

    renderAll();
    alert('Data successfully updated from backup.');
  } catch (err) {
    console.error('Update from backup error:', err);
    alert('Unable to read backup file. Please select a valid backup JSON.');
  }
}

async function checkAndRunDailyAutoBackup() {
  const todayStr = toIsoDateStr(getTodayLocal());
  const lastDate = await getMeta('lastAutoBackupDate');
  if (lastDate !== todayStr && backupDirHandle) {
    await pushBackupToFolder(true);
  }
}
