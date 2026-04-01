'use strict';

/**
 * @fileoverview Utility functions for axios-mini.
 * Pure, side-effect-free helpers used throughout the library.
 */

// ─── Type Checks ────────────────────────────────────────────────────────────

/** @param {*} val @returns {boolean} */
const isUndefined = (val) => typeof val === 'undefined';

/** @param {*} val @returns {boolean} */
const isString = (val) => typeof val === 'string';

/** @param {*} val @returns {boolean} */
const isNumber = (val) => typeof val === 'number';

/** @param {*} val @returns {boolean} */
const isFunction = (val) => typeof val === 'function';

/** @param {*} val @returns {boolean} */
const isArray = (val) => Array.isArray(val);

/**
 * Returns true for plain objects created via `{}` or `Object.create(null)`.
 * @param {*} val
 * @returns {boolean}
 */
function isPlainObject(val) {
  if (typeof val !== 'object' || val === null) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Returns true for FormData instances (browser & Node.js form-data).
 * @param {*} val
 * @returns {boolean}
 */
function isFormData(val) {
  return typeof FormData !== 'undefined' && val instanceof FormData;
}

/**
 * Returns true for URLSearchParams instances.
 * @param {*} val
 * @returns {boolean}
 */
function isURLSearchParams(val) {
  return typeof URLSearchParams !== 'undefined' && val instanceof URLSearchParams;
}

/**
 * Returns true for ArrayBuffer instances.
 * @param {*} val
 * @returns {boolean}
 */
function isArrayBuffer(val) {
  return Object.prototype.toString.call(val) === '[object ArrayBuffer]';
}

/**
 * Returns true for Node.js Buffer instances.
 * @param {*} val
 * @returns {boolean}
 */
function isBuffer(val) {
  return typeof Buffer !== 'undefined' && Buffer.isBuffer(val);
}

/**
 * Returns true for Node.js Readable stream instances.
 * @param {*} val
 * @returns {boolean}
 */
function isStream(val) {
  return val !== null && typeof val === 'object' && typeof val.pipe === 'function';
}

/**
 * Returns true when running in a browser-like environment (has XMLHttpRequest).
 * @returns {boolean}
 */
function isBrowserEnvironment() {
  return typeof XMLHttpRequest !== 'undefined';
}

// ─── Object Helpers ─────────────────────────────────────────────────────────

/**
 * Deep merge any number of plain objects. Arrays are replaced, not merged.
 * Does not mutate any source; returns a new object.
 *
 * @param {...Object} sources
 * @returns {Object}
 */
function merge(...sources) {
  const result = Object.create(null);
  for (const source of sources) {
    if (source == null) continue;
    for (const key of Object.keys(source)) {
      const srcVal = source[key];
      const dstVal = result[key];
      if (isPlainObject(dstVal) && isPlainObject(srcVal)) {
        result[key] = merge(dstVal, srcVal);
      } else if (isPlainObject(srcVal)) {
        result[key] = merge({}, srcVal);
      } else if (isArray(srcVal)) {
        result[key] = srcVal.slice();
      } else {
        result[key] = srcVal;
      }
    }
  }
  return result;
}

/**
 * Copy all enumerable own properties from `source` onto `target`.
 * If `thisArg` is provided, functions are bound to it.
 *
 * @param {Object} target
 * @param {Object} source
 * @param {*} [thisArg]
 * @returns {Object} target
 */
function extend(target, source, thisArg) {
  for (const key of Object.keys(source)) {
    if (thisArg && isFunction(source[key])) {
      target[key] = source[key].bind(thisArg);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

// ─── URL / Params ────────────────────────────────────────────────────────────

/**
 * Serialize a params object into a query string.
 * - Skips null / undefined values.
 * - Arrays become repeated keys: `ids[]=1&ids[]=2`.
 * - Dates are serialized to ISO 8601.
 * - Plain objects are JSON-stringified.
 *
 * @param {Object} params
 * @returns {string}
 */
function serializeParams(params) {
  const parts = [];
  for (const [rawKey, val] of Object.entries(params)) {
    if (val === null || val === undefined) continue;
    const values = isArray(val) ? val : [val];
    for (const v of values) {
      let serialized;
      if (v instanceof Date) {
        serialized = v.toISOString();
      } else if (isPlainObject(v)) {
        serialized = JSON.stringify(v);
      } else {
        serialized = String(v);
      }
      parts.push(`${encodeURIComponent(rawKey)}=${encodeURIComponent(serialized)}`);
    }
  }
  return parts.join('&');
}

/**
 * Append serialized params to a URL, stripping any existing hash fragment.
 *
 * @param {string} url
 * @param {Object|string|URLSearchParams} [params]
 * @param {Function} [paramsSerializer] Custom serializer
 * @returns {string}
 */
function buildURL(url, params, paramsSerializer) {
  if (!params) return url;

  let serialized;
  if (paramsSerializer && isFunction(paramsSerializer)) {
    serialized = paramsSerializer(params);
  } else if (isURLSearchParams(params)) {
    serialized = params.toString();
  } else if (isString(params)) {
    serialized = params;
  } else {
    serialized = serializeParams(params);
  }

  if (serialized) {
    // Strip hash before appending query
    const hashIdx = url.indexOf('#');
    if (hashIdx !== -1) url = url.slice(0, hashIdx);
    url += (url.includes('?') ? '&' : '?') + serialized;
  }

  return url;
}

/**
 * Combine a base URL and a relative URL. If `relativeURL` is already
 * absolute it is returned unchanged.
 *
 * @param {string} baseURL
 * @param {string} relativeURL
 * @returns {string}
 */
function combineURLs(baseURL, relativeURL) {
  if (!relativeURL) return baseURL;
  if (!baseURL) return relativeURL;
  if (isAbsoluteURL(relativeURL)) return relativeURL;
  return baseURL.replace(/\/+$/, '') + '/' + relativeURL.replace(/^\/+/, '');
}

/**
 * Returns true if the URL has a scheme (e.g. `https://`).
 * @param {string} url
 * @returns {boolean}
 */
function isAbsoluteURL(url) {
  return /^([a-z][a-z\d+\-.]*:)?\/\//i.test(url);
}

// ─── Header Helpers ──────────────────────────────────────────────────────────

/**
 * Rename a header to its canonical casing if it exists under a different case.
 * Mutates `headers` in place.
 *
 * @param {Object} headers
 * @param {string} normalizedName  e.g. 'Content-Type'
 */
function normalizeHeaderName(headers, normalizedName) {
  if (!headers) return;
  const upper = normalizedName.toUpperCase();
  for (const key of Object.keys(headers)) {
    if (key !== normalizedName && key.toUpperCase() === upper) {
      headers[normalizedName] = headers[key];
      delete headers[key];
    }
  }
}

/**
 * Parse a raw HTTP header string (as returned by XHR's `getAllResponseHeaders()`)
 * into a plain object with lower-cased keys.
 *
 * @param {string} rawHeaders
 * @returns {Object}
 */
function parseHeaders(rawHeaders) {
  const headers = {};
  if (!rawHeaders) return headers;
  for (const line of rawHeaders.trim().split('\n')) {
    const colon = line.indexOf(':');
    if (colon > 0) {
      const key = line.slice(0, colon).trim().toLowerCase();
      const val = line.slice(colon + 1).trim();
      if (key) headers[key] = val;
    }
  }
  return headers;
}

module.exports = {
  isUndefined,
  isString,
  isNumber,
  isFunction,
  isArray,
  isPlainObject,
  isFormData,
  isURLSearchParams,
  isArrayBuffer,
  isBuffer,
  isStream,
  isBrowserEnvironment,
  merge,
  extend,
  serializeParams,
  buildURL,
  combineURLs,
  isAbsoluteURL,
  normalizeHeaderName,
  parseHeaders,
};
