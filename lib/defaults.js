'use strict';

/**
 * @fileoverview Default configuration for axios-mini.
 *
 * Contains the default transformRequest / transformResponse pipeline,
 * the default headers, validateStatus predicate, and adapter selection.
 */

const {
  isPlainObject,
  isArray,
  isFormData,
  isURLSearchParams,
  isBuffer,
  isStream,
  isArrayBuffer,
  normalizeHeaderName,
  isBrowserEnvironment,
} = require('./utils');

// ─── Default Transforms ───────────────────────────────────────────────────────

/**
 * Default transformRequest handler.
 *
 * - Plain objects / arrays → JSON-stringified + sets Content-Type header.
 * - FormData / URLSearchParams → passed through (browser sets multipart boundary).
 * - Buffer / Stream (Node.js) → passed through.
 * - Everything else → passed through unchanged.
 *
 * @param {*} data     Request body
 * @param {Object} headers  Mutable headers object (may be modified)
 * @returns {*} Transformed body
 */
function defaultTransformRequest(data, headers) {
  // Ensure Content-Type is consistently cased before we write it.
  normalizeHeaderName(headers, 'Content-Type');

  if (
    isFormData(data) ||
    isURLSearchParams(data) ||
    isBuffer(data) ||
    isStream(data) ||
    isArrayBuffer(data)
  ) {
    return data;
  }

  if (isPlainObject(data) || isArray(data)) {
    if (headers) {
      headers['Content-Type'] = 'application/json;charset=utf-8';
    }
    return JSON.stringify(data);
  }

  return data;
}

/**
 * Default transformResponse handler.
 *
 * Attempts to JSON-parse string responses.  If parsing fails the raw
 * string is returned unchanged (HTML pages, plain text, etc.).
 *
 * @param {*} data
 * @returns {*}
 */
function defaultTransformResponse(data) {
  if (typeof data !== 'string' || data === '') return data;
  try {
    return JSON.parse(data);
  } catch (_) {
    return data;
  }
}

// ─── Adapter Selection ────────────────────────────────────────────────────────

/**
 * Detect and return the appropriate adapter for the current runtime.
 * Uses XHR in browser-like environments; falls back to the Node.js
 * http/https adapter.
 *
 * @returns {Function}
 */
function getDefaultAdapter() {
  if (isBrowserEnvironment()) {
    return require('./adapters/xhr');
  }
  // Node.js (or any non-browser JS runtime with a process object)
  return require('./adapters/http');
}

// ─── Defaults Object ──────────────────────────────────────────────────────────

/**
 * Global defaults.  Instance defaults are merged on top of these.
 * Config-level options override instance defaults.
 *
 * @type {Object}
 */
const defaults = {
  /** Adapter function; auto-detected at runtime. */
  adapter: getDefaultAdapter(),

  /**
   * Request transform pipeline.
   * Each function receives `(data, headers)` and must return the new data.
   * Applied before the request is dispatched.
   *
   * @type {Function[]}
   */
  transformRequest: [defaultTransformRequest],

  /**
   * Response transform pipeline.
   * Each function receives `(data)` and must return the new data.
   * Applied after a successful response.
   *
   * @type {Function[]}
   */
  transformResponse: [defaultTransformResponse],

  /**
   * Default timeout in milliseconds.  0 means no timeout.
   * @type {number}
   */
  timeout: 0,

  /**
   * Hierarchical headers.
   * `common` is applied to every method.
   * Method-specific headers are merged on top for that method only.
   */
  headers: {
    common: {
      Accept: 'application/json, text/plain, */*',
    },
    delete: {},
    get: {},
    head: {},
    options: {},
    post: { 'Content-Type': 'application/json;charset=utf-8' },
    put: { 'Content-Type': 'application/json;charset=utf-8' },
    patch: { 'Content-Type': 'application/json;charset=utf-8' },
  },

  /**
   * HTTP status codes that resolve the promise (2xx by default).
   * Return `true` to resolve, `false` to reject.
   *
   * @param {number} status
   * @returns {boolean}
   */
  validateStatus(status) {
    return status >= 200 && status < 300;
  },

  /**
   * Maximum number of redirects to follow (Node.js adapter only).
   * @type {number}
   */
  maxRedirects: 5,
};

module.exports = defaults;
