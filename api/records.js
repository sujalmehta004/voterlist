const mongoose = require('mongoose');
const crypto = require('crypto');
const connectToDatabase = require('../lib/db');
const Config = require('../lib/models/Config');
const VoterlistData = require('../lib/models/VoterlistData');
const VoterlistHistory = require('../lib/models/VoterlistHistory');
const { saveRecordUpdate } = require('../lib/voterlist-history');
const { hasValidSession } = require('../lib/auth');
const { readJsonBody, sendJson } = require('../lib/http');
const {
  normalizeNin,
  normalizeFullName,
  isValidFullName,
  isValidIsoDate,
} = require('../lib/records');

module.exports = async function records(req, res) {
  try {
    if (!await hasValidSession(req, res)) return sendJson(res, 401, { error: 'Sign in to manage records.' });
    await connectToDatabase();

    if (req.method === 'GET') {
      const [records, checkCounts] = await Promise.all([
        VoterlistData.find({})
          .sort({ createdAt: -1 })
          .lean(),
        VoterlistHistory.aggregate([
          {
            $group: {
              _id: '$recordId',
              legacyCount: {
                $sum: {
                  $cond: [{ $eq: ['$action', 'STATUS_CHECK'] }, 1, 0],
                },
              },
              consolidatedCount: { $max: { $ifNull: ['$requestCount', 0] } },
            },
          },
          {
            $project: {
              count: { $max: ['$legacyCount', '$consolidatedCount'] },
            },
          },
        ]),
      ]);
      const countsByRecordId = new Map(checkCounts.map(({ _id, count }) => [String(_id), count]));
      for (const record of records) {
        record.statusCheckCount = countsByRecordId.get(String(record._id)) || 0;
      }
      return sendJson(res, 200, { records });
    }
    if (req.method === 'DELETE') {
      const body = await readJsonBody(req);
      const recordIds = Array.isArray(body.recordIds)
        ? [...new Set(body.recordIds.map((recordId) => String(recordId || '').trim()))]
        : [String(body.recordId || '').trim()];
      const password = String(body.password || '');
      if (!recordIds.length || recordIds.some((recordId) => !mongoose.isValidObjectId(recordId))) {
        return sendJson(res, 400, { error: 'Select valid records to delete.' });
      }
      if (!password) return sendJson(res, 400, { error: 'Enter the admin password to delete this record.' });

      const config = await Config
        .findOne({ key: 'default' })
        .select('adminUnlockPassword')
        .lean();
      const expectedPassword = String(
        config?.adminUnlockPassword || process.env.VOTERLIST_ADMIN_PASSWORD || ''
      );
      if (!expectedPassword) return sendJson(res, 503, { error: 'No admin password is configured.' });
      if (password !== expectedPassword) {
        return sendJson(res, 401, { error: 'The admin password is incorrect.' });
      }

      const existingRecords = await VoterlistData.find({ _id: { $in: recordIds } }).select('_id').lean();
      if (existingRecords.length !== recordIds.length) {
        return sendJson(res, 404, { error: 'One or more voterlist records no longer exist. Refresh the records and try again.' });
      }
      await VoterlistData.deleteMany({ _id: { $in: recordIds } });
      try {
        await VoterlistHistory.deleteMany({ recordId: { $in: recordIds } });
      } catch (error) {
        console.error('Voterlist record was deleted, but its history cleanup failed:', error.message);
        return sendJson(res, 500, {
          error: 'The voter record(s) were deleted, but their history could not be removed. Contact the administrator.',
        });
      }
      return sendJson(res, 200, { deleted: true, recordIds });
    }
    if (req.method === 'PATCH') {
      const body = await readJsonBody(req, { maxBytes: 256_000 });
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return sendJson(res, 400, { error: 'Enter valid alert details.' });
      }
      const recordIds = Array.isArray(body.recordIds)
        ? [...new Set(body.recordIds.map((recordId) => String(recordId || '').trim()))]
        : body.recordId ? [String(body.recordId).trim()] : [];
      if (!recordIds.length || recordIds.some((recordId) => !mongoose.isValidObjectId(recordId))) {
        return sendJson(res, 400, { error: 'Select valid records to update.' });
      }
      if (typeof body.alertMessage !== 'string') {
        return sendJson(res, 400, { error: 'Enter an alert message or leave it empty to clear the alert.' });
      }
      const alertMessage = body.alertMessage.trim();
      if (alertMessage.length > 1000) {
        return sendJson(res, 400, { error: 'Alert messages must be 1,000 characters or fewer.' });
      }
      const existingCount = await VoterlistData.countDocuments({ _id: { $in: recordIds } });
      if (existingCount !== recordIds.length) {
        return sendJson(res, 404, { error: 'One or more selected records no longer exist. Refresh the records and try again.' });
      }
      const result = await VoterlistData.updateMany(
        { _id: { $in: recordIds } },
        { $set: { alertMessage } },
        { runValidators: true },
      );
      if (result.matchedCount !== recordIds.length) {
        return sendJson(res, 409, { error: 'Some selected records changed while saving alerts. Refresh and try again.' });
      }
      return sendJson(res, 200, { updated: true, recordIds, alertMessage });
    }
    if (!['POST', 'PUT'].includes(req.method)) return sendJson(res, 405, { error: 'Method not allowed.' });

    const body = await readJsonBody(req);
    const nin = normalizeNin(body.nin);
    const fullName = normalizeFullName(body.fullName);
    const dobAd = String(body.dobAd || '').trim();
    const dobBs = String(body.dobBs || '').trim();
    const mobile = String(body.mobile || '').trim();
    const notes = String(body.notes || '').trim();
    const status = String(body.status || 'NOT ONLINE').trim().toUpperCase();
    const isOldEntry = body.entryType === 'old';
    const registeredDate = String(body.registeredDate || '').trim();

    if (!/^\d{10}$/.test(String(body.nin || ''))) {
      return sendJson(res, 400, { error: 'NIN must contain exactly 10 digits.' });
    }
    if (!nin) return sendJson(res, 400, { error: 'Enter a valid 10-digit NIN.' });
    if (!isValidFullName(fullName) || fullName.length > 160) {
      return sendJson(res, 400, { error: 'Name can contain letters, spaces, and periods only.' });
    }
    if (!isValidIsoDate(dobAd)) return sendJson(res, 400, { error: 'Enter a valid date of birth in AD.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dobBs)) {
      return sendJson(res, 400, { error: 'The converted BS date is missing or invalid.' });
    }
    if (!/^\d{10}$/.test(mobile)) {
      return sendJson(res, 400, { error: 'Mobile number must contain exactly 10 digits.' });
    }
    if (notes.length > 2000) return sendJson(res, 400, { error: 'Notes must be 2,000 characters or fewer.' });
    if (req.method === 'POST' && isOldEntry && !isValidIsoDate(registeredDate)) {
      return sendJson(res, 400, { error: 'Enter a valid registration date.' });
    }
    if (req.method === 'POST' && !['NOT ONLINE', 'PENDING'].includes(status)) {
      return sendJson(res, 400, { error: 'New records can only start as NOT ONLINE or PENDING.' });
    }
    if (req.method === 'PUT' && !['NOT ONLINE', 'PENDING', 'DONE'].includes(status)) {
      return sendJson(res, 400, { error: 'Choose a valid record status.' });
    }

    let recordId = '';
    if (req.method === 'PUT') {
      if (String(body.confirmText || '') !== 'UPDATE') {
        return sendJson(res, 400, { error: 'Type UPDATE exactly to confirm this change.' });
      }
      recordId = String(body.recordId || '').trim();
      if (!mongoose.isValidObjectId(recordId)) {
        return sendJson(res, 400, { error: 'Select a valid record to update.' });
      }
    }

    const duplicateQuery = { nin };
    if (recordId) duplicateQuery._id = { $ne: recordId };
    if (await VoterlistData.exists(duplicateQuery)) {
      return sendJson(res, 409, { error: 'This NID / NIN number is already registered.' });
    }

    if (req.method === 'PUT') {
      const record = await VoterlistData.findById(recordId);
      if (!record) return sendJson(res, 404, { error: 'The voterlist record no longer exists.' });
      const values = { nin, dobAd, dobBs, fullName, mobile, notes, status };
      const identityFields = ['nin', 'dobAd', 'dobBs', 'fullName'];
      const identityChanged = identityFields.some((field) => String(record[field] ?? '') !== String(values[field]));
      if (identityChanged) {
        Object.assign(values, {
          status: status === record.status ? 'NOT ONLINE' : status,
          voterListNumber: '',
          abedanNumber: '',
        });
      }
      const changes = Object.entries(values)
        .filter(([field, after]) => String(record[field] ?? '') !== String(after))
        .map(([field, after]) => ({ field, before: record[field] ?? '', after }));
      if (!changes.length) {
        return sendJson(res, 200, { record: record.toObject(), unchanged: true });
      }

      Object.assign(record, values);
      await record.save();
      try {
        await saveRecordUpdate(record._id, changes);
      } catch (error) {
        console.error('Voterlist update history could not be saved:', error.message);
        return sendJson(res, 500, {
          error: 'The record was updated, but its update history could not be saved. Contact the administrator.',
          record: record.toObject(),
        });
      }
      return sendJson(res, 200, { record: record.toObject() });
    }

    const recordValues = {
      nin,
      dobAd,
      dobBs,
      fullName,
      mobile,
      notes,
      status,
      qrToken: crypto.randomBytes(24).toString('base64url'),
    };
    let record;
    if (isOldEntry) {
      const [year, month, day] = registeredDate.split('-').map(Number);
      const createdAt = new Date(Date.UTC(year, month - 1, day, 12));
      record = new VoterlistData({ ...recordValues, createdAt, updatedAt: new Date() });
      await record.save({ timestamps: false });
    } else {
      record = await VoterlistData.create(recordValues);
    }
    return sendJson(res, 201, { record });
  } catch (error) {
    if (error.statusCode) return sendJson(res, error.statusCode, { error: error.message });
    if (error.code === 11000) {
      if (error.keyPattern?.nin || error.keyValue?.nin) {
        return sendJson(res, 409, { error: 'This NID / NIN number is already registered.' });
      }
      if (error.keyPattern?.qrToken || error.keyValue?.qrToken) {
        console.error('Voterlist record save generated a duplicate QR token.');
        return sendJson(res, 500, { error: 'Could not create a unique verification link. Please try again.' });
      }
      return sendJson(res, 409, { error: 'A record with one of these unique values already exists.' });
    }
    if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
      return sendJson(res, 400, { error: 'The record details are invalid.' });
    }
    console.error('Voterlist records API failed:', error.message);
    return sendJson(res, 500, { error: 'Unable to load or save voterlist records.' });
  }
};
