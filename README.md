# axios-mini

> Lightweight, zero-dependency drop-in replacement for [Axios](https://axios-http.com/) with the same public API and a much smaller footprint.

[![npm version](https://img.shields.io/npm/v/axios-mini.svg)](https://www.npmjs.com/package/axios-mini)
[![license](https://img.shields.io/npm/l/axios-mini.svg)](./LICENSE)

---

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [API Reference](#api-reference)
  - [Making Requests](#making-requests)
  - [Request Config](#request-config)
  - [Response Schema](#response-schema)
  - [Error Handling](#error-handling)
  - [Interceptors](#interceptors)
  - [Cancellation](#cancellation)
  - [Creating Instances](#creating-instances)
  - [Global Defaults](#global-defaults)
  - [Progress Events](#progress-events)
- [Supported Features](#supported-features)
- [Differences from Official Axios](#differences-from-official-axios)
- [Publishing to npm](#publishing-to-npm)

---

## Installation

```bash
npm install axios-mini
```

```bash
yarn add axios-mini
```

```bash
pnpm add axios-mini
```

**No external dependencies.** Uses only built-in browser (`XMLHttpRequest`) and Node.js (`http`/`https`) APIs.

---

## Quick Start

```js
// CommonJS
const axios = require('axios-mini');

// ESM
import axios from 'axios-mini';
```

```js
// GET request
const response = await axios.get('https://api.example.com/users');
console.log(response.data);

// POST request with JSON body
const res = await axios.post('https://api.example.com/users', {
  name: 'Jane Doe',
  email: 'jane@example.com',
});
console.log(res.data); // JSON-parsed automatically

// Using async/await with error handling
try {
  const { data } = await axios.get('https://api.example.com/items', {
    params: { page: 1, limit: 20 },
    timeout: 5000,
  });
  console.log(data);
} catch (err) {
  if (axios.isAxiosError(err)) {
    console.error('HTTP error:', err.response?.status, err.response?.data);
  }
}
```

---

## API Reference

### Making Requests

All methods return a `Promise` that resolves with an [Axios response object](#response-schema).

#### Shorthand methods

```js
axios.get(url [, config])
axios.post(url [, data [, config]])
axios.put(url [, data [, config]])
axios.patch(url [, data [, config]])
axios.delete(url [, config])
axios.head(url [, config])
axios.options(url [, config])
```

#### Generic request method

```js
// Using a config object
axios.request({
  method: 'post',
  url: '/api/users',
  data: { name: 'Jane' },
});

// url as first arg, config as second
axios.request('/api/users', { method: 'post', data: { name: 'Jane' } });

// Callable (same as axios.request)
axios({ method: 'get', url: '/api/users' });
```

---

### Request Config

All available options:

```js
{
  // URL to send the request to (required)
  url: '/api/resource',

  // HTTP method (default: 'get')
  method: 'post',

  // Base URL prepended to `url` unless `url` is absolute
  baseURL: 'https://api.example.com',

  // Query parameters appended to the URL
  // Objects, strings, URLSearchParams all accepted
  params: { userId: 1, page: 2 },

  // Custom serializer for `params`
  paramsSerializer: (params) => qs.stringify(params),

  // Request body (for POST/PUT/PATCH)
  // Plain objects are JSON-stringified automatically
  // FormData, URLSearchParams, Buffer, ReadableStream passed through unchanged
  data: { key: 'value' },

  // Request headers
  headers: {
    'Authorization': 'Bearer <token>',
    'X-Custom-Header': 'value',
  },

  // Timeout in milliseconds (0 = no timeout)
  timeout: 10000,

  // Send cookies / auth headers cross-origin (browser only)
  withCredentials: false,

  // HTTP Basic Auth — produces an Authorization header
  auth: {
    username: 'user',
    password: 'secret',
  },

  // Expected response type
  // Options: 'arraybuffer' | 'blob' | 'document' | 'json' | 'text' | 'stream'
  // Note: JSON parsing is handled by the transform pipeline regardless of this value
  responseType: 'json',

  // Transform the request data before sending
  // Receives (data, headers); must return transformed data
  transformRequest: [function (data, headers) { return data; }],

  // Transform the response data after receiving
  // Receives (data); must return transformed data
  transformResponse: [function (data) { return data; }],

  // Custom status validation — return true to resolve, false to reject
  validateStatus: (status) => status >= 200 && status < 300,

  // Maximum redirects to follow (Node.js only, default: 5)
  maxRedirects: 5,

  // Upload progress callback (browser only)
  onUploadProgress: (progressEvent) => {
    const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
    console.log(`Upload: ${percent}%`);
  },

  // Download progress callback
  onDownloadProgress: (progressEvent) => {
    console.log(`Downloaded: ${progressEvent.loaded} bytes`);
  },

  // Axios-style cancellation token
  cancelToken: source.token,

  // Fetch-style AbortController signal
  signal: controller.signal,
}
```

---

### Response Schema

Every successful response resolves with:

```js
{
  data: {},          // Response body (JSON-parsed if Content-Type is JSON)
  status: 200,       // HTTP status code
  statusText: 'OK',  // HTTP status message
  headers: {},       // Response headers (lower-cased keys)
  config: {},        // The config used for the request
  request: {}        // The underlying XMLHttpRequest / ClientRequest
}
```

---

### Error Handling

```js
axios.get('/api/data').catch((err) => {
  if (axios.isAxiosError(err)) {
    // The request was made and the server responded with a non-2xx status
    if (err.response) {
      console.log(err.response.status);   // 404
      console.log(err.response.data);     // Error body
      console.log(err.response.headers);
    }
    // The request was made but no response was received
    else if (err.request) {
      console.log('No response received');
    }
    // Something else went wrong
    else {
      console.log('Error:', err.message);
    }
  }

  // Distinguish cancelled requests from real errors
  if (axios.isCancel(err)) {
    console.log('Cancelled:', err.message);
  }
});
```

AxiosError properties:

| Property       | Type    | Description                                      |
|----------------|---------|--------------------------------------------------|
| `message`      | string  | Human-readable error message                     |
| `isAxiosError` | true    | Sentinel flag — always `true` for axios errors   |
| `config`       | Object  | The request config                               |
| `code`         | string  | e.g. `'ECONNABORTED'`, `'ERR_NETWORK'`           |
| `request`      | *       | The underlying request object                    |
| `response`     | Object  | The response (if the server replied)             |
| `toJSON()`     | Function| Serialise the error to a plain object            |

---

### Interceptors

```js
// Add a request interceptor
const reqId = axios.interceptors.request.use(
  (config) => {
    // Mutate or replace config before the request is sent
    config.headers['X-Request-ID'] = crypto.randomUUID();
    return config;
  },
  (error) => Promise.reject(error),
);

// Add a response interceptor
const resId = axios.interceptors.response.use(
  (response) => {
    // Any 2xx status lands here
    return response;
  },
  (error) => {
    // Any non-2xx status (or network error) lands here
    if (error.response?.status === 401) {
      // Redirect to login…
    }
    return Promise.reject(error);
  },
);

// Remove interceptors when no longer needed
axios.interceptors.request.eject(reqId);
axios.interceptors.response.eject(resId);
```

---

### Cancellation

#### Using AbortController (recommended)

```js
const controller = new AbortController();

axios.get('/api/data', { signal: controller.signal })
  .catch((err) => {
    if (err.name === 'AbortError' || axios.isCancel(err)) {
      console.log('Request cancelled');
    }
  });

// Cancel the request
controller.abort();
```

#### Using CancelToken (Axios-compatible)

```js
const { token, cancel } = axios.CancelToken.source();

axios.get('/api/data', { cancelToken: token });

// Cancel later
cancel('User navigated away');
```

```js
// Using the executor form
const token = new axios.CancelToken((cancel) => {
  // Store cancel for later
  window.cancelCurrentRequest = cancel;
});
```

---

### Creating Instances

```js
const api = axios.create({
  baseURL: 'https://api.example.com/v2',
  timeout: 8000,
  headers: { 'X-API-Key': 'my-key' },
});

// All requests through `api` inherit the above defaults
const { data } = await api.get('/users');

// Instances can be further specialised
const adminApi = api.create({
  headers: { ...api.defaults.headers, 'X-Role': 'admin' },
});
```

---

### Global Defaults

```js
// Set defaults on the default instance
axios.defaults.baseURL = 'https://api.example.com';
axios.defaults.timeout = 5000;
axios.defaults.headers.common['Authorization'] = 'Bearer TOKEN';

// Method-specific defaults
axios.defaults.headers.post['Content-Type'] = 'application/x-www-form-urlencoded';
```

---

### Progress Events

```js
// Upload progress (browser only)
await axios.post('/upload', formData, {
  onUploadProgress: (evt) => {
    if (evt.total) {
      console.log(`${Math.round((evt.loaded / evt.total) * 100)}% uploaded`);
    }
  },
});

// Download progress
await axios.get('/large-file', {
  responseType: 'arraybuffer',
  onDownloadProgress: (evt) => {
    console.log(`Downloaded ${evt.loaded} of ${evt.total ?? '?'} bytes`);
  },
});
```

---

## Supported Features

| Feature                           | Status |
|-----------------------------------|--------|
| GET / POST / PUT / PATCH / DELETE | ✅     |
| HEAD / OPTIONS                    | ✅     |
| `axios(config)` callable          | ✅     |
| `axios.create()` instances        | ✅     |
| Global & instance defaults        | ✅     |
| Request interceptors              | ✅     |
| Response interceptors             | ✅     |
| `transformRequest` pipeline       | ✅     |
| `transformResponse` pipeline      | ✅     |
| Automatic JSON stringify / parse  | ✅     |
| `params` serialisation            | ✅     |
| Custom `paramsSerializer`         | ✅     |
| `baseURL` + relative URL combine  | ✅     |
| Request `timeout`                 | ✅     |
| `withCredentials` (CORS)          | ✅     |
| Basic authentication (`auth`)     | ✅     |
| Custom request headers            | ✅     |
| `validateStatus` predicate        | ✅     |
| `responseType` (arraybuffer, blob, etc.) | ✅ |
| `onUploadProgress`                | ✅ (browser) |
| `onDownloadProgress`              | ✅     |
| CancelToken (Axios-style)         | ✅     |
| AbortSignal (AbortController)     | ✅     |
| `axios.all()` / `axios.spread()`  | ✅     |
| `axios.isCancel()`                | ✅     |
| `axios.isAxiosError()`            | ✅     |
| FormData & URLSearchParams        | ✅     |
| Buffer & ReadableStream bodies    | ✅ (Node.js) |
| HTTP redirect following           | ✅ (Node.js) |
| Browser (XHR) adapter             | ✅     |
| Node.js (http/https) adapter      | ✅     |
| CommonJS `require()`              | ✅     |
| ESM `import` (bundler / interop)  | ✅     |
| Zero external dependencies        | ✅     |

---

## Differences from Official Axios

| Aspect                    | axios-mini                              | Official Axios         |
|---------------------------|-----------------------------------------|------------------------|
| **Size**                  | < 8 KB gzipped (aim)                   | ~13 KB gzipped         |
| **Dependencies**          | Zero                                   | Zero (since v1.0)      |
| **TypeScript types**      | None (JSDoc only)                      | Full `.d.ts` bundled   |
| **`responseType: 'stream'`** | Returns a Buffer in Node.js (no pass-through stream) | Full stream |
| **Proxy support**         | Not implemented                        | `config.proxy`         |
| **XSRF protection**       | Not implemented                        | `xsrfCookieName` / `xsrfHeaderName` |
| **HTTP adapter agent**    | Not configurable                       | `config.httpAgent` / `config.httpsAgent` |
| **`maxContentLength`**    | Not enforced                           | Enforced               |
| **`decompress`**          | Not implemented                        | Auto-decompresses gzip |
| **`socketPath`**          | Not supported                          | Supported              |
| **Environments**          | Node ≥ 14, modern browsers             | Node ≥ 8, IE 11+       |

For most REST API usage the feature set is identical and no code changes are required.

---

## Publishing to npm

### 1. Update `package.json`

Fill in the placeholder values:
```json
{
  "author": "Your Real Name <you@example.com>",
  "repository": {
    "type": "git",
    "url": "https://github.com/your-username/axios-mini.git"
  }
}
```

### 2. Login to npm

```bash
npm login
```

### 3. Publish

```bash
# First release
npm publish --access public

# Subsequent releases (bump version first)
npm version patch   # or minor / major
npm publish
```

### 4. Verify

```bash
npm info axios-mini
```

---

## License

[MIT](./LICENSE) © Your Name
