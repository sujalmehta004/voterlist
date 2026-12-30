const https = require('https');
const tls = require('tls');
const zlib = require('zlib');

const NIN_PORTAL_ORIGIN = 'https://citizenportal.donidcr.gov.np';
const NIN_PORTAL_REFERER = 'https://citizenportal.donidcr.gov.np/';
const NIN_CAPTCHA_URL = 'https://captcha-citizenportal.donidcr.gov.np/api/captcha';
const NIN_STATUS_BASE_URL = 'https://api-citizenportal.donidcr.gov.np/api/v1/ninStatus/searchByNIN/';
const NIN_PORTAL_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

const VALID_RECORD_STATUSES = ['NOT ONLINE', 'PENDING', 'DONE'];

// Public DigiCert/GeoTrust intermediate CA omitted by *.donidcr.gov.np TLS handshake.
// Keeping this in the CA bundle preserves strict TLS certificate & hostname verification.
// Source: http://cacerts.geotrust.com/GeoTrustTLSRSACAG1.crt (Issuer: DigiCert Global Root G2, valid through 2027-11-02).
const GEOTRUST_TLS_RSA_CA_G1_PEM = [
  '-----BEGIN CERTIFICATE-----',
  'MIIEjTCCA3WgAwIBAgIQDQd4KhM/xvmlcpbhMf/ReTANBgkqhkiG9w0BAQsFADBh',
  'MQswCQYDVQQGEwJVUzEVMBMGA1UEChMMRGlnaUNlcnQgSW5jMRkwFwYDVQQLExB3',
  'd3cuZGlnaWNlcnQuY29tMSAwHgYDVQQDExdEaWdpQ2VydCBHbG9iYWwgUm9vdCBH',
  'MjAeFw0xNzExMDIxMjIzMzdaFw0yNzExMDIxMjIzMzdaMGAxCzAJBgNVBAYTAlVT',
  'MRUwEwYDVQQKEwxEaWdpQ2VydCBJbmMxGTAXBgNVBAsTEHd3dy5kaWdpY2VydC5j',
  'b20xHzAdBgNVBAMTFkdlb1RydXN0IFRMUyBSU0EgQ0EgRzEwggEiMA0GCSqGSIb3',
  'DQEBAQUAA4IBDwAwggEKAoIBAQC+F+jsvikKy/65LWEx/TMkCDIuWegh1Ngwvm4Q',
  'yISgP7oU5d79eoySG3vOhC3w/3jEMuipoH1fBtp7m0tTpsYbAhch4XA7rfuD6whU',
  'gajeErLVxoiWMPkC/DnUvbgi74BJmdBiuGHQSd7LwsuXpTEGG9fYXcbTVN5SATYq',
  'DfbexbYxTMwVJWoVb6lrBEgM3gBBqiiAiy800xu1Nq07JdCIQkBsNpFtZbIZhsDS',
  'fzlGWP4wEmBQ3O67c+ZXkFr2DcrXBEtHam80Gp2SNhou2U5U7UesDL/xgLK6/0d7',
  '6TnEVMSUVJkZ8VeZr+IUIlvoLrtjLbqugb0T3OYXW+CQU0kBAgMBAAGjggFAMIIB',
  'PDAdBgNVHQ4EFgQUlE/UXYvkpOKmgP792PkA76O+AlcwHwYDVR0jBBgwFoAUTiJU',
  'IBiV5uNu5g/6+rkS7QYXjzkwDgYDVR0PAQH/BAQDAgGGMB0GA1UdJQQWMBQGCCsG',
  'AQUFBwMBBggrBgEFBQcDAjASBgNVHRMBAf8ECDAGAQH/AgEAMDQGCCsGAQUFBwEB',
  'BCgwJjAkBggrBgEFBQcwAYYYaHR0cDovL29jc3AuZGlnaWNlcnQuY29tMEIGA1Ud',
  'HwQ7MDkwN6A1oDOGMWh0dHA6Ly9jcmwzLmRpZ2ljZXJ0LmNvbS9EaWdpQ2VydEds',
  'b2JhbFJvb3RHMi5jcmwwPQYDVR0gBDYwNDAyBgRVHSAAMCowKAYIKwYBBQUHAgEW',
  'HGh0dHBzOi8vd3d3LmRpZ2ljZXJ0LmNvbS9DUFMwDQYJKoZIhvcNAQELBQADggEB',
  'AIIcBDqC6cWpyGUSXAjjAcYwsK4iiGF7KweG97i1RJz1kwZhRoo6orU1JtBYnjzB',
  'c4+/sXmnHJk3mlPyL1xuIAt9sMeC7+vreRIF5wFBC0MCN5sbHwhNN1JzKbifNeP5',
  'ozpZdQFmkCo+neBiKR6HqIA+LMTMCMMuv2khGGuPHmtDze4GmEGZtYLyF8EQpa5Y',
  'jPuV6k2Cr/N3XxFpT3hRpt/3usU/Zb9wfKPtWpoznZ4/44c1p9rzFcZYrWkj3A+7',
  'TNBJE0GmP2fhXhP1D/XVfIW/h0yCJGEiV9Glm/uGOa3DXHlmbAcxSyCRraG+ZBkA',
  '7h4SeM6Y8l/7MBRpPCz6l8Y=',
  '-----END CERTIFICATE-----',
].join('\n');

const NIN_PORTAL_CA_BUNDLE = [...tls.rootCertificates, GEOTRUST_TLS_RSA_CA_G1_PEM];
const NIN_UPSTREAM_MIN_GAP_MS = 1050;
let nextNinStatusDispatchAt = 0;
let ninStatusDispatchChain = Promise.resolve();

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function acquireNinUpstreamSlot() {
  const slot = ninStatusDispatchChain.then(async () => {
    const wait = nextNinStatusDispatchAt - Date.now();
    if (wait > 0) await waitMs(wait);
    nextNinStatusDispatchAt = Date.now() + NIN_UPSTREAM_MIN_GAP_MS;
  });
  ninStatusDispatchChain = slot.catch(() => {});
  return slot;
}

function extendNinUpstreamBackoff(delayMs = 1200) {
  const target = Date.now() + Math.max(NIN_UPSTREAM_MIN_GAP_MS, delayMs);
  if (target > nextNinStatusDispatchAt) nextNinStatusDispatchAt = target;
}

function buildNinPortalHeaders(extraHeaders = {}) {
  return {
    'User-Agent': NIN_PORTAL_UA,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Accept-Encoding': 'gzip, deflate, br',
    Origin: NIN_PORTAL_ORIGIN,
    Referer: NIN_PORTAL_REFERER,
    'Sec-Ch-Ua': '"Not.A/Brand";v="24", "Chromium";v="158"',
    'Sec-Ch-Ua-Mobile': '?0',
    'Sec-Ch-Ua-Platform': '"macOS"',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-site',
    Priority: 'u=1, i',
    ...extraHeaders,
  };
}

function decompressBody(buffer, contentEncoding = '') {
  const encoding = String(contentEncoding || '').toLowerCase().trim();
  if (!buffer.length) return buffer;
  try {
    if (encoding === 'gzip' || encoding === 'x-gzip') return zlib.gunzipSync(buffer);
    if (encoding === 'deflate') return zlib.inflateSync(buffer);
    if (encoding === 'br') return zlib.brotliDecompressSync(buffer);
  } catch {
    return buffer;
  }
  return buffer;
}

function requestNinPortal(url, { headers = {}, timeout = 45000 } = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const req = https.request({
      method: 'GET',
      hostname: urlObj.hostname,
      path: urlObj.pathname + urlObj.search,
      servername: urlObj.hostname,
      ca: NIN_PORTAL_CA_BUNDLE,
      rejectUnauthorized: true,
      agent: false,
      headers: buildNinPortalHeaders({ Connection: 'close', ...headers }),
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = decompressBody(Buffer.concat(chunks), res.headers['content-encoding']);
        const text = raw.toString('utf8');
        let json = null;
        try {
          json = text ? JSON.parse(text) : null;
        } catch {
          json = null;
        }
        resolve({
          status: res.statusCode || 0,
          headers: res.headers || {},
          text,
          json,
        });
      });
    });

    req.on('error', reject);
    req.setTimeout(timeout, () => {
      const error = new Error('NIN portal request timed out.');
      error.code = 'ETIMEDOUT';
      req.destroy(error);
    });
    req.end();
  });
}

function extractCaptchaCookies(setCookieHeader) {
  if (!setCookieHeader) return '';
  const values = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return values
    .map((entry) => String(entry || '').split(';')[0].trim())
    .filter(Boolean)
    .join('; ');
}

function extractCaptchaImage(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const image = typeof payload.image === 'string' ? payload.image.trim() : '';
  if (!image) return '';
  return image.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
}

function stripHtmlTags(value = '') {
  return String(value || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractErrorListText(errorList) {
  if (!errorList) return '';
  if (typeof errorList === 'string') return errorList.trim();
  if (!Array.isArray(errorList)) return '';
  return errorList
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') {
        return String(item.message || item.error || item.detail || '').trim();
      }
      return '';
    })
    .filter(Boolean)
    .join('; ');
}

function cleanNinPortalMessage(value = '') {
  const stripped = stripHtmlTags(value);
  return stripped.replace(/^the server sent http status code \d+\s*:\s*/i, '').trim();
}

function extractNinPortalMessage(body, rawText = '') {
  if (body && typeof body === 'object') {
    const message = cleanNinPortalMessage(body.message || '');
    if (message) return message;
    const errorListText = cleanNinPortalMessage(extractErrorListText(body.errorList));
    if (errorListText) return errorListText;
    const error = cleanNinPortalMessage(body.error || body.detail || body.description || '');
    if (error) return error;
  }
  if (typeof body === 'string') {
    const cleaned = cleanNinPortalMessage(body);
    if (cleaned) return cleaned;
  }
  return cleanNinPortalMessage(rawText || '');
}

function isCaptchaInvalidResponse(httpStatus, body, rawText = '') {
  const parts = [];
  if (body && typeof body === 'object') {
    parts.push(body.message, body.error, body.detail, body.description, extractErrorListText(body.errorList));
  } else if (typeof body === 'string') {
    parts.push(body);
  }
  if (rawText) parts.push(rawText);
  const combined = parts.filter(Boolean).join(' ').toLowerCase();
  if (!combined) return false;
  if (/(?:invalid|wrong|incorrect|expired|mismatch|bad|missing|required|failed|not\s*match|not\s*valid).{0,25}captcha|captcha.{0,30}(?:invalid|wrong|incorrect|expired|mismatch|bad|missing|required|failed|not\s*match|not\s*valid|verify|validation|error)/i.test(combined)) {
    return true;
  }
  if ([400, 401, 403, 422].includes(Number(httpStatus)) && /captcha/i.test(combined)) {
    return true;
  }
  return false;
}

function isRateLimitedResponse(httpStatus, body, rawText = '') {
  if (Number(httpStatus) === 429) return true;
  const parts = [];
  if (body && typeof body === 'object') {
    parts.push(body.message, body.error, body.detail, body.description, extractErrorListText(body.errorList));
  } else if (typeof body === 'string') {
    parts.push(body);
  }
  if (rawText) parts.push(rawText);
  const combined = parts.filter(Boolean).join(' ').toLowerCase();
  return /too many requests|rate\s*limit|requests?\s*\/\s*\d+\s*second/i.test(combined);
}

function isTransientPortalBodyError(body, rawText = '') {
  const message = extractNinPortalMessage(body, rawText);
  if (!message) return false;
  return /soap fault|internal error|inaccessiblewsdlexception|http transport error|connectexception|connection refused/i.test(message);
}

function classifyNinStatusResponse({
  httpStatus = 0,
  body = null,
  rawText = '',
  currentStatus = 'NOT ONLINE',
} = {}) {
  const normalizedCurrent = VALID_RECORD_STATUSES.includes(String(currentStatus || '').toUpperCase())
    ? String(currentStatus).toUpperCase()
    : 'NOT ONLINE';
  const message = extractNinPortalMessage(body, rawText);
  const messageLoc = body && typeof body === 'object' ? stripHtmlTags(body.messageLoc || '') : '';
  const applicationStatus = body && typeof body === 'object' && body.applicationStatus
    ? String(body.applicationStatus).trim()
    : '';
  const ninStatus = body && typeof body === 'object' && body.ninStatus
    ? String(body.ninStatus).trim()
    : '';
  const errorText = body && typeof body === 'object'
    ? stripHtmlTags([body.error, extractErrorListText(body.errorList)].filter(Boolean).join(' · '))
    : '';
  const searchable = [message, errorText, applicationStatus, stripHtmlTags(rawText)].filter(Boolean).join(' ');

  if (isCaptchaInvalidResponse(httpStatus, body, rawText)) {
    return {
      classification: 'CAPTCHA_INVALID',
      httpStatus,
      message: message || 'Invalid or expired captcha code.',
      messageLoc,
      applicationStatus,
      ninStatus,
      nextStatus: normalizedCurrent,
      shouldAutoUpdate: false,
      captchaInvalid: true,
    };
  }

  if (
    /your application has been not_approved/i.test(message)
    || applicationStatus.toUpperCase() === 'NOT_APPROVED'
  ) {
    return {
      classification: 'NOT_APPROVED',
      httpStatus,
      message: message || 'Your application has been NOT_APPROVED.',
      messageLoc,
      applicationStatus: applicationStatus || 'NOT_APPROVED',
      ninStatus,
      nextStatus: normalizedCurrent,
      shouldAutoUpdate: false,
      shouldSetAlertAndNotes: true,
      captchaInvalid: false,
    };
  }

  if (
    /your application has been approved/i.test(message)
    || (httpStatus >= 200 && httpStatus < 300 && applicationStatus.toUpperCase() === 'APPROVED')
  ) {
    const moveToPending = normalizedCurrent === 'NOT ONLINE';
    return {
      classification: 'APPROVED',
      httpStatus,
      message: message || 'Your application has been APPROVED.',
      messageLoc,
      applicationStatus: applicationStatus || 'APPROVED',
      ninStatus,
      nextStatus: moveToPending ? 'PENDING' : normalizedCurrent,
      shouldAutoUpdate: moveToPending,
      captchaInvalid: false,
    };
  }

  if (
    Number(httpStatus) === 404
    || /citizen\s*not\s*found|record\s*not\s*found|nin\s*not\s*found/i.test(searchable)
  ) {
    return {
      classification: 'NOT_ONLINE',
      httpStatus,
      message: message || 'Citizen Not Found',
      messageLoc,
      applicationStatus,
      ninStatus,
      nextStatus: normalizedCurrent,
      shouldAutoUpdate: false,
      captchaInvalid: false,
    };
  }

  return {
    classification: 'OTHER',
    httpStatus,
    message: message || `Unexpected response (HTTP ${httpStatus || 'unknown'}).`,
    messageLoc,
    applicationStatus,
    ninStatus,
    nextStatus: normalizedCurrent,
    shouldAutoUpdate: false,
    captchaInvalid: false,
    retryable: isTransientPortalBodyError(body, rawText),
  };
}

function formatNinNetworkError(error, context = 'NIN portal') {
  const code = String(error?.code || '').toUpperCase();
  if (code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT') {
    return `${context} timed out. Please try again in a moment.`;
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return `Could not resolve ${context} host. Check the server connection.`;
  }
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') {
    return `Connection to ${context} was reset or refused. Please retry.`;
  }
  if (code.includes('CERT') || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
    return `TLS certificate verification failed for ${context}.`;
  }
  return `Unable to reach the ${context} (${code || 'network error'}). Please try again.`;
}

module.exports = {
  NIN_CAPTCHA_URL,
  NIN_STATUS_BASE_URL,
  NIN_PORTAL_CA_BUNDLE,
  NIN_UPSTREAM_MIN_GAP_MS,
  VALID_RECORD_STATUSES,
  acquireNinUpstreamSlot,
  extendNinUpstreamBackoff,
  waitMs,
  buildNinPortalHeaders,
  decompressBody,
  requestNinPortal,
  extractCaptchaCookies,
  extractCaptchaImage,
  stripHtmlTags,
  extractNinPortalMessage,
  isCaptchaInvalidResponse,
  isRateLimitedResponse,
  isTransientPortalBodyError,
  classifyNinStatusResponse,
  formatNinNetworkError,
};
