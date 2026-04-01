'use strict';

/**
 * @fileoverview Axios class – the central orchestrator for axios-mini.
 *
 * Responsibilities:
 *  - Merge instance defaults with per-request config.
 *  - Run request interceptors → dispatch → response interceptors.
 *  - Expose convenience methods: get, post, put, patch, delete, head, options.
 *  - Manage interceptor collections via InterceptorManager.
 */

const { merge, buildURL, combineURLs, isAbsoluteURL, isFunction } = require('./utils');
const { dispatchRequest } = require('./core');

// ─── InterceptorManager ───────────────────────────────────────────────────────

/**
 * Manages an ordered list of request or response interceptors.
 * Mirrors the Axios `InterceptorManager` API exactly.
 */
class InterceptorManager {
  constructor() {
    /** @type {Array<{fulfilled: Function, rejected: Function}|null>} */
    this.handlers = [];
  }

  /**
   * Register a new interceptor.
   *
   * @param {Function} fulfilled  Called when the previous step succeeds
   * @param {Function} [rejected] Called when the previous step rejects
   * @returns {number} Interceptor ID (use with `eject`)
   */
  use(fulfilled, rejected) {
    this.handlers.push({ fulfilled, rejected: rejected || undefined });
    return this.handlers.length - 1;
  }

  /**
   * Remove an interceptor by its ID.
   * The slot is nulled out so other IDs remain stable.
   *
   * @param {number} id
   */
  eject(id) {
    if (this.handlers[id]) {
      this.handlers[id] = null;
    }
  }

  /**
   * Iterate over all active (non-ejected) handlers.
   *
   * @param {function(handler: {fulfilled: Function, rejected?: Function}): void} fn
   */
  forEach(fn) {
    for (const handler of this.handlers) {
      if (handler !== null) fn(handler);
    }
  }
}

// ─── Axios ────────────────────────────────────────────────────────────────────

/**
 * Core Axios class.
 *
 * Instances are created by `createInstance()` in `index.js` and wrapped so
 * that calling `axios(config)` delegates to `axios.request(config)`.
 */
class Axios {
  /**
   * @param {Object} instanceConfig  Defaults for this instance
   */
  constructor(instanceConfig) {
    /** @type {Object} Instance-level defaults */
    this.defaults = instanceConfig;

    /** @type {{ request: InterceptorManager, response: InterceptorManager }} */
    this.interceptors = {
      request: new InterceptorManager(),
      response: new InterceptorManager(),
    };
  }

  /**
   * Send an HTTP request.
   *
   * Accepts two call signatures (mirrors Axios):
   *   `request(url, config?)`
   *   `request(config)`
   *
   * @param {string|Object} configOrUrl
   * @param {Object} [config]
   * @returns {Promise<Object>} Axios response object
   */
  request(configOrUrl, config = {}) {
    // Normalise the two call signatures.
    if (typeof configOrUrl === 'string') {
      config = { ...config, url: configOrUrl };
    } else {
      config = configOrUrl || {};
    }

    // Deep-merge instance defaults with the per-request config.
    // Per-request values win on conflicts.
    config = merge(this.defaults, config);

    // Normalise method to lower-case.
    config.method = (config.method || 'get').toLowerCase();

    // ── Build the interceptor chain ──────────────────────────────────────────
    // The chain is structured as a flat array of [fulfilled, rejected] pairs:
    //
    //   [reqN.f, reqN.r, …, req1.f, req1.r,   ← request interceptors (LIFO)
    //    dispatch,        undefined,            ← actual HTTP dispatch
    //    res1.f, res1.r, …, resN.f, resN.r]    ← response interceptors (FIFO)
    //
    // We then reduce over this array building a promise chain.

    const adapter = config.adapter || this.defaults.adapter;
    const dispatchFn = (cfg) => dispatchRequest(cfg, adapter);

    const chain = [dispatchFn, undefined];

    // Prepend request interceptors (last registered runs first → LIFO).
    this.interceptors.request.forEach((interceptor) => {
      chain.unshift(interceptor.fulfilled, interceptor.rejected);
    });

    // Append response interceptors (first registered runs first → FIFO).
    this.interceptors.response.forEach((interceptor) => {
      chain.push(interceptor.fulfilled, interceptor.rejected);
    });

    // Reduce the chain into a sequential promise.
    let promise = Promise.resolve(config);
    while (chain.length) {
      const onFulfilled = chain.shift();
      const onRejected = chain.shift();
      promise = promise.then(onFulfilled, onRejected);
    }

    return promise;
  }

  /**
   * Build and return the request URI without making a network call.
   * Useful for debugging or pre-computing URLs.
   *
   * @param {Object} [config]
   * @returns {string}
   */
  getUri(config) {
    config = merge(this.defaults, config || {});
    let url = config.url || '';
    if (config.baseURL && !isAbsoluteURL(url)) {
      url = combineURLs(config.baseURL, url);
    }
    return buildURL(url, config.params, config.paramsSerializer);
  }

  // ─── Convenience Methods ────────────────────────────────────────────────────

  /**
   * Issue a GET request.
   * @param {string} url
   * @param {Object} [config]
   * @returns {Promise}
   */
  get(url, config) {
    return this.request(url, { ...config, method: 'get' });
  }

  /**
   * Issue a DELETE request.
   * @param {string} url
   * @param {Object} [config]
   * @returns {Promise}
   */
  delete(url, config) {
    return this.request(url, { ...config, method: 'delete' });
  }

  /**
   * Issue a HEAD request.
   * @param {string} url
   * @param {Object} [config]
   * @returns {Promise}
   */
  head(url, config) {
    return this.request(url, { ...config, method: 'head' });
  }

  /**
   * Issue an OPTIONS request.
   * @param {string} url
   * @param {Object} [config]
   * @returns {Promise}
   */
  options(url, config) {
    return this.request(url, { ...config, method: 'options' });
  }

  /**
   * Issue a POST request.
   * @param {string} url
   * @param {*} [data]   Request body
   * @param {Object} [config]
   * @returns {Promise}
   */
  post(url, data, config) {
    return this.request(url, { ...config, method: 'post', data });
  }

  /**
   * Issue a PUT request.
   * @param {string} url
   * @param {*} [data]   Request body
   * @param {Object} [config]
   * @returns {Promise}
   */
  put(url, data, config) {
    return this.request(url, { ...config, method: 'put', data });
  }

  /**
   * Issue a PATCH request.
   * @param {string} url
   * @param {*} [data]   Request body
   * @param {Object} [config]
   * @returns {Promise}
   */
  patch(url, data, config) {
    return this.request(url, { ...config, method: 'patch', data });
  }
}

module.exports = { Axios, InterceptorManager };
