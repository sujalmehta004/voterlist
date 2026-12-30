const crypto = require('crypto');
const mongoose = require('mongoose');
const connectToDatabase = require('../lib/db');
const VoterlistData = require('../lib/models/VoterlistData');
const { saveRecordUpdate } = require('../lib/voterlist-history');
const { hasValidSession } = require('../lib/auth');
const { readJsonBody, sendJson } = require('../lib/http');
const {
  normalizeNin,
  normalizeFullName,
  isValidFullName,
  isValidIsoDate,
} = require('../lib/records');
const {
  createVoterlistRegistrationFields,
  createNinHistoryEntry,
  createStatusHistoryEntry,
  toPreVoterlistRecord,
} = require('../lib/prevoterlist');

const PRE_VOTERLIST_COLLECTION = 'prevoterlist';
const UPDATED_DEVICE_NAME = 'Voterlist System device';
const DIGITS_ONLY = /^\d{10}$/;
const SOURCE_ID = /^[a-f\d]{16}$/i;
const RECORD_STATUSES = ['NOT ONLINE', 'PENDING', 'DONE'];

function apiError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function getVoterRecordValues(body) {
  const ninDigits = String(body.nin || '');
  const nin = normalizeNin(ninDigits);
  const fullName = normalizeFullName(body.fullName);
  const dobAd = String(body.dobAd || '').trim();
  const dobBs = String(body.dobBs || '').trim();
  const mobile = String(body.mobile || '').trim();
  const notes = String(body.notes || '').trim();
  const status = String(body.status || 'NOT ONLINE').trim().toUpperCase();

  if (!DIGITS_ONLY.test(ninDigits) || !nin) {
    throw apiError('NIN must contain exactly 10 digits.', 400);
  }
  if (!isValidFullName(fullName) || fullName.length > 160) {
    throw apiError('Name can contain letters, spaces, and periods only.', 400);
  }
  if (!isValidIsoDate(dobAd)) throw apiError('Enter a valid date of birth in AD.', 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobBs)) {
    throw apiError('The converted BS date is missing or invalid.', 400);
  }
  if (!DIGITS_ONLY.test(mobile)) throw apiError('Mobile number must contain exactly 10 digits.', 400);
  if (notes.length > 2000) throw apiError('Notes must be 2,000 characters or fewer.', 400);
  if (!RECORD_STATUSES.includes(status)) throw apiError('Choose a valid record status.', 400);

  return { nin, dobAd, dobBs, fullName, mobile, notes, status };
}

async function saveMainVoterRecord(values, session, recordId) {
  const possibleNins = [values.nin, values.nin.replace(/\D/g, '')];
  let record;
  if (recordId) {
    if (!mongoose.Types.ObjectId.isValid(recordId)) {
      throw apiError('Select a valid voter record.', 400);
    }
    record = await VoterlistData.findById(recordId).session(session);
    if (!record) throw apiError('The voter record no longer exists. Refresh and try again.', 404);
    const duplicate = await VoterlistData.findOne({
      nin: { $in: possibleNins },
      _id: { $ne: record._id },
    }).session(session);
    if (duplicate) throw apiError('This NID / NIN number is already registered.', 409);
  } else {
    record = await VoterlistData.findOne({ nin: { $in: possibleNins } }).session(session);
  }

  if (!record) {
    if (!['NOT ONLINE', 'PENDING'].includes(values.status)) {
      throw apiError('New records can only start as NOT ONLINE or PENDING.', 400);
    }
    const [createdRecord] = await VoterlistData.create([{
      ...values,
      qrToken: crypto.randomBytes(24).toString('base64url'),
    }], { session });
    return { record: createdRecord, created: true, unchanged: false };
  }

  const updates = { ...values };
  const identityFields = ['nin', 'dobAd', 'dobBs', 'fullName'];
  const identityChanged = identityFields.some((field) => String(record[field] ?? '') !== String(values[field]));
  if (identityChanged) {
    Object.assign(updates, {
      status: values.status === record.status ? 'NOT ONLINE' : values.status,
      voterListNumber: '',
      abedanNumber: '',
    });
  }
  const changes = Object.entries(updates)
    .filter(([field, after]) => String(record[field] ?? '') !== String(after))
    .map(([field, after]) => ({ field, before: record[field] ?? '', after }));
  if (!changes.length) return { record, created: false, unchanged: true };

  Object.assign(record, updates);
  await record.save({ session });
  await saveRecordUpdate(record._id, changes, { session });
  return { record, created: false, unchanged: false };
}

module.exports = async function preVoterlist(req, res) {
  let session;
  try {
    if (!await hasValidSession(req, res)) {
      return sendJson(res, 401, { error: 'Sign in to manage pre-voterlist records.' });
    }
    if (!['GET', 'PUT', 'PATCH'].includes(req.method)) return sendJson(res, 405, { error: 'Method not allowed.' });

    const database = await connectToDatabase();
    const collection = database.connection.db.collection(PRE_VOTERLIST_COLLECTION);
    if (req.method === 'GET') {
      const documents = await collection.find({}, {
        projection: {
          requestNumber: 1,
          applicantNameEn: 1,
          applicantNameNp: 1,
          citizenshipNo: 1,
          ninNumber: 1,
          status: 1,
          qrRedirectUrl: 1,
          VoterlistServerRegisteredStatus: 1,
          dob: 1,
          dobLoc: 1,
          mobilePhone: 1,
          internalNote: 1,
          createdAt: 1,
          updatedAt: 1,
          updatedDevice: 1,
          updates: 1,
        },
      }).sort({ createdAt: -1 }).toArray();
      return sendJson(res, 200, { records: documents.map(toPreVoterlistRecord) });
    }

    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return sendJson(res, 400, { error: 'Enter valid pre-voterlist record details.' });
    }
    if (req.method === 'PATCH') {
      const sourceId = String(body.id || '').trim();
      if (body.action !== 'set-note' || !SOURCE_ID.test(sourceId)) {
        return sendJson(res, 400, { error: 'Select a valid pre-voterlist record.' });
      }
      if (typeof body.note !== 'string') {
        return sendJson(res, 400, { error: 'Enter the note as text.' });
      }
      if (body.note.length > 2000) {
        return sendJson(res, 400, { error: 'Note must be 2,000 characters or fewer.' });
      }
      const internalNote = body.note.trim();
      const result = await collection.updateOne(
        { _id: sourceId },
        { $set: { internalNote } },
      );
      if (result.matchedCount !== 1) {
        return sendJson(res, 404, { error: 'The pre-voterlist record no longer exists.' });
      }
      return sendJson(res, 200, { id: sourceId, internalNote });
    }

    const sourceId = String(body.id || '').trim();
    if (!SOURCE_ID.test(sourceId)) {
      return sendJson(res, 400, { error: 'Select a valid pre-voterlist record.' });
    }
    const values = getVoterRecordValues(body);
    const recordId = body.recordId ? String(body.recordId).trim() : '';
    session = await mongoose.startSession();
    let result;

    await session.withTransaction(async () => {
      const sourceRecord = await collection.findOne({ _id: sourceId }, { session });
      if (!sourceRecord) throw apiError('The pre-voterlist record no longer exists.', 404);

      const duplicate = await collection.findOne({
        _id: { $ne: sourceId },
        ninNumber: { $in: [values.nin, values.nin.replace(/\D/g, '')] },
      }, { session, projection: { _id: 1 } });
      if (duplicate) throw apiError('This NID / NIN number is already assigned to another pre-voterlist record.', 409);

      const mainRecord = await saveMainVoterRecord(values, session, recordId);
      const sourceStatus = String(sourceRecord.status || '').toLowerCase();
      const sourceNin = String(sourceRecord.ninNumber || '').trim();
      const sourceChanged = sourceNin !== values.nin || sourceStatus !== 'nin_updated';
      const now = new Date().toISOString();
      const update = {
        $set: {
          updatedAt: now,
          updatedDevice: UPDATED_DEVICE_NAME,
          ...createVoterlistRegistrationFields(mainRecord.record.qrToken),
          ...(sourceChanged ? { ninNumber: values.nin, status: 'nin_updated' } : {}),
        },
      };
      if (sourceChanged) {
        update.$push = {
          updates: sourceNin !== values.nin
            ? createNinHistoryEntry(sourceNin, values.nin, now)
            : createStatusHistoryEntry(sourceStatus, 'nin_updated', now),
        };
      }
      const updatedSource = await collection.updateOne({ _id: sourceId }, update, { session });
      if (updatedSource.matchedCount !== 1) {
        throw apiError('The pre-voterlist record changed while saving. Refresh and try again.', 409);
      }

      const savedSource = await collection.findOne({ _id: sourceId }, { session });
      result = {
        record: mainRecord.record.toObject(),
        recordCreated: mainRecord.created,
        recordUnchanged: mainRecord.unchanged,
        preVoterlistRecord: toPreVoterlistRecord(savedSource),
      };
    });

    return sendJson(res, 200, result);
  } catch (error) {
    if (error.statusCode) return sendJson(res, error.statusCode, { error: error.message });
    if (error.code === 11000) {
      return sendJson(res, 409, { error: 'This NID / NIN number is already registered.' });
    }
    if (error instanceof mongoose.Error.ValidationError || error instanceof mongoose.Error.CastError) {
      return sendJson(res, 400, { error: 'The voter record details are invalid.' });
    }
    console.error('Pre-voterlist API failed:', error.message);
    return sendJson(res, 500, { error: 'Unable to load or save pre-voterlist records.' });
  } finally {
    if (session) await session.endSession();
  }
};
