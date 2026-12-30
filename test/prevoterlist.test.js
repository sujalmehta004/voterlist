const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createVoterlistRegistrationFields,
  createNinHistoryEntry,
  createStatusHistoryEntry,
  toPreVoterlistRecord,
} = require('../lib/prevoterlist');

test('pre-voterlist NIN registration stores the voterlist QR URL and registered status', () => {
  assert.deepEqual(createVoterlistRegistrationFields('token_123'), {
    qrRedirectUrl: 'https://voterlist.sujalmehta.com.np/verify/token_123',
    VoterlistServerRegisteredStatus: 'done',
  });
});

test('pre-voterlist projection preserves source field names and excludes extended form data', () => {
  const record = toPreVoterlistRecord({
    _id: '16c99ae8d7d15ac6',
    requestNumber: 'reference',
    applicantNameEn: 'Applicant',
    applicantNameNp: 'आवेदक',
    ninNumber: '123-456-789-0',
    status: 'nin_updated',
    qrRedirectUrl: 'https://voterlist.sujalmehta.com.np/verify/token',
    VoterlistServerRegisteredStatus: 'done',
    updatedDevice: 'Voterlist System device',
    internalNote: 'Call after 5 PM',
    updates: [{ at: '2026-12-05T00:00:00.000Z', action: 'Entered NID / NIN', changedFields: ['NID / NIN'] }],
    formData: { privateAdditionalField: 'not exposed' },
    token: 'not exposed',
  });

  assert.equal(record.ninNumber, '123-456-789-0');
  assert.equal(record.status, 'nin_updated');
  assert.equal(record.qrRedirectUrl, 'https://voterlist.sujalmehta.com.np/verify/token');
  assert.equal(record.VoterlistServerRegisteredStatus, 'done');
  assert.equal(record.updatedDevice, 'Voterlist System device');
  assert.equal(record.internalNote, 'Call after 5 PM');
  assert.deepEqual(Object.keys(record), [
    '_id',
    'requestNumber',
    'applicantNameEn',
    'applicantNameNp',
    'citizenshipNo',
    'ninNumber',
    'status',
    'qrRedirectUrl',
    'VoterlistServerRegisteredStatus',
    'dob',
    'dobLoc',
    'mobilePhone',
    'internalNote',
    'createdAt',
    'updatedAt',
    'updatedDevice',
    'updates',
  ]);
  assert.equal(Object.hasOwn(record, 'formData'), false);
  assert.equal(Object.hasOwn(record, 'token'), false);
});

test('pre-voterlist NIN history uses the existing collection event shape', () => {
  const entry = createNinHistoryEntry('', '123-456-789-0', '2026-12-05T00:00:00.000Z');
  assert.deepEqual(entry, {
    at: '2026-12-05T00:00:00.000Z',
    action: 'Entered NID / NIN',
    changedFields: ['NID / NIN: — → 123-456-789-0'],
  });
});

test('pre-voterlist status-only history uses readable status labels', () => {
  assert.deepEqual(createStatusHistoryEntry('pending_nin', 'nin_updated', '2026-12-05T00:00:00.000Z'), {
    at: '2026-12-05T00:00:00.000Z',
    action: 'Updated Pre-Voterlist Status',
    changedFields: ['Status: Pending NIN → NIN Updated'],
  });
});
