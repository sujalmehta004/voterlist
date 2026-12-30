const connectToDatabase = require('../lib/db');
const VoterlistData = require('../lib/models/VoterlistData');
const { saveRecordUpdate, saveStatusResponse } = require('../lib/voterlist-history');
const searchVoter = require('./voter-search');
const { hasValidSession } = require('../lib/auth');
const { readJsonBody, sendJson } = require('../lib/http');
const {
  normalizeNin,
  isValidIsoDate,
  firstNameFromFullName,
  extractVoterIdentifiers,
  extractSearchMessage,
  statusFromSearch,
  findVoterServerUnavailableMessage,
  containsPortraitData,
} = require('../lib/records');

const PORTRAIT_SUCCESS_MESSAGE = 'NIN ACTIVATED, PORTRAIT RECEIVED SUCCESSFULLY';

function invokeVoterSearch(req, body) {
  return new Promise((resolve, reject) => {
    const response = {
      statusCode: 200,
      headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.statusCode = code; return this; },
      json(data) { resolve({ statusCode: this.statusCode, data }); return this; },
      end(data) { resolve({ statusCode: this.statusCode, data }); return this; },
    };
    const requestedParallel = parseInt(body.parallelCount, 10);
    const parallelCount = Number.isInteger(requestedParallel)
      ? Math.min(20, Math.max(1, requestedParallel))
      : 8;
    Promise.resolve(searchVoter({
      method: 'POST',
      headers: req.headers,
      body: { ...body, parallelCount, fastStatusCheck: true },
    }, response)).catch(reject);
  });
}

async function processSingleRecordCheck(req, record, { nin, dobAd, firstname, parallelCount }) {
  const search = await invokeVoterSearch(req, { nin, dob: dobAd, firstname, parallelCount });
  const searchSucceeded = search.statusCode >= 200
    && search.statusCode < 300
    && search.data?.success === true;
  const remoteMessage = extractSearchMessage(search.data);
  const outageMessage = findVoterServerUnavailableMessage(search.data);
  const serverUnavailable = Boolean(outageMessage);
  const portraitReceived = searchSucceeded && containsPortraitData(search.data);
  const identifiers = extractVoterIdentifiers(search.data);
  const status = statusFromSearch(
    searchSucceeded,
    identifiers,
    outageMessage || remoteMessage,
    { portraitReceived, currentStatus: record.status },
  );
  const voterListNumber = serverUnavailable ? record.voterListNumber : identifiers.voterListNumber;
  const abedanNumber = serverUnavailable ? record.abedanNumber : identifiers.abedanNumber;

  const fullResponse = {
    httpStatus: search.statusCode,
    body: portraitReceived
      ? { success: true, message: PORTRAIT_SUCCESS_MESSAGE }
      : search.data,
  };

  const [updated, historyResult] = await Promise.all([
    VoterlistData.findOneAndUpdate(
      { _id: record._id },
      {
        $set: {
          status,
          abedanNumber,
          voterListNumber,
        },
        $unset: { lastCheckedAt: 1, lastCheckMessage: 1 },
      },
      { new: true, runValidators: true, strict: false },
    ),
    saveStatusResponse(record._id, {
      searchSucceeded,
      fullResponse,
    }),
  ]);
  if (!updated) {
    return { error: 'The voterlist record no longer exists.', statusCode: 404, nin };
  }
  const { requestCount, responses } = historyResult;
  if (record.status !== status) {
    await saveRecordUpdate(updated._id, [{
      field: 'status',
      before: record.status,
      after: status,
    }]);
  }
  return {
    record: { ...updated.toObject(), statusCheckCount: requestCount },
    searchSucceeded,
    requestCount,
    responses,
    response: fullResponse,
    retryable: serverUnavailable,
  };
}

module.exports = async function checkStatus(req, res) {
  try {
    if (!await hasValidSession(req, res)) return sendJson(res, 401, { error: 'Sign in to check a record.' });
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
    const body = await readJsonBody(req, { maxBytes: 512_000 });

    if (Array.isArray(body.records)) {
      if (!body.records.length) {
        return sendJson(res, 400, { error: 'Provide at least one record to check.' });
      }
      await connectToDatabase();
      const parallelCount = body.parallelCount;
      const items = body.records.map((entry) => ({
        nin: normalizeNin(entry?.nin),
        dobAd: String(entry?.dobAd || '').trim(),
        firstname: String(entry?.firstname || '').trim(),
        recordId: String(entry?.recordId || '').trim(),
      }));
      const uniqueNins = [...new Set(items.map((item) => item.nin).filter(Boolean))];
      const dbRecords = await VoterlistData.find({ nin: { $in: uniqueNins } });
      const recordsByNin = new Map(dbRecords.map((rec) => [rec.nin, rec]));

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Accel-Buffering', 'no');
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      const writeLine = (payload) => {
        if (!res.writableEnded) {
          res.write(`${JSON.stringify(payload)}\n`);
        }
      };

      await Promise.all(items.map(async (item) => {
        const record = recordsByNin.get(item.nin);
        if (!item.nin || !isValidIsoDate(item.dobAd) || !item.firstname) {
          writeLine({
            recordId: item.recordId,
            nin: item.nin,
            error: 'Enter a valid NIN, AD date of birth, and first name.',
            retryable: false,
          });
          return;
        }
        if (!record) {
          writeLine({
            recordId: item.recordId,
            nin: item.nin,
            error: 'Create the voterlist record before checking its status.',
            retryable: false,
          });
          return;
        }
        if (record.dobAd !== item.dobAd
          || firstNameFromFullName(record.fullName).toLocaleLowerCase() !== item.firstname.toLocaleLowerCase()) {
          writeLine({
            recordId: item.recordId,
            nin: item.nin,
            error: 'The DOB and first name must match the saved voterlist record.',
            retryable: false,
          });
          return;
        }
        try {
          const result = await processSingleRecordCheck(req, record, {
            nin: item.nin,
            dobAd: item.dobAd,
            firstname: item.firstname,
            parallelCount,
          });
          writeLine({ recordId: String(record._id), nin: item.nin, ...result });
        } catch (error) {
          console.error('Batch voterlist status check failed for NIN:', item.nin, error.message);
          writeLine({
            recordId: String(record._id),
            nin: item.nin,
            error: 'Unable to check status right now. Please try again later.',
            retryable: true,
          });
        }
      }));

      res.end();
      return;
    }

    const nin = normalizeNin(body.nin);
    const dobAd = String(body.dobAd || '').trim();
    const firstname = String(body.firstname || '').trim();
    if (!nin || !isValidIsoDate(dobAd) || !firstname) {
      return sendJson(res, 400, { error: 'Enter a valid NIN, AD date of birth, and first name.' });
    }

    await connectToDatabase();
    const record = await VoterlistData.findOne({ nin });
    if (!record) return sendJson(res, 404, { error: 'Create the voterlist record before checking its status.' });
    if (record.dobAd !== dobAd
      || firstNameFromFullName(record.fullName).toLocaleLowerCase() !== firstname.toLocaleLowerCase()) {
      return sendJson(res, 400, { error: 'The DOB and first name must match the saved voterlist record.' });
    }

    const result = await processSingleRecordCheck(req, record, {
      nin,
      dobAd,
      firstname,
      parallelCount: body.parallelCount,
    });
    if (result.error) {
      return sendJson(res, result.statusCode || 404, { error: result.error });
    }
    return sendJson(res, 200, result);
  } catch (error) {
    console.error('Voterlist status check failed:', error.message);
    if (!res.headersSent) {
      return sendJson(res, 500, { error: 'Unable to check status right now. Please try again later.' });
    }
    if (!res.writableEnded) res.end();
  }
};
