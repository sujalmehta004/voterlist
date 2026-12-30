const connectToDatabase = require('../lib/db');
const VoterlistData = require('../lib/models/VoterlistData');
const { saveRecordUpdate, saveStatusResponse } = require('../lib/voterlist-history');
const { hasValidSession } = require('../lib/auth');
const { readJsonBody, sendJson } = require('../lib/http');
const { normalizeNin } = require('../lib/records');
const {
  NIN_STATUS_BASE_URL,
  requestNinPortal,
  acquireNinUpstreamSlot,
  extendNinUpstreamBackoff,
  isRateLimitedResponse,
  isTransientPortalBodyError,
  classifyNinStatusResponse,
  formatNinNetworkError,
  extractNinPortalMessage,
} = require('../lib/nin-check');

const MAX_UPSTREAM_RATE_LIMIT_RETRIES = 4;
const RATE_LIMIT_BACKOFF_MS = [1200, 1600, 2200, 2800];

module.exports = async function ninCheck(req, res) {
  try {
    if (!await hasValidSession(req, res)) {
      return sendJson(res, 401, { error: 'Sign in to check NIN online status.' });
    }
    if (req.method !== 'POST') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    const body = await readJsonBody(req);
    const nin = normalizeNin(body.nin);
    const captchaCode = String(body.captchaCode || '').trim();
    const captchaCookies = typeof body.captchaCookies === 'string' ? body.captchaCookies.trim() : '';
    if (!nin) {
      return sendJson(res, 400, { error: 'Provide a valid 10-digit NIN.' });
    }
    if (!captchaCode) {
      return sendJson(res, 400, {
        error: 'Enter the captcha code before checking.',
        captchaInvalid: true,
      });
    }
    if (captchaCode.length > 32) {
      return sendJson(res, 400, {
        error: 'Captcha code is too long.',
        captchaInvalid: true,
      });
    }

    await connectToDatabase();
    const record = await VoterlistData.findOne({ nin });
    if (!record) {
      return sendJson(res, 404, { error: 'Voterlist record not found for this NIN.' });
    }

    const upstreamHeaders = { 'Captcha-Code': captchaCode };
    if (captchaCookies) upstreamHeaders.Cookie = captchaCookies;

    let upstream = null;
    let networkRetried = false;
    let transientBodyRetried = false;
    for (let attempt = 0; attempt <= MAX_UPSTREAM_RATE_LIMIT_RETRIES; attempt += 1) {
      await acquireNinUpstreamSlot();
      try {
        upstream = await requestNinPortal(
          `${NIN_STATUS_BASE_URL}${encodeURIComponent(nin)}`,
          { headers: upstreamHeaders, timeout: 45000 },
        );
      } catch (error) {
        const code = String(error?.code || '').toUpperCase();
        const isTransient = ['ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ESOCKETTIMEDOUT'].includes(code);
        if (isTransient && !networkRetried) {
          networkRetried = true;
          extendNinUpstreamBackoff(1200);
          continue;
        }
        console.error('NIN portal upstream request failed:', error.code || 'ERROR', error.message);
        return sendJson(res, 502, {
          error: formatNinNetworkError(error, 'NIN portal server'),
          errorCode: error.code || 'UPSTREAM_ERROR',
        });
      }

      if (isRateLimitedResponse(upstream.status, upstream.json ?? upstream.text, upstream.text)) {
        const backoffMs = RATE_LIMIT_BACKOFF_MS[attempt] || 2800;
        extendNinUpstreamBackoff(backoffMs);
        if (attempt === MAX_UPSTREAM_RATE_LIMIT_RETRIES) {
          const rateMessage = extractNinPortalMessage(upstream.json ?? upstream.text, upstream.text)
            || 'Too many requests - 1 requests/1 seconds allowed.';
          return sendJson(res, 429, {
            error: rateMessage,
            rateLimited: true,
            retryAfterMs: backoffMs,
            httpStatus: upstream.status || 429,
          });
        }
        continue;
      }

      if (!transientBodyRetried && isTransientPortalBodyError(upstream.json ?? upstream.text, upstream.text)) {
        transientBodyRetried = true;
        extendNinUpstreamBackoff(1200);
        continue;
      }

      break;
    }

    const classified = classifyNinStatusResponse({
      httpStatus: upstream.status,
      body: upstream.json ?? upstream.text,
      rawText: upstream.text,
      currentStatus: record.status,
    });

    if (classified.captchaInvalid) {
      return sendJson(res, 400, {
        error: classified.message,
        captchaInvalid: true,
        classification: 'CAPTCHA_INVALID',
        httpStatus: upstream.status,
        rawResponse: upstream.json ?? upstream.text,
      });
    }

    let updatedRecord = record;
    const previousStatus = record.status;
    let statusAutoUpdated = false;
    const updateFields = {};
    const changes = [];

    if (classified.shouldAutoUpdate && classified.nextStatus !== record.status) {
      updateFields.status = classified.nextStatus;
      statusAutoUpdated = true;
      changes.push({
        field: 'status',
        before: previousStatus,
        after: classified.nextStatus,
      });
    }

    if (classified.shouldSetAlertAndNotes && classified.message) {
      const nextAlert = String(classified.message).trim().slice(0, 1000);
      if (nextAlert && String(record.alertMessage || '') !== nextAlert) {
        updateFields.alertMessage = nextAlert;
        changes.push({
          field: 'alertMessage',
          before: record.alertMessage || '',
          after: nextAlert,
        });
      }
      const existingNotes = String(record.notes || '').trim();
      const nextNotes = !existingNotes
        ? nextAlert.slice(0, 2000)
        : existingNotes.includes(nextAlert)
          ? existingNotes
          : `${existingNotes}\n\n${nextAlert}`.slice(0, 2000);
      if (nextNotes !== String(record.notes || '')) {
        updateFields.notes = nextNotes;
        changes.push({
          field: 'notes',
          before: record.notes || '',
          after: nextNotes,
        });
      }
    }

    if (Object.keys(updateFields).length > 0) {
      const saved = await VoterlistData.findOneAndUpdate(
        { _id: record._id },
        { $set: updateFields },
        { new: true, runValidators: true },
      );
      if (!saved) {
        return sendJson(res, 404, { error: 'The voterlist record no longer exists.' });
      }
      updatedRecord = saved;
      if (changes.length) {
        await saveRecordUpdate(saved._id, changes);
      }
    }

    const historyResponse = {
      source: 'NIN_PORTAL',
      httpStatus: upstream.status,
      body: {
        message: classified.message,
        ...(classified.applicationStatus ? { applicationStatus: classified.applicationStatus } : {}),
        ...(classified.ninStatus ? { ninStatus: classified.ninStatus } : {}),
        ...(classified.messageLoc ? { messageLoc: classified.messageLoc } : {}),
      },
    };
    const { requestCount, responses } = await saveStatusResponse(updatedRecord._id, {
      searchSucceeded: classified.classification === 'APPROVED',
      fullResponse: historyResponse,
    });

    return sendJson(res, 200, {
      record: { ...updatedRecord.toObject(), statusCheckCount: requestCount },
      classification: classified.classification,
      retryable: Boolean(classified.retryable),
      httpStatus: classified.httpStatus,
      message: classified.message,
      messageLoc: classified.messageLoc,
      applicationStatus: classified.applicationStatus,
      ninStatus: classified.ninStatus,
      previousStatus,
      statusAutoUpdated,
      captchaInvalid: false,
      requestCount,
      responses,
      response: historyResponse,
      rawResponse: upstream.json ?? upstream.text,
    });
  } catch (error) {
    console.error('NIN online status check failed:', error.code || 'ERROR', error.message);
    return sendJson(res, 502, {
      error: formatNinNetworkError(error, 'NIN portal server'),
    });
  }
};
