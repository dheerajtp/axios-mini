'use strict';

/**
 * @fileoverview Core request dispatcher for axios-mini.
 *
 * Responsibilities:
 *  1. Build the full URL (baseURL + url + params).
 *  2. Flatten the layered headers object into a single flat map.
 *  3. Run the transformRequest pipeline.
 *  4. Invoke the adapter (XHR or http).
 *  5. Run the transformResponse pipeline.
 *  6. Produce uniform AxiosError objects for failures.
 */

const {
  merge,
  buildURL,
  combineURLs,
  isAbsoluteURL,
  isArray,
  isFunction,
} = require('./utils');

// ─── AxiosError ───────────────────────────────────────────────────────────────

/**
 * Create a rich, Axios-compatible Error object.
 *
 * Extra properties attached:
 *  - `isAxiosError` {true}         – identifies the error type
 *  - `config`       {Object}       – the config that produced the error
 *  - `code`         {string}       – e.g. 'ECONNABORTED', 'ERR_NETWORK'
 *  - `request`      {*}            – the underlying request object
 *  - `response`     {Object}       – the response (if the server replied)
 *  - `toJSON()`                    – serialise to a plain object
 *
 * @param {string}  message
 * @param {Object}  config
 * @param {string}  [code]
 * @param {*}       [request]
 * @param {Object}  [response]
 * @returns {Error}
 */
function createError(message, config, code, request, response) {
  const error = new Error(message);
  error.name = 'AxiosError';
  error.isAxiosError = true;
  error.config = config;
  if (code !== undefined) error.code = code;
  if (request !== undefined) error.request = request;
  if (response !== undefined) error.response = response;

  /** Serialise the error to a plain JSON-safe object. */
  error.toJSON = function () {
    return {
      message: this.message,
      name: this.name,
      code: this.code,
      config: this.config,
      status: this.response ? this.response.status : null,
    };
  };

  return error;
}

// ─── Header Flattening ────────────────────────────────────────────────────────

/**
 * Collapse the layered `config.headers` object into a single flat map.
 *
 * The layered structure looks like:
 * ```
 * {
 *   common: { Accept: '...' },
 *   get: {},
 *   post: { 'Content-Type': '...' },
 *   Authorization: 'Bearer ...',   ← already flat (user-provided)
 * }
 * ```
 *
 * Merge order (each later layer wins):
 *   common → method-specific → remaining root-level entries
 *
 * @param {Object} headers  The full headers object from config
 * @param {string} method   HTTP method (lower-cased)
 * @returns {Object}        A new flat headers map
 */
function flattenHeaders(headers, method) {
  if (!headers) return {};

  const METHOD_KEYS = ['delete', 'get', 'head', 'options', 'post', 'put', 'patch', 'common'];

  // Pull out the root-level keys that aren't method/common buckets.
  const rootFlat = {};
  for (const key of Object.keys(headers)) {
    if (!METHOD_KEYS.includes(key)) {
      rootFlat[key] = headers[key];
    }
  }

  return merge(
    headers.common || {},
    headers[method] || {},
    rootFlat,
  );
}

// ─── Transform Pipeline ───────────────────────────────────────────────────────

/**
 * Run `data` through an ordered list of transform functions.
 * Each function receives `(data, headers)` and returns the transformed data.
 *
 * @param {*}                data
 * @param {Object}           headers
 * @param {Function|Function[]} transforms
 * @returns {*}
 */
function transformData(data, headers, transforms) {
  if (!transforms) return data;
  const fns = isArray(transforms) ? transforms : [transforms];
  for (const fn of fns) {
    if (isFunction(fn)) {
      data = fn(data, headers);
    }
  }
  return data;
}

// ─── Dispatch ─────────────────────────────────────────────────────────────────

/**
 * Build and send the request, then normalise the response.
 *
 * This is the heart of the library.  The Axios class feeds a fully-merged
 * config object here after running request interceptors.
 *
 * @param {Object}   config   Fully-merged request configuration
 * @param {Function} adapter  The platform adapter (xhr or http)
 * @returns {Promise<Object>} Resolves with the Axios response schema
 */
async function dispatchRequest(config, adapter) {
  // Bail immediately if the cancel token fired before we started.
  if (config.cancelToken) {
    config.cancelToken.throwIfRequested();
  }
  if (config.signal && config.signal.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  // ── 1. Build the full URL ──────────────────────────────────────────────────
  let url = config.url || '';
  if (config.baseURL && !isAbsoluteURL(url)) {
    url = combineURLs(config.baseURL, url);
  }
  config.url = buildURL(url, config.params, config.paramsSerializer);

  // ── 2. Flatten layered headers ─────────────────────────────────────────────
  config.headers = flattenHeaders(config.headers, config.method || 'get');

  // ── 3. Transform request data ──────────────────────────────────────────────
  config.data = transformData(config.data, config.headers, config.transformRequest);

  // Strip the Content-Type header for requests without a body so servers
  // don't misinterpret the request (e.g. GET with Content-Type: application/json).
  if (config.data === undefined || config.data === null) {
    delete config.headers['Content-Type'];
  }

  // ── 4. Dispatch to adapter ─────────────────────────────────────────────────
  let response;
  try {
    response = await adapter(config);
  } catch (err) {
    // Re-throw cancel signals and errors that are already enriched.
    throw err;
  }

  // ── 5. Transform response data ─────────────────────────────────────────────
  response.data = transformData(
    response.data,
    response.headers,
    config.transformResponse,
  );

  return response;
}

module.exports = {
  dispatchRequest,
  flattenHeaders,
  transformData,
  createError,
};
