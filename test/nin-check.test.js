const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractCaptchaCookies,
  extractCaptchaImage,
  stripHtmlTags,
  classifyNinStatusResponse,
  isCaptchaInvalidResponse,
  isRateLimitedResponse,
  isTransientPortalBodyError,
  formatNinNetworkError,
  NIN_PORTAL_CA_BUNDLE,
} = require('../lib/nin-check');
const ninCaptchaApi = require('../api/nin-captcha');
const ninCheckApi = require('../api/nin-check');

function mockResponse() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    end(body) {
      try {
        this.body = JSON.parse(body);
      } catch {
        this.body = body;
      }
      return this;
    },
  };
}

test('extracts base64 captcha image and strips optional data URI prefix', () => {
  assert.equal(extractCaptchaImage({ image: 'iVBORw0KGgoAAA==' }), 'iVBORw0KGgoAAA==');
  assert.equal(extractCaptchaImage({ image: 'data:image/png;base64,iVBORw0KGgoAAA==' }), 'iVBORw0KGgoAAA==');
  assert.equal(extractCaptchaImage({}), '');
  assert.equal(extractCaptchaImage(null), '');
});

test('extracts cookie key-value pairs from upstream set-cookie headers', () => {
  assert.equal(extractCaptchaCookies(['JSESSIONID=abc123; Path=/; HttpOnly', 'route=1; Secure']), 'JSESSIONID=abc123; route=1');
  assert.equal(extractCaptchaCookies('sid=xyz; Path=/'), 'sid=xyz');
  assert.equal(extractCaptchaCookies(undefined), '');
});

test('strips HTML tags cleanly from portal messages', () => {
  assert.equal(
    stripHtmlTags('Your NIN is <b>196-834-365-1</b>.<br/>Printed soon.'),
    'Your NIN is 196-834-365-1.\nPrinted soon.',
  );
  assert.equal(stripHtmlTags('A &amp; B &lt;test&gt;'), 'A & B <test>');
});

test('classifies Citizen Not Found 404 response as NOT_ONLINE without forcing status downgrade', () => {
  const payload = {
    timestamp: '2026-12-28T14:07:07.178092172',
    status: 404,
    error: 'Error Getting Data',
    message: 'The server sent HTTP status code 404: Citizen Not Found',
    errorList: null,
  };
  const fromNotOnline = classifyNinStatusResponse({
    httpStatus: 404,
    body: payload,
    currentStatus: 'NOT ONLINE',
  });
  assert.equal(fromNotOnline.classification, 'NOT_ONLINE');
  assert.equal(fromNotOnline.captchaInvalid, false);
  assert.equal(fromNotOnline.shouldAutoUpdate, false);
  assert.equal(fromNotOnline.nextStatus, 'NOT ONLINE');
  assert.equal(fromNotOnline.message, 'Citizen Not Found');

  const fromPending = classifyNinStatusResponse({
    httpStatus: 404,
    body: payload,
    currentStatus: 'PENDING',
  });
  assert.equal(fromPending.classification, 'NOT_ONLINE');
  assert.equal(fromPending.shouldAutoUpdate, false);
  assert.equal(fromPending.nextStatus, 'PENDING');
});

test('classifies APPROVED response as online and promotes NOT ONLINE to PENDING only', () => {
  const payload = {
    nin: '196-834-365-1',
    applicationStatus: 'APPROVED',
    ninStatus: 'PLANNED_FOR_PRODUCTION',
    message: 'Your application has been APPROVED. Your National Identification Number is <b>196-834-365-1</b>.\nYour card is in the printing process (PLANNED_FOR_PRODUCTION).',
    messageLoc: 'तपाईको आवेदन स्वीकृत भएको  छ । तपाईको राष्‍ट्रिय परिचय नम्‍बर <b>१९६-८३४-३६५-१</b> रहेको छ ।<br/>तपाईको कार्ड छापिने क्रममा रहेको छ ।',
  };

  const fromNotOnline = classifyNinStatusResponse({
    httpStatus: 200,
    body: payload,
    currentStatus: 'NOT ONLINE',
  });
  assert.equal(fromNotOnline.classification, 'APPROVED');
  assert.equal(fromNotOnline.shouldAutoUpdate, true);
  assert.equal(fromNotOnline.nextStatus, 'PENDING');
  assert.equal(fromNotOnline.applicationStatus, 'APPROVED');
  assert.equal(fromNotOnline.ninStatus, 'PLANNED_FOR_PRODUCTION');
  assert.doesNotMatch(fromNotOnline.message, /<b>/);
  assert.doesNotMatch(fromNotOnline.messageLoc, /<b>|<br\/>/);

  const fromPending = classifyNinStatusResponse({
    httpStatus: 200,
    body: payload,
    currentStatus: 'PENDING',
  });
  assert.equal(fromPending.classification, 'APPROVED');
  assert.equal(fromPending.shouldAutoUpdate, false);
  assert.equal(fromPending.nextStatus, 'PENDING');

  const fromDone = classifyNinStatusResponse({
    httpStatus: 200,
    body: payload,
    currentStatus: 'DONE',
  });
  assert.equal(fromDone.classification, 'APPROVED');
  assert.equal(fromDone.shouldAutoUpdate, false);
  assert.equal(fromDone.nextStatus, 'DONE');
});

test('detects invalid or expired captcha responses accurately', () => {
  assert.equal(isCaptchaInvalidResponse(400, { message: 'Invalid Captcha' }), true);
  assert.equal(isCaptchaInvalidResponse(403, { error: 'Captcha expired' }), true);
  assert.equal(isCaptchaInvalidResponse(400, { errorList: ['Wrong captcha code'] }), true);
  assert.equal(isCaptchaInvalidResponse(200, { message: 'Captcha verification failed' }), true);
  assert.equal(isCaptchaInvalidResponse(422, {
    timestamp: '2026-12-28T14:37:46.367060882',
    status: 422,
    error: 'Input Validation Failed',
    message: 'Captcha Validation Failed.',
    errorList: null,
  }), true);
  assert.equal(isCaptchaInvalidResponse(404, { message: 'The server sent HTTP status code 404: Citizen Not Found' }), false);

  const classified = classifyNinStatusResponse({
    httpStatus: 422,
    body: { status: 422, error: 'Input Validation Failed', message: 'Captcha Validation Failed.' },
    currentStatus: 'NOT ONLINE',
  });
  assert.equal(classified.classification, 'CAPTCHA_INVALID');
  assert.equal(classified.captchaInvalid, true);
  assert.equal(classified.shouldAutoUpdate, false);
});

test('detects transient portal transport and WSDL errors for automatic retry', () => {
  assert.equal(isTransientPortalBodyError({ message: 'HTTP transport error: java.net.ConnectException: Connection refused' }), true);
  assert.equal(isTransientPortalBodyError({ message: '2 counts of InaccessibleWSDLException.' }), true);
  assert.equal(isTransientPortalBodyError({ message: 'Client received SOAP Fault from server: Internal Error Please see the server log to find more detail regarding exact cause of the failure.' }), true);
  assert.equal(isTransientPortalBodyError({ message: 'Citizen Not Found' }), false);
});

test('detects rate-limit 429 responses cleanly', () => {
  assert.equal(isRateLimitedResponse(429, { message: 'Too many requests - 1 requests/1 seconds allowed.' }), true);
  assert.equal(isRateLimitedResponse(200, { message: 'Too many requests - 1 requests/1 seconds allowed.' }), true);
  assert.equal(isRateLimitedResponse(404, { message: 'Citizen Not Found' }), false);
});

test('formats NIN network errors cleanly and embeds GeoTrust intermediate CA', () => {
  assert.match(formatNinNetworkError({ code: 'ETIMEDOUT' }, 'NIN captcha server'), /timed out/i);
  assert.match(formatNinNetworkError({ code: 'ENOTFOUND' }, 'NIN captcha server'), /resolve/i);
  assert.match(formatNinNetworkError({ code: 'ECONNRESET' }, 'NIN portal'), /reset/i);
  assert.match(formatNinNetworkError({ code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' }, 'NIN portal'), /TLS certificate/i);
  assert.ok(NIN_PORTAL_CA_BUNDLE.some((pem) => pem.includes('MIIEjTCCA3WgAwIBAgIQDQd4KhM')));
});

test('classifies other unexpected responses as OTHER without changing status', () => {
  const payload = {
    applicationStatus: 'UNDER_VERIFICATION',
    ninStatus: 'PENDING',
    message: 'Your application is currently under verification at your ward office.',
    messageLoc: 'तपाईंको आवेदन हाल प्रमाणीकरणको प्रक्रियामा छ।',
  };
  const classified = classifyNinStatusResponse({
    httpStatus: 200,
    body: payload,
    currentStatus: 'NOT ONLINE',
  });
  assert.equal(classified.classification, 'OTHER');
  assert.equal(classified.captchaInvalid, false);
  assert.equal(classified.shouldAutoUpdate, false);
  assert.equal(classified.nextStatus, 'NOT ONLINE');
  assert.equal(classified.applicationStatus, 'UNDER_VERIFICATION');
  assert.equal(classified.messageLoc, 'तपाईंको आवेदन हाल प्रमाणीकरणको प्रक्रियामा छ।');

  const wsdlError = classifyNinStatusResponse({
    httpStatus: 500,
    body: { message: '2 counts of InaccessibleWSDLException.' },
    currentStatus: 'NOT ONLINE',
  });
  assert.equal(wsdlError.classification, 'OTHER');
  assert.equal(wsdlError.captchaInvalid, false);
  assert.equal(wsdlError.shouldAutoUpdate, false);

  const missingParams = classifyNinStatusResponse({
    httpStatus: 400,
    body: { message: 'The server sent HTTP status code 400: Missing or Invalid Input Parameters' },
    currentStatus: 'NOT ONLINE',
  });
  assert.equal(missingParams.classification, 'OTHER');
  assert.equal(missingParams.captchaInvalid, false);
  assert.equal(missingParams.shouldAutoUpdate, false);
  assert.equal(missingParams.message, 'Missing or Invalid Input Parameters');

  const notApprovedMessage = 'Your application has been NOT_APPROVED. If you have submitted another application before this one, it might be due to that. In such a case, please use the old RSN or NIN. Otherwise, please contact the nearest District Administration Office, Area Administration Office, or local authority.';
  const notApproved = classifyNinStatusResponse({
    httpStatus: 200,
    body: { applicationStatus: 'NOT_APPROVED', message: notApprovedMessage },
    currentStatus: 'NOT ONLINE',
  });
  assert.equal(notApproved.classification, 'NOT_APPROVED');
  assert.equal(notApproved.shouldSetAlertAndNotes, true);
  assert.equal(notApproved.shouldAutoUpdate, false);
  assert.equal(notApproved.message, notApprovedMessage);
});

test('NIN API endpoints reject unauthenticated requests', async () => {
  const captchaRes = mockResponse();
  await ninCaptchaApi({ method: 'GET', headers: {} }, captchaRes);
  assert.equal(captchaRes.statusCode, 401);

  const checkRes = mockResponse();
  await ninCheckApi({ method: 'POST', headers: {}, body: {} }, checkRes);
  assert.equal(checkRes.statusCode, 401);
});
