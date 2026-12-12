// Rolodex PWA - Version 38 Codebase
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

function getPeopleCadenceBucket(rem, peopleList = []) {
  const buckets = [7, 15, 30, 90];
  let rawDays = null;

  if (rem && rem.linkedPersonId !== undefined && rem.linkedPersonId !== null) {
    const linked = peopleList.find(p => String(p.id) === String(rem.linkedPersonId));
    if (linked && linked.reminderDays !== undefined) {
      rawDays = parseInt(linked.reminderDays, 10);
    }
  }
  if (!rawDays && rem) {
    rawDays = parseInt(rem.intervalDays || rem.repeatInterval || getReminderCycleDays(rem), 10);
  }
  if (!rawDays || Number.isNaN(rawDays)) return 30;
  if (buckets.includes(rawDays)) return rawDays;

  return buckets.reduce((best, cur) =>
    Math.abs(cur - rawDays) < Math.abs(best - rawDays) ? cur : best
  , 30);
}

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

  const pastOrTodayUncompleted = occs.filter(o => !o.completed && o.date <= todayStr);
  const latestMissedOcc = pastOrTodayUncompleted.length
    ? pastOrTodayUncompleted[pastOrTodayUncompleted.length - 1]
    : null;

  const futureUncompleted = occs.filter(o => !o.completed && o.date > todayStr);
  const nextUpcomingOcc = futureUncompleted.length ? futureUncompleted[0] : null;

  if (latestMissedOcc) {
    const missedDate = parseLocalDate(latestMissedOcc.date);
    const daysOverdue = diffDaysLocal(today, missedDate);

    if (daysOverdue <= graceDays) {
      return {
        visible: true,
        completedToday: false,
        daysSince,
        targetDate: latestMissedOcc.date,
        daysUntilTarget: -daysOverdue
      };
    }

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

  attachAtMentionAutocomplete(
    document.getElementById('agenda-quick-log-text'),
    document.getElementById('agenda-mention-dropdown')
  );

  document.getElementById('agenda-add-log-btn')?.addEventListener('click', async () => {
    window.cachedPeople = await getAll('people');
    const formEl = document.getElementById('agenda-quick-log-form');
    if (!formEl) return;
    const isOpening = formEl.classList.contains('hidden');
    formEl.classList.toggle('hidden', !isOpening);
    if (isOpening) {
      const dateInp = document.getElementById('agenda-quick-log-date');
      if (dateInp && !dateInp.value) {
        dateInp.value = toIsoDateStr(getTodayLocal());
      }
      document.getElementById('agenda-quick-log-text')?.focus();
    }
  });

  document.getElementById('agenda-quick-log-cancel-btn')?.addEventListener('click', () => {
    document.getElementById('agenda-quick-log-form')?.classList.add('hidden');
  });

  document.getElementById('agenda-quick-log-save-btn')?.addEventListener('click', async () => {
    const dateInp = document.getElementById('agenda-quick-log-date');
    const labelInp = document.getElementById('agenda-quick-log-label');
    const textInp = document.getElementById('agenda-quick-log-text');
    const text = textInp ? textInp.value.trim() : '';
    if (!text) return;

    const dateStr = (dateInp && dateInp.value) ? dateInp.value : toIsoDateStr(getTodayLocal());
    const label = (labelInp && labelInp.value.trim()) ? labelInp.value.trim() : 'General';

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

    if (labelInp) labelInp.value = '';
    if (textInp) textInp.value = '';
    document.getElementById('agenda-quick-log-form')?.classList.add('hidden');

    journalSelectedDateStr = dateStr;
    renderPeople();
    renderJournal();
    renderHome();
  });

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

// --- EVENT COMPLETION HELPERS ---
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

// --- TASK HELPERS ---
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

    const dayCompletedTasks = tasks.filter(t => isTaskCompletedOnDate(t, dateStr));
    const dayEvents = events.filter(ev => isEventOnDate(ev, dayDate));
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
    const uncompletedEvents = events.filter(ev => {
      const nextDate = getNextUpcomingEventDate(ev, today);
      if (!nextDate) return false;
      return !isEventCompletedForDate(ev, nextDate);
    });

    const todayEvents = uncompletedEvents.filter(ev => isEventOnDate(ev, today));
    const weekEvents = uncompletedEvents.filter(ev => isEventInWeek(ev, weekStart, today) && !isEventOnDate(ev, today));
    const monthEvents = uncompletedEvents.filter(ev => isEventInMonth(ev, today, today) && !isEventInWeek(ev, weekStart, today));
    const quarterEvents = uncompletedEvents.filter(ev => isEventInQuarter(ev, today, today) && !isEventInMonth(ev, today, today));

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

// --- TASKS TAB ---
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

  if (mode === 'routine' && occDate !== todayStr) {
    return;
  }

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

  const doneCount = occs.filter(occ => Boolean(occ.completed)).length;
  return Math.round((doneCount / occs.length) * 100);
}

function toggleAspectAccordion(aspectName) {
  expandedReminderAspect = expandedReminderAspect === aspectName ? null : aspectName;
  renderReminders();
}

async function openReminderHabitCalendar(reminderId) {
  activeHabitReminderId = reminderId;
  activeHabitMonthDate = getTodayLocal();
  await renderReminderHabitCalendarModal();
  document.getElementById('reminder-calendar-modal').classList.remove('hidden');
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

  ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(d => {
    const el = document.createElement('div');
    el.className = 'habit-cal-dow';
    el.textContent = d;
    grid.appendChild(el);
  });

  const firstOfMonth = new Date(year, month, 1);
  const sundayOffset = firstOfMonth.getDay();
  const gridStart = new Date(year, month, 1 - sundayOffset);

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

async function moveAspectOrder(aspectName, direction) {
  const idx = aspectOrder.indexOf(aspectName);
  if (idx === -1) return;
  const swapIdx = idx + direction;
  if (swapIdx < 0 || swapIdx >= aspectOrder.length) return;
  const temp = aspectOrder[idx];
  aspectOrder[idx] = aspectOrder[swapIdx];
  aspectOrder[swapIdx] = temp;
  await setMeta('aspectOrder', aspectOrder);
  renderReminders();
}

async function reorderAspectsByDrop(draggedAspect, targetAspect) {
  if (draggedAspect === targetAspect) return;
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
  const inAspect = reminders
    .filter(r => (r.aspect || 'Daily') === aspectName)
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  const idx = inAspect.findIndex(r => String(r.id) === String(reminderId));
  if (idx === -1) return;
  const swapIdx = idx + direction;
  if (swapIdx < 0 || swapIdx >= inAspect.length) return;
  const temp = inAspect[idx];
  inAspect[idx] = inAspect[swapIdx];
  inAspect[swapIdx] = temp;
  for (let i = 0; i < inAspect.length; i++) {
    inAspect[i].sortOrder = i + 1;
    await saveItem('reminders', inAspect[i]);
  }
  renderReminders();
}

async function reorderRemindersInAspectByDrop(aspectName, draggedId, targetId) {
  if (String(draggedId) === String(targetId)) return;
  const reminders = await getAll('reminders');
  const inAspect = reminders
    .filter(r => (r.aspect || 'Daily') === aspectName)
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));
  const fromIdx = inAspect.findIndex(r => String(r.id) === String(draggedId));
  const toIdx = inAspect.findIndex(r => String(r.id) === String(targetId));
  if (fromIdx === -1 || toIdx === -1) return;
  const [moved] = inAspect.splice(fromIdx, 1);
  inAspect.splice(toIdx, 0, moved);
  for (let i = 0; i < inAspect.length; i++) {
    inAspect[i].sortOrder = i + 1;
    await saveItem('reminders', inAspect[i]);
  }
  renderReminders();
}

async function unhideAspect(aspectName) {
  hiddenAspects = hiddenAspects.filter(a => a !== aspectName);
  await setMeta('hiddenAspects', hiddenAspects);
  renderReminders();
}

async function renderReminders() {
  const reminders = await getAll('reminders');
  const people = await getAll('people');
  customAspects = [...new Set(['Daily', 'People', ...reminders.map(r => r.aspect).filter(Boolean), ...customAspects])];

  // Sync aspectOrder with all known aspects
  aspectOrder = [
    ...aspectOrder.filter(a => customAspects.includes(a)),
    ...customAspects.filter(a => !aspectOrder.includes(a))
  ];

  const visibleAspects = aspectOrder.filter(a => !hiddenAspects.includes(a));
  if (currentAspect !== 'All' && hiddenAspects.includes(currentAspect)) {
    currentAspect = 'All';
  }

  const reorderBtn = document.getElementById('toggle-reminder-reorder-btn');
  if (reorderBtn) {
    reorderBtn.classList.toggle('active-reorder', isReminderReorderMode);
    reorderBtn.textContent = isReminderReorderMode ? 'Done' : 'Reorder';
  }

  const hiddenBtn = document.getElementById('toggle-hidden-aspects-btn');
  const hiddenDrawer = document.getElementById('hidden-aspects-drawer');
  if (hiddenBtn && hiddenDrawer) {
    if (hiddenAspects.length > 0) {
      hiddenBtn.classList.remove('hidden');
      hiddenBtn.textContent = `Hidden (${hiddenAspects.length})`;
      hiddenDrawer.innerHTML = `
        <div class="hidden-aspects-drawer-title">Hidden Aspects (tap to restore)</div>
        <div class="hidden-aspects-list">
          ${hiddenAspects.map(a => `<button type="button" class="hidden-aspect-pill" onclick="unhideAspect('${escapeJsArg(a)}')">&#128065; ${escapeHtml(a)}</button>`).join('')}
        </div>
      `;
    } else {
      hiddenBtn.classList.add('hidden');
      hiddenDrawer.classList.add('hidden');
      hiddenDrawer.innerHTML = '';
    }
  }

  const chipsContainer = document.getElementById('aspect-chips');
  chipsContainer.innerHTML = ['All', ...visibleAspects].map(a => `
    <div class="chip ${currentAspect === a ? 'active' : ''}" onclick="selectAspect('${escapeJsArg(a)}')">${escapeHtml(a)}</div>
  `).join('');

  if (!document.getElementById('reminder-aspect').value) {
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', visibleAspects[0] || customAspects[0] || 'Daily');
  }

  const remindersList = document.getElementById('reminders-list');
  remindersList.innerHTML = '';

  const aspectsToDisplay = currentAspect === 'All'
    ? visibleAspects
    : visibleAspects.filter(a => a === currentAspect);

  if (!aspectsToDisplay.length) {
    remindersList.innerHTML = '<div class="text-muted" style="font-size:13px;">No visible aspects. Restore a hidden aspect or add a new one.</div>';
    return;
  }

  let draggedAspectName = null;

  aspectsToDisplay.forEach(aspectName => {
    const groupReminders = reminders
      .filter(r => (r.aspect || 'Daily') === aspectName)
      .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0));

    const isExpanded = isReminderReorderMode ? true : (expandedReminderAspect === aspectName);

    const groupBox = document.createElement('div');
    groupBox.className = 'aspect-group';
    groupBox.dataset.aspectName = aspectName;

    const groupHeader = document.createElement('div');
    groupHeader.className = 'aspect-group-header';

    const titleSpan = document.createElement('span');
    titleSpan.textContent = `${aspectName} (${groupReminders.length})`;
    groupHeader.appendChild(titleSpan);

    if (isReminderReorderMode) {
      groupBox.draggable = true;
      const aspControls = document.createElement('div');
      aspControls.className = 'reorder-controls';
      aspControls.innerHTML = `
        <button type="button" class="reorder-arrow-btn" title="Move Aspect Up" aria-label="Move Aspect Up">&uarr;</button>
        <button type="button" class="reorder-arrow-btn" title="Move Aspect Down" aria-label="Move Aspect Down">&darr;</button>
        <span class="drag-handle-pill" title="Drag Aspect">&#9776;</span>
      `;
      const [upBtn, downBtn] = aspControls.querySelectorAll('.reorder-arrow-btn');
      upBtn.addEventListener('click', (e) => { e.stopPropagation(); moveAspectOrder(aspectName, -1); });
      downBtn.addEventListener('click', (e) => { e.stopPropagation(); moveAspectOrder(aspectName, 1); });
      groupHeader.appendChild(aspControls);

      groupBox.addEventListener('dragstart', (e) => {
        if (e.target.closest('.reminder-list-row')) return;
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
        await reorderAspectsByDrop(draggedAspectName, aspectName);
        draggedAspectName = null;
      });
    } else {
      const arrowSpan = document.createElement('span');
      arrowSpan.textContent = isExpanded ? '▾' : '▸';
      groupHeader.appendChild(arrowSpan);
      groupHeader.addEventListener('click', () => toggleAspectAccordion(aspectName));
      addLongPressHandler(groupHeader, () => openActionModal('aspect', { name: aspectName }));
    }

    groupBox.appendChild(groupHeader);

    const groupBody = document.createElement('div');
    groupBody.className = `aspect-group-body ${isExpanded ? '' : 'hidden'}`;

    if (!groupReminders.length) {
      groupBody.innerHTML = `<div class="text-muted" style="font-size:13px;">No reminders in ${escapeHtml(aspectName)}.</div>`;
    } else if (aspectName === 'People' && !isReminderReorderMode) {
      const cadenceBuckets = [7, 15, 30, 90];
      cadenceBuckets.forEach(daysBucket => {
        const subItems = groupReminders.filter(r => getPeopleCadenceBucket(r, people) === daysBucket);
        if (!subItems.length) return;

        const subWrap = document.createElement('div');
        subWrap.className = 'people-cadence-subgroup';

        const subHeader = document.createElement('div');
        subHeader.className = 'people-cadence-subheader';
        subHeader.textContent = `${daysBucket} Days (${subItems.length})`;
        subWrap.appendChild(subHeader);

        const subList = document.createElement('div');
        subList.className = 'people-cadence-items';

        subItems.forEach(r => {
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

          const scoreSpan = document.createElement('span');
          scoreSpan.className = 'reminder-completion-score';
          scoreSpan.textContent = `${scorePct}%`;
          row.appendChild(scoreSpan);

          row.addEventListener('click', () => openReminderHabitCalendar(r.id));
          addLongPressHandler(row, () => openActionModal('reminders', r));
          subList.appendChild(row);
        });

        subWrap.appendChild(subList);
        groupBody.appendChild(subWrap);
      });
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

async function handleReminderSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('reminder-id').value;
  const startDate = document.getElementById('reminder-start-date').value;
  const endDate = document.getElementById('reminder-end-date').value || DEFAULT_REMINDER_END_DATE;
  const modeVal = document.getElementById('reminder-mode')?.value || 'reminder';
  const routine = modeVal === 'routine';
  const repeatsEnabled = Boolean(document.getElementById('reminder-repeats-toggle')?.checked);
  const repeatInterval = Math.max(1, parseInt(document.getElementById('reminder-repeat-interval')?.value, 10) || 1);
  const unitVal = document.getElementById('reminder-repeat-unit')?.value || 'week';

  let repeatMode = 'weekly';
  if (unitVal === 'days') repeatMode = 'intervalDays';
  else if (unitVal === 'month') repeatMode = 'monthly';

  const selectedDays = Array.from(document.querySelectorAll('.day-chip.selected'))
    .map(c => parseInt(c.dataset.day, 10));

  const monthlyPattern = document.getElementById('monthly-pattern-nth')?.checked ? 'nthWeekday' : 'dayOfMonth';
  const monthlyDayOfMonth = parseInt(document.getElementById('monthly-day-select')?.value, 10) || (parseLocalDate(startDate)?.getDate() || 1);
  const monthlyWeekNum = parseInt(document.getElementById('monthly-week-num-select')?.value, 10) || 1;
  const monthlyWeekday = parseInt(document.getElementById('monthly-weekday-select')?.value, 10) || 0;

  let existingOccurrences = [];
  let sortOrder = 0;
  const existingAll = await getAll('reminders');
  if (id) {
    const found = existingAll.find(item => item.id == parseInt(id, 10));
    if (found) {
      if (Array.isArray(found.occurrences)) existingOccurrences = found.occurrences;
      if (found.sortOrder !== undefined) sortOrder = found.sortOrder;
    }
  } else {
    sortOrder = existingAll.reduce((m, item) => Math.max(m, Number(item.sortOrder) || 0), 0) + 1;
  }

  const aspectSearchVal = document.getElementById('reminder-aspect-search')?.value.trim();
  const aspectVal = document.getElementById('reminder-aspect')?.value || aspectSearchVal || 'Daily';
  if (aspectVal && !customAspects.includes(aspectVal)) {
    customAspects.push(aspectVal);
    if (!aspectOrder.includes(aspectVal)) aspectOrder.push(aspectVal);
    await setMeta('aspectOrder', aspectOrder);
  }

  const rem = {
    title: document.getElementById('reminder-title').value,
    startDate,
    endDate,
    mode: modeVal,
    routine,
    repeats: repeatsEnabled,
    repeatMode,
    repeatInterval,
    intervalDays: repeatMode === 'intervalDays' ? repeatInterval : 1,
    weeksInterval: repeatMode === 'weekly' ? repeatInterval : 1,
    monthsInterval: repeatMode === 'monthly' ? repeatInterval : 1,
    monthlyPattern,
    monthlyDayOfMonth,
    monthlyWeekNum,
    monthlyWeekday,
    aspect: aspectVal,
    days: selectedDays,
    sortOrder,
    occurrences: existingOccurrences
  };
  if (id) rem.id = parseInt(id, 10);
  rem.occurrences = generateReminderOccurrences(rem);

  await saveItem('reminders', rem);
  expandedReminderAspect = rem.aspect;
  resetReminderForm();
  document.getElementById('reminder-modal')?.classList.add('hidden');
  renderReminders();
  renderHome();
}

function selectAspect(a) {
  currentAspect = a;
  if (a !== 'All') {
    expandedReminderAspect = a;
  }
  renderReminders();
}

function addAspectPrompt(prefill = '') {
  const name = prompt('Enter new aspect name:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customAspects.includes(clean)) customAspects.push(clean);
    if (!aspectOrder.includes(clean)) aspectOrder.push(clean);
    hiddenAspects = hiddenAspects.filter(a => a !== clean);
    setMeta('aspectOrder', aspectOrder);
    setMeta('hiddenAspects', hiddenAspects);
    currentAspect = clean;
    expandedReminderAspect = clean;
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', clean);
    renderReminders();
  }
}

// --- DAY DETAILS MODAL & DAY LOGS ---
function getDayLog(dateStr) {
  return new Promise((resolve) => {
    if (!db || !db.objectStoreNames.contains('dayLogs')) return resolve(null);
    const tx = db.transaction('dayLogs', 'readonly');
    const req = tx.objectStore('dayLogs').get(dateStr);
    req.onsuccess = () => resolve(req.result || null);
  });
}

function getAllDayLogs() {
  return getAll('dayLogs');
}

function putDayLogRecord(record) {
  return new Promise((resolve) => {
    const tx = db.transaction('dayLogs', 'readwrite');
    const req = tx.objectStore('dayLogs').put(record);
    req.onsuccess = () => resolve();
  });
}

function deleteDayLogRecord(dateStr) {
  return new Promise((resolve) => {
    const tx = db.transaction('dayLogs', 'readwrite');
    const req = tx.objectStore('dayLogs').delete(dateStr);
    req.onsuccess = () => resolve();
  });
}

function normalizeDayLogEntries(logRecord) {
  if (!logRecord) return [];
  if (Array.isArray(logRecord.entries)) {
    return logRecord.entries.map((entry, idx) => ({
      id: entry.id || `${logRecord.date}-${idx}-${entry.createdAt || Date.now()}`,
      text: entry.text || '',
      label: entry.label || 'General',
      createdAt: entry.createdAt || logRecord.updatedAt || Date.now(),
      updatedAt: entry.updatedAt || entry.createdAt || logRecord.updatedAt || Date.now()
    }));
  }
  if (logRecord.text) {
    return [{
      id: `${logRecord.date}-legacy`,
      text: logRecord.text,
      label: logRecord.label || 'General',
      createdAt: logRecord.updatedAt || Date.now(),
      updatedAt: logRecord.updatedAt || Date.now()
    }];
  }
  return [];
}

function formatLogEntryTimestamp(ts) {
  const d = new Date(ts || Date.now());
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatLogDateBadge(dateStr, ts) {
  const d = parseLocalDate(dateStr) || new Date(ts || Date.now());
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function renderTextWithMentions(rawText) {
  const escaped = escapeHtml(rawText || '');
  const people = Array.isArray(window.cachedPeople) ? window.cachedPeople : [];
  if (!people.length) return escaped;

  const sortedNames = [...people]
    .map(p => (p.name || '').trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);

  let html = escaped;
  sortedNames.forEach(name => {
    const escName = escapeHtml(name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`@${escName}(?=\\b|\\s|[.,!?;:]|$)`, 'gi');
    html = html.replace(regex, (match) => `<span class="mention-tag-pill">${match}</span>`);
  });
  return html;
}

function attachAtMentionAutocomplete(textareaEl, dropdownEl) {
  if (!textareaEl || !dropdownEl || textareaEl.dataset.mentionBound === '1') return;
  textareaEl.dataset.mentionBound = '1';

  const hideDropdown = () => {
    dropdownEl.classList.add('hidden');
    dropdownEl.innerHTML = '';
  };

  const renderMatches = () => {
    const val = textareaEl.value;
    const caret = textareaEl.selectionStart || 0;
    const beforeCaret = val.slice(0, caret);
    const match = beforeCaret.match(/(?:^|\s)@([^@\n]*)$/);
    if (!match) {
      hideDropdown();
      return;
    }

    const query = match[1].toLowerCase().trim();
    const people = Array.isArray(window.cachedPeople) ? window.cachedPeople : [];
    const filtered = people.filter(p =>
      (p.name || '').toLowerCase().includes(query) ||
      (p.code || '').toLowerCase().includes(query)
    ).slice(0, 8);

    if (!filtered.length) {
      dropdownEl.innerHTML = '<div class="mention-item text-muted">No matching person</div>';
      dropdownEl.classList.remove('hidden');
      return;
    }

    dropdownEl.innerHTML = filtered.map(p => `
      <div class="mention-item" data-person-name="${escapeHtml(p.name)}">
        <span><strong>${escapeHtml(p.name)}</strong></span>
        <span class="text-muted" style="font-size:11px;">${escapeHtml(p.code || '')}</span>
      </div>
    `).join('');

    dropdownEl.querySelectorAll('.mention-item[data-person-name]').forEach(item => {
      item.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const chosenName = item.dataset.personName;
        const atIndex = beforeCaret.lastIndexOf('@');
        const prefix = val.slice(0, atIndex);
        const suffix = val.slice(caret);
        const inserted = `@${chosenName} `;
        textareaEl.value = prefix + inserted + suffix;
        const newPos = (prefix + inserted).length;
        textareaEl.focus();
        textareaEl.setSelectionRange(newPos, newPos);
        hideDropdown();
      });
    });

    dropdownEl.classList.remove('hidden');
  };

  textareaEl.addEventListener('input', renderMatches);
  textareaEl.addEventListener('click', renderMatches);
  textareaEl.addEventListener('blur', () => {
    setTimeout(hideDropdown, 160);
  });
}

async function syncTaggedPeopleNotesFromLog(dateStr, logText) {
  if (!logText || !logText.includes('@')) return;
  const people = await getAll('people');
  if (!people.length) return;

  const lowerText = logText.toLowerCase();
  const noteDate = formatLogDateBadge(dateStr);
  const noteEntryText = `[${noteDate} Log] ${logText.trim()}`;

  for (const person of people) {
    const pName = (person.name || '').trim();
    if (!pName) continue;
    if (lowerText.includes(`@${pName.toLowerCase()}`)) {
      const existingNotes = getNormalizedPersonNotes(person);
      const alreadyLogged = existingNotes.some(n => n.text === noteEntryText);
      if (!alreadyLogged) {
        existingNotes.unshift({
          id: `${Date.now()}-${person.id}-${Math.random().toString(36).slice(2, 6)}`,
          text: noteEntryText,
          createdAt: Date.now()
        });
        person.notesList = existingNotes;
        person.notes = existingNotes.map(n => n.text).join('\n');
        await saveItem('people', person);
      }
    }
  }
}

async function stepDayDetailsModal(deltaDays) {
  if (!activeDayModalDateStr) return;
  const currentObj = parseLocalDate(activeDayModalDateStr);
  const nextObj = new Date(currentObj.getFullYear(), currentObj.getMonth(), currentObj.getDate() + deltaDays);
  const nextStr = toIsoDateStr(nextObj);
  await showDayDetails(getDayNameFromDate(nextObj), nextStr, null, null, null, nextObj);
}

async function showDayDetails(dayName, dateStr, tasks, dayEvents, dayReminders, dayDateObj) {
  activeDayModalDateStr = dateStr;
  const resolvedDateObj = dayDateObj ? parseLocalDate(dayDateObj) : parseLocalDate(dateStr);

  const allTasks = tasks || await getAll('tasks');
  const allEvents = await getAll('events');
  const allReminders = await getAll('reminders');

  const resolvedTasks = allTasks.filter(t => isTaskCompletedOnDate(t, dateStr));
  const resolvedEvents = dayEvents || allEvents.filter(ev => isEventOnDate(ev, resolvedDateObj));
  const resolvedReminders = dayReminders || allReminders.filter(r => isReminderOnDate(r, resolvedDateObj));

  const regKey = getRegularCalendarKey(resolvedDateObj);
  const secKey = getSecondaryCalendarKey(resolvedDateObj);

  document.getElementById('day-modal-date-left').textContent = regKey;
  document.getElementById('day-modal-day-center').textContent = dayName;
  document.getElementById('day-modal-sec-right').textContent = secKey;

  const dayToggle = document.getElementById('day-view-reminders-toggle');
  const modeLbl = document.getElementById('day-view-mode-label');
  if (dayToggle) dayToggle.checked = dayViewShowReminders;
  if (modeLbl) modeLbl.textContent = dayViewShowReminders ? 'Reminders' : 'Tasks & Events';

  const body = document.getElementById('day-modal-body');
  body.innerHTML = '';

  if (dayViewShowReminders) {
    body.innerHTML += `<h4>Reminders (${resolvedReminders.length})</h4>`;
    if (resolvedReminders.length) {
      const remContainer = document.createElement('div');
      remContainer.className = 'item-list';
      remContainer.style.marginBottom = '10px';
      const todayStr = toIsoDateStr(getTodayLocal());

      resolvedReminders.forEach(r => {
        const mode = getReminderMode(r);
        const dayOccs = getReminderOccurrencesOnDate(r, resolvedDateObj);
        dayOccs.forEach(occ => {
          const isRoutineNotToday = mode === 'routine' && occ.date !== todayStr;
          const row = document.createElement('div');
          row.className = `occurrence-item ${occ.completed ? 'completed' : ''} ${isRoutineNotToday ? 'disabled-day' : ''}`;

          const left = document.createElement('label');
          left.className = 'occurrence-left';

          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = Boolean(occ.completed);
          cb.disabled = isRoutineNotToday;
          cb.addEventListener('change', () => toggleReminderOccurrenceCompletion(r.id, occ.date));

          const badgeHtml = mode === 'routine'
            ? '<span class="routine-badge">Routine</span>'
            : (mode === 'alert' ? '<span class="alert-badge">Alert</span>' : '');

          const label = document.createElement('span');
          label.className = 'occurrence-label';
          label.innerHTML = `${escapeHtml(r.title)} (${escapeHtml(r.aspect || 'Daily')}) ${badgeHtml}`;

          left.appendChild(cb);
          left.appendChild(label);
          row.appendChild(left);
          remContainer.appendChild(row);
        });
      });

      body.appendChild(remContainer);
    } else {
      body.innerHTML += '<p class="text-muted">No reminders for this day.</p>';
    }
  } else {
    body.innerHTML += `<h4>Tasks Completed on ${escapeHtml(dateStr)} (${resolvedTasks.length})</h4>`;
    if (resolvedTasks.length) {
      const taskListDiv = document.createElement('div');
      resolvedTasks.forEach(t => {
        const tRow = document.createElement('div');
        tRow.className = 'day-task-clickable completed';
        tRow.textContent = `${t.title} [${t.subType || 'General'}]`;
        tRow.title = 'Click to mark incomplete';
        tRow.addEventListener('click', () => toggleTaskCompletionState(t.id, dateStr));
        taskListDiv.appendChild(tRow);
      });
      body.appendChild(taskListDiv);
    } else {
      body.innerHTML += '<p class="text-muted">No tasks completed on this day.</p>';
    }

    body.innerHTML += `<h4 style="margin-top:10px;">Events (${resolvedEvents.length})</h4>`;
    if (resolvedEvents.length) {
      const evListDiv = document.createElement('div');
      resolvedEvents.forEach(ev => {
        const isDone = isEventCompletedForDate(ev, resolvedDateObj);
        const evRow = document.createElement('div');
        evRow.className = `day-task-clickable ${isDone ? 'completed' : ''}`;
        evRow.textContent = `${ev.type}: ${ev.persons && ev.persons.length ? ev.persons.join(', ') : ''}`;
        evRow.title = 'Click to toggle event completion';
        evRow.addEventListener('click', () => toggleEventCompletion(ev.id, dateStr));
        evListDiv.appendChild(evRow);
      });
      body.appendChild(evListDiv);
    } else {
      body.innerHTML += '<p class="text-muted">No events on this day.</p>';
    }
  }

  const logRecord = await getDayLog(dateStr);
  const logEntries = normalizeDayLogEntries(logRecord);
  const logSection = document.createElement('div');
  logSection.className = 'day-log-box';
  logSection.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <h4 style="margin:0;">Day Logs (${logEntries.length})</h4>
      <button type="button" id="toggle-add-day-log-btn" class="btn btn-mint btn-sm">+ Log</button>
    </div>
    <div id="new-day-log-form" class="hidden" style="margin-bottom:10px;">
      <input type="text" id="new-day-log-label" placeholder="Label (e.g., General, Work, Reflection)..." style="margin-bottom:6px;">
      <div class="mention-textarea-wrap">
        <textarea id="new-day-log-textarea" class="day-log-textarea" placeholder="Write a log entry... (type @ to tag someone)"></textarea>
        <div id="day-log-mention-dropdown" class="mention-dropdown hidden"></div>
      </div>
      <div class="day-log-actions">
        <button type="button" id="save-new-day-log-btn" class="btn btn-mint btn-sm">Save Log</button>
        <button type="button" id="cancel-new-day-log-btn" class="btn btn-secondary btn-sm">Cancel</button>
      </div>
    </div>
    <div id="day-log-entries-list"></div>
  `;
  body.appendChild(logSection);

  window.cachedPeople = await getAll('people');
  attachAtMentionAutocomplete(
    document.getElementById('new-day-log-textarea'),
    document.getElementById('day-log-mention-dropdown')
  );

  const renderLogEntriesList = () => {
    const listEl = document.getElementById('day-log-entries-list');
    if (!listEl) return;
    if (!logEntries.length) {
      listEl.innerHTML = '<p class="text-muted" style="font-size:13px;">No logs added for this day.</p>';
      return;
    }

    listEl.innerHTML = '';
    logEntries.forEach((entry, idx) => {
      const card = document.createElement('div');
      card.className = 'day-log-entry';
      card.title = 'Long-press for Edit or Delete options';
      card.innerHTML = `
        <div class="day-log-entry-header">
          <span class="journal-label-badge">${escapeHtml(entry.label || 'General')}</span>
          <span class="text-muted" style="font-size:11px;">${escapeHtml(formatLogEntryTimestamp(entry.createdAt))}</span>
        </div>
        <div class="journal-entry-text">${renderTextWithMentions(entry.text)}</div>
      `;
      addLongPressHandler(card, () => openActionModal('dayLog', { date: dateStr, secDateKey: secKey, index: idx, entry }));
      listEl.appendChild(card);
    });
  };

  renderLogEntriesList();

  document.getElementById('toggle-add-day-log-btn').addEventListener('click', () => {
    const formEl = document.getElementById('new-day-log-form');
    formEl.classList.toggle('hidden');
    if (!formEl.classList.contains('hidden')) {
      document.getElementById('new-day-log-textarea').focus();
    }
  });

  document.getElementById('cancel-new-day-log-btn').addEventListener('click', () => {
    document.getElementById('new-day-log-form').classList.add('hidden');
  });

  document.getElementById('save-new-day-log-btn').addEventListener('click', async () => {
    const text = document.getElementById('new-day-log-textarea').value.trim();
    const labelVal = document.getElementById('new-day-log-label').value.trim() || 'General';
    if (!text) return;
    logEntries.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text,
      label: labelVal,
      createdAt: Date.now(),
      updatedAt: Date.now()
    });
    await putDayLogRecord({ date: dateStr, secDateKey: secKey, entries: logEntries });
    await syncTaggedPeopleNotesFromLog(dateStr, text);
    renderPeople();
    renderJournal();
    await showDayDetails(dayName, dateStr, null, null, null, resolvedDateObj);
  });

  document.getElementById('day-details-modal').classList.remove('hidden');
}

function setupSwipeToCloseModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  const content = modal.querySelector('.swipeable-modal-content');
  if (!content) return;

  let startY = 0;
  let currentY = 0;
  let isDragging = false;

  content.addEventListener('touchstart', (e) => {
    if (content.scrollTop > 0) return;
    startY = e.touches[0].clientY;
    currentY = startY;
    isDragging = true;
    content.classList.add('dragging');
  }, { passive: true });

  content.addEventListener('touchmove', (e) => {
    if (!isDragging) return;
    currentY = e.touches[0].clientY;
    const deltaY = currentY - startY;
    if (deltaY > 0) {
      content.style.transform = `translateY(${deltaY}px)`;
      content.style.opacity = `${Math.max(0.45, 1 - deltaY / 380)}`;
    }
  }, { passive: true });

  const endDrag = () => {
    if (!isDragging) return;
    isDragging = false;
    content.classList.remove('dragging');
    const deltaY = currentY - startY;

    if (deltaY > 95) {
      content.style.transform = 'translateY(100%)';
      content.style.opacity = '0';
      setTimeout(() => {
        modal.classList.add('hidden');
        content.style.transform = '';
        content.style.opacity = '';
      }, 180);
    } else {
      content.style.transform = '';
      content.style.opacity = '';
    }
  };

  content.addEventListener('touchend', endDrag);
  content.addEventListener('touchcancel', endDrag);
}

// --- JOURNAL TAB ---
async function renderJournal() {
  const container = document.getElementById('journal-timeline-container');
  const labelChipsContainer = document.getElementById('journal-label-chips');
  const weekStripContainer = document.getElementById('journal-week-strip');
  const headingEl = document.getElementById('journal-selected-day-heading');
  const datePickerEl = document.getElementById('journal-date-picker');
  if (!container) return;

  window.cachedPeople = await getAll('people');
  const allLogs = await getAllDayLogs();
  const todayObj = getTodayLocal();
  if (!journalSelectedDateStr) {
    journalSelectedDateStr = toIsoDateStr(todayObj);
  }
  if (datePickerEl && datePickerEl.value !== journalSelectedDateStr) {
    datePickerEl.value = journalSelectedDateStr;
  }

  const normalizedRecords = allLogs
    .map(rec => ({
      date: rec.date,
      secDateKey: rec.secDateKey || getSecondaryCalendarKey(parseLocalDate(rec.date)),
      entries: normalizeDayLogEntries(rec)
    }))
    .filter(rec => rec.entries.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date));

  const datesWithLogsSet = new Set(normalizedRecords.map(r => r.date));

  const selectedDateObj = parseLocalDate(journalSelectedDateStr);
  const weekStartObj = getSundayOfWeek(selectedDateObj);
  const shortDow = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  if (weekStripContainer) {
    let stripHtml = '';
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStartObj.getFullYear(), weekStartObj.getMonth(), weekStartObj.getDate() + i);
      const dStr = toIsoDateStr(d);
      const isSelected = dStr === journalSelectedDateStr;
      const hasLogs = datesWithLogsSet.has(dStr);
      stripHtml += `
        <button type="button" class="journal-day-pill ${isSelected ? 'selected' : ''} ${hasLogs ? 'has-logs' : ''}" onclick="selectJournalDate('${dStr}')">
          <span class="j-dow">${shortDow[i]}</span>
          <span class="j-num">${d.getDate()}</span>
          <span class="j-dot"></span>
        </button>
      `;
    }
    weekStripContainer.innerHTML = stripHtml;
  }

  const allLabelsSet = new Set(['General']);
  normalizedRecords.forEach(rec => {
    rec.entries.forEach(e => {
      if (e.label) allLabelsSet.add(e.label);
    });
  });

  if (labelChipsContainer) {
    const labelsArr = Array.from(allLabelsSet);
    const isAllSelected = journalSelectedLabels.length === 0;
    labelChipsContainer.innerHTML = [
      `<button type="button" class="chip ${isAllSelected ? 'active' : ''}" onclick="toggleJournalLabelFilter('All')">All</button>`,
      ...labelsArr.map(lbl => {
        const active = journalSelectedLabels.includes(lbl);
        return `<button type="button" class="chip ${active ? 'active' : ''}" onclick="toggleJournalLabelFilter('${escapeJsArg(lbl)}')">${escapeHtml(lbl)}</button>`;
      })
    ].join('');
  }

  const isLabelFilterActive = journalSelectedLabels.length > 0;
  if (headingEl) {
    if (isLabelFilterActive) {
      headingEl.textContent = `Filtered by: ${journalSelectedLabels.join(', ')}`;
    } else {
      headingEl.textContent = selectedDateObj.toLocaleDateString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
      });
    }
  }

  let itemsToRender = [];
  if (isLabelFilterActive) {
    normalizedRecords.forEach(rec => {
      rec.entries.forEach((entry, idx) => {
        const entryLabel = entry.label || 'General';
        if (journalSelectedLabels.includes(entryLabel)) {
          itemsToRender.push({
            date: rec.date,
            secDateKey: rec.secDateKey,
            index: idx,
            entry
          });
        }
      });
    });
  } else {
    const selectedDayRecord = normalizedRecords.find(r => r.date === journalSelectedDateStr);
    if (selectedDayRecord) {
      selectedDayRecord.entries.forEach((entry, idx) => {
        itemsToRender.push({
          date: selectedDayRecord.date,
          secDateKey: selectedDayRecord.secDateKey,
          index: idx,
          entry
        });
      });
    }
  }

  if (!itemsToRender.length) {
    container.innerHTML = isLabelFilterActive
      ? '<p class="text-muted" style="font-size:13px;">No journal entries match the selected label(s).</p>'
      : '<p class="text-muted" style="font-size:13px;">No logs recorded for this day. Tap "+ Log" above to write one.</p>';
    return;
  }

  container.innerHTML = '';
  itemsToRender.forEach(({ date, secDateKey, index, entry }) => {
    const timeStr = formatLogEntryTimestamp(entry.createdAt);
    const dateChipHtml = isLabelFilterActive
      ? `<span class="journal-entry-date-chip">${escapeHtml(formatLogDateBadge(date, entry.createdAt))}</span>`
      : '';
    const itemDiv = document.createElement('div');
    itemDiv.className = 'journal-timeline-item';
    itemDiv.innerHTML = `
      <div class="journal-timeline-node">${escapeHtml(timeStr)}</div>
      <div class="journal-entry-card" title="Long-press for Edit or Delete options">
        <div class="day-log-entry-header">
          <span class="journal-label-badge">${escapeHtml(entry.label || 'General')}</span>
          ${dateChipHtml}
        </div>
        <div class="journal-entry-text">${renderTextWithMentions(entry.text)}</div>
      </div>
    `;
    const cardEl = itemDiv.querySelector('.journal-entry-card');
    if (cardEl) {
      addLongPressHandler(cardEl, () => openActionModal('dayLog', { date, secDateKey, index, entry }));
    }
    container.appendChild(itemDiv);
  });
}

function selectJournalDate(dateStr) {
  journalSelectedDateStr = dateStr;
  renderJournal();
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

// --- PEOPLE TAB & UNIFIED DIRECT-IN-BOX PROFILE MODAL ---
function generateNextPersonCode(existingPeople) {
  let maxNum = 0;
  existingPeople.forEach(p => {
    const match = /^R(\d+)$/i.exec((p.code || '').trim());
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  return `R${String(maxNum + 1).padStart(4, '0')}`;
}

function getNormalizedPersonNotes(person) {
  if (Array.isArray(person.notesList)) {
    return person.notesList.map((n, idx) => ({
      id: n.id || `${person.id || 'p'}-${idx}-${n.createdAt || Date.now()}`,
      text: n.text || '',
      createdAt: n.createdAt || Date.now()
    }));
  }
  if (person.notes && String(person.notes).trim()) {
    return [{
      id: `${person.id || 'p'}-legacy`,
      text: String(person.notes).trim(),
      createdAt: Date.now()
    }];
  }
  return [];
}

function openFullPhoto(src, title) {
  if (!src) return;
  document.getElementById('photo-viewer-title').textContent = title || 'Photo';
  document.getElementById('photo-viewer-img').src = src;
  document.getElementById('photo-viewer-modal').classList.remove('hidden');
}

function handlePersonPhotoInputChange(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    editingPersonPhoto = ev.target.result;
    const preview = document.getElementById('person-photo-preview');
    preview.innerHTML = `<img src="${editingPersonPhoto}" alt="Preview">`;
    preview.querySelector('img').addEventListener('click', () => openFullPhoto(editingPersonPhoto, 'Photo Preview'));
  };
  reader.readAsDataURL(file);
}

function resetPersonFormForCreate() {
  document.getElementById('person-form').reset();
  document.getElementById('person-id').value = '';
  document.getElementById('person-serial-code').value = '';
  document.getElementById('person-form-heading').textContent = 'Add Person';
  document.getElementById('save-person-btn').textContent = 'Save Person';
  editingPersonPhoto = null;
  document.getElementById('person-photo-preview').innerHTML = '';
  document.getElementById('phones-container').innerHTML = '';
  document.getElementById('emails-container').innerHTML = '';
  document.getElementById('relationships-container').innerHTML = '';

  const remCheck = document.getElementById('person-reminder-enabled');
  const remDays = document.getElementById('person-reminder-days');
  if (remCheck) remCheck.checked = false;
  if (remDays) {
    remDays.value = '30';
    remDays.disabled = true;
  }

  addDynamicField('phones-container', 'phone', '');
  addDynamicField('emails-container', 'email', '');
  setDropdownValue('person-type-search', 'person-type', customPersonTypes[0] || 'General');
}

function addDynamicField(containerId, type, value = '') {
  const container = document.getElementById(containerId);
  const div = document.createElement('div');
  div.className = 'dynamic-row';
  div.innerHTML = `
    <input type="${type === 'email' ? 'email' : 'text'}" class="dyn-${type}" value="${escapeHtml(value)}" placeholder="${type === 'email' ? 'email@example.com' : '+1 234 567 890'}">
    <button type="button" class="btn-danger btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  container.appendChild(div);
}

async function addRelationshipField(targetId = '', relName = '') {
  const people = await getAll('people');
  const currentId = document.getElementById('person-id').value;
  const container = document.getElementById('relationships-container');
  const div = document.createElement('div');
  div.className = 'dynamic-row';

  const options = people
    .filter(p => p.id != currentId)
    .map(p => `<option value="${p.id}" ${p.id == targetId ? 'selected' : ''}>${escapeHtml(p.name)}</option>`)
    .join('');

  div.innerHTML = `
    <select class="rel-person-select">
      <option value="">-- Select Person --</option>
      ${options}
    </select>
    <input type="text" class="rel-type-input" value="${escapeHtml(relName)}" placeholder="e.g., Spouse, Brother...">
    <button type="button" class="btn-danger btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  container.appendChild(div);
}

async function handlePersonSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('person-id').value;
  const people = await getAll('people');
  const phones = Array.from(document.querySelectorAll('.dyn-phone')).map(i => i.value.trim()).filter(Boolean);
  const emails = Array.from(document.querySelectorAll('.dyn-email')).map(i => i.value.trim()).filter(Boolean);

  const relationships = Array.from(document.querySelectorAll('#relationships-container .dynamic-row')).map(row => ({
    targetId: row.querySelector('.rel-person-select').value,
    relName: row.querySelector('.rel-type-input').value.trim()
  })).filter(r => r.targetId);

  const typeSearchVal = document.getElementById('person-type-search')?.value.trim();
  const personTypeVal = document.getElementById('person-type')?.value || typeSearchVal || 'General';
  if (personTypeVal && !customPersonTypes.includes(personTypeVal)) {
    customPersonTypes.push(personTypeVal);
  }

  let existingNotesList = [];
  let previousRelationships = [];
  let code = document.getElementById('person-serial-code').value;
  if (id) {
    const existing = people.find(p => p.id == parseInt(id, 10));
    if (existing) {
      existingNotesList = getNormalizedPersonNotes(existing);
      previousRelationships = Array.isArray(existing.relationships) ? existing.relationships : [];
      if (!code && existing.code) code = existing.code;
    }
  }
  if (!code) {
    code = generateNextPersonCode(people);
  }

  const initialNote = document.getElementById('person-notes').value.trim();
  if (initialNote) {
    if (!id) {
      existingNotesList = [{ id: `${Date.now()}-init`, text: initialNote, createdAt: Date.now() }];
    } else if (!existingNotesList.length) {
      existingNotesList = [{ id: `${Date.now()}-init`, text: initialNote, createdAt: Date.now() }];
    }
  }

  const reminderEnabled = Boolean(document.getElementById('person-reminder-enabled')?.checked);
  const reminderDays = parseInt(document.getElementById('person-reminder-days')?.value, 10) || 30;

  const personObj = {
    code,
    name: document.getElementById('person-name').value.trim(),
    type: personTypeVal,
    photo: editingPersonPhoto,
    phones,
    emails,
    relationships,
    reminderEnabled,
    reminderDays,
    notes: existingNotesList.map(n => n.text).join('\n'),
    notesList: existingNotesList
  };
  if (id) personObj.id = parseInt(id, 10);

  const savedId = await saveItem('people', personObj);
  if (!personObj.id && savedId) personObj.id = savedId;

  await syncPersonReminder(personObj);
  await syncBidirectionalRelationships(personObj, previousRelationships);

  resetPersonFormForCreate();
  document.getElementById('add-person-modal')?.classList.add('hidden');
  renderPeople();
  renderReminders();
  renderHome();
}

async function renderPeople() {
  const people = await getAll('people');
  const reminders = await getAll('reminders');
  const events = await getAll('events');
  window.cachedPeople = people;

  const remByPersonId = new Map();
  reminders.forEach(r => {
    if (r && r.linkedPersonId !== undefined && r.linkedPersonId !== null) {
      remByPersonId.set(String(r.linkedPersonId), r);
    }
  });

  customPersonTypes = [...new Set(['General', ...people.map(p => p.type).filter(Boolean), ...customPersonTypes])];
  const typeChips = document.getElementById('person-type-chips');
  if (typeChips) {
    typeChips.innerHTML = ['All', ...customPersonTypes].map(t => `
      <div class="chip ${currentPersonType === t ? 'active' : ''}" onclick="selectPersonType('${escapeJsArg(t)}')">${escapeHtml(t)}</div>
    `).join('');
  }

  const filtered = people.filter(p => {
    const matchesType = currentPersonType === 'All' || (p.type || 'General') === currentPersonType;
    if (!matchesType) return false;
    if (!peopleSearchQuery) return true;
    const inName = (p.name || '').toLowerCase().includes(peopleSearchQuery);
    const inCode = (p.code || '').toLowerCase().includes(peopleSearchQuery);
    const inType = (p.type || '').toLowerCase().includes(peopleSearchQuery);
    return inName || inCode || inType;
  });

  const list = document.getElementById('people-list');
  list.innerHTML = '';

  if (!filtered.length) {
    list.innerHTML = '<div class="text-muted" style="font-size:13px; padding:4px 0;">No people match this view.</div>';
    return;
  }

  filtered.forEach(p => {
    const item = document.createElement('div');
    item.className = 'person-row-card';
    const initial = (p.name || '?').trim().charAt(0).toUpperCase();
    const avatarHtml = p.photo
      ? `<img src="${p.photo}" class="photo-avatar clickable-photo" alt="${escapeHtml(p.name)}">`
      : `<div class="photo-avatar">${escapeHtml(initial)}</div>`;

    const primaryPhone = p.phones && p.phones.length ? p.phones[0] : '';
    const primaryEmail = p.emails && p.emails.length ? p.emails[0] : '';

    const linkedRem = remByPersonId.get(String(p.id));
    const scoreBadgeHtml = (p.reminderEnabled && linkedRem)
      ? `<span class="person-score-pill" data-rem-id="${linkedRem.id}" title="View completion calendar">${getReminderCompletionScoreThroughYesterday(linkedRem)}%</span>`
      : '';

    const pNameLower = (p.name || '').trim().toLowerCase();
    const hasReminder = Boolean(p.reminderEnabled || linkedRem);
    const hasBirthday = events.some(ev => {
      const evType = (ev.type || '').toLowerCase();
      if (!evType.includes('birthday')) return false;
      const evPersons = Array.isArray(ev.persons) ? ev.persons.map(n => String(n).trim().toLowerCase()) : [];
      return evPersons.includes(pNameLower);
    });
    const hasAnniversary = events.some(ev => {
      const evType = (ev.type || '').toLowerCase();
      if (!evType.includes('anniversary') || evType.includes('death')) return false;
      const evPersons = Array.isArray(ev.persons) ? ev.persons.map(n => String(n).trim().toLowerCase()) : [];
      return evPersons.includes(pNameLower);
    });

    item.innerHTML = `
      <div class="person-card-header">
        ${avatarHtml}
        <div style="min-width:0;">
          <div class="item-title" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(p.name)}</div>
          <div class="item-details">${escapeHtml(p.code || '')}</div>
          <div class="person-rba-row" title="R: Reminder, B: Birthday, A: Anniversary">
            <span class="rba-circle ${hasReminder ? 'active-r' : ''}">R</span>
            <span class="rba-circle ${hasBirthday ? 'active-b' : ''}">B</span>
            <span class="rba-circle ${hasAnniversary ? 'active-a' : ''}">A</span>
          </div>
        </div>
      </div>
      <div class="person-right-actions">
        <div class="person-top-badges">
          ${scoreBadgeHtml}
          <span class="person-rel-badge">${escapeHtml(p.type || 'General')}</span>
        </div>
        <div class="quick-contact-icons">
          <a href="${primaryPhone ? `tel:${encodeURIComponent(primaryPhone)}` : '#'}" class="quick-icon-pill ${primaryPhone ? '' : 'disabled'}" title="Call" onclick="event.stopPropagation()">&#128222;</a>
          <a href="${primaryEmail ? `mailto:${encodeURIComponent(primaryEmail)}` : '#'}" class="quick-icon-pill ${primaryEmail ? '' : 'disabled'}" title="Email" onclick="event.stopPropagation()">&#9993;</a>
        </div>
      </div>
    `;

    const scoreBadge = item.querySelector('.person-score-pill');
    if (scoreBadge) {
      scoreBadge.addEventListener('click', (e) => {
        e.stopPropagation();
        openReminderHabitCalendar(Number(scoreBadge.dataset.remId));
      });
    }

    const avatarImg = item.querySelector('img.photo-avatar');
    if (avatarImg) {
      avatarImg.addEventListener('click', (e) => {
        e.stopPropagation();
        openFullPhoto(p.photo, p.name);
      });
    }

    item.addEventListener('click', () => {
      isPersonDetailEditing = false;
      personEditDraft = null;
      showPersonDetails(p.id);
    });
    addLongPressHandler(item, () => openActionModal('people', p));
    list.appendChild(item);
  });
}

function selectPersonType(t) {
  currentPersonType = t;
  renderPeople();
}

function addPersonTypePrompt(prefill = '') {
  const name = prompt('Enter new person type:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customPersonTypes.includes(clean)) customPersonTypes.push(clean);
    currentPersonType = clean;
    setDropdownValue('person-type-search', 'person-type', clean);
    renderPeople();
  }
}

function createPersonEditDraft(person) {
  return {
    name: person.name || '',
    type: person.type || 'General',
    photo: person.photo || null,
    reminderEnabled: Boolean(person.reminderEnabled),
    reminderDays: [7, 15, 30, 90].includes(parseInt(person.reminderDays, 10)) ? parseInt(person.reminderDays, 10) : 30,
    phones: Array.isArray(person.phones) && person.phones.length ? [...person.phones] : [''],
    emails: Array.isArray(person.emails) && person.emails.length ? [...person.emails] : [''],
    relationships: Array.isArray(person.relationships)
      ? person.relationships.map(r => ({ targetId: String(r.targetId || ''), relName: r.relName || '' }))
      : []
  };
}

function syncDraftFromPersonDetailDOM() {
  if (!personEditDraft) return;
  const nameEl = document.getElementById('detail-edit-name');
  if (nameEl) personEditDraft.name = nameEl.value;
  const typeEl = document.getElementById('detail-edit-type');
  if (typeEl) personEditDraft.type = typeEl.value || 'General';
  const remCheckEl = document.getElementById('detail-edit-rem-enabled');
  if (remCheckEl) personEditDraft.reminderEnabled = remCheckEl.checked;
  const remDaysEl = document.getElementById('detail-edit-rem-days');
  if (remDaysEl) personEditDraft.reminderDays = parseInt(remDaysEl.value, 10) || 30;

  const phoneInputs = document.querySelectorAll('#detail-edit-phones .detail-phone-input');
  if (phoneInputs.length) {
    personEditDraft.phones = Array.from(phoneInputs).map(inp => inp.value);
  }
  const emailInputs = document.querySelectorAll('#detail-edit-emails .detail-email-input');
  if (emailInputs.length) {
    personEditDraft.emails = Array.from(emailInputs).map(inp => inp.value);
  }
  const relRows = document.querySelectorAll('#detail-edit-rels .detail-rel-row');
  if (relRows.length || document.getElementById('detail-edit-rels')) {
    personEditDraft.relationships = Array.from(relRows).map(row => ({
      targetId: row.querySelector('.detail-rel-target')?.value || '',
      relName: row.querySelector('.detail-rel-label')?.value || ''
    }));
  }
}

async function showPersonDetails(id) {
  activeDetailPersonId = id;
  const people = await getAll('people');
  const p = people.find(person => person.id == id);
  if (!p) return;

  if (isPersonDetailEditing && !personEditDraft) {
    personEditDraft = createPersonEditDraft(p);
  }

  const body = document.getElementById('person-details-body');
  const notesList = getNormalizedPersonNotes(p);
  const currentPhoto = isPersonDetailEditing && personEditDraft ? personEditDraft.photo : p.photo;

  const photoHtml = currentPhoto
    ? `<img src="${currentPhoto}" id="detail-person-photo" class="photo-avatar clickable-photo" style="width:68px; height:68px;" alt="${escapeHtml(p.name)}">`
    : `<div class="photo-avatar" style="width:68px; height:68px; font-size:26px;">${escapeHtml((p.name || '?').trim().charAt(0).toUpperCase())}</div>`;

  if (!isPersonDetailEditing) {
    const phonesHtml = p.phones && p.phones.length
      ? p.phones.map(ph => `<div><a href="tel:${encodeURIComponent(ph)}" class="contact-link">${escapeHtml(ph)}</a></div>`).join('')
      : '<div class="text-muted" style="font-size:13px;">None</div>';

    const emailsHtml = p.emails && p.emails.length
      ? p.emails.map(em => `<div><a href="mailto:${encodeURIComponent(em)}" class="contact-link">${escapeHtml(em)}</a></div>`).join('')
      : '<div class="text-muted" style="font-size:13px;">None</div>';

    const relsHtml = p.relationships && p.relationships.length
      ? p.relationships.map(r => {
          const target = people.find(tp => tp.id == r.targetId);
          return target
            ? `<div>${escapeHtml(r.relName)}: <span class="rel-link" onclick="showPersonDetails(${target.id})">${escapeHtml(target.name)}</span></div>`
            : '';
        }).join('')
      : '<div class="text-muted" style="font-size:13px;">None</div>';

    const notesHtml = notesList.length
      ? notesList.map((n, idx) => `
          <div class="person-note-item" data-note-idx="${idx}">
            <div style="white-space:pre-wrap; user-select:text;">${escapeHtml(n.text)}</div>
          </div>
        `).join('')
      : '<p class="text-muted" style="font-size:13px;">No notes added.</p>';

    const cadenceLabel = p.reminderEnabled ? `Every ${p.reminderDays || 30} days` : 'Off';

    body.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px; padding-right:24px;">
        <div style="display:flex; align-items:center; gap:12px; min-width:0;">
          ${photoHtml}
          <div style="min-width:0;">
            <h2 style="margin-bottom:2px;">${escapeHtml(p.name)}</h2>
            <div class="person-code-subline">${escapeHtml(p.code || '')} &bull; ${escapeHtml(p.type || 'General')}</div>
          </div>
        </div>
        <button type="button" id="enter-person-edit-btn" class="btn btn-secondary btn-sm">Edit</button>
      </div>

      <div class="person-box-section">
        <h4>Phones</h4>
        ${phonesHtml}
      </div>

      <div class="person-box-section">
        <h4>Emails</h4>
        ${emailsHtml}
      </div>

      <div class="person-box-section">
        <h4>Relationships</h4>
        ${relsHtml}
      </div>

      <div class="person-box-section">
        <h4>Reminder (Alert)</h4>
        <div style="font-size:13px;">${escapeHtml(cadenceLabel)}</div>
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Notes (${notesList.length})</h4>
          <button type="button" id="toggle-add-person-note-btn" class="plus-mini-btn" title="Add Note">+</button>
        </div>
        <div id="new-person-note-form" class="hidden" style="margin:8px 0;">
          <textarea id="new-person-note-textarea" rows="2" placeholder="Write a note for ${escapeHtml(p.name)}..."></textarea>
          <div class="day-log-actions">
            <button type="button" id="save-new-person-note-btn" class="btn btn-mint btn-sm">Save Note</button>
            <button type="button" id="cancel-new-person-note-btn" class="btn btn-secondary btn-sm">Cancel</button>
          </div>
        </div>
        <div id="person-notes-list">${notesHtml}</div>
      </div>
    `;

    const detailPhoto = document.getElementById('detail-person-photo');
    if (detailPhoto && p.photo) {
      detailPhoto.addEventListener('click', () => openFullPhoto(p.photo, p.name));
    }

    document.getElementById('enter-person-edit-btn')?.addEventListener('click', () => {
      isPersonDetailEditing = true;
      personEditDraft = createPersonEditDraft(p);
      showPersonDetails(p.id);
    });

    body.querySelectorAll('.person-note-item').forEach(noteEl => {
      const idx = parseInt(noteEl.dataset.noteIdx, 10);
      addLongPressHandler(noteEl, () => openActionModal('personNote', { personId: p.id, index: idx, note: notesList[idx] }));
    });

    document.getElementById('toggle-add-person-note-btn').addEventListener('click', () => {
      const form = document.getElementById('new-person-note-form');
      form.classList.toggle('hidden');
      if (!form.classList.contains('hidden')) {
        document.getElementById('new-person-note-textarea').focus();
      }
    });

    document.getElementById('cancel-new-person-note-btn').addEventListener('click', () => {
      document.getElementById('new-person-note-form').classList.add('hidden');
    });

    document.getElementById('save-new-person-note-btn').addEventListener('click', async () => {
      const text = document.getElementById('new-person-note-textarea').value.trim();
      if (!text) return;
      notesList.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        createdAt: Date.now()
      });
      p.notesList = notesList;
      p.notes = notesList.map(n => n.text).join('\n');
      await saveItem('people', p);
      renderPeople();
      await showPersonDetails(p.id);
    });
  } else {
    const draft = personEditDraft;
    const allTypes = [...new Set(['General', ...customPersonTypes, draft.type])];
    const typeOptsHtml = allTypes.map(t => `<option value="${escapeHtml(t)}" ${t === draft.type ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('');

    const phonesEditHtml = draft.phones.map((ph, idx) => `
      <div class="dynamic-row">
        <input type="text" class="detail-phone-input" value="${escapeHtml(ph)}" placeholder="+1 234 567 890">
        <button type="button" class="btn-danger btn-sm" onclick="removePersonDetailField('phones', ${idx})">X</button>
      </div>
    `).join('');

    const emailsEditHtml = draft.emails.map((em, idx) => `
      <div class="dynamic-row">
        <input type="email" class="detail-email-input" value="${escapeHtml(em)}" placeholder="email@example.com">
        <button type="button" class="btn-danger btn-sm" onclick="removePersonDetailField('emails', ${idx})">X</button>
      </div>
    `).join('');

    const otherPeople = people.filter(op => op.id != p.id);
    const relsEditHtml = draft.relationships.map((rel, idx) => {
      const opts = otherPeople.map(op => `<option value="${op.id}" ${String(op.id) === String(rel.targetId) ? 'selected' : ''}>${escapeHtml(op.name)}</option>`).join('');
      return `
        <div class="dynamic-row detail-rel-row">
          <select class="detail-rel-target">
            <option value="">-- Person --</option>
            ${opts}
          </select>
          <input type="text" class="detail-rel-label" value="${escapeHtml(rel.relName)}" placeholder="Relation...">
          <button type="button" class="btn-danger btn-sm" onclick="removePersonDetailField('relationships', ${idx})">X</button>
        </div>
      `;
    }).join('');

    const notesHtml = notesList.length
      ? notesList.map((n, idx) => `
          <div class="person-note-item" data-note-idx="${idx}">
            <div style="white-space:pre-wrap; user-select:text;">${escapeHtml(n.text)}</div>
          </div>
        `).join('')
      : '<p class="text-muted" style="font-size:13px;">No notes added.</p>';

    body.innerHTML = `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; padding-right:24px;">
        <h2 style="margin:0;">Edit Profile</h2>
        <div style="display:flex; gap:6px;">
          <button type="button" id="cancel-person-edit-btn" class="btn btn-secondary btn-sm">Cancel</button>
          <button type="button" id="save-person-edit-btn" class="btn btn-mint btn-sm">Save</button>
        </div>
      </div>

      <div class="person-box-section">
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
          ${photoHtml}
          <div style="flex:1;">
            <label style="font-size:11px; font-weight:600; color:var(--text-muted); display:block; margin-bottom:4px;">Change Photo</label>
            <input type="file" id="detail-edit-photo-input" accept="image/*" style="padding:6px 8px; font-size:12px;">
          </div>
        </div>
        <div class="form-row-2col">
          <div>
            <label style="font-size:11px; font-weight:600; color:var(--text-muted); display:block; margin-bottom:4px;">Full Name</label>
            <input type="text" id="detail-edit-name" value="${escapeHtml(draft.name)}" placeholder="Full Name">
          </div>
          <div>
            <label style="font-size:11px; font-weight:600; color:var(--text-muted); display:block; margin-bottom:4px;">Type</label>
            <select id="detail-edit-type">${typeOptsHtml}</select>
          </div>
        </div>
      </div>

      <div class="person-box-section">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <h4 style="margin:0;">Phones</h4>
          <button type="button" class="btn-sm" onclick="addPersonDetailField('phones')">+ Add</button>
        </div>
        <div id="detail-edit-phones">${phonesEditHtml}</div>
      </div>

      <div class="person-box-section">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <h4 style="margin:0;">Emails</h4>
          <button type="button" class="btn-sm" onclick="addPersonDetailField('emails')">+ Add</button>
        </div>
        <div id="detail-edit-emails">${emailsEditHtml}</div>
      </div>

      <div class="person-box-section">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <h4 style="margin:0;">Relationships</h4>
          <button type="button" class="btn-sm" onclick="addPersonDetailField('relationships')">+ Add</button>
        </div>
        <div id="detail-edit-rels">${relsEditHtml}</div>
      </div>

      <div class="person-box-section">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
          <label class="checkbox-inline" for="detail-edit-rem-enabled">
            <input type="checkbox" id="detail-edit-rem-enabled" ${draft.reminderEnabled ? 'checked' : ''}>
            <span>Reminder (Alert)</span>
          </label>
          <select id="detail-edit-rem-days" class="compact-days-select" ${draft.reminderEnabled ? '' : 'disabled'}>
            <option value="7" ${draft.reminderDays === 7 ? 'selected' : ''}>7 days</option>
            <option value="15" ${draft.reminderDays === 15 ? 'selected' : ''}>15 days</option>
            <option value="30" ${draft.reminderDays === 30 ? 'selected' : ''}>30 days</option>
            <option value="90" ${draft.reminderDays === 90 ? 'selected' : ''}>90 days</option>
          </select>
        </div>
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Notes (${notesList.length})</h4>
          <button type="button" id="toggle-add-person-note-btn" class="plus-mini-btn" title="Add Note">+</button>
        </div>
        <div id="new-person-note-form" class="hidden" style="margin:8px 0;">
          <textarea id="new-person-note-textarea" rows="2" placeholder="Write a note for ${escapeHtml(p.name)}..."></textarea>
          <div class="day-log-actions">
            <button type="button" id="save-new-person-note-btn" class="btn btn-mint btn-sm">Save Note</button>
            <button type="button" id="cancel-new-person-note-btn" class="btn btn-secondary btn-sm">Cancel</button>
          </div>
        </div>
        <div id="person-notes-list">${notesHtml}</div>
      </div>
    `;

    document.getElementById('detail-edit-photo-input')?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      syncDraftFromPersonDetailDOM();
      const reader = new FileReader();
      reader.onload = (ev) => {
        personEditDraft.photo = ev.target.result;
        showPersonDetails(p.id);
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('detail-edit-rem-enabled')?.addEventListener('change', (e) => {
      const daysSel = document.getElementById('detail-edit-rem-days');
      if (daysSel) daysSel.disabled = !e.target.checked;
    });

    document.getElementById('cancel-person-edit-btn')?.addEventListener('click', () => {
      isPersonDetailEditing = false;
      personEditDraft = null;
      showPersonDetails(p.id);
    });

    document.getElementById('save-person-edit-btn')?.addEventListener('click', async () => {
      syncDraftFromPersonDetailDOM();
      const cleanName = personEditDraft.name.trim();
      if (!cleanName) {
        alert('Name cannot be empty.');
        return;
      }

      const previousRelationships = Array.isArray(p.relationships) ? p.relationships : [];
      p.name = cleanName;
      p.type = personEditDraft.type || 'General';
      if (!customPersonTypes.includes(p.type)) customPersonTypes.push(p.type);
      p.photo = personEditDraft.photo;
      p.phones = personEditDraft.phones.map(s => s.trim()).filter(Boolean);
      p.emails = personEditDraft.emails.map(s => s.trim()).filter(Boolean);
      p.relationships = personEditDraft.relationships
        .map(r => ({ targetId: r.targetId, relName: (r.relName || '').trim() || 'Related' }))
        .filter(r => r.targetId);
      p.reminderEnabled = Boolean(personEditDraft.reminderEnabled);
      p.reminderDays = [7, 15, 30, 90].includes(personEditDraft.reminderDays) ? personEditDraft.reminderDays : 30;

      await saveItem('people', p);
      await syncPersonReminder(p);
      await syncBidirectionalRelationships(p, previousRelationships);

      isPersonDetailEditing = false;
      personEditDraft = null;
      renderPeople();
      renderReminders();
      renderHome();
      await showPersonDetails(p.id);
    });

    body.querySelectorAll('.person-note-item').forEach(noteEl => {
      const idx = parseInt(noteEl.dataset.noteIdx, 10);
      addLongPressHandler(noteEl, () => openActionModal('personNote', { personId: p.id, index: idx, note: notesList[idx] }));
    });

    document.getElementById('toggle-add-person-note-btn')?.addEventListener('click', () => {
      const form = document.getElementById('new-person-note-form');
      form?.classList.toggle('hidden');
      if (form && !form.classList.contains('hidden')) {
        document.getElementById('new-person-note-textarea')?.focus();
      }
    });

    document.getElementById('cancel-new-person-note-btn')?.addEventListener('click', () => {
      document.getElementById('new-person-note-form')?.classList.add('hidden');
    });

    document.getElementById('save-new-person-note-btn')?.addEventListener('click', async () => {
      const text = document.getElementById('new-person-note-textarea')?.value.trim();
      if (!text) return;
      notesList.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
        createdAt: Date.now()
      });
      p.notesList = notesList;
      p.notes = notesList.map(n => n.text).join('\n');
      await saveItem('people', p);
      renderPeople();
      await showPersonDetails(p.id);
    });
  }

  document.getElementById('person-details-modal').classList.remove('hidden');
}

function addPersonDetailField(fieldKey) {
  syncDraftFromPersonDetailDOM();
  if (!personEditDraft) return;
  if (fieldKey === 'phones') personEditDraft.phones.push('');
  else if (fieldKey === 'emails') personEditDraft.emails.push('');
  else if (fieldKey === 'relationships') personEditDraft.relationships.push({ targetId: '', relName: '' });
  if (activeDetailPersonId) showPersonDetails(activeDetailPersonId);
}

function removePersonDetailField(fieldKey, index) {
  syncDraftFromPersonDetailDOM();
  if (!personEditDraft || !Array.isArray(personEditDraft[fieldKey])) return;
  personEditDraft[fieldKey].splice(index, 1);
  if (activeDetailPersonId) showPersonDetails(activeDetailPersonId);
}

// --- SEARCHABLE DROPDOWNS FOR PEOPLE ---
function setupTaskPersonSearch() {
  const searchInput = document.getElementById('task-assigned-search');
  const hiddenInput = document.getElementById('task-assigned');
  const resultsDiv = document.getElementById('task-assigned-results');

  const renderTaskPersonMatches = (q = '') => {
    const people = window.cachedPeople || [];
    const filtered = q
      ? people.filter(p => (p.name || '').toLowerCase().includes(q) || (p.code || '').toLowerCase().includes(q))
      : people;
    if (filtered.length === 0) {
      resultsDiv.innerHTML = '<div class="search-result-item text-muted">No matches</div>';
    } else {
      resultsDiv.innerHTML = filtered.map(p => `
        <div class="search-result-item" data-id="${p.id}" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} <span class="text-muted">(${escapeHtml(p.code || '')})</span></div>
      `).join('');
      resultsDiv.querySelectorAll('.search-result-item[data-id]').forEach(el => {
        el.addEventListener('click', () => {
          hiddenInput.value = el.dataset.id;
          searchInput.value = el.dataset.name;
          resultsDiv.classList.add('hidden');
        });
      });
    }
    resultsDiv.classList.remove('hidden');
  };

  searchInput.addEventListener('focus', () => renderTaskPersonMatches(searchInput.value.toLowerCase().trim()));
  searchInput.addEventListener('input', () => {
    const q = searchInput.value.toLowerCase().trim();
    if (!q) {
      hiddenInput.value = '';
    }
    renderTaskPersonMatches(q);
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

  const renderEventPersonMatches = (q = '') => {
    const people = window.cachedPeople || [];
    const filtered = people.filter(p => !selectedEventPersons.includes(p.name) && (!q || (p.name || '').toLowerCase().includes(q) || (p.code || '').toLowerCase().includes(q)));
    if (filtered.length === 0) {
      resultsDiv.innerHTML = '<div class="search-result-item text-muted">No matches</div>';
    } else {
      resultsDiv.innerHTML = filtered.map(p => `
        <div class="search-result-item" data-name="${escapeHtml(p.name)}">${escapeHtml(p.name)} <span class="text-muted">(${escapeHtml(p.code || '')})</span></div>
      `).join('');
      resultsDiv.querySelectorAll('.search-result-item[data-name]').forEach(el => {
        el.addEventListener('click', () => {
          selectedEventPersons.push(el.dataset.name);
          renderEventPersonTags();
          searchInput.value = '';
          resultsDiv.classList.add('hidden');
        });
      });
    }
    resultsDiv.classList.remove('hidden');
  };

  searchInput.addEventListener('focus', () => renderEventPersonMatches(searchInput.value.toLowerCase().trim()));
  searchInput.addEventListener('input', () => {
    renderEventPersonMatches(searchInput.value.toLowerCase().trim());
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.searchable-multi-select')) {
      resultsDiv.classList.add('hidden');
    }
  });
}

function renderEventPersonTags() {
  const container = document.getElementById('event-selected-tags');
  container.innerHTML = selectedEventPersons.map(name => `
    <span class="tag-chip">${escapeHtml(name)} <span class="remove-tag" onclick="removeEventPerson('${escapeJsArg(name)}')">&times;</span></span>
  `).join('');
}

function removeEventPerson(name) {
  selectedEventPersons = selectedEventPersons.filter(p => p !== name);
  renderEventPersonTags();
}

// --- LONG PRESS & ACTION MODAL ---
function addLongPressHandler(element, callback) {
  let pressTimer = null;
  let startX = 0;
  let startY = 0;

  const start = (e) => {
    if (e.target && e.target.closest('button, input, textarea, select, a, .rel-link, .clickable-photo')) return;
    if (e.touches && e.touches.length) {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }
    pressTimer = setTimeout(() => {
      pressTimer = null;
      callback();
    }, 550);
  };

  const move = (e) => {
    if (!pressTimer || !e.touches || !e.touches.length) return;
    const dx = Math.abs(e.touches[0].clientX - startX);
    const dy = Math.abs(e.touches[0].clientY - startY);
    if (dx > 12 || dy > 12) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  const cancel = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  element.addEventListener('touchstart', start, { passive: true });
  element.addEventListener('touchmove', move, { passive: true });
  element.addEventListener('touchend', cancel);
  element.addEventListener('touchcancel', cancel);
  element.addEventListener('mousedown', start);
  element.addEventListener('mouseup', cancel);
  element.addEventListener('mouseleave', cancel);
}

function openActionModal(storeName, item) {
  selectedLongPressItem = { storeName, item };
  const titleEl = document.getElementById('action-modal-title');
  const dupBtn = document.getElementById('action-duplicate-btn');
  const editBtn = document.getElementById('action-edit-btn');
  const deleteBtn = document.getElementById('action-delete-btn');
  const createEventBtn = document.getElementById('action-create-event-btn');
  const hideAspectBtn = document.getElementById('action-hide-aspect-btn');
  const sortModeBtn = document.getElementById('action-sort-mode-btn');

  createEventBtn?.classList.add('hidden');
  hideAspectBtn?.classList.add('hidden');
  sortModeBtn?.classList.add('hidden');

  if (storeName === 'aspect') {
    if (titleEl) titleEl.textContent = `Aspect: ${item.name}`;
    editBtn?.classList.add('hidden');
    dupBtn?.classList.add('hidden');
    deleteBtn?.classList.add('hidden');
    hideAspectBtn?.classList.remove('hidden');
    sortModeBtn?.classList.remove('hidden');
    document.getElementById('action-modal').classList.remove('hidden');
    return;
  }

  editBtn?.classList.remove('hidden');
  deleteBtn?.classList.remove('hidden');

  if (storeName === 'dayLog') {
    if (titleEl) titleEl.textContent = `Log Entry (${item.entry?.label || 'General'})`;
  } else if (storeName === 'personNote') {
    if (titleEl) titleEl.textContent = 'Note Options';
  } else if (storeName === 'people') {
    if (titleEl) titleEl.textContent = item.name || 'Person Options';
    createEventBtn?.classList.remove('hidden');
  } else if (storeName === 'tasks') {
    if (titleEl) titleEl.textContent = item.title || 'Task Options';
    sortModeBtn?.classList.remove('hidden');
  } else if (storeName === 'reminders') {
    if (titleEl) titleEl.textContent = item.title || 'Reminder Options';
    sortModeBtn?.classList.remove('hidden');
  } else {
    if (titleEl) titleEl.textContent = item.title || item.name || item.type || 'Item Options';
  }

  if (dupBtn) {
    dupBtn.classList.toggle('hidden', storeName !== 'reminders');
  }

  document.getElementById('action-modal').classList.remove('hidden');
}

function handleLongPressCreateEvent() {
  if (!selectedLongPressItem || selectedLongPressItem.storeName !== 'people') return;
  const person = selectedLongPressItem.item;
  document.getElementById('action-modal').classList.add('hidden');

  document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  const eventsTabBtn = document.querySelector('.tab-btn[data-tab="events"]');
  if (eventsTabBtn) eventsTabBtn.classList.add('active');
  activeTab = 'events';
  document.getElementById('tab-events')?.classList.add('active');

  resetEventForm();
  if (person && person.name) {
    selectedEventPersons = [person.name];
    renderEventPersonTags();
  }
  document.getElementById('event-modal')?.classList.remove('hidden');
  renderEvents();
}

async function handleLongPressHideAspect() {
  if (!selectedLongPressItem || selectedLongPressItem.storeName !== 'aspect') return;
  const aspectName = selectedLongPressItem.item.name;
  document.getElementById('action-modal').classList.add('hidden');
  if (aspectName && !hiddenAspects.includes(aspectName)) {
    hiddenAspects.push(aspectName);
    await setMeta('hiddenAspects', hiddenAspects);
  }
  if (currentAspect === aspectName) {
    currentAspect = 'All';
  }
  renderReminders();
}

function handleLongPressSortMode() {
  if (!selectedLongPressItem) return;
  const { storeName } = selectedLongPressItem;
  document.getElementById('action-modal').classList.add('hidden');
  if (storeName === 'tasks') {
    isTaskReorderMode = true;
    renderTasks();
  } else if (storeName === 'reminders' || storeName === 'aspect') {
    isReminderReorderMode = true;
    renderReminders();
  }
}

async function handleLongPressDuplicate() {
  if (!selectedLongPressItem || selectedLongPressItem.storeName !== 'reminders') return;
  const orig = selectedLongPressItem.item;
  const copy = JSON.parse(JSON.stringify(orig));
  delete copy.id;
  copy.title = `${orig.title} (Copy)`;
  if (Array.isArray(copy.occurrences)) {
    copy.occurrences = copy.occurrences.map(occ => ({ date: occ.date, completed: false }));
  } else {
    copy.occurrences = generateReminderOccurrences(copy);
  }
  await saveItem('reminders', copy);
  document.getElementById('action-modal').classList.add('hidden');
  renderReminders();
  renderHome();
}

async function handleLongPressDelete() {
  if (!selectedLongPressItem) return;
  const { storeName, item } = selectedLongPressItem;

  if (storeName === 'dayLog') {
    const rec = await getDayLog(item.date);
    const entries = normalizeDayLogEntries(rec);
    entries.splice(item.index, 1);
    if (entries.length) {
      await putDayLogRecord({ date: item.date, secDateKey: item.secDateKey, entries });
    } else {
      await deleteDayLogRecord(item.date);
    }
    document.getElementById('action-modal').classList.add('hidden');
    renderJournal();
    if (!document.getElementById('day-details-modal').classList.contains('hidden') && activeDayModalDateStr === item.date) {
      const dObj = parseLocalDate(item.date);
      await showDayDetails(getDayNameFromDate(dObj), item.date, null, null, null, dObj);
    }
    return;
  }

  if (storeName === 'personNote') {
    const people = await getAll('people');
    const person = people.find(p => p.id == item.personId);
    if (person) {
      const notesList = getNormalizedPersonNotes(person);
      notesList.splice(item.index, 1);
      person.notesList = notesList;
      person.notes = notesList.map(n => n.text).join('\n');
      await saveItem('people', person);
      renderPeople();
      if (!document.getElementById('person-details-modal').classList.contains('hidden')) {
        await showPersonDetails(person.id);
      }
    }
    document.getElementById('action-modal').classList.add('hidden');
    return;
  }

  if (storeName === 'people') {
    const reminders = await getAll('reminders');
    const linkedRem = reminders.find(r => String(r.linkedPersonId) === String(item.id));
    if (linkedRem) {
      await deleteItem('reminders', linkedRem.id);
    }
    const allPeople = await getAll('people');
    const delIdStr = String(item.id);
    for (const other of allPeople) {
      if (String(other.id) !== delIdStr && Array.isArray(other.relationships)) {
        const cleaned = other.relationships.filter(r => String(r.targetId) !== delIdStr);
        if (cleaned.length !== other.relationships.length) {
          other.relationships = cleaned;
          await saveItem('people', other);
        }
      }
    }
  }

  await deleteItem(storeName, item.id);
  document.getElementById('action-modal').classList.add('hidden');
  renderAll();
}

async function handleLongPressEdit() {
  if (!selectedLongPressItem) return;
  const { storeName, item } = selectedLongPressItem;
  document.getElementById('action-modal').classList.add('hidden');

  if (storeName === 'dayLog') {
    if (activeTab === 'journal') {
      const rec = await getDayLog(item.date);
      const entries = normalizeDayLogEntries(rec);
      const targetEntry = entries[item.index];
      if (!targetEntry) return;
      const newLabel = prompt('Edit Label:', targetEntry.label || 'General');
      if (newLabel === null) return;
      const newText = prompt('Edit Log Entry:', targetEntry.text || '');
      if (newText === null) return;
      if (!newText.trim()) return;
      entries[item.index] = {
        ...targetEntry,
        label: newLabel.trim() || 'General',
        text: newText.trim(),
        updatedAt: Date.now()
      };
      await putDayLogRecord({ date: item.date, secDateKey: item.secDateKey, entries });
      await syncTaggedPeopleNotesFromLog(item.date, newText.trim());
      renderPeople();
      renderJournal();
      return;
    }

    editingLogContext = { date: item.date, secDateKey: item.secDateKey, index: item.index };
    const formEl = document.getElementById('new-day-log-form');
    const labelEl = document.getElementById('new-day-log-label');
    const ta = document.getElementById('new-day-log-textarea');
    const saveBtn = document.getElementById('save-new-day-log-btn');
    if (formEl && ta && saveBtn) {
      formEl.classList.remove('hidden');
      if (labelEl) labelEl.value = item.entry.label || 'General';
      ta.value = item.entry.text;
      ta.focus();
      saveBtn.textContent = 'Update Log';
      saveBtn.onclick = async () => {
        const updatedText = ta.value.trim();
        const updatedLabel = labelEl ? (labelEl.value.trim() || 'General') : 'General';
        if (!updatedText) return;
        const rec = await getDayLog(editingLogContext.date);
        const entries = normalizeDayLogEntries(rec);
        if (entries[editingLogContext.index]) {
          entries[editingLogContext.index].text = updatedText;
          entries[editingLogContext.index].label = updatedLabel;
          entries[editingLogContext.index].updatedAt = Date.now();
          await putDayLogRecord({ date: editingLogContext.date, secDateKey: editingLogContext.secDateKey, entries });
          await syncTaggedPeopleNotesFromLog(editingLogContext.date, updatedText);
        }
        editingLogContext = null;
        renderPeople();
        renderJournal();
        const dObj = parseLocalDate(item.date);
        await showDayDetails(getDayNameFromDate(dObj), item.date, null, null, null, dObj);
      };
    }
    return;
  }

  if (storeName === 'personNote') {
    const people = await getAll('people');
    const person = people.find(p => p.id == item.personId);
    if (!person) return;
    const notesList = getNormalizedPersonNotes(person);
    const updatedText = prompt('Edit Note:', item.note.text);
    if (updatedText !== null && updatedText.trim()) {
      notesList[item.index].text = updatedText.trim();
      person.notesList = notesList;
      person.notes = notesList.map(n => n.text).join('\n');
      await saveItem('people', person);
      renderPeople();
      if (!document.getElementById('person-details-modal').classList.contains('hidden')) {
        await showPersonDetails(person.id);
      }
    }
    return;
  }

  if (storeName === 'tasks') {
    document.getElementById('task-modal-heading').textContent = 'Edit Task';
    document.getElementById('task-id').value = item.id;
    document.getElementById('task-title').value = item.title;
    document.getElementById('task-assigned').value = item.assigned || '';
    const p = (window.cachedPeople || []).find(person => person.id == item.assigned);
    document.getElementById('task-assigned-search').value = p ? p.name : '';
    setDropdownValue('task-project-search', 'task-project', item.project || 'Default Tasks');
    setDropdownValue('task-subtype-search', 'task-subtype', item.subType || 'General');
    document.getElementById('task-modal')?.classList.remove('hidden');
  } else if (storeName === 'events') {
    document.getElementById('event-modal-heading').textContent = 'Edit Event';
    document.getElementById('event-id').value = item.id;
    setDropdownValue('event-type-search', 'event-type', item.type || 'Birthday');
    document.getElementById('event-date').value = item.date;
    selectedEventPersons = item.persons ? [...item.persons] : [];
    renderEventPersonTags();
    document.getElementById('event-modal')?.classList.remove('hidden');
  } else if (storeName === 'reminders') {
    document.getElementById('reminder-modal-heading').textContent = 'Edit Reminder';
    document.getElementById('reminder-id').value = item.id;
    document.getElementById('reminder-title').value = item.title;
    document.getElementById('reminder-start-date').value = item.startDate || '';
    document.getElementById('reminder-end-date').value = item.endDate || DEFAULT_REMINDER_END_DATE;
    setReminderModeToggle(getReminderMode(item));

    const repeatsEnabled = item.repeats !== undefined ? Boolean(item.repeats) : true;
    const repeatsToggle = document.getElementById('reminder-repeats-toggle');
    if (repeatsToggle) repeatsToggle.checked = repeatsEnabled;
    document.getElementById('reminder-repeat-options')?.classList.toggle('hidden', !repeatsEnabled);

    const repeatMode = item.repeatMode || 'weekly';
    setReminderRepeatMode(repeatMode);

    let intervalVal = 1;
    if (repeatMode === 'intervalDays' || repeatMode === 'days') {
      intervalVal = item.intervalDays || item.repeatInterval || 1;
    } else if (repeatMode === 'monthly') {
      intervalVal = item.monthsInterval || item.repeatInterval || 1;
    } else {
      intervalVal = item.weeksInterval || item.repeatInterval || 1;
    }
    if (document.getElementById('reminder-repeat-interval')) {
      document.getElementById('reminder-repeat-interval').value = intervalVal;
    }

    const startObj = parseLocalDate(item.startDate) || getTodayLocal();
    populateMonthlyDayDropdown(item.monthlyDayOfMonth || startObj.getDate());
    if (item.monthlyPattern === 'nthWeekday') {
      document.getElementById('monthly-pattern-nth').checked = true;
    } else {
      document.getElementById('monthly-pattern-day').checked = true;
    }
    if (document.getElementById('monthly-week-num-select')) {
      document.getElementById('monthly-week-num-select').value = String(item.monthlyWeekNum || 1);
    }
    if (document.getElementById('monthly-weekday-select')) {
      document.getElementById('monthly-weekday-select').value = String(item.monthlyWeekday !== undefined ? item.monthlyWeekday : startObj.getDay());
    }

    setDropdownValue('reminder-aspect-search', 'reminder-aspect', item.aspect || 'Daily');
    document.querySelectorAll('.day-chip').forEach(chip => {
      const d = parseInt(chip.dataset.day, 10);
      if (item.days && item.days.includes(d)) chip.classList.add('selected');
      else chip.classList.remove('selected');
    });
    document.getElementById('reminder-modal')?.classList.remove('hidden');
  } else if (storeName === 'people') {
    isPersonDetailEditing = true;
    personEditDraft = createPersonEditDraft(item);
    await showPersonDetails(item.id);
  }
}

// --- FOLDER BACKUP & AUTO DAILY BACKUP ---
async function initBackupSystem() {
  try {
    const savedHandle = await getMeta('backupDirHandle');
    if (savedHandle) {
      backupDirHandle = savedHandle;
    }
  } catch (err) {
    console.warn('Backup handle restore skipped:', err);
  }
  await checkAndRunDailyAutoBackup();
}

async function refreshBackupStatusUI() {
  const folderEl = document.getElementById('backup-folder-status');
  const lastRunEl = document.getElementById('backup-last-run-status');
  if (folderEl) {
    folderEl.textContent = backupDirHandle
      ? `Default folder: ${backupDirHandle.name}`
      : 'Default folder: Not set (will prompt on Push Backup)';
  }
  if (lastRunEl) {
    const lastRun = await getMeta('lastAutoBackupDate');
    lastRunEl.textContent = `Last backup date: ${lastRun || 'Never'}`;
  }
}

async function buildFullBackupPayload() {
  return {
    app: appName,
    version: 38,
    exportedAt: new Date().toISOString(),
    meta: {
      appName,
      appDescription,
      theme: currentTheme,
      customEventTypes,
      customTaskSubTypes,
      hiddenAspects,
      aspectOrder
    },
    tasks: await getAll('tasks'),
    events: await getAll('events'),
    reminders: await getAll('reminders'),
    people: await getAll('people'),
    dayLogs: await getAllDayLogs()
  };
}

async function writeBackupToDirectoryHandle(dirHandle, jsonString) {
  const fileHandle = await dirHandle.getFileHandle(BACKUP_FILENAME, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(jsonString);
  await writable.close();
}

function downloadJsonFile(jsonString, filename) {
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function pushBackupToFolder(silent = false) {
  const payload = await buildFullBackupPayload();
  const jsonString = JSON.stringify(payload, null, 2);
  const todayStr = toIsoDateStr(getTodayLocal());

  if (typeof window.showDirectoryPicker === 'function') {
    try {
      if (!backupDirHandle) {
        if (silent) return false;
        backupDirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        await setMeta('backupDirHandle', backupDirHandle);
      }
      let perm = await backupDirHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        if (silent) return false;
        perm = await backupDirHandle.requestPermission({ mode: 'readwrite' });
      }
      if (perm !== 'granted') {
        if (!silent) alert('Folder write permission was not granted.');
        return false;
      }
      await writeBackupToDirectoryHandle(backupDirHandle, jsonString);
      await setMeta('lastAutoBackupDate', todayStr);
      await refreshBackupStatusUI();
      if (!silent) alert(`Backup saved to "${backupDirHandle.name}/${BACKUP_FILENAME}".`);
      return true;
    } catch (err) {
      if (err && err.name === 'AbortError') return false;
      console.error('Directory backup error:', err);
      if (!silent) {
        downloadJsonFile(jsonString, BACKUP_FILENAME);
        await setMeta('lastAutoBackupDate', todayStr);
        await refreshBackupStatusUI();
      }
      return false;
    }
  } else {
    if (!silent) {
      downloadJsonFile(jsonString, BACKUP_FILENAME);
      await setMeta('lastAutoBackupDate', todayStr);
      await refreshBackupStatusUI();
      alert('Backup JSON downloaded (browser does not support persistent folder access).');
    }
    return false;
  }
}

async function checkAndRunDailyAutoBackup() {
  const todayStr = toIsoDateStr(getTodayLocal());
  const lastRun = await getMeta('lastAutoBackupDate');
  if (lastRun === todayStr) return;
  if (!backupDirHandle) return;
  await pushBackupToFolder(true);
}

function openShareBackupModal() {
  document.getElementById('share-backup-modal')?.classList.remove('hidden');
}

async function shareBackupFile() {
  const payload = await buildFullBackupPayload();
  const jsonString = JSON.stringify(payload, null, 2);

  try {
    const file = new File([jsonString], BACKUP_FILENAME, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: `${appName} Backup`,
        text: `${appName} backup JSON`,
        files: [file]
      });
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    console.warn('File share fallback:', err);
  }

  if (navigator.share) {
    try {
      await navigator.share({
        title: `${appName} Backup`,
        text: jsonString
      });
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  downloadJsonFile(jsonString, BACKUP_FILENAME);
  alert('Backup JSON downloaded to your device.');
}

async function updateDataFromBackup() {
  let rawText = null;

  if (backupDirHandle && typeof backupDirHandle.getFileHandle === 'function') {
    try {
      let perm = await backupDirHandle.queryPermission({ mode: 'read' });
      if (perm !== 'granted') {
        perm = await backupDirHandle.requestPermission({ mode: 'read' });
      }
      if (perm === 'granted') {
        const fileHandle = await backupDirHandle.getFileHandle(BACKUP_FILENAME);
        const file = await fileHandle.getFile();
        rawText = await file.text();
      }
    } catch (_) {
      rawText = null;
    }
  }

  if (!rawText) {
    rawText = await new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return resolve(null);
        resolve(await f.text());
      };
      input.click();
    });
  }

  if (!rawText) return;

  try {
    const data = JSON.parse(rawText);
    if (data.meta) {
      if (data.meta.appName || data.meta.appDescription) {
        applyAppBranding(data.meta.appName, data.meta.appDescription);
        await setMeta('appName', appName);
        await setMeta('appDescription', appDescription);
      }
      if (data.meta.theme) {
        await applyTheme(data.meta.theme);
      }
      if (Array.isArray(data.meta.customEventTypes)) {
        customEventTypes = data.meta.customEventTypes;
        await setMeta('customEventTypes', customEventTypes);
      }
      if (Array.isArray(data.meta.customTaskSubTypes)) {
        customTaskSubTypes = data.meta.customTaskSubTypes;
        await setMeta('customTaskSubTypes', customTaskSubTypes);
      }
      if (Array.isArray(data.meta.hiddenAspects)) {
        hiddenAspects = data.meta.hiddenAspects;
        await setMeta('hiddenAspects', hiddenAspects);
      }
      if (Array.isArray(data.meta.aspectOrder)) {
        aspectOrder = data.meta.aspectOrder;
        await setMeta('aspectOrder', aspectOrder);
      }
    }

    for (const storeName of ['tasks', 'events', 'reminders', 'people']) {
      if (!Array.isArray(data[storeName])) continue;
      await new Promise((resolve) => {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        store.clear();
        data[storeName].forEach(item => store.put(item));
        tx.oncomplete = () => resolve();
      });
    }

    if (Array.isArray(data.dayLogs)) {
      await new Promise((resolve) => {
        const tx = db.transaction('dayLogs', 'readwrite');
        const store = tx.objectStore('dayLogs');
        store.clear();
        data.dayLogs.forEach(item => store.put(item));
        tx.oncomplete = () => resolve();
      });
    }

    renderAll();
    alert('Data successfully updated from backup.');
  } catch (err) {
    console.error('Backup restore error:', err);
    alert('Invalid backup JSON file.');
  }
}
