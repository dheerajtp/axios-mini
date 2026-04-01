'use strict';

/**
 * @fileoverview CancelToken – mirrors the Axios CancelToken API.
 *
 * Usage (Axios-compatible):
 *
 *   const source = CancelToken.source();
 *   axios.get('/api', { cancelToken: source.token });
 *   source.cancel('Operation cancelled by the user.');
 *
 * AbortController is also accepted via the `signal` config key.
 */

// ─── Cancel ──────────────────────────────────────────────────────────────────

/**
 * Object thrown (and stored as `reason`) when a request is cancelled.
 * The `__CANCEL__` flag is used by `isCancel()`.
 */
class Cancel {
  /**
   * @param {string} [message]
   */
  constructor(message) {
    /** @type {string|undefined} */
    this.message = message;
    /** @type {true} */
    this.__CANCEL__ = true;
  }

  /** @returns {string} */
  toString() {
    return this.message ? `Cancel: ${this.message}` : 'Cancel';
  }
}

// ─── CancelToken ─────────────────────────────────────────────────────────────

/**
 * A CancelToken allows the consumer to request cancellation of an ongoing
 * HTTP request.  The internal adapter subscribes to the token; when the
 * consumer calls `cancel()`, the adapter aborts the underlying request.
 */
class CancelToken {
  /**
   * Creates a new CancelToken.
   *
   * @param {function(cancelFn: Function): void} executor
   *   A function that receives the cancel function as its sole argument.
   *   Call `cancelFn(message?)` to cancel.
   */
  constructor(executor) {
    if (typeof executor !== 'function') {
      throw new TypeError('CancelToken executor must be a function.');
    }

    /** @type {Cancel|undefined} Set once the token is cancelled. */
    this.reason = undefined;

    /** @type {Array<Function>} Pending listeners waiting for cancellation. */
    this._listeners = [];

    let resolvePromise;

    /**
     * A promise that resolves with the Cancel reason the moment
     * the token is cancelled.  Adapters await this to abort the request.
     * @type {Promise<Cancel>}
     */
    this.promise = new Promise((resolve) => {
      resolvePromise = resolve;
    });

    // When the promise settles, flush all listeners and clear the array.
    this.promise.then((cancel) => {
      for (const listener of this._listeners) {
        listener(cancel);
      }
      this._listeners = [];
    });

    // Hand the internal cancel function to the executor.
    executor((message) => {
      if (this.reason) return; // already cancelled – no-op
      this.reason = new Cancel(message);
      resolvePromise(this.reason);
    });
  }

  /**
   * Throw the stored Cancel reason if this token has been cancelled.
   * Call this at the start of a request to reject immediately if the
   * token was cancelled before the request was even dispatched.
   *
   * @throws {Cancel}
   */
  throwIfRequested() {
    if (this.reason) throw this.reason;
  }

  /**
   * Register a listener that is called immediately (synchronously) if the
   * token is already cancelled, or as soon as it becomes cancelled.
   *
   * @param {function(cancel: Cancel): void} listener
   */
  subscribe(listener) {
    if (this.reason) {
      listener(this.reason);
      return;
    }
    this._listeners.push(listener);
  }

  /**
   * Remove a previously registered listener.
   *
   * @param {function(cancel: Cancel): void} listener
   */
  unsubscribe(listener) {
    const idx = this._listeners.indexOf(listener);
    if (idx !== -1) this._listeners.splice(idx, 1);
  }

  /**
   * Factory method that returns a `{ token, cancel }` pair.
   * This is the most convenient way to create a CancelToken.
   *
   * @returns {{ token: CancelToken, cancel: function(message?: string): void }}
   *
   * @example
   * const { token, cancel } = CancelToken.source();
   * axios.get('/api', { cancelToken: token });
   * cancel('Navigated away');
   */
  static source() {
    let cancel;
    const token = new CancelToken((fn) => {
      cancel = fn;
    });
    return { token, cancel };
  }
}

// ─── isCancel ─────────────────────────────────────────────────────────────────

/**
 * Returns true if the given value is a Cancel object (i.e. the request was
 * cancelled rather than erroring out).
 *
 * @param {*} value
 * @returns {boolean}
 *
 * @example
 * axios.get('/api').catch((err) => {
 *   if (isCancel(err)) console.log('Request cancelled:', err.message);
 * });
 */
function isCancel(value) {
  return !!(value && value.__CANCEL__ === true);
}

module.exports = { CancelToken, Cancel, isCancel };
