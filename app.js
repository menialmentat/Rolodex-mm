// Rolodex PWA - Version 16 Codebase
const DB_NAME = 'RolodexDB';
const DB_VERSION = 2;
const BACKUP_FILENAME = 'rolodex_backup.json';
const DEFAULT_REMINDER_END_DATE = '2051-10-15';
const THEME_STORAGE_KEY = 'rolodex_theme';
const APP_NAME_STORAGE_KEY = 'rolodex_app_name';
const APP_DESC_STORAGE_KEY = 'rolodex_app_desc';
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

let db = null;
let activeTab = 'home';
let currentWeekOffset = 0;
let currentQuarterOffset = 0;
let currentProject = 'All';
let currentAspect = 'Daily';
let showReminderSummary = false;
let dayViewShowReminders = false;
let activeDayModalDateStr = null;
let selectedLongPressItem = null;
let selectedEventPersons = [];
let activeCsvTarget = null;
let customEventTypes = ['Birthday', 'Anniversary', 'Death Anniversary', 'Other'];
let currentEventTypeFilter = 'All';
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
let journalDateFilterActive = false;
let journalSelectedLabels = [];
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
  return Math.round((Date.UTC(a.getFullYear(), a.getMonth(), a.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / 86400000);
}

function getDayNameFromDate(dateObj) {
  return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][parseLocalDate(dateObj).getDay()];
}

function getStartOfWeek(d, weekOffset = 0) {
  const base = parseLocalDate(d);
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay() + (weekOffset * 7));
}

function getWeekDateStrings(startDate) {
  const start = parseLocalDate(startDate);
  return Array.from({ length: 7 }, (_, i) => toIsoDateStr(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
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
  const startUtc = new Date(Date.UTC(year, 0, 4 - jan4Day + 1 + (week - 1) * 7));
  const start = new Date(startUtc.getUTCFullYear(), startUtc.getUTCMonth(), startUtc.getUTCDate());
  return { start, end: new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6) };
}

function getMonthRange(refDate) {
  const d = parseLocalDate(refDate);
  return { start: new Date(d.getFullYear(), d.getMonth(), 1), end: new Date(d.getFullYear(), d.getMonth() + 1, 0) };
}

function getQuarterRange(refDate) {
  const d = parseLocalDate(refDate);
  const qStartMonth = Math.floor(d.getMonth() / 3) * 3;
  return { start: new Date(d.getFullYear(), qStartMonth, 1), end: new Date(d.getFullYear(), qStartMonth + 3, 0) };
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
  const cycleStartThisYear = getSundayOfWeek(new Date(year, 9, 16));
  if (d < cycleStartThisYear) {
    return { startSunday: getSundayOfWeek(new Date(year - 1, 9, 16)), personalYearNum: (year - 1) - 1991 };
  }
  return { startSunday: cycleStartThisYear, personalYearNum: year - 1991 };
}

function getSecondaryCalendarKey(dateObj) {
  const d = parseLocalDate(dateObj);
  const { startSunday, personalYearNum } = getSecondaryCycleStartSunday(d);
  const diffWeeks = Math.floor((getSundayOfWeek(d) - startSunday) / (86400000 * 7));
  let weekNum = diffWeeks + 1;
  let quarterNum = Math.min(4, Math.floor(diffWeeks / 13) + 1);
  let monthNum = Math.floor(diffWeeks / 4) + 1;
  if (weekNum > 52) {
    weekNum = 0;
    monthNum = 0;
    quarterNum = 4;
  }
  return [
    String(weekNum).padStart(2, '0'),
    String(quarterNum).padStart(2, '0'),
    String(monthNum).padStart(2, '0'),
    String(((personalYearNum % 100) + 100) % 100).padStart(2, '0')
  ].join('-');
}

function getRegularCalendarKey(dateObj) {
  const localD = parseLocalDate(dateObj);
  const weekNo = getIsoWeekStr(localD).split('-W')[1];
  return [
    String(localD.getDate()).padStart(2, '0'),
    weekNo,
    String(localD.getMonth() + 1).padStart(2, '0'),
    String(localD.getFullYear() % 100).padStart(2, '0')
  ].join('-');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeJsArg(str) {
  return String(str || '').replace(/\/g, '\\').replace(/'/g, "\'");
}

// --- APP IDENTITY & THEME SYSTEM ---
async function applyAppIdentity(nameVal, descVal, persist = true) {
  appName = (nameVal && String(nameVal).trim()) ? String(nameVal).trim() : DEFAULT_APP_NAME;
  appDescription = (descVal && String(descVal).trim()) ? String(descVal).trim() : DEFAULT_APP_DESC;

  const titleEl = document.getElementById('app-header-title');
  const descEl = document.getElementById('header-context-label');
  const nameInput = document.getElementById('settings-app-name');
  const descInput = document.getElementById('settings-app-desc');

  if (titleEl) titleEl.textContent = appName;
  if (descEl) descEl.textContent = appDescription;
  if (nameInput && document.activeElement !== nameInput) nameInput.value = appName;
  if (descInput && document.activeElement !== descInput) descInput.value = appDescription;
  document.title = appName;

  if (persist) {
    try {
      localStorage.setItem(APP_NAME_STORAGE_KEY, appName);
      localStorage.setItem(APP_DESC_STORAGE_KEY, appDescription);
    } catch (_) {}
    if (db) {
      await setMeta('appName', appName);
      await setMeta('appDescription', appDescription);
    }
  }
}

async function applyTheme(themeKey) {
  const valid = THEMES.some(t => t.key === themeKey) ? themeKey : 'mint';
  currentTheme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, valid);
  } catch (_) {}
  if (db) await setMeta('theme', valid);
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
    if (item.date) item.secDateKey = getSecondaryCalendarKey(parseLocalDate(item.date));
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
  if (['routine', 'reminder', 'alert'].includes(reminder.mode)) return reminder.mode;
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
    return Math.max(1, parseInt(reminder.monthsInterval || reminder.repeatInterval, 10) || 1) * 30;
  }
  const wInt = Math.max(1, parseInt(reminder.weeksInterval || reminder.repeatInterval, 10) || 1);
  const selectedDays = Array.isArray(reminder.days) ? reminder.days : [];
  return (selectedDays.length > 0 && wInt === 1) ? Math.max(1, Math.round(7 / selectedDays.length)) : wInt * 7;
}

function getAlertStatusForToday(reminder, todayObj = getTodayLocal()) {
  const today = parseLocalDate(todayObj);
  const todayStr = toIsoDateStr(today);
  const start = parseLocalDate(reminder.startDate) || today;
  const end = parseLocalDate(reminder.endDate || DEFAULT_REMINDER_END_DATE);
  if (today < start || (end && today > end)) return null;

  const occs = getReminderOccurrenceDates(reminder);
  const completedOccs = occs.filter(o => Boolean(o.completed) && o.date <= todayStr).sort((a, b) => a.date.localeCompare(b.date));
  const lastCompletedOcc = completedOccs.length ? completedOccs[completedOccs.length - 1] : null;
  const completedToday = Boolean(lastCompletedOcc && lastCompletedOcc.date === todayStr);
  const referencePastDate = lastCompletedOcc ? parseLocalDate(lastCompletedOcc.date) : start;
  const daysSince = Math.max(0, diffDaysLocal(today, referencePastDate));

  if (completedToday) {
    return { visible: true, completedToday: true, daysSince, targetDate: todayStr, daysUntilTarget: 0 };
  }

  const upcomingUncompleted = occs
    .filter(o => !o.completed && o.date >= toIsoDateStr(referencePastDate))
    .sort((a, b) => a.date.localeCompare(b.date));

  const nextTargetStr = upcomingUncompleted.length ? upcomingUncompleted[0].date : null;
  if (!nextTargetStr) return null;

  const leadDays = Math.max(1, Math.ceil(getReminderCycleDays(reminder) * 0.10));
  const daysUntilTarget = diffDaysLocal(parseLocalDate(nextTargetStr), today);
  return daysUntilTarget <= leadDays
    ? { visible: true, completedToday: false, daysSince, targetDate: nextTargetStr, daysUntilTarget }
    : null;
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
  if (!customAspects.includes('People')) customAspects.push('People');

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
    // Always mark the first instance (today) as completed, followed by future instances every intervalDays
    const firstTarget = new Date(today.getFullYear(), today.getMonth(), today.getDate() + intervalDays);
    const futureOccs = generateEveryNDaysOccurrences(toIsoDateStr(firstTarget), intervalDays, DEFAULT_REMINDER_END_DATE);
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
  const directPairs = {
    spouse: 'Spouse', husband: 'Wife', wife: 'Husband', partner: 'Partner',
    father: 'Child', mother: 'Child', dad: 'Child', mom: 'Child', parent: 'Child',
    son: 'Parent', daughter: 'Parent', child: 'Parent',
    brother: 'Sibling', sister: 'Sibling', sibling: 'Sibling',
    friend: 'Friend', colleague: 'Colleague', coworker: 'Coworker',
    manager: 'Direct Report', boss: 'Direct Report', 'direct report': 'Manager',
    mentor: 'Mentee', mentee: 'Mentor', cousin: 'Cousin',
    grandfather: 'Grandchild', grandmother: 'Grandchild', grandparent: 'Grandchild',
    grandson: 'Grandparent', granddaughter: 'Grandparent', grandchild: 'Grandparent',
    uncle: 'Niece/Nephew', aunt: 'Niece/Nephew', nephew: 'Aunt/Uncle', niece: 'Aunt/Uncle',
    related: 'Related'
  };
  return directPairs[raw.toLowerCase()] || raw || 'Related';
}

function getPersonRelationshipsResolved(person, allPeople) {
  const combined = [];
  const seen = new Set();
  const selfId = String(person.id);

  if (Array.isArray(person.relationships)) {
    person.relationships.forEach(r => {
      if (r && r.targetId && !seen.has(String(r.targetId))) {
        seen.add(String(r.targetId));
        combined.push({ targetId: String(r.targetId), relName: r.relName || 'Related' });
      }
    });
  }
  allPeople.forEach(other => {
    if (String(other.id) === selfId || !Array.isArray(other.relationships)) return;
    const match = other.relationships.find(r => String(r.targetId) === selfId);
    if (match && !seen.has(String(other.id))) {
      seen.add(String(other.id));
      combined.push({ targetId: String(other.id), relName: getInverseRelationshipLabel(match.relName) });
    }
  });
  return combined;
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
    if (!Array.isArray(targetPerson.relationships)) targetPerson.relationships = [];

    const reciprocalLabel = getInverseRelationshipLabel(rel.relName);
    const existingIdx = targetPerson.relationships.findIndex(r => String(r.targetId) === sourceIdStr);
    if (existingIdx === -1) {
      targetPerson.relationships.push({ targetId: sourceIdStr, relName: reciprocalLabel });
      await saveItem('people', targetPerson);
    } else if (!targetPerson.relationships[existingIdx].relName || targetPerson.relationships[existingIdx].relName === 'Related') {
      targetPerson.relationships[existingIdx].relName = reciprocalLabel;
      await saveItem('people', targetPerson);
    }
  }
}

async function deletePersonAndCleanup(personId) {
  const [reminders, allPeople] = await Promise.all([getAll('reminders'), getAll('people')]);
  const deletedIdStr = String(personId);
  const linkedRem = reminders.find(r => String(r.linkedPersonId) === deletedIdStr);
  if (linkedRem) await deleteItem('reminders', linkedRem.id);

  for (const other of allPeople) {
    if (String(other.id) !== deletedIdStr && Array.isArray(other.relationships)) {
      const filtered = other.relationships.filter(r => String(r.targetId) !== deletedIdStr);
      if (filtered.length !== other.relationships.length) {
        other.relationships = filtered;
        await saveItem('people', other);
      }
    }
  }
  await deleteItem('people', personId);
}

// --- CSV IMPORT / TEMPLATE ENGINE ---
function openCsvImportModal(targetKey) {
  const cfg = CSV_TEMPLATES[targetKey];
  if (!cfg) return;
  activeCsvTarget = targetKey;
  document.getElementById('csv-modal-title').textContent = `Import ${cfg.label}`;
  document.getElementById('csv-modal-desc').textContent = `Headers: ${cfg.headers.join(', ')}`;
  const fileInput = document.getElementById('csv-upload-file-input');
  if (fileInput) fileInput.value = '';
  document.getElementById('csv-import-modal')?.classList.remove('hidden');
}

function escapeCsvCell(val) {
  const str = String(val === undefined || val === null ? '' : val);
  return (str.includes(',') || str.includes('"') || str.includes('
')) ? `"${str.replace(/"/g, '""')}"` : str;
}

function downloadCsvTemplateForTarget(targetKey) {
  const cfg = CSV_TEMPLATES[targetKey];
  if (!cfg) return;
  const csvContent = `${cfg.headers.map(escapeCsvCell).join(',')}
${cfg.sample.map(escapeCsvCell).join(',')}
`;
  const url = URL.createObjectURL(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }));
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
      if (ch === '"' && next === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if ((ch === '' && next === '
') || ch === '
' || ch === '') {
      if (ch === '' && next === '
') i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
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
  const file = document.getElementById('csv-upload-file-input')?.files?.[0];
  if (!file) return alert('Please select a CSV file first.');

  const rows = parseCsvText(await file.text());
  if (rows.length < 2) return alert('CSV file must contain a header row and at least one data row.');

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
      await saveItem('tasks', {
        title,
        project,
        assigned: matchedPerson ? String(matchedPerson.id) : '',
        deadlineType: getCol(r, 'deadlineType') || inferDeadlineType(deadline),
        deadline,
        completed: ['true', '1', 'yes', 'done'].includes(getCol(r, 'completed').toLowerCase())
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
      await saveItem('events', {
        type,
        date,
        persons: personsStr ? personsStr.split(/[;|]/).map(s => s.trim()).filter(Boolean) : []
      });
      importedCount++;
    }
  } else if (activeCsvTarget === 'reminders') {
    for (const r of dataRows) {
      const title = getCol(r, 'title');
      if (!title) continue;
      const startDate = getCol(r, 'startDate') || toIsoDateStr(getTodayLocal());
      const aspect = getCol(r, 'aspect') || 'Daily';
      if (!customAspects.includes(aspect)) customAspects.push(aspect);
      const modeRaw = getCol(r, 'mode').toLowerCase();
      const routineLegacy = ['true', '1', 'yes'].includes(getCol(r, 'routine').toLowerCase());
      const mode = ['routine', 'reminder', 'alert'].includes(modeRaw) ? modeRaw : (routineLegacy ? 'routine' : 'reminder');
      const repeatsRaw = getCol(r, 'repeats').toLowerCase();
      const repeats = repeatsRaw === '' ? true : ['true', '1', 'yes'].includes(repeatsRaw);
      const repeatModeRaw = getCol(r, 'repeatMode').toLowerCase();
      const repeatMode = (repeatModeRaw === 'days' || repeatModeRaw === 'intervaldays')
        ? 'intervalDays'
        : (repeatModeRaw === 'monthly' ? 'monthly' : 'weekly');
      const repeatInterval = Math.max(1, parseInt(getCol(r, 'repeatInterval'), 10) || 1);
      const daysRaw = getCol(r, 'days');
      const rem = {
        title,
        startDate,
        endDate: getCol(r, 'endDate') || DEFAULT_REMINDER_END_DATE,
        mode,
        routine: mode === 'routine',
        repeats,
        repeatMode,
        repeatInterval,
        intervalDays: repeatMode === 'intervalDays' ? repeatInterval : 1,
        weeksInterval: repeatMode === 'weekly' ? repeatInterval : 1,
        monthsInterval: repeatMode === 'monthly' ? repeatInterval : 1,
        aspect,
        days: daysRaw ? daysRaw.split(/[;|]/).map(d => parseInt(d.trim(), 10)).filter(n => !Number.isNaN(n) && n >= 0 && n <= 6) : [],
        occurrences: []
      };
      rem.occurrences = generateReminderOccurrences(rem);
      await saveItem('reminders', rem);
      importedCount++;
    }
  } else if (activeCsvTarget === 'people') {
    const people = await getAll('people');
    for (const r of dataRows) {
      const name = getCol(r, 'name');
      if (!name) continue;
      const pType = getCol(r, 'type') || 'General';
      if (!customPersonTypes.includes(pType)) customPersonTypes.push(pType);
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
      const personObj = {
        code: generateNextPersonCode(people),
        name,
        type: pType,
        photo: null,
        phones: getCol(r, 'phones').split(/[;|]/).map(s => s.trim()).filter(Boolean),
        emails: getCol(r, 'emails').split(/[;|]/).map(s => s.trim()).filter(Boolean),
        relationships: [],
        reminderEnabled,
        reminderDays,
        notes: notesList.map(n => n.text).join('
'),
        notesList
      };
      personObj.id = await saveItem('people', personObj);
      people.push(personObj);
      if (reminderEnabled) await syncPersonReminder(personObj);
      importedCount++;
    }
  } else if (activeCsvTarget === 'journal') {
    for (const r of dataRows) {
      const dateStr = getCol(r, 'date') || journalSelectedDateStr || toIsoDateStr(getTodayLocal());
      const text = getCol(r, 'text');
      if (!text) continue;
      await createOrUpdateLogEntry({ dateStr, text, label: getCol(r, 'label') || 'General' });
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
  let savedLocalName = DEFAULT_APP_NAME;
  let savedLocalDesc = DEFAULT_APP_DESC;
  try {
    savedLocalTheme = localStorage.getItem(THEME_STORAGE_KEY) || 'mint';
    savedLocalName = localStorage.getItem(APP_NAME_STORAGE_KEY) || DEFAULT_APP_NAME;
    savedLocalDesc = localStorage.getItem(APP_DESC_STORAGE_KEY) || DEFAULT_APP_DESC;
  } catch (_) {}

  applyTheme(savedLocalTheme);
  applyAppIdentity(savedLocalName, savedLocalDesc, false);

  const todayLocal = getTodayLocal();
  journalSelectedDateStr = toIsoDateStr(todayLocal);
  const badgeEl = document.getElementById('header-today-badge');
  if (badgeEl) {
    badgeEl.textContent = todayLocal.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  await initDB();
  const [dbTheme, dbAppName, dbAppDesc, savedEventTypes] = await Promise.all([
    getMeta('theme'),
    getMeta('appName'),
    getMeta('appDescription'),
    getMeta('customEventTypes')
  ]);
  if (dbTheme) await applyTheme(dbTheme);
  if (dbAppName || dbAppDesc) {
    await applyAppIdentity(dbAppName || savedLocalName, dbAppDesc || savedLocalDesc, false);
  }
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

async function checkFirstInstanceSetup() {
  if (await getMeta('firstInstanceCompleted')) return;
  if ((await getAll('people')).length > 0) {
    await setMeta('firstInstanceCompleted', true);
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

  const people = await getAll('people');
  if (!customPersonTypes.includes('General')) customPersonTypes.unshift('General');

  await saveItem('people', {
    code: generateNextPersonCode(people),
    name: `${firstName} ${lastName} (Myself)`,
    type: 'General',
    photo: null,
    phones: [],
    emails: [email],
    relationships: [],
    reminderEnabled: false,
    reminderDays: 30,
    notes: '',
    notesList: []
  });
  await setMeta('firstInstanceCompleted', true);
  document.getElementById('first-instance-modal')?.classList.add('hidden');
  renderAll();
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.error('SW reg error:', err));
  }
}

function bindModalClose(modalId, closeBtnId, onClose) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  if (closeBtnId) {
    document.getElementById(closeBtnId)?.addEventListener('click', () => {
      modal.classList.add('hidden');
      if (onClose) onClose();
    });
  }
  modal.addEventListener('click', (e) => {
    if (e.target.id === modalId) {
      modal.classList.add('hidden');
      if (onClose) onClose();
    }
  });
}

function setupEventListeners() {
  document.querySelectorAll('.paperclip-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCsvImportModal(btn.dataset.csvTarget);
    });
  });

  bindModalClose('csv-import-modal', 'close-csv-import-modal');
  bindModalClose('settings-modal', 'close-settings-modal');
  bindModalClose('share-backup-modal', 'close-share-backup-modal');
  bindModalClose('photo-viewer-modal', 'close-photo-viewer-modal');
  bindModalClose('day-details-modal', null);
  bindModalClose('task-modal', 'close-task-modal');
  bindModalClose('event-modal', 'close-event-modal');
  bindModalClose('reminder-modal', 'close-reminder-modal');
  bindModalClose('add-person-modal', 'close-add-person-modal');
  bindModalClose('reminder-calendar-modal', 'close-reminder-calendar-modal', () => {
    activeHabitReminderId = null;
  });
  bindModalClose('person-details-modal', 'close-person-modal', () => {
    isPersonDetailEditing = false;
    personEditDraft = null;
  });

  document.getElementById('csv-download-template-btn')?.addEventListener('click', () => {
    if (activeCsvTarget) downloadCsvTemplateForTarget(activeCsvTarget);
  });
  document.getElementById('csv-import-submit-btn')?.addEventListener('click', handleCsvFileImport);

  document.getElementById('person-reminder-enabled')?.addEventListener('change', (e) => {
    const sel = document.getElementById('person-reminder-days');
    if (sel) sel.disabled = !e.target.checked;
  });

  document.getElementById('settings-btn')?.addEventListener('click', async () => {
    const nameInput = document.getElementById('settings-app-name');
    const descInput = document.getElementById('settings-app-desc');
    if (nameInput) nameInput.value = appName;
    if (descInput) descInput.value = appDescription;
    renderThemeOptions();
    await refreshBackupStatusUI();
    document.getElementById('settings-modal')?.classList.remove('hidden');
  });

  document.getElementById('save-app-identity-btn')?.addEventListener('click', async () => {
    const newName = document.getElementById('settings-app-name')?.value.trim() || DEFAULT_APP_NAME;
    const newDesc = document.getElementById('settings-app-desc')?.value.trim() || DEFAULT_APP_DESC;
    await applyAppIdentity(newName, newDesc, true);
    alert('App name and description updated.');
  });

  document.getElementById('push-backup-btn')?.addEventListener('click', () => pushBackupToFolder(false));
  document.getElementById('share-backup-btn')?.addEventListener('click', () => {
    document.getElementById('share-backup-modal')?.classList.remove('hidden');
  });
  document.getElementById('share-option-cancel-btn')?.addEventListener('click', () => {
    document.getElementById('share-backup-modal')?.classList.add('hidden');
  });
  document.getElementById('share-option-system-btn')?.addEventListener('click', async () => {
    document.getElementById('share-backup-modal')?.classList.add('hidden');
    await shareBackupFile();
  });
  document.getElementById('share-option-download-btn')?.addEventListener('click', async () => {
    document.getElementById('share-backup-modal')?.classList.add('hidden');
    downloadJsonFile(JSON.stringify(await buildFullBackupPayload(), null, 2), BACKUP_FILENAME);
  });
  document.getElementById('share-option-copy-btn')?.addEventListener('click', async () => {
    document.getElementById('share-backup-modal')?.classList.add('hidden');
    const jsonText = JSON.stringify(await buildFullBackupPayload(), null, 2);
    try {
      await navigator.clipboard.writeText(jsonText);
      alert('Backup JSON copied to clipboard.');
    } catch (_) {
      downloadJsonFile(jsonText, BACKUP_FILENAME);
    }
  });
  document.getElementById('update-from-backup-btn')?.addEventListener('click', updateDataFromBackup);

  document.getElementById('home-summary-toggle')?.addEventListener('change', (e) => {
    showReminderSummary = e.target.checked;
    const sub = document.getElementById('agenda-mode-subtitle');
    if (sub) sub.textContent = showReminderSummary ? 'Reminders, Routines & Alerts' : 'Tasks & Events';
    renderHome();
  });

  document.getElementById('day-prev-btn')?.addEventListener('click', (e) => { e.stopPropagation(); stepDayDetailsModal(-1); });
  document.getElementById('day-next-btn')?.addEventListener('click', (e) => { e.stopPropagation(); stepDayDetailsModal(1); });
  document.getElementById('day-view-reminders-toggle')?.addEventListener('change', async (e) => {
    dayViewShowReminders = e.target.checked;
    const modeLbl = document.getElementById('day-view-mode-label');
    if (modeLbl) modeLbl.textContent = dayViewShowReminders ? 'Reminders' : 'Tasks & Events';
    if (activeDayModalDateStr) {
      const dObj = parseLocalDate(activeDayModalDateStr);
      await showDayDetails(getDayNameFromDate(dObj), activeDayModalDateStr, null, null, null, dObj);
    }
  });

  document.getElementById('open-new-task-modal-btn')?.addEventListener('click', () => {
    resetTaskForm();
    document.getElementById('task-modal')?.classList.remove('hidden');
  });
  document.getElementById('open-new-event-modal-btn')?.addEventListener('click', () => {
    resetEventForm();
    document.getElementById('event-modal')?.classList.remove('hidden');
  });
  document.getElementById('open-new-reminder-modal-btn')?.addEventListener('click', () => {
    resetReminderForm();
    document.getElementById('reminder-modal')?.classList.remove('hidden');
  });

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
      setReminderModeToggle(order[(order.indexOf(cur) + 1) % order.length]);
    });
  }

  document.getElementById('first-instance-form')?.addEventListener('submit', handleFirstInstanceSubmit);
  document.getElementById('toggle-person-form-btn')?.addEventListener('click', () => {
    resetPersonFormForCreate();
    document.getElementById('add-person-modal')?.classList.remove('hidden');
  });

  // Journal Quick Log + @mention autocomplete
  const journalQuickTextEl = document.getElementById('journal-quick-text');
  if (journalQuickTextEl) attachPersonMentionAutocomplete(journalQuickTextEl);

  document.getElementById('journal-quick-add-btn')?.addEventListener('click', () => {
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
    await createOrUpdateLogEntry({ dateStr, text, label });
    if (labelEl) labelEl.value = '';
    if (textEl) textEl.value = '';
    document.getElementById('journal-quick-form')?.classList.add('hidden');
    renderJournal();
    renderPeople();
  });

  document.getElementById('prev-week-btn')?.addEventListener('click', () => { currentWeekOffset--; renderHome(); });
  document.getElementById('next-week-btn')?.addEventListener('click', () => { currentWeekOffset++; renderHome(); });
  document.getElementById('reset-week-btn')?.addEventListener('click', () => { currentWeekOffset = 0; renderHome(); });
  setupSwipeToCloseModal('day-details-modal');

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

  document.getElementById('task-deadline-type')?.addEventListener('change', updateTaskDeadlineInput);
  document.getElementById('task-form')?.addEventListener('submit', handleTaskSubmit);
  document.getElementById('add-project-btn')?.addEventListener('click', () => addProjectPrompt());

  document.getElementById('event-form')?.addEventListener('submit', handleEventSubmit);
  document.getElementById('add-event-type-btn')?.addEventListener('click', () => addEventTypePrompt());
  document.getElementById('prev-quarter-btn')?.addEventListener('click', () => { currentQuarterOffset--; renderEvents(); });
  document.getElementById('next-quarter-btn')?.addEventListener('click', () => { currentQuarterOffset++; renderEvents(); });
  document.getElementById('reset-quarter-btn')?.addEventListener('click', () => { currentQuarterOffset = 0; renderEvents(); });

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
      const wnSel = document.getElementById('monthly-week-num-select');
      const wdSel = document.getElementById('monthly-weekday-select');
      if (wnSel) wnSel.value = String(Math.min(4, Math.ceil(startObj.getDate() / 7)));
      if (wdSel) wdSel.value = String(startObj.getDay());
    }
  });

  document.getElementById('reminder-form')?.addEventListener('submit', handleReminderSubmit);
  document.querySelectorAll('.day-chip').forEach(chip => {
    chip.addEventListener('click', () => chip.classList.toggle('selected'));
  });
  document.getElementById('add-aspect-btn')?.addEventListener('click', () => addAspectPrompt());

  document.getElementById('add-person-type-btn')?.addEventListener('click', () => addPersonTypePrompt());
  document.getElementById('add-phone-btn')?.addEventListener('click', () => addDynamicField('phones-container', 'phone', ''));
  document.getElementById('add-email-btn')?.addEventListener('click', () => addDynamicField('emails-container', 'email', ''));
  document.getElementById('add-relationship-btn')?.addEventListener('click', () => addRelationshipField());
  document.getElementById('person-photo-input')?.addEventListener('change', handlePersonPhotoInputChange);
  document.getElementById('person-form')?.addEventListener('submit', handlePersonSubmit);

  document.getElementById('people-search-input')?.addEventListener('input', (e) => {
    peopleSearchQuery = e.target.value.trim().toLowerCase();
    renderPeople();
  });

  const jDatePicker = document.getElementById('journal-date-picker');
  document.getElementById('journal-calendar-btn')?.addEventListener('click', () => {
    if (!jDatePicker) return;
    if (typeof jDatePicker.showPicker === 'function') {
      try { jDatePicker.showPicker(); } catch (_) { jDatePicker.focus(); jDatePicker.click(); }
    } else {
      jDatePicker.focus();
      jDatePicker.click();
    }
  });
  jDatePicker?.addEventListener('change', (e) => {
    if (e.target.value) {
      journalSelectedDateStr = e.target.value;
      journalDateFilterActive = true;
      renderJournal();
    }
  });

  document.getElementById('action-cancel-btn')?.addEventListener('click', () => {
    document.getElementById('action-modal')?.classList.add('hidden');
  });
  document.getElementById('action-duplicate-btn')?.addEventListener('click', handleLongPressDuplicate);
  document.getElementById('action-delete-btn')?.addEventListener('click', handleLongPressDelete);
  document.getElementById('action-edit-btn')?.addEventListener('click', handleLongPressEdit);

  setupTaskPersonSearch();
  setupEventPersonSearch();
  setupAllStandardDropdowns();
}

function setReminderModeToggle(mode) {
  const validMode = ['routine', 'reminder', 'alert'].includes(mode) ? mode : 'reminder';
  const hiddenEl = document.getElementById('reminder-mode');
  if (hiddenEl) hiddenEl.value = validMode;
  document.getElementById('reminder-mode-toggle')?.setAttribute('data-state', validMode);

  const labelEl = document.getElementById('reminder-mode-label');
  if (labelEl) {
    labelEl.textContent = validMode === 'routine' ? 'Routine' : (validMode === 'alert' ? 'Alert' : 'Reminder');
  }
  const hintEl = document.getElementById('reminder-mode-hint');
  if (hintEl) {
    hintEl.textContent = validMode === 'routine'
      ? 'Shows only on scheduled days; completion can only be marked on that day.'
      : (validMode === 'alert'
          ? 'Shows only under Today starting 10% of cycle days before target date, with days since.'
          : 'Shows for today, this week, this month, and this quarter.');
  }
}

function populateMonthlyDayDropdown(selectedDay = 1) {
  const sel = document.getElementById('monthly-day-select');
  if (!sel) return;
  const currentVal = selectedDay || parseInt(sel.value, 10) || 1;
  sel.innerHTML = Array.from({ length: 31 }, (_, i) => {
    const d = i + 1;
    return `<option value="${d}" ${d === currentVal ? 'selected' : ''}>Day ${d}</option>`;
  }).join('');
}

function setReminderRepeatMode(mode) {
  const normalized = (mode === 'days' || mode === 'intervalDays') ? 'days' : ((mode === 'month' || mode === 'monthly') ? 'monthly' : 'weekly');
  const unitSel = document.getElementById('reminder-repeat-unit');
  if (unitSel) unitSel.value = normalized === 'days' ? 'days' : (normalized === 'monthly' ? 'month' : 'week');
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
      document.getElementById(`tab-${activeTab}`)?.classList.add('active');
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

    let html = filtered.length === 0
      ? '<div class="search-result-item text-muted">No matches</div>'
      : filtered.map(opt => `<div class="search-result-item ${opt === currentVal ? 'selected' : ''}" data-val="${escapeHtml(opt)}">${escapeHtml(opt)}</div>`).join('');

    if (createLabel && typeof onCreate === 'function') {
      html += `<div class="search-result-item create-option" data-create="1">${escapeHtml(createLabel)}</div>`;
    }

    resultsDiv.innerHTML = html;
    resultsDiv.querySelectorAll('.search-result-item[data-val]').forEach(el => {
      el.addEventListener('click', () => {
        hiddenInput.value = el.dataset.val;
        searchInput.value = el.dataset.val;
        resultsDiv.classList.add('hidden');
        if (typeof onSelect === 'function') onSelect(el.dataset.val);
      });
    });
    resultsDiv.querySelector('.search-result-item[data-create="1"]')?.addEventListener('click', () => {
      resultsDiv.classList.add('hidden');
      onCreate(searchInput.value.trim());
    });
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
  const finalVal = value || fallback;
  const hiddenInput = document.getElementById(hiddenId);
  const searchInput = document.getElementById(searchId);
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
  return (task.deadlineType === 'date' || /^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) && task.deadline === targetStr;
}

function isTaskInWeek(task, startDate, minDateObj = null) {
  if (!task || !task.deadline) return false;
  const minStr = minDateObj ? toIsoDateStr(parseLocalDate(minDateObj)) : null;
  const weekDates = getWeekDateStrings(startDate);
  if (task.deadlineType === 'week' || /^\d{4}-W\d{2}$/.test(task.deadline)) {
    const wr = getIsoWeekRange(task.deadline);
    if (!wr || (minDateObj && wr.end < parseLocalDate(minDateObj))) return false;
    return weekDates.some(dStr => getIsoWeekStr(dStr) === task.deadline);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) {
    return (!minStr || task.deadline >= minStr) && weekDates.includes(task.deadline);
  }
  return false;
}

function isTaskInMonth(task, targetDate, minDateObj = null) {
  if (!task || !task.deadline) return false;
  const ref = parseLocalDate(targetDate);
  const monthRange = getMonthRange(ref);
  const minDate = minDateObj ? parseLocalDate(minDateObj) : null;
  const ym = `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}`;

  if (task.deadlineType === 'month' || /^\d{4}-\d{2}$/.test(task.deadline)) return task.deadline === ym;
  if (task.deadlineType === 'week' || /^\d{4}-W\d{2}$/.test(task.deadline)) {
    const wr = getIsoWeekRange(task.deadline);
    if (!wr || (minDate && wr.end < minDate)) return false;
    return wr.start <= monthRange.end && wr.end >= monthRange.start;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) {
    if (minDate && task.deadline < toIsoDateStr(minDate)) return false;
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

  if (task.deadlineType === 'quarter' || /^Q[1-4]$/i.test(task.deadline)) return task.deadline.toUpperCase() === `Q${qNum}`;
  if (task.deadlineType === 'month' || /^\d{4}-\d{2}$/.test(task.deadline)) {
    const [y, m] = task.deadline.split('-').map(Number);
    const mStart = new Date(y, m - 1, 1);
    const mEnd = new Date(y, m, 0);
    if (minDate && mEnd < minDate) return false;
    return mStart <= qRange.end && mEnd >= qRange.start;
  }
  if (task.deadlineType === 'week' || /^\d{4}-W\d{2}$/.test(task.deadline)) {
    const wr = getIsoWeekRange(task.deadline);
    if (!wr || (minDate && wr.end < minDate)) return false;
    return wr.start <= qRange.end && wr.end >= qRange.start;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(task.deadline)) {
    if (minDate && task.deadline < toIsoDateStr(minDate)) return false;
    return isDateWithinRange(task.deadline, qRange);
  }
  return false;
}

// --- HOME TAB ---
async function renderHome() {
  const [tasks, events, reminders] = await Promise.all([getAll('tasks'), getAll('events'), getAll('reminders')]);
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
  if (secRangeEl) secRangeEl.textContent = getSecondaryCalendarKey(startOfWeek);

  for (let i = 0; i < 7; i++) {
    const dayDate = new Date(startOfWeek);
    dayDate.setDate(dayDate.getDate() + i);
    const dateStr = toIsoDateStr(dayDate);
    const isToday = dayDate.getTime() === today.getTime();

    const dayTasks = tasks.filter(t => isTaskOnDate(t, dayDate));
    const dayEvents = events.filter(ev => isEventOnDate(ev, dayDate));
    const dayReminders = reminders.filter(r => {
      const mode = getReminderMode(r);
      if (mode === 'alert') return dateStr === todayStr && Boolean(getAlertStatusForToday(r, today));
      return isReminderOnDate(r, dayDate);
    });

    const itemCount = showReminderSummary ? dayReminders.length : (dayTasks.length + dayEvents.length);
    const dotsHtml = Array.from({ length: Math.min(itemCount, 3) }, () => `<span class="day-mini-dot"></span>`).join('');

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

      if (mode === 'alert') {
        const alertStatus = getAlertStatusForToday(r, today);
        if (alertStatus && alertStatus.visible) {
          todayEntries.push({
            reminder: r,
            mode: 'alert',
            occ: { date: todayStr, completed: alertStatus.completedToday },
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

      // Routine mode appears only on its scheduled day (Today)
      if (mode === 'routine') return;

      // Show ONLY the single next upcoming instance per reminder (instead of all instances in week/month/quarter)
      const futureOccs = allOccs.filter(occ => occ.date > todayStr);
      const nextOcc = futureOccs.find(occ => !occ.completed) || futureOccs[0];
      if (!nextOcc) return;

      const dObj = parseLocalDate(nextOcc.date);
      if (weekDateSet.has(nextOcc.date)) {
        weekEntries.push({ reminder: r, mode, occ: nextOcc });
      } else if (isDateWithinRange(dObj, monthRange)) {
        monthEntries.push({ reminder: r, mode, occ: nextOcc });
      } else if (isDateWithinRange(dObj, quarterRange)) {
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
    const todayEvents = events.filter(ev => isEventOnDate(ev, today));
    const weekEvents = events.filter(ev => isEventInWeek(ev, weekStart, today) && !isEventOnDate(ev, today));
    const monthEvents = events.filter(ev => isEventInMonth(ev, today, today) && !isEventInWeek(ev, weekStart, today));
    const quarterEvents = events.filter(ev => isEventInQuarter(ev, today, today) && !isEventInMonth(ev, today, today));

    renderAgendaList('agenda-today', [
      ...tasks.filter(t => isTaskOnDate(t, today)).map(t => ({ kind: 'task', item: t })),
      ...todayEvents.map(ev => ({ kind: 'event', item: ev }))
    ], 'tasksEvents');
    renderAgendaList('agenda-week', [
      ...tasks.filter(t => isTaskInWeek(t, weekStart, today) && !isTaskOnDate(t, today)).map(t => ({ kind: 'task', item: t })),
      ...weekEvents.map(ev => ({ kind: 'event', item: ev }))
    ], 'tasksEvents');
    renderAgendaList('agenda-month', [
      ...tasks.filter(t => isTaskInMonth(t, today, today) && !isTaskInWeek(t, weekStart, today)).map(t => ({ kind: 'task', item: t })),
      ...monthEvents.map(ev => ({ kind: 'event', item: ev }))
    ], 'tasksEvents');
    renderAgendaList('agenda-quarter', [
      ...tasks.filter(t => isTaskInQuarter(t, today, today) && !isTaskInMonth(t, today, today)).map(t => ({ kind: 'task', item: t })),
      ...quarterEvents.map(ev => ({ kind: 'event', item: ev }))
    ], 'tasksEvents');
  }
}

function renderAgendaList(containerId, items, mode = 'tasksEvents') {
  const container = document.getElementById(containerId);
  if (!items.length) {
    container.innerHTML = `<div class="agenda-item empty-state">${mode === 'reminder' ? 'No reminders' : 'No tasks or events'}</div>`;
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

      left.append(cb, span);
      row.appendChild(left);
      container.appendChild(row);
    });
  } else {
    container.innerHTML = items.map(entry => {
      if (entry.kind === 'task') {
        return `<div class="agenda-item"><span class="status-dot ${entry.item.completed ? 'mint' : 'hollow'}"></span><span><strong>Task:</strong> ${escapeHtml(entry.item.title)} <span class="text-muted">(${escapeHtml(entry.item.deadline || '')})</span></span></div>`;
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
  const [tasks, people] = await Promise.all([getAll('tasks'), getAll('people')]);
  window.cachedPeople = people;

  customProjects = [...new Set(['Default Tasks', ...tasks.map(t => t.project).filter(Boolean), ...customProjects])];
  document.getElementById('project-chips').innerHTML = ['All', ...customProjects].map(p => `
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
  if (type === 'quarter') {
    container.innerHTML = `
      <select id="task-deadline-val" required>
        <option value="Q1">Q1 (Jan-Mar)</option>
        <option value="Q2">Q2 (Apr-Jun)</option>
        <option value="Q3">Q3 (Jul-Sep)</option>
        <option value="Q4">Q4 (Oct-Dec)</option>
      </select>`;
  } else {
    container.innerHTML = `<input type="${type}" id="task-deadline-val" required>`;
  }
}

async function handleTaskSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('task-id').value;
  const projectVal = document.getElementById('task-project')?.value || document.getElementById('task-project-search')?.value.trim() || 'Default Tasks';
  const deadlineType = document.getElementById('task-deadline-type').value;
  const deadlineVal = document.getElementById('task-deadline-val').value;

  if (projectVal && !customProjects.includes(projectVal)) customProjects.push(projectVal);

  let existingCompleted = false;
  if (id) {
    const found = (await getAll('tasks')).find(t => t.id == parseInt(id, 10));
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
  const suffix = quarterOffset === 0 ? ' (Current Quarter)' : '';
  return {
    subLabel: `Q${qNum} ${year} (${monthNames[qNum * 3 - 3]} - ${monthNames[qNum * 3 - 1]})${suffix}`,
    emptyText: `No events scheduled in Q${qNum} ${year}.`
  };
}

function isEventInTargetQuarter(ev, targetQuarterDate, includeLeadForCurrent = false) {
  if (!ev.date) return false;
  const eDate = parseLocalDate(ev.date);
  const targetQ = Math.floor(targetQuarterDate.getMonth() / 3);
  if (eDate.getMonth() >= targetQ * 3 && eDate.getMonth() < targetQ * 3 + 3) return true;
  if (includeLeadForCurrent) {
    const today = getTodayLocal();
    const leadStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 3);
    return eDate >= leadStart && eDate <= today;
  }
  return false;
}

function getEventChronologicalKey(ev) {
  const d = parseLocalDate(ev.date);
  return (!d || Number.isNaN(d.getTime())) ? 9999 : (d.getMonth() + 1) * 100 + d.getDate();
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
  const [events, people] = await Promise.all([getAll('events'), getAll('people')]);
  window.cachedPeople = people;

  customEventTypes = [...new Set([
    'Birthday', 'Anniversary', 'Death Anniversary', 'Other',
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

  const targetQuarterDate = getTargetQuarterDate(getTodayLocal(), currentQuarterOffset);
  const meta = formatQuarterMeta(targetQuarterDate, currentQuarterOffset);

  const subEl = document.getElementById('events-quarter-sub');
  if (subEl) subEl.textContent = meta.subLabel;
  document.getElementById('events-quarter-reset-wrap')?.classList.toggle('hidden', currentQuarterOffset === 0);

  const filteredEvents = events
    .filter(ev => isEventInTargetQuarter(ev, targetQuarterDate, currentQuarterOffset === 0))
    .filter(ev => currentEventTypeFilter === 'All' || ev.type === currentEventTypeFilter)
    .sort((a, b) => (getEventChronologicalKey(a) - getEventChronologicalKey(b)) || String(a.date || '').localeCompare(String(b.date || '')));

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
  const eventTypeVal = document.getElementById('event-type').value || document.getElementById('event-type-search').value || 'Birthday';
  if (eventTypeVal && !customEventTypes.includes(eventTypeVal)) {
    customEventTypes.push(eventTypeVal);
    await setMeta('customEventTypes', customEventTypes);
  }
  const eventObj = {
    persons: [...selectedEventPersons],
    type: eventTypeVal,
    date: document.getElementById('event-date').value,
  };
  if (id) eventObj.id = parseInt(id, 10);
  await saveItem('events', eventObj);
  resetEventForm();
  document.getElementById('event-modal')?.classList.add('hidden');
  renderEvents();
  renderPeople();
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
  return getWeekDateStrings(startDate).some(dStr => (!minStr || dStr >= minStr) && isEventOnDate(ev, dStr));
}

function isEventInMonth(ev, targetDate, minDateObj = null) {
  if (!ev.date) return false;
  const eDate = parseLocalDate(ev.date);
  const tDate = parseLocalDate(targetDate);
  if (eDate.getMonth() !== tDate.getMonth()) return false;
  if (minDateObj && new Date(tDate.getFullYear(), eDate.getMonth(), eDate.getDate()) < parseLocalDate(minDateObj)) return false;
  return true;
}

function isEventInQuarter(ev, targetDate, minDateObj = null) {
  if (!ev.date) return false;
  const eDate = parseLocalDate(ev.date);
  const tDate = parseLocalDate(targetDate);
  if (Math.floor(eDate.getMonth() / 3) !== Math.floor(tDate.getMonth() / 3)) return false;
  if (minDateObj && new Date(tDate.getFullYear(), eDate.getMonth(), eDate.getDate()) < parseLocalDate(minDateObj)) return false;
  return true;
}

// --- REMINDERS TAB ---
function getNthWeekdayOfMonth(year, month, weekNum, targetWeekday) {
  if (weekNum === -1) {
    const lastDay = new Date(year, month + 1, 0);
    return new Date(year, month, lastDay.getDate() - ((lastDay.getDay() - targetWeekday + 7) % 7));
  }
  const firstDay = new Date(year, month, 1);
  const dayOfMonth = 1 + ((targetWeekday - firstDay.getDay() + 7) % 7) + (weekNum - 1) * 7;
  return dayOfMonth > new Date(year, month + 1, 0).getDate() ? null : new Date(year, month, dayOfMonth);
}

function resetReminderForm() {
  document.getElementById('reminder-modal-heading').textContent = 'New Reminder';
  document.getElementById('reminder-form').reset();
  document.getElementById('reminder-id').value = '';
  const todayObj = getTodayLocal();
  const startInput = document.getElementById('reminder-start-date');
  if (startInput) startInput.value = toIsoDateStr(todayObj);
  const endInput = document.getElementById('reminder-end-date');
  if (endInput) endInput.value = DEFAULT_REMINDER_END_DATE;
  setReminderModeToggle('reminder');
  const repeatsToggle = document.getElementById('reminder-repeats-toggle');
  if (repeatsToggle) {
    repeatsToggle.checked = true;
    document.getElementById('reminder-repeat-options')?.classList.remove('hidden');
  }
  const intervalInput = document.getElementById('reminder-repeat-interval');
  if (intervalInput) intervalInput.value = 1;
  setReminderRepeatMode('days');
  populateMonthlyDayDropdown(todayObj.getDate());
  const patternDay = document.getElementById('monthly-pattern-day');
  if (patternDay) patternDay.checked = true;
  const wnSel = document.getElementById('monthly-week-num-select');
  if (wnSel) wnSel.value = String(Math.min(4, Math.ceil(todayObj.getDate() / 7)));
  const wdSel = document.getElementById('monthly-weekday-select');
  if (wdSel) wdSel.value = String(todayObj.getDay());
  document.querySelectorAll('.day-chip').forEach(c => c.classList.remove('selected'));
  setDropdownValue('reminder-aspect-search', 'reminder-aspect', currentAspect || customAspects[0] || 'Daily');
}

function generateReminderOccurrences(reminder) {
  const occurrences = [];
  const start = parseLocalDate(reminder.startDate);
  const end = parseLocalDate(reminder.endDate || DEFAULT_REMINDER_END_DATE);
  if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return occurrences;

  const existingMap = new Map();
  if (Array.isArray(reminder.occurrences)) {
    reminder.occurrences.forEach(occ => {
      if (occ && occ.date) existingMap.set(occ.date, Boolean(occ.completed));
    });
  }

  const repeatsEnabled = reminder.repeats !== undefined ? Boolean(reminder.repeats) : true;
  if (!repeatsEnabled) {
    const dateStr = toIsoDateStr(start);
    return [{ date: dateStr, completed: existingMap.get(dateStr) || false }];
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

    while (new Date(year, month, 1) <= end) {
      if (monthIndex % monthsInterval === 0) {
        const occDate = (monthlyPattern === 'nthWeekday' && !Number.isNaN(targetWeekday))
          ? getNthWeekdayOfMonth(year, month, targetWeekNum, targetWeekday)
          : new Date(year, month, Math.min(targetDayOfMonth, new Date(year, month + 1, 0).getDate()));

        if (occDate) {
          if (occDate > end) break;
          if (occDate >= start) {
            const dateStr = toIsoDateStr(occDate);
            occurrences.push({ date: dateStr, completed: existingMap.get(dateStr) || false });
          }
        }
      }
      if (++month > 11) { month = 0; year += 1; }
      monthIndex += 1;
    }
    return occurrences;
  }

  const interval = Math.max(1, parseInt(reminder.weeksInterval || reminder.repeatInterval, 10) || 1);
  const selectedDays = Array.isArray(reminder.days) ? reminder.days : [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());

  while (cursor <= end) {
    const weeksDiff = Math.floor((cursor - start) / (86400000 * 7));
    if ((weeksDiff % interval) === 0 && (selectedDays.length === 0 || selectedDays.includes(cursor.getDay()))) {
      const dateStr = toIsoDateStr(cursor);
      occurrences.push({ date: dateStr, completed: existingMap.get(dateStr) || false });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return occurrences;
}

function getReminderOccurrenceDates(r) {
  return (Array.isArray(r.occurrences) && r.occurrences.length) ? r.occurrences : generateReminderOccurrences(r);
}

function getReminderOccurrencesOnDate(r, dateObj) {
  const targetStr = toIsoDateStr(parseLocalDate(dateObj));
  return getReminderOccurrenceDates(r).filter(occ => occ.date === targetStr);
}

function isReminderOnDate(r, date) {
  return getReminderOccurrencesOnDate(r, date).length > 0;
}

async function toggleReminderOccurrenceCompletion(reminderId, occDate) {
  const rem = (await getAll('reminders')).find(item => item.id == reminderId);
  if (!rem) return;

  const mode = getReminderMode(rem);
  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);

  if (mode === 'routine' && occDate !== todayStr) return;

  if (mode === 'alert') {
    const occs = getReminderOccurrenceDates(rem);
    const existingTodayIdx = occs.findIndex(o => o.date === todayStr);
    const isCurrentlyCompletedToday = existingTodayIdx !== -1 && Boolean(occs[existingTodayIdx].completed);
    const cycleDays = getReminderCycleDays(rem);
    const endStr = rem.endDate || DEFAULT_REMINDER_END_DATE;
    const repeatsEnabled = rem.repeats !== undefined ? Boolean(rem.repeats) : true;
    const pastOccs = occs.filter(o => o.date < todayStr);

    if (!isCurrentlyCompletedToday) {
      pastOccs.push({ date: todayStr, completed: true });
      const nextTarget = new Date(today.getFullYear(), today.getMonth(), today.getDate() + cycleDays);
      rem.occurrences = repeatsEnabled
        ? [...pastOccs, ...generateEveryNDaysOccurrences(toIsoDateStr(nextTarget), cycleDays, endStr)]
        : pastOccs;
    } else {
      rem.occurrences = repeatsEnabled
        ? [...pastOccs, ...generateEveryNDaysOccurrences(todayStr, cycleDays, endStr)]
        : [...pastOccs, { date: todayStr, completed: false }];
    }
  } else {
    rem.occurrences = getReminderOccurrenceDates(rem).map(occ =>
      occ.date === occDate ? { ...occ, completed: !occ.completed } : occ
    );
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
}

function getReminderCompletionScoreThroughYesterday(reminder) {
  const start = parseLocalDate(reminder.startDate);
  if (!start || Number.isNaN(start.getTime())) return 0;
  const today = getTodayLocal();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (yesterday < start) return 0;

  const occs = getReminderOccurrenceDates(reminder).filter(occ => occ.date <= toIsoDateStr(yesterday));
  if (!occs.length) return 0;
  return Math.round((occs.filter(occ => Boolean(occ.completed)).length / occs.length) * 100);
}

function getPersonReminderCompletionStats(person, allReminders) {
  const rem = allReminders.find(r => String(r.linkedPersonId) === String(person.id));
  if (!rem) return null;
  const todayStr = toIsoDateStr(getTodayLocal());
  const dueOccs = getReminderOccurrenceDates(rem).filter(occ => occ.date <= todayStr);
  const completedCount = dueOccs.filter(occ => Boolean(occ.completed)).length;
  return {
    reminderId: rem.id,
    pct: dueOccs.length > 0 ? Math.round((completedCount / dueOccs.length) * 100) : 0,
    completedCount,
    dueCount: dueOccs.length
  };
}

async function duplicateReminderItem(reminder) {
  const mode = getReminderMode(reminder);
  const copy = {
    ...reminder,
    title: `${reminder.title} (Copy)`,
    mode,
    routine: mode === 'routine',
    days: Array.isArray(reminder.days) ? [...reminder.days] : [],
    occurrences: []
  };
  delete copy.id;
  delete copy.linkedPersonId;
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

  if (!occs.length) return parseLocalDate(reminder.startDate) || today;

  // Prefer nearest uncompleted instance on or after today, else earliest instance on or after today, else latest past instance
  const nextUncompleted = occs.find(o => o.date >= todayStr && !o.completed);
  if (nextUncompleted) return parseLocalDate(nextUncompleted.date);

  const nextAny = occs.find(o => o.date >= todayStr);
  if (nextAny) return parseLocalDate(nextAny.date);

  return parseLocalDate(occs[occs.length - 1].date) || today;
}

async function openReminderHabitCalendar(reminderId) {
  const rem = (await getAll('reminders')).find(r => r.id == reminderId);
  if (!rem) return;
  activeHabitReminderId = rem.id;
  const nearestDate = getNearestReminderInstanceDate(rem);
  activeHabitMonthDate = new Date(nearestDate.getFullYear(), nearestDate.getMonth(), 1);
  document.getElementById('reminder-calendar-modal').classList.remove('hidden');
  await renderReminderHabitCalendarModal();
}

async function renderReminderHabitCalendarModal() {
  if (!activeHabitReminderId) return;
  const rem = (await getAll('reminders')).find(r => r.id == activeHabitReminderId);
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
  const occMap = new Map(occs.map(o => [o.date, Boolean(o.completed)]));

  const grid = document.getElementById('habit-calendar-grid');
  grid.innerHTML = '';

  ['M', 'T', 'W', 'T', 'F', 'S', 'S'].forEach(d => {
    const el = document.createElement('div');
    el.className = 'habit-cal-dow';
    el.textContent = d;
    grid.appendChild(el);
  });

  const firstOfMonth = new Date(year, month, 1);
  const gridStart = new Date(year, month, 1 - ((firstOfMonth.getDay() + 6) % 7));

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
      if (remMode !== 'routine' || dateStr === todayStr) {
        cell.title = 'Click to toggle completion';
        cell.addEventListener('click', () => toggleReminderOccurrenceCompletion(rem.id, dateStr));
      } else {
        cell.title = 'Routine completion can only be marked on the current day';
      }
    }
    cell.textContent = cellDate.getDate();
    grid.appendChild(cell);
  }

  document.getElementById('habit-month-done').textContent = String(monthDoneCount);
  document.getElementById('habit-total-done').textContent = String(occs.filter(o => Boolean(o.completed)).length);
}

function toggleReminderAspectAccordion(aspectName) {
  expandedReminderAspect = expandedReminderAspect === aspectName ? null : aspectName;
  renderReminders();
}

async function renderReminders() {
  const reminders = await getAll('reminders');
  customAspects = [...new Set(['Daily', 'People', ...reminders.map(r => r.aspect).filter(Boolean), ...customAspects])];

  document.getElementById('aspect-chips').innerHTML = ['All', ...customAspects].map(a => `
    <div class="chip ${currentAspect === a ? 'active' : ''}" onclick="selectAspect('${escapeJsArg(a)}')">${escapeHtml(a)}</div>
  `).join('');

  const curAspectVal = document.getElementById('reminder-aspect')?.value;
  if (!curAspectVal || !customAspects.includes(curAspectVal)) {
    setDropdownValue('reminder-aspect-search', 'reminder-aspect', customAspects[0] || 'Daily');
  }

  const remindersList = document.getElementById('reminders-list');
  remindersList.innerHTML = '';

  const aspectsToRender = currentAspect === 'All' ? customAspects : [currentAspect];
  aspectsToRender.forEach(aspectName => {
    const groupReminders = reminders.filter(r => (r.aspect || 'Daily') === aspectName);
    const isExpanded = expandedReminderAspect === aspectName;

    const groupBox = document.createElement('div');
    groupBox.className = 'aspect-group';

    const groupHeader = document.createElement('div');
    groupHeader.className = 'aspect-group-header';
    groupHeader.innerHTML = `<span>${escapeHtml(aspectName)} (${groupReminders.length})</span><span>${isExpanded ? '▾' : '▸'}</span>`;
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
  if (a !== 'All') expandedReminderAspect = a;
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
  const repeatMode = unitVal === 'days' ? 'intervalDays' : (unitVal === 'month' ? 'monthly' : 'weekly');
  const repeatInterval = Math.max(1, parseInt(document.getElementById('reminder-repeat-interval')?.value, 10) || 1);
  const monthlyPattern = document.querySelector('input[name="monthly-pattern-type"]:checked')?.value || 'dayOfMonth';
  const aspectVal = document.getElementById('reminder-aspect').value || document.getElementById('reminder-aspect-search').value || 'Daily';

  if (aspectVal && !customAspects.includes(aspectVal)) customAspects.push(aspectVal);

  let existingOccurrences = [];
  let linkedPersonId = undefined;
  if (id) {
    const found = (await getAll('reminders')).find(item => item.id == parseInt(id, 10));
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
    monthlyDayOfMonth: parseInt(document.getElementById('monthly-day-select')?.value, 10) || 1,
    monthlyWeekNum: parseInt(document.getElementById('monthly-week-num-select')?.value, 10) || 1,
    monthlyWeekday: parseInt(document.getElementById('monthly-weekday-select')?.value, 10) || 0,
    aspect: aspectVal,
    days: selectedDays,
    occurrences: existingOccurrences
  };
  if (linkedPersonId !== undefined) reminder.linkedPersonId = linkedPersonId;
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
    return String(person.notes).split('
').map(s => s.trim()).filter(Boolean).map((line, i) => ({
      id: `legacy-${i}`,
      text: line,
      createdAt: Date.now()
    }));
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
  if (remSel) { remSel.value = '30'; remSel.disabled = true; }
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
  const file = e.target.files?.[0];
  const imgSrc = file ? await readAsDataURL(file) : editingPersonPhoto;
  preview.innerHTML = imgSrc
    ? `<img src="${imgSrc}" alt="Photo preview" onclick="openFullPhotoModal('${escapeJsArg(imgSrc)}', 'Photo Preview')">`
    : '';
}

function selectPersonType(typeName) {
  currentPersonType = typeName;
  renderPeople();
}

function addPersonTypePrompt(prefill = '') {
  const name = prompt('Enter new Person Type:', prefill || '');
  if (name && name.trim()) {
    const clean = name.trim();
    if (!customPersonTypes.includes(clean)) customPersonTypes.push(clean);
    currentPersonType = clean;
    setDropdownValue('person-type-search', 'person-type', clean);
    renderPeople();
  }
}

async function renderPeople() {
  const [people, tasks, events, reminders] = await Promise.all([
    getAll('people'), getAll('tasks'), getAll('events'), getAll('reminders')
  ]);

  customPersonTypes = [...new Set(['General', ...people.map(p => p.type).filter(Boolean), ...customPersonTypes])];
  const chipsContainer = document.getElementById('person-type-chips');
  if (chipsContainer) {
    chipsContainer.innerHTML = ['All', ...customPersonTypes].map(t => `
      <div class="chip ${currentPersonType === t ? 'active' : ''}" onclick="selectPersonType('${escapeJsArg(t)}')">${escapeHtml(t)}</div>
    `).join('');
  }

  const curTypeVal = document.getElementById('person-type')?.value;
  if (!curTypeVal || !customPersonTypes.includes(curTypeVal)) {
    setDropdownValue('person-type-search', 'person-type', customPersonTypes[0] || 'General');
  }

  const q = peopleSearchQuery;
  const filteredPeople = people
    .filter(p => currentPersonType === 'All' || (p.type || 'General') === currentPersonType)
    .filter(p => {
      if (!q) return true;
      return (p.name || '').toLowerCase().includes(q) ||
        (p.code || '').toLowerCase().includes(q) ||
        (p.type || '').toLowerCase().includes(q) ||
        (Array.isArray(p.phones) && p.phones.some(ph => String(ph).toLowerCase().includes(q))) ||
        (Array.isArray(p.emails) && p.emails.some(em => String(em).toLowerCase().includes(q)));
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
      avatar.textContent = (p.name || 'P').split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase() || '👤';
      header.appendChild(avatar);
    }

    const resolvedRels = getPersonRelationshipsResolved(p, people);
    const hasRelationship = resolvedRels.length > 0;
    const pNameLower = (p.name || '').trim().toLowerCase();
    const personEvents = events.filter(ev =>
      Array.isArray(ev.persons) && ev.persons.some(pn => String(pn).trim().toLowerCase() === pNameLower)
    );
    const hasBirthday = personEvents.some(ev => (ev.type || '').trim().toLowerCase() === 'birthday');
    const hasAnniversary = personEvents.some(ev => (ev.type || '').trim().toLowerCase() === 'anniversary');

    const infoCol = document.createElement('div');
    infoCol.innerHTML = `
      <div class="item-title">${escapeHtml(p.name)}</div>
      <div class="person-code-subline">${escapeHtml(p.code || '')} • ${escapeHtml(p.type || 'General')}</div>
      <div class="person-rba-row">
        <span class="rba-circle ${hasRelationship ? 'active-r' : ''}" title="${hasRelationship ? 'Relationship added' : 'No relationship'}">R</span>
        <span class="rba-circle ${hasBirthday ? 'active-b' : ''}" title="${hasBirthday ? 'Birthday event added' : 'No birthday event'}">B</span>
        <span class="rba-circle ${hasAnniversary ? 'active-a' : ''}" title="${hasAnniversary ? 'Anniversary event added' : 'No anniversary event'}">A</span>
      </div>
    `;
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

    const relBadge = document.createElement('span');
    relBadge.className = 'person-rel-badge';
    relBadge.textContent = (resolvedRels[0] && resolvedRels[0].relName) || (p.type || 'General');
    topBadgesRow.appendChild(relBadge);
    rightCol.appendChild(topBadgesRow);

    const firstPhone = Array.isArray(p.phones) && p.phones.length ? String(p.phones[0]).replace(/[^+\d]/g, '') : '';
    const firstEmail = Array.isArray(p.emails) && p.emails.length ? String(p.emails[0]).trim() : '';

    const iconsRow = document.createElement('div');
    iconsRow.className = 'quick-contact-icons';
    iconsRow.innerHTML = `
      <a class="quick-icon-pill ${firstPhone ? '' : 'disabled'}" href="${firstPhone ? `tel:${encodeURIComponent(firstPhone)}` : '#'}" title="${firstPhone ? `Call ${escapeHtml(p.phones[0])}` : 'No phone'}" onclick="event.stopPropagation()">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
      </a>
      <a class="quick-icon-pill ${firstEmail ? '' : 'disabled'}" href="${firstEmail ? `mailto:${encodeURIComponent(firstEmail)}` : '#'}" title="${firstEmail ? `Email ${escapeHtml(firstEmail)}` : 'No email'}" onclick="event.stopPropagation()">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>
      </a>
    `;
    rightCol.appendChild(iconsRow);

    item.append(header, rightCol);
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
  const row = document.createElement('div');
  row.className = 'dynamic-row';
  row.innerHTML = `
    <input type="text" name="${name}" value="${escapeHtml(value)}" placeholder="Enter ${name}...">
    <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  document.getElementById(containerId).appendChild(row);
}

function createSearchableRelationshipRowHtml({ targetId = '', targetName = '', relName = '', rowIndex = 0, mode = 'modal' }) {
  const uid = `${mode}-rel-${rowIndex}-${Math.random().toString(36).slice(2, 6)}`;
  return `
    <div class="dynamic-row rel-dynamic-row" data-rel-uid="${uid}">
      <div class="searchable-select-container" style="flex:1;">
        <input type="text" class="rel-person-search-input" id="${uid}-search" value="${escapeHtml(targetName)}" placeholder="Search person..." autocomplete="off" onfocus="renderRelPersonDropdown('${uid}')" oninput="renderRelPersonDropdown('${uid}')">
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
  const filtered = (window.cachedPeople || []).filter(p =>
    (p.name || '').toLowerCase().includes(q) || (p.code || '').toLowerCase().includes(q)
  );

  resultsEl.innerHTML = !filtered.length
    ? '<div class="search-result-item text-muted">No matching person</div>'
    : filtered.map(p => `
        <div class="search-result-item ${String(p.id) === String(hiddenEl.value) ? 'selected' : ''}" onclick="selectRelPersonOption('${uid}', '${p.id}', '${escapeJsArg(p.name)}')">
          ${escapeHtml(p.name)} (${escapeHtml(p.code || '')})
        </div>
      `).join('');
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
  const targetPerson = (window.cachedPeople || []).find(p => String(p.id) === String(targetId));
  const wrapper = document.createElement('div');
  wrapper.innerHTML = createSearchableRelationshipRowHtml({
    targetId,
    targetName: targetPerson ? targetPerson.name : '',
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
  const code = document.getElementById('person-serial-code').value || generateNextPersonCode(people);

  const photoInput = document.getElementById('person-photo-input');
  const photoData = photoInput.files?.[0] ? await readAsDataURL(photoInput.files[0]) : (id ? editingPersonPhoto : null);

  const phones = Array.from(document.querySelectorAll('#person-form input[name="phone"]')).map(i => i.value.trim()).filter(Boolean);
  const emails = Array.from(document.querySelectorAll('#person-form input[name="email"]')).map(i => i.value.trim()).filter(Boolean);
  const relationships = Array.from(document.querySelectorAll('#person-form .rel-dynamic-row')).reduce((acc, row) => {
    const targetId = row.querySelector('.rel-target-hidden')?.value;
    const relName = row.querySelector('.rel-name-input')?.value.trim();
    if (targetId) acc.push({ targetId, relName: relName || 'Related' });
    return acc;
  }, []);

  const personType = document.getElementById('person-type')?.value || document.getElementById('person-type-search')?.value.trim() || 'General';
  if (!customPersonTypes.includes(personType)) customPersonTypes.push(personType);

  const reminderEnabled = Boolean(document.getElementById('person-reminder-enabled')?.checked);
  const reminderDays = parseInt(document.getElementById('person-reminder-days')?.value, 10) || 30;
  const notesText = document.getElementById('person-notes').value || '';
  const existingPerson = id ? people.find(item => item.id == parseInt(id, 10)) : null;
  const previousRelationships = existingPerson && Array.isArray(existingPerson.relationships)
    ? existingPerson.relationships.map(r => ({ ...r }))
    : [];

  let notesList = existingPerson ? normalizePersonNotes(existingPerson) : [];
  if ((!id && notesText.trim()) || (existingPerson && notesText.trim() !== (existingPerson.notes || '').trim())) {
    notesList = notesText.trim().split('
').map(s => s.trim()).filter(Boolean).map((line, i) => ({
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
    notes: notesList.map(n => n.text).join('
'),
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
  if (!people.length) return 'P00001';
  const codes = people.map(p => p.code).filter(Boolean).sort();
  const lastCode = codes[codes.length - 1];
  const prefix = lastCode.charAt(0);
  const num = parseInt(lastCode.slice(1), 10) + 1;
  return num > 99999
    ? `${String.fromCharCode(prefix.charCodeAt(0) + 1)}00001`
    : `${prefix}${String(num).padStart(5, '0')}`;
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
      relationships: getPersonRelationshipsResolved(p, allPeople),
      notesList: notesList.map(n => ({ ...n }))
    };
    personEditDraft = draft;

    const photoPreviewHtml = draft.photo
      ? `<img id="direct-edit-photo-img" src="${draft.photo}" style="width:88px;height:88px;border-radius:50%;object-fit:cover;" class="clickable-photo" alt="${escapeHtml(draft.name)}" onclick="openFullPhotoModal('${escapeJsArg(draft.photo)}', '${escapeJsArg(draft.name)}')">`
      : `<div id="direct-edit-photo-placeholder" style="font-size:40px;">👤</div>`;

    const buildRows = (arr, cls, placeholder, getVal) => arr.map(item => `
      <div class="dynamic-row">
        <input type="text" class="${cls}" value="${escapeHtml(getVal(item))}" placeholder="${placeholder}">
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
            ${[7, 15, 30, 90].map(d => `<option value="${d}" ${Number(draft.reminderDays) === d ? 'selected' : ''}>${d} days</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Phone Numbers</h4>
          <button type="button" class="plus-mini-btn" onclick="addDirectEditRow('direct-edit-phones-list', 'direct-edit-phone-input', 'Phone number...')">+</button>
        </div>
        <div id="direct-edit-phones-list">${buildRows(draft.phones, 'direct-edit-phone-input', 'Phone number...', v => v)}</div>
      </div>

      <div class="person-box-section">
        <div class="person-notes-header">
          <h4>Email Addresses</h4>
          <button type="button" class="plus-mini-btn" onclick="addDirectEditRow('direct-edit-emails-list', 'direct-edit-email-input', 'Email address...')">+</button>
        </div>
        <div id="direct-edit-emails-list">${buildRows(draft.emails, 'direct-edit-email-input', 'Email address...', v => v)}</div>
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
          <button type="button" class="plus-mini-btn" onclick="addDirectEditRow('direct-edit-notes-list', 'direct-edit-note-input', 'Note...')">+</button>
        </div>
        <div id="direct-edit-notes-list">${buildRows(draft.notesList, 'direct-edit-note-input', 'Note...', n => n.text)}</div>
      </div>

      <div style="margin-top:16px; display:flex; gap:8px;">
        <button type="button" class="btn btn-mint" onclick="saveDirectPersonChanges(${p.id})">Save Changes</button>
        <button type="button" class="btn btn-secondary" onclick="cancelDirectPersonEdit(${p.id})">Cancel</button>
      </div>
    `;
    modal.classList.remove('hidden');
    return;
  }

  const combinedRels = getPersonRelationshipsResolved(p, allPeople);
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
    <div class="person-box-section"><h4>Connect Reminder</h4>${reminderViewHtml}</div>
    <div class="person-box-section"><h4>Phone Numbers</h4>${phonesHtml}</div>
    <div class="person-box-section"><h4>Email Addresses</h4>${emailsHtml}</div>
    <div class="person-box-section"><h4>Relationships</h4>${relHtml}</div>
    <div class="person-box-section"><h4>Associated Tasks</h4>${personTasks.length ? personTasks.map(t => `<p>• ${escapeHtml(t.title)} (${escapeHtml(t.deadline)})</p>`).join('') : '<p class="text-muted">None</p>'}</div>
    <div class="person-box-section"><h4>Associated Events</h4>${personEvents.length ? personEvents.map(ev => `<p>• ${escapeHtml(ev.type)} (${escapeHtml(ev.date)})</p>`).join('') : '<p class="text-muted">None</p>'}</div>
    <div class="person-box-section">
      <div class="person-notes-header">
        <h4>Notes</h4>
        <button type="button" class="plus-mini-btn" title="Add note" aria-label="Add note" onclick="openPersonAddNoteInput()">+</button>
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
  personEditDraft = {
    name: p.name || '',
    type: p.type || 'General',
    photo: p.photo || null,
    reminderEnabled: Boolean(p.reminderEnabled),
    reminderDays: p.reminderDays || 30,
    phones: Array.isArray(p.phones) ? [...p.phones] : [],
    emails: Array.isArray(p.emails) ? [...p.emails] : [],
    relationships: getPersonRelationshipsResolved(p, people),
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
  const file = e.target.files?.[0];
  if (!file || !personEditDraft) return;
  const dataUrl = await readAsDataURL(file);
  personEditDraft.photo = dataUrl;
  const wrap = document.getElementById('direct-edit-photo-wrap');
  if (wrap) {
    wrap.innerHTML = `<img id="direct-edit-photo-img" src="${dataUrl}" style="width:88px;height:88px;border-radius:50%;object-fit:cover;" class="clickable-photo" alt="Photo">`;
  }
}

function addDirectEditRow(listId, inputClass, placeholder) {
  const list = document.getElementById(listId);
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'dynamic-row';
  row.innerHTML = `
    <input type="text" class="${inputClass}" value="" placeholder="${placeholder}">
    <button type="button" class="btn-sm" onclick="this.parentElement.remove()">X</button>
  `;
  list.appendChild(row);
  row.querySelector('input')?.focus();
}

function addDirectEditRelationshipRow() {
  const list = document.getElementById('direct-edit-rels-list');
  if (!list) return;
  const wrapper = document.createElement('div');
  wrapper.innerHTML = createSearchableRelationshipRowHtml({ rowIndex: list.children.length, mode: 'direct' });
  const rowEl = wrapper.firstElementChild;
  list.appendChild(rowEl);
  rowEl.querySelector('.rel-person-search-input')?.focus();
}

async function saveDirectPersonChanges(personId) {
  const [people, tasks, events] = await Promise.all([getAll('people'), getAll('tasks'), getAll('events')]);
  const person = people.find(item => item.id == personId);
  if (!person) return;

  const previousRelationships = Array.isArray(person.relationships) ? person.relationships.map(r => ({ ...r })) : [];
  const name = document.getElementById('direct-edit-name')?.value.trim();
  if (!name) return;

  const pType = document.getElementById('direct-edit-type')?.value.trim() || 'General';
  if (!customPersonTypes.includes(pType)) customPersonTypes.push(pType);

  const relationships = Array.from(document.querySelectorAll('#direct-edit-rels-list .rel-dynamic-row')).reduce((acc, row) => {
    const targetId = row.querySelector('.rel-target-hidden')?.value;
    const relName = row.querySelector('.rel-name-input')?.value.trim();
    if (targetId) acc.push({ targetId, relName: relName || 'Related' });
    return acc;
  }, []);

  const notesList = Array.from(document.querySelectorAll('#direct-edit-notes-list .direct-edit-note-input'))
    .map(inp => inp.value.trim())
    .filter(Boolean)
    .map((text, idx) => ({ id: `${Date.now()}-${idx}`, text, createdAt: Date.now() }));

  person.name = name;
  person.type = pType;
  person.reminderEnabled = Boolean(document.getElementById('direct-edit-reminder-enabled')?.checked);
  person.reminderDays = parseInt(document.getElementById('direct-edit-reminder-days')?.value, 10) || 30;
  if (personEditDraft && personEditDraft.photo !== undefined) person.photo = personEditDraft.photo;
  person.phones = Array.from(document.querySelectorAll('#direct-edit-phones-list .direct-edit-phone-input')).map(i => i.value.trim()).filter(Boolean);
  person.emails = Array.from(document.querySelectorAll('#direct-edit-emails-list .direct-edit-email-input')).map(i => i.value.trim()).filter(Boolean);
  person.relationships = relationships;
  person.notesList = notesList;
  person.notes = notesList.map(n => n.text).join('
');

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
  const noteText = document.getElementById('person-new-note-text')?.value.trim() || '';
  if (!noteText) return;

  const [people, tasks, events, reminders] = await Promise.all([
    getAll('people'), getAll('tasks'), getAll('events'), getAll('reminders')
  ]);
  const person = people.find(p => p.id == personId);
  if (!person) return;

  const updatedList = normalizePersonNotes(person);
  updatedList.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: noteText, createdAt: Date.now() });
  person.notesList = updatedList;
  person.notes = updatedList.map(n => n.text).join('
');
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
  if (!confirm('Delete this person?')) return;
  await deletePersonAndCleanup(id);
  isPersonDetailEditing = false;
  personEditDraft = null;
  document.getElementById('person-details-modal').classList.add('hidden');
  renderPeople();
  renderReminders();
  renderHome();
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
  document.getElementById('action-modal-title').textContent = titleMap[storeName] || `Manage ${storeName.slice(0, -1)}`;
  document.getElementById('action-duplicate-btn')?.classList.toggle('hidden', storeName !== 'reminders');
  document.getElementById('action-modal').classList.remove('hidden');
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
    await putDayLogRecord({ date: item.date, secDateKey: getSecondaryCalendarKey(parseLocalDate(item.date)), entries });
    if (document.getElementById('day-log-entries-list')) renderDayLogEntriesList(item.date, entries);
    document.getElementById('action-modal').classList.add('hidden');
    selectedLongPressItem = null;
    renderJournal();
    return;
  }

  if (storeName === 'people') {
    await deletePersonAndCleanup(item.id);
  } else {
    await deleteItem(storeName, item.id);
  }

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
      journalDateFilterActive = true;
      renderJournal();
      const qf = document.getElementById('journal-quick-form');
      if (qf) qf.classList.remove('hidden');
      const lbl = document.getElementById('journal-quick-label');
      const txt = document.getElementById('journal-quick-text');
      if (lbl) lbl.value = item.label || '';
      if (txt) { txt.value = item.text || ''; txt.focus(); }
      editingLogContext = { id: item.id, date: item.date };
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
    const endEl = document.getElementById('reminder-end-date');
    if (endEl) endEl.value = item.endDate || DEFAULT_REMINDER_END_DATE;

    setReminderModeToggle(getReminderMode(item));
    const repeatsVal = item.repeats !== undefined ? Boolean(item.repeats) : true;
    const repeatsToggle = document.getElementById('reminder-repeats-toggle');
    if (repeatsToggle) {
      repeatsToggle.checked = repeatsVal;
      document.getElementById('reminder-repeat-options')?.classList.toggle('hidden', !repeatsVal);
    }

    const isDays = item.repeatMode === 'intervalDays' || item.repeatMode === 'days';
    const isMonthly = item.repeatMode === 'monthly';
    setReminderRepeatMode(isDays ? 'days' : (isMonthly ? 'monthly' : 'weekly'));

    const intervalEl = document.getElementById('reminder-repeat-interval');
    if (intervalEl) {
      intervalEl.value = isDays
        ? (item.intervalDays || item.repeatInterval || 1)
        : (isMonthly ? (item.monthsInterval || item.repeatInterval || 1) : (item.weeksInterval || item.repeatInterval || 1));
    }

    const startObj = parseLocalDate(item.startDate) || getTodayLocal();
    populateMonthlyDayDropdown(item.monthlyDayOfMonth || startObj.getDate());
    const patternRadio = document.getElementById(item.monthlyPattern === 'nthWeekday' ? 'monthly-pattern-nth' : 'monthly-pattern-day');
    if (patternRadio) patternRadio.checked = true;
    const wnSel = document.getElementById('monthly-week-num-select');
    if (wnSel) wnSel.value = String(item.monthlyWeekNum || Math.min(4, Math.ceil(startObj.getDate() / 7)));
    const wdSel = document.getElementById('monthly-weekday-select');
    if (wdSel) wdSel.value = String(item.monthlyWeekday !== undefined ? item.monthlyWeekday : startObj.getDay());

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
  const url = URL.createObjectURL(new Blob([jsonText], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function buildFullBackupPayload() {
  const [tasks, events, reminders, people, dayLogs] = await Promise.all([
    getAll('tasks'), getAll('events'), getAll('reminders'), getAll('people'), getAll('dayLogs')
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
    await applyAppIdentity(data.appName || appName, data.appDescription || appDescription, true);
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
  if ((await handle.queryPermission({ mode })) === 'granted') return true;
  return Boolean(handle.requestPermission && (await handle.requestPermission({ mode })) === 'granted');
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

  folderStatus.textContent = (backupDirHandle && backupDirHandle.name)
    ? `Default backup folder: ${backupDirHandle.name} (${BACKUP_FILENAME})`
    : (window.showDirectoryPicker
        ? 'Default backup folder: Asked on first Push Backup'
        : 'Folder picker not supported in this browser; downloads backup file.');
  lastRunStatus.textContent = `Last daily auto-backup: ${(await getMeta('lastAutoBackupDate')) || 'Never'}`;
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
  if (!isAuto && !backupDirHandle && window.showDirectoryPicker && !(await promptForDefaultBackupFolder())) return false;
  if (!isAuto && !confirm('Push current app data to backup?')) return false;

  const jsonText = JSON.stringify(await buildFullBackupPayload(), null, 2);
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
  if ((await getMeta('lastAutoBackupDate')) === todayStr) return;
  if (backupDirHandle && await verifyDirPermission(backupDirHandle, 'readwrite') && await pushBackupToFolder(true)) {
    await setMeta('lastAutoBackupDate', todayStr);
    await refreshBackupStatusUI();
  }
}

function updateDataFromBackup() {
  if (!confirm('Update app data from backup? This may overwrite existing records.')) return;
  const tempInput = document.createElement('input');
  tempInput.type = 'file';
  tempInput.accept = '.json';
  tempInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await applyBackupPayload(JSON.parse(await file.text()));
      alert('Data updated from backup file!');
    } catch (_) {
      alert('Invalid backup JSON file.');
    }
  });
  tempInput.click();
}

async function shareBackupFile() {
  const jsonText = JSON.stringify(await buildFullBackupPayload(), null, 2);
  const file = new File([jsonText], BACKUP_FILENAME, { type: 'application/json' });

  if (typeof navigator.share === 'function') {
    try {
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({ title: `${appName} Backup`, text: `${appName} backup (${BACKUP_FILENAME})`, files: [file] });
        return;
      }
      await navigator.share({ title: `${appName} Backup`, text: `${BACKUP_FILENAME}

${jsonText}` });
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
    const filtered = (window.cachedPeople || []).filter(p =>
      p.name.toLowerCase().includes(query) || (p.code && p.code.toLowerCase().includes(query))
    );
    resultsDiv.innerHTML = !filtered.length
      ? '<div class="search-result-item text-muted">No matches</div>'
      : filtered.map(p => `<div class="search-result-item" onclick="selectTaskPerson('${p.id}', '${escapeJsArg(p.name)}')">${escapeHtml(p.name)} (${escapeHtml(p.code)})</div>`).join('');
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
    const filtered = (window.cachedPeople || []).filter(p =>
      p.name.toLowerCase().includes(query) || (p.code && p.code.toLowerCase().includes(query))
    );
    resultsDiv.innerHTML = !filtered.length
      ? '<div class="search-result-item text-muted">No matches</div>'
      : filtered.map(p => `<div class="search-result-item" onclick="addEventPersonTag('${escapeJsArg(p.name)}')">${escapeHtml(p.name)} (${escapeHtml(p.code)})</div>`).join('');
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
  if (container) {
    container.innerHTML = selectedEventPersons.map(n => `
      <span class="tag-chip">${escapeHtml(n)} <span class="remove-tag" onclick="removeEventPersonTag('${escapeJsArg(n)}')">&times;</span></span>
    `).join('');
  }
}

// --- DYNAMIC @MENTION AUTOCOMPLETE & PERSON NOTE SYNC ---
function attachPersonMentionAutocomplete(textareaEl) {
  if (!textareaEl || textareaEl.dataset.mentionBound === '1') return;
  textareaEl.dataset.mentionBound = '1';

  const parent = textareaEl.parentElement;
  if (parent && getComputedStyle(parent).position === 'static') {
    parent.style.position = 'relative';
  }

  const dropdown = document.createElement('div');
  dropdown.className = 'mention-autocomplete-dropdown hidden';
  (parent || document.body).appendChild(dropdown);

  let activeIndex = 0;
  let currentMatches = [];
  let currentTriggerStart = -1;

  const hideDropdown = () => {
    dropdown.classList.add('hidden');
    currentMatches = [];
    currentTriggerStart = -1;
    activeIndex = 0;
  };

  const applyMentionSelection = (person) => {
    if (currentTriggerStart < 0) return;
    const cursorPos = textareaEl.selectionStart || 0;
    const before = textareaEl.value.slice(0, currentTriggerStart);
    const after = textareaEl.value.slice(cursorPos);
    const inserted = `@${person.name} `;
    textareaEl.value = `${before}${inserted}${after}`;
    const newPos = before.length + inserted.length;
    textareaEl.focus();
    textareaEl.setSelectionRange(newPos, newPos);
    hideDropdown();
  };

  const renderDropdown = () => {
    if (!currentMatches.length) {
      hideDropdown();
      return;
    }
    dropdown.innerHTML = currentMatches.map((p, idx) => `
      <div class="mention-option-item ${idx === activeIndex ? 'active' : ''}" data-idx="${idx}">
        <span>@${escapeHtml(p.name)}</span>
        <span class="text-muted" style="font-size:11px;">${escapeHtml(p.code || '')}</span>
      </div>
    `).join('');
    dropdown.querySelectorAll('.mention-option-item').forEach(el => {
      el.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        const idx = parseInt(el.dataset.idx, 10);
        if (currentMatches[idx]) applyMentionSelection(currentMatches[idx]);
      });
    });
    dropdown.classList.remove('hidden');
  };

  const updateMentions = async () => {
    const cursorPos = textareaEl.selectionStart || 0;
    const textBeforeCursor = textareaEl.value.slice(0, cursorPos);
    const atMatch = /(^|[\s([{"'])@([^\s@]*)$/.exec(textBeforeCursor);
    if (!atMatch) {
      hideDropdown();
      return;
    }

    const query = atMatch[2].toLowerCase();
    currentTriggerStart = cursorPos - atMatch[2].length - 1;

    const people = (window.cachedPeople && window.cachedPeople.length)
      ? window.cachedPeople
      : await getAll('people');
    window.cachedPeople = people;

    currentMatches = people
      .filter(p => (p.name || '').toLowerCase().includes(query) || (p.code || '').toLowerCase().includes(query))
      .slice(0, 8);
    activeIndex = 0;
    renderDropdown();
  };

  textareaEl.addEventListener('input', updateMentions);
  textareaEl.addEventListener('click', updateMentions);
  textareaEl.addEventListener('keydown', (e) => {
    if (dropdown.classList.contains('hidden') || !currentMatches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIndex = (activeIndex + 1) % currentMatches.length;
      renderDropdown();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIndex = (activeIndex - 1 + currentMatches.length) % currentMatches.length;
      renderDropdown();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      applyMentionSelection(currentMatches[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      hideDropdown();
    }
  });
  textareaEl.addEventListener('blur', () => setTimeout(hideDropdown, 150));
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\]/g, '\$&');
}

function formatLogTextWithMentions(text) {
  const escaped = escapeHtml(text);
  const people = [...(window.cachedPeople || [])].sort((a, b) => (b.name || '').length - (a.name || '').length);
  if (!people.length) return escaped;

  let result = escaped;
  people.forEach(p => {
    if (!p.name) return;
    const escapedName = escapeHtml(p.name);
    const re = new RegExp(`(^|[\s([{"'])(@${escapeRegex(escapedName)})(?=$|[\s.,!?;:)\]}"'])`, 'gi');
    result = result.replace(re, '$1<span class="mention-tag-highlight">$2</span>');
  });
  return result;
}

async function syncTaggedPeopleNotesFromLog(text, dateStr, logEntryId) {
  if (!text || !text.includes('@')) return;
  const people = await getAll('people');
  if (!people.length) return;

  const sortedPeople = [...people].sort((a, b) => (b.name || '').length - (a.name || '').length);
  const matchedPeople = [];
  const seenIds = new Set();

  for (const person of sortedPeople) {
    if (!person.name || seenIds.has(String(person.id))) continue;
    const re = new RegExp(`(^|[\s([{"'])@${escapeRegex(person.name)}(?=$|[\s.,!?;:)\]}"'])`, 'i');
    if (re.test(text)) {
      seenIds.add(String(person.id));
      matchedPeople.push(person);
    }
  }

  if (!matchedPeople.length) return;

  const noteFormatted = `[${dateStr}] ${text.trim()}`;
  for (const person of matchedPeople) {
    const notesList = normalizePersonNotes(person);
    const existingByLogIdx = logEntryId ? notesList.findIndex(n => n.sourceLogId === logEntryId) : -1;
    if (existingByLogIdx !== -1) {
      notesList[existingByLogIdx].text = noteFormatted;
    } else if (!notesList.some(n => n.text === noteFormatted)) {
      notesList.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: noteFormatted,
        sourceLogId: logEntryId || null,
        createdAt: Date.now()
      });
    }
    person.notesList = notesList;
    person.notes = notesList.map(n => n.text).join('
');
    await saveItem('people', person);
  }
}

async function createOrUpdateLogEntry({ dateStr, text, label = 'General', editId = null }) {
  const existing = await getDayLog(dateStr);
  const entries = normalizeDayLogEntries(existing);
  let entryId = editId;

  if (editId) {
    const idx = entries.findIndex(entry => entry.id === editId);
    if (idx !== -1) {
      entries[idx] = { ...entries[idx], text, label, updatedAt: Date.now() };
    }
  } else {
    entryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    entries.push({ id: entryId, text, label, createdAt: Date.now(), updatedAt: Date.now() });
  }

  await putDayLogRecord({
    date: dateStr,
    secDateKey: getSecondaryCalendarKey(parseLocalDate(dateStr)),
    entries
  });
  await syncTaggedPeopleNotesFromLog(text, dateStr, entryId);
  return entries;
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
  return dayLog.notes
    ? [{ id: 'legacy-1', text: dayLog.notes, label: 'General', createdAt: Date.now(), updatedAt: Date.now() }]
    : [];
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
      <div>${formatLogTextWithMentions(entry.text)}</div>
    `;
    addLongPressHandler(row, () => {
      openActionModal('dayLogs', { id: entry.id, date: dateStr, text: entry.text, label: entry.label || 'General' });
    });
    listEl.appendChild(row);
  });
}

async function toggleTaskFinishedFromDayModal(taskId, dayName, dateStr) {
  const allTasks = await getAll('tasks');
  const t = allTasks.find(item => item.id == taskId);
  if (!t) return;
  t.completed = !t.completed;
  await saveItem('tasks', t);
  renderTasks();
  renderHome();
  await showDayDetails(dayName, dateStr, allTasks, window._lastDayModalEvents || [], window._lastDayModalReminders || [], window._lastDayModalDateObj || null);
}

function renderClickableTasksHtml(taskList, dayName, dateStr) {
  if (!taskList.length) return '<p class="text-muted">None</p>';
  return taskList.map(t => `
    <div class="day-task-clickable ${t.completed ? 'completed' : ''}" onclick="toggleTaskFinishedFromDayModal(${t.id}, '${escapeJsArg(dayName)}', '${dateStr}')">
      ${t.completed ? '✓ ' : '• '}<strong>${escapeHtml(t.title)}</strong> [${escapeHtml(t.project)}]
    </div>
  `).join('');
}

async function stepDayDetailsModal(deltaDays) {
  if (!activeDayModalDateStr) return;
  const current = parseLocalDate(activeDayModalDateStr);
  const next = new Date(current.getFullYear(), current.getMonth(), current.getDate() + deltaDays);
  await showDayDetails(getDayNameFromDate(next), toIsoDateStr(next), null, null, null, next);
}

async function showDayDetails(dayName, dateStr, allOrDayTasks, events, reminders, targetDateObj = null) {
  activeDayModalDateStr = dateStr;
  const modal = document.getElementById('day-details-modal');
  const dateObj = targetDateObj ? parseLocalDate(targetDateObj) : parseLocalDate(dateStr);
  const today = getTodayLocal();
  const todayStr = toIsoDateStr(today);

  const [allTasks, allEvents, allReminders, people] = await Promise.all([
    Array.isArray(allOrDayTasks) ? Promise.resolve(allOrDayTasks) : getAll('tasks'),
    Array.isArray(events) ? Promise.resolve(events) : getAll('events').then(list => list.filter(ev => isEventOnDate(ev, dateObj))),
    Array.isArray(reminders) ? Promise.resolve(reminders) : getAll('reminders').then(list => list.filter(r => {
      const mode = getReminderMode(r);
      return mode === 'alert' ? (dateStr === todayStr && Boolean(getAlertStatusForToday(r, today))) : isReminderOnDate(r, dateObj);
    })),
    getAll('people')
  ]);
  window.cachedPeople = people;
  window._lastDayModalEvents = allEvents;
  window._lastDayModalReminders = allReminders;
  window._lastDayModalDateObj = dateObj;

  const toggleEl = document.getElementById('day-view-reminders-toggle');
  if (toggleEl) toggleEl.checked = dayViewShowReminders;
  const modeLbl = document.getElementById('day-view-mode-label');
  if (modeLbl) modeLbl.textContent = dayViewShowReminders ? 'Reminders' : 'Tasks & Events';

  const dayOnlyTasks = allTasks.filter(t => isTaskOnDate(t, dateObj));
  const dayOnlyIds = new Set(dayOnlyTasks.map(t => t.id));
  const weekTasks = allTasks.filter(t => isTaskInWeek(t, getStartOfWeek(dateObj, 0)) && !dayOnlyIds.has(t.id));
  const weekIds = new Set(weekTasks.map(t => t.id));
  const monthTasks = allTasks.filter(t => isTaskInMonth(t, dateObj) && !dayOnlyIds.has(t.id) && !weekIds.has(t.id));
  const monthIds = new Set(monthTasks.map(t => t.id));
  const quarterTasks = allTasks.filter(t => isTaskInQuarter(t, dateObj) && !dayOnlyIds.has(t.id) && !weekIds.has(t.id) && !monthIds.has(t.id));

  document.getElementById('day-modal-date-left').textContent = getRegularCalendarKey(dateObj);
  document.getElementById('day-modal-day-center').textContent = dayName;
  document.getElementById('day-modal-sec-right').textContent = getSecondaryCalendarKey(dateObj);

  const entries = normalizeDayLogEntries(await getDayLog(dateStr));
  editingLogContext = null;

  let html = '';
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
              const daysTxt = st.daysSince === 1 ? '1 day since' : `${st.daysSince} days since`;
              html += `
                <div class="occurrence-item ${st.completedToday ? 'completed' : ''}">
                  <label class="occurrence-left">
                    <input type="checkbox" ${st.completedToday ? 'checked' : ''} onchange="toggleReminderOccurrenceCompletion(${r.id}, '${todayStr}')">
                    <span class="occurrence-label"><strong>${escapeHtml(r.title)}</strong> (${daysTxt}) <span class="alert-badge">Alert</span></span>
                  </label>
                </div>`;
            }
          }
          return;
        }
        getReminderOccurrencesOnDate(r, dateObj).forEach(occ => {
          const isRoutineNotToday = remMode === 'routine' && occ.date !== todayStr;
          html += `
            <div class="occurrence-item ${occ.completed ? 'completed' : ''} ${isRoutineNotToday ? 'disabled-day' : ''}">
              <label class="occurrence-left">
                <input type="checkbox" ${occ.completed ? 'checked' : ''} ${isRoutineNotToday ? 'disabled' : ''} onchange="toggleReminderOccurrenceCompletion(${r.id}, '${escapeJsArg(occ.date)}')">
                <span class="occurrence-label"><strong>${escapeHtml(r.title)}</strong> (${escapeHtml(r.aspect || 'Daily')})${remMode === 'routine' ? ' <span class="routine-badge">Routine</span>' : ''}</span>
              </label>
            </div>`;
        });
      });
      html += '</div>';
    }
  } else {
    html += `<h4>Day Tasks</h4>${renderClickableTasksHtml(dayOnlyTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Week Tasks</h4>${renderClickableTasksHtml(weekTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Month Tasks</h4>${renderClickableTasksHtml(monthTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Quarter Tasks</h4>${renderClickableTasksHtml(quarterTasks, dayName, dateStr)}`;
    html += `<h4 style="margin-top:10px;">Events</h4>${allEvents.length ? allEvents.map(ev => `<p>• ${escapeHtml(ev.type)}: ${escapeHtml(ev.persons ? ev.persons.join(', ') : '')}</p>`).join('') : '<p class="text-muted">None</p>'}`;
  }

  html += `
    <div class="day-log-box">
      <h4>Day Logs</h4>
      <div id="day-log-entries-list"></div>
      <div id="day-log-edit-form" style="margin-top:8px;">
        <input type="text" id="day-log-label-input" placeholder="Custom label (e.g. Work, Health, Reflection)...">
        <div class="mention-input-wrap">
          <textarea id="day-log-input" class="day-log-textarea" placeholder="Write a log entry... (type @ to tag a person)"></textarea>
        </div>
        <div class="day-log-actions">
          <button type="button" id="save-day-log-btn" class="btn btn-primary btn-sm" onclick="saveDayLogEntry('${dateStr}')">Save Log</button>
          <button type="button" id="cancel-day-log-btn" class="btn btn-secondary btn-sm hidden" onclick="cancelDayLogEdit()">Cancel Edit</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById('day-modal-body').innerHTML = html;
  const dayLogInputEl = document.getElementById('day-log-input');
  if (dayLogInputEl) attachPersonMentionAutocomplete(dayLogInputEl);
  renderDayLogEntriesList(dateStr, entries);
  modal.classList.remove('hidden');
}

function openNewDayLogInput(prefillText = '', logId = null, dateStr = null, prefillLabel = '') {
  editingLogContext = logId && dateStr ? { id: logId, date: dateStr } : null;
  const form = document.getElementById('day-log-edit-form');
  const labelInput = document.getElementById('day-log-label-input');
  const input = document.getElementById('day-log-input');
  if (!form || !input) return;

  if (labelInput) labelInput.value = prefillLabel || '';
  input.value = prefillText;
  document.getElementById('cancel-day-log-btn')?.classList.toggle('hidden', !editingLogContext);
  form.classList.remove('hidden');
  input.focus();
}

function cancelDayLogEdit() {
  editingLogContext = null;
  const labelInput = document.getElementById('day-log-label-input');
  const input = document.getElementById('day-log-input');
  if (labelInput) labelInput.value = '';
  if (input) input.value = '';
  document.getElementById('cancel-day-log-btn')?.classList.add('hidden');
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
  const label = document.getElementById('day-log-label-input')?.value.trim() || 'General';
  const text = document.getElementById('day-log-input')?.value.trim() || '';
  if (!text) return;

  const editId = (editingLogContext && editingLogContext.date === dateStr) ? editingLogContext.id : null;
  const entries = await createOrUpdateLogEntry({ dateStr, text, label, editId });
  cancelDayLogEdit();
  if (document.getElementById('day-log-entries-list')) renderDayLogEntriesList(dateStr, entries);
  renderJournal();
  renderPeople();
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
  if (label === '__ALL__') journalSelectedLabels = [];
  else if (journalSelectedLabels.includes(label)) journalSelectedLabels = journalSelectedLabels.filter(l => l !== label);
  else journalSelectedLabels.push(label);
  renderJournal();
}

async function renderJournal() {
  const stripEl = document.getElementById('journal-week-strip');
  const chipsEl = document.getElementById('journal-label-chips');
  const timelineEl = document.getElementById('journal-timeline-container');
  const headingEl = document.getElementById('journal-selected-day-heading');
  const datePicker = document.getElementById('journal-date-picker');
  if (!stripEl || !chipsEl || !timelineEl) return;

  const [allLogs, people] = await Promise.all([getAll('dayLogs'), getAll('people')]);
  window.cachedPeople = people;

  const logsByDate = new Map();
  const allLabelsSet = new Set();
  const flattenedEntries = [];

  allLogs.forEach(rec => {
    const entries = normalizeDayLogEntries(rec);
    logsByDate.set(rec.date, entries);
    entries.forEach(en => {
      if (en.label) allLabelsSet.add(en.label);
      flattenedEntries.push({ ...en, date: rec.date });
    });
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
    const isSelected = journalDateFilterActive && dStr === selectedStr;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `journal-day-pill ${isSelected ? 'selected' : ''} ${hasLogs ? 'has-logs' : ''}`;
    btn.innerHTML = `<span class="j-dow">${shortDays[d.getDay()]}</span><span class="j-num">${d.getDate()}</span><span class="j-dot"></span>`;
    btn.addEventListener('click', () => {
      if (journalDateFilterActive && journalSelectedDateStr === dStr) {
        journalDateFilterActive = false;
        journalSelectedDateStr = toIsoDateStr(getTodayLocal());
      } else {
        journalSelectedDateStr = dStr;
        journalDateFilterActive = true;
      }
      renderJournal();
    });
    stripEl.appendChild(btn);
  }

  const labels = [...allLabelsSet].sort((a, b) => a.localeCompare(b));
  chipsEl.innerHTML = `
    <button type="button" class="chip ${journalSelectedLabels.length === 0 ? 'active' : ''}" onclick="toggleJournalLabelFilter('__ALL__')">All</button>
    ${labels.map(lbl => `<button type="button" class="chip ${journalSelectedLabels.includes(lbl) ? 'active' : ''}" onclick="toggleJournalLabelFilter('${escapeJsArg(lbl)}')">${escapeHtml(lbl)}</button>`).join('')}
  `;

  if (headingEl) headingEl.textContent = 'Journal Entries';

  let visibleEntries = flattenedEntries.sort((a, b) =>
    b.date.localeCompare(a.date) || ((b.createdAt || 0) - (a.createdAt || 0))
  );

  if (journalDateFilterActive) {
    visibleEntries = visibleEntries.filter(en => en.date === selectedStr);
  }
  if (journalSelectedLabels.length > 0) {
    visibleEntries = visibleEntries.filter(en => journalSelectedLabels.includes(en.label || 'General'));
  }

  timelineEl.innerHTML = '';
  if (!visibleEntries.length) {
    timelineEl.innerHTML = '<div class="text-muted" style="font-size:13px; padding:6px 0;">No journal entries found.</div>';
    return;
  }

  visibleEntries.forEach(en => {
    const entryDateObj = parseLocalDate(en.date);
    const formattedDate = entryDateObj
      ? entryDateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : en.date;

    const itemEl = document.createElement('div');
    itemEl.className = 'journal-timeline-item';
    itemEl.innerHTML = `
      <div class="journal-timeline-node">${escapeHtml(en.label || 'General')}</div>
      <div class="journal-entry-card">
        <div class="journal-timeline-meta">
          <span class="journal-timeline-date">${escapeHtml(formattedDate)}</span>
          <span class="journal-timeline-time">${escapeHtml(formatEntryTime(en.createdAt))}</span>
        </div>
        <div class="journal-entry-text">${formatLogTextWithMentions(en.text)}</div>
      </div>
    `;
    addLongPressHandler(itemEl.querySelector('.journal-entry-card'), () => {
      openActionModal('dayLogs', { id: en.id, date: en.date, text: en.text, label: en.label || 'General' });
    });
    timelineEl.appendChild(itemEl);
  });
}

function setupSwipeToCloseModal(modalId) {
  const modal = document.getElementById(modalId);
  const content = modal?.querySelector('.modal-content');
  if (!modal || !content) return;

  let startX = 0, startY = 0, currentX = 0, currentY = 0, isTracking = false;
  const resetTransform = () => {
    content.classList.remove('dragging');
    content.style.transform = '';
    content.style.opacity = '';
  };

  modal.addEventListener('touchstart', (e) => {
    if (modal.classList.contains('hidden') || e.touches?.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    currentX = 0;
    currentY = 0;
    isTracking = true;
    content.classList.add('dragging');
  }, { passive: true });

  modal.addEventListener('touchmove', (e) => {
    if (!isTracking || e.touches?.length !== 1) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    const isHorizontalSwipe = Math.abs(dx) > Math.abs(dy) * 1.4 && Math.abs(dx) > 16;
    if ((dy > 0 && content.scrollTop <= 2) || isHorizontalSwipe) {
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
      content.style.transform = currentY > 110 ? 'translate3d(0, 100%, 0)' : `translate3d(${currentX > 0 ? '100%' : '-100%'}, 0, 0)`;
      content.style.opacity = '0';
      setTimeout(() => { modal.classList.add('hidden'); resetTransform(); }, 180);
    } else {
      resetTransform();
    }
  };

  modal.addEventListener('touchend', finishGesture);
  modal.addEventListener('touchcancel', resetTransform);
}
