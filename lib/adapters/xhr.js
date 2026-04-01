'use strict';

/**
 * @fileoverview XMLHttpRequest adapter – used in browser environments.
 *
 * Supports:
 *  - All HTTP methods
 *  - Custom headers
 *  - Timeout
 *  - withCredentials / CORS
 *  - Basic authentication
 *  - onUploadProgress / onDownloadProgress
 *  - CancelToken  (Axios-style)
 *  - AbortSignal  (fetch-style / AbortController)
 *  - responseType (arraybuffer, blob, document, json, text)
 */

const { parseHeaders, isUndefined } = require('../utils');
const { createError } = require('../core');

/**
 * Send an HTTP request using XMLHttpRequest.
 *
 * @param {Object} config  Normalised axios-mini config
 * @returns {Promise<Object>} Axios response schema
 */
function xhrAdapter(config) {
  return new Promise((resolve, reject) => {
    const {
      url,
      method = 'get',
      data,
      headers = {},
      responseType,
      timeout = 0,
      withCredentials = false,
      auth,
      onUploadProgress,
      onDownloadProgress,
      cancelToken,
      signal,
      validateStatus,
    } = config;

    const request = new XMLHttpRequest();

    // ── Basic Authentication ────────────────────────────────────────────────
    // Prefer the config.auth object; fall back to credentials encoded in the URL.
    if (auth) {
      const encoded = btoa(`${auth.username || ''}:${auth.password || ''}`);
      headers['Authorization'] = `Basic ${encoded}`;
    }

    request.open(method.toUpperCase(), url, /* async */ true);

    // ── Request options ─────────────────────────────────────────────────────
    request.timeout = timeout;

    if (responseType && responseType !== 'json') {
      // 'json' responseType is handled in the transform pipeline; asking XHR
      // to parse it would bypass our transformResponse chain.
      request.responseType = responseType;
    }

    if (withCredentials) {
      request.withCredentials = true;
    }

    // ── Set Headers ─────────────────────────────────────────────────────────
    for (const [key, val] of Object.entries(headers)) {
      if (!isUndefined(val)) {
        // Skip Content-Type for FormData – the browser sets it with the
        // correct multipart boundary automatically.
        if (
          key.toLowerCase() === 'content-type' &&
          typeof FormData !== 'undefined' &&
          data instanceof FormData
        ) {
          continue;
        }
        request.setRequestHeader(key, String(val));
      }
    }

    // ── Resolve / Reject helpers ─────────────────────────────────────────────
    function settle(response) {
      if (validateStatus && !validateStatus(response.status)) {
        reject(
          createError(
            `Request failed with status code ${response.status}`,
            config,
            null,
            request,
            response,
          ),
        );
      } else {
        resolve(response);
      }
    }

    // ── Event handlers ───────────────────────────────────────────────────────
    request.onload = function () {
      if (!request || request.readyState !== 4) return;

      // Prefer `responseText` for text-like responses so our JSON transform
      // can run; use `response` for typed responses (arraybuffer, blob…).
      const rawData =
        request.responseType && request.responseType !== 'text'
          ? request.response
          : request.responseText;

      const response = {
        data: rawData,
        status: request.status,
        statusText: request.statusText,
        headers: parseHeaders(request.getAllResponseHeaders()),
        config,
        request,
      };

      settle(response);
    };

    request.onerror = function () {
      reject(createError('Network Error', config, 'ERR_NETWORK', request));
    };

    request.ontimeout = function () {
      reject(
        createError(
          `timeout of ${timeout}ms exceeded`,
          config,
          'ECONNABORTED',
          request,
        ),
      );
    };

    request.onabort = function () {
      if (!request) return;
      reject(createError('Request aborted', config, 'ECONNABORTED', request));
    };

    // ── Progress Events ──────────────────────────────────────────────────────
    if (onUploadProgress && request.upload) {
      request.upload.addEventListener('progress', onUploadProgress);
    }

    if (onDownloadProgress) {
      request.addEventListener('progress', onDownloadProgress);
    }

    // ── Cancellation ─────────────────────────────────────────────────────────
    // Axios-style CancelToken
    if (cancelToken) {
      cancelToken.subscribe((cancel) => {
        if (!request) return;
        request.abort();
        reject(cancel);
      });
    }

    // Fetch-style AbortSignal (AbortController)
    if (signal) {
      const onAbort = () => {
        if (!request) return;
        request.abort();
        reject(createError('The operation was aborted.', config, 'ECONNABORTED', request));
      };

      if (signal.aborted) {
        onAbort();
        return;
      }

      signal.addEventListener('abort', onAbort);
      // Clean up the listener once the request completes.
      request.addEventListener('loadend', () => {
        signal.removeEventListener('abort', onAbort);
      });
    }

    // ── Send ─────────────────────────────────────────────────────────────────
    request.send(data !== undefined && data !== null ? data : null);
  });
}

module.exports = xhrAdapter;
