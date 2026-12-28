const { hasValidSession } = require('../lib/auth');
const { sendJson } = require('../lib/http');
const {
  NIN_CAPTCHA_URL,
  requestNinPortal,
  extractCaptchaCookies,
  extractCaptchaImage,
  formatNinNetworkError,
} = require('../lib/nin-check');

module.exports = async function ninCaptcha(req, res) {
  try {
    if (!await hasValidSession(req, res)) {
      return sendJson(res, 401, { error: 'Sign in to load the NIN captcha.' });
    }
    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    const upstream = await requestNinPortal(NIN_CAPTCHA_URL, {
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
      timeout: 15000,
    });

    if (upstream.status < 200 || upstream.status >= 300) {
      return sendJson(res, 502, {
        error: `NIN captcha server returned HTTP ${upstream.status || 'error'}. Please try refreshing.`,
      });
    }

    const image = extractCaptchaImage(upstream.json);
    if (!image) {
      return sendJson(res, 502, {
        error: 'NIN captcha server did not return a captcha image. Please try refreshing.',
      });
    }

    const captchaCookies = extractCaptchaCookies(upstream.headers['set-cookie']);
    return sendJson(res, 200, {
      image,
      mimeType: 'image/png',
      captchaCookies,
    });
  } catch (error) {
    console.error('NIN captcha fetch failed:', error.code || 'ERROR', error.message);
    return sendJson(res, 502, {
      error: formatNinNetworkError(error, 'NIN captcha server'),
    });
  }
};
