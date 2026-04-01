'use strict';

/**
 * @fileoverview axios-mini – entry point.
 *
 * Creates the default axios-mini instance, attaches all static helpers,
 * and exports it as both a CJS default and a named ESM export.
 *
 * Drop-in replacement API:
 *
 *   // CommonJS
 *   const axios = require('axios-mini');
 *
 *   // ESM (bundler or Node ≥ 14 with interop)
 *   import axios from 'axios-mini';
 *
 *   // Named exports
 *   import { CancelToken, isCancel, isAxiosError } from 'axios-mini';
 */

const { Axios, InterceptorManager } = require('./lib/Axios');
const defaults = require('./lib/defaults');
const { CancelToken, Cancel, isCancel } = require('./lib/cancel/CancelToken');
const { merge, extend } = require('./lib/utils');
const { createError } = require('./lib/core');

// ─── Instance Factory ─────────────────────────────────────────────────────────

/**
 * Create a new axios-mini instance with the given defaults.
 *
 * The returned value is a **callable function** that also has all Axios
 * prototype methods attached directly (`instance.get()`, `.post()`, etc.).
 *
 * @param {Object} instanceConfig
 * @returns {Function} axios-mini instance
 */
function createInstance(instanceConfig) {
  const context = new Axios(instanceConfig);

  /**
   * The callable axios function.
   * Supports both `axios(config)` and `axios(url, config)`.
   *
   * @param {string|Object} configOrUrl
   * @param {Object} [config]
   * @returns {Promise}
   */
  function axiosLite(configOrUrl, config) {
    return context.request(configOrUrl, config);
  }

  // Bind all Axios prototype methods (class methods are non-enumerable,
  // so we must use getOwnPropertyNames rather than Object.keys).
  for (const key of Object.getOwnPropertyNames(Axios.prototype)) {
    if (key === 'constructor') continue;
    const val = Axios.prototype[key];
    axiosLite[key] = typeof val === 'function' ? val.bind(context) : val;
  }

  // Copy instance state (defaults, interceptors) onto the function object.
  // These ARE own enumerable properties set in the constructor.
  extend(axiosLite, context);

  /**
   * Create a new instance that inherits from this one's defaults.
   *
   * @param {Object} [config]
   * @returns {Function} New axios-mini instance
   */
  axiosLite.create = function create(config) {
    return createInstance(merge(instanceConfig, config || {}));
  };

  return axiosLite;
}

// ─── Default Instance ─────────────────────────────────────────────────────────

const axios = createInstance(defaults);

// ─── Static Members ───────────────────────────────────────────────────────────

/** The Axios class (for `instanceof` checks and subclassing). */
axios.Axios = Axios;

/** InterceptorManager class. */
axios.InterceptorManager = InterceptorManager;

// ── Cancellation API ──────────────────────────────────────────────────────────

/**
 * CancelToken constructor.
 * Use `CancelToken.source()` for the most convenient API.
 *
 * @example
 * const { token, cancel } = CancelToken.source();
 * axios.get('/api', { cancelToken: token });
 * cancel('Navigated away');
 */
axios.CancelToken = CancelToken;

/** Cancel reason class – thrown when a request is cancelled. */
axios.Cancel = Cancel;

/**
 * Returns true if the given value is a cancellation object.
 * Use this in catch blocks to distinguish cancels from real errors.
 *
 * @param {*} value
 * @returns {boolean}
 */
axios.isCancel = isCancel;

// ── Convenience helpers ───────────────────────────────────────────────────────

/**
 * Run multiple requests concurrently.
 * Equivalent to `Promise.all(promises)`.
 *
 * @param {Promise[]} promises
 * @returns {Promise<Array>}
 */
axios.all = function all(promises) {
  return Promise.all(promises);
};

/**
 * Spread the result array of `axios.all()` into callback arguments.
 *
 * @param {Function} callback
 * @returns {Function}
 *
 * @example
 * axios.all([axios.get('/a'), axios.get('/b')])
 *      .then(axios.spread((resA, resB) => { ... }));
 */
axios.spread = function spread(callback) {
  return function (arr) {
    return callback.apply(null, arr);
  };
};

/**
 * Returns true if `payload` is an axios-mini error (has `isAxiosError === true`).
 *
 * @param {*} payload
 * @returns {boolean}
 */
axios.isAxiosError = function isAxiosError(payload) {
  return !!(payload && payload.isAxiosError === true);
};

/**
 * Create an AxiosError manually (useful for interceptors that want to
 * synthesise errors in the same format).
 *
 * @param {string}  message
 * @param {Object}  config
 * @param {string}  [code]
 * @param {*}       [request]
 * @param {Object}  [response]
 * @returns {Error}
 */
axios.createError = createError;

// ─── Exports ──────────────────────────────────────────────────────────────────

// CommonJS consumers: `const axios = require('axios-mini')`
module.exports = axios;

// Allow `import axios from 'axios-mini'` via Node.js CJS→ESM interop.
module.exports.default = axios;

// Named exports for destructured ESM imports:
//   import { CancelToken, isCancel } from 'axios-mini';
module.exports.Axios = Axios;
module.exports.InterceptorManager = InterceptorManager;
module.exports.CancelToken = CancelToken;
module.exports.Cancel = Cancel;
module.exports.isCancel = isCancel;
module.exports.isAxiosError = axios.isAxiosError;
module.exports.createError = createError;
