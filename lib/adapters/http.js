'use strict';

/**
 * @fileoverview Node.js http/https adapter for axios-mini.
 *
 * Supports:
 *  - HTTP and HTTPS (auto-detected from URL protocol)
 *  - All HTTP methods + request body streaming
 *  - Basic auth (via URL credentials or config.auth)
 *  - Custom headers
 *  - Timeout (via socket.setTimeout + manual abort)
 *  - onDownloadProgress
 *  - Automatic redirects (up to config.maxRedirects)
 *  - CancelToken (Axios-style)
 *  - AbortSignal (AbortController-style)
 *  - responseType: 'arraybuffer' | 'stream' | default (string)
 */

const http = require('http');
const https = require('https');
const { URL } = require('url');
const { createError } = require('../core');
const { isStream, isBuffer, isString } = require('../utils');

/**
 * Convert request body to a Buffer (or keep as a Stream).
 *
 * @param {*} data
 * @returns {{ body: Buffer|import('stream').Readable|null, length: number|null }}
 */
function prepareBody(data) {
  if (data === null || data === undefined) {
    return { body: null, length: 0 };
  }
  if (isBuffer(data)) {
    return { body: data, length: data.length };
  }
  if (isStream(data)) {
    return { body: data, length: null }; // unknown length
  }
  if (isString(data)) {
    const buf = Buffer.from(data, 'utf8');
    return { body: buf, length: buf.length };
  }
  // Fallback: coerce to string
  const buf = Buffer.from(String(data), 'utf8');
  return { body: buf, length: buf.length };
}

/**
 * Internal: send a single HTTP/HTTPS request without redirect handling.
 *
 * @param {Object} config    Normalised config
 * @param {number} redirects Remaining redirect budget
 * @returns {Promise<Object>}
 */
function send(config, redirects) {
  return new Promise((resolve, reject) => {
    const {
      url,
      method = 'get',
      data,
      headers = {},
      timeout = 0,
      auth,
      onDownloadProgress,
      cancelToken,
      signal,
      validateStatus,
      responseType,
      maxRedirects = 5,
    } = config;

    // ── Parse URL ─────────────────────────────────────────────────────────────
    let parsedURL;
    try {
      parsedURL = new URL(url);
    } catch (_) {
      return reject(createError(`Invalid URL: ${url}`, config, 'ERR_INVALID_URL'));
    }

    // ── Authentication ────────────────────────────────────────────────────────
    if (auth && !parsedURL.username) {
      parsedURL.username = encodeURIComponent(auth.username || '');
      parsedURL.password = encodeURIComponent(auth.password || '');
    }

    const isHTTPS = parsedURL.protocol === 'https:';
    const transport = isHTTPS ? https : http;

    // ── Prepare body ──────────────────────────────────────────────────────────
    const { body, length } = prepareBody(data);

    // ── Build request headers ─────────────────────────────────────────────────
    const reqHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined && v !== null) {
        reqHeaders[k.toLowerCase()] = String(v);
      }
    }

    if (length !== null && length > 0) {
      reqHeaders['content-length'] = String(length);
    }

    // ── Node.js request options ───────────────────────────────────────────────
    const options = {
      protocol: parsedURL.protocol,
      hostname: parsedURL.hostname,
      port: parsedURL.port || (isHTTPS ? 443 : 80),
      path: parsedURL.pathname + parsedURL.search,
      method: method.toUpperCase(),
      headers: reqHeaders,
      auth: parsedURL.username
        ? `${decodeURIComponent(parsedURL.username)}:${decodeURIComponent(parsedURL.password)}`
        : undefined,
    };

    let aborted = false;
    let timerHandle = null;

    // ── Create request ────────────────────────────────────────────────────────
    const req = transport.request(options, (res) => {
      if (aborted) return;

      // ── Redirect handling ───────────────────────────────────────────────────
      const { statusCode, headers: resHeaders } = res;
      if (
        [301, 302, 303, 307, 308].includes(statusCode) &&
        resHeaders.location &&
        redirects < maxRedirects
      ) {
        // Drain the body so the socket can be reused.
        res.resume();
        clearTimeout(timerHandle);

        // 303 always becomes GET; 307/308 preserve method.
        let nextMethod = method;
        if (statusCode === 303) nextMethod = 'get';

        // Resolve the redirect URL (may be relative).
        let nextURL;
        try {
          nextURL = new URL(resHeaders.location, url).toString();
        } catch (_) {
          nextURL = resHeaders.location;
        }

        const nextConfig = {
          ...config,
          url: nextURL,
          method: nextMethod,
          // Strip body on 303 / 301+302 when method changes to GET.
          data: nextMethod === 'get' ? undefined : data,
        };

        resolve(send(nextConfig, redirects + 1));
        return;
      }

      // ── Accumulate response body ────────────────────────────────────────────
      const chunks = [];
      let downloaded = 0;
      const totalBytes = parseInt(resHeaders['content-length'] || '0', 10) || 0;

      res.on('data', (chunk) => {
        chunks.push(chunk);
        downloaded += chunk.length;

        if (onDownloadProgress) {
          onDownloadProgress({
            loaded: downloaded,
            total: totalBytes || undefined,
            progress: totalBytes ? downloaded / totalBytes : undefined,
            lengthComputable: totalBytes > 0,
            event: null,
          });
        }
      });

      res.on('end', () => {
        if (aborted) return;
        clearTimeout(timerHandle);

        const raw = Buffer.concat(chunks);

        let responseData;
        if (responseType === 'arraybuffer') {
          // Return a detached ArrayBuffer copy.
          const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
          responseData = ab;
        } else if (responseType === 'stream') {
          // For stream type just hand back the raw buffer (streaming was already
          // consumed above; full streaming would require a pass-through stream).
          responseData = raw;
        } else {
          responseData = raw.toString('utf8');
        }

        const response = {
          data: responseData,
          status: res.statusCode,
          statusText: res.statusMessage,
          headers: res.headers,
          config,
          request: req,
        };

        if (validateStatus && !validateStatus(response.status)) {
          reject(
            createError(
              `Request failed with status code ${response.status}`,
              config,
              null,
              req,
              response,
            ),
          );
        } else {
          resolve(response);
        }
      });

      res.on('error', (err) => {
        if (aborted) return;
        reject(createError(err.message, config, 'ERR_NETWORK', req));
      });
    });

    // ── Error handling ────────────────────────────────────────────────────────
    req.on('error', (err) => {
      if (aborted) return;
      clearTimeout(timerHandle);
      reject(createError(err.message, config, 'ERR_NETWORK', req));
    });

    // ── Timeout ───────────────────────────────────────────────────────────────
    if (timeout > 0) {
      timerHandle = setTimeout(() => {
        aborted = true;
        req.destroy();
        reject(
          createError(
            `timeout of ${timeout}ms exceeded`,
            config,
            'ECONNABORTED',
            req,
          ),
        );
      }, timeout);
    }

    // ── CancelToken ───────────────────────────────────────────────────────────
    if (cancelToken) {
      cancelToken.subscribe((cancel) => {
        if (aborted) return;
        aborted = true;
        clearTimeout(timerHandle);
        req.destroy();
        reject(cancel);
      });
    }

    // ── AbortSignal ───────────────────────────────────────────────────────────
    if (signal) {
      const onAbort = () => {
        if (aborted) return;
        aborted = true;
        clearTimeout(timerHandle);
        req.destroy();
        reject(createError('The operation was aborted.', config, 'ECONNABORTED', req));
      };

      if (signal.aborted) {
        onAbort();
        return;
      }

      signal.addEventListener('abort', onAbort);
      req.on('close', () => signal.removeEventListener('abort', onAbort));
    }

    // ── Send body ─────────────────────────────────────────────────────────────
    if (body) {
      if (isStream(body)) {
        body.pipe(req);
      } else {
        req.write(body);
        req.end();
      }
    } else {
      req.end();
    }
  });
}

/**
 * Public adapter entry point.
 *
 * @param {Object} config
 * @returns {Promise<Object>}
 */
function httpAdapter(config) {
  return send(config, 0);
}

module.exports = httpAdapter;
