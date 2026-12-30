function createVoterlistRegistrationFields(qrToken) {
  return {
    qrRedirectUrl: `https://voterlist.sujalmehta.com.np/verify/${encodeURIComponent(String(qrToken))}`,
    VoterlistServerRegisteredStatus: 'done',
  };
}

function toPreVoterlistRecord(document) {
  return {
    _id: String(document._id),
    requestNumber: String(document.requestNumber || ''),
    applicantNameEn: String(document.applicantNameEn || ''),
    applicantNameNp: String(document.applicantNameNp || ''),
    citizenshipNo: String(document.citizenshipNo || ''),
    ninNumber: String(document.ninNumber || ''),
    status: String(document.status || ''),
    qrRedirectUrl: String(document.qrRedirectUrl || ''),
    VoterlistServerRegisteredStatus: String(document.VoterlistServerRegisteredStatus || ''),
    dob: String(document.dob || ''),
    dobLoc: String(document.dobLoc || ''),
    mobilePhone: String(document.mobilePhone || ''),
    internalNote: String(document.internalNote || ''),
    createdAt: document.createdAt || '',
    updatedAt: document.updatedAt || '',
    updatedDevice: String(document.updatedDevice || ''),
    updates: Array.isArray(document.updates)
      ? document.updates.map((update) => ({
        at: update.at || '',
        action: String(update.action || ''),
        changedFields: Array.isArray(update.changedFields)
          ? update.changedFields.filter((field) => typeof field === 'string')
          : [],
      }))
      : [],
  };
}

function createNinHistoryEntry(previousNin, nin, at = new Date().toISOString()) {
  const before = String(previousNin || '').trim() || '—';
  return {
    at,
    action: 'Entered NID / NIN',
    changedFields: [`NID / NIN: ${before} → ${nin}`],
  };
}

function createStatusHistoryEntry(previousStatus, status, at = new Date().toISOString()) {
  const labels = {
    pending_nin: 'Pending NIN',
    nin_updated: 'NIN Updated',
  };
  const before = labels[String(previousStatus || '').toLowerCase()] || String(previousStatus || '—');
  const after = labels[String(status || '').toLowerCase()] || String(status || '—');
  return {
    at,
    action: 'Updated Pre-Voterlist Status',
    changedFields: [`Status: ${before} → ${after}`],
  };
}

module.exports = {
  createVoterlistRegistrationFields,
  toPreVoterlistRecord,
  createNinHistoryEntry,
  createStatusHistoryEntry,
};
