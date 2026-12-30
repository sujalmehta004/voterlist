const state = {
  records: [],
  preVoterlistRecords: [],
  preVoterlistLoaded: false,
  preVoterlistStatusFilter: 'pending_nin',
  preVoterlistEditingId: null,
  currentTab: 'entry',
  workspaceSettings: {
    hideEntryTab: false,
    hideOldEntryTab: false,
    hideDatabaseTab: false,
    hidePrintMultipleButton: false,
    hideSinglePrintButton: false,
    hideDeleteMultipleButton: false,
    hideRecordDeleteButton: false,
    hideVisitRecordQrLink: false,
    automaticStatusRetries: 3,
    checkAllConcurrency: 5,
    checkAllParallelCount: 8,
  },
  checkingAll: false,
  stopBatchRequested: false,
  batchRunPromise: null,
  batchDialogReopenAvailable: false,
  batchActiveQueue: [],
  batchQueuedIds: new Set(),
  batchPumpWorkers: null,
  ninCheckingAll: false,
  ninStopRequested: false,
  ninBatchRunPromise: null,
  ninBatchDialogReopenAvailable: false,
  ninBatchResults: [],
  ninActiveBatchTab: 'ALL',
  ninSearchQuery: '',
  ninCaptchaImage: '',
  ninCaptchaCookies: '',
  ninCaptchaCode: '',
  ninCaptchaUses: 0,
  ninCaptchaLoading: false,
  ninCaptchaPaused: false,
  ninBatchHasStarted: false,
  ninRunStartedAt: 0,
  ninCheckedDurations: [],
  ninBatchRequestsInFlight: 0,
  ninBatchRequestsSent: 0,
  ninBatchResponsesCollected: 0,
  ninBatchSuccessfulResponses: 0,
  ninBatchRetryResponses: 0,
  ninActiveQueue: [],
  ninQueuedIds: new Set(),
  ninPumpWorkers: null,
  ninSingleCheckPromise: null,
  activeNinStatusChecks: new Map(),
  individualNinCheckResults: [],
  individualNinCheckOpenTimer: null,
  stopNinSingleCheckRequested: false,
  ninSingleCaptchaLoading: false,
  ninSingleCaptchaImage: '',
  ninSingleCaptchaCookies: '',
  statusCheckPromise: null,
  activeStatusChecks: new Map(),
  individualCheckResults: [],
  individualCheckOpenTimer: null,
  retryingUnavailableChecks: false,
  retryingIndividualChecks: new Set(),
  stopStatusCheckRequested: false,
  refreshingRecords: false,
  settingsUnlocked: false,
  savedRecord: null,
  recordsLoaded: false,
  editingRecordId: null,
  batchResults: [],
  batchRequestsInFlight: 0,
  batchRequestsSent: 0,
  batchResponsesCollected: 0,
  batchSuccessfulResponses: 0,
  batchRetryResponses: 0,
  activeBatchResponseKey: '',
  registrationAnalyticsPeriod: '',
  registrationAnalyticsBatch: null,
  deferredInstallPrompt: null,
  publicVerificationCode: '',
  publicRecordRequest: null,
  pendingVoterlistImport: null,
  voterlistImportPreview: null,
  voterlistImportCompleted: false,
  voterlistImportInProgress: false,
  importConfirmationResolve: null,
  selectedStatusFilter: 'NOT DONE',
  showAlertRecordsOnly: false,
  dateRangeDraft: null,
  visibleRecordColumns: ['name', 'dob', 'nin', 'mobile', 'status', 'number', 'registered', 'registered-days', 'updated', 'updated-days', 'notes', 'actions'],
};

const $ = (id) => document.getElementById(id);
const RECORDS_CACHE_KEY = 'voterlist-records-cache-v1';
const PRE_VOTERLIST_CACHE_KEY = 'voterlist-pre-voterlist-cache-v1';
const RECORD_COLUMNS_KEY = 'voterlist-visible-record-columns-v1';
const WORKSPACE_SETTINGS_KEY = 'voterlist-workspace-settings-v1';
const RECORDS_TOOLBAR_STATE_KEY = 'voterlist-records-toolbar-state-v1';
const NIN_CAPTCHA_CACHE_KEY = 'voterlist-nin-captcha-v1';
const ALL_BATCH_GROUP_KEY = 'all-records';
const NID_SERVER_UNAVAILABLE_PATTERN = /NI[DN]\s*(?:सर्भरबाट डेटा प्राप्त हुन सकेन|प्रणालीको सर्भर व्यस्त भएको कारणले)/iu;
const NO_RECORD_FOUND_PATTERN = /no record found|please verify nin|verify nin, dob|विवरण\s*फेला\s*परेन/iu;
const NIN_FAILED_RESPONSE_PATTERN = /client received soap fault|soap fault|2 counts of inaccessiblewsdlexception|inaccessiblewsdlexception|http transport error:?\s*java\.net\.connectexception|connection refused/iu;
const RECORD_COLUMNS = [
  { id: 'name', label: 'Name' },
  { id: 'dob', label: 'Date of birth' },
  { id: 'nin', label: 'NIN' },
  { id: 'mobile', label: 'Mobile' },
  { id: 'status', label: 'Status' },
  { id: 'number', label: 'Voter-list / Abedan number' },
  { id: 'registered', label: 'Registered' },
  { id: 'registered-days', label: 'Registered days' },
  { id: 'updated', label: 'Updated' },
  { id: 'updated-days', label: 'Updated days' },
  { id: 'notes', label: 'Notes' },
  { id: 'actions', label: 'Actions' },
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function matchesDateRange(record, fromDate, toDate) {
  if (!fromDate && !toDate) return true;
  const recordDate = registrationDateParts(record.createdAt);
  if (!recordDate) return false;
  const dateKey = `${recordDate.year}-${String(recordDate.month + 1).padStart(2, '0')}-${String(recordDate.day).padStart(2, '0')}`;
  return (!fromDate || dateKey >= fromDate) && (!toDate || dateKey <= toDate);
}

function matchesFieldDateRange(record, field, fromDate, toDate) {
  if (!fromDate && !toDate) return true;
  const recordDate = registrationDateParts(record[field]);
  if (!recordDate) return false;
  const dateKey = `${recordDate.year}-${String(recordDate.month + 1).padStart(2, '0')}-${String(recordDate.day).padStart(2, '0')}`;
  return (!fromDate || dateKey >= fromDate) && (!toDate || dateKey <= toDate);
}

function formatNin(value) {
  const digits = String(value || '').replace(/\D/g, '').slice(0, 10);
  return digits.match(/.{1,3}/g)?.join('-') || '';
}

function formatNinInput(input) {
  const caret = input.selectionStart;
  const digitsBeforeCaret = caret === null ? 0 : input.value.slice(0, caret).replace(/\D/g, '').length;
  input.value = formatNin(input.value);
  if (caret !== null) {
    const position = digitsBeforeCaret + Math.floor(digitsBeforeCaret / 3);
    input.setSelectionRange(position, position);
  }
}

async function handlePasswordChange(event) {
  event.preventDefault();
  const button = $('savePasswordButton');
  const message = $('passwordMessage');
  message.textContent = '';
  button.disabled = true;
  try {
    await apiRequest('/api/auth', {
      method: 'PUT',
      body: JSON.stringify({
        currentPassword: $('currentPassword').value,
        newPassword: $('newPassword').value,
        confirmPassword: $('confirmPassword').value,
      }),
    });
    $('passwordForm').reset();
    $('passwordDialog').close();
    $('settingsDialog').close();
    state.settingsUnlocked = false;
    $('loginMessage').textContent = 'Password updated. Sign in again with your new password.';
    setScreen('loginScreen');
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function isValidWorkspaceSettings(settings) {
  return settings
    && typeof settings.hideEntryTab === 'boolean'
    && typeof settings.hideOldEntryTab === 'boolean'
    && typeof settings.hideDatabaseTab === 'boolean'
    && typeof settings.hidePrintMultipleButton === 'boolean'
    && typeof settings.hideSinglePrintButton === 'boolean'
    && typeof settings.hideDeleteMultipleButton === 'boolean'
    && typeof settings.hideRecordDeleteButton === 'boolean'
    && typeof settings.hideVisitRecordQrLink === 'boolean'
    && Number.isInteger(settings.automaticStatusRetries)
    && settings.automaticStatusRetries >= 1
    && settings.automaticStatusRetries <= 15
    && Number.isInteger(settings.checkAllConcurrency)
    && settings.checkAllConcurrency >= 1
    && settings.checkAllConcurrency <= 15
    && Number.isInteger(settings.checkAllParallelCount)
    && settings.checkAllParallelCount >= 1
    && settings.checkAllParallelCount <= 20
    && !(settings.hideEntryTab && settings.hideOldEntryTab && settings.hideDatabaseTab);
}

function normalizeWorkspaceSettings(settings) {
  if (!settings || typeof settings !== 'object') return null;
  const normalized = {
    hideEntryTab: settings.hideEntryTab,
    hideOldEntryTab: settings.hideOldEntryTab ?? false,
    hideDatabaseTab: settings.hideDatabaseTab,
    hidePrintMultipleButton: settings.hidePrintMultipleButton ?? false,
    hideSinglePrintButton: settings.hideSinglePrintButton ?? false,
    hideDeleteMultipleButton: settings.hideDeleteMultipleButton ?? false,
    hideRecordDeleteButton: settings.hideRecordDeleteButton ?? false,
    hideVisitRecordQrLink: settings.hideVisitRecordQrLink ?? false,
    automaticStatusRetries: settings.automaticStatusRetries ?? 3,
    checkAllConcurrency: settings.checkAllConcurrency ?? 5,
    checkAllParallelCount: settings.checkAllParallelCount ?? 8,
  };
  return isValidWorkspaceSettings(normalized) ? normalized : null;
}

function applyWorkspaceSettings() {
  $('hideEntryTab').checked = state.workspaceSettings.hideEntryTab;
  $('hideOldEntryTab').checked = state.workspaceSettings.hideOldEntryTab;
  $('hideDatabaseTab').checked = state.workspaceSettings.hideDatabaseTab;
  $('hideSinglePrintButton').checked = state.workspaceSettings.hideSinglePrintButton;
  $('hideVisitRecordQrLink').checked = state.workspaceSettings.hideVisitRecordQrLink;
  document.querySelector('.tab[data-tab="entry"]').hidden = state.workspaceSettings.hideEntryTab;
  document.querySelector('.tab[data-tab="old-entry"]').hidden = state.workspaceSettings.hideOldEntryTab;
  document.querySelector('.tab[data-tab="records"]').hidden = state.workspaceSettings.hideDatabaseTab;
  $('printMultipleButton').classList.toggle('hidden', state.workspaceSettings.hidePrintMultipleButton);
  document.querySelectorAll('.print-record-action').forEach((button) => {
    button.classList.toggle('hidden', state.workspaceSettings.hideSinglePrintButton);
  });
  $('deleteMultipleButton').classList.toggle('hidden', state.workspaceSettings.hideDeleteMultipleButton);
  $('visitRecordQrButton').classList.toggle('hidden', state.workspaceSettings.hideVisitRecordQrLink);
  document.querySelectorAll('[data-delete]').forEach((button) => {
    button.classList.toggle('hidden', state.workspaceSettings.hideRecordDeleteButton);
  });
  setTab(state.currentTab);
}

function loadCachedWorkspaceSettings() {
  try {
    const cached = localStorage.getItem(WORKSPACE_SETTINGS_KEY);
    if (!cached) return;
    const settings = normalizeWorkspaceSettings(JSON.parse(cached));
    if (!settings) {
      localStorage.removeItem(WORKSPACE_SETTINGS_KEY);
      return;
    }
    state.workspaceSettings = settings;
    applyWorkspaceSettings();
  } catch (error) {
    console.error('Could not read saved workspace settings:', error);
    showToast('Saved workspace settings could not be read; using the default tabs.', true);
  }
}

async function syncWorkspaceSettings() {
  try {
    const { settings: savedSettings } = await apiRequest('/api/workspace-settings', { cache: 'no-store' });
    const settings = normalizeWorkspaceSettings(savedSettings);
    if (!settings) {
      throw new Error('The saved workspace tab settings are invalid.');
    }
    state.workspaceSettings = settings;
    applyWorkspaceSettings();
    try {
      localStorage.setItem(WORKSPACE_SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Could not cache workspace settings locally:', error);
      showToast('Workspace settings synced from the database, but could not be cached in this browser.', true);
    }
    return true;
  } catch (error) {
    applyWorkspaceSettings();
    showToast(`Could not sync workspace settings from the database: ${error.message}`, true);
    return false;
  }
}

async function saveWorkspaceSettings(event) {
  event.preventDefault();
  const button = $('saveWorkspaceSettingsButton');
  const message = $('workspaceSettingsMessage');
  const settings = {
    hideEntryTab: $('hideEntryTab').checked,
    hideOldEntryTab: $('hideOldEntryTab').checked,
    hideDatabaseTab: $('hideDatabaseTab').checked,
    hidePrintMultipleButton: $('hidePrintMultipleButton').checked,
    hideSinglePrintButton: $('hideSinglePrintButton').checked,
    hideDeleteMultipleButton: $('hideDeleteMultipleButton').checked,
    hideRecordDeleteButton: $('hideRecordDeleteButton').checked,
    hideVisitRecordQrLink: $('hideVisitRecordQrLink').checked,
    automaticStatusRetries: state.workspaceSettings.automaticStatusRetries,
    checkAllConcurrency: state.workspaceSettings.checkAllConcurrency,
    checkAllParallelCount: state.workspaceSettings.checkAllParallelCount,
  };
  message.textContent = '';
  if (settings.hideEntryTab && settings.hideOldEntryTab && settings.hideDatabaseTab) {
    message.textContent = 'At least one workspace tab must remain visible.';
    return;
  }

  button.disabled = true;
  try {
    const result = await apiRequest('/api/workspace-settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    });
    const savedSettings = normalizeWorkspaceSettings(result.settings);
    if (!savedSettings) {
      throw new Error('The server returned invalid workspace settings.');
    }
    state.workspaceSettings = savedSettings;
    applyWorkspaceSettings();
    let cacheWarning = '';
    try {
      localStorage.setItem(WORKSPACE_SETTINGS_KEY, JSON.stringify(savedSettings));
    } catch (error) {
      console.error('Could not cache updated workspace settings:', error);
      cacheWarning = ' Database settings were saved, but this browser could not cache them.';
    }
    message.textContent = '';
    showToast(`Workspace tab settings saved.${cacheWarning}`, Boolean(cacheWarning));
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function verifyWorkspaceAdminPassword(event) {
  event.preventDefault();
  const button = $('confirmWorkspacePasswordButton');
  const message = $('workspacePasswordMessage');
  message.textContent = '';
  button.disabled = true;
  try {
    await apiRequest('/api/workspace-settings', {
      method: 'POST',
      body: JSON.stringify({ password: $('workspaceAdminPassword').value }),
    });
    $('workspacePasswordForm').reset();
    state.settingsUnlocked = true;
    renderSettingsAccess();
    showToast('Admin settings unlocked for this session.');
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function signOutFromSettings() {
  const button = $('settingsSignOutButton');
  button.disabled = true;
  try {
    await apiRequest('/api/auth', { method: 'DELETE' });
    $('settingsDialog').close();
    state.settingsUnlocked = false;
    $('loginPassword').value = '';
    $('loginMessage').textContent = 'You have been signed out.';
    setScreen('loginScreen');
  } catch (error) {
    showToast(`Could not sign out: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

async function saveRetrySettings(event) {
  event.preventDefault();
  const retries = Number($('automaticStatusRetries').value);
  const message = $('retrySettingsMessage');
  const button = $('saveRetrySettingsButton');
  message.textContent = '';
  if (!Number.isInteger(retries) || retries < 1 || retries > 15) {
    message.textContent = 'Enter a whole number from 1 to 15.';
    return;
  }

  button.disabled = true;
  try {
    const result = await apiRequest('/api/workspace-settings', {
      method: 'PUT',
      body: JSON.stringify({ ...state.workspaceSettings, automaticStatusRetries: retries }),
    });
    const savedSettings = normalizeWorkspaceSettings(result.settings);
    if (!savedSettings) throw new Error('The server returned invalid retry settings.');
    state.workspaceSettings = savedSettings;
    try {
      localStorage.setItem(WORKSPACE_SETTINGS_KEY, JSON.stringify(savedSettings));
    } catch (error) {
      console.error('Could not cache retry settings locally:', error);
      showToast('Retry count was saved, but could not be cached in this browser.', true);
    }
    $('retrySettingsDialog').close();
    showToast(`Automatic retry count set to ${retries}.`);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function saveCheckAllConcurrency(event) {
  event.preventDefault();
  const concurrency = Number($('checkAllConcurrency').value);
  const message = $('checkAllConcurrencyMessage');
  const button = $('saveCheckAllConcurrencyButton');
  message.textContent = '';
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 15) {
    message.textContent = 'Enter a whole number from 1 to 15.';
    return;
  }

  button.disabled = true;
  try {
    const result = await apiRequest('/api/workspace-settings', {
      method: 'PUT',
      body: JSON.stringify({ ...state.workspaceSettings, checkAllConcurrency: concurrency }),
    });
    const savedSettings = normalizeWorkspaceSettings(result.settings);
    if (!savedSettings) throw new Error('The server returned invalid Check All concurrency settings.');
    state.workspaceSettings = savedSettings;
    try {
      localStorage.setItem(WORKSPACE_SETTINGS_KEY, JSON.stringify(savedSettings));
    } catch (error) {
      console.error('Could not cache Check All concurrency setting locally:', error);
      showToast('Check All concurrency was saved, but could not be cached in this browser.', true);
    }
    $('checkAllConcurrencyDialog').close();
    showToast(`Check All will process up to ${concurrency} records at once.`);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function saveCheckAllParallelCount(event) {
  event.preventDefault();
  const parallelCount = Number($('checkAllParallelCount').value);
  const message = $('checkAllParallelCountMessage');
  const button = $('saveCheckAllParallelCountButton');
  message.textContent = '';
  if (!Number.isInteger(parallelCount) || parallelCount < 1 || parallelCount > 20) {
    message.textContent = 'Enter a whole number from 1 to 20.';
    return;
  }

  button.disabled = true;
  try {
    const result = await apiRequest('/api/workspace-settings', {
      method: 'PUT',
      body: JSON.stringify({ ...state.workspaceSettings, checkAllParallelCount: parallelCount }),
    });
    const savedSettings = normalizeWorkspaceSettings(result.settings);
    if (!savedSettings) throw new Error('The server returned invalid parallel request settings.');
    state.workspaceSettings = savedSettings;
    try {
      localStorage.setItem(WORKSPACE_SETTINGS_KEY, JSON.stringify(savedSettings));
    } catch (error) {
      console.error('Could not cache parallel request setting locally:', error);
      showToast('Parallel request count was saved, but could not be cached in this browser.', true);
    }
    $('checkAllParallelCountDialog').close();
    showToast(`Each Check All record will use ${parallelCount} parallel requests.`);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function softRefresh() {
  if (state.refreshingRecords) return;
  state.refreshingRecords = true;
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  showToast('Refreshing records and PreVoterlist…');
  try {
    if (state.checkingAll) {
      state.stopBatchRequested = true;
      $('checkAllButton').disabled = true;
      showToast('Stopping status checks before syncing records…');
      await state.batchRunPromise;
    }
    if (state.ninCheckingAll) {
      state.ninStopRequested = true;
      $('ninCheckAllButton').disabled = true;
      showToast('Stopping NIN checks before syncing records…');
      await state.ninBatchRunPromise;
    }
    if (state.statusCheckPromise) {
      state.stopStatusCheckRequested = true;
      showToast('Stopping the individual status check before syncing records…');
      await state.statusCheckPromise;
    }
    if (state.ninSingleCheckPromise) {
      state.stopNinSingleCheckRequested = true;
      showToast('Stopping the individual NIN check before syncing records…');
      await state.ninSingleCheckPromise;
    }
    window.clearTimeout(state.individualNinCheckOpenTimer);
    state.individualNinCheckOpenTimer = null;
    state.individualNinCheckResults = [];
    resetRecordForm();
    $('recordsSearch').value = '';
    $('datePeriodFilter').value = 'ALL';
    $('updatedDatePeriod').value = 'ALL';
    $('registrationDateFilter').value = '';
    $('updatedDateFilter').value = '';
    $('registrationDateFromFilter').value = '';
    $('registrationDateToFilter').value = '';
    $('updatedDateFromFilter').value = '';
    $('updatedDateToFilter').value = '';
    $('registrationSort').value = 'NEWEST';
    state.selectedStatusFilter = 'NOT DONE';
    state.showAlertRecordsOnly = false;
    $('preVoterlistSearch').value = '';
    $('preVoterlistDateFilter').value = '';
    $('preVoterlistSort').value = 'PENDING_NEWEST';
    state.preVoterlistStatusFilter = 'pending_nin';
    renderPreVoterlist();
    const [recordsLoaded, preVoterlistLoaded] = await Promise.all([
      loadRecords({ force: true }),
      loadPreVoterlist({ force: true }),
    ]);
    if (recordsLoaded && preVoterlistLoaded) {
      showToast('Records and PreVoterlist synced. Forms, searches, and filters have been cleared.');
    }
  } finally {
    state.stopBatchRequested = false;
    state.stopStatusCheckRequested = false;
    state.stopNinSingleCheckRequested = false;
    state.refreshingRecords = false;
    const toast = $('appMessage');
    toast.classList.remove('refreshing');
    window.clearTimeout(showToast.timeout);
    showToast.timeout = window.setTimeout(() => toast.classList.add('hidden'), 6000);
  }
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function formatBsDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const NepaliDateClass = getNepaliDateClass();
  if (!NepaliDateClass) {
    console.error('The Nepali date converter is unavailable for record dates.');
    return '—';
  }
  try {
    return new NepaliDateClass(date).format('YYYY-MM-DD');
  } catch (error) {
    console.error('Could not convert a saved record date to BS:', error);
    return '—';
  }
}

function daysSince(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const startOfDate = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const today = new Date();
  const startOfToday = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.max(0, Math.floor((startOfToday - startOfDate) / 86_400_000));
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

function recordNumber(record) {
  if (record.voterListNumber || record.abedanNumber) {
    return {
      label: record.voterListNumber ? 'Voter-list number' : 'Abedan number',
      value: record.voterListNumber || record.abedanNumber,
    };
  }
  const message = String(record.lastCheckMessage || '')
    .replace(/[०-९]/g, (digit) => String('०१२३४५६७८९'.indexOf(digit)));
  const voterMatch = /मतदाता\s*(?:परिचयपत्र\s*)?(?:नं|नम्बर|नंबर)\s*[:：-]?\s*([0-9]{4,})/u.exec(message);
  if (voterMatch) return { label: 'Voter-list number', value: voterMatch[1] };
  const abedanMatch = /(?:(?:आवेदन|आवेदन-पत्र|निवेदन|अबेदन|अवेदन)\s*(?:संख्या\s*)?(?:नं|नम्बर|नंबर)|(?:abedan|application|request)\s*(?:number|no\.?))\s*[:：-]?\s*((?=[A-Za-z0-9/-]*\d)[A-Za-z0-9/-]{3,})/iu.exec(message);
  return abedanMatch
    ? { label: 'Abedan number', value: abedanMatch[1] }
    : { label: 'Voter-list / Abedan number', value: '—' };
}

function recordStatus(record) {
  const storedStatus = String(record.status || '').toUpperCase();
  if (['DONE', 'PENDING', 'NOT ONLINE'].includes(storedStatus)) return storedStatus;

  const message = String(record.lastCheckMessage || '').toLocaleLowerCase();
  if (record.voterListNumber || record.abedanNumber || recordNumber(record).value !== '—') return 'DONE';
  if (/no record found|please verify nin|verify nin, dob|nin.{0,20}(?:not active|inactive)|निवेदन भेटिएन|रेकर्ड भेटिएन|विवरण\s*फेला\s*परेन/u.test(message)) {
    return 'NOT ONLINE';
  }
  if (/search succeeded but no voter-list|marked pending|pending/u.test(message)) return 'PENDING';
  return 'NOT ONLINE';
}

function statusPill(status) {
  const normalized = String(status || '').toUpperCase();
  const statusStyle = normalized === 'DONE'
    ? { className: 'status-done', symbol: '✓', label: 'Done' }
    : normalized === 'PENDING'
      ? { className: 'status-pending', symbol: '◷', label: 'Pending' }
      : { className: 'status-not-online', symbol: '⊘', label: 'Not online' };
  return `<span class="status-pill ${statusStyle.className}"><span class="status-symbol" aria-hidden="true">${statusStyle.symbol}</span>${escapeHtml(normalized || 'NOT ONLINE')}<span class="sr-only">${statusStyle.label}</span></span>`;
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status}).`);
    error.status = response.status;
    error.response = data;
    throw error;
  }
  return data;
}

function showToast(message, isError = false) {
  const toast = $('appMessage');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.toggle('refreshing', state.refreshingRecords);
  toast.classList.remove('hidden');
  toast.classList.remove('toast-enter');
  void toast.offsetWidth;
  toast.classList.add('toast-enter');
  window.clearTimeout(showToast.timeout);
  if (!state.refreshingRecords) {
    showToast.timeout = window.setTimeout(() => toast.classList.add('hidden'), 6000);
  }
}

function setScreen(screen) {
  for (const id of ['loginScreen', 'appScreen', 'verifyScreen']) {
    $(id).classList.toggle('hidden', id !== screen);
  }
  const lockPageScroll = screen === 'loginScreen'
    || (screen === 'appScreen' && (state.currentTab === 'entry' || state.currentTab === 'old-entry'));
  document.documentElement.classList.toggle('page-scroll-locked', lockPageScroll);
  document.body.classList.toggle('page-scroll-locked', lockPageScroll);
}

function isInstalledAsApp() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function verificationInstallNoticeKey(code) {
  return `voterlist-installed-verification-${code}`;
}

function hideVerificationInstallNotice() {
  const notice = $('verifyInstallNotice');
  if (!notice) return;
  if (state.publicVerificationCode) {
    try {
      localStorage.setItem(verificationInstallNoticeKey(state.publicVerificationCode), 'true');
    } catch (error) {
      console.error('Could not remember the Voterlist app installation:', error);
    }
  }
  notice.classList.add('hidden');
}

function updateVerificationInstallNotice() {
  const notice = $('verifyInstallNotice');
  if (!notice || !state.publicVerificationCode) return;
  let wasInstalled = isInstalledAsApp();
  try {
    wasInstalled ||= localStorage.getItem(verificationInstallNoticeKey(state.publicVerificationCode)) === 'true';
  } catch (error) {
    console.error('Could not read the Voterlist app installation state:', error);
  }
  notice.classList.toggle('hidden', wasInstalled);
}

function openInstallInstructions() {
  const userAgent = navigator.userAgent;
  let instructions = 'Open your browser menu and choose “Install app” or “Add to Home screen”.';
  if (/iPhone|iPad|iPod/i.test(userAgent)) {
    instructions = 'In Safari, tap Share, then choose “Add to Home Screen” to install Voterlist.';
  } else if (/Android/i.test(userAgent)) {
    instructions = 'In Chrome or Brave, open the ⋮ menu and tap “Install app” or “Add to Home screen”.';
  }
  $('installAppInstructions').textContent = instructions;
  $('installAppDialog').showModal();
}

function wireAppInstallation() {
  const installButtons = [...document.querySelectorAll('[data-install-app]')];
  const setInstallButtonsVisible = (visible) => {
    installButtons.forEach((button) => { button.hidden = !visible; });
  };
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  setInstallButtonsVisible(!isInstalledAsApp() && isMobile);
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.deferredInstallPrompt = event;
    setInstallButtonsVisible(true);
  });
  window.addEventListener('appinstalled', () => {
    state.deferredInstallPrompt = null;
    setInstallButtonsVisible(false);
    hideVerificationInstallNotice();
    showToast('Voterlist app installed.');
  });
  installButtons.forEach((button) => {
    button.addEventListener('click', async () => {
      if (isInstalledAsApp()) {
        setInstallButtonsVisible(false);
        return;
      }
      const installPrompt = state.deferredInstallPrompt;
      if (!installPrompt) {
        openInstallInstructions();
        return;
      }
      state.deferredInstallPrompt = null;
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setInstallButtonsVisible(false);
          hideVerificationInstallNotice();
        } else {
          openInstallInstructions();
        }
      } catch (error) {
        console.error('Could not open the Voterlist app install prompt:', error);
        openInstallInstructions();
      }
    });
  });
  document.querySelector('[data-close-install-dialog]').addEventListener('click', () => $('installAppDialog').close());
  $('installAppDialog').addEventListener('click', (event) => {
    if (event.target === $('installAppDialog')) $('installAppDialog').close();
  });
}

function cacheRecords() {
  try {
    localStorage.setItem(RECORDS_CACHE_KEY, JSON.stringify(state.records));
    return true;
  } catch (error) {
    console.error('Could not cache voterlist records locally:', error);
    return false;
  }
}

function cacheRecordsOrNotify() {
  if (!cacheRecords()) {
    showToast('Records updated on the server but could not be saved in this browser cache.', true);
  }
}

function cachePreVoterlist() {
  try {
    localStorage.setItem(PRE_VOTERLIST_CACHE_KEY, JSON.stringify(state.preVoterlistRecords));
    return true;
  } catch (error) {
    console.error('Could not cache pre-voterlist records locally:', error);
    return false;
  }
}

function cachePreVoterlistOrNotify() {
  if (!cachePreVoterlist()) {
    showToast('PreVoterlist synced, but could not be saved in this browser cache.', true);
  }
}

function loadCachedPreVoterlist() {
  try {
    const cached = localStorage.getItem(PRE_VOTERLIST_CACHE_KEY);
    if (!cached) return false;
    const records = JSON.parse(cached);
    if (!Array.isArray(records)
      || records.some((record) => !record || typeof record !== 'object' || typeof record._id !== 'string')) {
      localStorage.removeItem(PRE_VOTERLIST_CACHE_KEY);
      return false;
    }
    state.preVoterlistRecords = records;
    renderPreVoterlist();
    return true;
  } catch (error) {
    console.error('Could not read cached pre-voterlist records:', error);
    showToast('Saved PreVoterlist data could not be read. Sync to load the database records.', true);
    return false;
  }
}

function loadRecordColumnPreferences() {
  try {
    const saved = localStorage.getItem(RECORD_COLUMNS_KEY);
    if (!saved) return;
    const columns = JSON.parse(saved);
    if (!Array.isArray(columns) || !columns.length
      || columns.some((column) => !RECORD_COLUMNS.some((item) => item.id === column))) {
      localStorage.removeItem(RECORD_COLUMNS_KEY);
      return;
    }
    state.visibleRecordColumns = columns;
  } catch (error) {
    console.error('Could not read saved table column preferences:', error);
    showToast('Saved table column settings could not be read; using all columns.', true);
  }
}

function applyRecordColumnVisibility() {
  document.querySelectorAll('[data-record-column]').forEach((cell) => {
    cell.hidden = !state.visibleRecordColumns.includes(cell.dataset.recordColumn);
  });
}

function renderRecordColumnSettings() {
  $('recordColumnsOptions').innerHTML = RECORD_COLUMNS.map((column) => `
    <button class="column-setting-option${state.visibleRecordColumns.includes(column.id) ? ' is-selected' : ''}" type="button" data-record-column-toggle="${column.id}" aria-pressed="${state.visibleRecordColumns.includes(column.id)}">
      ${escapeHtml(column.label)}
    </button>
  `).join('');
}

function saveColumnSettings(event) {
  const button = event.target.closest('[data-record-column-toggle]');
  if (!button) return;
  const columnId = button.dataset.recordColumnToggle;
  const isSelected = state.visibleRecordColumns.includes(columnId);
  const selected = isSelected
    ? state.visibleRecordColumns.filter((column) => column !== columnId)
    : [...state.visibleRecordColumns, columnId];
  if (!selected.length) {
    showToast('Select at least one column to display.', true);
    return;
  }
  try {
    localStorage.setItem(RECORD_COLUMNS_KEY, JSON.stringify(selected));
  } catch (error) {
    console.error('Could not save table column preferences:', error);
    showToast('Column settings could not be saved in this browser.', true);
    renderRecordColumnSettings();
    return;
  }
  state.visibleRecordColumns = selected;
  applyRecordColumnVisibility();
  renderRecordColumnSettings();
}

function renderSettingsAccess() {
  $('settingsUnlockSection').classList.toggle('hidden', state.settingsUnlocked);
  $('adminSettingsSections').classList.toggle('hidden', !state.settingsUnlocked);
  if (!state.settingsUnlocked) {
    $('workspacePasswordForm').reset();
    $('workspacePasswordMessage').textContent = '';
  }
}

function loadCachedRecords() {
  try {
    const cached = localStorage.getItem(RECORDS_CACHE_KEY);
    if (!cached) return false;
    const records = JSON.parse(cached);
    if (!Array.isArray(records)) {
      localStorage.removeItem(RECORDS_CACHE_KEY);
      return false;
    }
    state.records = normalizeLegacyRegisteredDates(records);
    state.recordsLoaded = true;
    cacheRecords();
    renderRecords();
    return true;
  } catch (error) {
    console.error('Could not read cached voterlist records:', error);
    showToast('Saved local records could not be read. Refresh to load the database records.', true);
    return false;
  }
}

function mergeUniqueSearchResponses(...responseLists) {
  const responses = new Map();
  for (const response of responseLists.flat()) {
    if (!response?.fullResponse) continue;
    const message = batchResponseMessage(response.fullResponse) || 'No response message returned.';
    if (!responses.has(message)) responses.set(message, response);
  }
  return [...responses.values()].sort((left, right) => (
    new Date(left.changedAt || 0).getTime() - new Date(right.changedAt || 0).getTime()
  ));
}

function cacheableSearchResponses(responses) {
  return mergeUniqueSearchResponses(responses).map((response) => ({
    changedAt: response.changedAt,
    responseHash: response.responseHash,
    fullResponse: {
      body: { message: batchResponseMessage(response.fullResponse) || 'No response message returned.' },
    },
  }));
}

function getNepaliDateClass() {
  if (window.NepaliDate?.default && typeof window.NepaliDate.default === 'function') {
    return window.NepaliDate.default;
  }
  if (typeof window.NepaliDate === 'function') return window.NepaliDate;
  return null;
}

function validIsoDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function convertDateValue(value, source) {
  const NepaliDateClass = getNepaliDateClass();
  if (!NepaliDateClass) throw new Error('The date converter did not load. Check your connection and try again.');

  if (source === 'ad') {
    if (!validIsoDate(value)) return '';
    const [year, month, day] = value.split('-').map(Number);
    return new NepaliDateClass(new Date(year, month - 1, day)).format('YYYY-MM-DD');
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const nepaliDate = new NepaliDateClass(value);
  if (nepaliDate.format('YYYY-MM-DD') !== value) return '';
  const adDate = nepaliDate.getAD();
  return `${adDate.year}-${String(adDate.month + 1).padStart(2, '0')}-${String(adDate.date).padStart(2, '0')}`;
}

function normalizeLegacyRegisteredDates(records) {
  const currentYear = new Date().getFullYear();
  return records.map((record) => {
    const createdAt = new Date(record.createdAt);
    const bsYear = createdAt.getUTCFullYear();
    if (Number.isNaN(createdAt.getTime()) || bsYear <= currentYear + 1 || bsYear > 2090 || bsYear < 2000) {
      return record;
    }

    const bsDate = [
      bsYear,
      String(createdAt.getUTCMonth() + 1).padStart(2, '0'),
      String(createdAt.getUTCDate()).padStart(2, '0'),
    ].join('-');
    try {
      const adDate = convertDateValue(bsDate, 'bs');
      if (!adDate) return record;
      const [year, month, day] = adDate.split('-').map(Number);
      const correctedDate = new Date(Date.UTC(year, month - 1, day, 12));
      console.warn(`Recovered a legacy BS registration date for record ${record._id}.`);
      return { ...record, createdAt: correctedDate.toISOString() };
    } catch (error) {
      console.error(`Could not recover the legacy registration date for record ${record._id}:`, error);
      return record;
    }
  });
}

function isValidBsDate(value) {
  try {
    return Boolean(convertDateValue(value, 'bs'));
  } catch {
    return false;
  }
}

function syncDatePair(source, reportError = false, form = $('recordForm')) {
  const sourceInput = source === 'ad' ? form.elements.dobAd : form.elements.dobBs;
  const targetInput = source === 'ad' ? form.elements.dobBs : form.elements.dobAd;
  const value = sourceInput.value.trim();
  targetInput.value = '';
  if (!value) return;

  try {
    const converted = convertDateValue(value, source);
    if (converted) targetInput.value = converted;
    else if (reportError) showToast(`Enter a valid ${source.toUpperCase()} date as YYYY-MM-DD.`, true);
  } catch (error) {
    if (reportError) showToast(error.message, true);
  }
}

function formatIsoDateInput(input) {
  const digitsBeforeCursor = input.value.slice(0, input.selectionStart ?? input.value.length).replace(/\D/g, '').length;
  const digits = input.value.replace(/\D/g, '').slice(0, 8);
  const formatted = digits.length > 6
    ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6)}`
    : digits.length > 4
      ? `${digits.slice(0, 4)}-${digits.slice(4)}`
      : digits;
  input.value = formatted;

  let cursor = 0;
  let digitsSeen = 0;
  while (cursor < formatted.length && digitsSeen < digitsBeforeCursor) {
    if (/\d/.test(formatted[cursor])) digitsSeen += 1;
    cursor += 1;
  }
  if (digitsBeforeCursor > 4 && cursor === 5) cursor += 1;
  if (digitsBeforeCursor > 6 && cursor === 8) cursor += 1;
  input.setSelectionRange(cursor, cursor);
}

function setTab(tabName) {
  const requestedButton = document.querySelector(`.tab[data-tab="${tabName}"]`);
  if (!requestedButton || requestedButton.hidden) {
    tabName = ['entry', 'old-entry', 'records', 'prevoterlist']
      .find((name) => !document.querySelector(`.tab[data-tab="${name}"]`).hidden) || 'entry';
  }
  state.currentTab = tabName;
  const lockPageScroll = tabName === 'entry' || tabName === 'old-entry';
  document.documentElement.classList.toggle('page-scroll-locked', lockPageScroll);
  document.body.classList.toggle('page-scroll-locked', lockPageScroll);
  document.querySelector('.content').classList.toggle('records-view', tabName === 'records' || tabName === 'prevoterlist');
  document.querySelector('.content').classList.toggle('entry-view', tabName === 'entry' || tabName === 'old-entry');
  document.querySelectorAll('.tab').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
  });
  if (tabName === 'prevoterlist') void loadPreVoterlist();
}

function matchesRecordSearch(record, search) {
  if (!search) return true;
  const query = search.trim().toLocaleLowerCase();
  return [
    record.fullName,
    record.nin,
    record.mobile,
    record.voterListNumber,
    record.abedanNumber,
  ].some((value) => String(value || '').toLocaleLowerCase().includes(query));
}

function periodStartDate(period) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (period === 'TODAY') return today;
  if (period === 'YESTERDAY') {
    today.setDate(today.getDate() - 1);
    return today;
  }
  if (period === 'THIS_WEEK') {
    const daysSinceMonday = (today.getDay() + 6) % 7;
    today.setDate(today.getDate() - daysSinceMonday);
    return today;
  }
  if (period === 'THIS_MONTH') {
    today.setDate(1);
    return today;
  }
  if (period === 'THIS_YEAR') {
    today.setMonth(0, 1);
    return today;
  }
  return null;
}

function matchesDatePeriod(record, period, field = 'createdAt') {
  if (period === 'ALL') return true;
  if (!record[field]) return false;
  const recordDate = new Date(record[field]);
  if (Number.isNaN(recordDate.getTime())) return false;
  const start = periodStartDate(period);
  if (!start) return true;
  const end = new Date(start);
  if (period === 'THIS_WEEK') end.setDate(end.getDate() + 7);
  else if (period === 'THIS_MONTH') end.setMonth(end.getMonth() + 1);
  else if (period === 'THIS_YEAR') end.setFullYear(end.getFullYear() + 1);
  else end.setDate(end.getDate() + 1);
  return recordDate >= start && recordDate < end;
}

function matchesExactDate(record, field, dateValue) {
  if (!dateValue) return true;
  const parts = registrationDateParts(record[field]);
  if (!parts) return false;
  const [year, month, day] = dateValue.split('-').map(Number);
  return parts.year === year && parts.month === month - 1 && parts.day === day;
}

function registrationDateParts(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return {
    year: date.getFullYear(),
    month: date.getMonth(),
    day: date.getDate(),
  };
}

function countRegistrationsForDate(records, year, month, day) {
  return records.filter((record) => {
    const parts = registrationDateParts(record.createdAt);
    return parts && parts.year === year && parts.month === month && parts.day === day;
  }).length;
}

function countRegistrationsForMonth(records, year, month) {
  return records.filter((record) => {
    const parts = registrationDateParts(record.createdAt);
    return parts && parts.year === year && parts.month === month;
  }).length;
}

function countRegistrationsForYear(records, year) {
  return records.filter((record) => registrationDateParts(record.createdAt)?.year === year).length;
}

function localDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function registrationAnalyticsPeriods(now) {
  const dayKeys = new Set([localDateKey(now)]);
  const monthKeys = new Set([`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`]);
  const years = new Set([now.getFullYear()]);
  state.records.forEach((record) => {
    const date = registrationDateParts(record.createdAt);
    if (!date) return;
    dayKeys.add(`${date.year}-${String(date.month + 1).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`);
    monthKeys.add(`${date.year}-${String(date.month + 1).padStart(2, '0')}`);
    years.add(date.year);
  });
  const currentDay = localDateKey(now);
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const newestFirst = (currentKey) => (left, right) => (
    left === currentKey ? -1 : right === currentKey ? 1 : right.localeCompare(left)
  );
  const days = [...dayKeys].sort(newestFirst(currentDay)).map((key) => {
    const [year, month, day] = key.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return {
      key: `day:${key}`,
      type: 'day',
      year,
      month: month - 1,
      day,
      label: date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
    };
  });
  const months = [...monthKeys].sort(newestFirst(currentMonth)).map((key) => {
    const [year, month] = key.split('-').map(Number);
    const date = new Date(year, month - 1, 1);
    return {
      key: `month:${key}`,
      type: 'month',
      year,
      month: month - 1,
      label: date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    };
  });
  const yearPeriods = [...years].sort((left, right) => (
    left === now.getFullYear() ? -1 : right === now.getFullYear() ? 1 : right - left
  )).map((year) => ({
    key: `year:${year}`,
    type: 'year',
    year,
    label: String(year),
  }));
  return [
    { key: 'days', title: 'Active registration days', periods: days },
    { key: 'months', title: 'Active registration months', periods: months },
    { key: 'years', title: 'Active registration years', periods: yearPeriods },
  ];
}

function renderRegistrationAnalytics() {
  const now = new Date();
  const periodGroups = registrationAnalyticsPeriods(now);
  const allPeriods = periodGroups.flatMap((group) => group.periods);
  if (!allPeriods.some((period) => period.key === state.registrationAnalyticsPeriod)) {
    state.registrationAnalyticsPeriod = `day:${localDateKey(now)}`;
  }
  const selectedPeriod = allPeriods.find((period) => period.key === state.registrationAnalyticsPeriod);
  const selectedRecords = getRegistrationAnalyticsRecords(selectedPeriod);
  const selectedUndoneRecords = selectedRecords.filter((record) => (
    recordStatus(record) !== 'DONE' || isInProgressRecord(record)
  ));
  const selectedUnpendingRecords = selectedRecords.filter((record) => (
    recordStatus(record) === 'NOT ONLINE' && !isInProgressRecord(record)
  ));
  const selectedPeriodBatch = state.registrationAnalyticsBatch?.periodKey === selectedPeriod.key;
  const checkingSelectedPeriod = selectedPeriodBatch && !state.registrationAnalyticsBatch.completed;
  const checkingAllSelected = checkingSelectedPeriod && state.registrationAnalyticsBatch.scope === 'all';
  const checkingUndoneSelected = checkingSelectedPeriod && state.registrationAnalyticsBatch.scope === 'undone';
  const checkingUnpendingSelected = checkingSelectedPeriod && state.registrationAnalyticsBatch.scope === 'unpending';
  const viewingCompletedBatch = selectedPeriodBatch && state.registrationAnalyticsBatch.completed;
  $('registrationAnalyticsContent').innerHTML = `
    <div class="registration-analytics-periods">
      ${periodGroups.map((group) => `
        <section class="registration-analytics-section">
          <h3>${escapeHtml(group.title)}</h3>
          <div class="registration-analytics-list">
            ${group.periods.map((period) => {
              const count = period.type === 'day'
                ? countRegistrationsForDate(state.records, period.year, period.month, period.day)
                : period.type === 'month'
                  ? countRegistrationsForMonth(state.records, period.year, period.month)
                  : countRegistrationsForYear(state.records, period.year);
              const isCheckingPeriod = state.registrationAnalyticsBatch?.periodKey === period.key;
              return `<button class="registration-analytics-row${period.key === selectedPeriod.key ? ' active' : ''}${isCheckingPeriod ? ' is-checking' : ''}" type="button" data-registration-period="${escapeHtml(period.key)}" aria-pressed="${period.key === selectedPeriod.key}"${isCheckingPeriod ? ' aria-busy="true"' : ''}>
                <span>${escapeHtml(period.label)}</span><span>${count}</span>
              </button>`;
            }).join('')}
          </div>
        </section>
      `).join('')}
    </div>
    <section class="registration-analytics-records">
      <div class="registration-analytics-records-heading">
        <h3>${escapeHtml(selectedPeriod.label)} registrations <span>${selectedRecords.length}</span></h3>
        <div class="registration-analytics-check-actions">
          <button class="button primary registration-analytics-batch-action${checkingAllSelected ? ' is-checking' : ''}" id="checkRegistrationPeriodButton" type="button" ${!selectedRecords.length || state.checkingAll ? 'disabled' : ''}${checkingAllSelected ? ' aria-busy="true"' : ''}>
            ${checkingAllSelected ? `Checking ${selectedRecords.length} records…` : viewingCompletedBatch && state.registrationAnalyticsBatch.scope === 'all' ? 'View check results' : `Check all (${selectedRecords.length})`}
          </button>
          <button class="button subtle registration-analytics-batch-action${checkingUndoneSelected ? ' is-checking' : ''}" id="checkUndoneRegistrationPeriodButton" type="button" ${!selectedUndoneRecords.length || state.checkingAll ? 'disabled' : ''}${checkingUndoneSelected ? ' aria-busy="true"' : ''}>
            ${checkingUndoneSelected ? `Checking ${selectedUndoneRecords.length} incomplete…` : viewingCompletedBatch && state.registrationAnalyticsBatch.scope === 'undone' ? 'View check results' : `Check all incomplete (${selectedUndoneRecords.length})`}
          </button>
          <button class="button subtle registration-analytics-batch-action${checkingUnpendingSelected ? ' is-checking' : ''}" id="checkUnpendingRegistrationPeriodButton" type="button" ${!selectedUnpendingRecords.length || state.checkingAll ? 'disabled' : ''}${checkingUnpendingSelected ? ' aria-busy="true"' : ''}>
            ${checkingUnpendingSelected ? `Checking ${selectedUnpendingRecords.length} not online…` : viewingCompletedBatch && state.registrationAnalyticsBatch.scope === 'unpending' ? 'View check results' : `Check all unpending (${selectedUnpendingRecords.length})`}
          </button>
        </div>
      </div>
      <div class="registration-analytics-table-scroll">
        <table class="registration-analytics-table">
          <thead><tr><th>Name</th><th>NIN</th><th>Mobile</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${selectedRecords.length ? selectedRecords.map((record) => `
              <tr>
                <td><strong>${escapeHtml(record.fullName)}</strong></td>
                <td>${escapeHtml(record.nin)}</td>
                <td>${escapeHtml(record.mobile)}</td>
                <td>${statusPill(recordStatus(record))}</td>
                <td class="row-actions">
                  <button class="button primary tiny analytics-check-action${state.activeStatusChecks.has(record._id) ? ' is-checking' : ''}" type="button" data-analytics-check="${escapeHtml(record._id)}" ${state.checkingAll || state.activeStatusChecks.has(record._id) ? 'disabled' : ''}${state.activeStatusChecks.has(record._id) ? ' aria-busy="true"' : ''}>${state.activeStatusChecks.has(record._id) ? 'Checking…' : 'Check'}</button>
                  <button class="button subtle tiny" type="button" data-analytics-print="${escapeHtml(record._id)}">Print</button>
                  ${state.workspaceSettings.hideRecordDeleteButton ? '' : `<button class="button tiny" type="button" data-analytics-delete="${escapeHtml(record._id)}">Delete</button>`}
                </td>
              </tr>
            `).join('') : '<tr><td class="empty-row" colspan="5">No records registered in this period.</td></tr>'}
          </tbody>
        </table>
      </div>
    </section>
  `;
  $('registrationAnalyticsContent').querySelectorAll('[data-registration-period]').forEach((button) => {
    button.addEventListener('click', () => {
      state.registrationAnalyticsPeriod = button.dataset.registrationPeriod;
      renderRegistrationAnalytics();
    });
  });
  $('checkRegistrationPeriodButton').addEventListener('click', () => {
    startRegistrationPeriodChecks(selectedRecords, selectedPeriod);
  });
  $('checkUndoneRegistrationPeriodButton').addEventListener('click', () => {
    startRegistrationPeriodChecks(selectedUndoneRecords, selectedPeriod, 'undone');
  });
  $('checkUnpendingRegistrationPeriodButton').addEventListener('click', () => {
    startRegistrationPeriodChecks(selectedUnpendingRecords, selectedPeriod, 'unpending');
  });
  $('registrationAnalyticsContent').querySelectorAll('[data-analytics-check]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.analyticsCheck);
      if (record) {
        void checkRecordStatus(record, button, true).finally(() => {
          if ($('registrationAnalyticsDialog').open) renderRegistrationAnalytics();
        });
      }
    });
  });
  $('registrationAnalyticsContent').querySelectorAll('[data-analytics-print]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.analyticsPrint);
      if (record) printRecord(record);
    });
  });
  $('registrationAnalyticsContent').querySelectorAll('[data-analytics-delete]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.analyticsDelete);
      if (record) openRecordDeleteDialog(record);
    });
  });
}

function startRegistrationPeriodChecks(records, period, recordScope = 'all') {
  if (state.checkingAll) {
    if (state.registrationAnalyticsBatch?.periodKey === period.key
      && state.registrationAnalyticsBatch.scope === recordScope) {
      state.batchDialogReopenAvailable = false;
      if (!$('checkAllDialog').open) $('checkAllDialog').showModal();
      return;
    }
    showToast('Wait for the current Check All run to finish.', true);
    return;
  }
  if (state.registrationAnalyticsBatch?.periodKey === period.key
    && state.registrationAnalyticsBatch.scope === recordScope
    && state.registrationAnalyticsBatch.completed) {
    state.batchDialogReopenAvailable = false;
    if (!$('checkAllDialog').open) $('checkAllDialog').showModal();
    return;
  }
  if (!records.length) return;
  const batchState = { periodKey: period.key, scope: recordScope, completed: false };
  state.registrationAnalyticsBatch = batchState;
  const scopeLabel = recordScope === 'undone'
    ? 'incomplete registrations'
    : recordScope === 'unpending'
      ? 'not-online registrations'
      : 'registrations';
  updateCheckAllDialog(records, `Check ${scopeLabel} for ${period.label}`);
  renderRegistrationAnalytics();
  $('checkAllDialog').showModal();
  const batchPromise = runBatchChecks(records);
  state.batchRunPromise = batchPromise;
  renderRegistrationAnalytics();
  void batchPromise.finally(() => {
    if (state.batchRunPromise === batchPromise) state.batchRunPromise = null;
    if (state.registrationAnalyticsBatch === batchState) {
      state.registrationAnalyticsBatch = { ...batchState, completed: true };
    }
    if ($('registrationAnalyticsDialog').open) renderRegistrationAnalytics();
  });
}

function getRegistrationAnalyticsRecords(period) {
  if (!period) return [];
  return state.records.filter((record) => {
    const date = registrationDateParts(record.createdAt);
    if (!date) return false;
    if (period.type === 'day') {
      return date.year === period.year && date.month === period.month && date.day === period.day;
    }
    if (period.type === 'month') return date.year === period.year && date.month === period.month;
    return date.year === period.year;
  });
}

function visibleRecords() {
  const search = $('recordsSearch').value;
  const datePeriod = $('datePeriodFilter').value;
  const updatedDatePeriod = $('updatedDatePeriod').value;
  const registrationDate = $('registrationDateFilter').value;
  const updatedDate = $('updatedDateFilter').value;
  const registrationDateFrom = $('registrationDateFromFilter').value;
  const registrationDateTo = $('registrationDateToFilter').value;
  const updatedDateFrom = $('updatedDateFromFilter').value;
  const updatedDateTo = $('updatedDateToFilter').value;
  const records = state.records.filter((record) => {
    const status = recordStatus(record);
    const matchesStatus = state.selectedStatusFilter === 'IN PROGRESS'
      ? isInProgressRecord(record)
      : Boolean(search.trim())
        || state.selectedStatusFilter === 'ALL'
        || (state.selectedStatusFilter === 'NOT DONE' && status !== 'DONE')
        || status === state.selectedStatusFilter;
    return matchesStatus
      && (!state.showAlertRecordsOnly || Boolean(record.alertMessage))
      && matchesRecordSearch(record, search)
      && matchesDatePeriod(record, datePeriod)
      && matchesDatePeriod(record, updatedDatePeriod, 'updatedAt')
      && matchesExactDate(record, 'createdAt', registrationDate)
      && matchesExactDate(record, 'updatedAt', updatedDate)
      && matchesFieldDateRange(record, 'createdAt', registrationDateFrom, registrationDateTo)
      && matchesFieldDateRange(record, 'updatedAt', updatedDateFrom, updatedDateTo);
  });
  const direction = $('registrationSort')?.value === 'OLDEST' ? 1 : -1;
  return records.sort((left, right) => {
    const leftDate = new Date(left.createdAt || 0).getTime();
    const rightDate = new Date(right.createdAt || 0).getTime();
    const leftValid = Number.isFinite(leftDate) && leftDate > 0;
    const rightValid = Number.isFinite(rightDate) && rightDate > 0;
    if (!leftValid || !rightValid) return Number(rightValid) - Number(leftValid);
    return (leftDate - rightDate) * direction;
  });
}

function updateDateFilterCounts() {
  const search = $('recordsSearch').value;
  const datePeriod = $('datePeriodFilter').value;
  const updatedDatePeriod = $('updatedDatePeriod').value;
  const registrationDate = $('registrationDateFilter').value;
  const updatedDate = $('updatedDateFilter').value;
  const registrationDateFrom = $('registrationDateFromFilter').value;
  const registrationDateTo = $('registrationDateToFilter').value;
  const updatedDateFrom = $('updatedDateFromFilter').value;
  const updatedDateTo = $('updatedDateToFilter').value;
  const baseRecords = state.records.filter((record) => {
    const status = recordStatus(record);
    const matchesStatus = state.selectedStatusFilter === 'IN PROGRESS'
      ? isInProgressRecord(record)
      : Boolean(search.trim())
        || state.selectedStatusFilter === 'ALL'
        || (state.selectedStatusFilter === 'NOT DONE' && status !== 'DONE')
        || status === state.selectedStatusFilter;
    return matchesStatus && matchesRecordSearch(record, search);
  });
  const registrationCount = baseRecords.filter((record) => (
    matchesDatePeriod(record, datePeriod)
    && matchesExactDate(record, 'createdAt', registrationDate)
    && matchesFieldDateRange(record, 'createdAt', registrationDateFrom, registrationDateTo)
  )).length;
  const updatedCount = baseRecords.filter((record) => (
    matchesDatePeriod(record, datePeriod)
    && matchesDatePeriod(record, updatedDatePeriod, 'updatedAt')
    && matchesExactDate(record, 'createdAt', registrationDate)
    && matchesExactDate(record, 'updatedAt', updatedDate)
    && matchesFieldDateRange(record, 'createdAt', registrationDateFrom, registrationDateTo)
    && matchesFieldDateRange(record, 'updatedAt', updatedDateFrom, updatedDateTo)
  )).length;
  $('registrationDateFilterCount').textContent = String(registrationCount);
  $('updatedDateFilterCount').textContent = String(updatedCount);
  $('registrationDateFilterLabel').textContent = registrationDateFrom || registrationDateTo
    ? dateRangeFilterLabel(registrationDateFrom, registrationDateTo)
    : dateFilterLabel(datePeriod, registrationDate);
  $('updatedDateFilterLabel').textContent = updatedDateFrom || updatedDateTo
    ? dateRangeFilterLabel(updatedDateFrom, updatedDateTo)
    : dateFilterLabel(updatedDatePeriod, updatedDate);
  $('registrationSortLabel').textContent = $('registrationSort').value === 'OLDEST' ? 'Oldest first' : 'Newest first';
  $('openRegistrationDateFilter').classList.toggle('is-filtered', datePeriod !== 'ALL' || Boolean(registrationDate) || Boolean(registrationDateFrom) || Boolean(registrationDateTo));
  $('openUpdatedDateFilter').classList.toggle('is-filtered', updatedDatePeriod !== 'ALL' || Boolean(updatedDate) || Boolean(updatedDateFrom) || Boolean(updatedDateTo));
  $('openRegistrationSort').classList.toggle('is-filtered', $('registrationSort').value !== 'NEWEST');
}

function dateFilterLabel(period, exactDate) {
  if (exactDate) {
    try {
      return `${convertDateValue(exactDate, 'ad')} BS`;
    } catch (error) {
      console.error('Could not display a selected filter date in Nepali calendar format:', error);
      return exactDate;
    }
  }
  return ({
    ALL: 'Any date',
    TODAY: 'Today',
    YESTERDAY: 'Yesterday',
    THIS_WEEK: 'This week',
    THIS_MONTH: 'This month',
    THIS_YEAR: 'This year',
  })[period] || 'Any date';
}

function dateRangeFilterLabel(fromAd, toAd) {
  try {
    const fromBs = fromAd ? convertDateValue(fromAd, 'ad') : '';
    const toBs = toAd ? convertDateValue(toAd, 'ad') : '';
    if (fromBs && toBs) return `${fromBs} - ${toBs}`;
    return fromBs ? `From ${fromBs}` : toBs ? `To ${toBs}` : 'Any date';
  } catch (error) {
    console.error('Could not display selected date range in Nepali calendar format:', error);
    return `${fromAd || ''}${fromAd && toAd ? ' - ' : ''}${toAd || ''}` || 'Any date';
  }
}

const nepaliCalendarMonths = [
  'Baishakh', 'Jestha', 'Ashadh', 'Shrawan', 'Bhadra', 'Ashwin',
  'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra',
];

function renderNepaliCalendar() {
  const calendar = $('nepaliCalendar');
  const year = Number(calendar.dataset.year);
  const month = Number(calendar.dataset.month);
  const selectedDate = $('dateFilterBsInput').value.trim();
  const rangeDraft = state.dateRangeDraft;
  $('nepaliCalendarMonth').textContent = `${nepaliCalendarMonths[month - 1]} ${year} BS`;

  const monthDates = [];
  let firstWeekday = 0;
  for (let day = 1; day <= 32; day += 1) {
    const nepaliDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    let adDate;
    try {
      adDate = convertDateValue(nepaliDate, 'bs');
    } catch (error) {
      if (day === 1) throw error;
      break;
    }
    if (!adDate) {
      if (day === 1) throw new Error('Could not load this Nepali calendar month.');
      break;
    }
    const [adYear, adMonth, adDay] = adDate.split('-').map(Number);
    if (day === 1) firstWeekday = new Date(adYear, adMonth - 1, adDay).getDay();
    monthDates.push(nepaliDate);
  }

  $('nepaliCalendarDays').innerHTML = [
    ...Array.from({ length: firstWeekday }, () => '<span aria-hidden="true"></span>'),
    ...monthDates.map((date) => {
      const day = Number(date.slice(-2));
      const classes = [];
      let isSelected = date === selectedDate;
      if (rangeDraft) {
        const isStart = Boolean(rangeDraft.fromBs && date === rangeDraft.fromBs);
        const isEnd = Boolean(rangeDraft.toBs && date === rangeDraft.toBs);
        const isInRange = Boolean(
          rangeDraft.fromBs && rangeDraft.toBs
          && date > rangeDraft.fromBs && date < rangeDraft.toBs,
        );
        if (isStart) classes.push('range-start');
        if (isEnd) classes.push('range-end');
        if (isInRange) classes.push('in-range');
        isSelected = isStart || isEnd;
      } else if (isSelected) {
        classes.push('selected');
      }
      return `<button type="button" class="${classes.join(' ')}" data-nepali-date="${date}" aria-pressed="${isSelected}">${day}</button>`;
    }),
  ].join('');
}

function updateDateRangeBanner() {
  const banner = $('dateRangeSelectionBanner');
  if (!banner) return;
  const draft = state.dateRangeDraft;
  if (!draft) {
    banner.classList.add('hidden');
    return;
  }
  banner.classList.remove('hidden');
  $('dateRangeFromPreview').textContent = draft.fromBs ? `${draft.fromBs} BS` : 'Click start date';
  $('dateRangeToPreview').textContent = draft.toBs ? `${draft.toBs} BS` : 'Click end date';
  banner.querySelector('[data-range-step="from"]').classList.toggle('active', draft.step === 'from');
  banner.querySelector('[data-range-step="to"]').classList.toggle('active', draft.step === 'to');
  $('dateFilterBsLabel').textContent = draft.step === 'from'
    ? 'Step 1: Click or enter the start date (From, BS)'
    : 'Step 2: Click or enter the end date (To, BS)';
}

function shiftNepaliCalendarMonth(offset) {
  const calendar = $('nepaliCalendar');
  let year = Number(calendar.dataset.year);
  let month = Number(calendar.dataset.month) + offset;
  if (month < 1) {
    year -= 1;
    month = 12;
  } else if (month > 12) {
    year += 1;
    month = 1;
  }
  calendar.dataset.year = String(year);
  calendar.dataset.month = String(month);
  try {
    renderNepaliCalendar();
  } catch (error) {
    showToast(error.message, true);
  }
}

function openDateFilterDialog(filterType) {
  const isSort = filterType === 'sort';
  state.dateRangeDraft = null;
  updateDateRangeBanner();
  if (isSort) {
    $('dateFilterDialog').dataset.filterType = filterType;
    $('dateFilterDialogTitle').textContent = 'Sort by registered date';
    $('dateFilterDateInputs').classList.add('hidden');
    $('dateFilterOptionHeading').textContent = 'Choose sorting order';
    $('dateFilterPeriodOptions').classList.remove('hidden');
    $('dateFilterPeriodOptions').innerHTML = [
      { value: 'NEWEST', label: 'Newest first' },
      { value: 'OLDEST', label: 'Oldest first' },
    ].map((option) => `
      <button class="date-filter-period-option${$('registrationSort').value === option.value ? ' active' : ''}" type="button" data-date-period="${option.value}" aria-pressed="${$('registrationSort').value === option.value}">
        ${option.label}
      </button>
    `).join('');
    $('dateFilterDialog').showModal();
    return;
  }
  const isCheckAllEndpoint = filterType === 'check-all-from'
    || filterType === 'check-all-to'
    || filterType === 'nin-check-all-from'
    || filterType === 'nin-check-all-to';
  const isRangeEndpoint = isCheckAllEndpoint;
  const isRegistration = filterType === 'registration';
  const periodSelect = $(isRegistration || isRangeEndpoint ? 'datePeriodFilter' : 'updatedDatePeriod');
  const isNinRange = filterType.startsWith('nin-');
  const prefix = isNinRange ? 'ninCheckAll' : 'checkAll';
  const fromInput = $(`${prefix}FromDate`);
  const toInput = $(`${prefix}ToDate`);
  const isRecordRange = filterType === 'registration' || filterType === 'updated';
  const dateInput = $(isRangeEndpoint
    ? (filterType.endsWith('-from') ? `${prefix}FromDate` : `${prefix}ToDate`)
    : isRegistration ? 'registrationDateFilter' : 'updatedDateFilter');
  const title = isRangeEndpoint
    ? 'Select registration date range (BS)'
    : isRecordRange
      ? (isRegistration ? 'Select registration date range (BS)' : 'Select update date range (BS)')
      : isRegistration ? 'Registration date' : 'Update date';
  if (isRecordRange) {
    const fromInputId = filterType === 'registration' ? 'registrationDateFromFilter' : 'updatedDateFromFilter';
    const toInputId = filterType === 'registration' ? 'registrationDateToFilter' : 'updatedDateToFilter';
    const existingFrom = $(fromInputId).value;
    const existingTo = $(toInputId).value;
    let existingFromBs = '';
    let existingToBs = '';
    try {
      existingFromBs = existingFrom ? convertDateValue(existingFrom, 'ad') : '';
      existingToBs = existingTo ? convertDateValue(existingTo, 'ad') : '';
    } catch {
      existingFromBs = '';
      existingToBs = '';
    }
    state.dateRangeDraft = {
      filterType,
      fromBs: existingFromBs,
      toBs: existingToBs,
      step: 'from',
    };
  }
  if (isRangeEndpoint) {
    let existingFromBs = '';
    let existingToBs = '';
    try {
      existingFromBs = fromInput.value ? convertDateValue(fromInput.value, 'ad') : '';
      existingToBs = toInput.value ? convertDateValue(toInput.value, 'ad') : '';
    } catch {
      existingFromBs = '';
      existingToBs = '';
    }
    state.dateRangeDraft = {
      prefix,
      fromBs: existingFromBs,
      toBs: existingToBs,
      step: 'from',
    };
  }
  $('dateFilterDialog').dataset.filterType = filterType;
  $('dateFilterDialogTitle').textContent = title;
  $('dateFilterDateInputs').classList.remove('hidden');
  if (isRangeEndpoint || isRecordRange) {
    updateDateRangeBanner();
  } else {
    $('dateFilterBsLabel').textContent = `Choose or type a ${title.toLocaleLowerCase()} (BS); press Enter to apply`;
  }
  try {
    const initialBs = isRangeEndpoint || isRecordRange
      ? (state.dateRangeDraft.fromBs || state.dateRangeDraft.toBs || '')
      : (dateInput.value ? convertDateValue(dateInput.value, 'ad') : '');
    $('dateFilterBsInput').value = initialBs;
    if (!$('dateFilterBsInput').value) {
      const today = new Date();
      $('dateFilterBsInput').value = convertDateValue(
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
        'ad',
      );
    }
    const [calendarYear, calendarMonth] = $('dateFilterBsInput').value.split('-').map(Number);
    $('nepaliCalendar').dataset.year = String(calendarYear);
    $('nepaliCalendar').dataset.month = String(calendarMonth);
    $('nepaliCalendar').classList.remove('hidden');
    $('toggleNepaliCalendar').setAttribute('aria-expanded', 'true');
    renderNepaliCalendar();
  } catch (error) {
    $('dateFilterBsInput').value = '';
    showToast(error.message, true);
  }
  if (isRangeEndpoint) {
    $('dateFilterOptionHeading').textContent = 'First click sets From date · second click sets To date';
    $('dateFilterPeriodOptions').innerHTML = '';
    $('dateFilterPeriodOptions').classList.add('hidden');
    $('dateFilterDialog').showModal();
    return;
  }
  if (isRecordRange) {
    $('dateFilterOptionHeading').textContent = 'First click sets From date · second click sets To date';
    $('dateFilterPeriodOptions').classList.remove('hidden');
    $('dateFilterPeriodOptions').innerHTML = `
      <button class="date-filter-period-option" type="button" data-date-period="ALL" aria-pressed="${!$('registrationDateFromFilter').value && !$('registrationDateToFilter').value && !$('updatedDateFromFilter').value && !$('updatedDateToFilter').value}">
        Any date
      </button>
    `;
    $('dateFilterDialog').showModal();
    return;
  }
  $('dateFilterPeriodOptions').classList.remove('hidden');
  $('dateFilterOptionHeading').textContent = 'Or choose a date range';
  const periods = [
    { value: 'ALL', label: 'Any date' },
    { value: 'TODAY', label: 'Today' },
    { value: 'YESTERDAY', label: 'Yesterday' },
    { value: 'THIS_WEEK', label: 'This week' },
    { value: 'THIS_MONTH', label: 'This month' },
    { value: 'THIS_YEAR', label: 'This year' },
  ];
  $('dateFilterPeriodOptions').innerHTML = periods.map((period) => `
    <button class="date-filter-period-option${periodSelect.value === period.value && !dateInput.value ? ' active' : ''}" type="button" data-date-period="${period.value}" aria-pressed="${periodSelect.value === period.value && !dateInput.value}">
      ${period.label}
    </button>
  `).join('');
  $('dateFilterDialog').showModal();
}

function openPreVoterlistDatePicker() {
  state.dateRangeDraft = null;
  updateDateRangeBanner();
  const dateDialog = $('dateFilterDialog');
  let selectedDate = $('preVoterlistDateFilter').value.trim();
  try {
    if (!isValidBsDate(selectedDate)) {
      const today = new Date();
      selectedDate = convertDateValue(
        `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
        'ad',
      );
    }
    const [year, month] = selectedDate.split('-').map(Number);
    dateDialog.dataset.filterType = 'pre-voterlist';
    $('dateFilterDialogTitle').textContent = 'Pre-voterlist registration date';
    $('dateFilterDateInputs').classList.remove('hidden');
    $('dateFilterBsLabel').textContent = 'Choose or enter a Nepali date (BS)';
    $('dateFilterBsInput').value = selectedDate;
    $('nepaliCalendar').dataset.year = String(year);
    $('nepaliCalendar').dataset.month = String(month);
    $('nepaliCalendar').classList.remove('hidden');
    $('toggleNepaliCalendar').setAttribute('aria-expanded', 'true');
    $('dateFilterOptionHeading').textContent = 'Or clear the date filter';
    $('dateFilterPeriodOptions').classList.remove('hidden');
    $('dateFilterPeriodOptions').innerHTML = `
      <button class="date-filter-period-option" type="button" data-date-period="ALL">All dates</button>
    `;
    renderNepaliCalendar();
    dateDialog.showModal();
  } catch (error) {
    showToast(error.message, true);
  }
}

function applyDateFilterPeriod(period) {
  if ($('dateFilterDialog').dataset.filterType === 'pre-voterlist') {
    $('preVoterlistDateFilter').value = '';
    $('dateFilterDialog').close();
    renderPreVoterlist();
    return;
  }
  if ($('dateFilterDialog').dataset.filterType === 'sort') {
    $('registrationSort').value = period;
    $('dateFilterDialog').close();
    renderRecords();
    return;
  }
  const isRegistration = $('dateFilterDialog').dataset.filterType === 'registration';
  const periodSelect = $(isRegistration ? 'datePeriodFilter' : 'updatedDatePeriod');
  const dateInput = $(isRegistration ? 'registrationDateFilter' : 'updatedDateFilter');
  const fromInput = $(isRegistration ? 'registrationDateFromFilter' : 'updatedDateFromFilter');
  const toInput = $(isRegistration ? 'registrationDateToFilter' : 'updatedDateToFilter');
  periodSelect.value = period;
  dateInput.value = '';
  fromInput.value = '';
  toInput.value = '';
  $('dateFilterDialog').close();
  renderRecords();
}

function applyExactDateFilter(dateValue) {
  if (!dateValue) return;
  const isRegistration = $('dateFilterDialog').dataset.filterType === 'registration';
  const periodSelect = $(isRegistration ? 'datePeriodFilter' : 'updatedDatePeriod');
  const dateInput = $(isRegistration ? 'registrationDateFilter' : 'updatedDateFilter');
  const fromInput = $(isRegistration ? 'registrationDateFromFilter' : 'updatedDateFromFilter');
  const toInput = $(isRegistration ? 'registrationDateToFilter' : 'updatedDateToFilter');
  periodSelect.value = 'ALL';
  dateInput.value = dateValue;
  fromInput.value = '';
  toInput.value = '';
  $('dateFilterDialog').close();
  renderRecords();
}

function applyBsDateFilter(dateValue) {
  try {
    const adDate = convertDateValue(dateValue.trim(), 'bs');
    if (!adDate) throw new Error('Enter a valid Nepali date as YYYY-MM-DD.');
    if ($('dateFilterDialog').dataset.filterType === 'pre-voterlist') {
      $('preVoterlistDateFilter').value = dateValue.trim();
      $('dateFilterDialog').close();
      renderPreVoterlist();
      return;
    }
    const filterType = $('dateFilterDialog').dataset.filterType;
    if (filterType === 'registration' || filterType === 'updated') {
      const clickedBs = dateValue.trim();
      const draft = state.dateRangeDraft || {
        filterType,
        fromBs: '',
        toBs: '',
        step: 'from',
      };
      if (draft.step === 'from') {
        draft.fromBs = clickedBs;
        draft.toBs = '';
        draft.step = 'to';
        state.dateRangeDraft = draft;
        $('dateFilterBsInput').value = clickedBs;
        updateDateRangeBanner();
        renderNepaliCalendar();
        return;
      }

      let fromBs = draft.fromBs || clickedBs;
      let toBs = clickedBs;
      if (toBs < fromBs) [fromBs, toBs] = [toBs, fromBs];
      const fromAd = convertDateValue(fromBs, 'bs');
      const toAd = convertDateValue(toBs, 'bs');
      if (!fromAd || !toAd) throw new Error('Enter a valid Nepali date range as YYYY-MM-DD.');
      const isRegistration = filterType === 'registration';
      $(isRegistration ? 'datePeriodFilter' : 'updatedDatePeriod').value = 'ALL';
      $(isRegistration ? 'registrationDateFilter' : 'updatedDateFilter').value = '';
      $(isRegistration ? 'registrationDateFromFilter' : 'updatedDateFromFilter').value = fromAd;
      $(isRegistration ? 'registrationDateToFilter' : 'updatedDateToFilter').value = toAd;
      state.dateRangeDraft = null;
      updateDateRangeBanner();
      $('dateFilterDialog').close();
      renderRecords();
      return;
    }
    if (filterType === 'check-all-from' || filterType === 'check-all-to'
      || filterType === 'nin-check-all-from' || filterType === 'nin-check-all-to') {
      const clickedBs = dateValue.trim();
      const draft = state.dateRangeDraft || {
        prefix: filterType.startsWith('nin-') ? 'ninCheckAll' : 'checkAll',
        fromBs: '',
        toBs: '',
        step: 'from',
      };
      if (draft.step === 'from') {
        draft.fromBs = clickedBs;
        draft.toBs = '';
        draft.step = 'to';
        state.dateRangeDraft = draft;
        $('dateFilterBsInput').value = clickedBs;
        updateDateRangeBanner();
        renderNepaliCalendar();
        return;
      }

      let fromBs = draft.fromBs || clickedBs;
      let toBs = clickedBs;
      if (toBs < fromBs) {
        [fromBs, toBs] = [toBs, fromBs];
      }
      const fromAd = convertDateValue(fromBs, 'bs');
      const toAd = convertDateValue(toBs, 'bs');
      if (!fromAd || !toAd) throw new Error('Enter a valid Nepali date range as YYYY-MM-DD.');
      $(`${draft.prefix}FromDate`).value = fromAd;
      $(`${draft.prefix}ToDate`).value = toAd;
      $(`${draft.prefix}FromDateLabel`).textContent = dateFilterLabel('ALL', fromAd);
      $(`${draft.prefix}ToDateLabel`).textContent = dateFilterLabel('ALL', toAd);
      state.dateRangeDraft = null;
      updateDateRangeBanner();
      $('dateFilterDialog').close();
      return;
    }
    applyExactDateFilter(adDate);
  } catch (error) {
    showToast(error.message, true);
  }
}

function visiblePendingRecords() {
  return state.records.filter((record) => recordStatus(record) !== 'DONE');
}

function checkEligibleRecords() {
  return state.records.filter((record) => (
    recordStatus(record) !== 'DONE' || isInProgressRecord(record)
  ));
}

function selectedCheckAllRecords(status, fromDate, toDate, tableDatePeriod = 'ALL', tableExactDate = '') {
  return state.records.filter((record) => {
    const inProgress = isInProgressRecord(record);
    const matchesStatus = status === 'ALL'
      || (status === 'IN PROGRESS' && inProgress)
      || (status !== 'IN PROGRESS' && status !== 'ALL' && !inProgress && recordStatus(record) === status);
    return matchesStatus
      && matchesDatePeriod(record, tableDatePeriod)
      && matchesExactDate(record, 'createdAt', tableExactDate)
      && matchesDateRange(record, fromDate, toDate);
  });
}

async function startConfiguredCheckAll() {
  if (state.checkingAll || state.refreshingRecords) return;
  if (state.statusCheckPromise) {
    showToast('Wait for the individual status check to finish before starting Check All.', true);
    return;
  }
  const status = document.querySelector('input[name="checkAllStatus"]:checked')?.value || 'ALL';
  const fromDate = $('checkAllFromDate').value;
  const toDate = $('checkAllToDate').value;
  const tableDatePeriod = $('datePeriodFilter').value;
  const tableExactDate = $('registrationDateFilter').value;
  if (Boolean(fromDate) !== Boolean(toDate)) {
    showToast('Choose both a start date and an end date, or clear both dates.', true);
    return;
  }
  if (fromDate && fromDate > toDate) {
    showToast('The registration start date must be on or before the end date.', true);
    return;
  }

  const startButton = $('startCheckAllButton');
  startButton.disabled = true;
  try {
    if (!await loadRecords()) return;
    const records = selectedCheckAllRecords(status, fromDate, toDate, tableDatePeriod, tableExactDate);
    if (!records.length) {
      showToast('No records match the selected status and date range.', true);
      return;
    }

    const statusLabels = {
      ALL: 'all records',
      'NOT ONLINE': 'not-online records',
      PENDING: 'pending records',
      'IN PROGRESS': 'in-progress records',
    };
    const rangeLabel = fromDate
      ? ` from ${dateFilterLabel('ALL', fromDate)} to ${dateFilterLabel('ALL', toDate)}`
      : '';
    const tableDateLabel = tableExactDate
      ? ` in ${dateFilterLabel('ALL', tableExactDate)}`
      : tableDatePeriod !== 'ALL'
        ? ` for ${dateFilterLabel(tableDatePeriod, '')}`
        : '';
    $('checkAllOptionsDialog').close();
    $('checkAllButton').classList.remove('is-backgrounded');
    updateCheckAllDialog(records, `Check ${statusLabels[status]}${rangeLabel}${tableDateLabel}`);
    $('checkAllDialog').showModal();
    const batchPromise = runBatchChecks(records);
    state.batchRunPromise = batchPromise;
    try {
      await batchPromise;
    } finally {
      if (state.batchRunPromise === batchPromise) state.batchRunPromise = null;
    }
  } finally {
    startButton.disabled = false;
  }
}

function isInProgressRecord(record) {
  return recordNumber(record).label === 'Abedan number';
}

function renderRecordDetails(record) {
  const number = recordNumber(record);
  const registered = `${formatBsDate(record.createdAt)} BS · ${daysSince(record.createdAt)}`;
  const updated = `${formatBsDate(record.updatedAt)} BS · ${daysSince(record.updatedAt)}`;
  $('recordDetailsTitle').textContent = record.fullName || 'Record details';
  $('recordDetailsContent').innerHTML = `
    <div class="record-modal-grid">
      <div><span>Full name</span><strong>${escapeHtml(record.fullName)}</strong></div>
      <div><span>NIN</span><strong>${escapeHtml(record.nin)}</strong></div>
      <div><span>Mobile number</span><strong>${escapeHtml(record.mobile)}</strong></div>
      <div><span>Status</span><strong>${statusPill(recordStatus(record))}</strong></div>
      <div><span>Date of birth (AD)</span><strong>${escapeHtml(record.dobAd)}</strong></div>
      <div><span>Date of birth (BS)</span><strong>${escapeHtml(record.dobBs)}</strong></div>
      <div><span>${escapeHtml(number.label)}</span><strong>${escapeHtml(number.value)}</strong></div>
      <div><span>Registered</span><strong>${escapeHtml(registered)}</strong></div>
      <div><span>Last updated</span><strong>${escapeHtml(updated)}</strong></div>
      <div class="record-modal-wide"><span>Notes</span><strong>${escapeHtml(record.notes || '—')}</strong></div>
      ${record.alertMessage ? `<div class="record-modal-wide record-modal-alert"><span>QR page alert</span><strong>${escapeHtml(record.alertMessage)}</strong></div>` : ''}
    </div>`;
  $('recordDetailsDialog').dataset.recordId = record._id;
  $('recordUpdatesDialog').dataset.recordId = record._id;
}

function renderIndividualCheckResults() {
  const results = state.individualCheckResults;
  const completedCount = results.filter((result) => !result.pending).length;
  const activeCount = results.length - completedCount;
  const unavailableResults = results.filter((result) => (
    !result.pending && isExactNidServerUnavailableResponse(result)
  ));
  $('statusCheckResponseTitle').textContent = activeCount
    ? `${completedCount} complete · ${activeCount} still running`
    : `${results.length} status check${results.length === 1 ? '' : 's'} complete`;
  $('statusCheckRecordSummary').textContent = 'Status of every individual check in this group:';
  $('latestCheckResponseContent').innerHTML = results.map((result) => {
    if (result.pending) {
      return `
        <article class="individual-check-result individual-check-result-pending">
          <div class="individual-check-result-heading">
            <strong>${escapeHtml(result.record.fullName)}</strong>
            <span>CHECKING…</span>
          </div>
          <p class="individual-check-result-nin">NIN: ${escapeHtml(result.record.nin || '—')}</p>
          <p class="individual-check-result-message">Waiting for the voter portal response.</p>
          ${state.retryingIndividualChecks.has(result.record._id) ? `<button class="button primary tiny is-retrying" type="button" data-retry-check="${escapeHtml(result.record._id)}" disabled aria-busy="true">Retrying…</button>` : ''}
        </article>`;
    }
    const message = batchResponseMessage(result.response) || result.error || 'No response message returned.';
    const status = result.record ? recordStatus(result.record) : 'CHECK FAILED';
    return `
      <article class="individual-check-result response-tone-${batchResponseTone(result.response)}">
        <div class="individual-check-result-heading">
          <strong>${escapeHtml(result.record?.fullName || 'Unknown record')}</strong>
          <span>${escapeHtml(status)}</span>
        </div>
        <p class="individual-check-result-nin">NIN: ${escapeHtml(result.record?.nin || '—')}</p>
        <p class="individual-check-result-message">${escapeHtml(message)}</p>
        ${result.canRetry ? `<button class="button primary tiny${state.activeStatusChecks.has(result.record._id) ? ' is-retrying' : ''}" type="button" data-retry-check="${escapeHtml(result.record._id)}" ${state.activeStatusChecks.has(result.record._id) ? 'disabled aria-busy="true"' : ''}>${state.activeStatusChecks.has(result.record._id) ? 'Retrying…' : 'Try again'}</button>` : ''}
      </article>`;
  }).join('');
  const retryUnavailableButton = $('retryUnavailableChecksButton');
  const isRetryingUnavailable = unavailableResults.some((result) => (
    state.activeStatusChecks.has(result.record?._id)
  ));
  retryUnavailableButton.classList.toggle('hidden', unavailableResults.length === 0 && !state.retryingUnavailableChecks);
  retryUnavailableButton.classList.toggle('is-retrying', state.retryingUnavailableChecks || isRetryingUnavailable);
  retryUnavailableButton.disabled = state.retryingUnavailableChecks || unavailableResults.every((result) => (
    state.activeStatusChecks.has(result.record?._id)
  ));
  retryUnavailableButton.textContent = state.retryingUnavailableChecks || isRetryingUnavailable
    ? `Retrying NID/NIN server-unavailable checks…`
    : `Retry all NID/NIN server-unavailable checks (${unavailableResults.length})`;
  if (!$('statusCheckResponseDialog').open) $('statusCheckResponseDialog').showModal();
}

function isExactNidServerUnavailableResponse(result) {
  return NID_SERVER_UNAVAILABLE_PATTERN.test(batchResponseMessage(result.response));
}

function updateStatusCheckPromise() {
  const activePromises = [...state.activeStatusChecks.values()];
  state.statusCheckPromise = activePromises.length ? Promise.all(activePromises) : null;
}

function loadSavedNinCaptcha() {
  try {
    const raw = localStorage.getItem(NIN_CAPTCHA_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.code === 'string' && parsed.code.trim()) {
      state.ninCaptchaCode = parsed.code.trim();
      state.ninCaptchaCookies = typeof parsed.cookies === 'string' ? parsed.cookies : '';
    }
  } catch {
    // ignore storage errors
  }
}

function saveNinCaptcha(code, cookies = '') {
  const trimmed = String(code || '').trim();
  state.ninCaptchaCode = trimmed;
  if (cookies !== undefined) state.ninCaptchaCookies = String(cookies || '');
  try {
    if (trimmed) {
      localStorage.setItem(NIN_CAPTCHA_CACHE_KEY, JSON.stringify({
        code: trimmed,
        cookies: state.ninCaptchaCookies || '',
      }));
    } else {
      localStorage.removeItem(NIN_CAPTCHA_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function isNinFailedResponseText(value) {
  return NIN_FAILED_RESPONSE_PATTERN.test(String(value ?? '').replace(/\s+/g, ' ').trim());
}

function ninSingleTone(classification, message = '') {
  if (isNinFailedResponseText(message)) return 'server-unavailable';
  if (classification === 'APPROVED') return 'approved';
  if (classification === 'NOT_ONLINE' || classification === 'NOT_APPROVED') return 'not-found';
  if (classification === 'OTHER') return 'portrait';
  return 'server-unavailable';
}

function updateNinSingleCaptchaControls() {
  const input = $('ninSingleCaptchaInput');
  const submitButton = $('submitNinSingleCaptchaButton');
  const refreshButton = $('refreshNinSingleCaptchaButton');
  if (!input || !submitButton || !refreshButton) return;
  refreshButton.disabled = state.ninSingleCaptchaLoading;
  refreshButton.classList.toggle('is-loading', state.ninSingleCaptchaLoading);
  submitButton.disabled = state.ninSingleCaptchaLoading || !state.ninSingleCaptchaImage || !input.value.trim();
}

async function loadNinSingleCaptcha({ focusInput = true } = {}) {
  if (state.ninSingleCaptchaLoading) return false;
  state.ninSingleCaptchaLoading = true;
  state.ninSingleCaptchaImage = '';
  state.ninSingleCaptchaCookies = '';
  const imageEl = $('ninSingleCaptchaImage');
  const placeholder = $('ninSingleCaptchaPlaceholder');
  imageEl.classList.add('hidden');
  imageEl.removeAttribute('src');
  placeholder.classList.remove('hidden', 'is-error');
  placeholder.textContent = 'Loading captcha…';
  updateNinSingleCaptchaControls();
  try {
    const data = await apiRequest('/api/nin-captcha');
    if (!data?.image) {
      throw new Error('Captcha image was empty. Click Refresh to try again.');
    }
    const mimeType = data.mimeType || 'image/png';
    state.ninSingleCaptchaImage = `data:${mimeType};base64,${data.image}`;
    state.ninSingleCaptchaCookies = data.captchaCookies || '';
    imageEl.src = state.ninSingleCaptchaImage;
    imageEl.classList.remove('hidden');
    placeholder.classList.add('hidden');
    $('ninSingleCaptchaInput').value = '';
    if (focusInput && $('ninStatusCheckResponseDialog').open) $('ninSingleCaptchaInput').focus();
    return true;
  } catch (error) {
    state.ninSingleCaptchaImage = '';
    state.ninSingleCaptchaCookies = '';
    imageEl.classList.add('hidden');
    placeholder.classList.remove('hidden');
    placeholder.classList.add('is-error');
    placeholder.textContent = 'Captcha failed';
    const notice = $('ninSingleCaptchaNotice');
    notice.textContent = error.message || 'Could not load captcha. Click Refresh to retry.';
    notice.className = 'nin-captcha-notice is-error';
    notice.classList.remove('hidden');
    return false;
  } finally {
    state.ninSingleCaptchaLoading = false;
    updateNinSingleCaptchaControls();
  }
}

function renderIndividualNinCheckResults() {
  const results = state.individualNinCheckResults;
  const completedCount = results.filter((result) => !result.pending && !result.needsCaptcha).length;
  const needsCaptchaItems = results.filter((result) => result.needsCaptcha);
  const activeCount = results.filter((result) => result.pending).length;

  $('ninStatusCheckResponseTitle').textContent = needsCaptchaItems.length && !activeCount
    ? `Captcha required (${needsCaptchaItems.length} record${needsCaptchaItems.length === 1 ? '' : 's'})`
    : activeCount
      ? `${completedCount} complete · ${activeCount} still running`
      : `${results.length} NIN status check${results.length === 1 ? '' : 's'} complete`;
  $('ninStatusCheckRecordSummary').textContent = needsCaptchaItems.length
    ? 'Enter the captcha below to continue checking the waiting NIN record(s):'
    : 'Status of every individual NIN portal check in this group:';

  const prompt = $('ninSingleCaptchaPrompt');
  const notice = $('ninSingleCaptchaNotice');
  if (needsCaptchaItems.length) {
    prompt.classList.remove('hidden');
    const firstReason = needsCaptchaItems.find((item) => item.message)?.message;
    notice.textContent = firstReason || 'Previous captcha expired or was missing. Enter the captcha above to check.';
    notice.className = 'nin-captcha-notice is-warning';
    notice.classList.remove('hidden');
    if (!state.ninSingleCaptchaImage && !state.ninSingleCaptchaLoading) {
      void loadNinSingleCaptcha({ focusInput: true });
    }
    updateNinSingleCaptchaControls();
  } else {
    prompt.classList.add('hidden');
    notice.classList.add('hidden');
  }

  $('latestNinCheckResponseContent').innerHTML = results.map((result) => {
    if (result.pending) {
      return `
        <article class="individual-check-result individual-check-result-pending">
          <div class="individual-check-result-heading">
            <strong>${escapeHtml(result.record.fullName)}</strong>
            <span>CHECKING…</span>
          </div>
          <p class="individual-check-result-nin">NIN: ${escapeHtml(result.record.nin || '—')}</p>
          <p class="individual-check-result-message">${escapeHtml(result.progressMessage || 'Waiting for the NIN portal response.')}</p>
        </article>`;
    }
    if (result.needsCaptcha) {
      return `
        <article class="individual-check-result response-tone-server-unavailable">
          <div class="individual-check-result-heading">
            <strong>${escapeHtml(result.record.fullName)}</strong>
            <span>CAPTCHA REQUIRED</span>
          </div>
          <p class="individual-check-result-nin">NIN: ${escapeHtml(result.record.nin || '—')}</p>
          <p class="individual-check-result-message">${escapeHtml(result.message || 'Waiting for captcha verification.')}</p>
        </article>`;
    }
    const status = result.record ? recordStatus(result.record) : 'CHECK FAILED';
    const statusText = result.statusAutoUpdated && result.previousStatus
      ? `${result.previousStatus} → ${status}`
      : status;
    const message = result.message || result.error || 'No response message returned.';
    const canRetry = result.classification !== 'APPROVED';
    const isFailedResponse = isNinFailedResponseText(message);
    return `
      <article class="individual-check-result response-tone-${ninSingleTone(result.classification, message)}">
        <div class="individual-check-result-heading">
          <strong>${escapeHtml(result.record?.fullName || 'Unknown record')}</strong>
          <span>${escapeHtml(statusText)}</span>
        </div>
        <p class="individual-check-result-nin">NIN: ${escapeHtml(result.record?.nin || '—')}</p>
        <p class="individual-check-result-message">${escapeHtml(message)}</p>
        ${result.messageLoc ? `<p class="nin-single-result-loc">${escapeHtml(result.messageLoc)}</p>` : ''}
        ${canRetry ? `<button class="button primary tiny${state.activeNinStatusChecks.has(result.record._id) ? ' is-retrying' : ''}" type="button" data-retry-nin-check="${escapeHtml(result.record._id)}" ${state.activeNinStatusChecks.has(result.record._id) ? 'disabled aria-busy="true"' : ''}>${state.activeNinStatusChecks.has(result.record._id) ? 'Retrying…' : isFailedResponse ? 'Retry failed response' : 'Try again'}</button>` : ''}
      </article>`;
  }).join('');

  if (!$('ninStatusCheckResponseDialog').open) $('ninStatusCheckResponseDialog').showModal();
}

function updateNinSingleCheckPromise() {
  const activePromises = [...state.activeNinStatusChecks.values()];
  state.ninSingleCheckPromise = activePromises.length ? Promise.all(activePromises) : null;
}

function scheduleIndividualNinCheckResults() {
  if (state.refreshingRecords || !state.individualNinCheckResults.length) return;
  window.clearTimeout(state.individualNinCheckOpenTimer);
  state.individualNinCheckOpenTimer = window.setTimeout(() => {
    state.individualNinCheckOpenTimer = null;
    if (!state.refreshingRecords && !state.activeNinStatusChecks.size) {
      renderIndividualNinCheckResults();
    }
  }, 450);
}

function scheduleIndividualCheckResults() {
  if (state.refreshingRecords || !state.individualCheckResults.length) return;
  window.clearTimeout(state.individualCheckOpenTimer);
  state.individualCheckOpenTimer = window.setTimeout(() => {
    state.individualCheckOpenTimer = null;
    if (!state.refreshingRecords && !state.activeStatusChecks.size) renderIndividualCheckResults();
  }, 500);
}

function openRecordDetails(record) {
  renderRecordDetails(record);
  $('recordResponsesContent').innerHTML = record.uniqueSearchResponses?.length
    ? renderUniqueResponses(record.uniqueSearchResponses)
    : '<p class="muted small-text">Loading responses…</p>';
  $('recordDetailsDialog').showModal();
  void loadRecordResponses(record._id);
}

function renderUniqueResponses(history = []) {
  const responses = new Map();
  const orderedHistory = [...history].sort((left, right) => (
    new Date(left.changedAt || 0).getTime() - new Date(right.changedAt || 0).getTime()
  ));
  for (const entry of orderedHistory) {
    const fullResponse = entry.fullResponse;
    if (entry.action && entry.action !== 'STATUS_CHECK') continue;
    if (fullResponse === null || fullResponse === undefined) continue;
    const message = batchResponseMessage(fullResponse) || 'No response message returned.';
    if (!responses.has(message)) {
      responses.set(message, {
        changedAt: entry.changedAt,
        fullResponse,
      });
    }
  }
  if (!responses.size) {
    return '<p class="muted small-text">No search response messages have been recorded for this record yet.</p>';
  }
  return [...responses.entries()].map(([message, entry], index) => `
    <div class="response-item">
      <span class="response-index">Response ${index + 1}${entry.changedAt ? ` · ${escapeHtml(formatDate(entry.changedAt))}` : ''}</span>
      <p class="response-message">${escapeHtml(message)}</p>
    </div>
  `).join('');
}

async function loadRecordResponses(recordId) {
  try {
    const { responses } = await apiRequest(`/api/record-history?recordId=${encodeURIComponent(recordId)}`, { cache: 'no-store' });
    if ($('recordDetailsDialog').dataset.recordId !== recordId) return;
    const uniqueSearchResponses = mergeUniqueSearchResponses(responses);
    $('recordResponsesContent').innerHTML = renderUniqueResponses(uniqueSearchResponses);
    state.records = state.records.map((record) => record._id === recordId
      ? { ...record, uniqueSearchResponses: cacheableSearchResponses(uniqueSearchResponses) }
      : record);
    cacheRecordsOrNotify();
  } catch (error) {
    if ($('recordDetailsDialog').dataset.recordId !== recordId) return;
    const errorContent = `<p class="message">${escapeHtml(error.message)}</p>`;
    $('recordResponsesContent').innerHTML = errorContent;
  }
}

function updateFieldLabel(field) {
  return ({
    nin: 'NIN',
    dobAd: 'Date of birth (AD)',
    dobBs: 'Date of birth (BS)',
    fullName: 'Full name',
    mobile: 'Mobile number',
    notes: 'Notes',
    status: 'Status',
    voterListNumber: 'Voter-list number',
    abedanNumber: 'Abedan number',
  })[field] || field;
}

function renderRecordUpdates(updates) {
  if (!updates.length) {
    return '<p class="muted small-text">No update history has been recorded for this record yet.</p>';
  }
  return updates.map((update, index) => `
    <article class="update-history-item">
      <header><strong>Update ${updates.length - index}</strong><time>${escapeHtml(formatDate(update.changedAt))}</time></header>
      <div class="update-history-changes">
        ${(update.changes || []).map((change) => `
          <div class="update-history-change">
            <strong>${escapeHtml(updateFieldLabel(change.field))}</strong>
            <span>${escapeHtml(change.before ?? '—')}</span>
            <span aria-hidden="true">→</span>
            <span>${escapeHtml(change.after ?? '—')}</span>
          </div>
        `).join('')}
      </div>
    </article>
  `).join('');
}

async function openRecordUpdatesHistory() {
  const recordId = $('recordDetailsDialog').dataset.recordId;
  if (!recordId) return;
  $('recordUpdatesContent').innerHTML = '<p class="muted small-text">Loading update history…</p>';
  $('recordUpdatesDialog').showModal();
  try {
    const { updates } = await apiRequest(`/api/record-history?recordId=${encodeURIComponent(recordId)}`, { cache: 'no-store' });
    if ($('recordUpdatesDialog').dataset.recordId !== recordId) return;
    $('recordUpdatesContent').innerHTML = renderRecordUpdates(updates);
  } catch (error) {
    if ($('recordUpdatesDialog').dataset.recordId !== recordId) return;
    $('recordUpdatesContent').innerHTML = `<p class="message">${escapeHtml(error.message)}</p>`;
  }
}

function resetRecordForm() {
  state.editingRecordId = null;
  state.preVoterlistEditingId = null;
  $('recordForm').reset();
  $('oldRecordForm').reset();
  $('status').value = 'NOT ONLINE';
  $('status').querySelector('option[value="DONE"]').hidden = true;
  $('recordForm').closest('.simple-form-panel').classList.remove('edit-mode');
  $('simpleFormTitle').textContent = 'New voter record';
  $('saveRecordButton').textContent = 'Save';
  $('cancelEditButton').classList.add('hidden');
  $('updateConfirmation').classList.add('hidden');
  $('updateConfirmText').value = '';
  $('saveRecordButton').disabled = false;
}

function beginRecordEdit(record) {
  state.preVoterlistEditingId = null;
  state.editingRecordId = record._id;
  const statusSelect = $('recordForm').elements.status;
  statusSelect.querySelector('option[value="DONE"]').hidden = false;
  $('recordForm').elements.nin.value = formatNin(record.nin);
  $('recordForm').elements.fullName.value = record.fullName || '';
  $('recordForm').elements.dobAd.value = record.dobAd || '';
  $('recordForm').elements.dobBs.value = record.dobBs || '';
  $('recordForm').elements.mobile.value = String(record.mobile || '').replace(/\D/g, '').slice(0, 10);
  statusSelect.value = recordStatus(record);
  $('recordForm').elements.notes.value = record.notes || '';
  $('simpleFormTitle').textContent = 'Update voter record';
  $('saveRecordButton').textContent = 'Update voter record';
  $('cancelEditButton').classList.remove('hidden');
  $('updateConfirmation').classList.remove('hidden');
  $('recordForm').closest('.simple-form-panel').classList.add('edit-mode');
  $('saveRecordButton').disabled = true;
  $('updateConfirmText').value = '';
  $('recordDetailsDialog').close();
  setTab('entry');
  $('nin').focus();
}

function beginPreVoterlistEntry(sourceRecord) {
  if (state.editingRecordId || state.preVoterlistEditingId) {
    showToast('Finish or cancel the current record edit before opening another NIN entry.', true);
    return;
  }
  const form = $('recordForm');
  const sourceNin = String(sourceRecord.ninNumber || '').replace(/\D/g, '');
  const mainRecord = sourceNin
    ? state.records.find((record) => String(record.nin || '').replace(/\D/g, '') === sourceNin)
    : null;
  const sourceDobAd = validIsoDate(sourceRecord.dob) ? sourceRecord.dob : '';
  const sourceDobBs = /^\d{4}-\d{2}-\d{2}$/.test(sourceRecord.dobLoc || '')
    ? sourceRecord.dobLoc
    : '';
  let dobAd = mainRecord?.dobAd || sourceDobAd;
  let dobBs = mainRecord?.dobBs || sourceDobBs;
  if ((!dobAd && dobBs) || (!dobBs && dobAd)) {
    try {
      if (!dobAd) dobAd = convertDateValue(dobBs, 'bs');
      if (!dobBs) dobBs = convertDateValue(dobAd, 'ad');
    } catch (error) {
      console.error('Could not convert the pre-voterlist date of birth:', error);
      showToast(error.message, true);
    }
  }

  state.preVoterlistEditingId = sourceRecord._id;
  state.editingRecordId = mainRecord?._id || null;
  form.reset();
  form.elements.nin.value = formatNin(sourceRecord.ninNumber);
  form.elements.fullName.value = mainRecord?.fullName || sourceRecord.applicantNameEn || '';
  form.elements.dobBs.value = mainRecord?.dobBs || dobBs;
  form.elements.dobAd.value = dobAd;
  form.elements.mobile.value = String(mainRecord?.mobile || sourceRecord.mobilePhone || '').replace(/\D/g, '').slice(0, 10);
  form.elements.status.querySelector('option[value="DONE"]').hidden = !mainRecord;
  form.elements.status.value = mainRecord ? recordStatus(mainRecord) : 'NOT ONLINE';
  form.elements.notes.value = mainRecord?.notes || '';
  $('simpleFormTitle').textContent = 'Update voter record';
  $('saveRecordButton').textContent = 'Update voter record';
  $('cancelEditButton').classList.remove('hidden');
  $('updateConfirmation').classList.remove('hidden');
  form.closest('.simple-form-panel').classList.add('edit-mode');
  $('saveRecordButton').disabled = true;
  $('updateConfirmText').value = '';
  $('preVoterlistDetailsDialog').close();
  setTab('entry');
  $('nin').focus();
}

function renderRecords() {
  const recordsBody = $('recordsBody');
  const pending = visiblePendingRecords();
  const inProgress = state.records.filter(isInProgressRecord);
  const filteredRecords = visibleRecords();
  updateDateFilterCounts();
  const today = new Date();
  const registeredTodayCount = countRegistrationsForDate(
    state.records,
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  $('pendingCount').textContent = String(pending.length);
  $('statusCounts').innerHTML = [
    { status: 'ALL', label: 'All records', symbol: '▤', count: state.records.length },
    { status: 'NOT ONLINE', label: 'Not online', symbol: '⊘', count: state.records.filter((record) => recordStatus(record) === 'NOT ONLINE').length },
    { status: 'PENDING', label: 'Pending', symbol: '◷', count: state.records.filter((record) => recordStatus(record) === 'PENDING').length },
    { status: 'DONE_GROUP' },
    { status: 'NOT DONE', label: 'All not done', symbol: '↻', count: pending.length },
  ].map((item) => item.status === 'DONE_GROUP' ? `
    <div class="status-count-combined" role="group" aria-label="Done and in-progress records">
      <button class="status-count-card status-card-done${state.selectedStatusFilter === 'DONE' ? ' active' : ''}" type="button" data-status-filter="DONE" aria-pressed="${state.selectedStatusFilter === 'DONE'}">
        <span class="status-count-icon" aria-hidden="true">✓</span>
        <span class="status-count-label">Done</span>
        <strong>${state.records.filter((record) => recordStatus(record) === 'DONE').length}</strong>
      </button>
      <button class="status-count-card status-card-in-progress${state.selectedStatusFilter === 'IN PROGRESS' ? ' active' : ''}" type="button" data-status-filter="IN PROGRESS" aria-pressed="${state.selectedStatusFilter === 'IN PROGRESS'}">
        <span class="status-count-icon" aria-hidden="true">◷</span>
        <span class="status-count-label">In progress</span>
        <strong>${inProgress.length}</strong>
      </button>
    </div>
  ` : `
      <button class="status-count-card status-card-${item.status.toLowerCase().replace(/\s+/g, '-')}${state.selectedStatusFilter === item.status ? ' active' : ''}" type="button" data-status-filter="${escapeHtml(item.status)}" aria-pressed="${state.selectedStatusFilter === item.status}">
        <span class="status-count-icon" aria-hidden="true">${item.symbol}</span>
        <span class="status-count-label">${escapeHtml(item.label)}</span>
        <strong>${item.count}</strong>
      </button>
  `).join('') + `
    <button class="status-count-card status-card-registered-today" type="button" data-registration-analytics aria-haspopup="dialog" aria-label="Show registration analytics; ${registeredTodayCount} registered today">
      <span class="status-count-icon" aria-hidden="true">＋</span>
      <span class="status-count-label">Registered today</span>
      <strong>${registeredTodayCount}</strong>
    </button>`;
  recordsBody.innerHTML = filteredRecords.length
    ? filteredRecords.map((record) => `
      <tr class="record-row status-row-${recordStatus(record).toLowerCase().replace(/\s+/g, '-')}${isInProgressRecord(record) ? ' status-row-in-progress' : ''}${record.alertMessage ? ' record-row-has-alert' : ''}" data-record-row="${escapeHtml(record._id)}" tabindex="0" aria-label="View ${escapeHtml(record.fullName)} details">
        <td data-record-column="name"><strong>${escapeHtml(record.fullName)}</strong></td>
        <td data-record-column="dob">${escapeHtml(record.dobAd)}</td>
        <td data-record-column="nin">${escapeHtml(record.nin)}</td>
        <td data-record-column="mobile" data-copy-mobile="${escapeHtml(record.mobile)}"><button class="mobile-copy-button" type="button" aria-label="Copy mobile number ${escapeHtml(record.mobile)}" title="Copy mobile number">${escapeHtml(record.mobile)}</button></td>
        <td data-record-column="status">${statusPill(recordStatus(record))}</td>
        <td data-record-column="number">${escapeHtml(recordNumber(record).value)}</td>
        <td data-record-column="registered">${escapeHtml(formatBsDate(record.createdAt))}</td>
        <td data-record-column="registered-days">${escapeHtml(daysSince(record.createdAt))}</td>
        <td data-record-column="updated">${escapeHtml(formatBsDate(record.updatedAt))}</td>
        <td data-record-column="updated-days">${escapeHtml(daysSince(record.updatedAt))}</td>
        <td data-record-column="notes">${escapeHtml(record.notes || '')}</td>
        <td class="row-actions" data-record-column="actions">
          <button class="button primary tiny check-record-action${state.activeStatusChecks.has(record._id) ? ' is-checking' : ''}${state.individualCheckResults.some((item) => item.record?._id === record._id && !item.pending) ? ' is-checked' : ''}" type="button" data-check="${escapeHtml(record._id)}" aria-label="${state.activeStatusChecks.has(record._id) ? 'View running check for' : state.individualCheckResults.some((item) => item.record?._id === record._id && !item.pending) ? 'Show status check results for' : 'Check status for'} ${escapeHtml(record.fullName)}" title="${state.activeStatusChecks.has(record._id) ? 'Show running checks' : state.individualCheckResults.some((item) => item.record?._id === record._id && !item.pending) ? 'Show check results' : 'Check status'}" ${state.activeStatusChecks.has(record._id) ? 'aria-busy="true"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${state.individualCheckResults.some((item) => item.record?._id === record._id && !item.pending) ? '<path d="m5 12 4 4L19 6"/>' : '<path d="M20 7v5h-5M4.9 9a7 7 0 0 1 12-2L20 12M4 17v-5h5m10.1 3a7 7 0 0 1-12 2L4 12"/>'}</svg><span>${state.activeStatusChecks.has(record._id) ? 'Checking…' : state.individualCheckResults.some((item) => item.record?._id === record._id && !item.pending) ? 'Checked' : 'Check'}</span></button>
          <button class="button tiny check-nin-action${state.activeNinStatusChecks.has(record._id) ? ' is-checking' : ''}${state.individualNinCheckResults.some((item) => item.record?._id === record._id && !item.pending && !item.needsCaptcha) ? ' is-checked' : ''}" type="button" data-check-nin="${escapeHtml(record._id)}" aria-label="${state.activeNinStatusChecks.has(record._id) ? 'View running NIN check for' : state.individualNinCheckResults.some((item) => item.record?._id === record._id && !item.pending && !item.needsCaptcha) ? 'Show NIN check results for' : 'Check NIN online status for'} ${escapeHtml(record.fullName)}" title="${state.activeNinStatusChecks.has(record._id) ? 'Show running NIN checks' : state.individualNinCheckResults.some((item) => item.record?._id === record._id && !item.pending && !item.needsCaptcha) ? 'Show NIN check results' : 'Check NIN online status'}" ${state.activeNinStatusChecks.has(record._id) ? 'aria-busy="true"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${state.individualNinCheckResults.some((item) => item.record?._id === record._id && !item.pending && !item.needsCaptcha) ? '<path d="m5 12 4 4L19 6"/>' : '<path d="M12 2.8 4.8 6v5.4c0 4.6 3.1 8.5 7.2 9.8 4.1-1.3 7.2-5.2 7.2-9.8V6L12 2.8Z"/><path d="m9.2 12.2 1.9 1.9 3.8-4"/>'}</svg><span>${state.activeNinStatusChecks.has(record._id) ? 'Checking…' : state.individualNinCheckResults.some((item) => item.record?._id === record._id && !item.pending && !item.needsCaptcha) ? 'Checked' : 'NIN'}</span></button>
          <button class="button subtle tiny print-record-action" type="button" data-print="${escapeHtml(record._id)}" aria-label="Print A4 sheet for ${escapeHtml(record.fullName)}" title="Print A4"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z"/><path d="M17 11h.01"/></svg><span>Print</span></button>
          <button class="button tiny delete-record-action${state.workspaceSettings.hideRecordDeleteButton ? ' hidden' : ''}" type="button" data-delete="${escapeHtml(record._id)}" aria-label="Delete ${escapeHtml(record.fullName)}" title="Delete record">Delete</button>
          <button class="button subtle tiny record-alert-action" type="button" data-alert="${escapeHtml(record._id)}" aria-label="${record.alertMessage ? 'Edit alert for' : 'Set alert for'} ${escapeHtml(record.fullName)}" title="${record.alertMessage ? 'Edit QR page alert' : 'Set QR page alert'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>${record.alertMessage ? 'Alert set' : 'Alert'}</span></button>
        </td>
      </tr>
    `).join('')
    : `<tr><td class="empty-row" colspan="${state.visibleRecordColumns.length}">${state.records.length ? 'No records match the current filters.' : 'No voterlist records saved yet.'}</td></tr>`;

  recordsBody.querySelectorAll('.print-record-action').forEach((button) => {
    button.classList.toggle('hidden', state.workspaceSettings.hideSinglePrintButton);
  });
  applyRecordColumnVisibility();
  $('showAlertRecordsFilter').classList.toggle('is-selected', state.showAlertRecordsOnly);
  $('showAlertRecordsFilter').setAttribute('aria-pressed', String(state.showAlertRecordsOnly));
  $('statusCounts').querySelectorAll('[data-status-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedStatusFilter = button.dataset.statusFilter;
      renderRecords();
    });
  });
  $('statusCounts').querySelector('[data-registration-analytics]')?.addEventListener('click', () => {
    state.registrationAnalyticsPeriod = `day:${localDateKey(new Date())}`;
    renderRegistrationAnalytics();
    $('registrationAnalyticsDialog').showModal();
  });
  recordsBody.querySelectorAll('[data-record-row]').forEach((row) => {
    const showDetails = () => {
      const record = state.records.find((item) => item._id === row.dataset.recordRow);
      if (record) openRecordDetails(record);
    };
    row.addEventListener('click', (event) => {
      if (event.target.closest('button, [data-record-column="mobile"], [data-record-column="actions"]')) return;
      showDetails();
    });
    row.addEventListener('keydown', (event) => {
      if (event.target !== row) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        showDetails();
      }
    });
  });
  recordsBody.querySelectorAll('[data-copy-mobile]').forEach((cell) => {
    cell.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(cell.dataset.copyMobile);
        showToast('Mobile number copied.');
      } catch {
        showToast('Could not copy the mobile number. Check browser clipboard permissions.', true);
      }
    });
  });
  recordsBody.querySelectorAll('[data-print]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.print);
      if (record) printRecord(record);
    });
  });
  recordsBody.querySelectorAll('[data-check]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.check);
      if (record) checkRecordStatus(record, button);
    });
  });
  recordsBody.querySelectorAll('[data-check-nin]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.checkNin);
      if (record) checkNinRecordStatus(record, button);
    });
  });
  recordsBody.querySelectorAll('[data-delete]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.delete);
      if (record) openRecordDeleteDialog(record);
    });
  });
  recordsBody.querySelectorAll('[data-alert]').forEach((button) => {
    button.addEventListener('click', () => {
      const record = state.records.find((item) => item._id === button.dataset.alert);
      if (record) openRecordAlertDialog(record);
    });
  });
}

function openRecordDeleteDialog(record) {
  $('deleteRecordTitle').textContent = `Delete ${record.fullName}?`;
  $('deleteRecordDescription').textContent = 'This permanently deletes the voter record and its associated history. Enter the admin password to continue.';
  $('deleteRecordDialog').dataset.recordId = record._id;
  $('deleteRecordPassword').value = '';
  $('deleteRecordMessage').textContent = '';
  $('deleteRecordDialog').showModal();
  $('deleteRecordPassword').focus();
}

async function handleDeleteRecord(event) {
  event.preventDefault();
  const dialog = $('deleteRecordDialog');
  const button = $('confirmDeleteRecordButton');
  const message = $('deleteRecordMessage');
  message.textContent = '';
  button.disabled = true;
  try {
    const { recordIds } = await apiRequest('/api/records', {
      method: 'DELETE',
      body: JSON.stringify({
        recordId: dialog.dataset.recordId,
        password: $('deleteRecordPassword').value,
      }),
    });
    const deletedIds = new Set(recordIds);
    state.records = state.records.filter((record) => !deletedIds.has(record._id));
    state.recordsLoaded = true;
    cacheRecordsOrNotify();
    renderRecords();
    if ($('registrationAnalyticsDialog').open) renderRegistrationAnalytics();
    dialog.close();
    showToast('Voter record and its history deleted.');
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function loadRecords({ force = false } = {}) {
  if (!force && state.recordsLoaded) return true;
  try {
    const { records } = await apiRequest('/api/records', { cache: 'no-store' });
    const cachedResponses = new Map(state.records.map((record) => [record._id, record.uniqueSearchResponses || []]));
    state.records = normalizeLegacyRegisteredDates((Array.isArray(records) ? records : []).map((record) => ({
      ...record,
      uniqueSearchResponses: cachedResponses.get(record._id) || [],
    })));
    state.recordsLoaded = true;
    const cached = cacheRecords();
    renderRecords();
    if (state.preVoterlistRecords.length) renderPreVoterlist();
    if (!cached) showToast('Records synced, but could not be saved in this browser cache.', true);
    return true;
  } catch (error) {
    if (error.message.includes('Sign in')) {
      setScreen('loginScreen');
      return false;
    }
    showToast(error.message, true);
    return false;
  }
}

function preVoterlistStatus(record, voterRecordsByNin = null) {
  const status = String(record.status || '').toLowerCase();
  if (status === 'nin_updated') {
    const ninDigits = String(record.ninNumber || '').replace(/\D/g, '');
    const voterRecord = ninDigits
      ? voterRecordsByNin?.get(ninDigits)
        || state.records.find((candidate) => String(candidate.nin || '').replace(/\D/g, '') === ninDigits)
      : null;
    const qrLinkIsCurrent = voterRecord?.qrToken
      && record.qrRedirectUrl === verificationUrl(voterRecord);
    const isRegistered = String(record.VoterlistServerRegisteredStatus || '').toLowerCase() === 'done';
    return qrLinkIsCurrent && isRegistered ? 'nin_updated' : 'pending_nin';
  }
  if (status === 'pending_nin') return 'pending_nin';
  return 'other';
}

function voterRecordsByNin() {
  return new Map(state.records.map((record) => [
    String(record.nin || '').replace(/\D/g, ''),
    record,
  ]));
}

function preVoterlistDateCell(value, updatedDevice = '') {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    return `<div class="pre-voterlist-date-cell"><strong>—</strong><span>—</span></div>`;
  }
  const relative = daysSince(value);
  return `
    <div class="pre-voterlist-date-cell">
      <strong>${escapeHtml(date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }))}</strong>
      <span>${relative === '0 days ago' ? 'Today' : escapeHtml(relative)}</span>
      ${updatedDevice ? `<span>From ${escapeHtml(updatedDevice)}</span>` : ''}
    </div>`;
}

function matchesPreVoterlistDate(record, dateBs) {
  const dateValue = dateBs.trim();
  if (!dateValue || !/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return true;
  let dateAd;
  try {
    dateAd = convertDateValue(dateValue, 'bs');
  } catch (error) {
    console.error('Could not convert the pre-voterlist date filter:', error);
    return false;
  }
  if (!dateAd) return false;
  const createdAt = new Date(record.createdAt);
  return !Number.isNaN(createdAt.getTime()) && createdAt.toISOString().slice(0, 10) === dateAd;
}

function preVoterlistDobAd(record) {
  if (!record.dob || !getNepaliDateClass()) return '';
  try {
    return convertDateValue(record.dob, 'bs');
  } catch (error) {
    console.error('Could not convert a pre-voterlist date of birth for search:', error);
    return '';
  }
}

function visiblePreVoterlistRecords(recordsByNin) {
  const query = $('preVoterlistSearch').value.trim().toLocaleLowerCase();
  const dateBs = $('preVoterlistDateFilter').value;
  const records = state.preVoterlistRecords.filter((record) => {
    const status = preVoterlistStatus(record, recordsByNin);
    if (state.preVoterlistStatusFilter !== 'all' && status !== state.preVoterlistStatusFilter) return false;
    if (!matchesPreVoterlistDate(record, dateBs)) return false;
    if (!query) return true;
    const dobAd = preVoterlistDobAd(record);
    return [
      record.requestNumber,
      record.applicantNameEn,
      record.applicantNameNp,
      record.ninNumber,
      record.mobilePhone,
      record.dob,
      record.dobLoc,
      dobAd,
      record.citizenshipNo,
    ].some((value) => String(value || '').toLocaleLowerCase().includes(query));
  });
  const timestamp = (record) => {
    const value = new Date(record.createdAt).getTime();
    return Number.isNaN(value) ? 0 : value;
  };
  const sort = $('preVoterlistSort').value;
  return records.sort((left, right) => {
    if (sort === 'PENDING_NEWEST') {
      const statusOrder = Number(preVoterlistStatus(left, recordsByNin) !== 'pending_nin')
        - Number(preVoterlistStatus(right, recordsByNin) !== 'pending_nin');
      if (statusOrder) return statusOrder;
      return timestamp(right) - timestamp(left);
    }
    if (sort === 'NIN_UPDATED') {
      const statusOrder = Number(preVoterlistStatus(left, recordsByNin) !== 'nin_updated')
        - Number(preVoterlistStatus(right, recordsByNin) !== 'nin_updated');
      if (statusOrder) return statusOrder;
      return timestamp(right) - timestamp(left);
    }
    return sort === 'OLDEST'
      ? timestamp(left) - timestamp(right)
      : timestamp(right) - timestamp(left);
  });
}

function renderPreVoterlist() {
  const recordsByNin = voterRecordsByNin();
  const allCount = state.preVoterlistRecords.length;
  const pendingCount = state.preVoterlistRecords.filter((record) => preVoterlistStatus(record, recordsByNin) === 'pending_nin').length;
  const updatedCount = state.preVoterlistRecords.filter((record) => preVoterlistStatus(record, recordsByNin) === 'nin_updated').length;
  $('preVoterlistCount').textContent = String(pendingCount);
  $('preVoterlistStatusFilters').innerHTML = [
    { status: 'all', label: 'All', count: allCount },
    { status: 'pending_nin', label: 'Pending NIN', count: pendingCount },
    { status: 'nin_updated', label: 'NIN Updated', count: updatedCount },
  ].map(({ status, label, count }) => `
    <button class="pre-voterlist-filter${state.preVoterlistStatusFilter === status ? ' active' : ''}" type="button" data-status="${status}" aria-pressed="${state.preVoterlistStatusFilter === status}">
      ${label}<span class="pre-voterlist-filter-count">${count}</span>
    </button>
  `).join('');

  const records = visiblePreVoterlistRecords(recordsByNin);
  $('preVoterlistFilteredCount').textContent = String(records.length);
  $('preVoterlistBody').innerHTML = records.length
    ? records.map((record) => {
      const status = preVoterlistStatus(record);
      const isUpdated = status === 'nin_updated';
      const statusLabel = isUpdated ? 'NIN Updated' : status === 'pending_nin' ? 'Pending NIN' : 'Unknown status';
      const dob = record.dobLoc || record.dob || '—';
      return `
        <tr class="pre-voterlist-row-${isUpdated ? 'updated' : 'pending'}" data-record-id="${escapeHtml(record._id)}" tabindex="0" aria-label="Open details for ${escapeHtml(record.applicantNameEn || 'applicant')}">
          <td><code class="pre-voterlist-reference">${escapeHtml(record.requestNumber || '—')}</code></td>
          <td>
            <div class="pre-voterlist-applicant">
              <strong>${escapeHtml(record.applicantNameEn || '—')}</strong>
              <span>${escapeHtml(record.applicantNameNp || '')}</span>
            </div>
          </td>
          <td>
            <span class="pre-voterlist-status ${isUpdated ? 'updated' : 'pending'}">${statusLabel}</span>
            ${record.ninNumber ? `<span class="pre-voterlist-nin-value">${escapeHtml(formatNin(record.ninNumber) || record.ninNumber)}</span>` : ''}
          </td>
          <td>
            <div class="pre-voterlist-dob-mobile">
              <strong>${escapeHtml(dob)}</strong>
              <span>${escapeHtml(record.mobilePhone || '—')} · CC: ${escapeHtml(record.citizenshipNo || '—')}</span>
            </div>
          </td>
          <td>${preVoterlistDateCell(record.createdAt)}</td>
          <td>${preVoterlistDateCell(record.updatedAt, record.updatedDevice)}</td>
          <td class="pre-voterlist-note-cell">${escapeHtml(record.internalNote || '—')}</td>
          <td>
            <div class="pre-voterlist-actions">
              <button class="button subtle" type="button" data-pre-voterlist-action="note" data-record-id="${escapeHtml(record._id)}">${record.internalNote ? 'Edit note' : 'Set note'}</button>
              <button class="button pre-voterlist-nin-entry-action" type="button" data-pre-voterlist-action="entry" data-record-id="${escapeHtml(record._id)}">NIN Number Entry</button>
            </div>
          </td>
        </tr>`;
    }).join('')
    : `<tr><td class="empty-row" colspan="8">${state.preVoterlistRecords.length ? 'No pre-voterlist records match the current filters.' : 'No pre-voterlist records found.'}</td></tr>`;
}

async function loadPreVoterlist({ force = false } = {}) {
  if (!force && state.preVoterlistLoaded) {
    renderPreVoterlist();
    return true;
  }
  const button = $('syncPreVoterlistButton');
  button.disabled = true;
  button.classList.add('is-syncing');
  try {
    const { records } = await apiRequest('/api/pre-voterlist', { cache: 'no-store' });
    state.preVoterlistRecords = Array.isArray(records) ? records : [];
    state.preVoterlistLoaded = true;
    cachePreVoterlistOrNotify();
    renderPreVoterlist();
    return true;
  } catch (error) {
    if (error.message.includes('Sign in')) {
      setScreen('loginScreen');
      return false;
    }
    showToast(error.message, true);
    return false;
  } finally {
    button.disabled = false;
    button.classList.remove('is-syncing');
  }
}

function renderPreVoterlistHistory(updates = []) {
  if (!updates.length) return '<p class="muted small-text">No update history has been recorded for this pre-voterlist record yet.</p>';
  return [...updates].reverse().map((update, index) => `
    <article class="update-history-item">
      <header>
        <strong>${escapeHtml(update.action || `Update ${updates.length - index}`)}</strong>
        <time>${escapeHtml(formatDate(update.at))}</time>
      </header>
      <div class="update-history-changes">
        ${(update.changedFields || []).map((field) => `
          <div class="update-history-change">
            <span class="pre-voterlist-history-change">${escapeHtml(field)}</span>
          </div>
        `).join('')}
      </div>
    </article>
  `).join('');
}

function findPreVoterlistRecord(recordId) {
  return state.preVoterlistRecords.find((record) => record._id === recordId);
}

function openPreVoterlistNote(record) {
  const dialog = $('preVoterlistNoteDialog');
  dialog.dataset.recordId = record._id;
  $('preVoterlistNoteTitle').textContent = `Note for ${record.applicantNameEn || 'applicant'}`;
  $('preVoterlistNoteInput').value = record.internalNote || '';
  $('preVoterlistNoteMessage').textContent = '';
  $('savePreVoterlistNoteButton').disabled = false;
  dialog.showModal();
  $('preVoterlistNoteInput').focus();
}

async function savePreVoterlistNote(event) {
  event.preventDefault();
  const dialog = $('preVoterlistNoteDialog');
  const recordId = dialog.dataset.recordId;
  const record = findPreVoterlistRecord(recordId);
  const message = $('preVoterlistNoteMessage');
  const button = $('savePreVoterlistNoteButton');
  if (!record) {
    message.textContent = 'The Pre Voterlist record no longer exists. Sync and try again.';
    return;
  }

  button.disabled = true;
  message.textContent = '';
  const note = $('preVoterlistNoteInput').value.trim();
  try {
    const result = await apiRequest('/api/pre-voterlist', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'set-note', id: recordId, note }),
    });
    if (result.id !== recordId || typeof result.internalNote !== 'string') {
      throw new Error('The saved note response was invalid. Please sync and try again.');
    }
    state.preVoterlistRecords = state.preVoterlistRecords.map((item) => (
      item._id === recordId ? { ...item, internalNote: result.internalNote } : item
    ));
    cachePreVoterlistOrNotify();
    renderPreVoterlist();
    dialog.close();
    showToast(result.internalNote ? 'Private note saved.' : 'Private note cleared.');
  } catch (error) {
    message.textContent = error.message || 'Could not save the private note.';
  } finally {
    button.disabled = false;
  }
}

function openPreVoterlistDetails(record) {
  $('preVoterlistDetailsDialog').dataset.recordId = record._id;
  $('preVoterlistDetailsTitle').textContent = record.applicantNameEn || 'Applicant details';
  $('preVoterlistDetailsContent').innerHTML = `
    <div class="record-modal-grid">
      <div><span>Reference number</span><strong>${escapeHtml(record.requestNumber || '—')}</strong></div>
      <div><span>Applicant</span><strong>${escapeHtml(record.applicantNameEn || '—')}</strong></div>
      <div><span>Applicant (Nepali)</span><strong>${escapeHtml(record.applicantNameNp || '—')}</strong></div>
      <div><span>NID / NIN</span><strong>${escapeHtml(record.ninNumber || 'Pending NIN')}</strong></div>
      <div><span>Status</span><strong>${preVoterlistStatus(record) === 'nin_updated' ? 'NIN Updated' : 'Pending NIN'}</strong></div>
      <div><span>Date of birth (BS)</span><strong>${escapeHtml(record.dobLoc || record.dob || '—')}</strong></div>
      <div><span>Mobile number</span><strong>${escapeHtml(record.mobilePhone || '—')}</strong></div>
      <div><span>Citizenship number</span><strong>${escapeHtml(record.citizenshipNo || '—')}</strong></div>
      <div><span>Registered</span><strong>${escapeHtml(formatDate(record.createdAt))}</strong></div>
      <div><span>Last updated</span><strong>${escapeHtml(formatDate(record.updatedAt))}${record.updatedDevice ? ` · From ${escapeHtml(record.updatedDevice)}` : ''}</strong></div>
    </div>`;
  $('preVoterlistHistoryContent').innerHTML = renderPreVoterlistHistory(record.updates);
  $('preVoterlistDetailsDialog').showModal();
}

async function handleLogin(event) {
  event.preventDefault();
  const message = $('loginMessage');
  const button = $('loginForm').querySelector('button[type="submit"]');
  message.textContent = '';
  button.disabled = true;
  try {
    await apiRequest('/api/auth', {
      method: 'POST',
      body: JSON.stringify({ password: $('loginPassword').value }),
    });
    $('loginPassword').value = '';
    setScreen('appScreen');
    await syncWorkspaceSettings();
    loadCachedRecords();
    loadCachedPreVoterlist();
    await loadRecords({ force: true });
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function handleCreateRecord(event, entryType = 'standard') {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const isPreVoterlistEdit = Boolean(state.preVoterlistEditingId);
  const isEditing = Boolean(state.editingRecordId || isPreVoterlistEdit);
  if (entryType === 'old' && isEditing) {
    showToast('Finish or cancel the current record edit before adding an old entry.', true);
    return;
  }
  if (isEditing && $('updateConfirmText').value !== 'UPDATE') {
    showToast('Type UPDATE exactly before saving changes.', true);
    return;
  }
  const formData = new FormData(form);
  if (!validIsoDate(form.elements.dobAd.value) || !isValidBsDate(form.elements.dobBs.value)) {
    showToast('Enter a valid AD or BS date as YYYY-MM-DD. The other date is converted automatically.', true);
    return;
  }
  if (entryType === 'old' && !isValidBsDate(form.elements.registeredDate.value)) {
    showToast('Enter a valid registered date in BS as YYYY-MM-DD.', true);
    return;
  }
  const enteredNin = form.elements.nin.value.replace(/\D/g, '');
  const duplicateNin = state.records.find((record) => (
    record._id !== state.editingRecordId
      && String(record.nin || '').replace(/\D/g, '') === enteredNin
  ));
  if (duplicateNin) {
    showToast('This NID / NIN number is already registered.', true);
    return;
  }
  button.disabled = true;

  try {
    const payload = {
      ...Object.fromEntries(formData.entries()),
      nin: enteredNin,
      status: entryType === 'old' ? 'NOT ONLINE' : form.elements.status.value,
      ...(entryType === 'old'
        ? {
          entryType: 'old',
          registeredDate: convertDateValue(form.elements.registeredDate.value, 'bs'),
        }
        : {}),
    };
    const result = await apiRequest(isPreVoterlistEdit ? '/api/pre-voterlist' : '/api/records', {
      method: isEditing ? 'PUT' : 'POST',
      body: JSON.stringify(isPreVoterlistEdit
        ? {
          ...payload,
          id: state.preVoterlistEditingId,
          ...(state.editingRecordId ? { recordId: state.editingRecordId } : {}),
        }
        : isEditing
          ? { ...payload, recordId: state.editingRecordId, confirmText: $('updateConfirmText').value }
          : payload),
    });
    if (isEditing && !isPreVoterlistEdit && result.unchanged) {
      resetRecordForm();
      setTab('records');
      showToast('No changes were made to this record.');
      return;
    }
    if (isEditing) {
      const previousRecord = state.records.find((record) => record._id === result.record._id);
      const savedRecord = {
        ...result.record,
        uniqueSearchResponses: previousRecord?.uniqueSearchResponses || [],
      };
      state.records = result.recordCreated || !previousRecord
        ? [savedRecord, ...state.records.filter((record) => record._id !== savedRecord._id)]
        : state.records.map((record) => record._id === savedRecord._id ? savedRecord : record);
      if (isPreVoterlistEdit && result.preVoterlistRecord) {
        const hasSourceRecord = state.preVoterlistRecords.some((record) => record._id === result.preVoterlistRecord._id);
        state.preVoterlistRecords = hasSourceRecord
          ? state.preVoterlistRecords.map((record) => (
            record._id === result.preVoterlistRecord._id ? result.preVoterlistRecord : record
          ))
          : [result.preVoterlistRecord, ...state.preVoterlistRecords];
        cachePreVoterlistOrNotify();
      }
      resetRecordForm();
    } else {
      form.reset();
      if (entryType === 'standard') form.elements.status.value = 'NOT ONLINE';
      state.savedRecord = result.record;
      state.records = [result.record, ...state.records.filter((record) => record._id !== result.record._id)];
    }
    state.recordsLoaded = true;
    cacheRecordsOrNotify();
    renderRecords();
    if (isEditing) {
      if (isPreVoterlistEdit) renderPreVoterlist();
      showToast(isPreVoterlistEdit
        ? result.recordCreated
          ? 'Pre-voterlist record updated and voter record created.'
          : 'Pre-voterlist record and voter record updated.'
        : 'Voter record updated.');
      setTab('records');
      openRecordDetails(result.record);
    } else {
      $('savedRecordTitle').textContent = `${result.record.fullName} saved`;
      $('savedRecordDialog').showModal();
      $(entryType === 'old' ? 'cancelSavedRecordButton' : 'printSavedRecordButton').focus();
    }
  } catch (error) {
    showToast(error.message, true);
  } finally {
    button.disabled = entryType === 'standard' && (state.editingRecordId || state.preVoterlistEditingId)
      ? $('updateConfirmText').value !== 'UPDATE'
      : false;
  }
}

async function checkStatus(details) {
  return apiRequest('/api/check-status', {
    method: 'POST',
    body: JSON.stringify(details),
  });
}

const RETRY_DELAY_MS = 500;

function isRetryableStatusCheckError(error) {
  return error.status === undefined || error.status >= 500;
}

function isVoterServerUnavailableResponse(result) {
  return result.retryable === true
    || NID_SERVER_UNAVAILABLE_PATTERN.test(batchResponseMessage(result.response));
}

async function checkStatusWithRetries(
  details,
  onRetry = () => {},
  shouldStop = () => false,
  maxRetries = state.workspaceSettings.automaticStatusRetries,
  retryDelayMs = RETRY_DELAY_MS,
) {
  let lastResult;
  let lastRetryReason = 'request failed';
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const result = await checkStatus(details);
      lastResult = result;
      const hasResponseMessage = Boolean(batchResponseMessage(result.response));
      const unavailableResponse = isVoterServerUnavailableResponse(result);
      if (shouldStop()) {
        return { ...result, cancelled: true, noResponse: !hasResponseMessage || unavailableResponse };
      }
      const shouldRetry = unavailableResponse || !hasResponseMessage;
      if (!shouldRetry || attempt === maxRetries) {
        return { ...result, noResponse: !hasResponseMessage || unavailableResponse };
      }
      lastRetryReason = 'no response';
    } catch (error) {
      if (shouldStop()) {
        const stoppedError = new Error('Status check stopped for refresh.');
        stoppedError.code = 'STATUS_CHECK_STOPPED';
        throw stoppedError;
      }
      if (!isRetryableStatusCheckError(error) || attempt === maxRetries) {
        throw error;
      }
      lastRetryReason = 'request failed';
    }

    const retryNumber = attempt + 1;
    onRetry(retryNumber, lastRetryReason);
    await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    if (shouldStop()) {
      if (lastResult) {
        const noResponse = !batchResponseMessage(lastResult.response)
          || isVoterServerUnavailableResponse(lastResult);
        return { ...lastResult, cancelled: true, noResponse };
      }
      const stoppedError = new Error('Status check stopped for refresh.');
      stoppedError.code = 'STATUS_CHECK_STOPPED';
      throw stoppedError;
    }
  }
  throw new Error('Status check retry limit was reached unexpectedly.');
}

let nextSingleNinDispatchAt = 0;
let singleNinDispatchChain = Promise.resolve();

function acquireSingleNinDispatchSlot(shouldStop) {
  const slot = singleNinDispatchChain.then(async () => {
    while (!shouldStop()) {
      const wait = nextSingleNinDispatchAt - Date.now();
      if (wait <= 0) {
        nextSingleNinDispatchAt = Date.now() + NIN_REQUEST_INTERVAL_MS;
        return true;
      }
      await waitMs(Math.min(wait, 100));
    }
    return false;
  });
  singleNinDispatchChain = slot.catch(() => {});
  return slot;
}

function pushSingleNinBackoff(delayMs) {
  const target = Date.now() + Math.max(NIN_REQUEST_INTERVAL_MS, delayMs);
  if (target > nextSingleNinDispatchAt) nextSingleNinDispatchAt = target;
}

function checkNinRecordStatus(record, button, { openImmediately = false, forceRun = false } = {}) {
  if (state.refreshingRecords) return Promise.resolve();
  const activeCheck = state.activeNinStatusChecks.get(record._id);
  if (activeCheck) {
    renderIndividualNinCheckResults();
    return activeCheck;
  }
  const existingResult = state.individualNinCheckResults.find((item) => item.record?._id === record._id);
  if (!forceRun && existingResult && !existingResult.pending && !existingResult.needsCaptcha) {
    renderIndividualNinCheckResults();
    return Promise.resolve(existingResult);
  }

  if (!state.activeNinStatusChecks.size) {
    if (!state.individualNinCheckOpenTimer && !$('ninStatusCheckResponseDialog').open) {
      state.individualNinCheckResults = [];
    }
    state.stopNinSingleCheckRequested = false;
  }
  window.clearTimeout(state.individualNinCheckOpenTimer);
  state.individualNinCheckOpenTimer = null;
  state.individualNinCheckResults = state.individualNinCheckResults
    .filter((item) => item.record?._id !== record._id);

  if (!state.ninCaptchaCode) {
    state.individualNinCheckResults.push({
      record,
      pending: false,
      needsCaptcha: true,
      message: 'Enter the captcha above to check NIN online status.',
    });
    renderIndividualNinCheckResults();
    renderRecords();
    return Promise.resolve({ needsCaptcha: true });
  }

  state.individualNinCheckResults.push({ record, pending: true });
  if (openImmediately || $('ninStatusCheckResponseDialog').open) renderIndividualNinCheckResults();

  const captchaCode = state.ninCaptchaCode;
  const captchaCookies = state.ninCaptchaCookies;
  let trackedPromise;
  trackedPromise = runSingleNinRecordCheck(record, button, captchaCode, captchaCookies)
    .then((result) => {
      state.individualNinCheckResults = state.individualNinCheckResults
        .filter((item) => item.record?._id !== record._id);
      if (result && !result.cancelled && !state.refreshingRecords) {
        state.individualNinCheckResults.push(result);
        if (result.needsCaptcha) {
          saveNinCaptcha('', '');
          renderIndividualNinCheckResults();
        }
      }
      if ($('ninStatusCheckResponseDialog').open && !state.refreshingRecords) {
        renderIndividualNinCheckResults();
      }
      return result;
    })
    .finally(() => {
      if (state.activeNinStatusChecks.get(record._id) === trackedPromise) {
        state.activeNinStatusChecks.delete(record._id);
        updateNinSingleCheckPromise();
      }
      if ($('ninStatusCheckResponseDialog').open && !state.refreshingRecords) {
        renderIndividualNinCheckResults();
      }
      if (!state.refreshingRecords) renderRecords();
      if (!state.activeNinStatusChecks.size) scheduleIndividualNinCheckResults();
    });

  state.activeNinStatusChecks.set(record._id, trackedPromise);
  updateNinSingleCheckPromise();
  if (openImmediately || $('ninStatusCheckResponseDialog').open) renderIndividualNinCheckResults();
  renderRecords();
  return trackedPromise;
}

async function runSingleNinRecordCheck(record, button, captchaCode, captchaCookies) {
  if (button) {
    button.disabled = true;
    button.classList.add('is-checking');
    button.setAttribute('aria-busy', 'true');
    button.querySelector('span').textContent = 'Checking…';
  }
  try {
    const result = await checkNinWithRetries(
      {
        nin: record.nin,
        captchaCode,
        captchaCookies,
      },
      (retryNumber, reason, isRateLimit) => {
        const entry = state.individualNinCheckResults.find((item) => item.record?._id === record._id);
        const msg = isRateLimit
          ? `Rate limited (1 req/sec). Retrying (${retryNumber}/${state.workspaceSettings.automaticStatusRetries})…`
          : `${reason} Retrying (${retryNumber}/${state.workspaceSettings.automaticStatusRetries})…`;
        if (entry) {
          entry.progressMessage = msg;
          if ($('ninStatusCheckResponseDialog').open) renderIndividualNinCheckResults();
        }
        showToast(msg);
      },
      () => state.stopNinSingleCheckRequested,
      acquireSingleNinDispatchSlot,
      pushSingleNinBackoff,
    );
    if (state.stopNinSingleCheckRequested) return { cancelled: true };

    const updatedRecord = {
      ...result.record,
      createdAt: record.createdAt,
      statusCheckCount: result.requestCount ?? (record.statusCheckCount || 0) + 1,
      uniqueSearchResponses: cacheableSearchResponses(result.responses || []),
    };
    state.records = state.records.map((item) => item._id === updatedRecord._id ? updatedRecord : item);
    state.recordsLoaded = true;
    cacheRecordsOrNotify();
    if (!$('recordDetailsDialog').classList.contains('hidden')
      && $('recordDetailsDialog').open
      && $('recordDetailsDialog').dataset.recordId === updatedRecord._id) {
      $('recordResponsesContent').innerHTML = renderUniqueResponses(updatedRecord.uniqueSearchResponses);
    }
    renderRecords();
    return {
      record: updatedRecord,
      classification: result.classification,
      retryable: Boolean(result.retryable),
      message: result.message || '',
      messageLoc: result.messageLoc || '',
      previousStatus: result.previousStatus || recordStatus(updatedRecord),
      statusAutoUpdated: Boolean(result.statusAutoUpdated),
      response: result.response,
      error: '',
    };
  } catch (error) {
    if (state.stopNinSingleCheckRequested || error?.code === 'NIN_CHECK_STOPPED') {
      return { cancelled: true };
    }
    if (error?.response?.captchaInvalid) {
      return {
        record,
        pending: false,
        needsCaptcha: true,
        classification: 'CAPTCHA_INVALID',
        message: error.message || 'Captcha Validation Failed.',
      };
    }
    showToast(error.message, true);
    return {
      record,
      classification: 'ERROR',
      message: error.message || 'Unable to check NIN portal status right now.',
      error: error.message,
    };
  } finally {
    if (button) {
      button.disabled = false;
      button.classList.remove('is-checking');
      button.removeAttribute('aria-busy');
    }
  }
}

function checkRecordStatus(record, button, openImmediately = false) {
  if (state.checkingAll) {
    showToast('Wait for Check All to finish before checking an individual record.', true);
    return Promise.resolve();
  }
  if (state.refreshingRecords) return Promise.resolve();
  const activeCheck = state.activeStatusChecks.get(record._id);
  if (activeCheck) {
    renderIndividualCheckResults();
    return activeCheck;
  }
  const existingResult = state.individualCheckResults.find((item) => item.record?._id === record._id);
  if (existingResult && !existingResult.pending) {
    renderIndividualCheckResults();
    return Promise.resolve(existingResult);
  }

  if (!state.activeStatusChecks.size) {
    if (!state.individualCheckOpenTimer && !$('statusCheckResponseDialog').open) {
      state.individualCheckResults = [];
    }
    state.stopStatusCheckRequested = false;
  }
  window.clearTimeout(state.individualCheckOpenTimer);
  state.individualCheckOpenTimer = null;
  state.individualCheckResults = state.individualCheckResults
    .filter((item) => item.record?._id !== record._id);
  state.individualCheckResults.push({ record, pending: true });
  if (openImmediately || $('statusCheckResponseDialog').open) renderIndividualCheckResults();

  let trackedPromise;
  trackedPromise = runRecordStatusCheck(record, button)
    .then((result) => {
      if (result && !result.cancelled && !state.refreshingRecords) {
        state.individualCheckResults = state.individualCheckResults
          .filter((item) => item.record?._id !== record._id);
        state.individualCheckResults.push(result);
      } else {
        state.individualCheckResults = state.individualCheckResults
          .filter((item) => item.record?._id !== record._id);
      }
      if ($('statusCheckResponseDialog').open && !state.refreshingRecords) {
        renderIndividualCheckResults();
      }
      return result;
    })
    .finally(() => {
      if (state.activeStatusChecks.get(record._id) === trackedPromise) {
        state.activeStatusChecks.delete(record._id);
        updateStatusCheckPromise();
      }
      if ($('statusCheckResponseDialog').open && !state.refreshingRecords) {
        renderIndividualCheckResults();
      }
      if (!state.refreshingRecords) renderRecords();
      if (!state.activeStatusChecks.size) scheduleIndividualCheckResults();
    });
  state.activeStatusChecks.set(record._id, trackedPromise);
  updateStatusCheckPromise();
  if (openImmediately || $('statusCheckResponseDialog').open) renderIndividualCheckResults();
  renderRecords();
  return trackedPromise;
}

async function runRecordStatusCheck(record, button) {
  if (button) {
    button.disabled = true;
    button.classList.add('is-checking');
    button.setAttribute('aria-busy', 'true');
    button.querySelector('span').textContent = 'Checking…';
  }
  try {
    const result = await checkStatusWithRetries({
      nin: record.nin,
      dobAd: record.dobAd,
      firstname: record.fullName.trim().split(/\s+/)[0],
    }, (retryNumber, reason) => {
      const retryMessage = reason === 'no response'
        ? 'No response received from voterlist server'
        : 'Voterlist server is unavailable';
      showToast(`${retryMessage}. Retrying (${retryNumber}/${state.workspaceSettings.automaticStatusRetries})…`);
    }, () => state.stopStatusCheckRequested);
    if (result.cancelled || state.stopStatusCheckRequested) return { cancelled: true };
    const updatedRecord = {
      ...result.record,
      createdAt: record.createdAt,
      statusCheckCount: result.requestCount ?? (record.statusCheckCount || 0) + 1,
      uniqueSearchResponses: cacheableSearchResponses(result.responses || []),
    };
    state.records = state.records.map((item) => item._id === updatedRecord._id ? updatedRecord : item);
    state.recordsLoaded = true;
    cacheRecordsOrNotify();
    if ($('recordDetailsDialog').open
      && $('recordDetailsDialog').dataset.recordId === updatedRecord._id) {
      $('recordResponsesContent').innerHTML = renderUniqueResponses(updatedRecord.uniqueSearchResponses);
    }
    renderRecords();
    return {
      record: updatedRecord,
      response: result.response,
      error: '',
      canRetry: result.noResponse || result.retryable || isVoterServerUnavailableResponse(result),
    };
  } catch (error) {
    if (state.stopStatusCheckRequested || error.code === 'STATUS_CHECK_STOPPED') return { cancelled: true };
    showToast(error.message, true);
    return {
      record,
      response: error.response,
      error: error.message,
      canRetry: isRetryableStatusCheckError(error),
    };
  } finally {
    if (button) {
      button.disabled = false;
      button.classList.remove('is-checking');
      button.removeAttribute('aria-busy');
      button.querySelector('span').textContent = 'Check';
    }
  }
}

function batchResponseKey(response) {
  return batchResponseMessage(response) || 'No response message returned.';
}

function batchResponseMessage(value, depth = 0) {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object' || depth > 6) return '';
  for (const key of ['message', 'error', 'detail', 'description']) {
    const message = value[key];
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  for (const entry of Object.values(value)) {
    if (Array.isArray(entry)) {
      for (const item of entry) {
        const message = batchResponseMessage(item, depth + 1);
        if (message) return message;
      }
    } else if (entry && typeof entry === 'object') {
      const message = batchResponseMessage(entry, depth + 1);
      if (message) return message;
    }
  }
  return '';
}

function batchResponseTone(response) {
  const text = JSON.stringify(response ?? '').toLocaleLowerCase();
  if (NID_SERVER_UNAVAILABLE_PATTERN.test(text) || /nid server did not respond/.test(text)) {
    return 'server-unavailable';
  }
  if (/nin activated.{0,30}portrait received successfully|portrait received successfully/.test(text)) {
    return 'portrait';
  }
  if (/निवेदन स्वीकृत|मतदाता\s*(?:परिचयपत्र\s*)?(?:नं|नम्बर|नंबर)|voter.?list.{0,20}(?:no|number)/u.test(text)) {
    return 'approved';
  }
  if (NO_RECORD_FOUND_PATTERN.test(text)) {
    return 'not-found';
  }
  return 'default';
}

function isRetryableBatchResult(result) {
  return recordStatus(result.record) !== 'DONE'
    || isInProgressRecord(result.record)
    || batchResponseTone(result.response) === 'server-unavailable';
}

function batchResponseGroups() {
  const groups = new Map();
  for (const result of state.batchResults) {
    const key = batchResponseKey(result.response);
    if (!groups.has(key)) {
      groups.set(key, { key, response: result.response, records: [] });
    }
    groups.get(key).records.push(result);
  }
  return [...groups.values()];
}

function batchDisplayGroups() {
  return [
    { key: ALL_BATCH_GROUP_KEY, response: null, records: state.batchResults },
    ...batchResponseGroups(),
  ];
}

function replaceBatchResultsContent(container, html) {
  const previousScroller = container.querySelector('.batch-table-scroll');
  const scrollTop = previousScroller?.scrollTop || 0;
  const scrollLeft = previousScroller?.scrollLeft || 0;
  container.innerHTML = html;
  const nextScroller = container.querySelector('.batch-table-scroll');
  if (nextScroller) {
    nextScroller.scrollTop = scrollTop;
    nextScroller.scrollLeft = scrollLeft;
  }
}

function renderBatchRecordRow(result) {
  const isChecking = Boolean(result.checking);
  const isQueued = state.batchQueuedIds.has(result.record._id);
  const isBusy = isChecking || isQueued;
  const canRetry = isRetryableBatchResult(result) || isBusy;
  return `
    <tr data-record-id="${escapeHtml(result.record._id)}" class="batch-record-row response-tone-${batchResponseTone(result.response)} status-row-${recordStatus(result.record).toLowerCase().replace(/\s+/g, '-')}${isInProgressRecord(result.record) ? ' status-row-in-progress' : ''}">
      <td><strong>${escapeHtml(result.record.fullName)}</strong></td>
      <td>${escapeHtml(result.record.nin)}</td>
      <td><p class="batch-row-response">${escapeHtml(batchResponseMessage(result.response ?? { message: result.error || 'Awaiting first check' }) || 'No response message returned.')}</p></td>
      <td>
        <div class="batch-status-cell">
          ${statusPill(recordStatus(result.record))}
          ${canRetry
            ? `<button class="button subtle tiny batch-row-retry" type="button" data-batch-retry-row="${escapeHtml(result.record._id)}" ${isBusy ? 'disabled' : ''}>${isChecking ? 'Checking…' : isQueued ? 'Queued…' : 'Retry'}</button>`
            : ''}
        </div>
      </td>
    </tr>`;
}

function renderBatchResults(updatedRecordId = '') {
  const container = $('batchResults');
  if (!state.batchResults.length) {
    container.classList.remove('hidden');
    replaceBatchResultsContent(container, `
      <div class="batch-empty-state">
        <span aria-hidden="true">✓</span>
        <div><strong>All caught up</strong><p>There are no unfinished or in-progress records to check.</p></div>
      </div>`);
    state.activeBatchResponseKey = '';
    return;
  }

  container.classList.remove('hidden');
  const groups = batchDisplayGroups();
  if (!groups.some((group) => group.key === state.activeBatchResponseKey)) {
    state.activeBatchResponseKey = ALL_BATCH_GROUP_KEY;
  }
  const activeGroup = groups.find((group) => group.key === state.activeBatchResponseKey) || groups[0];
  const retryable = activeGroup.records.filter(isRetryableBatchResult);

  if (updatedRecordId) {
    const result = activeGroup.records.find((item) => item.record._id === updatedRecordId);
    const row = Array.from(container.querySelectorAll('.batch-table tbody tr'))
      .find((item) => item.dataset.recordId === updatedRecordId);
    if (result && row) {
      row.outerHTML = renderBatchRecordRow(result);
      const retryButton = container.querySelector('[data-retry-response-group]');
      if (retryButton) {
        retryButton.textContent = state.checkingAll
          ? 'Checking…'
          : activeGroup.key === ALL_BATCH_GROUP_KEY
            ? `Retry all incomplete (${state.batchResults.filter(isRetryableBatchResult).length})`
            : `Retry this group (${retryable.length})`;
        retryButton.disabled = state.checkingAll || !retryable.length;
      }
      const updatedRow = Array.from(container.querySelectorAll('.batch-table tbody tr'))
        .find((item) => item.dataset.recordId === updatedRecordId);
      updatedRow?.querySelector('[data-batch-retry-row]')?.addEventListener('click', (event) => {
        const recordId = event.currentTarget.dataset.batchRetryRow;
        const entry = state.batchResults.find((item) => item.record._id === recordId);
        if (entry) queueBatchRetries([entry.record]);
      });
      return;
    }
  }

  replaceBatchResultsContent(container, `
    <div class="batch-group-toolbar">
      <div class="batch-response-tabs" role="tablist" aria-label="All records and unique server responses">
        ${groups.map((group, index) => {
          if (group.key === ALL_BATCH_GROUP_KEY) {
            const allRetryableCount = group.records.filter(isRetryableBatchResult).length;
            return `<button class="batch-response-tab ${group.key === activeGroup.key ? 'active' : ''}" type="button" role="tab" aria-selected="${group.key === activeGroup.key}" data-response-group-index="${index}">
              <span>All records</span><small>${group.records.length} ${group.records.length === 1 ? 'record' : 'records'} · ${allRetryableCount} to retry</small>
            </button>`;
          }
          const label = batchResponseMessage(group.response);
          const responseLabel = label
            ? label.length > 42 ? `${label.slice(0, 39)}…` : label
            : 'No response message returned.';
          const tabLabel = `Response ${index} · ${responseLabel}`;
          const groupRetryableCount = group.records.filter(isRetryableBatchResult).length;
          return `<button class="batch-response-tab response-tone-${batchResponseTone(group.response)} ${group.key === activeGroup.key ? 'active' : ''}" type="button" role="tab" aria-selected="${group.key === activeGroup.key}" data-response-group-index="${index}" title="${escapeHtml(label || tabLabel)}">
            <span>${escapeHtml(tabLabel)}</span><small>${group.records.length} ${group.records.length === 1 ? 'record' : 'records'} · ${groupRetryableCount} to retry</small>
          </button>`;
        }).join('')}
      </div>
      <button class="button primary batch-group-retry" type="button" data-retry-response-group="${groups.indexOf(activeGroup)}" ${state.checkingAll || !retryable.length ? 'disabled' : ''}>
        ${state.checkingAll ? 'Checking…' : activeGroup.key === ALL_BATCH_GROUP_KEY ? `Retry all incomplete (${retryable.length})` : `Retry this group (${retryable.length})`}
      </button>
    </div>
    <div class="batch-table-scroll" role="tabpanel">
      <table class="batch-table">
        <thead><tr><th>Name</th><th>NIN</th><th>Server response</th><th>Status</th></tr></thead>
        <tbody>
          ${activeGroup.records.map(renderBatchRecordRow).join('')}
        </tbody>
      </table>
    </div>`);

  container.querySelectorAll('[data-response-group-index]').forEach((button) => {
    button.addEventListener('click', () => {
      const group = batchDisplayGroups()[Number(button.dataset.responseGroupIndex)];
      if (!group) return;
      state.activeBatchResponseKey = group.key;
      const scroller = container.querySelector('.batch-table-scroll');
      if (scroller) {
        scroller.scrollTop = 0;
        scroller.scrollLeft = 0;
      }
      renderBatchResults();
    });
  });
  container.querySelector('[data-retry-response-group]')?.addEventListener('click', () => {
    const group = batchDisplayGroups()[Number(container.querySelector('[data-retry-response-group]').dataset.retryResponseGroup)];
    if (!group) return;
    const records = group.records
      .filter(isRetryableBatchResult)
      .map((item) => item.record);
    queueBatchRetries(records);
  });
  container.querySelectorAll('[data-batch-retry-row]').forEach((button) => {
    button.addEventListener('click', () => {
      const recordId = button.dataset.batchRetryRow;
      const entry = state.batchResults.find((item) => item.record._id === recordId);
      if (entry) queueBatchRetries([entry.record]);
    });
  });
}

function queueBatchRetries(records) {
  const eligible = records.filter((record) => {
    const entry = state.batchResults.find((item) => item.record._id === record._id);
    return record && !entry?.checking && !state.batchQueuedIds.has(record._id);
  });
  if (!eligible.length) return;
  if (state.checkingAll && typeof state.batchPumpWorkers === 'function') {
    state.batchPumpWorkers(eligible);
    return;
  }
  void runBatchChecks(eligible);
}

function updateCheckAllDialog(records = checkEligibleRecords(), title = 'Check incomplete records') {
  state.activeBatchResponseKey = ALL_BATCH_GROUP_KEY;
  state.batchRequestsInFlight = 0;
  state.batchRequestsSent = 0;
  state.batchResponsesCollected = 0;
  state.batchSuccessfulResponses = 0;
  state.batchRetryResponses = 0;
  state.batchResults = records.map((record) => ({
    record,
    response: { message: 'Waiting to be checked.' },
    error: '',
    checking: false,
  }));
  $('checkAllTitle').classList.toggle('hidden', records.length === 0);
  $('checkAllTitle').textContent = title;
  $('checkAllProgress').max = records.length || 1;
  $('checkAllProgress').value = 0;
  $('checkAllProgress').classList.add('hidden');
  $('checkAllProgressText').textContent = '';
  updateCheckAllLiveStats();
  $('stopCheckAllButton').classList.add('hidden');
  $('stopCheckAllButton').disabled = false;
  $('cancelCheckAllButton').textContent = 'Close';
  renderBatchResults();
}

function updateCheckAllLiveStats() {
  $('checkAllRequestsInFlight').textContent = String(state.batchRequestsInFlight);
  $('checkAllResponsesCollected').textContent = String(state.batchResponsesCollected);
  $('checkAllSuccessfulResponses').textContent = String(state.batchSuccessfulResponses);
  $('checkAllRetryResponses').textContent = String(state.batchRetryResponses);
  $('checkAllTotalRequestsSent').textContent = String(state.batchRequestsSent);
  $('checkAllTotalResponsesReceived').textContent = String(state.batchResponsesCollected);
}

async function checkStatusBatchStream(records, { parallelCount = 8, signal, onResult }) {
  const response = await fetch('/api/check-status', {
    method: 'POST',
    credentials: 'same-origin',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      parallelCount,
      records: records.map((record) => ({
        recordId: record._id,
        nin: record.nin,
        dobAd: record.dobAd,
        firstname: record.fullName.trim().split(/\s+/)[0],
      })),
    }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error || `Request failed (${response.status}).`);
    error.status = response.status;
    error.response = data;
    throw error;
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    const text = await response.text();
    for (const line of text.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      onResult(JSON.parse(trimmed));
    }
    return;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIdx = buffer.indexOf('\n');
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx).trim();
      buffer = buffer.slice(newlineIdx + 1);
      if (line) onResult(JSON.parse(line));
      newlineIdx = buffer.indexOf('\n');
    }
  }
  const tail = buffer.trim();
  if (tail) onResult(JSON.parse(tail));
}

async function runBatchChecks(records) {
  if (!records.length || state.checkingAll) return;
  state.checkingAll = true;
  state.batchDialogReopenAvailable = false;
  state.stopBatchRequested = false;
  state.batchActiveQueue = [];
  state.batchQueuedIds = new Set();
  state.batchRequestsInFlight = 0;
  state.batchRequestsSent = 0;
  state.batchResponsesCollected = 0;
  state.batchSuccessfulResponses = 0;
  state.batchRetryResponses = 0;

  $('checkAllButton').disabled = false;
  $('checkAllButton').classList.add('is-checking');
  $('checkAllButton').classList.remove('is-backgrounded');
  $('checkAllButton').setAttribute('aria-label', 'Status checks are running; click to view progress');
  $('checkAllButton').title = 'Status checks are running';
  $('checkAllButton').setAttribute('aria-busy', 'true');
  $('checkAllProgress').max = records.length;
  $('checkAllProgress').value = 0;
  $('checkAllProgress').classList.remove('hidden');
  $('checkAllProgressText').textContent = `Sending all ${records.length} at once…`;
  $('checkAllTitle').classList.add('hidden');
  $('stopCheckAllButton').classList.remove('hidden');
  $('stopCheckAllButton').disabled = false;
  $('cancelCheckAllButton').textContent = 'Close';
  $('cancelCheckAllButton').disabled = false;
  $('checkAllDialog').querySelector('.dialog-close').disabled = false;

  const parallelRequestsPerRecord = state.workspaceSettings.checkAllParallelCount;
  const maxRetryWaves = Math.max(20, state.workspaceSettings.automaticStatusRetries || 20);
  const completedRecordIds = new Set();
  const permanentlyFailedIds = new Set();
  let waveNumber = 0;
  let currentWaveRecords = [...records];
  let waveTotal = currentWaveRecords.length;
  let waveDone = 0;
  const abortController = new AbortController();

  const updateBatchProgress = () => {
    updateCheckAllLiveStats();
    const label = waveNumber === 0
      ? `All ${waveTotal} sent at once (${parallelRequestsPerRecord}× parallel)`
      : `Retry wave ${waveNumber}/${maxRetryWaves} (${waveTotal} sent at once)`;
    $('checkAllProgress').max = waveTotal || 1;
    $('checkAllProgress').value = Math.min(waveDone, waveTotal || 1);
    $('checkAllProgressText').textContent = `${label} · ${waveDone} of ${waveTotal} responded · ${completedRecordIds.size} succeeded`;
  };

  state.batchPumpWorkers = (extraRecords) => {
    for (const extra of extraRecords) {
      const entry = state.batchResults.find((item) => item.record._id === extra._id);
      if (entry) {
        entry.response = { message: 'Queued for next retry wave…' };
        entry.error = '';
      }
      state.batchQueuedIds.add(extra._id);
      state.batchActiveQueue.push(extra);
    }
    renderBatchResults();
  };

  while (currentWaveRecords.length > 0 && !state.stopBatchRequested) {
    waveTotal = currentWaveRecords.length;
    waveDone = 0;
    const waveRecordsById = new Map(currentWaveRecords.map((rec) => [rec._id, rec]));
    const respondedIds = new Set();
    const nextWaveMap = new Map();

    for (const record of currentWaveRecords) {
      const resultEntry = state.batchResults.find((item) => item.record._id === record._id);
      if (resultEntry) {
        resultEntry.checking = true;
        resultEntry.response = {
          message: waveNumber === 0
            ? `Checking voterlist server (${parallelRequestsPerRecord} parallel)…`
            : `Retrying wave ${waveNumber}/${maxRetryWaves} (${parallelRequestsPerRecord} parallel)…`,
        };
        resultEntry.error = '';
      }
    }
    state.batchRequestsInFlight += currentWaveRecords.length * parallelRequestsPerRecord;
    state.batchRequestsSent += currentWaveRecords.length * parallelRequestsPerRecord;
    updateBatchProgress();
    renderBatchResults();

    const handleStreamItem = (item) => {
      const record = waveRecordsById.get(item.recordId);
      if (!record || respondedIds.has(record._id)) return;
      respondedIds.add(record._id);
      waveDone += 1;
      state.batchRequestsInFlight = Math.max(0, state.batchRequestsInFlight - parallelRequestsPerRecord);
      state.batchResponsesCollected += 1;
      if (waveNumber > 0) state.batchRetryResponses += 1;
      const resultEntry = state.batchResults.find((entry) => entry.record._id === record._id);
      if (resultEntry) resultEntry.checking = false;

      if (item.error) {
        if (resultEntry) {
          resultEntry.response = { error: item.error };
          resultEntry.error = item.error;
        }
        if (item.retryable !== false && waveNumber < maxRetryWaves && !state.stopBatchRequested) {
          nextWaveMap.set(record._id, record);
        } else {
          permanentlyFailedIds.add(record._id);
        }
      } else {
        const updatedRecord = {
          ...item.record,
          createdAt: record.createdAt,
          statusCheckCount: item.requestCount ?? (record.statusCheckCount || 0) + 1,
          uniqueSearchResponses: cacheableSearchResponses(item.responses || []),
        };
        state.records = state.records.map((rec) => rec._id === updatedRecord._id ? updatedRecord : rec);
        state.recordsLoaded = true;
        if (resultEntry) {
          resultEntry.record = updatedRecord;
          resultEntry.response = item.response ?? { message: item.record.lastCheckMessage };
        }
        const hasMessage = Boolean(batchResponseMessage(item.response));
        const unavailable = Boolean(item.retryable || isVoterServerUnavailableResponse(item));
        if ((unavailable || !hasMessage) && waveNumber < maxRetryWaves && !state.stopBatchRequested) {
          nextWaveMap.set(record._id, updatedRecord);
        } else if (unavailable || !hasMessage) {
          permanentlyFailedIds.add(record._id);
        } else {
          state.batchSuccessfulResponses += 1;
          completedRecordIds.add(record._id);
          permanentlyFailedIds.delete(record._id);
        }
      }
      updateBatchProgress();
      renderBatchResults(record._id);
    };

    try {
      await checkStatusBatchStream(currentWaveRecords, {
        parallelCount: parallelRequestsPerRecord,
        signal: abortController.signal,
        onResult: handleStreamItem,
      });
    } catch (error) {
      if (!(state.stopBatchRequested && error.name === 'AbortError')) {
        console.error('Batch check stream error:', error);
        for (const record of currentWaveRecords) {
          if (respondedIds.has(record._id)) continue;
          const resultEntry = state.batchResults.find((entry) => entry.record._id === record._id);
          if (resultEntry) {
            resultEntry.checking = false;
            resultEntry.response = { error: error.message };
            resultEntry.error = error.message;
          }
          if (isRetryableStatusCheckError(error) && waveNumber < maxRetryWaves && !state.stopBatchRequested) {
            nextWaveMap.set(record._id, record);
          } else {
            permanentlyFailedIds.add(record._id);
          }
        }
      }
    }

    for (const record of currentWaveRecords) {
      if (!respondedIds.has(record._id)) {
        state.batchRequestsInFlight = Math.max(0, state.batchRequestsInFlight - parallelRequestsPerRecord);
        const resultEntry = state.batchResults.find((entry) => entry.record._id === record._id);
        if (resultEntry) resultEntry.checking = false;
        if (!state.stopBatchRequested && waveNumber < maxRetryWaves && !permanentlyFailedIds.has(record._id)) {
          nextWaveMap.set(record._id, record);
        }
      }
    }
    updateCheckAllLiveStats();

    if (state.batchActiveQueue.length > 0 && !state.stopBatchRequested) {
      for (const extra of state.batchActiveQueue) {
        nextWaveMap.set(extra._id, extra);
      }
      state.batchActiveQueue = [];
      state.batchQueuedIds.clear();
    }

    cacheRecordsOrNotify();
    if (!$('checkAllDialog').open) renderRecords();

    if (state.stopBatchRequested || nextWaveMap.size === 0 || waveNumber >= maxRetryWaves) {
      break;
    }

    waveNumber += 1;
    currentWaveRecords = [...nextWaveMap.values()];
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const checked = completedRecordIds.size;
  const failed = permanentlyFailedIds.size;
  const remaining = Math.max(0, records.length - checked - failed);

  state.checkingAll = false;
  state.batchActiveQueue = [];
  state.batchQueuedIds.clear();
  state.batchPumpWorkers = null;
  $('stopCheckAllButton').classList.add('hidden');
  $('stopCheckAllButton').disabled = false;
  $('checkAllProgressText').textContent = `Finished: ${checked} checked, ${failed} failed.`;
  $('cancelCheckAllButton').disabled = false;
  $('cancelCheckAllButton').textContent = 'Close';
  $('checkAllDialog').querySelector('.dialog-close').disabled = false;
  $('checkAllButton').disabled = false;
  $('checkAllButton').classList.remove('is-checking');
  $('checkAllButton').classList.remove('is-backgrounded');
  $('checkAllButton').setAttribute('aria-label', 'Configure Check All');
  $('checkAllButton').title = 'Configure Check All';
  $('checkAllButton').removeAttribute('aria-busy');
  state.batchDialogReopenAvailable = false;
  renderRecords();
  renderBatchResults();
  if (remaining) {
    $('checkAllProgressText').textContent = `Stopped: ${checked} checked, ${failed} failed, ${remaining} remaining.`;
    if (!state.refreshingRecords) showToast(`Check all stopped: ${checked} checked, ${remaining} remaining.`);
  } else {
    showToast(`Check all complete: ${checked} checked, ${failed} failed.`, failed > 0);
  }
  if (!$('checkAllDialog').open) $('checkAllDialog').showModal();
}

const NIN_REQUEST_INTERVAL_MS = 1100;
const NIN_MAX_INTERVAL_MS = 3000;
const NIN_PARALLEL_WORKERS = 30;

function setNinCaptchaNotice(text = '', tone = 'info') {
  const notice = $('ninCaptchaNotice');
  if (!notice) return;
  if (!text) {
    notice.textContent = '';
    notice.className = 'nin-captcha-notice is-info hidden';
    return;
  }
  notice.textContent = text;
  notice.className = `nin-captcha-notice is-${tone}`;
}

function updateNinCaptchaControls() {
  const input = $('ninCaptchaInput');
  const submitButton = $('startNinCheckAllButton');
  const refreshButton = $('refreshNinCaptchaButton');
  const stopButton = $('stopNinCheckAllButton');
  const hasPending = state.ninBatchResults.some((item) => (
    ['WAITING', 'CAPTCHA_INVALID'].includes(item.state)
  ));
  const hasCaptcha = Boolean(state.ninCaptchaImage || state.ninCaptchaCode);
  const hasCode = Boolean(input.value.trim());

  refreshButton.disabled = state.ninCaptchaLoading || state.ninCheckingAll;
  refreshButton.classList.toggle('is-loading', state.ninCaptchaLoading);
  input.disabled = state.ninCheckingAll;

  if (state.ninCheckingAll) {
    submitButton.textContent = 'Checking…';
    submitButton.disabled = true;
    stopButton.disabled = state.ninStopRequested;
    stopButton.classList.remove('hidden');
  } else {
    stopButton.disabled = false;
    stopButton.classList.add('hidden');
    submitButton.textContent = state.ninBatchHasStarted && hasPending ? 'Continue Check' : 'Start NIN Check';
    submitButton.disabled = !hasPending || !hasCaptcha || !hasCode || state.ninCaptchaLoading;
  }
}

function isNinRetryableItem(item) {
  return item.state !== 'APPROVED' && item.state !== 'CHECKING';
}

function isNinRateLimitedError(error) {
  if (error?.status === 429 || error?.response?.rateLimited) return true;
  return /too many requests|requests?\s*\/\s*\d+\s*second/i.test(String(error?.message || ''));
}

function isNinRetryableError(error) {
  if (error?.response?.captchaInvalid) return false;
  if (isNinRateLimitedError(error)) return true;
  return error?.status === undefined || error.status === 0 || error.status >= 500;
}

function waitMs(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function checkNinWithRetries(
  payload,
  onRetry = () => {},
  shouldStop = () => false,
  acquireSlot = async () => true,
  onRateLimit = () => {},
  maxRetries = state.workspaceSettings.automaticStatusRetries,
) {
  let lastError;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (shouldStop()) {
      const error = new Error('NIN check stopped before completion.');
      error.code = 'NIN_CHECK_STOPPED';
      throw error;
    }
    const allowed = await acquireSlot(shouldStop);
    if (!allowed || shouldStop()) {
      const error = new Error('NIN check stopped before completion.');
      error.code = 'NIN_CHECK_STOPPED';
      throw error;
    }
    try {
      const isBatchRequest = state.ninCheckingAll;
      if (isBatchRequest) {
        state.ninBatchRequestsSent += 1;
        state.ninBatchRequestsInFlight += 1;
        updateNinBatchLiveStats();
      }
      try {
        const result = await apiRequest('/api/nin-check', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (isBatchRequest) {
          state.ninBatchResponsesCollected += 1;
          if (!result.retryable && ['APPROVED', 'NOT_ONLINE', 'NOT_APPROVED', 'OTHER'].includes(result.classification)) {
            state.ninBatchSuccessfulResponses += 1;
          }
          if (attempt > 0) state.ninBatchRetryResponses += 1;
        }
        return result;
      } catch (error) {
        if (isBatchRequest && error?.response) {
          state.ninBatchResponsesCollected += 1;
          if (attempt > 0) state.ninBatchRetryResponses += 1;
        }
        throw error;
      } finally {
        if (isBatchRequest) {
          state.ninBatchRequestsInFlight = Math.max(0, state.ninBatchRequestsInFlight - 1);
          updateNinBatchLiveStats();
        }
      }
    } catch (error) {
      lastError = error;
      if (error?.response?.captchaInvalid || !isNinRetryableError(error) || attempt >= maxRetries || shouldStop()) {
        throw error;
      }
      const nextRetry = attempt + 1;
      const isRateLimit = isNinRateLimitedError(error);
      if (isRateLimit) {
        onRateLimit(Math.max(NIN_REQUEST_INTERVAL_MS, Number(error?.response?.retryAfterMs) || 2500));
      }
      onRetry(nextRetry, error.message || 'server error', isRateLimit);
      await waitMs(isRateLimit ? 2500 : 1200);
    }
  }
  throw lastError;
}

async function loadNinCaptcha({ focusInput = true } = {}) {
  if (state.ninCaptchaLoading) return false;
  state.ninCaptchaLoading = true;
  state.ninCaptchaImage = '';
  state.ninCaptchaCookies = '';
  state.ninCaptchaUses = 0;
  const imageEl = $('ninCaptchaImage');
  const placeholder = $('ninCaptchaPlaceholder');
  imageEl.classList.add('hidden');
  imageEl.removeAttribute('src');
  placeholder.classList.remove('hidden', 'is-error');
  placeholder.textContent = 'Loading captcha…';
  updateNinCaptchaControls();
  try {
    const data = await apiRequest('/api/nin-captcha');
    if (!data?.image) {
      throw new Error('Captcha image was empty. Click Refresh to try again.');
    }
    const mimeType = data.mimeType || 'image/png';
    state.ninCaptchaImage = `data:${mimeType};base64,${data.image}`;
    state.ninCaptchaCookies = data.captchaCookies || '';
    imageEl.src = state.ninCaptchaImage;
    imageEl.classList.remove('hidden');
    placeholder.classList.add('hidden');
    $('ninCaptchaInput').value = '';
    if (focusInput && $('ninCheckAllDialog').open) $('ninCaptchaInput').focus();
    return true;
  } catch (error) {
    state.ninCaptchaImage = '';
    state.ninCaptchaCookies = '';
    imageEl.classList.add('hidden');
    placeholder.classList.remove('hidden');
    placeholder.classList.add('is-error');
    placeholder.textContent = 'Captcha failed';
    setNinCaptchaNotice(error.message || 'Could not load captcha. Click Refresh to retry.', 'error');
    return false;
  } finally {
    state.ninCaptchaLoading = false;
    updateNinCaptchaControls();
  }
}

function ninBatchCounts() {
  const counts = {
    total: state.ninBatchResults.length,
    approved: 0,
    notOnline: 0,
    notApproved: 0,
    other: 0,
    error: 0,
    remaining: 0,
    checked: 0,
    movedToPending: 0,
  };
  for (const item of state.ninBatchResults) {
    if (item.state === 'APPROVED') {
      counts.approved += 1;
      counts.checked += 1;
      if (item.statusAutoUpdated) counts.movedToPending += 1;
    } else if (item.state === 'NOT_ONLINE') {
      counts.notOnline += 1;
      counts.checked += 1;
    } else if (item.state === 'NOT_APPROVED') {
      counts.notApproved += 1;
      counts.checked += 1;
    } else if (item.state === 'OTHER') {
      counts.other += 1;
      counts.checked += 1;
    } else if (item.state === 'ERROR') {
      counts.error += 1;
    } else {
      counts.remaining += 1;
    }
  }
  return counts;
}

function updateNinCheckAllProgress() {
  const counts = ninBatchCounts();
  const progress = $('ninCheckAllProgress');
  const completed = counts.checked + counts.error;
  progress.max = counts.total || 1;
  progress.value = completed;
  progress.classList.toggle('hidden', !state.ninBatchHasStarted && completed === 0);
  const parts = [`Checked ${counts.checked} of ${counts.total}`];
  if (counts.approved) parts.push(`${counts.approved} approved`);
  if (counts.notOnline) parts.push(`${counts.notOnline} not online`);
  if (counts.notApproved) parts.push(`${counts.notApproved} not approved`);
  if (counts.other) parts.push(`${counts.other} other`);
  if (counts.error) parts.push(`${counts.error} failed`);
  if (counts.remaining) parts.push(`${counts.remaining} remaining`);
  $('ninCheckAllProgressText').textContent = state.ninBatchHasStarted || completed > 0
    ? parts.join(' · ')
    : '';
}

function updateNinBatchLiveStats() {
  $('ninCheckAllRequestsInFlight').textContent = String(state.ninBatchRequestsInFlight);
  $('ninCheckAllResponsesCollected').textContent = String(state.ninBatchResponsesCollected);
  $('ninCheckAllSuccessfulResponses').textContent = String(state.ninBatchSuccessfulResponses);
  $('ninCheckAllRetryResponses').textContent = String(state.ninBatchRetryResponses);
  $('ninCheckAllTotalRequestsSent').textContent = String(state.ninBatchRequestsSent);
  $('ninCheckAllTotalResponsesReceived').textContent = String(state.ninBatchResponsesCollected);
}

function ninResultTone(stateName, message = '') {
  if (isNinFailedResponseText(message)) return 'server-unavailable';
  if (stateName === 'APPROVED') return 'approved';
  if (stateName === 'NOT_ONLINE' || stateName === 'NOT_APPROVED') return 'not-online';
  if (stateName === 'OTHER') return 'other';
  if (stateName === 'ERROR') return 'error';
  if (stateName === 'CHECKING') return 'checking';
  if (stateName === 'CAPTCHA_INVALID') return 'captcha-invalid';
  return 'waiting';
}

function ninResultBadgeLabel(item) {
  if (item.state === 'APPROVED') {
    return item.statusAutoUpdated ? 'ONLINE → PENDING' : 'ONLINE · APPROVED';
  }
  if (item.state === 'NOT_ONLINE') return 'NOT ONLINE';
  if (item.state === 'NOT_APPROVED') return 'NOT APPROVED · ALERT SET';
  if (item.state === 'OTHER') return 'OTHER RESPONSE';
  if (item.state === 'ERROR') return 'ERROR';
  if (item.state === 'CHECKING') return 'CHECKING…';
  if (item.state === 'CAPTCHA_INVALID') return 'CAPTCHA RETRY';
  return 'WAITING';
}

function ninOtherGroupKey(message = '') {
  const text = String(message || '').trim();
  if (isNinFailedResponseText(text)) return 'Retryable server failure';
  if (/inaccessiblewsdlexception/i.test(text)) return 'InaccessibleWSDLException';
  if (/http transport error.*connectexception|connection refused/i.test(text)) {
    return 'Connection refused (Transport error)';
  }
  return text || 'Unexpected response';
}

function ninBatchTabs() {
  const counts = ninBatchCounts();
  const tabs = [
    { key: 'ALL', label: 'All records', count: counts.total, tone: 'default' },
    { key: 'APPROVED', label: 'Online / Approved', count: counts.approved, tone: 'approved' },
    { key: 'NOT_ONLINE', label: 'Not Online', count: counts.notOnline, tone: 'not-online' },
  ];
  if (counts.notApproved) {
    tabs.push({ key: 'NOT_APPROVED', label: 'Not Approved', count: counts.notApproved, tone: 'not-online' });
  }
  tabs.push({ key: 'OTHER', label: 'Other Responses', count: counts.other, tone: 'other' });
  if (counts.error) {
    tabs.push({ key: 'ERROR', label: 'Errors', count: counts.error, tone: 'error' });
  }
  if (counts.remaining) {
    tabs.push({ key: 'REMAINING', label: 'Remaining', count: counts.remaining, tone: 'waiting' });
  }
  const uniqueOthers = new Map();
  for (const item of state.ninBatchResults) {
    if (item.state !== 'OTHER') continue;
    const messageKey = ninOtherGroupKey(item.message);
    const tabKey = `OTHER_MSG::${messageKey}`;
    if (!uniqueOthers.has(tabKey)) {
      const short = messageKey.length > 34 ? `${messageKey.slice(0, 31)}…` : messageKey;
      uniqueOthers.set(tabKey, {
        key: tabKey,
        label: short,
        count: 0,
        tone: isNinFailedResponseText(item.message) ? 'server-unavailable' : 'other',
        fullTitle: item.message || messageKey,
      });
    }
    uniqueOthers.get(tabKey).count += 1;
  }
  if (uniqueOthers.size >= 1) {
    tabs.push(...uniqueOthers.values());
  }
  return tabs;
}

function ninItemsForTab(tabKey) {
  let items = state.ninBatchResults;
  if (tabKey === 'REMAINING') {
    items = items.filter((item) => (
      ['WAITING', 'CHECKING', 'CAPTCHA_INVALID'].includes(item.state)
    ));
  } else if (tabKey.startsWith('OTHER_MSG::')) {
    const messageKey = tabKey.slice('OTHER_MSG::'.length);
    items = items.filter((item) => (
      item.state === 'OTHER' && ninOtherGroupKey(item.message) === messageKey
    ));
  } else if (tabKey !== 'ALL') {
    items = items.filter((item) => item.state === tabKey);
  }
  const query = state.ninSearchQuery.trim().toLowerCase();
  if (!query) return items;
  return items.filter((item) => (
    String(item.record.fullName || '').toLowerCase().includes(query)
    || String(item.record.nin || '').toLowerCase().includes(query)
    || String(item.message || '').toLowerCase().includes(query)
    || String(item.messageLoc || '').toLowerCase().includes(query)
    || String(item.applicationStatus || '').toLowerCase().includes(query)
    || String(item.ninStatus || '').toLowerCase().includes(query)
  ));
}

function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

function exportNinResultsCsv() {
  if (!state.ninBatchResults.length) {
    showToast('No NIN check results to export.', true);
    return;
  }
  const headers = [
    'Full Name',
    'NIN',
    'Outcome',
    'Previous Status',
    'Current Status',
    'Auto Updated',
    'HTTP Status',
    'Application Status',
    'NIN Status',
    'Message',
    'Nepali Message',
  ];
  const rows = state.ninBatchResults.map((item) => [
    item.record.fullName,
    item.record.nin,
    ninResultBadgeLabel(item),
    item.previousStatus || '',
    recordStatus(item.record),
    item.statusAutoUpdated ? 'YES' : 'NO',
    item.httpStatus || '',
    item.applicationStatus || '',
    item.ninStatus || '',
    item.message || '',
    item.messageLoc || '',
  ]);
  const csv = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  link.href = url;
  link.download = `nin-online-check-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast(`Exported ${rows.length} NIN check records to CSV.`);
}

async function copyNinSummary() {
  const counts = ninBatchCounts();
  const lines = [
    `NIN Online Check Summary (${new Date().toLocaleString()})`,
    `Total records: ${counts.total}`,
    `Online / Approved: ${counts.approved}${counts.movedToPending ? ` (${counts.movedToPending} auto-moved to PENDING)` : ''}`,
    `Not Online (Citizen Not Found): ${counts.notOnline}`,
    `Other Responses: ${counts.other}`,
    `Errors: ${counts.error}`,
    `Remaining: ${counts.remaining}`,
  ];
  const otherItems = state.ninBatchResults.filter((item) => item.state === 'OTHER');
  if (otherItems.length) {
    lines.push('', 'Other responses:');
    for (const item of otherItems.slice(0, 20)) {
      lines.push(`- ${item.record.fullName} (${item.record.nin}): ${item.message || 'Unexpected response'}`);
    }
  }
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    showToast('NIN check summary copied to clipboard.');
  } catch {
    showToast('Could not copy summary to clipboard.', true);
  }
}

function renderNinBatchRow(item) {
  const tone = ninResultTone(item.state, item.message);
  const currentStatus = recordStatus(item.record);
  const responseMessage = item.message || 'Waiting to be checked.';
  const isQueued = state.ninQueuedIds.has(item.record._id);
  const isRowBusy = item.state === 'CHECKING' || isQueued;
  const canRowRetry = item.state !== 'APPROVED';
  return `
    <tr data-record-id="${escapeHtml(item.record._id)}" class="batch-record-row nin-tone-${tone} status-row-${currentStatus.toLowerCase().replace(/\s+/g, '-')}">
      <td><strong>${escapeHtml(item.record.fullName)}</strong></td>
      <td>${escapeHtml(item.record.nin)}</td>
      <td><p class="batch-row-response">${escapeHtml(responseMessage)}</p></td>
      <td>
        <div class="nin-status-cell">
          ${statusPill(currentStatus)}
          ${canRowRetry
            ? `<button class="button subtle tiny nin-row-retry" type="button" data-nin-retry-row="${escapeHtml(item.record._id)}" ${isRowBusy ? 'disabled' : ''}>${item.state === 'CHECKING' ? 'Checking…' : isQueued ? 'Queued…' : isNinFailedResponseText(responseMessage) ? 'Retry failed response' : 'Retry'}</button>`
            : ''}
        </div>
      </td>
    </tr>`;
}

function renderNinBatchResults(updatedRecordId = '') {
  const container = $('ninBatchResults');
  if (!state.ninBatchResults.length) {
    container.classList.remove('hidden');
    replaceBatchResultsContent(container, `
      <div class="batch-empty-state">
        <span aria-hidden="true">✓</span>
        <div><strong>No matching records</strong><p>No records match the selected status and registration date range.</p></div>
      </div>`);
    return;
  }

  container.classList.remove('hidden');
  const tabs = ninBatchTabs();
  if (!tabs.some((tab) => tab.key === state.ninActiveBatchTab)) {
    state.ninActiveBatchTab = 'ALL';
  }
  const activeItems = ninItemsForTab(state.ninActiveBatchTab);
  const groupRetryItems = state.ninActiveBatchTab === 'ALL'
    ? activeItems.filter(isNinRetryableItem)
    : activeItems.filter((item) => item.state !== 'CHECKING');

  if (updatedRecordId) {
    const item = activeItems.find((entry) => entry.record._id === updatedRecordId);
    const row = Array.from(container.querySelectorAll('.batch-table tbody tr'))
      .find((entry) => entry.dataset.recordId === updatedRecordId);
    if (item && row) {
      row.outerHTML = renderNinBatchRow(item);
      const retryButton = container.querySelector('[data-nin-retry-group]');
      if (retryButton) {
        retryButton.textContent = state.ninCheckingAll
          ? 'Checking…'
          : state.ninActiveBatchTab === 'ALL'
            ? `Retry all incomplete (${groupRetryItems.length})`
            : `Retry this group (${groupRetryItems.length})`;
        retryButton.disabled = state.ninCheckingAll || !groupRetryItems.length;
      }
      return;
    }
  }

  replaceBatchResultsContent(container, `
    <div class="batch-group-toolbar">
      <div class="batch-response-tabs" role="tablist" aria-label="Filter NIN check results">
        ${tabs.map((tab) => `
          <button class="batch-response-tab nin-tone-${tab.tone}${tab.key === state.ninActiveBatchTab ? ' active' : ''}" type="button" role="tab" aria-selected="${tab.key === state.ninActiveBatchTab}" data-nin-tab="${escapeHtml(tab.key)}" title="${escapeHtml(tab.fullTitle || tab.label)}">
            <span>${escapeHtml(tab.label)}</span>
            <small>${tab.count} ${tab.count === 1 ? 'record' : 'records'}</small>
          </button>
        `).join('')}
      </div>
      <button class="button primary batch-group-retry" type="button" data-nin-retry-group ${state.ninCheckingAll || !groupRetryItems.length ? 'disabled' : ''}>
        ${state.ninCheckingAll
          ? 'Checking…'
          : state.ninActiveBatchTab === 'ALL'
            ? `Retry all incomplete (${groupRetryItems.length})`
            : `Retry this group (${groupRetryItems.length})`}
      </button>
    </div>
    <div class="batch-table-scroll" role="tabpanel">
      <table class="batch-table nin-batch-table">
        <thead><tr><th>Name</th><th>NIN</th><th>Server response</th><th>Status</th></tr></thead>
        <tbody>
          ${activeItems.map(renderNinBatchRow).join('')}
        </tbody>
      </table>
    </div>`);

  container.querySelectorAll('[data-nin-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      state.ninActiveBatchTab = button.dataset.ninTab;
      const scroller = container.querySelector('.batch-table-scroll');
      if (scroller) {
        scroller.scrollTop = 0;
        scroller.scrollLeft = 0;
      }
      renderNinBatchResults();
    });
  });

  const retryNinItems = (items) => {
    const eligible = items.filter((item) => item.state !== 'CHECKING' && !state.ninQueuedIds.has(item.record._id));
    if (!eligible.length) return;
    if (!state.ninCaptchaImage && !state.ninCaptchaCode) {
      setNinCaptchaNotice('Wait for the captcha image to load, then enter the code.', 'warning');
      return;
    }
    if (!$('ninCaptchaInput').value.trim()) {
      setNinCaptchaNotice('Enter the captcha code above, then click Retry.', 'warning');
      $('ninCaptchaInput').focus();
      return;
    }
    if (state.ninCheckingAll && typeof state.ninPumpWorkers === 'function') {
      for (const item of eligible) {
        item.state = 'WAITING';
        item.message = 'Queued for retry…';
        item.messageLoc = '';
        item.applicationStatus = '';
        item.ninStatus = '';
        item.httpStatus = 0;
        item.rawResponse = null;
        state.ninQueuedIds.add(item.record._id);
        state.ninActiveQueue.push(item);
      }
      renderNinBatchResults();
      updateNinCheckAllProgress();
      updateNinCaptchaControls();
      state.ninPumpWorkers();
      return;
    }
    void runNinBatchChecks({ targetItems: eligible });
  };

  container.querySelector('[data-nin-retry-group]')?.addEventListener('click', () => {
    const items = state.ninActiveBatchTab === 'ALL'
      ? ninItemsForTab('ALL').filter(isNinRetryableItem)
      : ninItemsForTab(state.ninActiveBatchTab).filter((item) => item.state !== 'CHECKING');
    retryNinItems(items);
  });

  container.querySelectorAll('[data-nin-retry-row]').forEach((button) => {
    button.addEventListener('click', () => {
      const recordId = button.dataset.ninRetryRow;
      const item = state.ninBatchResults.find((entry) => entry.record._id === recordId);
      if (item) retryNinItems([item]);
    });
  });
}

async function openNinCheckAllSession() {
  if (state.ninCheckingAll || state.refreshingRecords) return;
  const status = document.querySelector('input[name="ninCheckAllStatus"]:checked')?.value || 'ALL';
  const fromDate = $('ninCheckAllFromDate').value;
  const toDate = $('ninCheckAllToDate').value;
  const tableDatePeriod = $('datePeriodFilter').value;
  const tableExactDate = $('registrationDateFilter').value;
  if (Boolean(fromDate) !== Boolean(toDate)) {
    showToast('Choose both a start date and an end date, or clear both dates.', true);
    return;
  }
  if (fromDate && fromDate > toDate) {
    showToast('The registration start date must be on or before the end date.', true);
    return;
  }

  const openButton = $('openNinCheckAllButton');
  openButton.disabled = true;
  try {
    if (!await loadRecords()) return;
    const records = selectedCheckAllRecords(status, fromDate, toDate, tableDatePeriod, tableExactDate);
    if (!records.length) {
      showToast('No records match the selected status and date range.', true);
      return;
    }

    const statusLabels = {
      ALL: 'all records',
      'NOT ONLINE': 'not-online records',
      PENDING: 'pending records',
      'IN PROGRESS': 'in-progress records',
    };
    const rangeLabel = fromDate
      ? ` from ${dateFilterLabel('ALL', fromDate)} to ${dateFilterLabel('ALL', toDate)}`
      : '';
    const tableDateLabel = tableExactDate
      ? ` in ${dateFilterLabel('ALL', tableExactDate)}`
      : tableDatePeriod !== 'ALL'
        ? ` for ${dateFilterLabel(tableDatePeriod, '')}`
        : '';

    state.ninBatchResults = records.map((record) => ({
      record,
      state: 'WAITING',
      httpStatus: 0,
      message: 'Waiting for captcha verification to start.',
      messageLoc: '',
      applicationStatus: '',
      ninStatus: '',
      previousStatus: recordStatus(record),
      statusAutoUpdated: false,
      rawResponse: null,
    }));
    state.ninActiveBatchTab = 'ALL';
    state.ninSearchQuery = '';
    state.ninBatchHasStarted = false;
    state.ninCaptchaPaused = false;
    state.ninStopRequested = false;
    state.ninCaptchaUses = 0;
    state.ninRunStartedAt = 0;
    state.ninCheckedDurations = [];
    state.ninBatchRequestsInFlight = 0;
    state.ninBatchRequestsSent = 0;
    state.ninBatchResponsesCollected = 0;
    state.ninBatchSuccessfulResponses = 0;
    state.ninBatchRetryResponses = 0;
    updateNinBatchLiveStats();

    $('ninCheckAllTitle').textContent = `Check NIN online status · ${statusLabels[status]}${rangeLabel}${tableDateLabel}`;
    setNinCaptchaNotice('');
    $('ninCheckAllOptionsDialog').close();
    $('ninCheckAllButton').classList.remove('is-backgrounded');
    updateNinCheckAllProgress();
    renderNinBatchResults();
    $('ninCheckAllDialog').showModal();
    if (state.ninCaptchaCode) {
      $('ninCaptchaInput').value = state.ninCaptchaCode;
      if (!state.ninCaptchaImage) {
        $('ninCaptchaImage').classList.add('hidden');
        $('ninCaptchaPlaceholder').classList.remove('hidden', 'is-error');
        $('ninCaptchaPlaceholder').textContent = 'Using saved captcha…';
      }
      updateNinCaptchaControls();
      void runNinBatchChecks();
    } else {
      void loadNinCaptcha({ focusInput: true });
    }
  } finally {
    openButton.disabled = false;
  }
}

async function runNinBatchChecks({ retryErrorsOnly = false, targetItems = null } = {}) {
  if (state.ninCheckingAll) return;
  const captchaCode = $('ninCaptchaInput').value.trim() || state.ninCaptchaCode;
  if (!state.ninCaptchaImage && !state.ninCaptchaCode) {
    setNinCaptchaNotice('Please load a valid captcha image first.', 'warning');
    return;
  }
  if (!captchaCode) {
    setNinCaptchaNotice('Enter the captcha code shown above to start checking.', 'warning');
    $('ninCaptchaInput').focus();
    return;
  }

  const queue = Array.isArray(targetItems)
    ? targetItems
    : state.ninBatchResults.filter((item) => (
      retryErrorsOnly
        ? item.state === 'ERROR'
        : ['WAITING', 'CAPTCHA_INVALID'].includes(item.state)
    ));
  if (!queue.length) {
    showToast('There are no remaining records to check.');
    return;
  }

  const maxRetries = state.workspaceSettings.automaticStatusRetries;
  const maxInFlight = Math.max(NIN_PARALLEL_WORKERS, state.workspaceSettings.checkAllConcurrency || NIN_PARALLEL_WORKERS);

  saveNinCaptcha(captchaCode, state.ninCaptchaCookies);
  state.ninCheckingAll = true;
  state.ninBatchHasStarted = true;
  state.ninCaptchaPaused = false;
  state.ninStopRequested = false;
  state.ninBatchDialogReopenAvailable = false;
  state.ninActiveQueue = [...queue];
  state.ninQueuedIds = new Set(queue.map((item) => item.record._id));

  const toolbarBtn = $('ninCheckAllButton');
  toolbarBtn.disabled = false;
  toolbarBtn.classList.add('is-checking');
  toolbarBtn.classList.remove('is-backgrounded');
  toolbarBtn.setAttribute('aria-label', 'NIN online checks are running; click to view progress');
  toolbarBtn.title = 'NIN online checks are running';
  toolbarBtn.setAttribute('aria-busy', 'true');

  setNinCaptchaNotice('');
  updateNinCaptchaControls();

  let captchaStoppedRecord = null;
  let stoppedByUser = false;
  let nextIndex = 0;
  let currentIntervalMs = NIN_REQUEST_INTERVAL_MS;
  let nextDispatchAt = 0;
  let dispatchChain = Promise.resolve();

  const acquireDispatchSlot = (shouldStop) => {
    const slot = dispatchChain.then(async () => {
      while (!shouldStop()) {
        const wait = nextDispatchAt - Date.now();
        if (wait <= 0) {
          if (currentIntervalMs > 0) nextDispatchAt = Date.now() + currentIntervalMs;
          return true;
        }
        await waitMs(Math.min(wait, 100));
      }
      return false;
    });
    dispatchChain = slot.catch(() => {});
    return slot;
  };

  const pushGlobalBackoff = (delayMs) => {
    currentIntervalMs = Math.min(NIN_MAX_INTERVAL_MS, currentIntervalMs + 350);
    const target = Date.now() + Math.max(currentIntervalMs, delayMs);
    if (target > nextDispatchAt) nextDispatchAt = target;
  };

  let activeWorkers = 0;
  let resolveRunPromise;
  const runPromise = new Promise((resolve) => {
    resolveRunPromise = resolve;
  });

  const runWorker = async () => {
    activeWorkers += 1;
    try {
      while (!state.ninStopRequested) {
        const idx = nextIndex;
        if (idx >= state.ninActiveQueue.length) return;
        nextIndex += 1;
        const entry = state.ninActiveQueue[idx];
        state.ninQueuedIds.delete(entry.record._id);

        entry.state = 'CHECKING';
        entry.message = 'Waiting for NIN server response…';
        entry.messageLoc = '';
        entry.applicationStatus = '';
        entry.ninStatus = '';
        entry.httpStatus = 0;
        entry.rawResponse = null;
        renderNinBatchResults(entry.record._id);
        updateNinCheckAllProgress();

        try {
          const result = await checkNinWithRetries(
            {
              nin: entry.record.nin,
              captchaCode,
              captchaCookies: state.ninCaptchaCookies,
            },
            (retryNumber, reason, isRateLimit) => {
              entry.message = isRateLimit
                ? `Rate limited (1 req/sec). Backing off & retrying (${retryNumber}/${maxRetries})…`
                : `${reason} Retrying (${retryNumber}/${maxRetries})…`;
              renderNinBatchResults(entry.record._id);
            },
            () => state.ninStopRequested,
            acquireDispatchSlot,
            pushGlobalBackoff,
            maxRetries,
          );

          const updatedRecord = {
            ...result.record,
            createdAt: entry.record.createdAt,
            statusCheckCount: result.requestCount ?? (entry.record.statusCheckCount || 0) + 1,
            uniqueSearchResponses: cacheableSearchResponses(result.responses || []),
          };
          entry.record = updatedRecord;
          entry.state = result.classification;
          entry.httpStatus = result.httpStatus || 0;
          entry.message = result.message || '';
          entry.messageLoc = result.messageLoc || '';
          entry.applicationStatus = result.applicationStatus || '';
          entry.ninStatus = result.ninStatus || '';
          entry.previousStatus = result.previousStatus || recordStatus(updatedRecord);
          entry.statusAutoUpdated = Boolean(result.statusAutoUpdated);
          entry.rawResponse = result.rawResponse ?? result.response ?? null;

          state.records = state.records.map((item) => item._id === updatedRecord._id ? updatedRecord : item);
          state.recordsLoaded = true;
          cacheRecordsOrNotify();
          if (!$('ninCheckAllDialog').open) renderRecords();
        } catch (error) {
          if (error?.code === 'NIN_CHECK_STOPPED') {
            if (state.ninCaptchaPaused) {
              entry.state = 'CAPTCHA_INVALID';
              entry.message = 'Paused because captcha became invalid or expired.';
            } else {
              entry.state = 'WAITING';
              entry.message = 'Stopped before completion.';
              stoppedByUser = true;
            }
          } else if (error?.response?.captchaInvalid) {
            entry.state = 'CAPTCHA_INVALID';
            entry.httpStatus = error.response?.httpStatus || error.status || 422;
            entry.message = error.message || 'Invalid or expired captcha code.';
            entry.rawResponse = error.response?.rawResponse ?? error.response ?? null;
            if (!captchaStoppedRecord) captchaStoppedRecord = entry.record;
            state.ninCaptchaPaused = true;
            state.ninStopRequested = true;
          } else {
            entry.state = 'ERROR';
            entry.httpStatus = error.status || 0;
            entry.message = error.message || 'Unable to check this record right now.';
            entry.rawResponse = error.response ?? null;
          }
        }

        updateNinCaptchaControls();
        renderNinBatchResults(entry.record._id);
        updateNinCheckAllProgress();
      }
      if (!state.ninCaptchaPaused && nextIndex < state.ninActiveQueue.length) {
        stoppedByUser = true;
      }
    } finally {
      activeWorkers -= 1;
      if (!state.ninStopRequested && nextIndex < state.ninActiveQueue.length) {
        pumpWorkers();
      } else if (activeWorkers === 0) {
        if (state.ninStopRequested && nextIndex < state.ninActiveQueue.length && !state.ninCaptchaPaused) {
          stoppedByUser = true;
        }
        resolveRunPromise();
      }
    }
  };

  function pumpWorkers() {
    while (!state.ninStopRequested && activeWorkers < maxInFlight && nextIndex + activeWorkers < state.ninActiveQueue.length) {
      void runWorker();
    }
    if (activeWorkers === 0 && (state.ninStopRequested || nextIndex >= state.ninActiveQueue.length)) {
      resolveRunPromise();
    }
  }

  state.ninPumpWorkers = pumpWorkers;
  pumpWorkers();

  state.ninBatchRunPromise = runPromise;
  try {
    await runPromise;
  } finally {
    if (state.ninBatchRunPromise === runPromise) state.ninBatchRunPromise = null;
    state.ninCheckingAll = false;
    state.ninBatchDialogReopenAvailable = false;
    state.ninActiveQueue = [];
    state.ninQueuedIds.clear();
    state.ninPumpWorkers = null;
    toolbarBtn.disabled = false;
    toolbarBtn.classList.remove('is-checking', 'is-backgrounded');
    toolbarBtn.setAttribute('aria-label', 'Configure NIN Online Check All');
    toolbarBtn.title = 'NIN Online Check All';
    toolbarBtn.removeAttribute('aria-busy');
  }

  const counts = ninBatchCounts();
  renderRecords();
  renderNinBatchResults();
  updateNinCheckAllProgress();

  if (captchaStoppedRecord) {
    saveNinCaptcha('', '');
    setNinCaptchaNotice(
      `Invalid or expired captcha at ${captchaStoppedRecord.fullName} (${counts.remaining} remaining). Enter the new captcha above and click Continue Check.`,
      'warning',
    );
    showToast(`NIN check paused: invalid captcha (${counts.remaining} remaining).`, true);
    if (!$('ninCheckAllDialog').open) $('ninCheckAllDialog').showModal();
    void loadNinCaptcha({ focusInput: true });
    return;
  }

  if (stoppedByUser && counts.remaining) {
    setNinCaptchaNotice(
      `Stopped with ${counts.remaining} remaining. Click Continue Check to resume.`,
      'warning',
    );
    updateNinCaptchaControls();
    if (!state.refreshingRecords) {
      showToast(`NIN check stopped: ${counts.checked} checked, ${counts.remaining} remaining.`);
    }
    return;
  }

  setNinCaptchaNotice('');
  updateNinCaptchaControls();
  showToast(
    `NIN check complete: ${counts.approved} approved, ${counts.notOnline} not online, ${counts.other} other${counts.error ? `, ${counts.error} failed` : ''}.`,
    counts.error > 0,
  );
  if (!$('ninCheckAllDialog').open) $('ninCheckAllDialog').showModal();
}

function verificationUrl(record) {
  return `https://voterlist.sujalmehta.com.np/verify/${encodeURIComponent(record.qrToken)}`;
}

function printCardMarkup(record, index) {
  const fields = [
    ['NID / NIN', record.nin],
    ['Date of birth (AD)', record.dobAd],
    ['Date of birth (BS)', record.dobBs],
    ['Mobile number', record.mobile],
    ['Notes', record.notes],
  ];
  return `
      <div class="print-card">
        <div class="print-main">
          <div class="print-person">
            <p class="print-eyebrow">VOTERLIST FORM RECORD</p>
            <h1>${escapeHtml(record.fullName || 'Voterlist form record')}</h1>
            <div class="print-fields">
              ${fields.map(([label, value]) => `
                <div class="print-field"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value || '—')}</strong></div>
              `).join('')}
            </div>
          </div>
          <div class="print-qr" data-print-qr="${index}"></div>
        </div>
        <ul class="print-note">
          <li>राष्ट्रिय परिचयपत्र अनलाइनमा सक्रिय भएपछि करिब २४ घण्टाभित्र हामीले दर्ता गरेको मतदाता सूचीसम्बन्धी सन्देश तपाईंलाई प्राप्त हुनेछ।</li>
          <li>सन्देश प्राप्त भएपछि यहाँ दर्ता गरिएको विवरण अनलाइनमा हेर्न सक्नुहुनेछ।</li>
          <li>तपाईंको निवेदनको स्थिति जाँच गर्न QR स्क्यान गर्नुहोस्। सबै अपडेट यहीँ उपलब्ध हुनेछन्।</li>
          <li>मतदान गर्न जाँदा नागरिकता प्रमाणपत्र अनिवार्य रूपमा साथमा लिएर जानुहोस्।</li>
          <li>यो काजल पसलको रेकर्ड मात्र हो।</li>
          <li>तपाईंसँग WhatsApp नम्बर भएमा दर्ता गरिएको PDF उक्त नम्बरमा पठाइनेछ।</li>
        </ul>
        <footer class="print-footer">
          <strong>INTERNATIONAL DIGITAL PHOTO STUDIO</strong>
          <div class="print-contacts">
            <span class="print-whatsapp">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 11.7a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.5-4.9a8.4 8.4 0 1 1 16-3.9Z"/><path d="M8.2 7.8c.2-.4.4-.4.7-.4h.5c.2 0 .4.1.5.4l.8 1.9c.1.2.1.4-.1.6l-.6.7c-.2.2-.2.4-.1.6.5.9 1.3 1.7 2.2 2.2.2.1.4.1.6-.1l.7-.8c.2-.2.4-.2.6-.1l1.8.9c.2.1.4.2.4.4 0 .3-.2 1.1-.7 1.5-.5.4-1.1.6-1.8.5-.8-.1-1.8-.5-3.1-1.4-1.7-1.2-2.8-2.9-3.1-3.7-.3-.8-.3-1.5 0-2 .2-.5.5-.9.7-1.2Z"/></svg>
              9804090881
            </span>
            <span>☎ 9842101229</span>
          </div>
        </footer>
      </div>
  `;
}

function printRecords(records) {
  if (typeof window.QRCode !== 'function') {
    showToast('QR generator did not load. Check your connection and reload before printing.', true);
    return;
  }
  if (!records.length) return;
  const printSheet = $('printSheet');
  const pages = [];
  for (let index = 0; index < records.length; index += 3) {
    pages.push(`
      <div class="print-page">
        ${printCardMarkup(records[index], index)}
        ${records[index + 1] ? printCardMarkup(records[index + 1], index + 1) : ''}
        ${records[index + 2] ? printCardMarkup(records[index + 2], index + 2) : ''}
      </div>
    `);
  }
  printSheet.innerHTML = pages.join('');
  records.forEach((record, index) => {
    const qrContainer = printSheet.querySelector(`[data-print-qr="${index}"]`);
    new window.QRCode(qrContainer, {
      text: verificationUrl(record),
      width: 320,
      height: 320,
      colorDark: '#102c32',
      colorLight: '#ffffff',
      correctLevel: window.QRCode.CorrectLevel.H,
    });
  });
  window.addEventListener('afterprint', () => {
    printSheet.replaceChildren();
  }, { once: true });
  window.setTimeout(() => window.print(), 250);
}

function printRecord(record) {
  printRecords([record]);
}

function updateMultiplePrintSelection() {
  const rows = [...$('multiplePrintRecords').querySelectorAll('[data-print-select]')];
  const selectedCount = rows.filter((row) => row.getAttribute('aria-pressed') === 'true').length;
  $('selectedPrintCount').textContent = `${selectedCount} selected`;
  $('printSelectedRecordsButton').disabled = selectedCount === 0;
  const visible = rows.filter((row) => !row.hidden);
  const allVisibleSelected = visible.length > 0
    && visible.every((row) => row.getAttribute('aria-pressed') === 'true');
  $('selectAllPrintRecords').setAttribute('aria-pressed', String(allVisibleSelected));
}

const BULK_DATE_PERIODS = [
  { value: 'ALL', label: 'All' },
  { value: 'TODAY', label: 'Today' },
  { value: 'YESTERDAY', label: 'Yesterday' },
  { value: 'THIS_WEEK', label: 'This week' },
  { value: 'THIS_MONTH', label: 'This month' },
  { value: 'THIS_YEAR', label: 'This year' },
];

function renderBulkDateFilters(container, records, activePeriod) {
  container.innerHTML = BULK_DATE_PERIODS.map((period) => {
    const count = records.filter((record) => matchesDatePeriod(record, period.value)).length;
    return `
      <button class="bulk-date-filter${activePeriod === period.value ? ' active' : ''}" type="button" data-bulk-period="${period.value}" aria-pressed="${activePeriod === period.value}">
        ${period.label}<strong>${count}</strong>
      </button>
    `;
  }).join('');
}

function filterBulkRecords(container, query, period = 'ALL') {
  const recordsById = new Map(state.records.map((record) => [record._id, record]));
  container.querySelectorAll('.multiple-print-row').forEach((row) => {
    const record = recordsById.get(row.dataset.recordId);
    row.hidden = !record
      || !matchesRecordSearch(record, query)
      || !matchesDatePeriod(record, period);
  });
}

function renderBulkRecordOptions(container, records, attribute) {
  container.innerHTML = records.length
    ? records.map((record) => `
      <button class="multiple-print-row" type="button" data-record-id="${escapeHtml(record._id)}" ${attribute}="${escapeHtml(record._id)}" aria-pressed="false">
        <span><strong>${escapeHtml(record.fullName)}</strong><small>${escapeHtml(record.nin)} · ${escapeHtml(record.mobile)} · ${escapeHtml(formatBsDate(record.createdAt))} BS</small></span>
      </button>
    `).join('')
    : '<p class="multiple-print-empty">No records are available.</p>';
}

function openMultiplePrintDialog() {
  const container = $('multiplePrintRecords');
  renderBulkRecordOptions(container, state.records, 'data-print-select');
  $('multiplePrintSearch').value = '';
  $('multiplePrintDialog').dataset.datePeriod = 'ALL';
  renderBulkDateFilters($('multiplePrintDateFilters'), state.records, 'ALL');
  filterBulkRecords(container, '', 'ALL');
  $('selectAllPrintRecords').setAttribute('aria-pressed', 'false');
  updateMultiplePrintSelection();
  $('multiplePrintDialog').showModal();
}

function updateMultipleDeleteSelection() {
  const rows = [...$('multipleDeleteRecords').querySelectorAll('[data-delete-select]')];
  const selectedCount = rows.filter((row) => row.getAttribute('aria-pressed') === 'true').length;
  const visible = rows.filter((row) => !row.hidden);
  const allVisibleSelected = visible.length > 0
    && visible.every((row) => row.getAttribute('aria-pressed') === 'true');
  $('selectedDeleteCount').textContent = `${selectedCount} selected`;
  $('selectAllDeleteRecords').setAttribute('aria-pressed', String(allVisibleSelected));
  $('confirmMultipleDeleteButton').disabled = selectedCount === 0;
}

function openMultipleDeleteDialog() {
  renderBulkRecordOptions($('multipleDeleteRecords'), state.records, 'data-delete-select');
  $('multipleDeleteSearch').value = '';
  $('multipleDeleteDialog').dataset.datePeriod = 'ALL';
  renderBulkDateFilters($('multipleDeleteDateFilters'), state.records, 'ALL');
  filterBulkRecords($('multipleDeleteRecords'), '', 'ALL');
  $('selectAllDeleteRecords').setAttribute('aria-pressed', 'false');
  updateMultipleDeleteSelection();
  $('multipleDeleteDialog').showModal();
}

function updateRecordAlertSelection() {
  const rows = [...$('recordAlertOptions').querySelectorAll('[data-alert-select]')];
  const selectedCount = rows.filter((row) => row.getAttribute('aria-pressed') === 'true').length;
  const hiddenSelectedCount = rows.filter((row) => row.hidden && row.getAttribute('aria-pressed') === 'true').length;
  const visible = rows.filter((row) => !row.hidden);
  const allVisibleSelected = visible.length > 0
    && visible.every((row) => row.getAttribute('aria-pressed') === 'true');
  $('selectedAlertRecordCount').textContent = hiddenSelectedCount
    ? `${selectedCount} selected (${hiddenSelectedCount} hidden by filters)`
    : `${selectedCount} selected`;
  $('selectAllAlertRecords').setAttribute('aria-pressed', String(allVisibleSelected));
  $('selectAllAlertRecords').disabled = visible.length === 0;
  $('recordAlertNoMatches').classList.toggle('hidden', visible.length > 0);
  const isBulk = $('recordAlertDialog').dataset.mode === 'bulk';
  $('saveRecordAlertsButton').disabled = isBulk && selectedCount === 0;
  const removeButton = $('removeRecordAlertButton');
  if (removeButton) {
    if (isBulk) {
      const selectedIds = new Set(
        rows
          .filter((row) => row.getAttribute('aria-pressed') === 'true')
          .map((row) => row.dataset.alertSelect),
      );
      const anyHasAlert = selectedIds.size > 0 && state.records.some((record) => (
        selectedIds.has(record._id) && Boolean(record.alertMessage)
      ));
      removeButton.classList.toggle('hidden', !anyHasAlert);
      removeButton.disabled = !anyHasAlert;
      removeButton.textContent = 'Remove alerts';
    } else {
      const singleId = $('recordAlertDialog').dataset.recordId;
      const singleRecord = state.records.find((record) => record._id === singleId);
      const hasAlert = Boolean(singleRecord?.alertMessage);
      removeButton.classList.toggle('hidden', !hasAlert);
      removeButton.disabled = !hasAlert;
      removeButton.textContent = 'Remove alert';
    }
  }
}

function filterRecordAlertOptions(query) {
  const recordsById = new Map(state.records.map((record) => [record._id, record]));
  const tableFilterIds = $('recordAlertUseTableFilters').checked
    ? new Set(visibleRecords().map((record) => record._id))
    : null;
  const statusFilter = $('recordAlertStatusFilter').value;
  const fromDate = $('recordAlertFromDate').value;
  $('recordAlertOptions').querySelectorAll('.multiple-print-row').forEach((row) => {
    const record = recordsById.get(row.dataset.recordId);
    if (!record) {
      row.hidden = true;
      return;
    }
    const matchesStatus = statusFilter === 'ALL'
      || (statusFilter === 'IN PROGRESS'
        ? isInProgressRecord(record)
        : recordStatus(record) === statusFilter);
    const registeredDate = record.createdAt ? new Date(record.createdAt) : null;
    const matchesFromDate = !fromDate || (
      registeredDate
      && !Number.isNaN(registeredDate.getTime())
      && localDateKey(registeredDate) >= fromDate
    );
    row.hidden = !matchesStatus
      || !matchesFromDate
      || !matchesRecordSearch(record, query)
      || (tableFilterIds && !tableFilterIds.has(record._id));
  });
}

function openRecordAlertDialog(record = null) {
  const dialog = $('recordAlertDialog');
  const bulkSelection = $('recordAlertBulkSelection');
  const isBulk = !record;
  dialog.dataset.mode = isBulk ? 'bulk' : 'single';
  delete dialog.dataset.recordId;
  bulkSelection.classList.toggle('hidden', !isBulk);

  if (record) {
    dialog.dataset.recordId = record._id;
    $('recordAlertTitle').textContent = `Alert for ${record.fullName}`;
    $('recordAlertDescription').textContent = 'This message appears at the top of this record’s public QR verification page.';
    $('recordAlertMessage').value = record.alertMessage || '';
    $('saveRecordAlertsButton').textContent = record.alertMessage ? 'Update alert' : 'Set alert';
  } else {
    $('recordAlertTitle').textContent = 'Set alert for multiple records';
    $('recordAlertDescription').textContent = 'Filter by status, registration date, or current table filters. Only matching records are shown.';
    $('recordAlertMessage').value = '';
    $('saveRecordAlertsButton').textContent = 'Apply alert';
    renderBulkRecordOptions($('recordAlertOptions'), state.records, 'data-alert-select');
    $('recordAlertSearch').value = '';
    $('recordAlertStatusFilter').value = 'ALL';
    $('recordAlertFromDate').value = '';
    $('recordAlertUseTableFilters').checked = true;
    filterRecordAlertOptions('');
    $('selectAllAlertRecords').setAttribute('aria-pressed', 'false');
  }
  updateRecordAlertSelection();
  dialog.showModal();
}

async function saveRecordAlerts(overrideMessage = null) {
  const dialog = $('recordAlertDialog');
  const isBulk = dialog.dataset.mode === 'bulk';
  const recordIds = isBulk
    ? [...$('recordAlertOptions').querySelectorAll('[data-alert-select][aria-pressed="true"]')]
      .map((row) => row.dataset.alertSelect)
    : [dialog.dataset.recordId].filter(Boolean);
  if (!recordIds.length) {
    showToast('Select at least one record to set an alert.', true);
    return;
  }

  const button = $('saveRecordAlertsButton');
  const removeButton = $('removeRecordAlertButton');
  const alertMessage = overrideMessage === null ? $('recordAlertMessage').value : overrideMessage;
  button.disabled = true;
  if (removeButton) removeButton.disabled = true;
  try {
    const result = await apiRequest('/api/records', {
      method: 'PATCH',
      body: JSON.stringify({ recordIds, alertMessage }),
    });
    const updatedIds = new Set(result.recordIds);
    state.records = state.records.map((record) => (
      updatedIds.has(record._id) ? { ...record, alertMessage: result.alertMessage } : record
    ));
    cacheRecordsOrNotify();
    renderRecords();
    dialog.close();
    showToast(result.alertMessage
      ? `${result.recordIds.length} record alert${result.recordIds.length === 1 ? '' : 's'} saved.`
      : `Alert${result.recordIds.length === 1 ? '' : 's'} cleared from ${result.recordIds.length} record${result.recordIds.length === 1 ? '' : 's'}.`);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    updateRecordAlertSelection();
  }
}

async function deleteSelectedRecords(event) {
  event.preventDefault();
  const recordIds = [...$('multipleDeleteRecords').querySelectorAll('[data-delete-select][aria-pressed="true"]')]
    .map((row) => row.dataset.deleteSelect);
  const button = $('submitMultipleDeletePasswordButton');
  const message = $('multipleDeleteMessage');
  if (!recordIds.length) return;
  button.disabled = true;
  message.textContent = '';
  try {
    const result = await apiRequest('/api/records', {
      method: 'DELETE',
      body: JSON.stringify({
        recordIds,
        password: $('multipleDeletePassword').value,
      }),
    });
    const deletedIds = new Set(result.recordIds);
    state.records = state.records.filter((record) => !deletedIds.has(record._id));
    state.recordsLoaded = true;
    cacheRecordsOrNotify();
    renderRecords();
    $('multipleDeletePasswordDialog').close();
    $('multipleDeleteDialog').close();
    showToast(`${result.recordIds.length} voter record${result.recordIds.length === 1 ? '' : 's'} and associated histor${result.recordIds.length === 1 ? 'y' : 'ies'} deleted.`);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
    updateMultipleDeleteSelection();
  }
}

function animateToolbarAction(button) {
  button.classList.remove('is-activated');
  void button.offsetWidth;
  button.classList.add('is-activated');
  window.setTimeout(() => button.classList.remove('is-activated'), 400);
}

async function backupRecords() {
  const button = $('backupRecordsButton');
  animateToolbarAction(button);
  button.disabled = true;
  button.classList.add('is-working');
  try {
    if (!await loadRecords({ force: true })) return;
    const exportedAt = new Date();
    const backup = {
      application: 'Voterlist System',
      formatVersion: 1,
      exportedAt: exportedAt.toISOString(),
      recordCount: state.records.length,
      records: state.records,
    };
    const blob = new Blob([`${JSON.stringify(backup, null, 2)}\n`], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `voterlist-backup-${exportedAt.toISOString().replace(/[:.]/g, '-')}.json`;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Downloaded JSON backup with ${state.records.length} records.`);
  } catch (error) {
    console.error('Could not download voterlist backup:', error);
    showToast('Could not create the JSON backup. Please try again.', true);
  } finally {
    button.disabled = false;
    button.classList.remove('is-working');
  }
}

async function previewVoterlistImport() {
  const fileInput = $('importRecordsFile');
  const preview = $('importRecordsPreview');
  const previewMessage = $('importRecordsPreviewMessage');
  const message = $('importRecordsMessage');
  const button = $('importRecordsButton');
  state.pendingVoterlistImport = null;
  state.voterlistImportPreview = null;
  state.voterlistImportCompleted = false;
  state.voterlistImportInProgress = false;
  button.disabled = true;
  preview.classList.add('hidden');
  $('importRecordsCounts').replaceChildren();
  previewMessage.textContent = '';
  message.textContent = '';
  const file = fileInput.files[0];
  if (!file) return;
  if (file.size > 1_000_000) {
    message.textContent = 'The JSON backup must be smaller than 1 MB.';
    return;
  }
  try {
    const backup = JSON.parse(await file.text());
    if (backup?.application !== 'Voterlist System'
      || backup.formatVersion !== 1
      || !Array.isArray(backup.records)
      || backup.records.length < 1
      || backup.records.length > 1000
      || backup.recordCount !== backup.records.length) {
      throw new Error('This is not a valid Voterlist System JSON backup or its record count does not match.');
    }
    previewMessage.textContent = 'Validating every record against the database…';
    preview.classList.remove('hidden');
    const validation = await apiRequest('/api/import-records', {
      method: 'POST',
      body: JSON.stringify({ action: 'preview', backup }),
    });
    state.pendingVoterlistImport = backup;
    state.voterlistImportPreview = validation;
    previewMessage.textContent = `${file.name} — ${validation.counts.total} records checked. Select a count to compare records side by side.`;
    renderVoterlistImportCounts(validation.counts);
    button.disabled = validation.counts.new + validation.counts.changed === 0 || validation.counts.invalid > 0;
    if (validation.counts.invalid > 0) {
      message.textContent = 'Fix invalid records or QR token conflicts before importing.';
    } else if (validation.counts.new === 0) {
      message.textContent = validation.counts.changed === 0
        ? 'No new or changed records to import.'
        : '';
    }
  } catch (error) {
    message.textContent = error instanceof SyntaxError
      ? 'The selected file is not valid JSON.'
      : error.message;
    preview.classList.add('hidden');
  }
}

function renderVoterlistImportCounts(counts) {
  const countCards = [
    { key: 'total', label: 'Total records', value: counts.total },
    { key: 'new', label: 'New unique NINs', value: counts.new },
    { key: 'changed', label: 'Changed matches · update', value: counts.changed },
    { key: 'unchanged', label: 'Unchanged matches · keep', value: counts.unchanged },
    { key: 'duplicate-file', label: 'Duplicates in file', value: counts.duplicateFile },
    { key: 'invalid', label: 'Invalid / conflicts', value: counts.invalid },
  ];
  $('importRecordsCounts').innerHTML = countCards.map((card) => `
    <button class="import-count-card import-count-${card.key}" type="button" data-import-category="${card.key}" aria-label="Show ${escapeHtml(card.label)}: ${card.value}">
      <span>${escapeHtml(card.label)}</span><strong>${card.value}</strong>
    </button>
  `).join('');
}

function formatImportValue(value) {
  if (value === undefined || value === null || value === '') return '—';
  if (Array.isArray(value) || typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function renderImportRecordComparison(record, heading, message = '', changedFields = new Set()) {
  const fields = [
    ['Full name', 'fullName'],
    ['NIN', 'nin'],
    ['Mobile', 'mobile'],
    ['Date of birth (AD)', 'dobAd'],
    ['Date of birth (BS)', 'dobBs'],
    ['Status', 'status'],
    ['Voter-list number', 'voterListNumber'],
    ['Abedan number', 'abedanNumber'],
    ['Notes', 'notes'],
    ['QR token', 'qrToken'],
    ['Created', 'createdAt'],
  ];
  const content = record
    ? `<dl class="import-record-fields">${fields.map(([label, key]) => `
        <div class="${changedFields.has(key) ? 'is-changed' : ''}"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(formatImportValue(record[key]))}</dd></div>
      `).join('')}</dl>`
    : `<p class="muted small-text">${escapeHtml(message || 'No matching database record.')}</p>`;
  return `<section class="import-record-column"><h3>${escapeHtml(heading)}</h3>${content}</section>`;
}

function showVoterlistImportDetails(category) {
  const preview = state.voterlistImportPreview;
  const backup = state.pendingVoterlistImport;
  if (!preview || !backup) return;
  const categoryLabels = {
    total: 'All records',
    new: 'New unique NINs',
    changed: 'Changed matching records',
    unchanged: 'Unchanged matching records',
    'duplicate-file': 'Duplicate entries in the JSON file',
    invalid: 'Invalid records or conflicts',
  };
  const items = category === 'total'
    ? preview.items
    : preview.items.filter((item) => item.category === category);
  $('importRecordsDetailsTitle').textContent = `${categoryLabels[category]} (${items.length})`;
  $('importRecordsDetailsContent').innerHTML = items.map((item) => {
    const imported = backup.records[item.index];
    let leftRecord = item.existingRecord;
    let leftHeading = 'Current database record';
    let leftMessage = '';
    if (item.category === 'duplicate-file') {
      leftRecord = item.comparisonRecord;
      leftHeading = `First copy · JSON record ${(item.duplicateOfIndex ?? 0) + 1}`;
    } else if (item.category === 'new') {
      leftHeading = 'Database';
      leftMessage = 'No existing NIN. This record will be added.';
    } else if (item.category === 'changed') {
      leftHeading = 'Current database record';
    } else if (!leftRecord) {
      leftHeading = 'Validation';
      leftMessage = item.reason;
    }
    const changedFields = new Set((item.changes || []).map((change) => change.field));
    const changedFieldLabels = {
      fullName: 'Full name',
      dobAd: 'Date of birth (AD)',
      dobBs: 'Date of birth (BS)',
      mobile: 'Mobile',
      status: 'Status',
      notes: 'Notes',
      alertMessage: 'QR page alert',
      abedanNumber: 'Abedan number',
      voterListNumber: 'Voter-list number',
    };
    const changedFieldNames = [...changedFields]
      .map((field) => changedFieldLabels[field] || field)
      .join(', ');
    return `
      <article class="import-record-comparison">
        <p class="import-record-reason">JSON record ${item.index + 1}: ${escapeHtml(item.reason)}</p>
        ${changedFields.size ? `<p class="import-changed-fields">Changed fields: ${escapeHtml(changedFieldNames)}</p>` : ''}
        <div class="import-record-columns">
          ${renderImportRecordComparison(leftRecord, leftHeading, leftMessage, changedFields)}
          ${renderImportRecordComparison(imported, 'Record from JSON file', '', changedFields)}
        </div>
      </article>
    `;
  }).join('') || '<p class="muted">No records in this category.</p>';
  $('importRecordsDetailsDialog').showModal();
}

function confirmVoterlistImport() {
  const counts = state.voterlistImportPreview?.counts;
  if (!counts) return Promise.resolve(false);
  $('importRecordsConfirmSummary').textContent = `${counts.new} new records will be added, ${counts.changed} matching records will be updated, and ${counts.unchanged} matching records will stay unchanged. ${counts.duplicateFile} duplicate file entries will be skipped.`;
  return new Promise((resolve) => {
    state.importConfirmationResolve = resolve;
    $('importRecordsConfirmDialog').showModal();
  });
}

function resolveVoterlistImportConfirmation(confirmed) {
  const resolve = state.importConfirmationResolve;
  state.importConfirmationResolve = null;
  if (resolve) resolve(confirmed);
  if ($('importRecordsConfirmDialog').open) $('importRecordsConfirmDialog').close();
}

async function importVoterlistData(event) {
  event.preventDefault();
  if (!state.pendingVoterlistImport) return;
  const button = $('importRecordsButton');
  button.disabled = true;
  const confirmed = await confirmVoterlistImport();
  if (!confirmed) {
    button.disabled = false;
    return;
  }
  const cancelButton = $('cancelImportRecordsButton');
  const fileInput = $('importRecordsFile');
  const message = $('importRecordsMessage');
  state.voterlistImportInProgress = true;
  button.disabled = true;
  cancelButton.disabled = true;
  fileInput.disabled = true;
  message.textContent = '';
  try {
    const result = await apiRequest('/api/import-records', {
      method: 'POST',
      body: JSON.stringify({ action: 'import', mode: 'add-and-update', backup: state.pendingVoterlistImport }),
    });
    state.voterlistImportCompleted = true;
    const summary = `Import complete: ${result.added} added, ${result.updated} updated, ${result.unchanged} unchanged; ${result.duplicateFile} duplicate entries skipped.`;
    $('recordsSearch').value = '';
    $('datePeriodFilter').value = 'ALL';
    $('updatedDatePeriod').value = 'ALL';
    $('registrationDateFilter').value = '';
    $('updatedDateFilter').value = '';
    $('registrationSort').value = 'NEWEST';
    state.selectedStatusFilter = 'ALL';
    state.showAlertRecordsOnly = false;
    $('importRecordsDialog').close();
    setTab('records');
    const refreshed = await loadRecords({ force: true });
    if (refreshed) {
      showToast(summary);
    } else {
      showToast(`${summary} The database was updated, but the records list could not be refreshed.`, true);
    }
  } catch (error) {
    message.textContent = error.message;
  } finally {
    state.voterlistImportInProgress = false;
    cancelButton.disabled = false;
    fileInput.disabled = false;
    button.disabled = !state.pendingVoterlistImport || state.voterlistImportCompleted;
  }
}

function resetVoterlistImport() {
  if (state.importConfirmationResolve) resolveVoterlistImportConfirmation(false);
  state.pendingVoterlistImport = null;
  state.voterlistImportPreview = null;
  state.voterlistImportCompleted = false;
  state.voterlistImportInProgress = false;
  $('importRecordsForm').reset();
  $('importRecordsPreview').classList.add('hidden');
  $('importRecordsPreviewMessage').textContent = '';
  $('importRecordsCounts').replaceChildren();
  $('importRecordsMessage').textContent = '';
  $('importRecordsButton').disabled = true;
}

function renderPublicRecord(record) {
  const status = recordStatus(record);
  const number = recordNumber(record);
  const statusMessage = status === 'DONE'
    ? number.value !== '—'
      ? `तपाईंको मतदाता सूची तयार भइसकेको छ। ${number.label}: ${number.value}`
      : 'तपाईंको मतदाता सूची तयार भइसकेको छ। नम्बरका लागि कृपया हामीलाई सम्पर्क गर्नुहोस्।'
    : status === 'PENDING'
      ? 'राष्ट्रिय परिचयपत्र अनलाइन भइसकेको छ। १–२ दिनभित्र मतदाता सूचीसम्बन्धी सन्देश नआएमा कृपया हामीलाई सम्पर्क गर्नुहोस्।'
      : 'राष्ट्रिय परिचयपत्र अनलाइन भएको छैन। अनलाइन भएपछि तपाईंको मोबाइलमा सन्देश प्राप्त हुनेछ।';
  $('verifyContent').innerHTML = `
    ${record.alertMessage ? `<aside class="verify-alert-notice" role="note"><strong>Important notice</strong><p>${escapeHtml(record.alertMessage)}</p></aside>` : ''}
    <h1>${escapeHtml(record.fullName)}</h1>
    <p>${statusPill(status)}</p>
    <div class="verify-status-message verify-status-${status.toLowerCase().replace(/\s+/g, '-')}" role="status">
      <strong>${escapeHtml(statusMessage)}</strong>
      ${status === 'PENDING'
        ? '<span>सम्पर्क: 9842101229</span><span>WhatsApp: 9804090881</span>'
        : status === 'DONE' ? '<span>सम्पर्क: 9842101229</span>' : ''}
    </div>
    <div class="verify-fields">
      <div class="verify-field"><span>NID / NIN</span><strong>${escapeHtml(record.nin)}</strong></div>
      <div class="verify-field"><span>Mobile number</span><strong>${escapeHtml(record.mobile)}</strong></div>
      <div class="verify-field"><span>Date of birth (AD)</span><strong>${escapeHtml(record.dobAd)}</strong></div>
      <div class="verify-field"><span>Date of birth (BS)</span><strong>${escapeHtml(record.dobBs)}</strong></div>
      ${status === 'DONE' ? `<div class="verify-field verify-number-field"><span>${escapeHtml(number.label)}</span><strong>${escapeHtml(number.value)}</strong></div>` : ''}
      <div class="verify-field"><span>Notes</span><strong>${escapeHtml(record.notes || '—')}</strong></div>
      <div class="verify-field"><span>Created</span><strong>${escapeHtml(formatDate(record.createdAt))}</strong></div>
    </div>
  `;
}

async function refreshPublicVerification() {
  if (!state.publicVerificationCode || state.publicRecordRequest) return state.publicRecordRequest;
  const button = $('refreshPublicRecordButton');
  const content = $('verifyContent');
  button.disabled = true;
  button.classList.add('is-refreshing');
  content.setAttribute('aria-busy', 'true');
  const request = (async () => {
    try {
      const { record } = await apiRequest(`/api/public-record?code=${encodeURIComponent(state.publicVerificationCode)}`, {
        cache: 'no-store',
      });
      renderPublicRecord(record);
    } catch (error) {
      $('verifyContent').innerHTML = `<p class="message">${escapeHtml(error.message)}</p>`;
    }
  })();
  state.publicRecordRequest = request;
  try {
    await request;
  } finally {
    if (state.publicRecordRequest === request) state.publicRecordRequest = null;
    button.disabled = false;
    button.classList.remove('is-refreshing');
    content.removeAttribute('aria-busy');
  }
}

async function showPublicVerification(code) {
  state.publicVerificationCode = code;
  setScreen('verifyScreen');
  updateVerificationInstallNotice();
  $('refreshPublicRecordButton').addEventListener('click', () => void refreshPublicVerification());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && isInstalledAsApp() && !$('verifyScreen').classList.contains('hidden')) {
      void refreshPublicVerification();
    }
  });
  await refreshPublicVerification();
}

function wireRecordEntryFields(form, entryType) {
  form.elements.nin.addEventListener('input', (event) => formatNinInput(event.currentTarget));
  form.elements.mobile.addEventListener('input', (event) => {
    event.currentTarget.value = event.currentTarget.value.replace(/\D/g, '').slice(0, 10);
  });
  form.elements.fullName.addEventListener('input', (event) => {
    const input = event.currentTarget;
    const caret = input.selectionStart;
    const rawValue = input.value;
    const value = rawValue.replace(/[^\p{L}\p{M}. ]/gu, '').toUpperCase();
    const normalizedPrefix = caret === null
      ? ''
      : rawValue.slice(0, caret).replace(/[^\p{L}\p{M}. ]/gu, '').toUpperCase();
    input.value = value;
    if (caret !== null) {
      const position = Math.min(normalizedPrefix.length, value.length);
      input.setSelectionRange(position, position);
    }
  });
  form.elements.dobAd.addEventListener('input', (event) => {
    formatIsoDateInput(event.currentTarget);
    syncDatePair('ad', false, form);
  });
  form.elements.dobBs.addEventListener('input', (event) => {
    formatIsoDateInput(event.currentTarget);
    syncDatePair('bs', false, form);
  });
  form.elements.dobAd.addEventListener('change', () => syncDatePair('ad', true, form));
  form.elements.dobBs.addEventListener('change', () => syncDatePair('bs', true, form));
  if (entryType === 'old') {
    form.elements.registeredDate.addEventListener('input', (event) => formatIsoDateInput(event.currentTarget));
  }
}

function wireRecordEntryForm(form, entryType) {
  form.addEventListener('submit', (event) => handleCreateRecord(event, entryType));
  wireRecordEntryFields(form, entryType);
}

async function initializeApp() {
  wireAppInstallation();
  const url = new URL(window.location.href);
  const routeCode = window.location.pathname.match(/^\/verify\/([^/]+)\/?$/)?.[1];
  const publicCode = url.searchParams.get('verify') || (routeCode ? decodeURIComponent(routeCode) : '');
  if (publicCode) {
    await showPublicVerification(publicCode);
    return;
  }

  loadRecordColumnPreferences();
  renderRecordColumnSettings();
  loadCachedWorkspaceSettings();
  const scrollTableRowsFromPageWhitespace = (event) => {
    if (!event.deltaY || !document.querySelector('.content').classList.contains('records-view')) return;
    if (event.target.closest('dialog[open], .table-scroll')) return;
    event.preventDefault();
    const tableScroll = document.querySelector(`#tab-${state.currentTab} .table-scroll`);
    if (!tableScroll) return;
    const delta = event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? event.deltaY * 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? event.deltaY * tableScroll.clientHeight
        : event.deltaY;
    tableScroll.scrollTop += delta;
  };
  document.addEventListener('wheel', scrollTableRowsFromPageWhitespace, { capture: true, passive: false });
  document.addEventListener('keydown', (event) => {
    const tableContent = document.querySelector('.content');
    if (!tableContent.classList.contains('records-view') || event.altKey || event.ctrlKey || event.metaKey) return;
    if ($('appScreen').classList.contains('hidden') || document.querySelector('dialog[open]')) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const tableScroll = document.querySelector(`#tab-${state.currentTab} .table-scroll`);
    if (!tableScroll) return;
    const distance = 40;
    if (event.key === 'ArrowDown') tableScroll.scrollTop += distance;
    else if (event.key === 'ArrowUp') tableScroll.scrollTop -= distance;
    else if (event.key === 'ArrowRight') tableScroll.scrollLeft += distance;
    else if (event.key === 'ArrowLeft') tableScroll.scrollLeft -= distance;
    else return;
    event.preventDefault();
  }, { capture: true });
  $('loginForm').addEventListener('submit', handleLogin);
  wireRecordEntryForm($('recordForm'), 'standard');
  wireRecordEntryForm($('oldRecordForm'), 'old');
  $('updateConfirmText').addEventListener('input', (event) => {
    $('saveRecordButton').disabled = (state.editingRecordId || state.preVoterlistEditingId)
      ? event.currentTarget.value !== 'UPDATE'
      : false;
  });
  $('cancelEditButton').addEventListener('click', () => {
    resetRecordForm();
    setTab('entry');
  });
  $('settingsButton').addEventListener('click', () => {
    renderSettingsAccess();
    $('settingsDialog').showModal();
  });
  $('openImportRecordsButton').addEventListener('click', () => {
    resetVoterlistImport();
    $('importRecordsDialog').showModal();
  });
  $('cancelImportRecordsButton').addEventListener('click', () => $('importRecordsDialog').close());
  $('importRecordsDialog').querySelector('.dialog-close-form').addEventListener('submit', (event) => {
    if (state.voterlistImportInProgress) event.preventDefault();
  });
  $('importRecordsDialog').addEventListener('cancel', (event) => {
    if (state.voterlistImportInProgress) event.preventDefault();
  });
  $('importRecordsDialog').addEventListener('close', resetVoterlistImport);
  $('importRecordsFile').addEventListener('change', () => void previewVoterlistImport());
  $('importRecordsCounts').addEventListener('click', (event) => {
    const button = event.target.closest('[data-import-category]');
    if (button) showVoterlistImportDetails(button.dataset.importCategory);
  });
  $('closeImportRecordsDetailsButton').addEventListener('click', () => $('importRecordsDetailsDialog').close());
  $('confirmImportRecordsButton').addEventListener('click', () => resolveVoterlistImportConfirmation(true));
  $('cancelImportConfirmButton').addEventListener('click', () => resolveVoterlistImportConfirmation(false));
  $('importRecordsConfirmDialog').addEventListener('cancel', (event) => {
    event.preventDefault();
    resolveVoterlistImportConfirmation(false);
  });
  $('importRecordsConfirmDialog').addEventListener('close', () => {
    if (state.importConfirmationResolve) resolveVoterlistImportConfirmation(false);
  });
  $('openPasswordDialogButton').addEventListener('click', () => {
    $('passwordMessage').textContent = '';
    $('passwordDialog').showModal();
  });
  $('openWorkspaceSettingsButton').addEventListener('click', () => {
    $('hideEntryTab').checked = state.workspaceSettings.hideEntryTab;
    $('hideOldEntryTab').checked = state.workspaceSettings.hideOldEntryTab;
    $('hideDatabaseTab').checked = state.workspaceSettings.hideDatabaseTab;
    $('hidePrintMultipleButton').checked = state.workspaceSettings.hidePrintMultipleButton;
    $('hideSinglePrintButton').checked = state.workspaceSettings.hideSinglePrintButton;
    $('hideDeleteMultipleButton').checked = state.workspaceSettings.hideDeleteMultipleButton;
    $('hideRecordDeleteButton').checked = state.workspaceSettings.hideRecordDeleteButton;
    $('hideVisitRecordQrLink').checked = state.workspaceSettings.hideVisitRecordQrLink;
    $('workspaceSettingsDialog').showModal();
  });
  $('openRetrySettingsButton').addEventListener('click', () => {
    $('automaticStatusRetries').value = String(state.workspaceSettings.automaticStatusRetries);
    $('retrySettingsMessage').textContent = '';
    $('retrySettingsDialog').showModal();
  });
  $('openCheckAllConcurrencyButton').addEventListener('click', () => {
    $('checkAllConcurrency').value = String(state.workspaceSettings.checkAllConcurrency);
    $('checkAllConcurrencyMessage').textContent = '';
    $('checkAllConcurrencyDialog').showModal();
  });
  $('openCheckAllParallelCountButton').addEventListener('click', () => {
    $('checkAllParallelCount').value = String(state.workspaceSettings.checkAllParallelCount);
    $('checkAllParallelCountMessage').textContent = '';
    $('checkAllParallelCountDialog').showModal();
  });
  $('workspacePasswordForm').addEventListener('submit', verifyWorkspaceAdminPassword);
  $('settingsSignOutButton').addEventListener('click', () => void signOutFromSettings());
  $('recordColumnsOptions').addEventListener('click', saveColumnSettings);
  $('workspaceSettingsForm').addEventListener('submit', saveWorkspaceSettings);
  $('retrySettingsForm').addEventListener('submit', saveRetrySettings);
  $('checkAllConcurrencyForm').addEventListener('submit', saveCheckAllConcurrency);
  $('checkAllParallelCountForm').addEventListener('submit', saveCheckAllParallelCount);
  $('passwordForm').addEventListener('submit', handlePasswordChange);
  $('passwordForm').querySelectorAll('[data-password-toggle]').forEach((toggle) => {
    toggle.addEventListener('click', () => {
      const input = $(toggle.dataset.passwordToggle);
      const isVisible = input.type === 'text';
      input.type = isVisible ? 'password' : 'text';
      toggle.setAttribute('aria-pressed', String(!isVisible));
      const label = input.labels[0]?.textContent.trim() || 'password';
      toggle.setAttribute('aria-label', `${isVisible ? 'Show' : 'Hide'} ${label.toLocaleLowerCase()}`);
      toggle.title = `${isVisible ? 'Show' : 'Hide'} password`;
    });
  });
  const closeSettingsSession = () => {
    document.querySelectorAll('.settings-flow-dialog[open]').forEach((dialog) => dialog.close());
    state.settingsUnlocked = false;
    renderSettingsAccess();
  };
  $('cancelSettingsButton').addEventListener('click', closeSettingsSession);
  $('cancelPasswordButton').addEventListener('click', () => $('passwordDialog').close());
  $('cancelWorkspaceSettingsButton').addEventListener('click', () => $('workspaceSettingsDialog').close());
  $('cancelRetrySettingsButton').addEventListener('click', () => $('retrySettingsDialog').close());
  $('cancelCheckAllConcurrencyButton').addEventListener('click', () => $('checkAllConcurrencyDialog').close());
  $('cancelCheckAllParallelCountButton').addEventListener('click', () => $('checkAllParallelCountDialog').close());
  document.querySelectorAll('[data-settings-back]').forEach((button) => {
    button.addEventListener('click', () => {
      const dialog = button.closest('dialog');
      if (!dialog) return;
      if (dialog.id === 'settingsDialog') {
        closeSettingsSession();
        return;
      }
      dialog.close();
      if (state.settingsUnlocked && !$('settingsDialog').open) $('settingsDialog').showModal();
    });
  });
  $('closeRegistrationAnalyticsButton').addEventListener('click', () => $('registrationAnalyticsDialog').close());
  $('registrationAnalyticsDialog').addEventListener('click', (event) => {
    if (event.target === $('registrationAnalyticsDialog')) $('registrationAnalyticsDialog').close();
  });
  $('printRecordDetailsButton').addEventListener('click', () => {
    const record = state.records.find((item) => item._id === $('recordDetailsDialog').dataset.recordId);
    if (record) printRecord(record);
  });
  $('closeStatusCheckResponseButton').addEventListener('click', () => $('statusCheckResponseDialog').close());
  $('closeNinStatusCheckResponseButton').addEventListener('click', () => $('ninStatusCheckResponseDialog').close());
  $('ninStatusCheckResponseDialog').addEventListener('click', (event) => {
    if (event.target === $('ninStatusCheckResponseDialog')) $('ninStatusCheckResponseDialog').close();
  });
  $('ninStatusCheckResponseDialog').addEventListener('close', () => {
    if (state.activeNinStatusChecks.size) return;
    window.clearTimeout(state.individualNinCheckOpenTimer);
    state.individualNinCheckOpenTimer = null;
    state.individualNinCheckResults = [];
    renderRecords();
  });
  $('refreshNinSingleCaptchaButton').addEventListener('click', () => {
    void loadNinSingleCaptcha({ focusInput: true });
  });
  $('ninSingleCaptchaInput').addEventListener('input', () => {
    updateNinSingleCaptchaControls();
  });
  $('ninSingleCaptchaForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const code = $('ninSingleCaptchaInput').value.trim();
    if (!code || !state.ninSingleCaptchaImage) return;
    saveNinCaptcha(code, state.ninSingleCaptchaCookies);
    state.ninSingleCaptchaImage = '';
    const waitingRecords = state.individualNinCheckResults
      .filter((item) => item.needsCaptcha && item.record)
      .map((item) => item.record);
    if (!waitingRecords.length) {
      renderIndividualNinCheckResults();
      return;
    }
    for (const record of waitingRecords) {
      void checkNinRecordStatus(record, null, { openImmediately: true, forceRun: true });
    }
  });
  $('latestNinCheckResponseContent').addEventListener('click', (event) => {
    const retryButton = event.target.closest('[data-retry-nin-check]');
    if (!retryButton) return;
    const record = state.records.find((item) => item._id === retryButton.dataset.retryNinCheck);
    if (!record) return;
    void checkNinRecordStatus(record, null, { openImmediately: true, forceRun: true });
  });
  $('latestCheckResponseContent').addEventListener('click', (event) => {
    const retryButton = event.target.closest('[data-retry-check]');
    if (!retryButton) return;
    const record = state.records.find((item) => item._id === retryButton.dataset.retryCheck);
    if (!record) return;
    state.retryingIndividualChecks.add(record._id);
    window.clearTimeout(state.individualCheckOpenTimer);
    state.individualCheckOpenTimer = null;
    state.individualCheckResults = state.individualCheckResults
      .filter((item) => item.record?._id !== record._id);
    void checkRecordStatus(record, null).finally(() => {
      state.retryingIndividualChecks.delete(record._id);
      if ($('statusCheckResponseDialog').open) renderIndividualCheckResults();
    });
  });
  $('retryUnavailableChecksButton').addEventListener('click', async () => {
    const recordIds = state.individualCheckResults
      .filter((result) => !result.pending && isExactNidServerUnavailableResponse(result))
      .map((result) => result.record?._id)
      .filter((recordId) => recordId && !state.activeStatusChecks.has(recordId));
    const retries = recordIds
      .map((recordId) => state.records.find((item) => item._id === recordId))
      .filter(Boolean);
    if (!retries.length) return;
    state.retryingUnavailableChecks = true;
    for (const record of retries) state.retryingIndividualChecks.add(record._id);
    const retryRecordIds = new Set(retries.map((record) => record._id));
    state.individualCheckResults = state.individualCheckResults
      .filter((result) => !retryRecordIds.has(result.record?._id));
    renderIndividualCheckResults();
    try {
      await Promise.all(retries.map((record) => checkRecordStatus(record, null)));
    } finally {
      state.retryingUnavailableChecks = false;
      for (const record of retries) state.retryingIndividualChecks.delete(record._id);
      if ($('statusCheckResponseDialog').open) renderIndividualCheckResults();
    }
  });
  $('statusCheckResponseDialog').addEventListener('click', (event) => {
    if (event.target === $('statusCheckResponseDialog')) $('statusCheckResponseDialog').close();
  });
  $('statusCheckResponseDialog').addEventListener('close', () => {
    if (state.activeStatusChecks.size) return;
    window.clearTimeout(state.individualCheckOpenTimer);
    state.individualCheckOpenTimer = null;
    state.individualCheckResults = [];
    renderRecords();
  });
  $('visitRecordQrButton').addEventListener('click', () => {
    const record = state.records.find((item) => item._id === $('recordDetailsDialog').dataset.recordId);
    if (!record?.qrToken) {
      showToast('This record does not have a QR verification link.', true);
      return;
    }
    window.open(verificationUrl(record), '_blank', 'noopener,noreferrer');
  });
  $('recordUpdatesButton').addEventListener('click', () => void openRecordUpdatesHistory());
  $('closeRecordUpdatesButton').addEventListener('click', () => $('recordUpdatesDialog').close());
  $('recordUpdatesDialog').addEventListener('click', (event) => {
    if (event.target === $('recordUpdatesDialog')) $('recordUpdatesDialog').close();
  });
  $('editRecordButton').addEventListener('click', () => {
    const record = state.records.find((item) => item._id === $('recordDetailsDialog').dataset.recordId);
    if (record) beginRecordEdit(record);
  });
  $('preVoterlistBody').addEventListener('click', (event) => {
    const button = event.target.closest('[data-pre-voterlist-action]');
    if (button) {
      const record = findPreVoterlistRecord(button.dataset.recordId);
      if (!record) return;
      if (button.dataset.preVoterlistAction === 'entry') beginPreVoterlistEntry(record);
      if (button.dataset.preVoterlistAction === 'note') openPreVoterlistNote(record);
      return;
    }
    const row = event.target.closest('tr[data-record-id]');
    if (!row) return;
    const record = findPreVoterlistRecord(row.dataset.recordId);
    if (record) openPreVoterlistDetails(record);
  });
  $('preVoterlistBody').addEventListener('keydown', (event) => {
    if (!['Enter', ' '].includes(event.key) || event.target.closest('[data-pre-voterlist-action]')) return;
    const row = event.target.closest('tr[data-record-id]');
    if (!row) return;
    event.preventDefault();
    const record = findPreVoterlistRecord(row.dataset.recordId);
    if (record) openPreVoterlistDetails(record);
  });
  $('preVoterlistNoteForm').addEventListener('submit', (event) => void savePreVoterlistNote(event));
  $('cancelPreVoterlistNoteButton').addEventListener('click', () => $('preVoterlistNoteDialog').close());
  $('preVoterlistNoteDialog').addEventListener('click', (event) => {
    if (event.target === $('preVoterlistNoteDialog')) $('preVoterlistNoteDialog').close();
  });
  $('preVoterlistEntryButton').addEventListener('click', () => {
    const record = findPreVoterlistRecord($('preVoterlistDetailsDialog').dataset.recordId);
    if (record) beginPreVoterlistEntry(record);
  });
  $('closePreVoterlistDetailsButton').addEventListener('click', () => $('preVoterlistDetailsDialog').close());
  $('preVoterlistDetailsDialog').addEventListener('click', (event) => {
    if (event.target === $('preVoterlistDetailsDialog')) $('preVoterlistDetailsDialog').close();
  });
  $('recordDetailsDialog').addEventListener('click', (event) => {
    if (event.target === $('recordDetailsDialog')) $('recordDetailsDialog').close();
  });
  $('settingsDialog').addEventListener('click', (event) => {
    if (event.target === $('settingsDialog')) $('settingsDialog').close();
  });
  $('settingsDialog').addEventListener('close', () => {
    state.settingsUnlocked = false;
    renderSettingsAccess();
  });
  $('passwordDialog').addEventListener('click', (event) => {
    if (event.target === $('passwordDialog')) $('passwordDialog').close();
  });
  $('workspaceSettingsDialog').addEventListener('click', (event) => {
    if (event.target === $('workspaceSettingsDialog')) $('workspaceSettingsDialog').close();
  });
  $('retrySettingsDialog').addEventListener('click', (event) => {
    if (event.target === $('retrySettingsDialog')) $('retrySettingsDialog').close();
  });
  $('recordsSearch').addEventListener('input', renderRecords);
  $('preVoterlistSearch').addEventListener('input', renderPreVoterlist);
  $('preVoterlistDateFilter').addEventListener('input', (event) => {
    formatIsoDateInput(event.currentTarget);
    renderPreVoterlist();
  });
  $('preVoterlistDateFilter').addEventListener('change', (event) => {
    const date = event.currentTarget.value.trim();
    if (date && !isValidBsDate(date)) {
      showToast('Enter a valid Nepali date (BS) as YYYY-MM-DD.', true);
    }
  });
  $('openPreVoterlistDatePicker').addEventListener('click', openPreVoterlistDatePicker);
  $('preVoterlistSort').addEventListener('change', renderPreVoterlist);
  $('preVoterlistStatusFilters').addEventListener('click', (event) => {
    const button = event.target.closest('[data-status]');
    if (!button) return;
    state.preVoterlistStatusFilter = button.dataset.status;
    renderPreVoterlist();
  });
  $('syncPreVoterlistButton').addEventListener('click', () => void loadPreVoterlist({ force: true }));
  $('deleteRecordForm').addEventListener('submit', handleDeleteRecord);
  $('cancelDeleteRecordButton').addEventListener('click', () => $('deleteRecordDialog').close());
  $('deleteRecordDialog').addEventListener('close', () => {
    $('deleteRecordForm').reset();
    $('deleteRecordMessage').textContent = '';
    delete $('deleteRecordDialog').dataset.recordId;
  });
  $('deleteRecordDialog').addEventListener('click', (event) => {
    if (event.target === $('deleteRecordDialog')) $('deleteRecordDialog').close();
  });
  $('backupRecordsButton').addEventListener('click', () => void backupRecords());
  $('importRecordsForm').addEventListener('submit', (event) => void importVoterlistData(event));
  $('printMultipleButton').addEventListener('click', () => {
    animateToolbarAction($('printMultipleButton'));
    openMultiplePrintDialog();
  });
  $('manageRecordAlertsButton').addEventListener('click', () => {
    animateToolbarAction($('manageRecordAlertsButton'));
    openRecordAlertDialog();
  });
  $('recordAlertSearch').addEventListener('input', (event) => {
    filterRecordAlertOptions(event.currentTarget.value);
    updateRecordAlertSelection();
  });
  $('recordAlertStatusFilter').addEventListener('change', () => {
    filterRecordAlertOptions($('recordAlertSearch').value);
    updateRecordAlertSelection();
  });
  $('recordAlertFromDate').addEventListener('change', () => {
    filterRecordAlertOptions($('recordAlertSearch').value);
    updateRecordAlertSelection();
  });
  $('recordAlertUseTableFilters').addEventListener('change', () => {
    filterRecordAlertOptions($('recordAlertSearch').value);
    updateRecordAlertSelection();
  });
  $('recordAlertOptions').addEventListener('click', (event) => {
    const row = event.target.closest('[data-alert-select]');
    if (!row) return;
    row.setAttribute('aria-pressed', String(row.getAttribute('aria-pressed') !== 'true'));
    updateRecordAlertSelection();
  });
  $('selectAllAlertRecords').addEventListener('click', (event) => {
    const shouldSelect = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    $('recordAlertOptions').querySelectorAll('[data-alert-select]').forEach((row) => {
      if (!row.hidden) row.setAttribute('aria-pressed', String(shouldSelect));
    });
    updateRecordAlertSelection();
  });
  $('saveRecordAlertsButton').addEventListener('click', () => void saveRecordAlerts());
  $('removeRecordAlertButton').addEventListener('click', () => void saveRecordAlerts(''));
  $('cancelRecordAlertButton').addEventListener('click', () => $('recordAlertDialog').close());
  $('recordAlertDialog').addEventListener('click', (event) => {
    if (event.target === $('recordAlertDialog')) $('recordAlertDialog').close();
  });
  $('multiplePrintSearch').addEventListener('input', (event) => {
    filterBulkRecords(
      $('multiplePrintRecords'),
      event.currentTarget.value,
      $('multiplePrintDialog').dataset.datePeriod || 'ALL',
    );
    updateMultiplePrintSelection();
  });
  $('multiplePrintSearchButton').addEventListener('click', () => {
    filterBulkRecords(
      $('multiplePrintRecords'),
      $('multiplePrintSearch').value,
      $('multiplePrintDialog').dataset.datePeriod || 'ALL',
    );
    updateMultiplePrintSelection();
  });
  $('multiplePrintDateFilters').addEventListener('click', (event) => {
    const button = event.target.closest('[data-bulk-period]');
    if (!button) return;
    $('multiplePrintDialog').dataset.datePeriod = button.dataset.bulkPeriod;
    renderBulkDateFilters($('multiplePrintDateFilters'), state.records, button.dataset.bulkPeriod);
    filterBulkRecords($('multiplePrintRecords'), $('multiplePrintSearch').value, button.dataset.bulkPeriod);
    updateMultiplePrintSelection();
  });
  $('selectAllPrintRecords').addEventListener('click', (event) => {
    const shouldSelect = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    $('multiplePrintRecords').querySelectorAll('[data-print-select]').forEach((row) => {
      if (!row.hidden) row.setAttribute('aria-pressed', String(shouldSelect));
    });
    updateMultiplePrintSelection();
  });
  $('multiplePrintRecords').addEventListener('click', (event) => {
    const row = event.target.closest('[data-print-select]');
    if (!row) return;
    row.setAttribute('aria-pressed', String(row.getAttribute('aria-pressed') !== 'true'));
    updateMultiplePrintSelection();
  });
  $('printSelectedRecordsButton').addEventListener('click', () => {
    const selectedIds = new Set([...$('multiplePrintRecords').querySelectorAll('[data-print-select][aria-pressed="true"]')]
      .map((row) => row.dataset.printSelect));
    const selectedRecords = state.records.filter((record) => selectedIds.has(record._id));
    if (!selectedRecords.length) {
      showToast('Select at least one record to print.', true);
      return;
    }
    $('multiplePrintDialog').close();
    printRecords(selectedRecords);
  });
  $('cancelMultiplePrintButton').addEventListener('click', () => $('multiplePrintDialog').close());
  $('multiplePrintDialog').addEventListener('click', (event) => {
    if (event.target === $('multiplePrintDialog')) $('multiplePrintDialog').close();
  });
  $('deleteMultipleButton').addEventListener('click', openMultipleDeleteDialog);
  $('multipleDeleteSearch').addEventListener('input', (event) => {
    filterBulkRecords(
      $('multipleDeleteRecords'),
      event.currentTarget.value,
      $('multipleDeleteDialog').dataset.datePeriod || 'ALL',
    );
    updateMultipleDeleteSelection();
  });
  $('multipleDeleteSearchButton').addEventListener('click', () => {
    filterBulkRecords(
      $('multipleDeleteRecords'),
      $('multipleDeleteSearch').value,
      $('multipleDeleteDialog').dataset.datePeriod || 'ALL',
    );
    updateMultipleDeleteSelection();
  });
  $('multipleDeleteDateFilters').addEventListener('click', (event) => {
    const button = event.target.closest('[data-bulk-period]');
    if (!button) return;
    $('multipleDeleteDialog').dataset.datePeriod = button.dataset.bulkPeriod;
    renderBulkDateFilters($('multipleDeleteDateFilters'), state.records, button.dataset.bulkPeriod);
    filterBulkRecords($('multipleDeleteRecords'), $('multipleDeleteSearch').value, button.dataset.bulkPeriod);
    updateMultipleDeleteSelection();
  });
  $('multipleDeleteRecords').addEventListener('click', (event) => {
    const row = event.target.closest('[data-delete-select]');
    if (!row) return;
    row.setAttribute('aria-pressed', String(row.getAttribute('aria-pressed') !== 'true'));
    updateMultipleDeleteSelection();
  });
  $('selectAllDeleteRecords').addEventListener('click', (event) => {
    const shouldSelect = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    $('multipleDeleteRecords').querySelectorAll('[data-delete-select]').forEach((row) => {
      if (!row.hidden) row.setAttribute('aria-pressed', String(shouldSelect));
    });
    updateMultipleDeleteSelection();
  });
  $('confirmMultipleDeleteButton').addEventListener('click', () => {
    if (!$('multipleDeleteRecords').querySelector('[data-delete-select][aria-pressed="true"]')) return;
    $('multipleDeletePasswordForm').reset();
    $('multipleDeleteMessage').textContent = '';
    $('multipleDeletePasswordDialog').showModal();
    $('multipleDeletePassword').focus();
  });
  $('multipleDeletePasswordForm').addEventListener('submit', (event) => void deleteSelectedRecords(event));
  $('cancelMultipleDeletePasswordButton').addEventListener('click', () => $('multipleDeletePasswordDialog').close());
  $('multipleDeletePasswordDialog').addEventListener('close', () => {
    $('multipleDeletePasswordForm').reset();
    $('multipleDeleteMessage').textContent = '';
  });
  $('cancelMultipleDeleteButton').addEventListener('click', () => $('multipleDeleteDialog').close());
  $('multipleDeleteDialog').addEventListener('close', () => {
    if ($('multipleDeletePasswordDialog').open) $('multipleDeletePasswordDialog').close();
  });
  $('multipleDeleteDialog').addEventListener('click', (event) => {
    if (event.target === $('multipleDeleteDialog')) $('multipleDeleteDialog').close();
  });
  document.querySelectorAll('[data-date-filter]').forEach((button) => {
    button.addEventListener('click', () => openDateFilterDialog(button.dataset.dateFilter));
  });
  $('dateFilterPeriodOptions').addEventListener('click', (event) => {
    const button = event.target.closest('[data-date-period]');
    if (button) applyDateFilterPeriod(button.dataset.datePeriod);
  });
  $('toggleNepaliCalendar').addEventListener('click', () => {
    const isExpanded = $('toggleNepaliCalendar').getAttribute('aria-expanded') === 'true';
    $('toggleNepaliCalendar').setAttribute('aria-expanded', String(!isExpanded));
    $('nepaliCalendar').classList.toggle('hidden', isExpanded);
  });
  $('previousNepaliMonth').addEventListener('click', () => shiftNepaliCalendarMonth(-1));
  $('nextNepaliMonth').addEventListener('click', () => shiftNepaliCalendarMonth(1));
  $('nepaliCalendarDays').addEventListener('click', (event) => {
    const dayButton = event.target.closest('[data-nepali-date]');
    if (dayButton) applyBsDateFilter(dayButton.dataset.nepaliDate);
  });
  $('dateFilterBsInput').addEventListener('input', (event) => {
    if (!isValidBsDate(event.currentTarget.value.trim())) return;
    const [year, month] = event.currentTarget.value.trim().split('-').map(Number);
    $('nepaliCalendar').dataset.year = String(year);
    $('nepaliCalendar').dataset.month = String(month);
    try {
      renderNepaliCalendar();
    } catch (error) {
      showToast(error.message, true);
    }
  });
  $('dateFilterBsInput').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyBsDateFilter(event.currentTarget.value);
    }
  });
  $('openRegistrationSort').addEventListener('click', () => openDateFilterDialog('sort'));
  $('closeDateFilterDialog').addEventListener('click', () => $('dateFilterDialog').close());
  $('dateFilterDialog').addEventListener('close', () => {
    state.dateRangeDraft = null;
    updateDateRangeBanner();
  });
  $('dateFilterDialog').addEventListener('click', (event) => {
    if (event.target === $('dateFilterDialog')) $('dateFilterDialog').close();
  });
  $('registrationSort').addEventListener('change', renderRecords);
  $('showAlertRecordsFilter').addEventListener('click', () => {
    state.showAlertRecordsOnly = !state.showAlertRecordsOnly;
    renderRecords();
  });
  $('clearFiltersButton').addEventListener('click', () => {
    $('recordsSearch').value = '';
    $('datePeriodFilter').value = 'ALL';
    $('updatedDatePeriod').value = 'ALL';
    $('registrationDateFilter').value = '';
    $('updatedDateFilter').value = '';
    $('registrationDateFromFilter').value = '';
    $('registrationDateToFilter').value = '';
    $('updatedDateFromFilter').value = '';
    $('updatedDateToFilter').value = '';
    $('registrationSort').value = 'NEWEST';
    state.selectedStatusFilter = 'NOT DONE';
    state.showAlertRecordsOnly = false;
    renderRecords();
  });
  $('printSavedRecordButton').addEventListener('click', () => {
    const record = state.savedRecord;
    $('savedRecordDialog').close();
    if (!record) return;
    printRecord(record);
  });
  $('cancelSavedRecordButton').addEventListener('click', () => {
    $('savedRecordDialog').close();
    showToast('Record saved. You can print it later from Records & Status.');
  });
  $('cancelCheckAllOptionsButton').addEventListener('click', () => {
    $('checkAllOptionsDialog').close();
  });
  document.querySelectorAll('input[name="checkAllStatus"]').forEach((input) => {
    input.addEventListener('change', () => {
      document.querySelectorAll('input[name="checkAllStatus"]').forEach((option) => {
        option.closest('.check-all-status-option').classList.toggle('selected', option.checked);
      });
    });
  });
  $('clearCheckAllDateRangeButton').addEventListener('click', () => {
    $('checkAllFromDate').value = '';
    $('checkAllToDate').value = '';
    $('checkAllFromDateLabel').textContent = 'From date (BS)';
    $('checkAllToDateLabel').textContent = 'To date (BS)';
  });
  $('startCheckAllButton').addEventListener('click', () => {
    void startConfiguredCheckAll();
  });
  $('checkAllButton').addEventListener('click', async () => {
    animateToolbarAction($('checkAllButton'));
    if (state.checkingAll || state.batchDialogReopenAvailable) {
      if (!$('checkAllDialog').open) {
        state.batchDialogReopenAvailable = false;
        $('checkAllButton').classList.remove('is-backgrounded');
        $('checkAllButton').setAttribute(
          'aria-label',
          state.checkingAll ? 'Check All is running; open progress' : 'Open Check All results',
        );
        $('checkAllDialog').showModal();
      }
      return;
    }
    if (state.statusCheckPromise) {
      showToast('Wait for the individual status check to finish before starting Check All.', true);
      return;
    }
    if (state.refreshingRecords) return;
    const button = $('checkAllButton');
    button.disabled = true;
    button.classList.add('is-checking');
    button.setAttribute('aria-busy', 'true');
    try {
      if (!await loadRecords()) return;
      $('checkAllOptionsDialog').showModal();
    } finally {
      if (!state.checkingAll) {
        button.disabled = false;
        button.classList.remove('is-checking');
        button.setAttribute('aria-label', 'Configure Check All');
        button.title = 'Configure Check All';
        button.removeAttribute('aria-busy');
      }
    }
  });
  $('stopCheckAllButton').addEventListener('click', () => {
    state.stopBatchRequested = true;
    $('stopCheckAllButton').disabled = true;
    $('checkAllProgressText').textContent = 'Stopping after current checks finish…';
  });
  $('cancelCheckAllButton').addEventListener('click', () => {
    $('checkAllDialog').close();
  });
  $('checkAllDialog').addEventListener('close', () => {
    if (state.checkingAll) {
      state.batchDialogReopenAvailable = true;
      $('checkAllButton').classList.add('is-backgrounded');
      $('checkAllButton').setAttribute('aria-label', 'Check All is running in the background; open progress');
    }
  });
  $('cancelNinCheckAllOptionsButton').addEventListener('click', () => {
    $('ninCheckAllOptionsDialog').close();
  });
  document.querySelectorAll('input[name="ninCheckAllStatus"]').forEach((input) => {
    input.addEventListener('change', () => {
      document.querySelectorAll('input[name="ninCheckAllStatus"]').forEach((option) => {
        option.closest('.check-all-status-option').classList.toggle('selected', option.checked);
      });
    });
  });
  $('clearNinCheckAllDateRangeButton').addEventListener('click', () => {
    $('ninCheckAllFromDate').value = '';
    $('ninCheckAllToDate').value = '';
    $('ninCheckAllFromDateLabel').textContent = 'From date (BS)';
    $('ninCheckAllToDateLabel').textContent = 'To date (BS)';
  });
  $('openNinCheckAllButton').addEventListener('click', () => {
    void openNinCheckAllSession();
  });
  $('ninCheckAllButton').addEventListener('click', async () => {
    animateToolbarAction($('ninCheckAllButton'));
    if (state.ninCheckingAll || state.ninBatchDialogReopenAvailable) {
      if (!$('ninCheckAllDialog').open) {
        state.ninBatchDialogReopenAvailable = false;
        $('ninCheckAllButton').classList.remove('is-backgrounded');
        $('ninCheckAllButton').setAttribute(
          'aria-label',
          state.ninCheckingAll ? 'NIN online checks are running; open progress' : 'Open NIN check results',
        );
        $('ninCheckAllDialog').showModal();
      }
      return;
    }
    if (state.refreshingRecords) return;
    const button = $('ninCheckAllButton');
    button.disabled = true;
    button.classList.add('is-checking');
    button.setAttribute('aria-busy', 'true');
    try {
      if (!await loadRecords()) return;
      $('ninCheckAllOptionsDialog').showModal();
    } finally {
      if (!state.ninCheckingAll) {
        button.disabled = false;
        button.classList.remove('is-checking');
        button.setAttribute('aria-label', 'Configure NIN Online Check All');
        button.title = 'NIN Online Check All';
        button.removeAttribute('aria-busy');
      }
    }
  });
  $('refreshNinCaptchaButton').addEventListener('click', () => {
    void loadNinCaptcha({ focusInput: true });
  });
  $('ninCaptchaInput').addEventListener('input', () => {
    updateNinCaptchaControls();
  });
  $('ninCaptchaForm').addEventListener('submit', (event) => {
    event.preventDefault();
    void runNinBatchChecks();
  });
  $('stopNinCheckAllButton').addEventListener('click', () => {
    state.ninStopRequested = true;
    $('stopNinCheckAllButton').disabled = true;
    setNinCaptchaNotice('Stopping after the current record finishes…', 'warning');
  });
  $('cancelNinCheckAllButton').addEventListener('click', () => {
    $('ninCheckAllDialog').close();
  });
  $('ninCheckAllDialog').addEventListener('close', () => {
    $('stopNinCheckAllButton').disabled = false;
    if (state.ninCheckingAll) {
      state.ninBatchDialogReopenAvailable = true;
      $('ninCheckAllButton').classList.add('is-backgrounded');
      $('ninCheckAllButton').setAttribute('aria-label', 'NIN online checks are running in the background; open progress');
    }
  });
  document.querySelectorAll('.tab[data-tab]').forEach((button) => {
    button.addEventListener('click', () => setTab(button.dataset.tab));
  });
  const recordsPanel = document.querySelector('.table-panel');
  let recordsToolbarState = 0;
  try {
    const savedState = Number(localStorage.getItem(RECORDS_TOOLBAR_STATE_KEY));
    if (Number.isInteger(savedState) && savedState >= 0 && savedState <= 2) {
      recordsToolbarState = savedState;
    }
  } catch (error) {
    console.error('Could not load the records toolbar visibility setting:', error);
  }
  recordsPanel.classList.toggle('filters-hidden', recordsToolbarState >= 1);
  recordsPanel.classList.toggle('counts-hidden', recordsToolbarState >= 2);
  document.addEventListener('keydown', (event) => {
    const hasCommandKey = event.ctrlKey || event.metaKey;
    const shortcutKey = event.key.toLocaleLowerCase();
    const appIsVisible = !$('appScreen').classList.contains('hidden');
    if (hasCommandKey && shortcutKey === 'g' && appIsVisible && state.currentTab === 'records' && !event.repeat) {
      event.preventDefault();
      const controls = document.querySelector('.table-panel');
      recordsToolbarState = (recordsToolbarState + 1) % 3;
      controls.classList.toggle('filters-hidden', recordsToolbarState >= 1);
      controls.classList.toggle('counts-hidden', recordsToolbarState >= 2);
      try {
        localStorage.setItem(RECORDS_TOOLBAR_STATE_KEY, String(recordsToolbarState));
      } catch (error) {
        console.error('Could not save the records toolbar visibility setting:', error);
      }
    } else if (hasCommandKey && shortcutKey === 'r' && appIsVisible) {
      event.preventDefault();
      void softRefresh();
    } else if (hasCommandKey && ['s', 'f', 'd'].includes(shortcutKey) && appIsVisible) {
      event.preventDefault();
      const tabName = shortcutKey === 's' ? 'entry' : shortcutKey === 'd' ? 'old-entry' : 'records';
      const focusId = shortcutKey === 's' ? 'nin' : shortcutKey === 'd' ? 'oldNin' : 'recordsSearch';
      const isCurrentTab = state.currentTab === tabName;
      setTab(tabName);
      $(focusId).focus();
      if (!isCurrentTab) return;

      const reportFullscreenError = (error) => {
        console.error('Could not toggle fullscreen:', error);
        showToast('Fullscreen could not be changed. Use your browser fullscreen control.', true);
      };
      try {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(reportFullscreenError);
        } else {
          document.documentElement.requestFullscreen().catch(reportFullscreenError);
        }
      } catch (error) {
        reportFullscreenError(error);
      }
    }
  });

  try {
    loadSavedNinCaptcha();
    const session = await apiRequest('/api/auth');
    if (session.authenticated) {
      setScreen('appScreen');
      await syncWorkspaceSettings();
      loadCachedRecords();
      loadCachedPreVoterlist();
      await loadRecords({ force: true });
    } else {
      setScreen('loginScreen');
    }
  } catch (error) {
    $('loginMessage').textContent = error.message;
    setScreen('loginScreen');
  }
}

document.addEventListener('DOMContentLoaded', initializeApp);
