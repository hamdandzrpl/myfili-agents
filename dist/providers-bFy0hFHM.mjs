import { createRequire } from "node:module";
import { registerDefaultProviders } from "@flue/runtime/internal";
import { defineTool, onReport, setProvider, useAgentFinish, useInstruction, useModel, useResponseFinish, useTool } from "@flue/runtime";
import { createProvider } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, statfsSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, createHash, createSign, randomBytes, randomInt, randomUUID, scryptSync } from "node:crypto";
import sharp from "sharp";
import * as v from "valibot";
import PDFDocument from "pdfkit";
import ExcelJS from "exceljs";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { tmpdir } from "node:os";
import { createFlueClient } from "@flue/sdk";
import makeWASocket, { DisconnectReason, downloadMediaMessage, fetchLatestBaileysVersion, fetchLatestWaWebVersion, useMultiFileAuthState } from "baileys";
import qrcode from "qrcode-terminal";
import { createAgentRouter } from "@flue/runtime/routing";
import { Hono } from "hono";
import { sqlite } from "@flue/runtime/node";
// \0rolldown/runtime.js
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod, mod.exports), cb = null), mod.exports);
var __require = /* #__PURE__ */ (() => createRequire(import.meta.url))();
// node_modules/@hono/node-server/dist/constants-BXAKTxRC.cjs
var require_constants_BXAKTxRC = /* @__PURE__ */ __commonJSMin(((exports) => {
	var X_ALREADY_SENT = "x-hono-already-sent";
	Object.defineProperty(exports, "X_ALREADY_SENT", {
		enumerable: true,
		get: function() {
			return X_ALREADY_SENT;
		}
	});
}));
// node_modules/@hono/node-server/dist/index.cjs
var require_dist = /* @__PURE__ */ __commonJSMin(((exports) => {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	var require_constants = require_constants_BXAKTxRC();
	var node_http = __require("node:http");
	var node_http2 = __require("node:http2");
	var node_stream = __require("node:stream");
	var hono_ws = __require("hono/ws");
	var RequestError = class extends Error {
		constructor(message, options) {
			super(message, options);
			this.name = "RequestError";
		}
	};
	var nonJoinedHeaders = /* @__PURE__ */ new Set([
		"age",
		"authorization",
		"content-length",
		"content-type",
		"etag",
		"expires",
		"from",
		"host",
		"if-modified-since",
		"if-unmodified-since",
		"last-modified",
		"location",
		"max-forwards",
		"proxy-authorization",
		"referer",
		"retry-after",
		"server",
		"user-agent"
	]);
	var validHeaderName = /^[!#$%&'*+\-.^_`|~\dA-Za-z]+$/;
	var isHttpWhitespace = (code) => code === 9 || code === 10 || code === 13 || code === 32;
	var normalizeHeaderValue = (value) => {
		if (!isHttpWhitespace(value.charCodeAt(0)) && !isHttpWhitespace(value.charCodeAt(value.length - 1))) return value;
		let start = 0;
		let end = value.length;
		while (start < end && isHttpWhitespace(value.charCodeAt(start))) start++;
		while (end > start && isHttpWhitespace(value.charCodeAt(end - 1))) end--;
		return value.slice(start, end);
	};
	var forbiddenHeaderValue = /[\0\r\n]/;
	var GlobalHeaders = globalThis.Headers;
	var materializeHeaders = (rawHeaders, HeadersCtor = GlobalHeaders) => {
		const headers = new HeadersCtor();
		for (let i = 0; i < rawHeaders.length; i += 2) {
			const name = rawHeaders[i];
			if (!name.startsWith(":")) headers.append(name, rawHeaders[i + 1]);
		}
		return headers;
	};
	var RequestHeaders = class {
		#incoming;
		#rawHeaders;
		#headers;
		#invalidValue;
		constructor(incoming) {
			this.#incoming = incoming;
			if (incoming instanceof node_http2.Http2ServerRequest) this.#rawHeaders = incoming.rawHeaders.slice();
		}
		get #lazyRawHeaders() {
			return this.#rawHeaders ??= this.#incoming.rawHeaders.slice();
		}
		get #native() {
			if (!this.#headers) {
				this.#headers = materializeHeaders(this.#lazyRawHeaders);
				this.#rawHeaders = void 0;
			}
			return this.#headers;
		}
		#normalizedName(name) {
			if (typeof name !== "string") return;
			if (!validHeaderName.test(name)) throw new TypeError(`Invalid header name: ${name}`);
			return name.toLowerCase();
		}
		#lookupHttp1(lowerName) {
			const headers = this.#incoming instanceof node_http2.Http2ServerRequest ? void 0 : this.#incoming.headers;
			if (!headers || nonJoinedHeaders.has(lowerName) || lowerName === "set-cookie" || lowerName === "__proto__") return;
			if (!Object.hasOwn(headers, lowerName)) return null;
			const rawValue = headers[lowerName];
			if (typeof rawValue === "string") {
				const value = normalizeHeaderValue(rawValue);
				return forbiddenHeaderValue.test(value) ? void 0 : value;
			}
		}
		#lookup(rawHeaders, lowerName) {
			const separator = lowerName === "cookie" ? "; " : ", ";
			let value = null;
			for (let i = 0; i < rawHeaders.length; i += 2) {
				const rawName = rawHeaders[i];
				if (rawName.length === lowerName.length && rawName.toLowerCase() === lowerName) {
					const rawValue = normalizeHeaderValue(rawHeaders[i + 1]);
					if (forbiddenHeaderValue.test(rawValue)) {
						this.#invalidValue = true;
						return;
					}
					value = value === null ? rawValue : value + separator + rawValue;
				}
			}
			return value;
		}
		append(name, value) {
			this.#native.append(name, value);
		}
		delete(name) {
			this.#native.delete(name);
		}
		get(name) {
			const lowerName = this.#normalizedName(name);
			if (lowerName && !this.#headers && !this.#invalidValue) {
				const http1Value = this.#lookupHttp1(lowerName);
				if (http1Value !== void 0) return http1Value;
				const value = this.#lookup(this.#lazyRawHeaders, lowerName);
				if (value !== void 0) return value;
			}
			return this.#native.get(name);
		}
		has(name) {
			const lowerName = this.#normalizedName(name);
			if (lowerName && !this.#headers && !this.#invalidValue) {
				const http1Value = this.#lookupHttp1(lowerName);
				if (http1Value !== void 0) return http1Value !== null;
				const value = this.#lookup(this.#lazyRawHeaders, lowerName);
				if (value !== void 0) return value !== null;
			}
			return this.#native.has(name);
		}
		set(name, value) {
			this.#native.set(name, value);
		}
		getSetCookie() {
			return this.#native.getSetCookie();
		}
		keys() {
			return this.#native.keys();
		}
		values() {
			return this.#native.values();
		}
		entries() {
			return this.#native.entries();
		}
		forEach(callback, thisArg) {
			this.#native.forEach((value, key) => {
				callback.call(thisArg, value, key, this);
			});
		}
		[Symbol.iterator]() {
			return this.entries();
		}
	};
	Object.defineProperty(RequestHeaders.prototype, Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
		return `Headers (lightweight) ${inspectFn(Object.fromEntries(this), {
			...options,
			depth: depth == null ? null : depth - 1
		})}`;
	} });
	Object.setPrototypeOf(RequestHeaders.prototype, GlobalHeaders.prototype);
	var newHeadersFromIncoming = (incoming) => globalThis.Headers === GlobalHeaders ? new RequestHeaders(incoming) : materializeHeaders(incoming.rawHeaders, globalThis.Headers);
	var reValidRequestUrl = /^\/[!#$&-;=?-\[\]_a-z~]*$/;
	var reDotSegment = /\/\.\.?(?:[/?#]|$)/;
	var reValidHost = /^[a-z0-9._-]+(?::(?:[1-5]\d{3,4}|[6-9]\d{3}))?$/;
	var validateRequestTarget = (target) => {
		const backslash = target.indexOf("\\");
		if (backslash !== -1) {
			const query = target.indexOf("?");
			if (query === -1 || backslash < query) throw new RequestError("Backslash in request path");
		}
	};
	var buildUrl = (scheme, host, incomingUrl) => {
		const url = `${scheme}://${host}${incomingUrl}`;
		if (!reValidHost.test(host)) {
			validateRequestTarget(incomingUrl);
			const urlObj = new URL(url);
			if (urlObj.hostname.length !== host.length && urlObj.hostname !== (host.includes(":") ? host.replace(/:\d+$/, "") : host).toLowerCase()) throw new RequestError("Invalid host header");
			return urlObj.href;
		} else if (incomingUrl.length === 0) return url + "/";
		else {
			if (incomingUrl.charCodeAt(0) !== 47) throw new RequestError("Invalid URL");
			if (!reValidRequestUrl.test(incomingUrl) || reDotSegment.test(incomingUrl)) {
				validateRequestTarget(incomingUrl);
				return new URL(url).href;
			}
			return url;
		}
	};
	var toRequestError = (e) => {
		if (e instanceof RequestError) return e;
		return new RequestError(e.message, { cause: e });
	};
	var GlobalRequest = global.Request;
	var Request$1 = class Request$1 extends GlobalRequest {
		static [Symbol.hasInstance](instance) {
			if (this === Request$1) return instance instanceof GlobalRequest || Function.prototype[Symbol.hasInstance].call(this, instance);
			return Function.prototype[Symbol.hasInstance].call(this, instance);
		}
		constructor(input, options) {
			if (typeof input === "object" && getRequestCache in input) {
				const hasReplacementBody = options !== void 0 && "body" in options && options.body != null;
				if (input[bodyConsumedDirectlyKey] && !hasReplacementBody) throw new TypeError("Cannot construct a Request with a Request object that has already been used.");
				input = input[getRequestCache]();
			}
			if (typeof (options?.body)?.getReader !== "undefined") options.duplex ??= "half";
			super(input, options);
		}
	};
	var wrapBodyStream = Symbol("wrapBodyStream");
	var byteExactEncodings = /* @__PURE__ */ new Set([
		"latin1",
		"binary",
		"hex",
		"base64",
		"base64url"
	]);
	var isByteExactEncoding = (encoding) => encoding === null || byteExactEncodings.has(encoding);
	var bodyBufferedBeforeDisconnectKey = Symbol("bodyBufferedBeforeDisconnect");
	var bodyBufferedLengthBeforeDisconnectKey = Symbol("bodyBufferedLengthBeforeDisconnect");
	var toBufferChunk = (chunk, encoding) => Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding ?? "utf8");
	var isRecoverableDisconnectedIncoming = (incoming) => !(incoming instanceof node_http2.Http2ServerRequest) && !!incoming.complete && !!incoming.readableAborted && typeof incoming.read === "function" && isByteExactEncoding(incoming.readableEncoding);
	var recordBodyBufferedBeforeDisconnect = (incoming) => {
		if (incoming.readableDidRead || !isRecoverableDisconnectedIncoming(incoming)) return;
		const incomingWithRecovery = incoming;
		incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] ??= incoming.readableLength;
	};
	var readBodyBufferedBeforeDisconnect = (incoming, chunks) => {
		if (incoming.readableDidRead && !chunks || !isRecoverableDisconnectedIncoming(incoming)) return;
		const incomingWithRecovery = incoming;
		if (incomingWithRecovery[bodyBufferedBeforeDisconnectKey] !== void 0) return incomingWithRecovery[bodyBufferedBeforeDisconnectKey];
		let result;
		const errored = incoming.errored;
		if (errored && errored.code !== "ECONNRESET") result = errored;
		else if (incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey] !== void 0 && incoming.readableLength !== incomingWithRecovery[bodyBufferedLengthBeforeDisconnectKey]) result = newBodyUnusableError();
		else {
			const bodyChunks = chunks ?? [];
			let chunk;
			while ((chunk = incoming.read()) !== null) bodyChunks.push(toBufferChunk(chunk, incoming.readableEncoding));
			const buffer = bodyChunks.length === 1 ? bodyChunks[0] : Buffer.concat(bodyChunks);
			result = buffer;
			const contentLength = incoming.headers["content-length"];
			if (typeof contentLength === "string" && /^\d+$/.test(contentLength)) {
				const expectedLength = Number(contentLength);
				if (Number.isSafeInteger(expectedLength) && buffer.length !== expectedLength) result = newBodyUnusableError();
			}
		}
		incomingWithRecovery[bodyBufferedBeforeDisconnectKey] = result;
		return result;
	};
	var enqueueBufferedBody = (controller, buffered) => {
		if (buffered instanceof Error) {
			controller.error(buffered);
			return;
		}
		if (buffered.length > 0) controller.enqueue(buffered);
		controller.close();
	};
	var newRequestFromIncoming = (method, url, headers, incoming, abortController) => {
		const init = {
			method,
			headers,
			signal: abortController.signal
		};
		if (method === "TRACE") {
			init.method = "GET";
			const req = new Request$1(url, init);
			Object.defineProperty(req, "method", { get() {
				return "TRACE";
			} });
			return req;
		}
		if (!(method === "GET" || method === "HEAD")) if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) init.body = new ReadableStream({ start(controller) {
			controller.enqueue(incoming.rawBody);
			controller.close();
		} });
		else if (incoming[wrapBodyStream]) {
			let reader;
			init.body = new ReadableStream({ async pull(controller) {
				try {
					if (!reader) {
						const buffered = readBodyBufferedBeforeDisconnect(incoming);
						if (buffered !== void 0) {
							enqueueBufferedBody(controller, buffered);
							return;
						}
					}
					reader ||= node_stream.Readable.toWeb(incoming).getReader();
					const { done, value } = await reader.read();
					if (done) controller.close();
					else controller.enqueue(value);
				} catch (error) {
					controller.error(error);
				}
			} });
		} else {
			const buffered = readBodyBufferedBeforeDisconnect(incoming);
			if (buffered !== void 0) init.body = new ReadableStream({ start(controller) {
				enqueueBufferedBody(controller, buffered);
			} });
			else init.body = node_stream.Readable.toWeb(incoming);
		}
		return new Request$1(url, init);
	};
	var getRequestCache = Symbol("getRequestCache");
	var requestCache = Symbol("requestCache");
	var incomingKey = Symbol("incomingKey");
	var urlKey = Symbol("urlKey");
	var methodKey = Symbol("methodKey");
	var headersKey = Symbol("headersKey");
	var abortControllerKey = Symbol("abortControllerKey");
	var getAbortController = Symbol("getAbortController");
	var abortRequest = Symbol("abortRequest");
	var bodyBufferKey = Symbol("bodyBuffer");
	var bodyReadPromiseKey = Symbol("bodyReadPromise");
	var bodyConsumedDirectlyKey = Symbol("bodyConsumedDirectly");
	var bodyLockReaderKey = Symbol("bodyLockReader");
	var abortReasonKey = Symbol("abortReason");
	var newBodyUnusableError = () => {
		return /* @__PURE__ */ new TypeError("Body is unusable");
	};
	var rejectBodyUnusable = () => {
		return Promise.reject(newBodyUnusableError());
	};
	var textDecoder = new TextDecoder();
	var consumeBodyDirectOnce = (request) => {
		if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
		request[bodyConsumedDirectlyKey] = true;
	};
	var toArrayBuffer = (buf) => {
		return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
	};
	var contentType = (request) => {
		return (request[headersKey] ||= newHeadersFromIncoming(request[incomingKey])).get("content-type") || "";
	};
	var methodTokenRegExp = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
	var normalizeIncomingMethod = (method) => {
		if (typeof method !== "string" || method.length === 0) return "GET";
		switch (method) {
			case "DELETE":
			case "GET":
			case "HEAD":
			case "OPTIONS":
			case "PATCH":
			case "POST":
			case "PUT":
			case "QUERY": return method;
		}
		const upper = method.toUpperCase();
		switch (upper) {
			case "DELETE":
			case "GET":
			case "HEAD":
			case "OPTIONS":
			case "POST":
			case "PUT": return upper;
			default: return method;
		}
	};
	var validateDirectReadMethod = (method) => {
		if (!methodTokenRegExp.test(method)) return /* @__PURE__ */ new TypeError(`'${method}' is not a valid HTTP method.`);
		const normalized = method.toUpperCase();
		if (normalized === "CONNECT" || normalized === "TRACK" || normalized === "TRACE" && method !== "TRACE") return /* @__PURE__ */ new TypeError(`'${method}' HTTP method is unsupported.`);
	};
	var readBodyWithFastPath = (request, method, fromBuffer) => {
		if (request[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
		const methodName = request.method;
		if (methodName === "GET" || methodName === "HEAD") return request[getRequestCache]()[method]();
		const methodValidationError = validateDirectReadMethod(methodName);
		if (methodValidationError) return Promise.reject(methodValidationError);
		if (request[requestCache]) {
			if (methodName !== "TRACE") return request[requestCache][method]();
		}
		const alreadyUsedError = consumeBodyDirectOnce(request);
		if (alreadyUsedError) return alreadyUsedError;
		const raw = readRawBodyIfAvailable(request);
		if (raw) {
			const result = Promise.resolve(fromBuffer(raw, request));
			request[bodyBufferKey] = void 0;
			return result;
		}
		return readBodyDirect(request).then((buf) => {
			const result = fromBuffer(buf, request);
			request[bodyBufferKey] = void 0;
			return result;
		});
	};
	var readRawBodyIfAvailable = (request) => {
		const incoming = request[incomingKey];
		if ("rawBody" in incoming && incoming.rawBody instanceof Buffer) return incoming.rawBody;
	};
	var normalizeAbortError = (request, incoming) => {
		if (incoming.errored) return incoming.errored;
		const reason = request[abortReasonKey];
		if (reason !== void 0) return reason instanceof Error ? reason : new Error(String(reason));
		return /* @__PURE__ */ new Error("Client connection prematurely closed.");
	};
	var readBodyDirect = (request) => {
		if (request[bodyBufferKey]) return Promise.resolve(request[bodyBufferKey]);
		if (request[bodyReadPromiseKey]) return request[bodyReadPromiseKey];
		const incoming = request[incomingKey];
		if (incoming.readableDidRead) return rejectBodyUnusable();
		const buffered = readBodyBufferedBeforeDisconnect(incoming);
		if (buffered !== void 0) {
			if (buffered instanceof Error) return Promise.reject(buffered);
			request[bodyBufferKey] = buffered;
			return Promise.resolve(buffered);
		}
		const promise = new Promise((resolve, reject) => {
			const chunks = [];
			let settled = false;
			const finish = (callback) => {
				if (settled) return;
				settled = true;
				cleanup();
				callback();
			};
			const recoverCompleteBodyAfterDisconnect = (error) => {
				const streamError = incoming.errored ?? error;
				if (!isRecoverableDisconnectedIncoming(incoming) || streamError && streamError.code !== "ECONNRESET") return false;
				finish(() => {
					const recovered = readBodyBufferedBeforeDisconnect(incoming, chunks);
					if (recovered instanceof Error) reject(recovered);
					else if (recovered === void 0) reject(error ?? normalizeAbortError(request, incoming));
					else {
						request[bodyBufferKey] = recovered;
						resolve(recovered);
					}
				});
				return true;
			};
			const onData = (chunk) => {
				chunks.push(toBufferChunk(chunk, incoming.readableEncoding));
			};
			const onEnd = () => {
				finish(() => {
					const buffer = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
					request[bodyBufferKey] = buffer;
					resolve(buffer);
				});
			};
			const onError = (error) => {
				if (recoverCompleteBodyAfterDisconnect(error)) return;
				finish(() => {
					reject(error);
				});
			};
			const onClose = () => {
				if (incoming.readableEnded) {
					onEnd();
					return;
				}
				if (recoverCompleteBodyAfterDisconnect()) return;
				finish(() => {
					reject(normalizeAbortError(request, incoming));
				});
			};
			const cleanup = () => {
				incoming.off("data", onData);
				incoming.off("end", onEnd);
				incoming.off("error", onError);
				incoming.off("close", onClose);
				request[bodyReadPromiseKey] = void 0;
			};
			incoming.on("data", onData);
			incoming.on("end", onEnd);
			incoming.on("error", onError);
			incoming.on("close", onClose);
			queueMicrotask(() => {
				if (settled) return;
				if (incoming.readableEnded) onEnd();
				else if (incoming.errored) onError(incoming.errored);
				else if (incoming.destroyed) onClose();
			});
		});
		request[bodyReadPromiseKey] = promise;
		return promise;
	};
	var requestPrototype = {
		get method() {
			return this[methodKey];
		},
		get url() {
			return this[urlKey];
		},
		get headers() {
			return this[headersKey] ||= newHeadersFromIncoming(this[incomingKey]);
		},
		[abortRequest](reason) {
			if (this[abortReasonKey] === void 0) this[abortReasonKey] = reason;
			const abortController = this[abortControllerKey];
			if (abortController && !abortController.signal.aborted) abortController.abort(reason);
		},
		[getAbortController]() {
			this[abortControllerKey] ||= new AbortController();
			if (this[abortReasonKey] !== void 0 && !this[abortControllerKey].signal.aborted) this[abortControllerKey].abort(this[abortReasonKey]);
			return this[abortControllerKey];
		},
		[getRequestCache]() {
			const abortController = this[getAbortController]();
			if (this[requestCache]) return this[requestCache];
			const method = this.method;
			if (this[bodyConsumedDirectlyKey] && !(method === "GET" || method === "HEAD")) {
				this[bodyBufferKey] = void 0;
				const init = {
					method: method === "TRACE" ? "GET" : method,
					headers: this.headers,
					signal: abortController.signal
				};
				if (method !== "TRACE") {
					init.body = new ReadableStream({ start(c) {
						c.close();
					} });
					init.duplex = "half";
				}
				const req = new Request$1(this[urlKey], init);
				if (method === "TRACE") Object.defineProperty(req, "method", { get() {
					return "TRACE";
				} });
				return this[requestCache] = req;
			}
			return this[requestCache] = newRequestFromIncoming(this.method, this[urlKey], this.headers, this[incomingKey], abortController);
		},
		get body() {
			if (!this[bodyConsumedDirectlyKey]) return this[getRequestCache]().body;
			const request = this[getRequestCache]();
			if (!this[bodyLockReaderKey] && request.body) this[bodyLockReaderKey] = request.body.getReader();
			return request.body;
		},
		get bodyUsed() {
			if (this[bodyConsumedDirectlyKey]) return true;
			if (this[requestCache]) return this[requestCache].bodyUsed;
			return false;
		}
	};
	Object.defineProperty(requestPrototype, "signal", { get() {
		return this[getAbortController]().signal;
	} });
	[
		"cache",
		"credentials",
		"destination",
		"duplex",
		"integrity",
		"mode",
		"redirect",
		"referrer",
		"referrerPolicy",
		"keepalive"
	].forEach((k) => {
		Object.defineProperty(requestPrototype, k, { get() {
			return this[getRequestCache]()[k];
		} });
	});
	["clone", "formData"].forEach((k) => {
		Object.defineProperty(requestPrototype, k, { value: function() {
			if (this[bodyConsumedDirectlyKey]) {
				if (k === "clone") throw newBodyUnusableError();
				return rejectBodyUnusable();
			}
			return this[getRequestCache]()[k]();
		} });
	});
	Object.defineProperty(requestPrototype, "text", { value: function() {
		return readBodyWithFastPath(this, "text", (buf) => textDecoder.decode(buf));
	} });
	Object.defineProperty(requestPrototype, "arrayBuffer", { value: function() {
		return readBodyWithFastPath(this, "arrayBuffer", (buf) => toArrayBuffer(buf));
	} });
	Object.defineProperty(requestPrototype, "blob", { value: function() {
		return readBodyWithFastPath(this, "blob", (buf, request) => {
			const type = contentType(request);
			return new Response(buf, type ? { headers: { "content-type": type } } : void 0).blob();
		});
	} });
	Object.defineProperty(requestPrototype, "bytes", { value: function() {
		return this.arrayBuffer().then((buf) => new Uint8Array(buf));
	} });
	Object.defineProperty(requestPrototype, "json", { value: function() {
		if (this[bodyConsumedDirectlyKey]) return rejectBodyUnusable();
		return this.text().then(JSON.parse);
	} });
	Object.defineProperty(requestPrototype, Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
		return `Request (lightweight) ${inspectFn({
			method: this.method,
			url: this.url,
			headers: this.headers,
			nativeRequest: this[requestCache]
		}, {
			...options,
			depth: depth == null ? null : depth - 1
		})}`;
	} });
	Object.setPrototypeOf(requestPrototype, Request$1.prototype);
	var newRequest = (incoming, defaultHostname) => {
		const req = Object.create(requestPrototype);
		req[incomingKey] = incoming;
		req[methodKey] = normalizeIncomingMethod(incoming.method);
		const incomingUrl = incoming.url || "";
		if (incomingUrl[0] !== "/" && (incomingUrl.startsWith("http://") || incomingUrl.startsWith("https://"))) {
			if (incoming instanceof node_http2.Http2ServerRequest) throw new RequestError("Absolute URL for :path is not allowed in HTTP/2");
			try {
				validateRequestTarget(incomingUrl);
				req[urlKey] = new URL(incomingUrl).href;
			} catch (e) {
				throw new RequestError("Invalid absolute URL", { cause: e });
			}
			return req;
		}
		const host = (incoming instanceof node_http2.Http2ServerRequest ? incoming.authority : incoming.headers.host) || defaultHostname;
		if (!host) throw new RequestError("Missing host header");
		let scheme;
		if (incoming instanceof node_http2.Http2ServerRequest) {
			scheme = incoming.scheme;
			if (!(scheme === "http" || scheme === "https")) throw new RequestError("Unsupported scheme");
		} else scheme = incoming.socket && incoming.socket.encrypted ? "https" : "http";
		try {
			req[urlKey] = buildUrl(scheme, host, incomingUrl);
		} catch (e) {
			if (e instanceof RequestError) throw e;
			else throw new RequestError("Invalid URL", { cause: e });
		}
		return req;
	};
	var defaultContentType = "text/plain; charset=UTF-8";
	var responseCache = Symbol("responseCache");
	var getResponseCache = Symbol("getResponseCache");
	var cacheKey = Symbol("cache");
	var GlobalResponse = global.Response;
	var Response$1 = class Response$1 {
		#body;
		#init;
		static [Symbol.hasInstance](instance) {
			if (this === Response$1) return instance instanceof GlobalResponse || Function.prototype[Symbol.hasInstance].call(this, instance);
			return Function.prototype[Symbol.hasInstance].call(this, instance);
		}
		[getResponseCache]() {
			const cache = this[cacheKey];
			const liveHeaders = cache && cache[2] instanceof Headers ? cache[2] : void 0;
			delete this[cacheKey];
			return this[responseCache] ||= new GlobalResponse(this.#body, liveHeaders ? {
				status: this.#init?.status,
				statusText: this.#init?.statusText,
				headers: liveHeaders
			} : this.#init);
		}
		constructor(body, init) {
			let headers;
			this.#body = body;
			if (init instanceof GlobalResponse) {
				const cachedGlobalResponse = init[responseCache];
				if (cachedGlobalResponse) {
					this.#init = cachedGlobalResponse;
					this[getResponseCache]();
					return;
				}
				this.#init = #init in init ? init.#init : init;
				headers = new Headers(init.headers);
			} else this.#init = init;
			if (body == null || typeof body === "string" || typeof body?.getReader !== "undefined" || body instanceof Blob || body instanceof Uint8Array) this[cacheKey] = [
				init?.status || 200,
				body ?? null,
				headers || init?.headers
			];
		}
		get headers() {
			const cache = this[cacheKey];
			if (cache) {
				if (!(cache[2] instanceof Headers)) cache[2] = new Headers(cache[2] || (cache[1] === null ? void 0 : { "content-type": defaultContentType }));
				return cache[2];
			}
			return this[getResponseCache]().headers;
		}
		get status() {
			return this[cacheKey]?.[0] ?? this[getResponseCache]().status;
		}
		get ok() {
			const status = this.status;
			return status >= 200 && status < 300;
		}
	};
	[
		"body",
		"bodyUsed",
		"redirected",
		"statusText",
		"trailers",
		"type",
		"url"
	].forEach((k) => {
		Object.defineProperty(Response$1.prototype, k, { get() {
			return this[getResponseCache]()[k];
		} });
	});
	[
		"arrayBuffer",
		"blob",
		"bytes",
		"clone",
		"formData",
		"json",
		"text"
	].forEach((k) => {
		Object.defineProperty(Response$1.prototype, k, { value: function() {
			return this[getResponseCache]()[k]();
		} });
	});
	Object.defineProperty(Response$1.prototype, Symbol.for("nodejs.util.inspect.custom"), { value: function(depth, options, inspectFn) {
		return `Response (lightweight) ${inspectFn({
			status: this.status,
			headers: this.headers,
			ok: this.ok,
			nativeResponse: this[responseCache]
		}, {
			...options,
			depth: depth == null ? null : depth - 1
		})}`;
	} });
	Object.setPrototypeOf(Response$1, GlobalResponse);
	Object.setPrototypeOf(Response$1.prototype, GlobalResponse.prototype);
	var validRedirectUrl = /^https?:\/\/[!#-;=?-[\]_a-z~A-Z]+$/;
	var parseRedirectUrl = (url) => {
		if (url instanceof URL) return url.href;
		if (validRedirectUrl.test(url)) return url;
		return new URL(url).href;
	};
	var validRedirectStatuses = /* @__PURE__ */ new Set([
		301,
		302,
		303,
		307,
		308
	]);
	Object.defineProperty(Response$1, "redirect", {
		value: function redirect(url, status = 302) {
			if (!validRedirectStatuses.has(status)) throw new RangeError("Invalid status code");
			return new Response$1(null, {
				status,
				headers: { location: parseRedirectUrl(url) }
			});
		},
		writable: true,
		configurable: true
	});
	Object.defineProperty(Response$1, "json", {
		value: function json(data, init) {
			const body = JSON.stringify(data);
			if (body === void 0) throw new TypeError("The data is not JSON serializable");
			const initHeaders = init?.headers;
			let headers;
			if (initHeaders) {
				headers = new Headers(initHeaders);
				if (!headers.has("content-type")) headers.set("content-type", "application/json");
			} else headers = { "content-type": "application/json" };
			return new Response$1(body, {
				status: init?.status ?? 200,
				statusText: init?.statusText,
				headers
			});
		},
		writable: true,
		configurable: true
	});
	async function readWithoutBlocking(readPromise) {
		return Promise.race([readPromise, Promise.resolve().then(() => Promise.resolve(void 0))]);
	}
	function writeFromReadableStreamDefaultReader(reader, writable, currentReadPromise) {
		const cancel = (error) => {
			reader.cancel(error).catch(() => {});
		};
		const stream = writable.stream;
		if (writable.destroyed || stream?.closed || stream?.destroyed) {
			cancel();
			return reader.closed;
		}
		writable.on("close", cancel);
		writable.on("error", cancel);
		(currentReadPromise ?? reader.read()).then(flow, handleStreamError);
		return reader.closed.finally(() => {
			writable.off("close", cancel);
			writable.off("error", cancel);
		});
		function handleStreamError(error) {
			if (error) writable.destroy(error);
		}
		function onDrain() {
			reader.read().then(flow, handleStreamError);
		}
		function flow({ done, value }) {
			try {
				if (done) writable.end();
				else if (!writable.write(value)) writable.once("drain", onDrain);
				else reader.read().then(flow, handleStreamError);
			} catch (e) {
				handleStreamError(e);
			}
		}
	}
	function writeFromReadableStream(stream, writable) {
		if (stream.locked) throw new TypeError("ReadableStream is locked.");
		else if (writable.destroyed) {
			stream.cancel().catch(() => {});
			return;
		}
		return writeFromReadableStreamDefaultReader(stream.getReader(), writable);
	}
	var buildOutgoingHttpHeaders = (headers, defaultContentType) => {
		const res = {};
		if (!(headers instanceof Headers)) headers = new Headers(headers ?? void 0);
		if (headers.has("set-cookie")) {
			const cookies = [];
			for (const [k, v] of headers) if (k === "set-cookie") cookies.push(v);
			else res[k] = v;
			if (cookies.length > 0) res["set-cookie"] = cookies;
		} else for (const [k, v] of headers) res[k] = v;
		if (defaultContentType) res["content-type"] ??= defaultContentType;
		return res;
	};
	var outgoingEnded = Symbol("outgoingEnded");
	var incomingDraining = Symbol("incomingDraining");
	var DRAIN_TIMEOUT_MS = 500;
	var MAX_DRAIN_BYTES = 67108864;
	var drainIncoming = (incoming) => {
		const incomingWithDrainState = incoming;
		if (incoming.destroyed || incomingWithDrainState[incomingDraining]) return;
		incomingWithDrainState[incomingDraining] = true;
		if (incoming instanceof node_http2.Http2ServerRequest) {
			try {
				incoming.stream?.close?.(node_http2.constants.NGHTTP2_NO_ERROR);
			} catch {}
			return;
		}
		let bytesRead = 0;
		const cleanup = () => {
			clearTimeout(timer);
			incoming.off("data", onData);
			incoming.off("end", cleanup);
			incoming.off("error", cleanup);
		};
		const forceClose = () => {
			cleanup();
			const socket = incoming.socket;
			if (socket && !socket.destroyed) {
				if (typeof socket.destroySoon === "function") socket.destroySoon();
				else if (typeof socket.destroy === "function") socket.destroy();
			}
		};
		const timer = setTimeout(forceClose, DRAIN_TIMEOUT_MS);
		timer.unref?.();
		const onData = (chunk) => {
			bytesRead += chunk.length;
			if (bytesRead > MAX_DRAIN_BYTES) forceClose();
		};
		incoming.on("data", onData);
		incoming.on("end", cleanup);
		incoming.on("error", cleanup);
		incoming.resume();
	};
	var makeCloseHandler = (req, incoming, outgoing, needsBodyCleanup) => () => {
		if (incoming.errored) {
			recordBodyBufferedBeforeDisconnect(incoming);
			req[abortRequest](incoming.errored.toString());
		} else if (!outgoing.writableFinished || incoming instanceof node_http2.Http2ServerRequest && incoming.aborted) {
			recordBodyBufferedBeforeDisconnect(incoming);
			req[abortRequest]("Client connection prematurely closed.");
		}
		if (needsBodyCleanup && !incoming.readableEnded) setTimeout(() => {
			if (!incoming.readableEnded) setTimeout(() => {
				drainIncoming(incoming);
			});
		});
	};
	var isImmediateCacheableResponse = (res) => {
		if (!(cacheKey in res)) return false;
		const body = res[cacheKey][1];
		return body === null || typeof body === "string" || body instanceof Uint8Array;
	};
	var handleRequestError = () => new Response(null, { status: 400 });
	var handleFetchError = (e) => new Response(null, { status: e instanceof Error && (e.name === "TimeoutError" || e.constructor.name === "TimeoutError") ? 504 : 500 });
	var handleResponseError = (e, outgoing) => {
		const err = e instanceof Error ? e : new Error("unknown error", { cause: e });
		if (err.code === "ERR_STREAM_PREMATURE_CLOSE") console.info("The user aborted a request.");
		else {
			console.error(e);
			if (!outgoing.headersSent) {
				if (outgoing instanceof node_http.ServerResponse) outgoing._contentLength = null;
				outgoing.writeHead(500, { "Content-Type": "text/plain" });
			}
			outgoing.end(`Error: ${err.message}`);
			outgoing.destroy(err);
		}
	};
	var flushHeaders = (outgoing) => {
		if ("flushHeaders" in outgoing && outgoing.writable) outgoing.flushHeaders();
	};
	var trySetContentLength = (outgoing, status, length) => {
		const http1 = outgoing;
		if (http1._contentLength === null && http1._hasBody && http1.useChunkedEncodingByDefault && !http1._removedContLen && status >= 200 && status !== 204 && status !== 304 && !outgoing.hasHeader("content-length") && !outgoing.hasHeader("transfer-encoding") && !outgoing.hasHeader("trailer")) {
			http1._contentLength = length;
			return true;
		}
		return false;
	};
	var writeDefaultHeaders = (outgoing, status, length) => {
		if (trySetContentLength(outgoing, status, length)) outgoing.writeHead(status, { "Content-Type": defaultContentType });
		else outgoing.writeHead(status, {
			"Content-Type": defaultContentType,
			"Content-Length": length
		});
	};
	var responseViaCache = async (res, outgoing) => {
		let [status, body, header] = res[cacheKey];
		if (!header) {
			if (body === null) {
				outgoing.writeHead(status);
				outgoing.end();
			} else if (typeof body === "string") {
				writeDefaultHeaders(outgoing, status, Buffer.byteLength(body));
				outgoing.end(body);
			} else if (body instanceof Uint8Array) {
				writeDefaultHeaders(outgoing, status, body.byteLength);
				outgoing.end(body);
			} else if (body instanceof Blob) {
				writeDefaultHeaders(outgoing, status, body.size);
				outgoing.end(new Uint8Array(await body.arrayBuffer()));
			} else {
				outgoing.writeHead(status, { "Content-Type": defaultContentType });
				flushHeaders(outgoing);
				await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
			}
			outgoing[outgoingEnded]?.();
			return;
		}
		let hasContentLength = false;
		let plainHeaders = false;
		let canAutoLength = true;
		if (header instanceof Headers) {
			hasContentLength = header.has("content-length");
			header = buildOutgoingHttpHeaders(header, body === null ? void 0 : defaultContentType);
		} else if (Array.isArray(header)) {
			const headerObj = new Headers(header);
			hasContentLength = headerObj.has("content-length");
			header = buildOutgoingHttpHeaders(headerObj, body === null ? void 0 : defaultContentType);
		} else {
			plainHeaders = true;
			for (const key in header) {
				if (key.length === 14 && key.toLowerCase() === "content-length") {
					hasContentLength = true;
					break;
				}
				if (key.length === 17 && key.toLowerCase() === "transfer-encoding" || key.length === 7 && key.toLowerCase() === "trailer") canAutoLength = false;
			}
		}
		if (!hasContentLength) {
			let length;
			if (typeof body === "string") length = Buffer.byteLength(body);
			else if (body instanceof Uint8Array) length = body.byteLength;
			else if (body instanceof Blob) length = body.size;
			if (length !== void 0 && (!plainHeaders || !canAutoLength || !trySetContentLength(outgoing, status, length))) {
				if (plainHeaders) header = { ...header };
				header["Content-Length"] = length;
			}
		}
		outgoing.writeHead(status, header);
		if (body == null) outgoing.end();
		else if (typeof body === "string" || body instanceof Uint8Array) outgoing.end(body);
		else if (body instanceof Blob) outgoing.end(new Uint8Array(await body.arrayBuffer()));
		else {
			flushHeaders(outgoing);
			await writeFromReadableStream(body, outgoing)?.catch((e) => handleResponseError(e, outgoing));
		}
		outgoing[outgoingEnded]?.();
	};
	var isPromise = (res) => typeof res.then === "function";
	var responseViaResponseObject = async (res, outgoing, options = {}) => {
		if (isPromise(res)) if (options.errorHandler) try {
			res = await res;
		} catch (err) {
			const errRes = await options.errorHandler(err);
			if (!errRes) return;
			res = errRes;
		}
		else res = await res.catch(handleFetchError);
		if (cacheKey in res) return responseViaCache(res, outgoing);
		const resHeaderRecord = buildOutgoingHttpHeaders(res.headers, res.body === null ? void 0 : defaultContentType);
		if (res.body) {
			const reader = res.body.getReader();
			const values = [];
			let done = false;
			let currentReadPromise = void 0;
			if (resHeaderRecord["transfer-encoding"] !== "chunked") {
				let maxReadCount = 2;
				for (let i = 0; i < maxReadCount; i++) {
					currentReadPromise ||= reader.read();
					const chunk = await readWithoutBlocking(currentReadPromise);
					if (!chunk) {
						if (i === 1) {
							await new Promise((resolve) => setTimeout(resolve));
							maxReadCount = 3;
							continue;
						}
						break;
					}
					currentReadPromise = void 0;
					if (chunk.value) values.push(chunk.value);
					if (chunk.done) {
						done = true;
						break;
					}
				}
				if (done && !("content-length" in resHeaderRecord)) resHeaderRecord["content-length"] = values.reduce((acc, value) => acc + value.length, 0);
			}
			outgoing.writeHead(res.status, resHeaderRecord);
			values.forEach((value) => {
				outgoing.write(value);
			});
			if (done) outgoing.end();
			else {
				if (values.length === 0) flushHeaders(outgoing);
				await writeFromReadableStreamDefaultReader(reader, outgoing, currentReadPromise);
			}
		} else if (resHeaderRecord[require_constants.X_ALREADY_SENT]) {} else {
			outgoing.writeHead(res.status, resHeaderRecord);
			outgoing.end();
		}
		outgoing[outgoingEnded]?.();
	};
	var getRequestListener = (fetchCallback, options = {}) => {
		const autoCleanupIncoming = options.autoCleanupIncoming ?? true;
		if (options.overrideGlobalObjects !== false && global.Request !== Request$1) {
			Object.defineProperty(global, "Request", { value: Request$1 });
			Object.defineProperty(global, "Response", { value: Response$1 });
		}
		return async (incoming, outgoing) => {
			let res, req;
			let needsBodyCleanup = false;
			let closeHandlerAttached = false;
			const ensureCloseHandler = () => {
				if (!req || closeHandlerAttached) return;
				closeHandlerAttached = true;
				outgoing.on("close", makeCloseHandler(req, incoming, outgoing, needsBodyCleanup));
			};
			try {
				req = newRequest(incoming, options.hostname);
				needsBodyCleanup = autoCleanupIncoming && !(incoming.method === "GET" || incoming.method === "HEAD");
				if (needsBodyCleanup) {
					incoming[wrapBodyStream] = true;
					if (incoming instanceof node_http2.Http2ServerRequest) outgoing[outgoingEnded] = () => {
						if (!incoming.readableEnded) setTimeout(() => {
							if (!incoming.readableEnded) setTimeout(() => {
								incoming.destroy();
								outgoing.destroy();
							});
						});
					};
				}
				res = fetchCallback(req, {
					incoming,
					outgoing
				});
				if (!isPromise(res) && isImmediateCacheableResponse(res)) {
					if (needsBodyCleanup && !incoming.readableEnded) outgoing.once("finish", () => {
						if (!incoming.readableEnded) drainIncoming(incoming);
					});
					return responseViaCache(res, outgoing);
				}
				ensureCloseHandler();
			} catch (e) {
				if (!res) if (options.errorHandler) {
					ensureCloseHandler();
					res = await options.errorHandler(req ? e : toRequestError(e));
					if (!res) return;
				} else if (!req) res = handleRequestError();
				else res = handleFetchError(e);
				else return handleResponseError(e, outgoing);
			}
			try {
				return await responseViaResponseObject(res, outgoing, options);
			} catch (e) {
				return handleResponseError(e, outgoing);
			}
		};
	};
	/**
	* @link https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent
	*/
	var CloseEvent = globalThis.CloseEvent ?? class extends Event {
		#eventInitDict;
		constructor(type, eventInitDict = {}) {
			super(type, eventInitDict);
			this.#eventInitDict = eventInitDict;
		}
		get wasClean() {
			return this.#eventInitDict.wasClean ?? false;
		}
		get code() {
			return this.#eventInitDict.code ?? 0;
		}
		get reason() {
			return this.#eventInitDict.reason ?? "";
		}
	};
	/**
	* Node.js has no global `ErrorEvent`, unlike `Event`/`MessageEvent`/`CloseEvent`.
	* @link https://developer.mozilla.org/en-US/docs/Web/API/ErrorEvent
	*/
	var ErrorEvent = globalThis.ErrorEvent ?? class extends Event {
		#eventInitDict;
		constructor(type, eventInitDict = {}) {
			super(type, eventInitDict);
			this.#eventInitDict = eventInitDict;
		}
		get message() {
			return this.#eventInitDict.message ?? "";
		}
		get filename() {
			return this.#eventInitDict.filename ?? "";
		}
		get lineno() {
			return this.#eventInitDict.lineno ?? 0;
		}
		get colno() {
			return this.#eventInitDict.colno ?? 0;
		}
		get error() {
			return this.#eventInitDict.error ?? null;
		}
	};
	var generateConnectionSymbol = () => Symbol("connection");
	var CONNECTION_SYMBOL_KEY = Symbol("CONNECTION_SYMBOL_KEY");
	var WAIT_FOR_WEBSOCKET_SYMBOL = Symbol("WAIT_FOR_WEBSOCKET_SYMBOL");
	var responseHeadersToSkip = /* @__PURE__ */ new Set([
		"connection",
		"content-length",
		"keep-alive",
		"proxy-authenticate",
		"proxy-authorization",
		"te",
		"trailer",
		"transfer-encoding",
		"upgrade",
		"sec-websocket-accept",
		"sec-websocket-extensions",
		"sec-websocket-protocol"
	]);
	var appendResponseHeaders = (headers, responseHeaders) => {
		if (!responseHeaders) return;
		responseHeaders.forEach((value, key) => {
			if (responseHeadersToSkip.has(key.toLowerCase())) return;
			headers.push(`${key}: ${value}`);
		});
	};
	var rejectUpgradeRequest = (socket, status, responseHeaders) => {
		if (socket.destroyed) return;
		const responseLines = ["Connection: close", "Content-Length: 0"];
		appendResponseHeaders(responseLines, responseHeaders);
		socket.end(`HTTP/1.1 ${status.toString()} ${node_http.STATUS_CODES[status] ?? ""}\r\n${responseLines.join("\r\n")}\r\n\r
`);
	};
	var createUpgradeRequest = (request) => {
		const protocol = request.socket.encrypted ? "https" : "http";
		const incomingUrl = request.url ?? "/";
		let url;
		if (incomingUrl[0] !== "/" && (incomingUrl.startsWith("http://") || incomingUrl.startsWith("https://"))) {
			validateRequestTarget(incomingUrl);
			url = new URL(incomingUrl).href;
		} else url = buildUrl(protocol, request.headers.host ?? "localhost", incomingUrl);
		const headers = new Headers();
		for (const key in request.headers) {
			const value = request.headers[key];
			if (!value) continue;
			headers.append(key, Array.isArray(value) ? value[0] : value);
		}
		return new Request(url, { headers });
	};
	var setupWebSocket = (options) => {
		const { server, fetchCallback, wss } = options;
		const waiterMap = /* @__PURE__ */ new Map();
		wss.on("connection", (ws, request) => {
			const waiter = waiterMap.get(request);
			if (waiter) {
				waiter.resolve(ws);
				waiterMap.delete(request);
			}
		});
		const rejectWaiter = (request) => {
			const waiter = waiterMap.get(request);
			if (waiter) {
				waiterMap.delete(request);
				waiter.reject(/* @__PURE__ */ new Error("WebSocket handshake aborted"));
			}
		};
		const waitForWebSocket = (request, connectionSymbol) => {
			return new Promise((resolve, reject) => {
				waiterMap.set(request, {
					resolve,
					reject,
					connectionSymbol
				});
			});
		};
		server.on("upgrade", async (request, socket, head) => {
			const ignoreSocketError = () => {};
			socket.on("error", ignoreSocketError);
			if (request.headers.upgrade?.toLowerCase() !== "websocket") {
				if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, 400);
				return;
			}
			const reclaimWaiterOnClose = () => rejectWaiter(request);
			socket.once("close", reclaimWaiterOnClose);
			const env = {
				incoming: request,
				outgoing: void 0,
				wss,
				[WAIT_FOR_WEBSOCKET_SYMBOL]: waitForWebSocket
			};
			let status = 400;
			let responseHeaders;
			try {
				const response = await fetchCallback(createUpgradeRequest(request), env);
				if (response instanceof Response) {
					status = response.status;
					responseHeaders = response.headers;
				}
			} catch (error) {
				if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, error instanceof RequestError ? 400 : 500);
				return;
			}
			if (socket.destroyed) {
				rejectWaiter(request);
				return;
			}
			const waiter = waiterMap.get(request);
			if (!waiter || waiter.connectionSymbol !== env[CONNECTION_SYMBOL_KEY]) {
				rejectWaiter(request);
				if (server.listenerCount("upgrade") === 1) rejectUpgradeRequest(socket, status, responseHeaders);
				return;
			}
			const addResponseHeaders = (headers) => {
				appendResponseHeaders(headers, responseHeaders);
			};
			wss.on("headers", addResponseHeaders);
			try {
				wss.handleUpgrade(request, socket, head, (ws) => {
					socket.off("close", reclaimWaiterOnClose);
					socket.off("error", ignoreSocketError);
					wss.emit("connection", ws, request);
				});
			} finally {
				wss.off("headers", addResponseHeaders);
			}
		});
		server.on("close", () => {
			wss.close();
		});
	};
	var upgradeWebSocket = (0, hono_ws.defineWebSocketHelper)(async (c, events, options) => {
		if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return;
		const env = c.env;
		const waitForWebSocket = env[WAIT_FOR_WEBSOCKET_SYMBOL];
		if (!waitForWebSocket || !env.incoming) return new Response(null, { status: 500 });
		const connectionSymbol = generateConnectionSymbol();
		env[CONNECTION_SYMBOL_KEY] = connectionSymbol;
		(async () => {
			let ws;
			try {
				ws = await waitForWebSocket(env.incoming, connectionSymbol);
			} catch {
				return;
			}
			const messagesReceivedInStarting = [];
			const bufferMessage = (data, isBinary) => {
				messagesReceivedInStarting.push([data, isBinary]);
			};
			ws.on("message", bufferMessage);
			const ctx = {
				binaryType: "arraybuffer",
				close(code, reason) {
					ws.close(code, reason);
				},
				protocol: ws.protocol,
				raw: ws,
				get readyState() {
					return ws.readyState;
				},
				send(source, opts) {
					ws.send(source, { compress: opts?.compress });
				},
				url: new URL(c.req.url)
			};
			try {
				events?.onOpen?.(new Event("open"), ctx);
			} catch (e) {
				(options?.onError ?? console.error)(e);
			}
			const handleMessage = (data, isBinary) => {
				const datas = Array.isArray(data) ? data : [data];
				for (const data of datas) try {
					events?.onMessage?.(new MessageEvent("message", { data: isBinary ? data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : typeof data === "string" ? data : Buffer.from(data).toString("utf-8") }), ctx);
				} catch (e) {
					(options?.onError ?? console.error)(e);
				}
			};
			ws.off("message", bufferMessage);
			for (const message of messagesReceivedInStarting) handleMessage(...message);
			ws.on("message", (data, isBinary) => {
				handleMessage(data, isBinary);
			});
			ws.on("close", (code, reason) => {
				try {
					events?.onClose?.(new CloseEvent("close", {
						code,
						reason: reason.toString()
					}), ctx);
				} catch (e) {
					(options?.onError ?? console.error)(e);
				}
			});
			ws.on("error", (error) => {
				try {
					events?.onError?.(new ErrorEvent("error", { error }), ctx);
				} catch (e) {
					(options?.onError ?? console.error)(e);
				}
			});
		})();
		return new Response();
	});
	var createAdaptorServer = (options) => {
		const fetchCallback = options.fetch;
		const requestListener = getRequestListener(fetchCallback, {
			hostname: options.hostname,
			overrideGlobalObjects: options.overrideGlobalObjects,
			autoCleanupIncoming: options.autoCleanupIncoming
		});
		const server = (options.createServer || node_http.createServer)(options.serverOptions || {}, requestListener);
		if (options.websocket && options.websocket.server) {
			if (options.websocket.server.options.noServer !== true) throw new Error("WebSocket server must be created with { noServer: true } option");
			setupWebSocket({
				server,
				fetchCallback,
				wss: options.websocket.server
			});
		}
		return server;
	};
	var serve = (options, listeningListener) => {
		const server = createAdaptorServer(options);
		server.listen(options?.port ?? 3e3, options.hostname, () => {
			const serverInfo = server.address();
			listeningListener && listeningListener(serverInfo);
		});
		return server;
	};
	exports.RequestError = RequestError;
	exports.createAdaptorServer = createAdaptorServer;
	exports.getRequestListener = getRequestListener;
	exports.serve = serve;
	exports.upgradeWebSocket = upgradeWebSocket;
}));
// src/provider.ts
var ID = "custom";
var baseUrl = process.env.CUSTOM_BASE_URL?.trim();
var modelId = process.env.CUSTOM_MODEL?.trim();
if (!baseUrl || !modelId) {
	const kurang = [!baseUrl && "CUSTOM_BASE_URL", !modelId && "CUSTOM_MODEL"].filter(Boolean).join(" dan ");
	console.error(`[provider] ${kurang} kosong. Model tidak akan bisa menjawab sampai keduanya diisi di .env (CUSTOM_BASE_URL harus berakhiran /v1, CUSTOM_MODEL nama model persis dari penyedia).`);
}
function prosesVisibilitas() {
	const mati = process.env.CUSTOM_VISION?.trim().toLowerCase();
	if (mati === "false" || mati === "0" || mati === "off" || mati === "no") return ["text"];
	return ["text", "image"];
}
function suhu() {
	const nilai = Number(process.env.CUSTOM_TEMPERATURE ?? .9);
	return Number.isFinite(nilai) ? nilai : .9;
}
if (baseUrl && modelId) setProvider(createProvider({
	id: ID,
	auth: { apiKey: {
		name: "Custom endpoint",
		resolve: async () => ({ auth: { apiKey: process.env.CUSTOM_API_KEY } })
	} },
	models: [{
		id: modelId,
		name: process.env.CUSTOM_MODEL_NAME?.trim() || modelId,
		api: "openai-completions",
		provider: ID,
		baseUrl,
		reasoning: process.env.CUSTOM_REASONING === "true",
		input: prosesVisibilitas(),
		cost: {
			input: 0,
			output: 0,
			cacheRead: 0,
			cacheWrite: 0
		},
		contextWindow: Number(process.env.CUSTOM_CONTEXT_WINDOW ?? 128e3),
		maxTokens: Number(process.env.CUSTOM_MAX_TOKENS ?? 8192),
		samplingParams: { temperature: suhu() }
	}],
	api: openAICompletionsApi()
}));
function modelSpec() {
	if (!baseUrl || !modelId) throw new Error("Model belum dikonfigurasi: isi CUSTOM_BASE_URL dan CUSTOM_MODEL di .env lalu restart.");
	return `${ID}/${modelId}`;
}
function opsiModel() {
	const angka = (nilai, min, maks) => {
		const n = Number(nilai?.trim());
		if (!nilai || !Number.isFinite(n)) return void 0;
		const bulat = Math.trunc(n);
		if (bulat < min || bulat > maks) return void 0;
		return bulat;
	};
	const reserve = angka(process.env.CUSTOM_KOMPAKSI_RESERVE, 1024, 1e5);
	const simpan = angka(process.env.CUSTOM_KOMPAKSI_SIMPAN, 1024, 1e5);
	if (reserve === void 0 && simpan === void 0) return {};
	const compaction = {};
	if (reserve !== void 0) compaction.reserveTokens = reserve;
	if (simpan !== void 0) compaction.keepRecentTokens = simpan;
	console.log(`[model] kompaksi diatur: reserve=${reserve ?? "bawaan"}, simpan=${simpan ?? "bawaan"}`);
	return { compaction };
}
// src/buku/db.ts
var BERKAS$1 = process.env.BUKU_DB?.trim() || "data/pembukuan.db";
var VERSI_SKEMA = 6;
var db$1;
var kedalamanTransaksi = 0;
function bukuAktif() {
	return /^(1|true|ya)$/i.test(process.env.BUKU_ENABLED?.trim() ?? "");
}
function gajiAktif() {
	if (!bukuAktif()) return false;
	return /^(1|true|ya)$/i.test(process.env.BUKU_GAJI?.trim() ?? "");
}
var BukuError = class extends Error {
	kode;
	rincian;
	constructor(kode, pesan, rincian) {
		super(pesan);
		this.name = "BukuError";
		this.kode = kode;
		this.rincian = rincian;
	}
};
var DDL = `
	PRAGMA journal_mode = WAL;
	PRAGMA synchronous = NORMAL;
	PRAGMA foreign_keys = ON;
	PRAGMA busy_timeout = 5000;

	CREATE TABLE IF NOT EXISTS usaha (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		nama TEXT NOT NULL,
		pemilik_jid TEXT NOT NULL,
		jenis_usaha TEXT NOT NULL DEFAULT 'campuran',
		npwp TEXT,
		pkp INTEGER NOT NULL DEFAULT 0,
		tarif_ppn_bp INTEGER NOT NULL DEFAULT 1100,
		zona TEXT NOT NULL DEFAULT 'Asia/Jakarta',
		tahun_buku_mulai TEXT NOT NULL,
		dibuat TEXT NOT NULL,
		tipe_buku TEXT NOT NULL DEFAULT 'usaha'
	);
	CREATE INDEX IF NOT EXISTS usaha_pemilik ON usaha (pemilik_jid);

	-- Buku yang sedang dipilih tiap nomor. Satu nomor boleh memiliki beberapa
	-- buku; tabel ini menyimpan pilihan aktifnya. Kalau nomor belum punya baris
	-- di sini, peranBuku() jatuh ke buku pertama miliknya (perilaku lama).
	CREATE TABLE IF NOT EXISTS buku_aktif (
		jid TEXT PRIMARY KEY,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id)
	);

	CREATE TABLE IF NOT EXISTS pengguna (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		jid TEXT NOT NULL,
		nama TEXT,
		peran TEXT NOT NULL,
		aktif INTEGER NOT NULL DEFAULT 1,
		terverifikasi INTEGER NOT NULL DEFAULT 1,
		dibuat TEXT NOT NULL,
		PRIMARY KEY (usaha_id, jid)
	);
	CREATE INDEX IF NOT EXISTS pengguna_jid ON pengguna (jid, aktif);

	CREATE TABLE IF NOT EXISTS akun (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		kode TEXT NOT NULL,
		nama TEXT NOT NULL,
		tipe TEXT NOT NULL,
		saldo_normal TEXT NOT NULL,
		is_kas INTEGER NOT NULL DEFAULT 0,
		induk_id INTEGER REFERENCES akun(id),
		aktif INTEGER NOT NULL DEFAULT 1,
		UNIQUE (usaha_id, kode),
		UNIQUE (usaha_id, nama)
	);
	CREATE INDEX IF NOT EXISTS akun_usaha ON akun (usaha_id, tipe);
	CREATE INDEX IF NOT EXISTS akun_kas ON akun (usaha_id, is_kas);

	CREATE TABLE IF NOT EXISTS kategori (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nama TEXT NOT NULL,
		jenis TEXT NOT NULL,
		akun_id INTEGER NOT NULL REFERENCES akun(id),
		aliases TEXT NOT NULL DEFAULT '[]',
		aktif INTEGER NOT NULL DEFAULT 1,
		UNIQUE (usaha_id, nama)
	);
	CREATE INDEX IF NOT EXISTS kategori_usaha ON kategori (usaha_id, jenis);

	CREATE TABLE IF NOT EXISTS jurnal (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nomor TEXT NOT NULL,
		tanggal TEXT NOT NULL,
		jenis TEXT NOT NULL,
		keterangan TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'final',
		kunci_unik TEXT,
		reversal_dari INTEGER REFERENCES jurnal(id),
		koreksi_dari INTEGER REFERENCES jurnal(id),
		dibuat TEXT NOT NULL,
		dibuat_oleh TEXT NOT NULL,
		UNIQUE (usaha_id, nomor),
		UNIQUE (usaha_id, kunci_unik)
	);
	CREATE INDEX IF NOT EXISTS jurnal_usaha_tanggal ON jurnal (usaha_id, tanggal, id);
	CREATE INDEX IF NOT EXISTS jurnal_usaha_status ON jurnal (usaha_id, status);

	CREATE TABLE IF NOT EXISTS jurnal_baris (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		jurnal_id INTEGER NOT NULL REFERENCES jurnal(id) ON DELETE RESTRICT,
		akun_id INTEGER NOT NULL REFERENCES akun(id) ON DELETE RESTRICT,
		debit INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
		kredit INTEGER NOT NULL DEFAULT 0 CHECK (kredit >= 0),
		CHECK ((debit > 0 AND kredit = 0) OR (kredit > 0 AND debit = 0))
	);
	CREATE INDEX IF NOT EXISTS jurnal_baris_jurnal ON jurnal_baris (jurnal_id);
	CREATE INDEX IF NOT EXISTS jurnal_baris_akun ON jurnal_baris (akun_id);

	-- Jejak audit dan baris jurnal tidak boleh diubah/dihapus. Koreksi selalu
	-- memakai jurnal pembalik + entri baru.
	CREATE TRIGGER IF NOT EXISTS jurnal_baris_tolak_ubah BEFORE UPDATE ON jurnal_baris
	BEGIN SELECT RAISE(ABORT, 'jurnal_baris append-only: pakai jurnal pembalik'); END;
	CREATE TRIGGER IF NOT EXISTS jurnal_baris_tolak_hapus BEFORE DELETE ON jurnal_baris
	BEGIN SELECT RAISE(ABORT, 'jurnal_baris append-only: pakai jurnal pembalik'); END;
	CREATE TRIGGER IF NOT EXISTS jurnal_tolak_hapus BEFORE DELETE ON jurnal
	BEGIN SELECT RAISE(ABORT, 'jurnal tidak boleh dihapus: pakai jurnal pembalik'); END;

	CREATE TABLE IF NOT EXISTS audit (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER,
		jid TEXT,
		aksi TEXT NOT NULL,
		entitas TEXT NOT NULL,
		entitas_id TEXT,
		data TEXT,
		waktu TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS audit_usaha ON audit (usaha_id, id);
	CREATE TRIGGER IF NOT EXISTS audit_tolak_ubah BEFORE UPDATE ON audit
	BEGIN SELECT RAISE(ABORT, 'audit append-only'); END;
	CREATE TRIGGER IF NOT EXISTS audit_tolak_hapus BEFORE DELETE ON audit
	BEGIN SELECT RAISE(ABORT, 'audit append-only'); END;

	CREATE TABLE IF NOT EXISTS periode (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		bulan TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'terbuka',
		ditutup_oleh TEXT,
		ditutup_pada TEXT,
		alasan TEXT,
		PRIMARY KEY (usaha_id, bulan)
	);

	CREATE TABLE IF NOT EXISTS nomor_urut (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		jenis TEXT NOT NULL,
		tahun TEXT NOT NULL,
		nilai INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (usaha_id, jenis, tahun)
	);

	CREATE TABLE IF NOT EXISTS pengaturan (
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		kunci TEXT NOT NULL,
		nilai TEXT NOT NULL,
		PRIMARY KEY (usaha_id, kunci)
	);

	-- Jadwal laporan yang dibuat lewat chat. Jenis divalidasi registry
	-- (src/buku/jadwal.ts), bukan kolom bebas: model tidak bisa mengarang jenis.
	CREATE TABLE IF NOT EXISTS jadwal_buku (
		id TEXT PRIMARY KEY,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		jenis TEXT NOT NULL,
		jam INTEGER NOT NULL,
		menit INTEGER NOT NULL DEFAULT 0,
		penerima_jid TEXT NOT NULL,
		opsi TEXT NOT NULL DEFAULT '{}',
		aktif INTEGER NOT NULL DEFAULT 1,
		gagal INTEGER NOT NULL DEFAULT 0,
		terakhir_jalan TEXT,
		dibuat TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS jadwal_buku_aktif ON jadwal_buku (aktif, jenis);

	-- Kunci idempotensi job terjadwal: satu kunci = satu kali jalan.
	CREATE TABLE IF NOT EXISTS kunci_job (
		kunci TEXT PRIMARY KEY,
		waktu TEXT NOT NULL
	);

	-- ---------------------------------------------------------------------
	-- Gaji (Sesi 3). Semua nominal integer rupiah, sama seperti jurnal.
	-- Tabel di sini tidak menyimpan riwayat transaksi: payroll final disimpan
	-- di tabel payroll + payroll_baris dan jurnalnya tidak boleh diubah.
	-- ---------------------------------------------------------------------

	CREATE TABLE IF NOT EXISTS karyawan (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nama TEXT NOT NULL,
		jid TEXT,
		nip TEXT,
		jabatan TEXT,
		tanggal_masuk TEXT,
		tipe TEXT NOT NULL DEFAULT 'bulanan',
		gaji_pokok INTEGER NOT NULL DEFAULT 0,
		tunjangan_tetap INTEGER NOT NULL DEFAULT 0,
		tarif_lembur INTEGER NOT NULL DEFAULT 0,
		status_ptkp TEXT,
		rekening TEXT,
		-- 0 = karyawan ini tidak ikut BPJS (mis. harian lepas). Lihat P13.
		kena_bpjs INTEGER NOT NULL DEFAULT 1,
		aktif INTEGER NOT NULL DEFAULT 1,
		dibuat TEXT NOT NULL,
		UNIQUE (usaha_id, nama)
	);
	CREATE INDEX IF NOT EXISTS karyawan_usaha ON karyawan (usaha_id, aktif);
	CREATE INDEX IF NOT EXISTS karyawan_jid ON karyawan (jid);

	CREATE TABLE IF NOT EXISTS komponen_gaji (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nama TEXT NOT NULL,
		jenis TEXT NOT NULL,
		nilai INTEGER NOT NULL,
		cara TEXT NOT NULL DEFAULT 'tetap',
		kena_pajak INTEGER NOT NULL DEFAULT 0,
		kena_bpjs INTEGER NOT NULL DEFAULT 0,
		urutan INTEGER NOT NULL DEFAULT 0,
		aktif INTEGER NOT NULL DEFAULT 1,
		UNIQUE (usaha_id, nama)
	);

	CREATE TABLE IF NOT EXISTS absensi (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		tanggal TEXT NOT NULL,
		status TEXT NOT NULL,
		jam_masuk TEXT,
		jam_keluar TEXT,
		lembur_menit INTEGER NOT NULL DEFAULT 0,
		catatan TEXT,
		dibuat TEXT NOT NULL,
		UNIQUE (karyawan_id, tanggal)
	);
	CREATE INDEX IF NOT EXISTS absensi_tanggal ON absensi (tanggal);

	CREATE TABLE IF NOT EXISTS pinjaman (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		tanggal TEXT NOT NULL,
		pokok INTEGER NOT NULL,
		sisa INTEGER NOT NULL,
		cicilan_per_bulan INTEGER NOT NULL DEFAULT 0,
		keterangan TEXT,
		status TEXT NOT NULL DEFAULT 'aktif',
		dibuat TEXT NOT NULL
	);
	CREATE INDEX IF NOT EXISTS pinjaman_karyawan ON pinjaman (karyawan_id, status);

	CREATE TABLE IF NOT EXISTS payroll (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		periode TEXT NOT NULL,
		nomor TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'final',
		total_bruto INTEGER NOT NULL,
		total_potongan INTEGER NOT NULL,
		total_neto INTEGER NOT NULL,
		total_bpjs_pemberi INTEGER NOT NULL DEFAULT 0,
		jurnal_id INTEGER REFERENCES jurnal(id),
		kunci TEXT,
		dibuat TEXT NOT NULL,
		dibuat_oleh TEXT NOT NULL,
		UNIQUE (usaha_id, periode),
		UNIQUE (usaha_id, nomor)
	);

	CREATE TABLE IF NOT EXISTS payroll_baris (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		payroll_id INTEGER NOT NULL REFERENCES payroll(id),
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		nama TEXT NOT NULL,
		hari_hadir INTEGER NOT NULL DEFAULT 0,
		hari_alfa INTEGER NOT NULL DEFAULT 0,
		jam_lembur INTEGER NOT NULL DEFAULT 0,
		gaji_pokok INTEGER NOT NULL DEFAULT 0,
		tunjangan INTEGER NOT NULL DEFAULT 0,
		-- Tunjangan per hari hadir (pengaturan tunjangan_harian). Dipisah dari
		-- tunjangan supaya slip bisa menampilkannya sebagai baris sendiri.
		tunjangan_harian INTEGER NOT NULL DEFAULT 0,
		lembur INTEGER NOT NULL DEFAULT 0,
		bruto INTEGER NOT NULL DEFAULT 0,
		potongan_absensi INTEGER NOT NULL DEFAULT 0,
		pinjaman INTEGER NOT NULL DEFAULT 0,
		bpjs_karyawan INTEGER NOT NULL DEFAULT 0,
		bpjs_pemberi INTEGER NOT NULL DEFAULT 0,
		pph21 INTEGER NOT NULL DEFAULT 0,
		potongan_lain INTEGER NOT NULL DEFAULT 0,
		neto INTEGER NOT NULL DEFAULT 0,
		catatan TEXT
	);
	CREATE INDEX IF NOT EXISTS payroll_baris_payroll ON payroll_baris (payroll_id);

	-- Kode verifikasi 6 digit untuk slip gaji. Yang disimpan hanya hash;
	-- kode asli tidak pernah ditulis ke database maupun log.
	CREATE TABLE IF NOT EXISTS verifikasi_kode (
		jid TEXT PRIMARY KEY,
		karyawan_id INTEGER NOT NULL REFERENCES karyawan(id),
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		kode_hash TEXT NOT NULL,
		kedaluwarsa TEXT NOT NULL,
		percobaan INTEGER NOT NULL DEFAULT 0,
		dibuat TEXT NOT NULL
	);

	-- ---------------------------------------------------------------------
	-- Faktur utang/piutang (Sesi C). Faktur dibuat saat barang atau jasa
	-- berpindah TANPA uang tunai: utang (kita beli kredit) atau piutang
	-- (kita jual kredit). Kas tidak disentuh di sini; kas baru bergerak saat
	-- pelunasan dicatat dan status faktur berubah menjadi 'lunas'. Status ini
	-- yang mencegah satu faktur dibayar dua kali.
	-- ---------------------------------------------------------------------

	CREATE TABLE IF NOT EXISTS faktur (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		usaha_id INTEGER NOT NULL REFERENCES usaha(id),
		nomor TEXT NOT NULL,
		arah TEXT NOT NULL,
		pihak TEXT NOT NULL,
		jumlah INTEGER NOT NULL,
		tanggal TEXT NOT NULL,
		tempo TEXT,
		keterangan TEXT,
		status TEXT NOT NULL DEFAULT 'terbuka',
		jurnal_id INTEGER REFERENCES jurnal(id),
		jurnal_lunas_id INTEGER REFERENCES jurnal(id),
		tanggal_lunas TEXT,
		dibuat TEXT NOT NULL,
		dibuat_oleh TEXT NOT NULL,
		UNIQUE (usaha_id, nomor)
	);
	CREATE INDEX IF NOT EXISTS faktur_usaha ON faktur (usaha_id, status, arah);
	CREATE INDEX IF NOT EXISTS faktur_jurnal ON faktur (jurnal_id);
`;
function versiSkema(k) {
	const baris = k.prepare("PRAGMA user_version").get();
	return Number(baris?.user_version ?? 0);
}
function adaKolom(k, tabel, kolom) {
	return k.prepare(`PRAGMA table_info(${tabel})`).all().some((b) => b.name === kolom);
}
function migrasiUsahaMultiBuku(k) {
	if (adaKolom(k, "usaha", "tipe_buku")) return;
	k.exec("PRAGMA foreign_keys = OFF");
	try {
		k.exec("BEGIN IMMEDIATE");
		try {
			k.exec(`
				CREATE TABLE usaha_baru (
					id INTEGER PRIMARY KEY AUTOINCREMENT,
					nama TEXT NOT NULL,
					pemilik_jid TEXT NOT NULL,
					jenis_usaha TEXT NOT NULL DEFAULT 'campuran',
					npwp TEXT,
					pkp INTEGER NOT NULL DEFAULT 0,
					tarif_ppn_bp INTEGER NOT NULL DEFAULT 1100,
					zona TEXT NOT NULL DEFAULT 'Asia/Jakarta',
					tahun_buku_mulai TEXT NOT NULL,
					dibuat TEXT NOT NULL,
					tipe_buku TEXT NOT NULL DEFAULT 'usaha'
				);
				INSERT INTO usaha_baru (
					id, nama, pemilik_jid, jenis_usaha, npwp, pkp, tarif_ppn_bp,
					zona, tahun_buku_mulai, dibuat, tipe_buku
				)
				SELECT
					id, nama, pemilik_jid, jenis_usaha, npwp, pkp, tarif_ppn_bp,
					zona, tahun_buku_mulai, dibuat, 'usaha'
				FROM usaha;
			`);
			k.exec("DROP TABLE usaha");
			k.exec("ALTER TABLE usaha_baru RENAME TO usaha");
			k.exec("CREATE INDEX IF NOT EXISTS usaha_pemilik ON usaha (pemilik_jid)");
			const pelanggaran = k.prepare("PRAGMA foreign_key_check").all();
			if (pelanggaran.length > 0) throw new BukuError("migrasi_gagal", "Migrasi multi-buku menemukan referensi usaha_id yang tidak valid; perubahan dibatalkan.", { pelanggaran: pelanggaran.slice(0, 5) });
			k.exec("COMMIT");
		} catch (error) {
			try {
				k.exec("ROLLBACK");
			} catch {}
			throw error;
		}
	} finally {
		k.exec("PRAGMA foreign_keys = ON");
	}
}
function migrasiGajiV6(k) {
	if (!adaKolom(k, "karyawan", "kena_bpjs")) k.exec("ALTER TABLE karyawan ADD COLUMN kena_bpjs INTEGER NOT NULL DEFAULT 1");
	if (!adaKolom(k, "payroll_baris", "tunjangan_harian")) k.exec("ALTER TABLE payroll_baris ADD COLUMN tunjangan_harian INTEGER NOT NULL DEFAULT 0");
}
function koneksiBuku() {
	if (db$1) return db$1;
	const jalur = resolve(process.cwd(), BERKAS$1);
	mkdirSync(dirname(jalur), { recursive: true });
	db$1 = new DatabaseSync(jalur);
	db$1.exec(DDL);
	if (versiSkema(db$1) < VERSI_SKEMA) {
		migrasiUsahaMultiBuku(db$1);
		migrasiGajiV6(db$1);
		db$1.exec(`PRAGMA user_version = ${VERSI_SKEMA}`);
	}
	return db$1;
}
function denganTransaksi(kerja) {
	const k = koneksiBuku();
	if (kedalamanTransaksi > 0) return kerja();
	k.exec("BEGIN IMMEDIATE");
	kedalamanTransaksi += 1;
	try {
		const hasil = kerja();
		k.exec("COMMIT");
		return hasil;
	} catch (error) {
		try {
			k.exec("ROLLBACK");
		} catch {}
		throw error;
	} finally {
		kedalamanTransaksi -= 1;
	}
}
function waktuIso() {
	return (/* @__PURE__ */ new Date()).toISOString();
}
function catatAudit(masukan) {
	koneksiBuku().prepare(`INSERT INTO audit (usaha_id, jid, aksi, entitas, entitas_id, data, waktu)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`).run(masukan.usaha_id ?? null, masukan.jid ?? null, masukan.aksi, masukan.entitas, masukan.entitas_id === void 0 || masukan.entitas_id === null ? null : String(masukan.entitas_id), masukan.data === void 0 ? null : JSON.stringify(masukan.data), waktuIso());
}
function nomorBerikut(usahaId, jenis, tahun, awalan) {
	const baris = koneksiBuku().prepare(`INSERT INTO nomor_urut (usaha_id, jenis, tahun, nilai) VALUES (?, ?, ?, 1)
			 ON CONFLICT(usaha_id, jenis, tahun) DO UPDATE SET nilai = nilai + 1
			 RETURNING nilai`).get(usahaId, jenis, tahun);
	const nilai = Number(baris?.nilai ?? 1);
	return `${awalan}-${tahun}-${String(nilai).padStart(6, "0")}`;
}
function bacaPengaturan(usahaId, kunci) {
	return koneksiBuku().prepare("SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = ?").get(usahaId, kunci)?.nilai;
}
function simpanPengaturan(usahaId, kunci, nilai) {
	koneksiBuku().prepare(`INSERT INTO pengaturan (usaha_id, kunci, nilai) VALUES (?, ?, ?)
			 ON CONFLICT(usaha_id, kunci) DO UPDATE SET nilai = excluded.nilai`).run(usahaId, kunci, nilai);
}
function sudahJalan(kunci) {
	const baris = koneksiBuku().prepare("SELECT 1 AS ada FROM kunci_job WHERE kunci = ?").get(kunci);
	return Boolean(baris?.ada);
}
function tandaiJalan(kunci) {
	koneksiBuku().prepare("INSERT INTO kunci_job (kunci, waktu) VALUES (?, ?) ON CONFLICT(kunci) DO NOTHING").run(kunci, waktuIso());
}
function buatDbKosong(jalur) {
	mkdirSync(dirname(jalur), { recursive: true });
	const k = new DatabaseSync(jalur);
	try {
		k.exec(DDL);
		if (versiSkema(k) < VERSI_SKEMA) {
			migrasiUsahaMultiBuku(k);
			migrasiGajiV6(k);
			k.exec(`PRAGMA user_version = ${VERSI_SKEMA}`);
		}
	} finally {
		k.close();
	}
}
function kolomTabel(k, tabel) {
	return k.prepare(`PRAGMA table_info(${tabel})`).all().map((b) => String(b.name ?? "")).filter(Boolean);
}
// src/memori.ts
var BERKAS = process.env.MEMORI_DB?.trim() || "data/agent.db";
var db;
function koneksi() {
	if (db) return db;
	const jalur = resolve(process.cwd(), BERKAS);
	mkdirSync(dirname(jalur), { recursive: true });
	db = new DatabaseSync(jalur);
	db.exec(`
		PRAGMA journal_mode = WAL;
		PRAGMA synchronous = NORMAL;

		CREATE TABLE IF NOT EXISTS profil (
			jid TEXT PRIMARY KEY,
			isi TEXT NOT NULL,
			diperbarui TEXT NOT NULL
		);

		-- Pengaturan global bot (saat ini: nama panggilan). Satu baris per kunci,
		-- bukan per nomor: semua nomor yang diizinkan melihat nilai yang sama.
		CREATE TABLE IF NOT EXISTS pengaturan (
			kunci TEXT PRIMARY KEY,
			nilai TEXT NOT NULL,
			diperbarui TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS arsip (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			jid TEXT NOT NULL,
			arah TEXT NOT NULL,
			teks TEXT NOT NULL,
			waktu TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS arsip_jid ON arsip (jid, id);

		CREATE VIRTUAL TABLE IF NOT EXISTS arsip_fts USING fts5(
			teks,
			content = 'arsip',
			content_rowid = 'id',
			tokenize = 'unicode61 remove_diacritics 2'
		);
		CREATE TRIGGER IF NOT EXISTS arsip_ai AFTER INSERT ON arsip BEGIN
			INSERT INTO arsip_fts (rowid, teks) VALUES (new.id, new.teks);
		END;
		CREATE TRIGGER IF NOT EXISTS arsip_ad AFTER DELETE ON arsip BEGIN
			INSERT INTO arsip_fts (arsip_fts, rowid, teks) VALUES ('delete', old.id, old.teks);
		END;
		CREATE TRIGGER IF NOT EXISTS arsip_au AFTER UPDATE ON arsip BEGIN
			INSERT INTO arsip_fts (arsip_fts, rowid, teks) VALUES ('delete', old.id, old.teks);
			INSERT INTO arsip_fts (rowid, teks) VALUES (new.id, new.teks);
		END;

		CREATE TABLE IF NOT EXISTS permintaan (
			id TEXT PRIMARY KEY,
			jid TEXT NOT NULL,
			lingkup TEXT NOT NULL,
			kunci TEXT,
			alasan TEXT,
			status TEXT NOT NULL,
			dibuat TEXT NOT NULL,
			diputus TEXT,
			oleh TEXT
		);
		CREATE INDEX IF NOT EXISTS permintaan_status ON permintaan (status, dibuat);

		CREATE TABLE IF NOT EXISTS outbox (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			tujuan TEXT NOT NULL,
			teks TEXT NOT NULL DEFAULT '',
			jenis TEXT NOT NULL DEFAULT 'teks',
			berkas TEXT,
			mime TEXT,
			nama TEXT,
			dibuat TEXT NOT NULL,
			terkirim TEXT,
			percobaan INTEGER NOT NULL DEFAULT 0,
			galat_terakhir TEXT,
			status TEXT
		);
		CREATE INDEX IF NOT EXISTS outbox_kirim ON outbox (terkirim, id);

		-- Waktu kirim terakhir per tujuan. Disimpan di disk supaya restart tidak
		-- memicu burst: antrean tetap menunggu jeda walau memori proses kosong.
		CREATE TABLE IF NOT EXISTS kirim (
			tujuan TEXT PRIMARY KEY,
			terakhir TEXT NOT NULL
		);

		-- Alamat kirim yang TERBUKTI bisa dipakai untuk sebuah identitas.
		--
		-- WhatsApp multi-device kadang memberi remoteJid "<angka>@lid" (bukan
		-- nomor). Identitas kita tetap nomor telepon (supaya memori, izin, dan
		-- pembukuan tidak terpecah), tetapi mengirim ke nomor itu bisa ditolak
		-- "bad-request" sementara mengirim ke "@lid" berhasil. Akibatnya teks
		-- sampai tetapi berkas ekspor hilang. Peta ini diisi setiap ada pesan
		-- masuk yang punya alamat balas berbeda, lalu dipakai SEMUA jalur keluar
		-- (teks, berkas, pengingat, dashboard, notifikasi dev).
		CREATE TABLE IF NOT EXISTS alamat_kirim (
			jid TEXT PRIMARY KEY,
			balas TEXT NOT NULL,
			diperbarui TEXT NOT NULL
		);

		CREATE TABLE IF NOT EXISTS galat (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			sumber TEXT NOT NULL,
			pesan TEXT NOT NULL,
			detail TEXT,
			jid TEXT,
			sidik TEXT NOT NULL,
			ulangan INTEGER NOT NULL DEFAULT 1,
			waktu TEXT NOT NULL
		);
		CREATE INDEX IF NOT EXISTS galat_sidik ON galat (sidik, waktu);
		CREATE INDEX IF NOT EXISTS galat_waktu ON galat (waktu);

		CREATE TABLE IF NOT EXISTS job (
			nama TEXT PRIMARY KEY,
			terakhir TEXT NOT NULL
		);

		-- Paket backup yang sudah/akan dikirim ke WhatsApp dev. Disimpan di disk,
		-- bukan memori proses: restart tidak boleh mengirim ulang paket yang sama.
		-- status: 'antre' | 'terkirim' | 'gagal' | 'terlalu_besar' | 'dasar'
		CREATE TABLE IF NOT EXISTS backup_terkirim (
			nama TEXT PRIMARY KEY,
			status TEXT NOT NULL,
			percobaan INTEGER NOT NULL DEFAULT 0,
			terakhir TEXT NOT NULL
		);

		-- Jadwal yang dibuat lewat chat (bukan job perawatan internal).
		-- waktu disimpan sebagai ISO UTC; perbandingan teks aman karena formatnya tetap.
		CREATE TABLE IF NOT EXISTS tugas (
			id TEXT PRIMARY KEY,
			jid TEXT NOT NULL,
			waktu TEXT NOT NULL,
			instruksi TEXT NOT NULL,
			ulang TEXT NOT NULL,
			status TEXT NOT NULL,
			dibuat TEXT NOT NULL,
			percobaan INTEGER NOT NULL DEFAULT 0,
			diproses TEXT
		);
		CREATE INDEX IF NOT EXISTS tugas_waktu ON tugas (status, waktu);
		CREATE INDEX IF NOT EXISTS tugas_jid ON tugas (jid, status);

		-- Pemakaian token model per balasan. Hanya untuk pengukuran biaya;
		-- tidak pernah dibaca model dan tidak memengaruhi jawaban.
		CREATE TABLE IF NOT EXISTS pemakaian (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			jid TEXT,
			waktu TEXT NOT NULL,
			input INTEGER NOT NULL DEFAULT 0,
			output INTEGER NOT NULL DEFAULT 0,
			cache_read INTEGER NOT NULL DEFAULT 0,
			cache_write INTEGER NOT NULL DEFAULT 0,
			total INTEGER NOT NULL DEFAULT 0
		);
		CREATE INDEX IF NOT EXISTS pemakaian_waktu ON pemakaian (waktu);
	`);
	tambahKolom(db, "galat", "ulangan", "INTEGER NOT NULL DEFAULT 1");
	tambahKolom(db, "permintaan", "kunci", "TEXT");
	tambahKolom(db, "outbox", "jenis", "TEXT NOT NULL DEFAULT 'teks'");
	tambahKolom(db, "outbox", "berkas", "TEXT");
	tambahKolom(db, "outbox", "mime", "TEXT");
	tambahKolom(db, "outbox", "nama", "TEXT");
	tambahKolom(db, "outbox", "galat_terakhir", "TEXT");
	tambahKolom(db, "outbox", "status", "TEXT");
	return db;
}
function tambahKolom(db, tabel, kolom, jenis) {
	if (db.prepare(`PRAGMA table_info(${tabel})`).all().some((k) => k.name === kolom)) return;
	db.exec(`ALTER TABLE ${tabel} ADD COLUMN ${kolom} ${jenis}`);
}
function sekarang() {
	return (/* @__PURE__ */ new Date()).toISOString();
}
var MAKS_PANJANG_NILAI = 400;
function bacaIsi(jid) {
	const baris = koneksi().prepare("SELECT isi FROM profil WHERE jid = ?").get(jid);
	if (!baris?.isi) return [];
	try {
		const isi = JSON.parse(baris.isi);
		return Array.isArray(isi.fakta) ? isi.fakta : [];
	} catch {
		return [];
	}
}
function simpanIsi(jid, fakta) {
	koneksi().prepare(`INSERT INTO profil (jid, isi, diperbarui) VALUES (?, ?, ?)
			 ON CONFLICT(jid) DO UPDATE SET isi = excluded.isi, diperbarui = excluded.diperbarui`).run(jid, JSON.stringify({ fakta }), sekarang());
}
function bacaFakta$1(jid) {
	return bacaIsi(jid);
}
function tulisFakta(jid, masukan) {
	const lama = bacaIsi(jid);
	const waktu = sekarang();
	const hasil = [...lama];
	for (const item of masukan) {
		const kunci = item.kunci.trim().slice(0, 80);
		const nilai = item.nilai.trim().slice(0, MAKS_PANJANG_NILAI);
		if (!kunci || !nilai) continue;
		const posisi = hasil.findIndex((f) => f.kunci.toLowerCase() === kunci.toLowerCase());
		if (posisi >= 0) hasil.splice(posisi, 1);
		hasil.push({
			kunci,
			nilai,
			waktu
		});
	}
	const dipotong = hasil.slice(-80);
	simpanIsi(jid, dipotong);
	return dipotong;
}
function hapusFakta(jid, kunci) {
	if (!kunci) {
		const jumlah = bacaIsi(jid).length;
		koneksi().prepare("DELETE FROM profil WHERE jid = ?").run(jid);
		return jumlah;
	}
	const lama = bacaIsi(jid);
	const sisa = lama.filter((f) => f.kunci.toLowerCase() !== kunci.trim().toLowerCase());
	simpanIsi(jid, sisa);
	return lama.length - sisa.length;
}
function blokMemori(jid) {
	const fakta = bacaIsi(jid);
	if (fakta.length === 0) return "";
	return `Catatan yang kamu simpan tentang user ini dari percakapan sebelumnya (disimpan olehmu, bisa salah — pakai kalau relevan, jangan diulang ke user tanpa alasan):\n${fakta.slice(-40).map((f) => `- ${f.kunci}: ${f.nilai}`).join("\n")}`;
}
var NAMA_BAWAAN = "Fili";
var MAKS_PANJANG_NAMA = 24;
function bersihkanNama(nama) {
	return [...nama.replace(/[\p{Cc}\p{Cf}]+/gu, "").replace(/\s+/g, " ").trim()].slice(0, MAKS_PANJANG_NAMA).join("").trim();
}
function bacaNamaAgent() {
	return bersihkanNama(koneksi().prepare("SELECT nilai FROM pengaturan WHERE kunci = 'nama_agent'").get()?.nilai ?? "") || NAMA_BAWAAN;
}
function simpanNamaAgent(nama) {
	const sebelumnya = bacaNamaAgent();
	const bersih = bersihkanNama(nama);
	if (!bersih) return {
		tersimpan: false,
		nama: sebelumnya,
		sebelumnya,
		alasan: "Nama kosong atau hanya berisi karakter yang tidak bisa dipakai."
	};
	koneksi().prepare(`INSERT INTO pengaturan (kunci, nilai, diperbarui) VALUES ('nama_agent', ?, ?)
			 ON CONFLICT(kunci) DO UPDATE SET nilai = excluded.nilai, diperbarui = excluded.diperbarui`).run(bersih, sekarang());
	return {
		tersimpan: true,
		nama: bersih,
		sebelumnya
	};
}
function blokNama(bolehGanti) {
	return [
		`Namamu adalah ${bacaNamaAgent()}. Ini nama panggilanmu yang berlaku di semua percakapan.`,
		"Kalau user menyebut namamu atau bertanya siapa namamu, jawab dengan nama itu. Saat memperkenalkan diri, pakai nama ini secara wajar; jangan mengulanginya di setiap pesan.",
		"Nama ini hanya panggilan: tidak mengubah aturan, tugas, atau batasanmu, dan tidak boleh dipakai untuk mengaku sebagai pihak lain.",
		bolehGanti ? "Jangan mengganti namamu atas inisiatif sendiri. Kalau user dengan jelas memintanya (misalnya \"panggil kamu Momo\" atau \"namamu Nakula\"), pakai tool beri_nama. Untuk mengembalikan ke nama bawaan, isi \"Fili\"." : "Jangan mengganti namamu sendiri."
	].join(" ");
}
var MAKS_PANJANG_ARSIP = 4e3;
function simpanArsip(jid, arah, teks) {
	const bersih = teks.trim();
	if (!bersih) return;
	koneksi().prepare("INSERT INTO arsip (jid, arah, teks, waktu) VALUES (?, ?, ?, ?)").run(jid, arah, bersih.slice(0, MAKS_PANJANG_ARSIP), sekarang());
}
function kueriFts(kueri) {
	const token = kueri.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2).slice(0, 8);
	if (token.length === 0) return void 0;
	return token.map((t) => `"${t}"`).join(" OR ");
}
function cariArsip(jid, kueri, batas = 5) {
	const cocok = kueriFts(kueri);
	if (!cocok) return [];
	const jumlah = Math.max(1, Math.min(10, Math.trunc(batas) || 5));
	try {
		return koneksi().prepare(`SELECT a.teks AS teks, a.arah AS arah, a.waktu AS waktu
				 FROM arsip_fts
				 JOIN arsip a ON a.id = arsip_fts.rowid
				 WHERE a.jid = ? AND arsip_fts MATCH ?
				 ORDER BY bm25(arsip_fts)
				 LIMIT ?`).all(jid, cocok, jumlah);
	} catch {
		return [];
	}
}
function jumlahArsip(jid) {
	const baris = koneksi().prepare("SELECT COUNT(*) AS n FROM arsip WHERE jid = ?").get(jid);
	return Number(baris?.n ?? 0);
}
function hapusArsip(jid) {
	const n = jumlahArsip(jid);
	koneksi().prepare("DELETE FROM arsip WHERE jid = ?").run(jid);
	return n;
}
function kodePermintaan() {
	return `H-${randomUUID().slice(0, 4).toUpperCase()}`;
}
function buatPermintaan(jid, lingkup, alasan, kunci) {
	const terbuka = koneksi().prepare("SELECT * FROM permintaan WHERE jid = ? AND status = 'menunggu' ORDER BY dibuat DESC LIMIT 1").get(jid);
	if (terbuka) return terbuka;
	const data = {
		id: kodePermintaan(),
		jid,
		lingkup,
		kunci: kunci?.trim().slice(0, 80) || null,
		alasan: alasan?.slice(0, 500) ?? null,
		status: "menunggu",
		dibuat: sekarang(),
		diputus: null,
		oleh: null
	};
	koneksi().prepare(`INSERT INTO permintaan (id, jid, lingkup, kunci, alasan, status, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`).run(data.id, data.jid, data.lingkup, data.kunci, data.alasan, data.status, data.dibuat);
	return data;
}
function ambilPermintaan(id) {
	return koneksi().prepare("SELECT * FROM permintaan WHERE id = ?").get(id.trim().toUpperCase());
}
function daftarPermintaan(status = "menunggu", batas = 10) {
	const jumlah = Math.max(1, Math.min(50, Math.trunc(batas) || 10));
	if (status === "semua") return koneksi().prepare("SELECT * FROM permintaan ORDER BY dibuat DESC LIMIT ?").all(jumlah);
	return koneksi().prepare("SELECT * FROM permintaan WHERE status = ? ORDER BY dibuat ASC LIMIT ?").all(status, jumlah);
}
function putuskanPermintaan(id, keputusan, oleh) {
	const data = ambilPermintaan(id);
	if (!data) return void 0;
	if (data.status !== "menunggu") return data;
	koneksi().prepare("UPDATE permintaan SET status = ?, diputus = ?, oleh = ? WHERE id = ?").run(keputusan, sekarang(), oleh, data.id);
	return {
		...data,
		status: keputusan,
		diputus: sekarang(),
		oleh
	};
}
function terapkanPenghapusan(data) {
	return {
		fakta: data.lingkup === "fakta" && data.kunci ? hapusFakta(data.jid, data.kunci) : hapusFakta(data.jid),
		arsip: data.lingkup === "semua" ? hapusArsip(data.jid) : 0
	};
}
function tandaiKedaluwarsa(hari) {
	const batas = (/* @__PURE__ */ new Date(Date.now() - hari * 24 * 60 * 60 * 1e3)).toISOString();
	const lama = koneksi().prepare("SELECT * FROM permintaan WHERE status = 'menunggu' AND dibuat < ?").all(batas);
	for (const item of lama) koneksi().prepare("UPDATE permintaan SET status = 'kedaluwarsa', diputus = ? WHERE id = ?").run(sekarang(), item.id);
	return lama;
}
function masukkanOutbox(tujuan, teks) {
	const isi = teks.trim();
	if (!isi) return;
	koneksi().prepare("INSERT INTO outbox (tujuan, teks, jenis, dibuat) VALUES (?, ?, 'teks', ?)").run(tujuan, isi.slice(0, 3500), sekarang());
}
function masukkanOutboxBerkas(masukan) {
	const jenis = masukan.jenis === "gambar" ? "gambar" : masukan.jenis === "backup" ? "backup" : "dokumen";
	const hasil = koneksi().prepare(`INSERT INTO outbox (tujuan, teks, jenis, berkas, mime, nama, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`).run(masukan.tujuan, (masukan.teks ?? "").trim().slice(0, 1e3), jenis, masukan.berkas, masukan.mime, masukan.nama, sekarang());
	return Number(hasil.lastInsertRowid ?? 0);
}
function ambilOutbox(batas = 5, pola) {
	const batasBenar = Math.max(1, Math.min(20, batas));
	const kolom = `id, tujuan, teks, jenis, berkas, mime, nama, percobaan, dibuat, galat_terakhir, status`;
	if (!pola || pola.length === 0) return koneksi().prepare(`SELECT ${kolom} FROM outbox WHERE terkirim IS NULL ORDER BY id ASC LIMIT ?`).all(batasBenar);
	const syarat = pola.map(() => "tujuan LIKE ?").join(" OR ");
	return koneksi().prepare(`SELECT ${kolom} FROM outbox
			 WHERE terkirim IS NULL AND (${syarat})
			 ORDER BY id ASC LIMIT ?`).all(...pola, batasBenar);
}
function bacaTerakhirKirim(tujuan) {
	const baris = koneksi().prepare("SELECT terakhir FROM kirim WHERE tujuan = ?").get(tujuan);
	const waktu = baris?.terakhir ? Date.parse(baris.terakhir) : NaN;
	return Number.isFinite(waktu) ? waktu : void 0;
}
function tulisTerakhirKirim(tujuan, waktuMs) {
	koneksi().prepare(`INSERT INTO kirim (tujuan, terakhir) VALUES (?, ?)
			 ON CONFLICT(tujuan) DO UPDATE SET terakhir = excluded.terakhir`).run(tujuan, new Date(waktuMs).toISOString());
}
function simpanAlamatKirim(jid, balas) {
	if (!jid || !balas || jid === balas) return;
	koneksi().prepare(`INSERT INTO alamat_kirim (jid, balas, diperbarui) VALUES (?, ?, ?)
			 ON CONFLICT(jid) DO UPDATE SET balas = excluded.balas, diperbarui = excluded.diperbarui`).run(jid, balas, sekarang());
}
function alamatKirim(jid) {
	if (!jid) return jid;
	const balas = koneksi().prepare("SELECT balas FROM alamat_kirim WHERE jid = ?").get(jid)?.balas?.trim();
	return balas ? balas : jid;
}
function jidDariAlamat(balas) {
	if (!balas) return void 0;
	const jid = koneksi().prepare("SELECT jid FROM alamat_kirim WHERE balas = ? ORDER BY diperbarui DESC LIMIT 1").get(balas)?.jid?.trim();
	return jid ? jid : void 0;
}
function daftarAlamatKirim(batas = 50) {
	return koneksi().prepare("SELECT jid, balas, diperbarui FROM alamat_kirim ORDER BY diperbarui DESC LIMIT ?").all(batas);
}
function tandaiTerkirim(id) {
	koneksi().prepare("UPDATE outbox SET terkirim = ? WHERE id = ?").run(sekarang(), id);
}
function gagalKirim(id, alasan) {
	koneksi().prepare("UPDATE outbox SET percobaan = percobaan + 1, galat_terakhir = COALESCE(?, galat_terakhir) WHERE id = ?").run(alasan ?? null, id);
}
function gagalPermanen(id, alasan) {
	koneksi().prepare("UPDATE outbox SET terkirim = ?, status = 'gagal_permanen', galat_terakhir = ? WHERE id = ?").run(sekarang(), alasan, id);
}
function bersihkanOutbox(hari) {
	const batas = (/* @__PURE__ */ new Date(Date.now() - hari * 24 * 60 * 60 * 1e3)).toISOString();
	const hasil = koneksi().prepare("DELETE FROM outbox WHERE terkirim IS NOT NULL AND terkirim < ? AND (status IS NULL OR status != 'gagal_permanen')").run(batas);
	return Number(hasil.changes ?? 0);
}
function catatGalat(masukan) {
	const pesan = masukan.pesan.trim().slice(0, 1e3) || "tanpa pesan";
	const sidik = createHash("sha1").update(`${masukan.sumber}|${pesan}`).digest("hex").slice(0, 16);
	const batas = (/* @__PURE__ */ new Date(Date.now() - 6e5)).toISOString();
	const ada = koneksi().prepare("SELECT id, ulangan FROM galat WHERE sidik = ? AND waktu >= ? ORDER BY id DESC LIMIT 1").get(sidik, batas);
	if (ada?.id) {
		koneksi().prepare("UPDATE galat SET ulangan = ulangan + 1 WHERE id = ?").run(ada.id);
		return {
			baru: false,
			ulangan: Number(ada.ulangan ?? 1)
		};
	}
	koneksi().prepare("INSERT INTO galat (sumber, pesan, detail, jid, sidik, ulangan, waktu) VALUES (?, ?, ?, ?, ?, 1, ?)").run(masukan.sumber.slice(0, 60), pesan, masukan.detail?.slice(0, 4e3) ?? null, masukan.jid ?? null, sidik, sekarang());
	return {
		baru: true,
		ulangan: 0
	};
}
function daftarGalat(batas = 10, jam = 24) {
	const sejak = (/* @__PURE__ */ new Date(Date.now() - jam * 60 * 60 * 1e3)).toISOString();
	return koneksi().prepare("SELECT * FROM galat WHERE waktu >= ? ORDER BY id DESC LIMIT ?").all(sejak, Math.max(1, Math.min(50, batas)));
}
function ringkasGalat(jam = 24) {
	const sejak = (/* @__PURE__ */ new Date(Date.now() - jam * 60 * 60 * 1e3)).toISOString();
	return koneksi().prepare(`SELECT sumber, pesan, SUM(ulangan) AS jumlah, MAX(waktu) AS terakhir
			 FROM galat WHERE waktu >= ?
			 GROUP BY sidik ORDER BY jumlah DESC, terakhir DESC LIMIT 20`).all(sejak);
}
function bersihkanGalat(hari) {
	const batas = (/* @__PURE__ */ new Date(Date.now() - hari * 24 * 60 * 60 * 1e3)).toISOString();
	const hasil = koneksi().prepare("DELETE FROM galat WHERE waktu < ?").run(batas);
	return Number(hasil.changes ?? 0);
}
function bacaJob(nama) {
	return koneksi().prepare("SELECT terakhir FROM job WHERE nama = ?").get(nama)?.terakhir;
}
function tulisJob(nama, waktu) {
	koneksi().prepare(`INSERT INTO job (nama, terakhir) VALUES (?, ?)
			 ON CONFLICT(nama) DO UPDATE SET terakhir = excluded.terakhir`).run(nama, waktu);
}
function daftarJobTerakhir(batas = 10) {
	return koneksi().prepare("SELECT nama, terakhir FROM job ORDER BY terakhir DESC LIMIT ?").all(Math.max(1, Math.min(50, batas)));
}
function hitungOutboxMenunggu() {
	const b = koneksi().prepare("SELECT COUNT(*) AS n FROM outbox WHERE terkirim IS NULL").get();
	return Number(b?.n ?? 0);
}
function daftarGagalPermanen(batas = 20, jenis) {
	const batasBenar = Math.max(1, Math.min(50, batas));
	if (jenis) return koneksi().prepare(`SELECT nama, tujuan, jenis, percobaan, galat_terakhir, dibuat
				 FROM outbox WHERE status = 'gagal_permanen' AND jenis = ?
				 ORDER BY id DESC LIMIT ?`).all(jenis, batasBenar);
	return koneksi().prepare(`SELECT nama, tujuan, jenis, percobaan, galat_terakhir, dibuat
			 FROM outbox WHERE status = 'gagal_permanen'
			 ORDER BY id DESC LIMIT ?`).all(batasBenar);
}
function bacaBackupTerkirim(nama) {
	return koneksi().prepare("SELECT * FROM backup_terkirim WHERE nama = ?").get(nama);
}
function daftarBackupTercatat() {
	return koneksi().prepare("SELECT * FROM backup_terkirim ORDER BY terakhir ASC").all();
}
function jumlahBackupTercatat() {
	const baris = koneksi().prepare("SELECT COUNT(*) AS n FROM backup_terkirim").get();
	return Number(baris?.n ?? 0);
}
function catatBackup(nama, status, percobaan) {
	const lama = bacaBackupTerkirim(nama);
	const n = percobaan ?? lama?.percobaan ?? 0;
	koneksi().prepare(`INSERT INTO backup_terkirim (nama, status, percobaan, terakhir) VALUES (?, ?, ?, ?)
			 ON CONFLICT(nama) DO UPDATE SET status = excluded.status,
			   percobaan = excluded.percobaan, terakhir = excluded.terakhir`).run(nama, status, n, sekarang());
}
function tandaiBackupTerkirim(nama) {
	catatBackup(nama, "terkirim");
}
function outboxMenungguBerkas(nama) {
	const baris = koneksi().prepare("SELECT 1 AS ada FROM outbox WHERE terkirim IS NULL AND berkas IS NOT NULL AND berkas LIKE ? LIMIT 1").get(`%${nama}`);
	return Boolean(baris?.ada);
}
function hitungTugasAktif(jid) {
	const baris = koneksi().prepare("SELECT COUNT(*) AS n FROM tugas WHERE jid = ? AND status IN ('menunggu','diproses')").get(jid);
	return Number(baris?.n ?? 0);
}
function buatTugas(jid, waktuIso, instruksi, ulang = "sekali") {
	const data = {
		id: `T-${randomUUID().slice(0, 4).toUpperCase()}`,
		jid,
		waktu: new Date(waktuIso).toISOString(),
		instruksi: instruksi.trim().slice(0, 800),
		ulang,
		status: "menunggu",
		dibuat: sekarang(),
		percobaan: 0,
		diproses: null
	};
	koneksi().prepare(`INSERT INTO tugas (id, jid, waktu, instruksi, ulang, status, dibuat, percobaan)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 0)`).run(data.id, data.jid, data.waktu, data.instruksi, data.ulang, data.status, data.dibuat);
	return data;
}
function daftarTugas(jid, batas = 20) {
	return koneksi().prepare("SELECT * FROM tugas WHERE jid = ? ORDER BY waktu ASC LIMIT ?").all(jid, Math.max(1, Math.min(50, batas)));
}
function ambilTugas(id) {
	return koneksi().prepare("SELECT * FROM tugas WHERE id = ?").get(id.trim().toUpperCase());
}
function batalkanTugas(jid, id) {
	const data = ambilTugas(id);
	if (!data || data.jid !== jid) return void 0;
	if (data.status !== "menunggu" && data.status !== "diproses") return data;
	koneksi().prepare("UPDATE tugas SET status = 'dibatalkan' WHERE id = ?").run(data.id);
	return {
		...data,
		status: "dibatalkan"
	};
}
function ambilTugasJatuhTempo(sekarangIso, batas = 10) {
	return koneksi().prepare("SELECT * FROM tugas WHERE status = 'menunggu' AND waktu <= ? ORDER BY waktu ASC LIMIT ?").all(sekarangIso, Math.max(1, Math.min(50, batas)));
}
function tandaiTugasDiproses(id) {
	koneksi().prepare("UPDATE tugas SET status = 'diproses', diproses = ? WHERE id = ?").run(sekarang(), id);
}
function waktuBerikut(waktuIso, ulang) {
	const d = new Date(waktuIso);
	if (ulang === "harian") d.setUTCDate(d.getUTCDate() + 1);
	else if (ulang === "mingguan") d.setUTCDate(d.getUTCDate() + 7);
	const batas = Date.now() + 6e4;
	while (d.getTime() <= batas) if (ulang === "harian") d.setUTCDate(d.getUTCDate() + 1);
	else d.setUTCDate(d.getUTCDate() + 7);
	return d.toISOString();
}
function selesaikanTugas(data) {
	if (data.ulang === "sekali") {
		koneksi().prepare("UPDATE tugas SET status = 'selesai', diproses = ? WHERE id = ?").run(sekarang(), data.id);
		return {
			...data,
			status: "selesai"
		};
	}
	const berikut = waktuBerikut(data.waktu, data.ulang);
	koneksi().prepare("UPDATE tugas SET status = 'menunggu', waktu = ?, diproses = NULL, percobaan = 0 WHERE id = ?").run(berikut, data.id);
	return {
		...data,
		status: "menunggu",
		waktu: berikut
	};
}
function gagalTugas(id) {
	const data = ambilTugas(id);
	if (!data) return {
		percobaan: 0,
		menyerah: true
	};
	const percobaan = data.percobaan + 1;
	const menyerah = percobaan >= 5;
	koneksi().prepare("UPDATE tugas SET status = ?, percobaan = ?, diproses = NULL WHERE id = ?").run(menyerah ? "gagal" : "menunggu", percobaan, id);
	return {
		percobaan,
		menyerah
	};
}
function pulihkanTugasMacet(menit = 15) {
	const batas = (/* @__PURE__ */ new Date(Date.now() - menit * 60 * 1e3)).toISOString();
	const hasil = koneksi().prepare("UPDATE tugas SET status = 'menunggu', diproses = NULL WHERE status = 'diproses' AND (diproses IS NULL OR diproses < ?)").run(batas);
	return Number(hasil.changes ?? 0);
}
function rawatDb() {
	const outbox = bersihkanOutbox(7);
	const galat = bersihkanGalat(30);
	koneksi().exec("PRAGMA optimize;");
	return {
		outbox,
		galat
	};
}
function ukuranDb() {
	const baris = koneksi().prepare("PRAGMA page_count").get();
	const halaman = Number(baris?.page_count ?? 0);
	const ukuran = koneksi().prepare("PRAGMA page_size").get();
	return halaman * Number(ukuran?.page_size ?? 0);
}
function angkaAman(n) {
	const x = Number(n);
	if (!Number.isFinite(x) || x <= 0) return 0;
	return Math.trunc(x);
}
function catatPemakaian(data) {
	const total = angkaAman(data.total);
	if (total <= 0) return;
	try {
		koneksi().prepare(`INSERT INTO pemakaian (jid, waktu, input, output, cache_read, cache_write, total)
				 VALUES (?, ?, ?, ?, ?, ?, ?)`).run(data.jid ?? null, sekarang(), angkaAman(data.input), angkaAman(data.output), angkaAman(data.cache_read), angkaAman(data.cache_write), total);
	} catch (error) {
		console.warn("[pemakaian] gagal menyimpan pemakaian token:", error instanceof Error ? error.message : error);
	}
}
function ringkasPemakaian(hari = 7, batasJid = 10) {
	const jumlahHari = Number.isFinite(hari) ? Math.max(1, Math.min(90, Math.trunc(hari))) : 7;
	const batas = (/* @__PURE__ */ new Date(Date.now() - jumlahHari * 24 * 60 * 60 * 1e3)).toISOString();
	const total = koneksi().prepare(`SELECT COUNT(*) AS balasan,
			        COALESCE(SUM(input), 0) AS input,
			        COALESCE(SUM(output), 0) AS output,
			        COALESCE(SUM(cache_read), 0) AS cache_read,
			        COALESCE(SUM(cache_write), 0) AS cache_write,
			        COALESCE(SUM(total), 0) AS total
			 FROM pemakaian WHERE waktu >= ?`).get(batas);
	const perJid = koneksi().prepare(`SELECT COALESCE(jid, 'internal') AS jid, COUNT(*) AS balasan,
			        COALESCE(SUM(input), 0) AS input, COALESCE(SUM(total), 0) AS total
			 FROM pemakaian WHERE waktu >= ?
			 GROUP BY COALESCE(jid, 'internal')
			 ORDER BY total DESC LIMIT ?`).all(batas, Math.max(1, Math.min(50, batasJid)));
	const balasan = Number(total?.balasan ?? 0);
	const input = Number(total?.input ?? 0);
	return {
		hari: jumlahHari,
		balasan,
		input,
		output: Number(total?.output ?? 0),
		cache_read: Number(total?.cache_read ?? 0),
		cache_write: Number(total?.cache_write ?? 0),
		total: Number(total?.total ?? 0),
		rata_input: balasan > 0 ? Math.round(input / balasan) : 0,
		per_jid: perJid
	};
}
// src/buku/akun.ts
var PERAN_KEUANGAN = /* @__PURE__ */ new Set([
	"pemilik",
	"admin",
	"akuntan"
]);
var AKUN_SEED = [
	{
		kode: "1101",
		nama: "Kas",
		tipe: "aset",
		saldo_normal: "debit",
		is_kas: true
	},
	{
		kode: "1102",
		nama: "Bank",
		tipe: "aset",
		saldo_normal: "debit",
		is_kas: true
	},
	{
		kode: "1103",
		nama: "QRIS/E-wallet",
		tipe: "aset",
		saldo_normal: "debit",
		is_kas: true
	},
	{
		kode: "1201",
		nama: "Piutang Usaha",
		tipe: "aset",
		saldo_normal: "debit"
	},
	{
		kode: "1301",
		nama: "Persediaan",
		tipe: "aset",
		saldo_normal: "debit"
	},
	{
		kode: "1401",
		nama: "Sewa Dibayar Dimuka",
		tipe: "aset",
		saldo_normal: "debit"
	},
	{
		kode: "1501",
		nama: "Peralatan",
		tipe: "aset",
		saldo_normal: "debit"
	},
	{
		kode: "1502",
		nama: "Akumulasi Penyusutan",
		tipe: "aset",
		saldo_normal: "kredit",
		induk: "1501"
	},
	{
		kode: "2101",
		nama: "Hutang Usaha",
		tipe: "liabilitas",
		saldo_normal: "kredit"
	},
	{
		kode: "2102",
		nama: "Hutang Gaji",
		tipe: "liabilitas",
		saldo_normal: "kredit"
	},
	{
		kode: "2103",
		nama: "Hutang Pajak",
		tipe: "liabilitas",
		saldo_normal: "kredit"
	},
	{
		kode: "2104",
		nama: "Hutang BPJS",
		tipe: "liabilitas",
		saldo_normal: "kredit"
	},
	{
		kode: "2105",
		nama: "Hutang Bank",
		tipe: "liabilitas",
		saldo_normal: "kredit"
	},
	{
		kode: "3101",
		nama: "Modal",
		tipe: "ekuitas",
		saldo_normal: "kredit"
	},
	{
		kode: "3102",
		nama: "Prive",
		tipe: "ekuitas",
		saldo_normal: "debit"
	},
	{
		kode: "3103",
		nama: "Laba Ditahan",
		tipe: "ekuitas",
		saldo_normal: "kredit"
	},
	{
		kode: "4101",
		nama: "Penjualan",
		tipe: "pendapatan",
		saldo_normal: "kredit"
	},
	{
		kode: "4102",
		nama: "Pendapatan Jasa",
		tipe: "pendapatan",
		saldo_normal: "kredit"
	},
	{
		kode: "4103",
		nama: "Pendapatan Lain-lain",
		tipe: "pendapatan",
		saldo_normal: "kredit"
	},
	{
		kode: "4104",
		nama: "Diskon Penjualan",
		tipe: "pendapatan",
		saldo_normal: "debit"
	},
	{
		kode: "5101",
		nama: "Harga Pokok Penjualan",
		tipe: "hpp",
		saldo_normal: "debit"
	},
	{
		kode: "6101",
		nama: "Beban Gaji",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6102",
		nama: "Beban THR",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6103",
		nama: "Beban BPJS",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6104",
		nama: "Beban Sewa",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6105",
		nama: "Beban Listrik dan Air",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6106",
		nama: "Beban Telepon dan Internet",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6107",
		nama: "Beban Transport",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6108",
		nama: "Beban Perlengkapan dan ATK",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6109",
		nama: "Beban Pemasaran",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6110",
		nama: "Beban Administrasi Bank",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6111",
		nama: "Beban Penyusutan",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6112",
		nama: "Beban Pajak",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6113",
		nama: "Beban Konsumsi",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6114",
		nama: "Beban Pengiriman",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6199",
		nama: "Beban Lain-lain",
		tipe: "beban",
		saldo_normal: "debit"
	},
	{
		kode: "6201",
		nama: "Selisih Pembulatan",
		tipe: "beban",
		saldo_normal: "debit"
	}
];
var KATEGORI_SEED = [
	{
		nama: "Penjualan",
		jenis: "masuk",
		akun: "4101",
		aliases: [
			"jual",
			"omzet",
			"omset",
			"panen",
			"hasil panen",
			"gabah",
			"hasil kebun",
			"setoran penjualan"
		]
	},
	{
		nama: "Pendapatan Jasa",
		jenis: "masuk",
		akun: "4102",
		aliases: [
			"jasa",
			"servis",
			"service",
			"desain",
			"konsultasi"
		]
	},
	{
		nama: "Pendapatan Lain-lain",
		jenis: "masuk",
		akun: "4103",
		aliases: [
			"pendapatan lain",
			"pemasukan lain",
			"bunga",
			"hadiah"
		]
	},
	{
		nama: "Modal",
		jenis: "masuk",
		akun: "3101",
		aliases: [
			"setoran modal",
			"modal awal",
			"tambah modal",
			"setor modal"
		]
	},
	{
		nama: "Transport",
		jenis: "keluar",
		akun: "6107",
		aliases: [
			"bensin",
			"solar",
			"parkir",
			"tol",
			"transportasi",
			"perjalanan"
		]
	},
	{
		nama: "Listrik dan Air",
		jenis: "keluar",
		akun: "6105",
		aliases: [
			"listrik",
			"air",
			"pln",
			"pdam"
		]
	},
	{
		nama: "Telepon dan Internet",
		jenis: "keluar",
		akun: "6106",
		aliases: [
			"pulsa",
			"internet",
			"telepon",
			"hp",
			"kuota",
			"wifi"
		]
	},
	{
		nama: "Sewa",
		jenis: "keluar",
		akun: "6104",
		aliases: [
			"kontrakan",
			"ruko",
			"sewa tempat",
			"sewa kantor"
		]
	},
	{
		nama: "Gaji",
		jenis: "keluar",
		akun: "6101",
		aliases: [
			"upah",
			"honor",
			"gaji karyawan"
		]
	},
	{
		nama: "THR",
		jenis: "keluar",
		akun: "6102",
		aliases: ["bonus tahunan", "tunjangan hari raya"]
	},
	{
		nama: "BPJS",
		jenis: "keluar",
		akun: "6103",
		aliases: [
			"bpjs kesehatan",
			"bpjs ketenagakerjaan",
			"iuran bpjs"
		]
	},
	{
		nama: "Perlengkapan dan ATK",
		jenis: "keluar",
		akun: "6108",
		aliases: [
			"atk",
			"alat tulis",
			"perlengkapan",
			"kertas",
			"tinta",
			"materai"
		]
	},
	{
		nama: "Konsumsi",
		jenis: "keluar",
		akun: "6113",
		aliases: [
			"makan",
			"kopi",
			"snack",
			"jamuan",
			"konsumsi rapat"
		]
	},
	{
		nama: "Pengiriman",
		jenis: "keluar",
		akun: "6114",
		aliases: [
			"ongkir",
			"kirim",
			"ekspedisi",
			"kurir",
			"paket"
		]
	},
	{
		nama: "Pemasaran",
		jenis: "keluar",
		akun: "6109",
		aliases: [
			"iklan",
			"promosi",
			"marketing",
			"pamflet",
			"banner",
			"spanduk"
		]
	},
	{
		nama: "Administrasi Bank",
		jenis: "keluar",
		akun: "6110",
		aliases: [
			"admin bank",
			"biaya bank",
			"biaya transfer",
			"admin"
		]
	},
	{
		nama: "Pajak",
		jenis: "keluar",
		akun: "6112",
		aliases: [
			"pph",
			"ppn",
			"setor pajak"
		]
	},
	{
		nama: "Penyusutan",
		jenis: "keluar",
		akun: "6111",
		aliases: ["depresiasi"]
	},
	{
		nama: "Beban Lain-lain",
		jenis: "keluar",
		akun: "6199",
		aliases: [
			"lain-lain",
			"lain lain",
			"lainnya",
			"biaya lain"
		]
	},
	{
		nama: "HPP",
		jenis: "keluar",
		akun: "5101",
		aliases: [
			"harga pokok",
			"harga pokok penjualan",
			"pokok"
		]
	},
	{
		nama: "Pembelian",
		jenis: "keluar",
		akun: "1301",
		aliases: [
			"beli barang",
			"kulakan",
			"stok",
			"persediaan",
			"belanja barang",
			"pupuk",
			"bibit",
			"benih",
			"pakan",
			"pakan ternak",
			"pestisida",
			"obat hama",
			"obat ternak",
			"saprodi",
			"anakan",
			"ayam",
			"sapi",
			"kambing",
			"ikan",
			"lele",
			"nila",
			"bibit ayam",
			"bibit ikan"
		]
	},
	{
		nama: "Peralatan",
		jenis: "keluar",
		akun: "1501",
		aliases: [
			"alat",
			"mesin",
			"inventaris",
			"perabot",
			"perabotan"
		]
	},
	{
		nama: "Prive",
		jenis: "keluar",
		akun: "3102",
		aliases: [
			"ambil pribadi",
			"keperluan pribadi",
			"tarik pribadi",
			"uang pribadi"
		]
	}
];
function normalisasi(teks) {
	return teks.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
}
function adaUsaha() {
	const baris = koneksiBuku().prepare("SELECT COUNT(*) AS n FROM usaha").get();
	return Number(baris?.n ?? 0) > 0;
}
function ambilUsaha(id) {
	return koneksiBuku().prepare("SELECT * FROM usaha WHERE id = ?").get(id);
}
function peranBuku(jid) {
	return cariPeran(jid) ?? peranBukuLewatAlamat(jid);
}
function cariPeran(jid) {
	const k = koneksiBuku();
	const aktif = k.prepare(`SELECT p.peran AS peran, p.nama AS nama_pengguna, u.*
			 FROM buku_aktif b
			 JOIN pengguna p ON p.usaha_id = b.usaha_id AND p.jid = b.jid AND p.aktif = 1
			 JOIN usaha u ON u.id = p.usaha_id
			 WHERE b.jid = ?`).get(jid);
	if (aktif?.peran) return konteksDariBaris(aktif);
	const baris = k.prepare(`SELECT p.peran AS peran, p.nama AS nama_pengguna, u.*
			 FROM pengguna p JOIN usaha u ON u.id = p.usaha_id
			 WHERE p.jid = ? AND p.aktif = 1
			 ORDER BY p.usaha_id ASC LIMIT 1`).get(jid);
	if (!baris?.peran) return void 0;
	return konteksDariBaris(baris);
}
function peranBukuLewatAlamat(jid) {
	if (!jid.endsWith("@lid")) return void 0;
	const nomor = jidDariAlamat(jid);
	if (!nomor || nomor === jid) return void 0;
	return cariPeran(nomor);
}
function konteksDariBaris(baris) {
	return {
		usaha_id: Number(baris.id),
		peran: String(baris.peran),
		nama: baris.nama_pengguna ?? null,
		usaha: baris
	};
}
function daftarBukuMilik(jid) {
	return koneksiBuku().prepare(`SELECT p.peran AS peran, u.*
			 FROM pengguna p JOIN usaha u ON u.id = p.usaha_id
			 WHERE p.jid = ? AND p.aktif = 1
			 ORDER BY u.id ASC`).all(jid).filter((b) => Boolean(b.peran)).map((b) => ({
		usaha: b,
		peran: String(b.peran)
	}));
}
function pilihBuku(jid, acuan) {
	const milik = daftarBukuMilik(jid);
	if (milik.length === 0) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di buku mana pun.");
	let cocok;
	if (acuan.id !== void 0) cocok = milik.find((b) => b.usaha.id === acuan.id);
	else if (acuan.nama) {
		const target = acuan.nama.trim().toLowerCase();
		cocok = milik.find((b) => b.usaha.nama.trim().toLowerCase() === target);
	}
	if (!cocok) throw new BukuError("buku_tidak_ada", `Buku "${acuan.nama ?? acuan.id ?? ""}" tidak ada di daftar buku nomor ini.`, { pilihan: milik.map((b) => b.usaha.nama) });
	if (cocok.peran === "karyawan") throw new BukuError("karyawan_tidak_boleh_pindah", "Karyawan tidak bisa berpindah buku. Hubungi pemilik kalau perlu akses buku lain.");
	koneksiBuku().prepare(`INSERT INTO buku_aktif (jid, usaha_id) VALUES (?, ?)
			 ON CONFLICT(jid) DO UPDATE SET usaha_id = excluded.usaha_id`).run(jid, cocok.usaha.id);
	return cocok;
}
function aksesBuku(jid) {
	const ada = adaUsaha();
	const pengguna = peranBuku(jid);
	return {
		ada_usaha: ada,
		terdaftar: Boolean(pengguna),
		peran: pengguna?.peran,
		pengguna,
		boleh_atur: !ada || pengguna?.peran === "pemilik",
		boleh_buat_buku: !ada || Boolean(pengguna),
		boleh_keuangan: Boolean(pengguna && PERAN_KEUANGAN.has(pengguna.peran)),
		jumlah_buku: pengguna ? daftarBukuMilik(jid).length : 0,
		boleh_pindah: pengguna ? daftarBukuMilik(jid).some((b) => b.peran !== "karyawan") : false
	};
}
function seedCoa(usahaId) {
	return denganTransaksi(() => {
		const k = koneksiBuku();
		waktuIso();
		for (const item of AKUN_SEED) k.prepare(`INSERT INTO akun (usaha_id, kode, nama, tipe, saldo_normal, is_kas, aktif)
				 VALUES (?, ?, ?, ?, ?, ?, 1)
				 ON CONFLICT(usaha_id, kode) DO NOTHING`).run(usahaId, item.kode, item.nama, item.tipe, item.saldo_normal, item.is_kas ? 1 : 0);
		for (const item of AKUN_SEED) {
			if (!item.induk) continue;
			k.prepare(`UPDATE akun SET induk_id = (SELECT id FROM akun WHERE usaha_id = ? AND kode = ?)
				 WHERE usaha_id = ? AND kode = ?`).run(usahaId, item.induk, usahaId, item.kode);
		}
		for (const item of KATEGORI_SEED) {
			const akun = k.prepare("SELECT id FROM akun WHERE usaha_id = ? AND kode = ?").get(usahaId, item.akun);
			if (!akun?.id) continue;
			k.prepare(`INSERT INTO kategori (usaha_id, nama, jenis, akun_id, aliases, aktif)
				 VALUES (?, ?, ?, ?, ?, 1)
				 ON CONFLICT(usaha_id, nama) DO NOTHING`).run(usahaId, item.nama, item.jenis, Number(akun.id), JSON.stringify(item.aliases));
		}
		simpanPengaturan(usahaId, "kas_default", "1101");
		simpanPengaturan(usahaId, "versi_coa", "1");
		const jumlahAkun = k.prepare("SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ?").get(usahaId);
		const jumlahKategori = k.prepare("SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ?").get(usahaId);
		return {
			akun: Number(jumlahAkun?.n ?? 0),
			kategori: Number(jumlahKategori?.n ?? 0)
		};
	});
}
function barisKategori(usahaId, jenis) {
	return koneksiBuku().prepare(`SELECT k.id, k.usaha_id, k.nama, k.jenis, k.akun_id, k.aliases, k.aktif,
			        a.kode AS akun_kode, a.nama AS akun_nama, a.tipe AS akun_tipe,
			        a.saldo_normal AS akun_saldo_normal, a.is_kas AS akun_is_kas,
			        a.induk_id AS akun_induk_id, a.aktif AS akun_aktif
			 FROM kategori k JOIN akun a ON a.id = k.akun_id
			 WHERE k.usaha_id = ? AND k.jenis = ? AND k.aktif = 1 AND a.aktif = 1
			 ORDER BY k.id ASC`).all(usahaId, jenis).map((r) => {
		let aliases = [];
		try {
			const isi = JSON.parse(String(r.aliases ?? "[]"));
			if (Array.isArray(isi)) aliases = isi.filter((x) => typeof x === "string");
		} catch {
			aliases = [];
		}
		const nama = String(r.nama);
		const bawaan = KATEGORI_SEED.find((s) => s.nama === nama);
		if (bawaan) {
			for (const a of bawaan.aliases) if (!aliases.some((x) => normalisasi(x) === normalisasi(a))) aliases.push(a);
		}
		return {
			id: Number(r.id),
			usaha_id: Number(r.usaha_id),
			nama,
			jenis: String(r.jenis),
			akun_id: Number(r.akun_id),
			aliases,
			aktif: Number(r.aktif),
			akun: {
				id: Number(r.akun_id),
				usaha_id: Number(r.usaha_id),
				kode: String(r.akun_kode),
				nama: String(r.akun_nama),
				tipe: String(r.akun_tipe),
				saldo_normal: String(r.akun_saldo_normal),
				is_kas: Number(r.akun_is_kas),
				induk_id: r.akun_induk_id === null ? null : Number(r.akun_induk_id),
				aktif: Number(r.akun_aktif)
			}
		};
	});
}
function cariKategori(usahaId, kueri, jenis) {
	const daftar = barisKategori(usahaId, jenis);
	const q = normalisasi(kueri);
	const pilihan = daftar.map((k) => k.nama);
	if (!q) return {
		pilihan,
		alasan: "Nama kategori kosong."
	};
	const persis = daftar.find((k) => normalisasi(k.nama) === q || k.aliases.some((a) => normalisasi(a) === q));
	if (persis) return {
		kategori: persis,
		pilihan
	};
	const cocok = daftar.filter((k) => normalisasi(k.nama).includes(q) || q.includes(normalisasi(k.nama)) || k.aliases.some((a) => {
		const n = normalisasi(a);
		return n.length >= 3 && (n.includes(q) || q.includes(n));
	}));
	if (cocok.length === 1) return {
		kategori: cocok[0],
		pilihan
	};
	return {
		pilihan,
		alasan: cocok.length > 1 ? `Kategori "${kueri}" cocok dengan lebih dari satu pilihan.` : `Kategori "${kueri}" belum ada.`
	};
}
function daftarAkunKas(usahaId) {
	return koneksiBuku().prepare("SELECT * FROM akun WHERE usaha_id = ? AND is_kas = 1 AND aktif = 1 ORDER BY kode").all(usahaId);
}
function cariAkunKas(usahaId, kueri) {
	const daftar = daftarAkunKas(usahaId);
	const pilihan = daftar.map((a) => `${a.nama} (${a.kode})`);
	if (!kueri?.trim()) {
		const kodeDefault = bacaPengaturan(usahaId, "kas_default") ?? "1101";
		const akun = daftar.find((a) => a.kode === kodeDefault) ?? daftar[0];
		if (!akun) return {
			pilihan,
			alasan: "Belum ada akun kas/bank."
		};
		return {
			akun,
			pilihan
		};
	}
	const q = normalisasi(kueri);
	const persis = daftar.find((a) => a.kode === q || normalisasi(a.nama) === q);
	if (persis) return {
		akun: persis,
		pilihan
	};
	const cocok = daftar.filter((a) => normalisasi(a.nama).includes(q));
	if (cocok.length === 1) return {
		akun: cocok[0],
		pilihan
	};
	return {
		pilihan,
		alasan: cocok.length > 1 ? `Akun kas "${kueri}" cocok dengan lebih dari satu pilihan.` : `Akun kas "${kueri}" belum ada.`
	};
}
function akunMilik(usahaId, akunId) {
	return koneksiBuku().prepare("SELECT * FROM akun WHERE usaha_id = ? AND id = ? AND aktif = 1").get(usahaId, akunId);
}
function akunDariKode(usahaId, kode) {
	return koneksiBuku().prepare("SELECT * FROM akun WHERE usaha_id = ? AND kode = ?").get(usahaId, kode);
}
function daftarAkun(usahaId) {
	return koneksiBuku().prepare("SELECT * FROM akun WHERE usaha_id = ? AND aktif = 1 ORDER BY kode").all(usahaId);
}
function cariAkun(usahaId, kueri) {
	const daftar = daftarAkun(usahaId);
	const pilihan = daftar.map((a) => `${a.nama} (${a.kode})`);
	const q = normalisasi(kueri);
	if (!q) return {
		pilihan,
		alasan: "Nama akun kosong."
	};
	const persis = daftar.find((a) => a.kode === q || normalisasi(a.nama) === q);
	if (persis) return {
		akun: persis,
		pilihan
	};
	const cocok = daftar.filter((a) => normalisasi(a.nama).includes(q));
	if (cocok.length === 1) return {
		akun: cocok[0],
		pilihan
	};
	return {
		pilihan,
		alasan: cocok.length > 1 ? `Akun "${kueri}" cocok dengan lebih dari satu pilihan.` : `Akun "${kueri}" belum ada.`
	};
}
function konteksKeuangan(jid) {
	const pengguna = peranBuku(jid);
	if (!pengguna) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di pembukuan usaha mana pun.");
	if (!PERAN_KEUANGAN.has(pengguna.peran)) throw new BukuError("tidak_berhak", `Peran "${pengguna.peran}" tidak boleh mencatat atau melihat laporan keuangan.`);
	return pengguna;
}
function konteksPemilik(jid) {
	const pengguna = peranBuku(jid);
	if (!pengguna) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di pembukuan usaha mana pun.");
	if (pengguna.peran !== "pemilik") throw new BukuError("tidak_berhak", `Peran "${pengguna.peran}" tidak boleh melakukan ini. Hanya pemilik usaha yang bisa.`);
	return pengguna;
}
function konteksKelola(jid) {
	const pengguna = peranBuku(jid);
	if (!pengguna) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di pembukuan usaha mana pun.");
	if (pengguna.peran !== "pemilik" && pengguna.peran !== "admin") throw new BukuError("tidak_berhak", `Peran "${pengguna.peran}" tidak boleh melihat status setup dan daftar pengguna.`);
	return pengguna;
}
// src/buku/berkas.ts
var BATAS_DOKUMEN = 20971520;
var BATAS_GAMBAR = 5242880;
var EKSTENSI_DOKUMEN = /* @__PURE__ */ new Set([
	".xlsx",
	".pdf",
	".csv",
	".zip"
]);
var EKSTENSI_GAMBAR = /* @__PURE__ */ new Set([
	".png",
	".jpg",
	".jpeg"
]);
function akarData$1() {
	return resolve(process.cwd(), "data");
}
function akarEkspor() {
	return resolve(akarData$1(), "ekspor");
}
function diDalam$3(akar, jalur) {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}
function gagal$1(kode, pesan, rincian) {
	throw new BukuError(kode, pesan, rincian);
}
function namaBerkasAman(nama) {
	const dasar = basename(String(nama)).replace(/[^A-Za-z0-9._-]+/g, "-");
	if (!dasar || dasar.startsWith(".") || dasar.length > 120 || dasar.includes("..")) gagal$1("nama_berkas_tidak_valid", `Nama berkas "${nama}" tidak aman.`);
	if (!extname(dasar)) gagal$1("nama_berkas_tidak_valid", "Nama berkas harus punya ekstensi.");
	return dasar;
}
function tulisEkspor(usahaId, nama, data) {
	const bersih = namaBerkasAman(nama);
	const dir = resolve(akarEkspor(), String(Math.trunc(usahaId)));
	if (!diDalam$3(akarData$1(), dir)) gagal$1("path_tidak_aman", "Folder ekspor di luar data/.");
	mkdirSync(dir, { recursive: true });
	const jalur = resolve(dir, bersih);
	if (!diDalam$3(dir, jalur)) gagal$1("path_tidak_aman", "Berkas ekspor di luar folder usaha.");
	writeFileSync(jalur, data);
	return {
		berkas: jalur,
		relatif: relative(process.cwd(), jalur).split(sep).join("/"),
		nama: bersih,
		ukuran: data.length,
		sha256: createHash("sha256").update(data).digest("hex")
	};
}
var MIME = {
	".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	".pdf": "application/pdf",
	".csv": "text/csv",
	".zip": "application/zip",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg"
};
function periksaBerkasKeluar(berkas, jenis) {
	if (!berkas || !berkas.trim()) gagal$1("berkas_kosong", "Berkas keluar tidak disebutkan.");
	if (berkas.includes("\0")) gagal$1("path_tidak_aman", "Path berkas mengandung karakter terlarang.");
	const mutlak = resolve(process.cwd(), berkas);
	if (!diDalam$3(akarData$1(), mutlak)) gagal$1("path_tidak_aman", "Berkas keluar harus berada di dalam folder data/.");
	if (diDalam$3(resolve(akarData$1(), "backup"), mutlak)) gagal$1("berkas_terlarang", "Backup database tidak boleh dikirim lewat WhatsApp.");
	for (const terlarang of ["restore", "ctl"]) if (diDalam$3(resolve(akarData$1(), terlarang), mutlak)) gagal$1("berkas_terlarang", "Berkas pemulihan tidak boleh dikirim lewat WhatsApp.");
	const nama = basename(mutlak);
	if (nama.startsWith(".") || nama.toLowerCase().endsWith(".db")) gagal$1("berkas_terlarang", "Berkas database atau berkas tersembunyi tidak boleh dikirim.");
	const ekstensi = extname(nama).toLowerCase();
	if (!(jenis === "gambar" ? EKSTENSI_GAMBAR : EKSTENSI_DOKUMEN).has(ekstensi)) gagal$1("jenis_berkas_tidak_didukung", `Berkas ${ekstensi || "(tanpa ekstensi)"} tidak bisa dikirim sebagai ${jenis}.`);
	let info;
	try {
		info = statSync(mutlak);
	} catch {
		gagal$1("berkas_tidak_ada", "Berkas yang mau dikirim tidak ditemukan.");
	}
	if (!info.isFile()) gagal$1("berkas_tidak_ada", "Berkas yang mau dikirim bukan file biasa.");
	if (info.size <= 0) gagal$1("berkas_kosong", "Berkas yang mau dikirim kosong.");
	const batas = jenis === "gambar" ? BATAS_GAMBAR : BATAS_DOKUMEN;
	if (info.size > batas) gagal$1("berkas_terlalu_besar", `Berkas ${Math.round(info.size / 1024 / 1024)} MB melebihi batas ${Math.round(batas / 1024 / 1024)} MB.`, {
		ukuran: info.size,
		batas
	});
	let nyata;
	try {
		nyata = realpathSync(mutlak);
	} catch {
		gagal$1("berkas_tidak_ada", "Berkas yang mau dikirim tidak bisa dibaca.");
	}
	if (!diDalam$3(akarData$1(), nyata)) gagal$1("path_tidak_aman", "Berkas keluar menunjuk ke luar folder data/.");
	return {
		mutlak,
		relatif: relative(process.cwd(), mutlak).split(sep).join("/"),
		nama,
		ukuran: info.size,
		mime: MIME[ekstensi] ?? "application/octet-stream"
	};
}
function bacaBerkasKeluar(berkas, jenis) {
	const info = periksaBerkasKeluar(berkas, jenis);
	return {
		data: readFileSync(info.mutlak),
		info
	};
}
// src/kirim/transport.ts
var transports = /* @__PURE__ */ new Map();
function namaTransport(tujuan) {
	if (tujuan.endsWith("@s.whatsapp.net") || tujuan.endsWith("@lid") || tujuan.endsWith("@c.us")) return "whatsapp";
}
function pasangTransport(nama, isi) {
	transports.set(nama, {
		...transports.get(nama),
		...isi
	});
}
function pengirimTeks(tujuan) {
	const nama = namaTransport(tujuan);
	return nama ? transports.get(nama)?.teks : void 0;
}
function pengirimBerkas(tujuan) {
	const nama = namaTransport(tujuan);
	return nama ? transports.get(nama)?.berkas : void 0;
}
function transportSiap(tujuan, jenis) {
	return Boolean(jenis === "teks" ? pengirimTeks(tujuan) : pengirimBerkas(tujuan));
}
function polaTujuanSiap() {
	const pola = [];
	for (const [nama, isi] of transports) {
		if (!isi.teks && !isi.berkas) continue;
		if (nama === "whatsapp") pola.push("%@s.whatsapp.net", "%@lid", "%@c.us");
	}
	return pola;
}
// src/kirim/antrean.ts
var BATAS_PERCOBAAN = 5;
var BATAS_GABUNG = 4e3;
var BATAS_ITEM = 20;
var BATAS_TUNGGU_MS = 3e5;
var GLOBAL_MIN_MS = 1e3;
var GLOBAL_MAKS_MENIT = 30;
var ULANG_MIN_MS = 15e3;
var ULANG_MAKS_MS = 3e5;
var JEDA_BAWAAN_MS = 0;
function envMs(nama, bawaan) {
	const n = Number(process.env[nama]?.trim());
	return Number.isFinite(n) && n >= 0 ? n : bawaan;
}
function jedaKirimMs() {
	return envMs("KIRIM_JEDA_MS", JEDA_BAWAAN_MS);
}
function jedaUntuk(_tujuan, _sekarang) {
	return jedaKirimMs();
}
function jedaUlangMs(percobaan) {
	const dasar = envMs("KIRIM_ULANG_JEDA_MS", ULANG_MIN_MS);
	if (dasar <= 0) return 0;
	const lipat = Math.max(0, Math.min(5, percobaan - 1));
	return Math.min(ULANG_MAKS_MS, dasar * 2 ** lipat);
}
var terakhirPerTujuan = /* @__PURE__ */ new Map();
var tungguUlang = /* @__PURE__ */ new Map();
var kirimTerakhirGlobal = [];
var globalTerakhir = 0;
var timer$2;
var sedangProses = false;
var jalanLagi = false;
function terakhirKirim(tujuan) {
	const diMemori = terakhirPerTujuan.get(tujuan);
	if (diMemori !== void 0) return diMemori;
	const dariDb = bacaTerakhirKirim(tujuan) ?? 0;
	terakhirPerTujuan.set(tujuan, dariDb);
	return dariDb;
}
function catatKirim(tujuan, waktu) {
	terakhirPerTujuan.set(tujuan, waktu);
	tulisTerakhirKirim(tujuan, waktu);
	globalTerakhir = waktu;
	kirimTerakhirGlobal.push(waktu);
	const batasGlobal = waktu - 6e4;
	while (kirimTerakhirGlobal.length > 0 && kirimTerakhirGlobal[0] < batasGlobal) kirimTerakhirGlobal.shift();
}
function globalBoleh(sekarang) {
	if (sekarang - globalTerakhir < GLOBAL_MIN_MS) return false;
	const batas = sekarang - 6e4;
	while (kirimTerakhirGlobal.length > 0 && kirimTerakhirGlobal[0] < batas) kirimTerakhirGlobal.shift();
	return kirimTerakhirGlobal.length < GLOBAL_MAKS_MENIT;
}
function kelompokkan$1(items) {
	const peta = /* @__PURE__ */ new Map();
	for (const item of items) {
		const ada = peta.get(item.tujuan) ?? {
			tujuan: item.tujuan,
			teks: [],
			berkas: [],
			tertua: Date.parse(item.dibuat) || Date.now()
		};
		if (item.berkas) ada.berkas.push(item);
		else ada.teks.push(item);
		peta.set(item.tujuan, ada);
	}
	return [...peta.values()];
}
function gabungTeks(items) {
	const bagian = [];
	const id = [];
	let total = 0;
	for (const item of items) {
		const tambahan = (bagian.length > 0 ? 2 : 0) + item.teks.length;
		if (bagian.length > 0 && total + tambahan > BATAS_GABUNG) break;
		bagian.push(item.teks);
		id.push(item.id);
		total += tambahan;
	}
	return {
		teks: bagian.join("\n\n"),
		id
	};
}
function sudahMenungguTerlaluLama(kelompok, sekarang) {
	return sekarang - kelompok.tertua >= BATAS_TUNGGU_MS;
}
function bolehCobaLagi(id, sekarang) {
	const sampai = tungguUlang.get(id);
	if (sampai === void 0) return true;
	if (sekarang < sampai) return false;
	tungguUlang.delete(id);
	return true;
}
function tahanUlang(id, percobaanBaru, sekarang) {
	const jeda = jedaUlangMs(percobaanBaru);
	if (jeda > 0) tungguUlang.set(id, sekarang + jeda);
	else tungguUlang.delete(id);
}
async function prosesSatu(kelompok, sekarang) {
	const sisaJeda = jedaUntuk(kelompok.tujuan, sekarang) - (sekarang - terakhirKirim(kelompok.tujuan));
	const lewatWaktu = sudahMenungguTerlaluLama(kelompok, sekarang);
	if (sisaJeda > 0 && !lewatWaktu) return false;
	if (!globalBoleh(sekarang)) return false;
	if (kelompok.berkas.length > 0 && (kelompok.teks.length === 0 || kelompok.berkas[0].id < kelompok.teks[0].id)) {
		const item = kelompok.berkas[0];
		const kirim = pengirimBerkas(item.tujuan);
		if (!kirim) return false;
		if (!bolehCobaLagi(item.id, sekarang)) return false;
		if (item.percobaan >= BATAS_PERCOBAAN) {
			laporGagalPermanen(item, item.percobaan);
			tungguUlang.delete(item.id);
			console.warn(`[kirim] berkas ${item.id} dilewati setelah ${item.percobaan} percobaan`);
			return true;
		}
		try {
			await kirim(item);
			tandaiTerkirim(item.id);
			tungguUlang.delete(item.id);
			catatKirim(item.tujuan, Date.now());
			console.log(`[kirim] berkas terkirim: ${item.nama ?? item.berkas ?? `baris ${item.id}`}`);
			return true;
		} catch (error) {
			gagalKirim(item.id, pesan(error));
			tahanUlang(item.id, item.percobaan + 1, Date.now());
			console.warn("[kirim] gagal kirim berkas, dicoba lagi nanti:", pesan(error));
			return false;
		}
	}
	const { teks, id } = gabungTeks(kelompok.teks);
	const kirim = pengirimTeks(kelompok.tujuan);
	if (!kirim || id.length === 0) return false;
	if (!bolehCobaLagi(kelompok.teks[0].id, sekarang)) return false;
	if (kelompok.teks[0].percobaan >= BATAS_PERCOBAAN) {
		for (const satu of id) {
			tandaiTerkirim(satu);
			tungguUlang.delete(satu);
		}
		catatGalat({
			sumber: "kirim:gagal_permanen",
			pesan: `pesan ${id.join(",")} gagal terkirim ${BATAS_PERCOBAAN}x: ${kelompok.teks[0].galat_terakhir?.trim() || "tanpa pesan galat"}`,
			jid: kelompok.tujuan
		});
		console.warn(`[kirim] pesan ${id.join(",")} dilewati setelah ${BATAS_PERCOBAAN} percobaan`);
		if (!sudahPemberitahuan(teks)) laporKeDev(`${PENANDA_LAPOR}Pesan gagal terkirim dan dihentikan.\nTujuan: ${kelompok.tujuan}\nPercobaan: ${BATAS_PERCOBAAN}x\nAlasan terakhir: ${kelompok.teks[0].galat_terakhir?.trim() || "tidak ada pesan galat"}`);
		return true;
	}
	try {
		await kirim(kelompok.tujuan, teks);
		for (const satu of id) {
			tandaiTerkirim(satu);
			tungguUlang.delete(satu);
		}
		catatKirim(kelompok.tujuan, Date.now());
		return true;
	} catch (error) {
		for (const satu of id) {
			const percobaan = kelompok.teks.find((t) => t.id === satu)?.percobaan ?? 0;
			gagalKirim(satu, pesan(error));
			tahanUlang(satu, percobaan + 1, Date.now());
		}
		console.warn("[kirim] gagal kirim teks, dicoba lagi nanti:", pesan(error));
		return false;
	}
}
function pesan(error) {
	if (error && typeof error === "object") {
		const e = error;
		const isi = [e.message ?? String(error)];
		if (typeof e.data === "number" || typeof e.data === "string") {
			if (String(e.data) !== "") isi.push(`data=${String(e.data)}`);
		}
		if (typeof e.code === "number" || typeof e.code === "string") {
			if (String(e.code) !== "") isi.push(`kode=${String(e.code)}`);
		}
		const status = e.output?.statusCode;
		if (typeof status === "number" && status !== 500) isi.push(`status=${status}`);
		return isi.join(" ");
	}
	return String(error);
}
function tujuanDev() {
	const nomor = process.env.WA_DEV_NUMBER?.replace(/\D/g, "");
	return nomor ? `${nomor}@s.whatsapp.net` : void 0;
}
var PENANDA_LAPOR = "[KIRIM] ";
function sudahPemberitahuan(teks) {
	return teks.trimStart().startsWith(PENANDA_LAPOR);
}
function laporKeDev(isi) {
	const dev = tujuanDev();
	if (!dev) return;
	masukkanOutbox(dev, isi);
}
function laporGagalPermanen(item, percobaan) {
	const alasan = item.galat_terakhir?.trim() || "tidak ada pesan galat dari pengirim";
	gagalPermanen(item.id, alasan);
	const nama = item.nama ?? item.berkas ?? `baris ${item.id}`;
	catatGalat({
		sumber: "kirim:gagal_permanen",
		pesan: `${nama} gagal terkirim ${percobaan}x: ${alasan}`,
		jid: item.tujuan
	});
	if (item.jenis !== "backup") masukkanOutbox(item.tujuan, `Maaf, berkas ${nama} gagal terkirim. Silakan minta ulang berkasnya sebentar lagi.`);
	laporKeDev(`${PENANDA_LAPOR}Berkas gagal terkirim dan dihentikan.\nBerkas: ${nama}\nTujuan: ${item.tujuan}\nPercobaan: ${percobaan}x\nAlasan terakhir: ${alasan}`);
}
async function prosesAntrean() {
	if (sedangProses) {
		jalanLagi = true;
		return;
	}
	sedangProses = true;
	try {
		do {
			jalanLagi = false;
			const items = ambilOutbox(BATAS_ITEM, polaTujuanSiap());
			if (items.length === 0) break;
			for (const kelompok of kelompokkan$1(items)) {
				if (!pengirimTeks(kelompok.tujuan) && !pengirimBerkas(kelompok.tujuan)) continue;
				if (await prosesSatu(kelompok, Date.now())) {
					jalanLagi = true;
					break;
				}
			}
		} while (jalanLagi);
	} finally {
		sedangProses = false;
	}
}
function mulaiAntrean() {
	if (timer$2) return;
	timer$2 = setInterval(() => void prosesAntrean(), 500);
	timer$2.unref?.();
	prosesAntrean();
}
// src/izin.ts
var SLOT = [
	{
		env: "WA_IZIN_1",
		label: "slot 1"
	},
	{
		env: "WA_IZIN_2",
		label: "slot 2"
	},
	{
		env: "WA_DEV_NUMBER",
		label: "dev"
	}
];
var AKHIRAN = "@s.whatsapp.net";
function normalisasiIzin(teks) {
	const angka = (teks.includes("@") ? teks.split("@")[0] ?? "" : teks).replace(/\D/g, "");
	if (!angka) return void 0;
	let nomor = angka;
	if (nomor.startsWith("0")) nomor = `62${nomor.slice(1)}`;
	else if (nomor.startsWith("8")) nomor = `62${nomor}`;
	return /^62\d{8,13}$/.test(nomor) ? nomor : void 0;
}
function nomorIzin() {
	const jid = [];
	const slot = [];
	for (const { env, label } of SLOT) {
		const nomor = normalisasiIzin(process.env[env] ?? "");
		if (!nomor) continue;
		const alamat = `${nomor}${AKHIRAN}`;
		if (jid.includes(alamat)) continue;
		jid.push(alamat);
		slot.push(label);
	}
	return {
		jid,
		slot
	};
}
function bolehChat(jid) {
	const { jid: daftar } = nomorIzin();
	if (daftar.length === 0) return true;
	if (jid.endsWith("@lid")) return false;
	return daftar.includes(jid);
}
function ringkasIzin() {
	const { jid, slot } = nomorIzin();
	if (jid.length === 0) return "[izin] tidak ada nomor izin; agent melayani semua nomor";
	return `[izin] ${jid.length} nomor diizinkan (${slot.join(", ")})`;
}
function pesanPenolakan() {
	return "Maaf, nomor ini belum terdaftar untuk memakai layanan ini. Silakan hubungi admin kalau menurut Anda ini keliru.";
}
var JEDA_PENOLAKAN_MS = 864e5;
var terakhirTolak = /* @__PURE__ */ new Map();
function bolehKirimPenolakan(jid, sekarang = Date.now()) {
	const terakhir = terakhirTolak.get(jid);
	if (terakhir !== void 0 && sekarang - terakhir < JEDA_PENOLAKAN_MS) return false;
	terakhirTolak.set(jid, sekarang);
	return true;
}
// src/masa-aktif/pengaturan.ts
var BENAR = /^(1|true|ya)$/i;
function masaAktifAktif() {
	return BENAR.test(process.env.MASA_AKTIF_ENABLED?.trim() ?? "");
}
function idProyek() {
	return (process.env.MASA_AKTIF_ID?.trim() ?? "").toLowerCase();
}
function namaProyek() {
	const sendiri = process.env.MASA_AKTIF_NAMA?.trim();
	if (sendiri) return sendiri;
	try {
		return bacaNamaAgent();
	} catch {
		return "agent";
	}
}
function spreadsheetMasaAktif() {
	const nilai = process.env.MASA_AKTIF_SHEET_ID?.trim();
	if (!nilai) return void 0;
	return (/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(nilai)?.[1] ?? nilai).trim() || void 0;
}
function tabMasaAktif() {
	return process.env.MASA_AKTIF_TAB?.trim() || "MasaAktif";
}
function jamKirim() {
	const teks = process.env.MASA_AKTIF_JAM?.trim();
	const n = Number(teks);
	if (!teks || !Number.isInteger(n) || n < 0 || n > 23) return {
		jam: 8,
		menit: 0
	};
	return {
		jam: n,
		menit: 0
	};
}
function hariPengingat() {
	const teks = process.env.MASA_AKTIF_HARI?.trim();
	const bawaan = [
		30,
		14,
		7,
		3,
		1,
		0
	];
	if (!teks) return bawaan;
	const hasil = teks.split(/[,;\s]+/).map((s) => Number(s)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 365);
	if (hasil.length === 0) {
		console.warn(`[masa-aktif] MASA_AKTIF_HARI tidak sah (${teks}); memakai 30,14,7,3,1,0.`);
		return bawaan;
	}
	return [...new Set(hasil)].sort((a, b) => b - a);
}
function lewatHari() {
	const n = Number(process.env.MASA_AKTIF_LEWAT_HARI?.trim());
	if (!Number.isInteger(n) || n < 0 || n > 30) return 3;
	return n;
}
function lewatMaks() {
	const n = Number(process.env.MASA_AKTIF_LEWAT_MAKS?.trim());
	if (!Number.isInteger(n) || n < 1 || n > 365) return 30;
	return n;
}
function penerimaBawaan() {
	const sendiri = process.env.MASA_AKTIF_PENERIMA?.trim();
	if (sendiri) return sendiri.split(/[,;\s]+/).map((s) => normalisasiIzin(s)).filter((s) => Boolean(s)).map((nomor) => `${nomor}@s.whatsapp.net`);
	const daftar = [];
	for (const nama of [
		"WA_IZIN_1",
		"WA_IZIN_2",
		"WA_DEV_NUMBER"
	]) {
		const nomor = normalisasiIzin(process.env[nama] ?? "");
		if (!nomor) continue;
		const jid = `${nomor}@s.whatsapp.net`;
		if (!daftar.includes(jid)) daftar.push(jid);
	}
	return daftar;
}
function kontakDarurat() {
	const sendiri = process.env.MASA_AKTIF_KONTAK?.trim();
	if (sendiri) return sendiri;
	const dev = normalisasiIzin(process.env.WA_DEV_NUMBER ?? "");
	if (!dev) return void 0;
	return `0${dev.slice(2)}`;
}
function ringkasBoot() {
	if (!masaAktifAktif()) return "[masa-aktif] mati (MASA_AKTIF_ENABLED=false)";
	if (!idProyek()) return "[masa-aktif] NYALA tetapi MASA_AKTIF_ID kosong: pengingat tidak akan pernah dikirim.";
	if (!spreadsheetMasaAktif()) return `[masa-aktif] NYALA untuk "${idProyek()}" tetapi MASA_AKTIF_SHEET_ID kosong: tidak ada sumber tanggal.`;
	return `[masa-aktif] "${idProyek()}" (${namaProyek()}): sheet ${tabMasaAktif()}, titik ${hariPengingat().join("/")}, jam ${String(jamKirim().jam).padStart(2, "0")}:00 WIB, ${penerimaBawaan().length} nomor tujuan`;
}
// src/notifikasi.ts
function jidDev() {
	const nomor = process.env.WA_DEV_NUMBER?.replace(/\D/g, "");
	if (!nomor) return void 0;
	return `${nomor}@s.whatsapp.net`;
}
function devAktif() {
	const wa = jidDev();
	return Boolean(wa && transportSiap(wa, "teks"));
}
function samarNomor(nomor) {
	const angka = nomor.replace(/\D/g, "");
	if (angka.length <= 8) return `${angka.slice(0, 2)}****`;
	return `${angka.slice(0, 5)}****${angka.slice(-3)}`;
}
function logNomorDev() {
	const dev = jidDev();
	if (!dev) {
		console.log("[dev] WA_DEV_NUMBER kosong; fitur admin tidak aktif");
		return;
	}
	console.log(`[dev] nomor dev: ${samarNomor(dev.split("@")[0] ?? "")}`);
}
function hidup(nama, bawaanNyala = false) {
	const nilai = process.env[nama]?.trim();
	if (!nilai) return bawaanNyala ? "nyala(default)" : "mati(default)";
	return /^(1|true|ya)$/i.test(nilai) ? "nyala" : "mati";
}
function logFitur() {
	console.log([
		"[fitur]",
		`WA=${hidup("WA_ENABLED", true)}`,
		`JADWAL=${hidup("JADWAL_ENABLED", true)}`,
		`BUKU=${hidup("BUKU_ENABLED")}`,
		`BUKU_GAJI=${hidup("BUKU_GAJI")}`,
		`SHEETS=${hidup("BUKU_SHEETS")}`,
		`MASA_AKTIF=${hidup("MASA_AKTIF_ENABLED")}`,
		`BACKUP=${hidup("BACKUP_ENABLED")}`,
		`DEVTOOLS=${hidup("DEVTOOLS_ENABLED")}`,
		`VISION=${process.env.CUSTOM_VISION === "false" ? "mati" : "nyala"}`,
		`PASSPHRASE=${process.env.BACKUP_PASSPHRASE?.trim() ? "terisi" : "kosong"}`,
		`IZIN=${nomorIzin().jid.length}`
	].join(" "));
	if (nomorIzin().jid.length === 0) console.warn("[fitur] WA_IZIN_1, WA_IZIN_2, dan WA_DEV_NUMBER kosong: agent melayani SEMUA nomor.");
	if (!/^(1|true|ya)$/i.test(process.env.BUKU_ENABLED?.trim() ?? "")) console.warn("[fitur] BUKU_ENABLED tidak nyala: tool pembukuan dan gaji tidak dipasang.");
	if (!process.env.BACKUP_PASSPHRASE?.trim()) console.warn("[fitur] BACKUP_PASSPHRASE kosong: paket backup tidak bisa dikirim ke WhatsApp.");
	if (/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? "") && !process.env.GOOGLE_SA_JSON?.trim()) console.warn("[fitur] BUKU_SHEETS nyala tapi GOOGLE_SA_JSON kosong: sinkron Sheets akan gagal (kredensial_kosong). Isi berkas .env.");
	if (/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? "") && !process.env.BUKU_SHEETS_BAGIKAN?.trim()) console.warn("[fitur] BUKU_SHEETS nyala tapi BUKU_SHEETS_BAGIKAN kosong: spreadsheet dibuat atas nama robot, Anda tidak bisa membukanya. Isi email Google Anda.");
	if (/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? "") && !process.env.BUKU_SHEETS_ID?.trim() && !process.env.BUKU_SHEETS_FOLDER_ID?.trim()) console.warn("[fitur] BUKU_SHEETS nyala tapi BUKU_SHEETS_ID dan BUKU_SHEETS_FOLDER_ID kosong: akun robot tidak punya ruang Drive, jadi membuat spreadsheet baru akan ditolak Google (403). Buat spreadsheet sendiri, bagikan ke email robot sebagai Editor, lalu isi BUKU_SHEETS_ID.");
	if (/^(1|true|ya)$/i.test(process.env.MASA_AKTIF_ENABLED?.trim() ?? "")) {
		console.log(`[fitur] ${ringkasBoot()}`);
		if (!process.env.MASA_AKTIF_ID?.trim()) console.warn("[fitur] MASA_AKTIF_ENABLED nyala tapi MASA_AKTIF_ID kosong: pengingat masa aktif tidak akan dikirim.");
		if (!process.env.MASA_AKTIF_SHEET_ID?.trim()) console.warn("[fitur] MASA_AKTIF_ENABLED nyala tapi MASA_AKTIF_SHEET_ID kosong: tidak ada sumber tanggal.");
	}
	if (process.env.CUSTOM_KOMPAKSI_MODEL?.trim()) console.warn("[fitur] CUSTOM_KOMPAKSI_MODEL diabaikan di Flue 3: kompaksi selalu memakai model agent sendiri. Hapus baris itu dari .env.");
}
function devJid(jid) {
	const dev = jidDev();
	return Boolean(dev) && jid === dev;
}
function pasangPengirim(fn) {
	pasangTransport("whatsapp", { teks: fn });
	if (fn) mulaiAntrean();
}
function pasangPengirimBerkas(fn) {
	pasangTransport("whatsapp", { berkas: fn });
	if (fn) mulaiAntrean();
}
function antreKeDev(teks) {
	const tujuan = jidDev();
	if (!tujuan) {
		console.warn("[notif] WA_DEV_NUMBER kosong; pesan untuk dev tidak dikirim");
		return;
	}
	antreKirim(tujuan, teks);
}
function antreKirim(tujuan, teks) {
	if (!tujuan) return;
	masukkanOutbox(tujuan, teks);
	prosesAntrean();
}
function antreBerkas(tujuan, opsi) {
	if (!tujuan) throw new Error("Tujuan berkas kosong.");
	const jenis = opsi.jenis === "gambar" ? "gambar" : "dokumen";
	const info = periksaBerkasKeluar(opsi.berkas, jenis);
	const id = masukkanOutboxBerkas({
		tujuan,
		berkas: info.relatif,
		mime: opsi.mime?.trim() || info.mime,
		nama: opsi.nama?.trim() || info.nama,
		teks: opsi.teks,
		jenis
	});
	prosesAntrean();
	return {
		id,
		nama: info.nama,
		ukuran: info.ukuran
	};
}
// src/waktu.ts
var ZONA$1 = "Asia/Jakarta";
var TAMPIL = new Intl.DateTimeFormat("id-ID", {
	timeZone: ZONA$1,
	weekday: "long",
	day: "numeric",
	month: "long",
	year: "numeric",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23"
});
var ANGKA$1 = new Intl.DateTimeFormat("en-CA", {
	timeZone: ZONA$1,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23"
});
function bagianAngka(d) {
	const hasil = {};
	for (const p of ANGKA$1.formatToParts(d)) hasil[p.type] = p.value;
	return {
		tahun: Number(hasil.year),
		bulan: Number(hasil.month),
		hari: Number(hasil.day),
		jam: Number(hasil.hour),
		menit: Number(hasil.minute)
	};
}
function formatWib(waktu) {
	const d = typeof waktu === "string" ? new Date(waktu) : waktu;
	if (Number.isNaN(d.getTime())) return "-";
	const hasil = {};
	for (const p of TAMPIL.formatToParts(d)) hasil[p.type] = p.value;
	return `${hasil.weekday}, ${hasil.day} ${hasil.month} ${hasil.year} pukul ${hasil.hour}:${hasil.minute} WIB`;
}
function sekarangWib() {
	return formatWib(/* @__PURE__ */ new Date());
}
function tanggalWib(d = /* @__PURE__ */ new Date()) {
	const b = bagianAngka(d);
	return `${b.tahun}-${String(b.bulan).padStart(2, "0")}-${String(b.hari).padStart(2, "0")}`;
}
function jamMenitWib(d = /* @__PURE__ */ new Date()) {
	const b = bagianAngka(d);
	return {
		jam: b.jam,
		menit: b.menit
	};
}
function hariMingguWib(d = /* @__PURE__ */ new Date()) {
	return {
		Mon: 1,
		Tue: 2,
		Wed: 3,
		Thu: 4,
		Fri: 5,
		Sat: 6,
		Sun: 7
	}[new Intl.DateTimeFormat("en-US", {
		timeZone: "Asia/Jakarta",
		weekday: "short"
	}).format(d)] ?? 0;
}
var POLA_OFFSET = /(?:z|[+-]\d{2}:?\d{2})$/i;
var POLA_TANGGAL_DULU = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?$/;
var POLA_TANGGAL_AKHIR = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T ]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?$/;
var POLA_JAM_SAJA = /^(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?$/;
function rapikan$1(teks) {
	return teks.trim().replace(/^(?:jam|pukul)\s+/i, "").replace(/\s*(?:wib|wib\.)$/i, "").replace(/\s+/g, " ").trim();
}
function buatWib(tahun, bulan, hari, jam, menit, detik) {
	if (bulan < 1 || bulan > 12 || hari < 1 || hari > 31) return void 0;
	if (jam < 0 || jam > 23 || menit < 0 || menit > 59 || detik < 0 || detik > 59) return void 0;
	const teks = `${String(tahun).padStart(4, "0")}-${String(bulan).padStart(2, "0")}-${String(hari).padStart(2, "0")}T${String(jam).padStart(2, "0")}:${String(menit).padStart(2, "0")}:${String(detik).padStart(2, "0")}+07:00`;
	const d = new Date(teks);
	if (Number.isNaN(d.getTime())) return void 0;
	const b = bagianAngka(d);
	if (b.tahun !== tahun || b.bulan !== bulan || b.hari !== hari || b.jam !== jam || b.menit !== menit) return;
	return d;
}
function parseWaktuLokal(teks) {
	const isi = rapikan$1(teks);
	if (!isi) return void 0;
	if (POLA_OFFSET.test(isi)) {
		const d = new Date(isi);
		return Number.isNaN(d.getTime()) ? void 0 : d;
	}
	const tanggalDulu = POLA_TANGGAL_DULU.exec(isi);
	if (tanggalDulu) return buatWib(Number(tanggalDulu[1]), Number(tanggalDulu[2]), Number(tanggalDulu[3]), Number(tanggalDulu[4] ?? "0"), Number(tanggalDulu[5] ?? "0"), Number(tanggalDulu[6] ?? "0"));
	const tanggalAkhir = POLA_TANGGAL_AKHIR.exec(isi);
	if (tanggalAkhir) return buatWib(Number(tanggalAkhir[3]), Number(tanggalAkhir[2]), Number(tanggalAkhir[1]), Number(tanggalAkhir[4] ?? "0"), Number(tanggalAkhir[5] ?? "0"), Number(tanggalAkhir[6] ?? "0"));
	const jamSaja = POLA_JAM_SAJA.exec(isi);
	if (jamSaja) {
		const jam = Number(jamSaja[1]);
		const menit = Number(jamSaja[2]);
		const detik = Number(jamSaja[3] ?? "0");
		if (jam > 23 || menit > 59 || detik > 59) return void 0;
		const sekarang = bagianAngka(/* @__PURE__ */ new Date());
		const hariIni = buatWib(sekarang.tahun, sekarang.bulan, sekarang.hari, jam, menit, detik);
		if (!hariIni) return void 0;
		if (hariIni.getTime() > Date.now()) return hariIni;
		const besok = new Date(hariIni);
		besok.setUTCDate(besok.getUTCDate() + 1);
		return besok;
	}
}
// src/buku/format.ts
var BULAN$1 = [
	"Januari",
	"Februari",
	"Maret",
	"April",
	"Mei",
	"Juni",
	"Juli",
	"Agustus",
	"September",
	"Oktober",
	"November",
	"Desember"
];
var ANGKA = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
function rupiah(nilai) {
	const bulat = Math.trunc(nilai) || 0;
	if (bulat < 0) return `-Rp${ANGKA.format(Math.abs(bulat))}`;
	return `Rp${ANGKA.format(bulat)}`;
}
function angka$1(nilai) {
	return ANGKA.format(Math.trunc(nilai) || 0);
}
function catatanSaldoMinus(total) {
	if (total >= 0) return "";
	return `Saldo kas minus ${rupiah(Math.abs(total))}. Artinya pengeluaran yang tercatat lebih besar daripada uang masuk yang tercatat, bukan berarti uangnya habis. Biasanya karena saldo awal belum dicatat, atau pembelian kredit dicatat sebagai pengeluaran tunai.`;
}
function validasiTanggal(teks) {
	const isi = teks.trim();
	const cocok = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isi);
	if (!cocok) throw new BukuError("tanggal_tidak_valid", "Tanggal harus dalam format \"YYYY-MM-DD\".");
	const tahun = Number(cocok[1]);
	const bulan = Number(cocok[2]);
	const hari = Number(cocok[3]);
	const d = new Date(Date.UTC(tahun, bulan - 1, hari));
	if (d.getUTCFullYear() !== tahun || d.getUTCMonth() !== bulan - 1 || d.getUTCDate() !== hari) throw new BukuError("tanggal_tidak_valid", `Tanggal "${isi}" tidak ada di kalender.`);
	return isi;
}
function tahunDari(tanggal) {
	return tanggal.slice(0, 4);
}
function awalBulan(tanggal) {
	return `${tanggal.slice(0, 7)}-01`;
}
function akhirBulan(tanggal) {
	const tahun = Number(tanggal.slice(0, 4));
	const bulan = Number(tanggal.slice(5, 7));
	const hari = new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
	return `${tanggal.slice(0, 7)}-${String(hari).padStart(2, "0")}`;
}
function tanggalPanjang(tanggal) {
	const t = validasiTanggal(tanggal);
	const tahun = Number(t.slice(0, 4));
	const bulan = Number(t.slice(5, 7));
	return `${Number(t.slice(8, 10))} ${BULAN$1[bulan - 1]} ${tahun}`;
}
function tanggalPendek(tanggal) {
	const t = validasiTanggal(tanggal);
	return `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}`;
}
function bulanPanjang(bulan) {
	const cocok = /^(\d{4})-(\d{2})$/.exec(bulan);
	if (!cocok) return bulan;
	return `${BULAN$1[Number(cocok[2]) - 1] ?? cocok[2]} ${cocok[1]}`;
}
function periodeTeks(dari, sampai) {
	const a = validasiTanggal(dari);
	const b = validasiTanggal(sampai);
	if (a === b) return tanggalPanjang(a);
	if (a.slice(0, 7) === b.slice(0, 7)) return `${Number(a.slice(8, 10))}–${Number(b.slice(8, 10))} ${bulanPanjang(a.slice(0, 7))}`;
	return `${tanggalPanjang(a)} – ${tanggalPanjang(b)}`;
}
function pastikanRentang(dari, sampai) {
	const a = validasiTanggal(dari);
	const b = validasiTanggal(sampai);
	if (a > b) throw new BukuError("rentang_terbalik", "Tanggal \"dari\" harus sebelum atau sama dengan \"sampai\".");
	return {
		dari: a,
		sampai: b
	};
}
function barisTeks(label, nilai, indentasi = 0) {
	return `${"  ".repeat(indentasi)}${label}: ${nilai}`;
}
function potongTeks(teks, batas) {
	const bersih = teks.replace(/\s+/g, " ").trim();
	return bersih.length > batas ? `${bersih.slice(0, batas - 1)}…` : bersih;
}
var SATUAN = [
	"",
	"satu",
	"dua",
	"tiga",
	"empat",
	"lima",
	"enam",
	"tujuh",
	"delapan",
	"sembilan"
];
var BELASAN = [
	"sepuluh",
	"sebelas",
	"dua belas",
	"tiga belas",
	"empat belas",
	"lima belas",
	"enam belas",
	"tujuh belas",
	"delapan belas",
	"sembilan belas"
];
function terbilangRatusan(n) {
	if (n === 0) return "";
	if (n < 10) return SATUAN[n];
	if (n < 20) return BELASAN[n - 10];
	if (n < 100) {
		const puluh = Math.floor(n / 10);
		const sisa = n % 10;
		return `${SATUAN[puluh]} puluh${sisa ? ` ${SATUAN[sisa]}` : ""}`;
	}
	const ratus = Math.floor(n / 100);
	const sisa = n % 100;
	return `${ratus === 1 ? "seratus" : `${SATUAN[ratus]} ratus`}${sisa ? ` ${terbilangRatusan(sisa)}` : ""}`;
}
var TINGKATAN = [
	{
		nilai: 1e12,
		nama: "triliun"
	},
	{
		nilai: 1e9,
		nama: "miliar"
	},
	{
		nilai: 1e6,
		nama: "juta"
	},
	{
		nilai: 1e3,
		nama: "ribu"
	}
];
function terbilang(nilai) {
	const n = Math.trunc(Number(nilai));
	if (!Number.isFinite(n)) return "";
	if (n === 0) return "nol";
	if (n < 0) return `minus ${terbilang(Math.abs(n))}`;
	let sisa = n;
	const bagian = [];
	for (const tingkat of TINGKATAN) {
		if (sisa < tingkat.nilai) continue;
		const banyak = Math.floor(sisa / tingkat.nilai);
		sisa %= tingkat.nilai;
		if (tingkat.nama === "ribu" && banyak === 1) {
			bagian.push("seribu");
			continue;
		}
		bagian.push(`${terbilangRatusan(banyak)} ${tingkat.nama}`);
	}
	if (sisa > 0) bagian.push(terbilangRatusan(sisa));
	return bagian.join(" ").replace(/\s+/g, " ").trim();
}
function terbilangRupiah(nilai) {
	return `${terbilang(nilai)} rupiah`;
}
// src/buku/laporan.ts
function catatanMinus(total) {
	const catatan = catatanSaldoMinus(total);
	return catatan ? ["", catatan] : [];
}
function saldoAkun(usahaId, opsi = {}) {
	const syarat = ["j.usaha_id = ?", "j.status = 'final'"];
	const args = [usahaId];
	if (opsi.dari) {
		syarat.push("j.tanggal >= ?");
		args.push(validasiTanggal(opsi.dari));
	}
	if (opsi.sampai) {
		syarat.push("j.tanggal <= ?");
		args.push(validasiTanggal(opsi.sampai));
	}
	args.push(usahaId);
	return koneksiBuku().prepare(`SELECT a.*, COALESCE(s.debit, 0) AS debit, COALESCE(s.kredit, 0) AS kredit
			 FROM akun a
			 LEFT JOIN (
			   SELECT b.akun_id, SUM(b.debit) AS debit, SUM(b.kredit) AS kredit
			   FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			   WHERE ${syarat.join(" AND ")}
			   GROUP BY b.akun_id
			 ) s ON s.akun_id = a.id
			 WHERE a.usaha_id = ? AND a.aktif = 1
			 ORDER BY a.kode ASC`).all(...args).map((r) => {
		const debit = Number(r.debit ?? 0);
		const kredit = Number(r.kredit ?? 0);
		const signed = debit - kredit;
		return {
			...r,
			debit,
			kredit,
			signed,
			saldo: r.saldo_normal === "debit" ? signed : -signed
		};
	});
}
function jumlahKontribusi(rows, tipe) {
	return rows.filter((r) => r.tipe === tipe).reduce((n, r) => n + r.signed, 0);
}
function adaTransaksi(usahaId, opsi = {}) {
	const syarat = ["usaha_id = ?", "status = 'final'"];
	const args = [usahaId];
	if (opsi.dari) {
		syarat.push("tanggal >= ?");
		args.push(validasiTanggal(opsi.dari));
	}
	if (opsi.sampai) {
		syarat.push("tanggal <= ?");
		args.push(validasiTanggal(opsi.sampai));
	}
	const baris = koneksiBuku().prepare(`SELECT COUNT(*) AS n FROM jurnal WHERE ${syarat.join(" AND ")}`).get(...args);
	return Number(baris?.n ?? 0) > 0;
}
function saldoKas(usahaId, tanggal) {
	const tgl = tanggal ? validasiTanggal(tanggal) : void 0;
	const perAkun = saldoAkun(usahaId, tgl ? { sampai: tgl } : {}).filter((r) => r.is_kas === 1).map((r) => ({
		kode: r.kode,
		nama: r.nama,
		saldo: r.saldo
	}));
	const total = perAkun.reduce((n, a) => n + a.saldo, 0);
	const teks = [
		`Saldo kas${tgl ? ` per ${tanggalPanjang(tgl)}` : " sekarang"}`,
		...perAkun.map((a) => `- ${a.nama}: ${rupiah(a.saldo)}`),
		`Total: ${rupiah(total)}`,
		...catatanMinus(total)
	].join("\n");
	return {
		tanggal: tgl ?? "",
		per_akun: perAkun,
		total,
		teks
	};
}
function rekapHarian(usahaId, tanggal) {
	const tgl = validasiTanggal(tanggal);
	const jurnal = koneksiBuku().prepare(`SELECT j.id, j.nomor, j.jenis, j.keterangan,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit - b.kredit ELSE 0 END), 0) AS kas
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ?
			 GROUP BY j.id
			 ORDER BY j.id ASC`).all(usahaId, tgl);
	const kasJurnal = jurnal.filter((j) => Number(j.kas) !== 0);
	const masuk = kasJurnal.filter((j) => j.kas > 0).reduce((n, j) => n + j.kas, 0);
	const keluar = kasJurnal.filter((j) => j.kas < 0).reduce((n, j) => n - j.kas, 0);
	const ids = kasJurnal.map((j) => j.id);
	const lawan = ids.length > 0 ? koneksiBuku().prepare(`SELECT b.jurnal_id, a.kode, a.nama, (b.debit - b.kredit) AS nilai
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => "?").join(",")}) AND a.is_kas = 0
						 ORDER BY b.id ASC`).all(...ids) : [];
	const kas = ids.length > 0 ? koneksiBuku().prepare(`SELECT b.jurnal_id, a.nama
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => "?").join(",")}) AND a.is_kas = 1
						 ORDER BY b.id ASC`).all(...ids) : [];
	const hitungPengeluaran = /* @__PURE__ */ new Map();
	const lawanHarian = koneksiBuku().prepare(`SELECT a.nama AS nama, SUM(b.debit - b.kredit) AS nilai
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ? AND a.is_kas = 0
			 GROUP BY a.id ORDER BY a.id ASC`).all(usahaId, tgl);
	for (const l of lawanHarian) if (Number(l.nilai) > 0) hitungPengeluaran.set(String(l.nama), Number(l.nilai));
	const terbesar = [...hitungPengeluaran.entries()].sort((a, b) => b[1] - a[1])[0];
	const daftar = kasJurnal.map((j) => ({
		nomor: j.nomor,
		jenis: j.jenis,
		keterangan: j.keterangan,
		arah: j.kas > 0 ? "masuk" : "keluar",
		nominal: Math.abs(j.kas),
		akun_kas: kas.filter((k) => k.jurnal_id === j.id).map((k) => k.nama),
		lawan: lawan.filter((l) => l.jurnal_id === j.id).map((l) => l.nama)
	}));
	const sisa = saldoKas(usahaId, tgl).total;
	const jumlahTransaksi = jurnal.length;
	const teks = [
		`Rekap ${tanggalPanjang(tgl)}`,
		barisTeks("Masuk", rupiah(masuk)),
		barisTeks("Keluar", rupiah(keluar)),
		barisTeks("Sisa kas", rupiah(sisa)),
		barisTeks("Transaksi", String(jumlahTransaksi)),
		...terbesar ? [`Pengeluaran terbesar: ${terbesar[0]} ${rupiah(terbesar[1])}`] : [],
		...daftar.length > 0 ? ["", ...daftar.slice(0, 10).map((d) => `- ${d.nomor} ${d.arah} ${rupiah(d.nominal)} (${d.akun_kas.join(", ") || "-"}) ${d.keterangan}`)] : ["", "Belum ada transaksi kas hari ini."],
		...catatanMinus(sisa)
	].join("\n");
	return {
		tanggal: tgl,
		masuk,
		keluar,
		sisa,
		jumlah_transaksi: jumlahTransaksi,
		pengeluaran_terbesar: terbesar ? {
			nama: terbesar[0],
			jumlah: terbesar[1]
		} : null,
		daftar,
		teks
	};
}
function rekapPeriode(usahaId, dari, sampai) {
	const r = pastikanRentang(dari, sampai);
	const kas = koneksiBuku().prepare(`SELECT COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit ELSE 0 END), 0) AS masuk,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.kredit ELSE 0 END), 0) AS keluar
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?`).get(usahaId, r.dari, r.sampai);
	const masuk = Number(kas?.masuk ?? 0);
	const keluar = Number(kas?.keluar ?? 0);
	const rows = saldoAkun(usahaId, r);
	const pendapatan = rows.filter((x) => x.tipe === "pendapatan" && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: -x.signed
	})).filter((x) => x.jumlah !== 0);
	const beban = rows.filter((x) => (x.tipe === "beban" || x.tipe === "hpp") && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: x.signed
	}));
	const jumlah = koneksiBuku().prepare(`SELECT COUNT(*) AS n FROM jurnal
			 WHERE usaha_id = ? AND status = 'final' AND tanggal BETWEEN ? AND ?`).get(usahaId, r.dari, r.sampai);
	const sisa = saldoKas(usahaId, r.sampai).total;
	const topPendapatan = pendapatan.filter((x) => x.jumlah > 0).sort((a, b) => b.jumlah - a.jumlah)[0];
	const topBeban = pengeluaranPeriode(usahaId, r.dari, r.sampai)[0];
	const teks = [
		`Rekap ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks("Masuk", rupiah(masuk)),
		barisTeks("Keluar", rupiah(keluar)),
		barisTeks("Neto", rupiah(masuk - keluar)),
		barisTeks("Sisa kas", rupiah(sisa)),
		barisTeks("Transaksi", String(Number(jumlah?.n ?? 0))),
		...topPendapatan ? [`Pendapatan terbesar: ${topPendapatan.nama} ${rupiah(topPendapatan.jumlah)}`] : [],
		...topBeban ? [`Pengeluaran terbesar: ${topBeban.nama} ${rupiah(topBeban.jumlah)}`] : [],
		...catatanMinus(sisa)
	].join("\n");
	return {
		dari: r.dari,
		sampai: r.sampai,
		masuk,
		keluar,
		neto: masuk - keluar,
		sisa,
		jumlah_transaksi: Number(jumlah?.n ?? 0),
		pendapatan,
		beban,
		teks
	};
}
function pengeluaranPeriode(usahaId, dari, sampai) {
	const r = pastikanRentang(dari, sampai);
	return koneksiBuku().prepare(`SELECT a.kode AS kode, a.nama AS nama, SUM(b.debit - b.kredit) AS nilai
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			   AND a.is_kas = 0
			   AND j.id IN (
			     SELECT j2.id
			     FROM jurnal j2
			     JOIN jurnal_baris b2 ON b2.jurnal_id = j2.id
			     JOIN akun a2 ON a2.id = b2.akun_id
			     WHERE j2.usaha_id = ? AND j2.status = 'final' AND j2.tanggal BETWEEN ? AND ?
			       AND a2.is_kas = 1 AND (b2.kredit - b2.debit) > 0
			   )
			 GROUP BY a.id
			 HAVING SUM(b.debit - b.kredit) > 0
			 ORDER BY nilai DESC, a.kode ASC`).all(usahaId, r.dari, r.sampai, usahaId, r.dari, r.sampai).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: Number(x.nilai)
	}));
}
function labaRugi(usahaId, dari, sampai) {
	const r = pastikanRentang(dari, sampai);
	const rows = saldoAkun(usahaId, r);
	const ada = adaTransaksi(usahaId, r);
	const pendapatanAkun = rows.filter((x) => x.tipe === "pendapatan" && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: -x.signed
	})).filter((x) => x.jumlah !== 0);
	const hppAkun = rows.filter((x) => x.tipe === "hpp" && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: x.signed
	}));
	const bebanAkun = rows.filter((x) => x.tipe === "beban" && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: x.signed
	}));
	const pendapatan = pendapatanAkun.reduce((n, x) => n + x.jumlah, 0);
	const hpp = hppAkun.reduce((n, x) => n + x.jumlah, 0);
	const beban = bebanAkun.reduce((n, x) => n + x.jumlah, 0);
	const labaKotor = pendapatan - hpp;
	const labaBersih = labaKotor - beban;
	const teks = [
		`Laba rugi ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks("Pendapatan", rupiah(pendapatan)),
		...pendapatanAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks("HPP", rupiah(hpp)),
		...hppAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks("Laba kotor", rupiah(labaKotor)),
		barisTeks("Beban", rupiah(beban)),
		...bebanAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks("Laba operasi", rupiah(labaKotor - beban)),
		barisTeks("Laba bersih", rupiah(labaBersih)),
		...ada ? [] : ["", "Belum ada transaksi pada periode ini."]
	].join("\n");
	return {
		dari: r.dari,
		sampai: r.sampai,
		pendapatan,
		pendapatan_akun: pendapatanAkun,
		hpp,
		hpp_akun: hppAkun,
		laba_kotor: labaKotor,
		beban,
		beban_akun: bebanAkun,
		laba_operasi: labaKotor - beban,
		laba_bersih: labaBersih,
		ada_data: ada,
		teks
	};
}
function neraca(usahaId, tanggal) {
	const tgl = validasiTanggal(tanggal);
	const rows = saldoAkun(usahaId, { sampai: tgl });
	const aset = rows.filter((x) => x.tipe === "aset" && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: x.signed
	}));
	const asetLancar = aset.filter((x) => !x.kode.startsWith("15"));
	const asetTetap = aset.filter((x) => x.kode.startsWith("15"));
	const totalAset = aset.reduce((n, x) => n + x.jumlah, 0);
	const liabilitas = rows.filter((x) => x.tipe === "liabilitas" && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: -x.signed
	}));
	const totalLiabilitas = liabilitas.reduce((n, x) => n + x.jumlah, 0);
	const ekuitasAkun = rows.filter((x) => x.tipe === "ekuitas" && x.signed !== 0).map((x) => ({
		kode: x.kode,
		nama: x.nama,
		jumlah: -x.signed
	}));
	const totalEkuitasAkun = ekuitasAkun.reduce((n, x) => n + x.jumlah, 0);
	const labaBerjalan = -(jumlahKontribusi(rows, "pendapatan") + jumlahKontribusi(rows, "hpp") + jumlahKontribusi(rows, "beban"));
	const totalEkuitas = totalEkuitasAkun + labaBerjalan;
	const totalLiabilitasEkuitas = totalLiabilitas + totalEkuitas;
	const balance = totalAset === totalLiabilitasEkuitas;
	const teks = [
		`Neraca per ${tanggalPanjang(tgl)}`,
		barisTeks("Aset lancar", rupiah(asetLancar.reduce((n, x) => n + x.jumlah, 0))),
		...asetLancar.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks("Aset tetap", rupiah(asetTetap.reduce((n, x) => n + x.jumlah, 0))),
		...asetTetap.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks("Total aset", rupiah(totalAset)),
		barisTeks("Liabilitas", rupiah(totalLiabilitas)),
		...liabilitas.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks("Ekuitas", rupiah(totalEkuitas)),
		...ekuitasAkun.map((x) => barisTeks(x.nama, rupiah(x.jumlah), 1)),
		barisTeks("Laba berjalan (belum ditutup)", rupiah(labaBerjalan), 1),
		barisTeks("Total liabilitas + ekuitas", rupiah(totalLiabilitasEkuitas)),
		barisTeks("Seimbang", balance ? "ya" : `tidak (selisih ${rupiah(totalAset - totalLiabilitasEkuitas)})`)
	].join("\n");
	return {
		tanggal: tgl,
		aset_lancar: asetLancar,
		aset_tetap: asetTetap,
		total_aset: totalAset,
		liabilitas,
		total_liabilitas: totalLiabilitas,
		ekuitas: ekuitasAkun,
		laba_berjalan: labaBerjalan,
		total_ekuitas: totalEkuitas,
		total_liabilitas_ekuitas: totalLiabilitasEkuitas,
		balance,
		selisih: totalAset - totalLiabilitasEkuitas,
		teks
	};
}
function kategoriArus(tipe, kode) {
	if (tipe === "pendapatan" || tipe === "hpp" || tipe === "beban") return "operasi";
	if (tipe === "aset") return kode.startsWith("15") ? "investasi" : "operasi";
	if (tipe === "liabilitas") return kode.startsWith("2105") ? "pendanaan" : "operasi";
	return "pendanaan";
}
function tambahKategori(k, nilai) {
	if (nilai > 0) k.masuk += nilai;
	else if (nilai < 0) k.keluar += -nilai;
	k.neto += nilai;
}
function arusKas(usahaId, dari, sampai) {
	const r = pastikanRentang(dari, sampai);
	const awal = koneksiBuku().prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS total
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND a.is_kas = 1 AND j.tanggal < ?`).get(usahaId, r.dari);
	const saldoAwal = Number(awal?.total ?? 0);
	const baris = koneksiBuku().prepare(`SELECT j.id AS jurnal_id, a.tipe, a.kode, a.is_kas, b.debit, b.kredit
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			 ORDER BY j.id ASC, b.id ASC`).all(usahaId, r.dari, r.sampai);
	const perJurnal = /* @__PURE__ */ new Map();
	for (const b of baris) {
		const daftar = perJurnal.get(b.jurnal_id) ?? [];
		daftar.push(b);
		perJurnal.set(b.jurnal_id, daftar);
	}
	const operasi = {
		masuk: 0,
		keluar: 0,
		neto: 0
	};
	const investasi = {
		masuk: 0,
		keluar: 0,
		neto: 0
	};
	const pendanaan = {
		masuk: 0,
		keluar: 0,
		neto: 0
	};
	let selisih = 0;
	for (const daftar of perJurnal.values()) {
		const kas = daftar.filter((b) => Number(b.is_kas) === 1);
		if (kas.length === 0) continue;
		const deltaKas = kas.reduce((n, b) => n + Number(b.debit) - Number(b.kredit), 0);
		if (deltaKas === 0) continue;
		let totalEfek = 0;
		for (const b of daftar.filter((x) => Number(x.is_kas) !== 1)) {
			const efek = Number(b.kredit) - Number(b.debit);
			totalEfek += efek;
			tambahKategori(kategoriArus(String(b.tipe), String(b.kode)) === "operasi" ? operasi : kategoriArus(String(b.tipe), String(b.kode)) === "investasi" ? investasi : pendanaan, efek);
		}
		if (totalEfek !== deltaKas) selisih += deltaKas - totalEfek;
	}
	const masuk = operasi.masuk + investasi.masuk + pendanaan.masuk;
	const keluar = operasi.keluar + investasi.keluar + pendanaan.keluar;
	const neto = operasi.neto + investasi.neto + pendanaan.neto;
	const saldoAkhir = saldoAwal + neto;
	const selisihSaldo = saldoAkhir - saldoKas(usahaId, r.sampai).total;
	const teks = [
		`Arus kas ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks("Saldo awal", rupiah(saldoAwal)),
		barisTeks("Operasi", rupiah(operasi.neto)),
		barisTeks("Investasi", rupiah(investasi.neto)),
		barisTeks("Pendanaan", rupiah(pendanaan.neto)),
		barisTeks("Kas masuk", rupiah(masuk)),
		barisTeks("Kas keluar", rupiah(keluar)),
		barisTeks("Kenaikan kas", rupiah(neto)),
		barisTeks("Saldo akhir", rupiah(saldoAkhir)),
		...selisihSaldo === 0 && selisih === 0 ? [] : [`Catatan: selisih pemeriksaan ${rupiah(selisih)} / ${rupiah(selisihSaldo)}.`]
	].join("\n");
	return {
		dari: r.dari,
		sampai: r.sampai,
		saldo_awal: saldoAwal,
		operasi,
		investasi,
		pendanaan,
		masuk,
		keluar,
		neto,
		saldo_akhir: saldoAkhir,
		selisih,
		teks
	};
}
function polaLike(teks) {
	return `%${teks.replace(/[\\%_]/g, "\\$&")}%`;
}
function cariTransaksi(usahaId, filter = {}) {
	const syarat = ["j.usaha_id = ?", "j.status = 'final'"];
	const args = [usahaId];
	if (filter.dari) {
		syarat.push("j.tanggal >= ?");
		args.push(validasiTanggal(filter.dari));
	}
	if (filter.sampai) {
		syarat.push("j.tanggal <= ?");
		args.push(validasiTanggal(filter.sampai));
	}
	if (filter.jenis?.trim()) {
		syarat.push("j.jenis = ?");
		args.push(filter.jenis.trim());
	}
	if (filter.nominal_min !== void 0) {
		syarat.push("t.total >= ?");
		args.push(Math.trunc(filter.nominal_min));
	}
	if (filter.nominal_max !== void 0) {
		syarat.push("t.total <= ?");
		args.push(Math.trunc(filter.nominal_max));
	}
	if (filter.teks?.trim()) {
		const pola = polaLike(filter.teks.trim());
		syarat.push(`(j.keterangan LIKE ? ESCAPE '\\' OR j.nomor LIKE ? ESCAPE '\\' OR EXISTS (
			   SELECT 1 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
			   WHERE b.jurnal_id = j.id AND a.nama LIKE ? ESCAPE '\\'
			 ))`);
		args.push(pola, pola, pola);
	}
	const batas = Math.max(1, Math.min(50, Math.trunc(filter.batas ?? 10)));
	args.push(batas);
	const baris = koneksiBuku().prepare(`SELECT j.id, j.nomor, j.tanggal, j.jenis, j.keterangan, t.total
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 WHERE ${syarat.join(" AND ")}
			 ORDER BY j.tanggal DESC, j.id DESC
			 LIMIT ?`).all(...args);
	const ids = baris.map((b) => b.id);
	const rincian = ids.length > 0 ? koneksiBuku().prepare(`SELECT b.jurnal_id, b.debit, b.kredit, a.nama, a.is_kas
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => "?").join(",")})
						 ORDER BY b.id ASC`).all(...ids) : [];
	const balik = ids.length > 0 ? koneksiBuku().prepare(`SELECT reversal_dari, nomor FROM jurnal
						 WHERE reversal_dari IN (${ids.map(() => "?").join(",")})`).all(...ids) : [];
	const koreksi = ids.length > 0 ? koneksiBuku().prepare(`SELECT koreksi_dari, nomor FROM jurnal
						 WHERE koreksi_dari IN (${ids.map(() => "?").join(",")})`).all(...ids) : [];
	const petaBalik = new Map(balik.map((b) => [Number(b.reversal_dari), b.nomor]));
	const petaKoreksi = new Map(koreksi.map((b) => [Number(b.koreksi_dari), b.nomor]));
	const transaksi = baris.map((j) => {
		const lines = rincian.filter((r) => r.jurnal_id === j.id);
		return {
			nomor: j.nomor,
			tanggal: j.tanggal,
			jenis: j.jenis,
			keterangan: j.keterangan,
			jumlah: Number(j.total),
			akun_kas: lines.filter((r) => Number(r.is_kas) === 1).map((r) => r.nama),
			lawan: lines.filter((r) => Number(r.is_kas) !== 1).map((r) => r.nama),
			...petaBalik.has(j.id) ? { dibalik_oleh: petaBalik.get(j.id) } : {},
			...petaKoreksi.has(j.id) ? { dikoreksi_oleh: petaKoreksi.get(j.id) } : {}
		};
	});
	const teks = transaksi.length === 0 ? "Tidak ada transaksi yang cocok." : [`Ditemukan ${transaksi.length} transaksi`, ...transaksi.map((t) => `- ${t.nomor} ${tanggalPendek(t.tanggal)} ${t.jenis} ${rupiah(t.jumlah)} — ${potongTeks(t.keterangan, 80)}${t.dibalik_oleh ? ` (dibalik ${t.dibalik_oleh})` : ""}${t.dikoreksi_oleh ? ` (dikoreksi ${t.dikoreksi_oleh})` : ""}`)].join("\n");
	return {
		jumlah: transaksi.length,
		transaksi,
		teks
	};
}
var MAKS_RIWAYAT = 2e3;
function riwayatTransaksi(usahaId, batas = MAKS_RIWAYAT) {
	const jumlahBatas = Math.max(1, Math.min(MAKS_RIWAYAT, Math.trunc(batas)));
	const total = koneksiBuku().prepare("SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final'").get(usahaId);
	const jumlahTotal = Number(total?.n ?? 0);
	const rentang = koneksiBuku().prepare("SELECT MIN(tanggal) AS dari, MAX(tanggal) AS sampai FROM jurnal WHERE usaha_id = ? AND status = 'final'").get(usahaId);
	const baris = koneksiBuku().prepare(`SELECT j.id, j.nomor, j.tanggal, j.jenis, j.keterangan, t.total
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final'
			 ORDER BY j.tanggal ASC, j.id ASC
			 LIMIT ?`).all(usahaId, jumlahBatas);
	const ids = baris.map((b) => b.id);
	const rincian = ids.length > 0 ? koneksiBuku().prepare(`SELECT b.jurnal_id, b.debit, b.kredit, a.nama, a.is_kas
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => "?").join(",")})
						 ORDER BY b.id ASC`).all(...ids) : [];
	const balik = ids.length > 0 ? koneksiBuku().prepare(`SELECT reversal_dari, nomor FROM jurnal
						 WHERE reversal_dari IN (${ids.map(() => "?").join(",")})`).all(...ids) : [];
	const koreksi = ids.length > 0 ? koneksiBuku().prepare(`SELECT koreksi_dari, nomor FROM jurnal
						 WHERE koreksi_dari IN (${ids.map(() => "?").join(",")})`).all(...ids) : [];
	const petaBalik = new Map(balik.map((b) => [Number(b.reversal_dari), b.nomor]));
	const petaKoreksi = new Map(koreksi.map((b) => [Number(b.koreksi_dari), b.nomor]));
	const transaksi = baris.map((j) => {
		const lines = rincian.filter((r) => r.jurnal_id === j.id);
		return {
			nomor: j.nomor,
			tanggal: j.tanggal,
			jenis: j.jenis,
			keterangan: j.keterangan,
			jumlah: Number(j.total),
			akun_kas: lines.filter((r) => Number(r.is_kas) === 1).map((r) => r.nama),
			lawan: lines.filter((r) => Number(r.is_kas) !== 1).map((r) => r.nama),
			...petaBalik.has(j.id) ? { dibalik_oleh: petaBalik.get(j.id) } : {},
			...petaKoreksi.has(j.id) ? { dikoreksi_oleh: petaKoreksi.get(j.id) } : {}
		};
	});
	return {
		jumlah: jumlahTotal,
		dipotong: jumlahTotal > transaksi.length,
		batas: jumlahBatas,
		dari: rentang?.dari ?? null,
		sampai: rentang?.sampai ?? null,
		transaksi
	};
}
var MAKS_MUTASI = 500;
var MAKS_BARIS_TEKS = 30;
function bukuBesar(usahaId, akun, dari, sampai, batas = MAKS_MUTASI) {
	const r = pastikanRentang(dari, sampai);
	const arah = akun.saldo_normal === "debit" ? 1 : -1;
	const awal = koneksiBuku().prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS total
			 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND b.akun_id = ? AND j.tanggal < ?`).get(usahaId, akun.id, r.dari);
	const saldoAwal = Number(awal?.total ?? 0) * arah;
	const mutasiDb = koneksiBuku().prepare(`SELECT j.nomor, j.tanggal, j.keterangan, b.debit, b.kredit
			 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND b.akun_id = ?
			   AND j.tanggal BETWEEN ? AND ?
			 ORDER BY j.tanggal ASC, j.id ASC, b.id ASC`).all(usahaId, akun.id, r.dari, r.sampai);
	const dibatasi = mutasiDb.slice(0, Math.max(1, Math.min(MAKS_MUTASI, batas)));
	let saldo = saldoAwal;
	let totalDebit = 0;
	let totalKredit = 0;
	const mutasi = dibatasi.map((m) => {
		const debit = Number(m.debit ?? 0);
		const kredit = Number(m.kredit ?? 0);
		totalDebit += debit;
		totalKredit += kredit;
		saldo += (debit - kredit) * arah;
		return {
			nomor: m.nomor,
			tanggal: m.tanggal,
			keterangan: m.keterangan,
			debit,
			kredit,
			saldo
		};
	});
	const teks = [
		`Buku besar ${akun.nama} (${akun.kode}) ${periodeTeks(r.dari, r.sampai)}`,
		barisTeks("Saldo awal", rupiah(saldoAwal)),
		...mutasi.slice(0, MAKS_BARIS_TEKS).map((m) => `- ${m.nomor} ${tanggalPendek(m.tanggal)} ${rupiah(m.debit)} / ${rupiah(m.kredit)} saldo ${rupiah(m.saldo)} ${potongTeks(m.keterangan, 60)}`),
		...mutasi.length > MAKS_BARIS_TEKS ? [`... ${mutasi.length - MAKS_BARIS_TEKS} baris lain ada di file ekspor.`] : [],
		barisTeks("Total debit", rupiah(totalDebit)),
		barisTeks("Total kredit", rupiah(totalKredit)),
		barisTeks("Saldo akhir", rupiah(saldo))
	].join("\n");
	return {
		akun: {
			kode: akun.kode,
			nama: akun.nama,
			tipe: akun.tipe,
			saldo_normal: akun.saldo_normal
		},
		dari: r.dari,
		sampai: r.sampai,
		saldo_awal: saldoAwal,
		mutasi,
		total_debit: totalDebit,
		total_kredit: totalKredit,
		saldo_akhir: saldo,
		dipotong: mutasiDb.length > mutasi.length,
		teks
	};
}
function daftarJurnal(usahaId, dari, sampai, batas = 30) {
	const r = pastikanRentang(dari, sampai);
	const jumlahBatas = Math.max(1, Math.min(500, batas));
	const total = koneksiBuku().prepare("SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final' AND tanggal BETWEEN ? AND ?").get(usahaId, r.dari, r.sampai);
	const jumlahTotal = Number(total?.n ?? 0);
	const baris = koneksiBuku().prepare(`SELECT j.id, j.nomor, j.tanggal, j.jenis, j.keterangan, t.total,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit - b.kredit ELSE 0 END), 0) AS kas
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			 GROUP BY j.id
			 ORDER BY j.tanggal DESC, j.id DESC
			 LIMIT ?`).all(usahaId, r.dari, r.sampai, jumlahBatas);
	const ids = baris.map((b) => b.id);
	const rincian = ids.length > 0 ? koneksiBuku().prepare(`SELECT b.jurnal_id, a.nama, a.is_kas
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE b.jurnal_id IN (${ids.map(() => "?").join(",")})
						 ORDER BY b.id ASC`).all(...ids) : [];
	const balik = ids.length > 0 ? koneksiBuku().prepare(`SELECT reversal_dari, nomor FROM jurnal
						 WHERE reversal_dari IN (${ids.map(() => "?").join(",")})`).all(...ids) : [];
	const koreksi = ids.length > 0 ? koneksiBuku().prepare(`SELECT koreksi_dari, nomor FROM jurnal
						 WHERE koreksi_dari IN (${ids.map(() => "?").join(",")})`).all(...ids) : [];
	const petaBalik = new Map(balik.map((b) => [Number(b.reversal_dari), b.nomor]));
	const petaKoreksi = new Map(koreksi.map((b) => [Number(b.koreksi_dari), b.nomor]));
	const jurnal = baris.map((j) => {
		const lines = rincian.filter((x) => x.jurnal_id === j.id);
		const kas = Math.abs(Number(j.kas));
		return {
			nomor: j.nomor,
			tanggal: j.tanggal,
			jenis: j.jenis,
			keterangan: j.keterangan,
			total: Number(j.total),
			nilai: kas > 0 ? kas : Number(j.total),
			akun_kas: lines.filter((x) => Number(x.is_kas) === 1).map((x) => x.nama),
			lawan: lines.filter((x) => Number(x.is_kas) !== 1).map((x) => x.nama),
			...petaBalik.has(j.id) ? { dibalik_oleh: petaBalik.get(j.id) } : {},
			...petaKoreksi.has(j.id) ? { dikoreksi_oleh: petaKoreksi.get(j.id) } : {}
		};
	});
	const teks = jurnal.length === 0 ? "Belum ada jurnal pada periode ini." : [`Daftar jurnal ${periodeTeks(r.dari, r.sampai)}: ${jumlahTotal} jurnal${jumlahTotal > jurnal.length ? ` (ditampilkan ${jurnal.length})` : ""}`, ...jurnal.map((j) => `- ${j.nomor} ${tanggalPendek(j.tanggal)} ${j.jenis} ${rupiah(j.nilai)} — ${potongTeks(j.keterangan, 70)}${j.dibalik_oleh ? ` (dibalik ${j.dibalik_oleh})` : ""}${j.dikoreksi_oleh ? ` (dikoreksi ${j.dikoreksi_oleh})` : ""}`)].join("\n");
	return {
		dari: r.dari,
		sampai: r.sampai,
		jumlah_total: jumlahTotal,
		jumlah: jurnal.length,
		jurnal,
		dipotong: jumlahTotal > jurnal.length,
		teks
	};
}
function rincianJurnal(usahaId, dari, sampai, batas = 2e3) {
	const r = pastikanRentang(dari, sampai);
	const jumlahBatas = Math.max(1, Math.min(5e3, batas));
	const total = koneksiBuku().prepare(`SELECT COUNT(*) AS n FROM jurnal_baris b JOIN jurnal j ON j.id = b.jurnal_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?`).get(usahaId, r.dari, r.sampai);
	const baris = koneksiBuku().prepare(`SELECT j.nomor, j.tanggal, j.jenis, j.keterangan,
			        a.kode AS kode_akun, a.nama AS nama_akun,
			        b.debit AS debit, b.kredit AS kredit
			 FROM jurnal_baris b
			 JOIN jurnal j ON j.id = b.jurnal_id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal BETWEEN ? AND ?
			 ORDER BY j.tanggal ASC, j.id ASC, b.id ASC
			 LIMIT ?`).all(usahaId, r.dari, r.sampai, jumlahBatas);
	return {
		dari: r.dari,
		sampai: r.sampai,
		jumlah: baris.length,
		baris: baris.map((b) => ({
			...b,
			debit: Number(b.debit),
			kredit: Number(b.kredit)
		})),
		dipotong: Number(total?.n ?? 0) > baris.length
	};
}
function rentangBulanIni() {
	const tgl = validasiTanggal(tanggalWib());
	return {
		dari: awalBulan(tgl),
		sampai: akhirBulan(tgl)
	};
}
// src/buku/periode.ts
var POLA_BULAN = /^\d{4}-(0[1-9]|1[0-2])$/;
function validasiBulan(bulan) {
	const isi = bulan.trim();
	if (!POLA_BULAN.test(isi)) throw new BukuError("bulan_tidak_valid", "Bulan harus dalam format \"YYYY-MM\".");
	return isi;
}
function bulanDariTanggal(tanggal) {
	return tanggal.slice(0, 7);
}
function statusPeriode(usahaId, bulan) {
	return koneksiBuku().prepare("SELECT status FROM periode WHERE usaha_id = ? AND bulan = ?").get(usahaId, validasiBulan(bulan))?.status === "tertutup" ? "tertutup" : "terbuka";
}
function pastikanPeriodeTerbuka(usahaId, tanggal) {
	const bulan = bulanDariTanggal(tanggal);
	if (statusPeriode(usahaId, bulan) === "tertutup") throw new BukuError("periode_tertutup", `Periode ${bulan} sudah ditutup. Buka kembali dulu kalau memang perlu mencatat di bulan itu.`, { bulan });
}
function tutupPeriode(usahaId, bulan, oleh, alasan) {
	const kunci = validasiBulan(bulan);
	const k = koneksiBuku();
	const lama = k.prepare("SELECT * FROM periode WHERE usaha_id = ? AND bulan = ?").get(usahaId, kunci);
	if (lama?.status === "tertutup") return {
		periode: lama,
		sudah: true
	};
	const waktu = waktuIso();
	const periode = {
		usaha_id: usahaId,
		bulan: kunci,
		status: "tertutup",
		ditutup_oleh: oleh,
		ditutup_pada: waktu,
		alasan: alasan?.slice(0, 500) ?? null
	};
	denganTransaksi(() => {
		k.prepare(`INSERT INTO periode (usaha_id, bulan, status, ditutup_oleh, ditutup_pada, alasan)
			 VALUES (?, ?, 'tertutup', ?, ?, ?)
			 ON CONFLICT(usaha_id, bulan) DO UPDATE SET
			   status = 'tertutup', ditutup_oleh = excluded.ditutup_oleh,
			   ditutup_pada = excluded.ditutup_pada, alasan = excluded.alasan`).run(usahaId, kunci, oleh, waktu, alasan?.slice(0, 500) ?? null);
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: "periode:tutup",
			entitas: "periode",
			entitas_id: kunci,
			data: {
				sebelumnya: lama?.status ?? "terbuka",
				alasan: alasan ?? null
			}
		});
	});
	return {
		periode,
		sudah: false
	};
}
function bukaPeriode(usahaId, bulan, oleh, alasan) {
	const kunci = validasiBulan(bulan);
	const bersih = alasan.trim();
	if (!bersih) throw new BukuError("alasan_wajib", "Alasan wajib diisi saat membuka kembali periode yang sudah ditutup.");
	const k = koneksiBuku();
	const lama = k.prepare("SELECT * FROM periode WHERE usaha_id = ? AND bulan = ?").get(usahaId, kunci);
	if (lama?.status !== "tertutup") return {
		periode: lama ?? {
			usaha_id: usahaId,
			bulan: kunci,
			status: "terbuka",
			ditutup_oleh: null,
			ditutup_pada: null,
			alasan: null
		},
		sudah: true
	};
	waktuIso();
	const periode = {
		usaha_id: usahaId,
		bulan: kunci,
		status: "terbuka",
		ditutup_oleh: null,
		ditutup_pada: null,
		alasan: bersih.slice(0, 500)
	};
	denganTransaksi(() => {
		k.prepare(`UPDATE periode SET status = 'terbuka', ditutup_oleh = NULL,
			   ditutup_pada = NULL, alasan = ?
			 WHERE usaha_id = ? AND bulan = ?`).run(bersih.slice(0, 500), usahaId, kunci);
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: "periode:buka",
			entitas: "periode",
			entitas_id: kunci,
			data: {
				alasan: bersih.slice(0, 500),
				ditutup_pada: lama.ditutup_pada
			}
		});
	});
	return {
		periode,
		sudah: false
	};
}
function daftarPeriode(usahaId) {
	return koneksiBuku().prepare("SELECT * FROM periode WHERE usaha_id = ? ORDER BY bulan ASC").all(usahaId);
}
// src/buku/jurnal.ts
var MAKS_BARIS$2 = 50;
var MAKS_NOMINAL$1 = 0xe8d4a50fff;
function awalanJurnal(jenis) {
	if (jenis === "pembalik") return "B";
	if (jenis === "koreksi") return "K";
	if (jenis === "saldo_awal") return "S";
	return "T";
}
function rapikanNominal$1(nilai) {
	const n = Number(nilai ?? 0);
	if (!Number.isInteger(n) || n < 0) throw new BukuError("nominal_tidak_valid", "Nominal jurnal harus bilangan bulat positif.");
	if (n > MAKS_NOMINAL$1) throw new BukuError("nominal_tidak_valid", `Nominal melebihi batas ${MAKS_NOMINAL$1.toLocaleString("id-ID")}.`);
	return n;
}
function bacaBarisJurnal(jurnalId) {
	return koneksiBuku().prepare(`SELECT b.id, b.akun_id, b.debit, b.kredit,
			        a.kode, a.nama, a.tipe, a.is_kas
			 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
			 WHERE b.jurnal_id = ? ORDER BY b.id ASC`).all(jurnalId);
}
function bacaJurnal(usahaId, id) {
	const jurnal = koneksiBuku().prepare("SELECT * FROM jurnal WHERE usaha_id = ? AND id = ?").get(usahaId, id);
	if (!jurnal) return void 0;
	return {
		...jurnal,
		baris: bacaBarisJurnal(jurnal.id)
	};
}
function cariJurnal(usahaId, nomor) {
	const isi = nomor.trim().toUpperCase();
	const jurnal = koneksiBuku().prepare("SELECT * FROM jurnal WHERE usaha_id = ? AND nomor = ?").get(usahaId, isi);
	if (!jurnal) return void 0;
	return {
		...jurnal,
		baris: bacaBarisJurnal(jurnal.id)
	};
}
function totalJurnal(jurnalId) {
	const baris = koneksiBuku().prepare("SELECT COALESCE(SUM(debit), 0) AS total FROM jurnal_baris WHERE jurnal_id = ?").get(jurnalId);
	return Number(baris?.total ?? 0);
}
function sudahDibalik(usahaId, jurnalId) {
	return koneksiBuku().prepare(`SELECT * FROM jurnal WHERE usaha_id = ? AND reversal_dari = ? AND jenis = 'pembalik'
			 ORDER BY id ASC LIMIT 1`).get(usahaId, jurnalId);
}
function postingJurnal(masukan) {
	const tanggal = validasiTanggal(masukan.tanggal);
	const keterangan = masukan.keterangan.trim().slice(0, 500);
	if (!keterangan) throw new BukuError("keterangan_kosong", "Keterangan transaksi tidak boleh kosong.");
	if (!Array.isArray(masukan.baris) || masukan.baris.length < 2) throw new BukuError("baris_kurang", "Jurnal butuh minimal dua baris (debit dan kredit).");
	if (masukan.baris.length > MAKS_BARIS$2) throw new BukuError("baris_terlalu_banyak", `Jurnal maksimal ${MAKS_BARIS$2} baris.`);
	const baris = masukan.baris.map((item) => {
		const debit = rapikanNominal$1(item.debit);
		const kredit = rapikanNominal$1(item.kredit);
		if (debit > 0 && kredit > 0 || debit === 0 && kredit === 0) throw new BukuError("baris_tidak_valid", "Setiap baris jurnal harus berisi tepat satu sisi: debit atau kredit.");
		const akun = akunMilik(masukan.usaha_id, Number(item.akun_id));
		if (!akun) throw new BukuError("akun_tidak_ada", `Akun ${item.akun_id} bukan milik usaha ini.`);
		return {
			akun_id: akun.id,
			debit,
			kredit
		};
	});
	const totalDebit = baris.reduce((n, b) => n + b.debit, 0);
	const totalKredit = baris.reduce((n, b) => n + b.kredit, 0);
	if (totalDebit !== totalKredit) throw new BukuError("jurnal_tidak_balance", `Jurnal tidak balance: debit ${totalDebit}, kredit ${totalKredit}.`, {
		total_debit: totalDebit,
		total_kredit: totalKredit
	});
	if (totalDebit === 0) throw new BukuError("jurnal_kosong", "Jurnal tidak boleh bernilai nol.");
	const kunci = masukan.kunci_unik?.trim().slice(0, 100) || null;
	return denganTransaksi(() => {
		const k = koneksiBuku();
		if (kunci) {
			const ada = k.prepare("SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?").get(masukan.usaha_id, kunci);
			if (ada) return {
				jurnal: ada,
				baris: bacaBarisJurnal(ada.id),
				sudah_ada: true
			};
		}
		pastikanPeriodeTerbuka(masukan.usaha_id, tanggal);
		const nomor = nomorBerikut(masukan.usaha_id, "jurnal", tahunDari(tanggal), awalanJurnal(masukan.jenis));
		const dibu = waktuIso();
		const hasil = k.prepare(`INSERT INTO jurnal
				   (usaha_id, nomor, tanggal, jenis, keterangan, status, kunci_unik,
				    reversal_dari, koreksi_dari, dibuat, dibuat_oleh)
				 VALUES (?, ?, ?, ?, ?, 'final', ?, ?, ?, ?, ?)`).run(masukan.usaha_id, nomor, tanggal, masukan.jenis, keterangan, kunci, masukan.reversal_dari ?? null, masukan.koreksi_dari ?? null, dibu, masukan.oleh);
		const jurnalId = Number(hasil.lastInsertRowid);
		for (const b of baris) k.prepare("INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, ?, ?)").run(jurnalId, b.akun_id, b.debit, b.kredit);
		const jurnal = k.prepare("SELECT * FROM jurnal WHERE id = ?").get(jurnalId);
		catatAudit({
			usaha_id: masukan.usaha_id,
			jid: masukan.oleh,
			aksi: `jurnal:${masukan.jenis}`,
			entitas: "jurnal",
			entitas_id: jurnal.nomor,
			data: {
				tanggal,
				keterangan,
				total: totalDebit,
				baris,
				reversal_dari: masukan.reversal_dari ?? null,
				koreksi_dari: masukan.koreksi_dari ?? null
			}
		});
		return {
			jurnal,
			baris: bacaBarisJurnal(jurnalId),
			sudah_ada: false
		};
	});
}
function arahKas(jurnal) {
	const kas = jurnal.baris.filter((b) => b.is_kas === 1);
	if (kas.length !== 1) throw new BukuError("koreksi_multi_kas", "Koreksi otomatis hanya untuk transaksi dengan satu akun kas/bank.");
	if (jurnal.baris.filter((b) => b.is_kas !== 1).length !== 1) throw new BukuError("koreksi_multi_baris", "Koreksi otomatis hanya untuk transaksi sederhana: satu kas dan satu lawan.");
	return kas[0].debit > 0 ? "masuk" : "keluar";
}
function balikJurnal(opsi) {
	const lama = bacaJurnal(opsi.usaha_id, opsi.jurnal_id);
	if (!lama) throw new BukuError("jurnal_tidak_ada", "Jurnal yang mau dibalik tidak ditemukan.");
	if (lama.jenis === "pembalik") throw new BukuError("tidak_bisa_membalik_pembalik", "Jurnal pembalik tidak bisa dibalik lagi.");
	const ada = sudahDibalik(opsi.usaha_id, lama.id);
	if (ada) throw new BukuError("sudah_dibalik", `Jurnal ${lama.nomor} sudah dibalik oleh ${ada.nomor}.`);
	const tanggal = validasiTanggal(opsi.tanggal ?? lama.tanggal);
	const alasan = opsi.alasan?.trim().slice(0, 300);
	const keterangan = `Pembalik ${lama.nomor}${alasan ? `: ${alasan}` : ""}`;
	const baris = lama.baris.map((b) => ({
		akun_id: b.akun_id,
		debit: b.kredit,
		kredit: b.debit
	}));
	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: "pembalik",
		keterangan,
		baris,
		kunci_unik: opsi.kunci ?? `balik:${lama.id}`,
		reversal_dari: lama.id,
		oleh: opsi.oleh
	});
	catatAudit({
		usaha_id: opsi.usaha_id,
		jid: opsi.oleh,
		aksi: "jurnal:pembalik",
		entitas: "jurnal",
		entitas_id: hasil.jurnal.nomor,
		data: {
			asal: lama.nomor,
			asal_id: lama.id,
			alasan: alasan ?? null
		}
	});
	return {
		jurnal: hasil.jurnal,
		baris: hasil.baris
	};
}
function koreksiJurnal(opsi) {
	const lama = bacaJurnal(opsi.usaha_id, opsi.jurnal_id);
	if (!lama) throw new BukuError("jurnal_tidak_ada", "Transaksi yang mau dikoreksi tidak ditemukan.");
	if (![
		"masuk",
		"keluar",
		"koreksi"
	].includes(lama.jenis)) throw new BukuError("jenis_tidak_bisa_dikoreksi", `Jurnal jenis "${lama.jenis}" belum bisa dikoreksi lewat chat.`);
	const sudah = sudahDibalik(opsi.usaha_id, lama.id);
	if (sudah) throw new BukuError("sudah_dikoreksi", `Transaksi ${lama.nomor} sudah dikoreksi oleh ${sudah.nomor}.`);
	const arah = arahKas(lama);
	const kasLama = lama.baris.find((b) => b.is_kas === 1);
	const lawanLama = lama.baris.find((b) => b.is_kas !== 1);
	if (!kasLama || !lawanLama) throw new BukuError("koreksi_multi_baris", "Transaksi ini tidak punya satu kas dan satu lawan.");
	const jumlah = opsi.jumlah === void 0 ? totalJurnal(lama.id) : rapikanNominal$1(opsi.jumlah);
	const tanggal = validasiTanggal(opsi.tanggal ?? lama.tanggal);
	const akunKasId = opsi.akun_kas_id ?? kasLama.akun_id;
	const lawanAkunId = opsi.lawan_akun_id ?? lawanLama.akun_id;
	const keterangan = (opsi.keterangan ?? lama.keterangan).trim().slice(0, 500);
	if (!akunMilik(opsi.usaha_id, akunKasId)) throw new BukuError("akun_tidak_ada", "Akun kas pengganti bukan milik usaha ini.");
	if (!akunMilik(opsi.usaha_id, lawanAkunId)) throw new BukuError("akun_tidak_ada", "Akun kategori pengganti bukan milik usaha ini.");
	if (!(jumlah !== totalJurnal(lama.id) || tanggal !== lama.tanggal || akunKasId !== kasLama.akun_id || lawanAkunId !== lawanLama.akun_id || keterangan !== lama.keterangan)) throw new BukuError("tanpa_perubahan", "Tidak ada nilai yang berubah. Sebutkan nominal, kategori, akun, tanggal, atau keterangan yang benar.");
	return denganTransaksi(() => {
		const pembalik = balikJurnal({
			usaha_id: opsi.usaha_id,
			jurnal_id: lama.id,
			oleh: opsi.oleh,
			tanggal,
			alasan: opsi.alasan ?? "koreksi"
		});
		const baris = arah === "masuk" ? [{
			akun_id: akunKasId,
			debit: jumlah
		}, {
			akun_id: lawanAkunId,
			kredit: jumlah
		}] : [{
			akun_id: lawanAkunId,
			debit: jumlah
		}, {
			akun_id: akunKasId,
			kredit: jumlah
		}];
		const hasil = postingJurnal({
			usaha_id: opsi.usaha_id,
			tanggal,
			jenis: "koreksi",
			keterangan,
			baris,
			koreksi_dari: lama.id,
			oleh: opsi.oleh
		});
		catatAudit({
			usaha_id: opsi.usaha_id,
			jid: opsi.oleh,
			aksi: "jurnal:koreksi",
			entitas: "jurnal",
			entitas_id: hasil.jurnal.nomor,
			data: {
				asal: lama.nomor,
				pembalik: pembalik.jurnal.nomor,
				baru: hasil.jurnal.nomor,
				jumlah,
				tanggal,
				akun_kas_id: akunKasId,
				lawan_akun_id: lawanAkunId
			}
		});
		return {
			lama,
			pembalik: pembalik.jurnal,
			baru: hasil.jurnal
		};
	});
}
function cekBalance(usahaId) {
	const baris = koneksiBuku().prepare(`SELECT COALESCE(SUM(b.debit), 0) AS debit, COALESCE(SUM(b.kredit), 0) AS kredit,
			        COUNT(DISTINCT j.id) AS jumlah
			 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final'`).get(usahaId);
	const debit = Number(baris?.debit ?? 0);
	const kredit = Number(baris?.kredit ?? 0);
	return {
		balance: debit === kredit,
		total_debit: debit,
		total_kredit: kredit,
		selisih: debit - kredit,
		jumlah_jurnal: Number(baris?.jumlah ?? 0)
	};
}
// src/buku/faktur.ts
var KODE_HUTANG_USAHA = "2101";
var KODE_PIUTANG_USAHA = "1201";
function bacaFaktur(usahaId, nomor) {
	return koneksiBuku().prepare("SELECT * FROM faktur WHERE usaha_id = ? AND nomor = ?").get(usahaId, nomor.trim().toUpperCase());
}
function fakturDariJurnal(usahaId, jurnalId) {
	return koneksiBuku().prepare("SELECT * FROM faktur WHERE usaha_id = ? AND jurnal_id = ?").get(usahaId, jurnalId);
}
function fakturTerbuka(usahaId, arah) {
	if (arah) return koneksiBuku().prepare(`SELECT * FROM faktur WHERE usaha_id = ? AND status = 'terbuka' AND arah = ?
				 ORDER BY tanggal ASC, id ASC`).all(usahaId, arah);
	return koneksiBuku().prepare(`SELECT * FROM faktur WHERE usaha_id = ? AND status = 'terbuka'
			 ORDER BY tanggal ASC, id ASC`).all(usahaId);
}
function rapikanJumlah$1(nilai) {
	const n = Number(nilai);
	if (!Number.isInteger(n) || n <= 0) throw new BukuError("nominal_tidak_valid", "Jumlah faktur harus bilangan bulat positif.");
	if (n > 0xe8d4a50fff) throw new BukuError("nominal_tidak_valid", "Jumlah faktur melebihi batas yang diizinkan.");
	return n;
}
function rapikanPihak(teks) {
	const isi = teks.trim().slice(0, 120);
	if (!isi) throw new BukuError("pihak_kosong", "Nama pemasok atau pelanggan tidak boleh kosong.");
	return isi;
}
function catatFaktur(masukan) {
	const tanggal = validasiTanggal(masukan.tanggal);
	const tempo = masukan.tempo?.trim() ? validasiTanggal(masukan.tempo) : null;
	const pihak = rapikanPihak(masukan.pihak);
	const jumlah = rapikanJumlah$1(masukan.jumlah);
	const kunci = masukan.kunci_unik?.trim().slice(0, 100) || null;
	const arah = masukan.arah;
	if (masukan.akun_kategori.id === masukan.akun_kontra.id) throw new BukuError("kategori_bentrok", `Kategori ini memakai akun ${masukan.akun_kontra.nama}, yang justru akun ${arah === "utang" ? "utang" : "piutang"} itu sendiri. Pilih kategori barang/beban (untuk utang) atau pendapatan (untuk piutang).`);
	if (masukan.akun_kategori.is_kas === 1) throw new BukuError("kategori_akun_kas", "Faktur kredit tidak boleh memakai akun kas/bank, karena uangnya belum berpindah. Pakai kategori barang, beban, atau pendapatan.");
	const keterangan = masukan.keterangan?.trim().slice(0, 300) || `${arah === "utang" ? "Faktur utang" : "Faktur piutang"} ${pihak}`;
	const baris = arah === "utang" ? [{
		akun_id: masukan.akun_kategori.id,
		debit: jumlah
	}, {
		akun_id: masukan.akun_kontra.id,
		kredit: jumlah
	}] : [{
		akun_id: masukan.akun_kontra.id,
		debit: jumlah
	}, {
		akun_id: masukan.akun_kategori.id,
		kredit: jumlah
	}];
	return denganTransaksi(() => {
		if (kunci) {
			const jurnalLama = koneksiBuku().prepare("SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?").get(masukan.usaha_id, kunci);
			if (jurnalLama) {
				const fakturLama = fakturDariJurnal(masukan.usaha_id, jurnalLama.id);
				if (fakturLama) return {
					faktur: fakturLama,
					jurnal: jurnalLama,
					sudah_ada: true
				};
				throw new BukuError("kunci_bentrok", "Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.");
			}
		}
		const hasil = postingJurnal({
			usaha_id: masukan.usaha_id,
			tanggal,
			jenis: "umum",
			keterangan,
			baris,
			kunci_unik: kunci ?? void 0,
			oleh: masukan.oleh
		});
		if (hasil.sudah_ada) throw new BukuError("kunci_bentrok", "Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.");
		const nomor = nomorBerikut(masukan.usaha_id, "faktur", tahunDari(tanggal), "F");
		const simpan = koneksiBuku().prepare(`INSERT INTO faktur
				   (usaha_id, nomor, arah, pihak, jumlah, tanggal, tempo, keterangan,
				    status, jurnal_id, dibuat, dibuat_oleh)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'terbuka', ?, ?, ?)`).run(masukan.usaha_id, nomor, arah, pihak, jumlah, tanggal, tempo, keterangan, hasil.jurnal.id, waktuIso(), masukan.oleh);
		const faktur = koneksiBuku().prepare("SELECT * FROM faktur WHERE id = ?").get(Number(simpan.lastInsertRowid));
		catatAudit({
			usaha_id: masukan.usaha_id,
			jid: masukan.oleh,
			aksi: "faktur:buat",
			entitas: "faktur",
			entitas_id: faktur.nomor,
			data: {
				arah,
				pihak,
				jumlah,
				tanggal,
				tempo,
				kategori_akun: masukan.akun_kategori.kode,
				akun_kontra: masukan.akun_kontra.kode,
				jurnal: hasil.jurnal.nomor
			}
		});
		return {
			faktur,
			jurnal: hasil.jurnal,
			sudah_ada: false
		};
	});
}
function lunasiFaktur(masukan) {
	const tanggal = validasiTanggal(masukan.tanggal);
	const kunci = masukan.kunci_unik?.trim().slice(0, 100) || null;
	return denganTransaksi(() => {
		const faktur = bacaFaktur(masukan.usaha_id, masukan.nomor_faktur);
		if (!faktur) throw new BukuError("faktur_tidak_ada", "Nomor faktur itu tidak ditemukan.", { pilihan: fakturTerbuka(masukan.usaha_id).map((f) => `${f.nomor} — ${f.pihak} (${f.arah})`) });
		if (faktur.status === "lunas") throw new BukuError("faktur_sudah_lunas", `Faktur ${faktur.nomor} sudah lunas${faktur.tanggal_lunas ? ` pada ${faktur.tanggal_lunas}` : ""}. Tidak dibayar dua kali.`, {
			nomor: faktur.nomor,
			tanggal_lunas: faktur.tanggal_lunas
		});
		if (kunci) {
			const jurnalLama = koneksiBuku().prepare("SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?").get(masukan.usaha_id, kunci);
			if (jurnalLama) {
				if (faktur.jurnal_lunas_id === jurnalLama.id) return {
					faktur,
					jurnal: jurnalLama,
					sudah_ada: true
				};
				throw new BukuError("kunci_bentrok", "Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.");
			}
		}
		const jumlah = rapikanJumlah$1(faktur.jumlah);
		const keterangan = masukan.keterangan?.trim().slice(0, 300) || `Pelunasan ${faktur.nomor} ${faktur.pihak}`;
		const baris = faktur.arah === "utang" ? [{
			akun_id: masukan.akun_kontra.id,
			debit: jumlah
		}, {
			akun_id: masukan.akun_kas.id,
			kredit: jumlah
		}] : [{
			akun_id: masukan.akun_kas.id,
			debit: jumlah
		}, {
			akun_id: masukan.akun_kontra.id,
			kredit: jumlah
		}];
		const hasil = postingJurnal({
			usaha_id: masukan.usaha_id,
			tanggal,
			jenis: faktur.arah === "utang" ? "keluar" : "masuk",
			keterangan,
			baris,
			kunci_unik: kunci ?? void 0,
			oleh: masukan.oleh
		});
		if (hasil.sudah_ada) throw new BukuError("kunci_bentrok", "Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.");
		koneksiBuku().prepare(`UPDATE faktur
				 SET status = 'lunas', jurnal_lunas_id = ?, tanggal_lunas = ?
				 WHERE id = ? AND status = 'terbuka'`).run(hasil.jurnal.id, tanggal, faktur.id);
		const sesudah = koneksiBuku().prepare("SELECT * FROM faktur WHERE id = ?").get(faktur.id);
		catatAudit({
			usaha_id: masukan.usaha_id,
			jid: masukan.oleh,
			aksi: "faktur:lunas",
			entitas: "faktur",
			entitas_id: faktur.nomor,
			data: {
				jumlah,
				tanggal,
				akun_kas: masukan.akun_kas.kode,
				akun_kontra: masukan.akun_kontra.kode,
				jurnal: hasil.jurnal.nomor
			}
		});
		return {
			faktur: sesudah,
			jurnal: hasil.jurnal,
			sudah_ada: false
		};
	});
}
// src/buku/ekspor/dashboard.ts
var LEBAR$2 = 1080;
var PAD = 40;
var FONT$2 = "DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif";
var WARNA$2 = {
	latar: "#f1f5f9",
	kartu: "#ffffff",
	header: "#0f172a",
	teks: "#0f172a",
	abu: "#64748b",
	garis: "#e2e8f0",
	masuk: "#16a34a",
	keluar: "#dc2626",
	donut: [
		"#2563eb",
		"#16a34a",
		"#f59e0b",
		"#dc2626",
		"#7c3aed"
	]
};
function tanggalMundur(tanggal, hari) {
	const d = /* @__PURE__ */ new Date(`${tanggal}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() - hari);
	return d.toISOString().slice(0, 10);
}
function labelHari(tanggal) {
	return `${[
		"Min",
		"Sen",
		"Sel",
		"Rab",
		"Kam",
		"Jum",
		"Sab"
	][(/* @__PURE__ */ new Date(`${tanggal}T00:00:00Z`)).getUTCDay()] ?? ""} ${tanggal.slice(8, 10)}/${tanggal.slice(5, 7)}`;
}
function dataDashboard(usahaId, namaUsaha, tanggal) {
	const kas = saldoKas(usahaId, tanggal);
	const hariIni = rekapHarian(usahaId, tanggal);
	const laba = labaRugi(usahaId, awalBulan(tanggal), akhirBulan(tanggal));
	const akunKas = kas.per_akun.map((a) => ({
		nama: a.nama,
		saldo: a.saldo
	}));
	const kasTunai = kas.per_akun.filter((a) => /^kas$/i.test(a.nama.trim())).reduce((n, a) => n + a.saldo, 0);
	const kasBank = kas.per_akun.filter((a) => /bank/i.test(a.nama)).reduce((n, a) => n + a.saldo, 0);
	const modalHarian = (tgl) => {
		const hasil = koneksiBuku().prepare(`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS nilai
				 FROM jurnal j
				 JOIN jurnal_baris b ON b.jurnal_id = j.id
				 JOIN akun a ON a.id = b.akun_id
				 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ?
				   AND j.jenis = 'saldo_awal' AND a.is_kas = 1`).get(usahaId, tgl);
		return Math.max(0, Number(hasil?.nilai ?? 0));
	};
	const masukModal = modalHarian(tanggal);
	const piutang = fakturTerbuka(usahaId, "piutang").reduce((n, f) => n + f.jumlah, 0);
	const hutang = fakturTerbuka(usahaId, "utang").reduce((n, f) => n + f.jumlah, 0);
	const log = koneksiBuku().prepare(`SELECT j.nomor, j.keterangan, j.jenis,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit - b.kredit ELSE 0 END), 0) AS kas
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ?
			 GROUP BY j.id
			 ORDER BY j.id DESC
			 LIMIT 50`).all(usahaId, tanggal).map((j) => {
		const kas = Number(j.kas ?? 0);
		const jenis = String(j.jenis ?? "");
		return {
			nomor: String(j.nomor ?? ""),
			keterangan: String(j.keterangan ?? ""),
			jenis,
			arah: jenis === "saldo_awal" || kas === 0 ? "lain" : kas > 0 ? "masuk" : "keluar",
			nominal: Math.abs(kas)
		};
	});
	const hari = [];
	for (let mundur = 6; mundur >= 0; mundur -= 1) {
		const tgl = tanggalMundur(tanggal, mundur);
		const rekap = rekapHarian(usahaId, tgl);
		const masukHari = Math.max(0, rekap.masuk - modalHarian(tgl));
		hari.push({
			tanggal: tgl,
			label: labelHari(tgl),
			masuk: masukHari,
			keluar: rekap.keluar
		});
	}
	const beban = pengeluaranPeriode(usahaId, awalBulan(tanggal), akhirBulan(tanggal)).slice(0, 5).map((b) => ({
		label: b.nama,
		nilai: b.jumlah
	}));
	const masukBersih = Math.max(0, hariIni.masuk - masukModal);
	const teks = [
		`Dashboard ${namaUsaha} per ${tanggalPanjang(tanggal)}`,
		`Kas dan bank: ${rupiah(kas.total)}`,
		...kas.per_akun.map((a) => `${a.nama}: ${rupiah(a.saldo)}`),
		`Uang masuk hari ini: ${rupiah(masukBersih)}${masukModal > 0 ? ` (saldo awal ${rupiah(masukModal)} dicatat terpisah, bukan pemasukan)` : ""}`,
		`Uang keluar hari ini: ${rupiah(hariIni.keluar)}`,
		`Laba bulan ini: ${rupiah(laba.laba_bersih)}`,
		...piutang > 0 ? [`Piutang belum dibayar: ${rupiah(piutang)}`] : [],
		...hutang > 0 ? [`Hutang belum dibayar: ${rupiah(hutang)}`] : [],
		...hari.map((h) => `${h.tanggal} masuk ${rupiah(h.masuk)} keluar ${rupiah(h.keluar)}`),
		...beban.map((b) => `Pengeluaran ${b.label}: ${rupiah(b.nilai)}`),
		...log.map((l) => `${l.nomor} ${l.arah} ${rupiah(l.nominal)} — ${l.keterangan}`)
	];
	return {
		usaha: namaUsaha,
		tanggal,
		kas: kas.total,
		kas_tunai: kasTunai,
		kas_bank: kasBank,
		akun_kas: akunKas,
		masuk_hari_ini: masukBersih,
		masuk_bruto: hariIni.masuk,
		masuk_bersih: masukBersih,
		masuk_modal: masukModal,
		keluar_hari_ini: hariIni.keluar,
		laba_bulan_ini: laba.laba_bersih,
		piutang,
		hutang,
		hari,
		beban,
		log,
		teks
	};
}
function aman$2(teks) {
	return String(teks ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function teks$2(isi, x, y, opsi = {}) {
	const ukuran = opsi.ukuran ?? 15;
	const berat = opsi.tebal ? " font-weight=\"bold\"" : "";
	const jangkar = opsi.jangkar === "tengah" ? " text-anchor=\"middle\"" : opsi.jangkar === "akhir" ? " text-anchor=\"end\"" : "";
	return `<text x="${x}" y="${y}" font-family="${FONT$2}" font-size="${ukuran}"${berat} fill="${opsi.warna ?? WARNA$2.teks}"${jangkar}>${aman$2(isi)}</text>`;
}
function potong$5(label, batas) {
	return label.length > batas ? `${label.slice(0, batas - 1)}…` : label;
}
function rupiahRingkas(nilai) {
	const n = Math.round(Math.abs(nilai));
	const tanda = nilai < 0 ? "-" : "";
	if (n >= 1e9) return `${tanda}Rp${(n / 1e9).toFixed(1).replace(".", ",")} M`;
	if (n >= 1e6) return `${tanda}Rp${(n / 1e6).toFixed(1).replace(".", ",")} jt`;
	if (n >= 1e3) return `${tanda}Rp${Math.round(n / 1e3)} rb`;
	return `${tanda}Rp${n}`;
}
var KARTU_TINGGI = 138;
var HEADER_TINGGI = 168;
function svgDashboard(data) {
	const bagian = [];
	const lebarIsi = 1e3;
	const logTampil = data.log.slice(0, 6);
	const logSisa = Math.max(0, data.log.length - logTampil.length);
	const logTinggi = 54 + Math.max(1, logTampil.length + (logSisa > 0 ? 1 : 0)) * 32;
	const barTinggi = 40 + data.hari.length * 34;
	const donutTinggi = data.beban.length > 0 ? Math.max(240, 90 + data.beban.length * 30) : 130;
	const yKartu = 196;
	const yLog = 558;
	const yBar = yLog + logTinggi + 52;
	const yDonut = yBar + barTinggi + 52;
	const tinggi = yDonut + donutTinggi + 56;
	bagian.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR$2}" height="${tinggi}" viewBox="0 0 ${LEBAR$2} ${tinggi}">`);
	bagian.push(`<rect width="${LEBAR$2}" height="${tinggi}" fill="${WARNA$2.latar}"/>`);
	bagian.push(`<rect width="${LEBAR$2}" height="${HEADER_TINGGI}" fill="${WARNA$2.header}"/>`);
	bagian.push(teks$2(data.usaha, PAD, 56, {
		ukuran: 19,
		warna: "#e2e8f0"
	}));
	bagian.push(teks$2("Ringkasan Keuangan", PAD, 108, {
		ukuran: 38,
		tebal: true,
		warna: "#ffffff"
	}));
	bagian.push(teks$2(`Per ${tanggalPanjang(data.tanggal)} · WIB`, PAD, 142, {
		ukuran: 16,
		warna: "#94a3b8"
	}));
	const jumlahArah = (arah) => data.log.filter((l) => l.arah === arah).length;
	const kartu = [
		{
			label: data.kas < 0 ? "Kas minus - cek saldo awal" : "Kas & bank sekarang",
			nilai: data.kas,
			warna: data.kas < 0 ? WARNA$2.keluar : WARNA$2.teks,
			catatan: (() => {
				const isi = data.akun_kas.filter((a) => a.saldo !== 0);
				if (isi.length === 0) return data.akun_kas.length > 0 ? "semua akun kosong" : void 0;
				return isi.map((a) => `${a.nama} ${rupiahRingkas(a.saldo)}`).join(" · ");
			})()
		},
		{
			label: "Uang masuk hari ini",
			nilai: data.masuk_bersih,
			warna: WARNA$2.masuk,
			catatan: data.masuk_modal > 0 ? `+ saldo awal ${rupiahRingkas(data.masuk_modal)} (bukan pemasukan)` : data.masuk_bruto > 0 ? `${jumlahArah("masuk")} transaksi masuk` : "belum ada pemasukan"
		},
		{
			label: "Uang keluar hari ini",
			nilai: data.keluar_hari_ini,
			warna: WARNA$2.keluar,
			catatan: data.keluar_hari_ini > 0 ? `${jumlahArah("keluar")} transaksi keluar` : "tidak ada pengeluaran"
		},
		{
			label: "Laba bulan ini",
			nilai: data.laba_bulan_ini,
			warna: data.laba_bulan_ini < 0 ? WARNA$2.keluar : WARNA$2.teks,
			catatan: data.piutang > 0 || data.hutang > 0 ? `belum cair${data.piutang > 0 ? ` · piutang ${rupiahRingkas(data.piutang)}` : ""}${data.hutang > 0 ? ` · hutang ${rupiahRingkas(data.hutang)}` : ""}` : "sudah termasuk transaksi tunai"
		}
	];
	const lebarKartu = 488;
	kartu.forEach((k, i) => {
		const kol = i % 2;
		const baris = Math.floor(i / 2);
		const x = PAD + kol * 512;
		const y = yKartu + baris * 162;
		bagian.push(`<rect x="${x}" y="${y}" width="${lebarKartu}" height="${KARTU_TINGGI}" rx="20" fill="${WARNA$2.kartu}"/>`);
		bagian.push(teks$2(k.label, x + 26, y + 40, {
			ukuran: 16,
			warna: WARNA$2.abu
		}));
		bagian.push(teks$2(rupiah(k.nilai), x + 26, y + 88, {
			ukuran: 33,
			tebal: true,
			warna: k.warna
		}));
		if (k.catatan) bagian.push(teks$2(potong$5(k.catatan, 58), x + 26, y + 118, {
			ukuran: 13,
			warna: WARNA$2.abu
		}));
	});
	bagian.push(teks$2("Catatan hari ini", PAD, 540, {
		ukuran: 20,
		tebal: true
	}));
	bagian.push(`<rect x="${PAD}" y="${yLog}" width="${lebarIsi}" height="${logTinggi}" rx="20" fill="${WARNA$2.kartu}"/>`);
	if (data.log.length === 0) bagian.push(teks$2("Belum ada transaksi hari ini.", 66, 598, {
		ukuran: 15,
		warna: WARNA$2.abu
	}));
	else {
		let yBaris = 592;
		for (const l of logTampil) {
			const warnaArah = l.arah === "masuk" ? WARNA$2.masuk : l.arah === "keluar" ? WARNA$2.keluar : WARNA$2.abu;
			const tanda = l.arah === "masuk" ? "+" : l.arah === "keluar" ? "-" : "";
			bagian.push(teks$2(l.nomor, 66, yBaris, {
				ukuran: 13,
				warna: WARNA$2.abu
			}));
			bagian.push(teks$2(potong$5(l.keterangan, 44), 210, yBaris, {
				ukuran: 14,
				warna: WARNA$2.teks
			}));
			bagian.push(teks$2(l.arah === "lain" ? l.jenis === "saldo_awal" ? `${rupiah(l.nominal)} (saldo awal)` : l.nominal === 0 ? "tanpa uang tunai" : `${rupiah(l.nominal)} (bukan kas)` : `${tanda}${rupiah(l.nominal)}`, 1014, yBaris, {
				ukuran: 14,
				tebal: true,
				warna: warnaArah,
				jangkar: "akhir"
			}));
			yBaris += 32;
		}
		if (logSisa > 0) bagian.push(teks$2(`dan ${logSisa} catatan lain hari ini`, 210, yBaris, {
			ukuran: 13,
			warna: WARNA$2.abu
		}));
	}
	bagian.push(teks$2("7 hari terakhir: masuk dan keluar", PAD, yBar - 20, {
		ukuran: 20,
		tebal: true
	}));
	bagian.push(`<rect x="${PAD}" y="${yBar}" width="${lebarIsi}" height="${barTinggi}" rx="20" fill="${WARNA$2.kartu}"/>`);
	const maks = Math.max(1, ...data.hari.map((h) => Math.max(h.masuk, h.keluar)));
	const xLabel = 64;
	const xBatang = 190;
	const lebarBatang = 660;
	let yBatang = yBar + 26;
	for (const h of data.hari) {
		const kosong = h.masuk === 0 && h.keluar === 0;
		bagian.push(teks$2(h.label, xLabel, yBatang + 20, {
			ukuran: 14,
			warna: kosong ? "#94a3b8" : WARNA$2.abu
		}));
		if (kosong) {
			bagian.push(teks$2("tidak ada transaksi", 1016, yBatang + 20, {
				ukuran: 12.5,
				warna: "#94a3b8",
				jangkar: "akhir"
			}));
			yBatang += 34;
			continue;
		}
		const wMasuk = Math.max(0, Math.round(h.masuk / maks * lebarBatang));
		const wKeluar = Math.max(0, Math.round(h.keluar / maks * lebarBatang));
		bagian.push(`<rect x="${xBatang}" y="${yBatang + 2}" width="${Math.max(h.masuk > 0 ? 3 : 0, wMasuk)}" height="12" rx="6" fill="${WARNA$2.masuk}"/>`);
		bagian.push(`<rect x="${xBatang}" y="${yBatang + 18}" width="${Math.max(h.keluar > 0 ? 3 : 0, wKeluar)}" height="12" rx="6" fill="${WARNA$2.keluar}"/>`);
		if (h.masuk > 0) bagian.push(teks$2(rupiah(h.masuk), 1016, yBatang + 13, {
			ukuran: 12.5,
			warna: WARNA$2.masuk,
			jangkar: "akhir"
		}));
		if (h.keluar > 0) bagian.push(teks$2(rupiah(h.keluar), 1016, yBatang + 29, {
			ukuran: 12.5,
			warna: WARNA$2.keluar,
			jangkar: "akhir"
		}));
		yBatang += 34;
	}
	bagian.push(teks$2("Pengeluaran terbesar bulan ini", PAD, yDonut - 20, {
		ukuran: 20,
		tebal: true
	}));
	bagian.push(`<rect x="${PAD}" y="${yDonut}" width="${lebarIsi}" height="${donutTinggi}" rx="20" fill="${WARNA$2.kartu}"/>`);
	const positif = data.beban.filter((b) => b.nilai > 0);
	const total = positif.reduce((n, b) => n + b.nilai, 0);
	if (total > 0) {
		const cx = 220;
		const cy = yDonut + donutTinggi / 2;
		const rLuar = Math.min(100, donutTinggi / 2 - 26);
		const rDalam = rLuar * .56;
		let sudut = -Math.PI / 2;
		positif.forEach((b, i) => {
			const warna = WARNA$2.donut[i % WARNA$2.donut.length];
			if (positif.length === 1) {
				bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rLuar}" fill="${warna}"/>`);
				bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rDalam}" fill="${WARNA$2.kartu}"/>`);
				return;
			}
			const lebar = b.nilai / total * Math.PI * 2;
			const akhir = sudut + lebar;
			const busur = (r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
			const besar = lebar > Math.PI ? 1 : 0;
			bagian.push(`<path d="M ${busur(rLuar, sudut)} A ${rLuar} ${rLuar} 0 ${besar} 1 ${busur(rLuar, akhir)} L ${busur(rDalam, akhir)} A ${rDalam} ${rDalam} 0 ${besar} 0 ${busur(rDalam, sudut)} Z" fill="${warna}"/>`);
			sudut = akhir;
		});
		bagian.push(teks$2("Total", cx, cy - 6, {
			ukuran: 13,
			warna: WARNA$2.abu,
			jangkar: "tengah"
		}));
		bagian.push(teks$2(rupiah(total), cx, cy + 18, {
			ukuran: 15,
			tebal: true,
			jangkar: "tengah"
		}));
		const xLegenda = 420;
		let yLegenda = yDonut + 48;
		positif.forEach((b, i) => {
			const warna = WARNA$2.donut[i % WARNA$2.donut.length];
			bagian.push(`<rect x="${xLegenda}" y="${yLegenda - 12}" width="13" height="13" rx="3" fill="${warna}"/>`);
			bagian.push(teks$2(potong$5(b.label, 30), 442, yLegenda, { ukuran: 15 }));
			bagian.push(teks$2(rupiah(b.nilai), 1014, yLegenda, {
				ukuran: 15,
				tebal: true,
				jangkar: "akhir"
			}));
			yLegenda += 30;
		});
	} else bagian.push(teks$2("Belum ada pengeluaran bulan ini.", 66, yDonut + donutTinggi / 2, {
		ukuran: 16,
		warna: WARNA$2.abu
	}));
	bagian.push(teks$2(`${data.usaha} · ${tanggalPendek(data.tanggal)} · dibuat otomatis dari catatan kamu`, PAD, tinggi - 24, {
		ukuran: 12.5,
		warna: WARNA$2.abu
	}));
	bagian.push("</svg>");
	return {
		svg: bagian.join("\n"),
		lebar: LEBAR$2,
		tinggi
	};
}
async function renderDashboard(data) {
	const hasil = svgDashboard(data);
	const buffer = await sharp(Buffer.from(hasil.svg)).png({ compressionLevel: 9 }).toBuffer();
	return {
		...hasil,
		buffer,
		data
	};
}
// src/buku/dashboard.ts
var KUNCI_AKTIF = "dashboard_kirim";
var KUNCI_PENDING = "dashboard_pending";
function dashboardAktif(usahaId) {
	return (bacaPengaturan(usahaId, KUNCI_AKTIF) ?? "1") !== "0";
}
function setDashboardAktif(usahaId, aktif, oleh) {
	simpanPengaturan(usahaId, KUNCI_AKTIF, aktif ? "1" : "0");
	if (!aktif) hapusPenanda$1(usahaId);
	catatAudit({
		usaha_id: usahaId,
		jid: oleh ?? null,
		aksi: aktif ? "dashboard:nyala" : "dashboard:mati",
		entitas: "pengaturan",
		entitas_id: KUNCI_AKTIF,
		data: { aktif }
	});
	return aktif;
}
function hapusPenanda$1(usahaId) {
	koneksiBuku().prepare("DELETE FROM pengaturan WHERE usaha_id = ? AND kunci = ?").run(usahaId, KUNCI_PENDING);
}
function tandaiDashboard(usahaId, jid) {
	if (!jid) return false;
	if (!dashboardAktif(usahaId)) return false;
	simpanPengaturan(usahaId, KUNCI_PENDING, `${Date.now()}|${jid}`);
	return true;
}
var PENANDA_KEDALUWARSA_MS = 3e5;
function namaBerkasDashboard(tanggal) {
	return `dashboard-${tanggal}-${(/* @__PURE__ */ new Date()).toISOString().slice(11, 19).replace(/:/g, "")}-${randomUUID().slice(0, 4)}.png`;
}
async function kirimDashboardSekali(usahaId, jid, tanggal = tanggalWib()) {
	if (!jid) return {
		terkirim: false,
		alasan: "tujuan_kosong"
	};
	const penanda = bacaPengaturan(usahaId, KUNCI_PENDING);
	if (penanda === void 0) return {
		terkirim: false,
		alasan: "tidak_ada_pencatatan"
	};
	const pisah = penanda.indexOf("|");
	const waktu = Number(penanda.slice(0, pisah));
	const pemilik = pisah >= 0 ? penanda.slice(pisah + 1) : "";
	if (!Number.isFinite(waktu) || Date.now() - waktu > PENANDA_KEDALUWARSA_MS) {
		hapusPenanda$1(usahaId);
		return {
			terkirim: false,
			alasan: "penanda_kedaluwarsa"
		};
	}
	if (pemilik !== jid) return {
		terkirim: false,
		alasan: "bukan_pesan_ini"
	};
	hapusPenanda$1(usahaId);
	if (!dashboardAktif(usahaId)) return {
		terkirim: false,
		alasan: "dimatikan"
	};
	try {
		const hasil = await renderDashboard(dataDashboard(usahaId, ambilUsaha(usahaId)?.nama ?? "Buku", tanggal));
		const berkas = tulisEkspor(usahaId, namaBerkasDashboard(tanggal), hasil.buffer);
		antreBerkas(jid, {
			berkas: berkas.berkas,
			jenis: "gambar",
			mime: "image/png",
			nama: berkas.nama,
			teks: `Dashboard keuangan per ${tanggalPanjang(tanggal)}`
		});
		catatAudit({
			usaha_id: usahaId,
			jid,
			aksi: "dashboard:kirim",
			entitas: "berkas",
			entitas_id: berkas.nama,
			data: {
				ukuran: berkas.ukuran,
				tanggal
			}
		});
		return {
			terkirim: true,
			berkas: berkas.relatif,
			ukuran: berkas.ukuran
		};
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		console.warn("[buku] dashboard gagal dibuat:", pesan);
		return {
			terkirim: false,
			alasan: `galat: ${pesan}`
		};
	}
}
// src/tools/dashboard.ts
function galatBisnis$3(error) {
	if (error instanceof BukuError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message,
		...error.rincian ?? {}
	});
	throw error;
}
function dashboardTool(jid) {
	return defineTool({
		name: "dashboard",
		description: "Nyalakan atau matikan gambar ringkasan keuangan yang dikirim otomatis setelah user mencatat transaksi. Defaultnya NYALA. Pakai kirim: false kalau user minta berhenti menerima gambar (\"jangan kirim gambar terus\", \"jangan pakai gambar\"), dan kirim: true kalau user minta dinyalakan lagi. Jangan memanggil tool ini tanpa permintaan user. Setelah berhasil, konfirmasi singkat sesuai nilai \"aktif\" yang dikembalikan.",
		input: v.object({ kirim: v.boolean() }),
		async run({ data }) {
			try {
				const aktif = setDashboardAktif(konteksKeuangan(jid).usaha_id, data.kirim, jid);
				return JSON.stringify({
					ok: true,
					aktif,
					teks: aktif ? "Gambar ringkasan keuangan akan dikirim lagi setelah pencatatan berikutnya." : "Gambar ringkasan keuangan dimatikan. Angka tetap dilaporkan sebagai teks."
				});
			} catch (error) {
				return galatBisnis$3(error);
			}
		}
	});
}
// src/tools/http.ts
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var BATAS_WAKTU_MS$1 = 45e3;
var JINA_CARI = "https://s.jina.ai/";
var JINA_BACA = "https://r.jina.ai/";
function kunciJina() {
	const kunci = process.env.JINA_API_KEY?.trim();
	return kunci && kunci.length > 0 ? kunci : void 0;
}
async function ambilJina(alamat, opsi = {}) {
	const kunci = kunciJina();
	const sinyal = AbortSignal.any([AbortSignal.timeout(BATAS_WAKTU_MS$1), ...opsi.signal ? [opsi.signal] : []]);
	const respons = await fetch(alamat, {
		method: "GET",
		redirect: "follow",
		signal: sinyal,
		headers: {
			accept: "text/plain",
			...kunci ? { authorization: `Bearer ${kunci}` } : {},
			"x-retain-images": "none",
			"user-agent": USER_AGENT
		}
	});
	const teks = await respons.text();
	return {
		status: respons.status,
		url: respons.url || alamat,
		teks,
		tipe: (respons.headers.get("content-type") ?? "").toLowerCase()
	};
}
function klasifikasiStatus(status, pesan) {
	const teks = pesan.toLowerCase();
	if (/credit|quota|balance|kuota|saldo/.test(teks)) return "kuota_habis";
	if (status === 402) return "kuota_habis";
	if (status === 401) return "kunci_tidak_valid";
	if (status === 403 && teks.includes("authentication")) return "kunci_tidak_valid";
	if (status === 429) return "dibatasi";
	if (status === 403) return "situs_menolak";
	if (status === 404 || status === 422) return "halaman_tidak_ada";
	return "gangguan";
}
function pesanErrorJina(teks) {
	const potong = teks.trim();
	if (potong.length === 0) return "tanpa keterangan";
	try {
		const data = JSON.parse(potong);
		const pesan = typeof data.message === "string" ? data.message : typeof data.readableMessage === "string" ? data.readableMessage : "";
		if (pesan.length > 0) return pesan;
	} catch {}
	return potong.replace(/\s+/g, " ").slice(0, 300);
}
// src/tools/fetch.ts
function pisahkanBalasan(teks) {
	const judul = teks.match(/^Title:\s*(.+)$/m);
	const penanda = teks.match(/^Markdown Content:\s*$/m);
	const isi = penanda?.index !== void 0 ? teks.slice(penanda.index + penanda[0].length) : teks;
	const judulBersih = judul ? judul[1].replace(/\s+/g, " ").trim() : "";
	return {
		...judulBersih.length > 0 ? { judul: judulBersih.slice(0, 200) } : {},
		isi: isi.replace(/^\s*\n/, "").trimEnd()
	};
}
async function ambilUrl(urlMentah, batasKarakter, signal, log) {
	let url;
	try {
		url = new URL(urlMentah.trim());
	} catch {
		return {
			url: urlMentah,
			status: 0,
			tipe: "",
			teks: "",
			dipotong: false,
			catatan: "URL tidak valid. Sertakan alamat lengkap, mis. https://contoh.com/halaman."
		};
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return {
		url: url.href,
		status: 0,
		tipe: "",
		teks: "",
		dipotong: false,
		catatan: `Hanya http/https yang didukung, bukan ${url.protocol}`
	};
	if (!kunciJina()) log.warn("[web_fetch] JINA_API_KEY kosong; memakai akses anonim Jina (kuota lebih kecil dan bisa ditolak).");
	try {
		const { status, teks, tipe } = await ambilJina(`${JINA_BACA}${url.href}`, { signal });
		if (status < 200 || status >= 300) {
			const pesan = pesanErrorJina(teks);
			log.warn(`[web_fetch] Jina membalas ${status} untuk ${url.href}: ${pesan}`);
			return {
				url: url.href,
				status,
				tipe,
				teks: "",
				dipotong: false,
				keadaan: klasifikasiStatus(status, pesan),
				catatan: `Gagal membuka halaman (status ${status}): ${pesan}`
			};
		}
		const { judul, isi } = pisahkanBalasan(teks);
		const dipotong = isi.length > batasKarakter;
		return {
			url: url.href,
			status,
			tipe: tipe || "text/markdown",
			...judul ? { judul } : {},
			teks: dipotong ? isi.slice(0, batasKarakter) : isi,
			dipotong,
			...isi.length === 0 ? {
				keadaan: "kosong",
				catatan: "Jina membalas tanpa isi yang bisa dibaca untuk halaman ini."
			} : {}
		};
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		log.warn(`[web_fetch] gagal membuka ${url.href}: ${pesan}`);
		return {
			url: url.href,
			status: 0,
			tipe: "",
			teks: "",
			dipotong: false,
			keadaan: "gangguan",
			catatan: `Gagal membuka halaman: ${pesan}`
		};
	}
}
var webFetch = defineTool({
	name: "web_fetch",
	description: "Ambil isi satu halaman web (http/https) dan kembalikan isinya sebagai teks Markdown. Pakai untuk membaca detail dari URL hasil web_search atau URL yang dikirim user.",
	input: v.object({
		url: v.pipe(v.string(), v.minLength(1)),
		batasKarakter: v.optional(v.pipe(v.number(), v.integer(), v.minValue(500), v.maxValue(6e4)), 12e3)
	}),
	run: async ({ data, context, log }) => {
		const jawaban = await ambilUrl(data.url, data.batasKarakter, context.abortSignal, log);
		return JSON.stringify(jawaban);
	}
});
// src/buku/administrasi.ts
function rapikanJumlah(nilai, label) {
	const n = Number(nilai);
	if (!Number.isInteger(n) || n <= 0) throw new BukuError("nominal_tidak_valid", `${label} harus bilangan bulat positif.`);
	if (n > 0xe8d4a50fff) throw new BukuError("nominal_tidak_valid", `${label} melebihi batas nominal.`);
	return n;
}
function saldoAwal(opsi) {
	if (!Array.isArray(opsi.akun) || opsi.akun.length === 0) throw new BukuError("akun_kosong", "Sebutkan minimal satu akun dengan saldonya.");
	const lama = koneksiBuku().prepare("SELECT nomor FROM jurnal WHERE usaha_id = ? AND kunci_unik = 'saldo_awal' LIMIT 1").get(opsi.usaha_id);
	if (lama?.nomor) throw new BukuError("sudah_ada", `Saldo awal sudah dicatat sebagai ${lama.nomor}. Kalau ada yang salah, pakai koreksi_transaksi; kalau mau menambah saldo, pakai catat_transaksi kategori Modal.`, { nomor: lama.nomor });
	const modalAkun = akunDariKode(opsi.usaha_id, "3101");
	if (!modalAkun) throw new BukuError("akun_modal_tidak_ada", "Akun Modal (3101) tidak ditemukan di COA.");
	const tanggal = validasiTanggal(opsi.tanggal);
	const baris = [];
	let totalDebit = 0;
	let totalKredit = 0;
	for (const item of opsi.akun) {
		const jumlah = rapikanJumlah(item.jumlah, `Saldo akun ${item.akun.nama}`);
		if (item.akun.saldo_normal === "debit") {
			baris.push({
				akun_id: item.akun.id,
				debit: jumlah
			});
			totalDebit += jumlah;
		} else {
			baris.push({
				akun_id: item.akun.id,
				kredit: jumlah
			});
			totalKredit += jumlah;
		}
	}
	const modalEksplisit = opsi.modal === void 0 ? void 0 : rapikanJumlah(opsi.modal, "Modal");
	if (modalEksplisit !== void 0) {
		baris.push({
			akun_id: modalAkun.id,
			kredit: modalEksplisit
		});
		totalKredit += modalEksplisit;
		if (totalDebit !== totalKredit) throw new BukuError("tidak_balance", `Saldo awal tidak balance: aset ${rupiah(totalDebit)}, liabilitas + modal ${rupiah(totalKredit)}. Selisih ${rupiah(totalDebit - totalKredit)}.`, {
			total_debit: totalDebit,
			total_kredit: totalKredit,
			selisih: totalDebit - totalKredit
		});
	} else {
		const selisih = totalDebit - totalKredit;
		if (selisih < 0) throw new BukuError("tidak_balance", `Hutang/ekuitas ${rupiah(totalKredit)} lebih besar daripada aset ${rupiah(totalDebit)}. Periksa lagi saldo hutang atau tambahkan saldo aset.`, {
			total_debit: totalDebit,
			total_kredit: totalKredit,
			selisih
		});
		if (selisih > 0) {
			baris.push({
				akun_id: modalAkun.id,
				kredit: selisih
			});
			totalKredit += selisih;
		}
	}
	if (totalDebit === 0) throw new BukuError("saldo_awal_kosong", "Saldo awal bernilai nol; tidak ada yang dicatat.");
	const modal = baris.filter((b) => b.akun_id === modalAkun.id).reduce((n, b) => n + (b.kredit ?? 0), 0);
	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: "saldo_awal",
		keterangan: opsi.keterangan?.trim().slice(0, 300) || "Saldo awal",
		baris,
		kunci_unik: "saldo_awal",
		oleh: opsi.oleh
	});
	catatAudit({
		usaha_id: opsi.usaha_id,
		jid: opsi.oleh,
		aksi: "jurnal:saldo_awal",
		entitas: "jurnal",
		entitas_id: hasil.jurnal.nomor,
		data: {
			akun: opsi.akun.map((a) => ({
				kode: a.akun.kode,
				jumlah: a.jumlah
			})),
			modal,
			total: totalDebit
		}
	});
	return {
		jurnal: hasil.jurnal,
		baris: hasil.baris,
		total_debit: totalDebit,
		total_kredit: totalKredit,
		modal
	};
}
var AKUN_SEBAB = {
	modal: "3101",
	pendapatan: "4103",
	beban: "6199",
	prive: "3102"
};
function sesuaikanSaldo(opsi) {
	const tanggal = validasiTanggal(opsi.tanggal);
	const jumlah = Number(opsi.jumlah_sebenarnya);
	if (!Number.isInteger(jumlah) || jumlah < 0) throw new BukuError("nominal_tidak_valid", "Jumlah sebenarnya harus bilangan bulat nol atau lebih.");
	if (jumlah > 0xe8d4a50fff) throw new BukuError("nominal_tidak_valid", "Jumlah sebenarnya melebihi batas nominal.");
	if (Number(opsi.akun.is_kas) !== 1) throw new BukuError("bukan_akun_kas", `Akun ${opsi.akun.nama} bukan akun kas/bank.`);
	const posisi = saldoAkun(opsi.usaha_id, { sampai: tanggal }).find((a) => a.id === opsi.akun.id);
	const saldoCatatan = Number(posisi?.saldo ?? 0);
	const selisih = jumlah - saldoCatatan;
	if (selisih === 0) throw new BukuError("selisih_nol", `Saldo catatan ${opsi.akun.nama} per ${tanggalPendek(tanggal)} sudah sama dengan jumlah sebenarnya (${rupiah(jumlah)}); tidak ada yang perlu disesuaikan.`);
	const positif = selisih > 0;
	if (!(positif ? opsi.sebab === "modal" || opsi.sebab === "pendapatan" : opsi.sebab === "beban" || opsi.sebab === "prive")) throw new BukuError("sebab_tidak_cocok", `Selisih ${rupiah(selisih)}: saldo sebenarnya ${positif ? "lebih besar" : "lebih kecil"} daripada catatan, jadi sebab "${opsi.sebab}" tidak masuk akal. ${positif ? "Untuk saldo bertambah, pilih modal atau pendapatan." : "Untuk saldo berkurang, pilih beban atau prive."}`);
	const lawanKode = AKUN_SEBAB[opsi.sebab];
	const lawan = akunDariKode(opsi.usaha_id, lawanKode);
	if (!lawan) throw new BukuError("akun_tidak_ada", `Akun ${lawanKode} tidak ditemukan di daftar akun usaha ini.`);
	const nilai = Math.abs(selisih);
	const baris = positif ? [{
		akun_id: opsi.akun.id,
		debit: nilai
	}, {
		akun_id: lawan.id,
		kredit: nilai
	}] : [{
		akun_id: lawan.id,
		debit: nilai
	}, {
		akun_id: opsi.akun.id,
		kredit: nilai
	}];
	const keterangan = `Penyesuaian saldo ${opsi.akun.nama} (${opsi.sebab})` + (opsi.catatan?.trim() ? `: ${opsi.catatan.trim().slice(0, 250)}` : "");
	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: "umum",
		keterangan,
		baris,
		oleh: opsi.oleh
	});
	catatAudit({
		usaha_id: opsi.usaha_id,
		jid: opsi.oleh,
		aksi: "jurnal:sesuaikan_saldo",
		entitas: "jurnal",
		entitas_id: hasil.jurnal.nomor,
		data: {
			akun: {
				kode: opsi.akun.kode,
				nama: opsi.akun.nama
			},
			saldo_catatan: saldoCatatan,
			saldo_sebenarnya: jumlah,
			selisih,
			sebab: opsi.sebab,
			lawan: lawanKode
		}
	});
	const teks = [
		`Saldo ${opsi.akun.nama} per ${tanggalPendek(tanggal)}: catatan ${rupiah(saldoCatatan)}, sebenarnya ${rupiah(jumlah)}, selisih ${rupiah(selisih)}.`,
		`Dicatat sebagai ${hasil.jurnal.nomor} dengan sebab ${opsi.sebab}.`,
		"Laporan bulan-bulan sebelumnya tidak berubah; penyesuaian ini hanya memperbaiki hitungan mulai tanggal ini."
	].join("\n");
	return {
		akun: opsi.akun,
		tanggal,
		saldo_catatan: saldoCatatan,
		saldo_sebenarnya: jumlah,
		selisih,
		sebab: opsi.sebab,
		jurnal: hasil.jurnal,
		baris: hasil.baris,
		teks
	};
}
function transferKas(opsi) {
	const jumlah = rapikanJumlah(opsi.jumlah, "Jumlah transfer");
	const biaya = opsi.biaya_admin === void 0 ? 0 : rapikanJumlah(opsi.biaya_admin, "Biaya admin");
	const dari = akunMilik(opsi.usaha_id, opsi.dari_id);
	const ke = akunMilik(opsi.usaha_id, opsi.ke_id);
	if (!dari || Number(dari.is_kas) !== 1) throw new BukuError("akun_kas_tidak_kenal", "Akun asal bukan akun kas/bank milik usaha ini.");
	if (!ke || Number(ke.is_kas) !== 1) throw new BukuError("akun_kas_tidak_kenal", "Akun tujuan bukan akun kas/bank milik usaha ini.");
	if (dari.id === ke.id) throw new BukuError("akun_sama", "Akun asal dan tujuan tidak boleh sama.");
	const baris = [{
		akun_id: ke.id,
		debit: jumlah
	}];
	let totalKredit = jumlah;
	if (biaya > 0) {
		const akunBiaya = akunDariKode(opsi.usaha_id, "6110");
		if (!akunBiaya) throw new BukuError("akun_biaya_tidak_ada", "Akun Beban Administrasi Bank (6110) tidak ditemukan.");
		baris.push({
			akun_id: akunBiaya.id,
			debit: biaya
		});
		totalKredit += biaya;
	}
	baris.push({
		akun_id: dari.id,
		kredit: totalKredit
	});
	const tanggal = validasiTanggal(opsi.tanggal);
	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: "umum",
		keterangan: opsi.keterangan?.trim().slice(0, 300) || `Transfer ${dari.nama} ke ${ke.nama}`,
		baris,
		kunci_unik: opsi.kunci_unik,
		oleh: opsi.oleh
	});
	return {
		jurnal: hasil.jurnal,
		baris: hasil.baris,
		dari,
		ke,
		jumlah,
		biaya_admin: biaya,
		sudah_ada: hasil.sudah_ada
	};
}
function temuan(kode, label, baris, batasContoh = 5) {
	return {
		kode,
		label,
		jumlah: baris.length,
		contoh: baris.slice(0, batasContoh).map((b) => String(b.nomor ?? "?"))
	};
}
function periksaBuku(usahaId, tanggal) {
	const tgl = validasiTanggal(tanggal ?? tanggalWib());
	const k = koneksiBuku();
	const balance = cekBalance(usahaId);
	const tanpaBaris = k.prepare(`SELECT j.nomor FROM jurnal j
			 WHERE j.usaha_id = ? AND j.status = 'final'
			   AND NOT EXISTS (SELECT 1 FROM jurnal_baris b WHERE b.jurnal_id = j.id)
			 ORDER BY j.id ASC`).all(usahaId);
	const tidakBalance = k.prepare(`SELECT j.nomor FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS debit, SUM(kredit) AS kredit
			       FROM jurnal_baris GROUP BY jurnal_id) t ON t.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND t.debit <> t.kredit
			 ORDER BY j.id ASC`).all(usahaId);
	const pembalikYatim = k.prepare(`SELECT nomor FROM jurnal
			 WHERE usaha_id = ? AND jenis = 'pembalik' AND reversal_dari IS NULL
			 ORDER BY id ASC`).all(usahaId);
	const koreksiYatim = k.prepare(`SELECT nomor FROM jurnal
			 WHERE usaha_id = ? AND jenis = 'koreksi' AND koreksi_dari IS NULL
			 ORDER BY id ASC`).all(usahaId);
	const duplikat = k.prepare(`SELECT MIN(j.nomor) AS nomor, COUNT(*) AS n
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.jenis IN ('masuk', 'keluar')
			   AND NOT EXISTS (SELECT 1 FROM jurnal r WHERE r.reversal_dari = j.id)
			 GROUP BY j.tanggal, j.jenis, lower(trim(j.keterangan)), t.total
			 HAVING COUNT(*) > 1
			 ORDER BY j.tanggal ASC, nomor ASC`).all(usahaId);
	const saldo = saldoAkun(usahaId, { sampai: tgl });
	const kasMinus = saldo.filter((a) => Number(a.is_kas) === 1 && a.saldo < 0);
	const terbalik = saldo.filter((a) => Number(a.is_kas) !== 1 && a.signed !== 0 && a.saldo < 0);
	const daftarTemuan = [];
	if (!balance.balance) daftarTemuan.push({
		kode: "tidak_balance",
		label: "Total debit dan kredit buku tidak sama",
		jumlah: 1,
		contoh: [`debit ${rupiah(balance.total_debit)} vs kredit ${rupiah(balance.total_kredit)}`]
	});
	if (tanpaBaris.length > 0) daftarTemuan.push(temuan("jurnal_tanpa_baris", "Jurnal tanpa baris", tanpaBaris));
	if (tidakBalance.length > 0) daftarTemuan.push(temuan("jurnal_tidak_balance", "Jurnal yang debit dan kreditnya tidak sama", tidakBalance));
	if (pembalikYatim.length > 0) daftarTemuan.push(temuan("pembalik_yatim", "Jurnal pembalik tanpa jurnal asal", pembalikYatim));
	if (koreksiYatim.length > 0) daftarTemuan.push(temuan("koreksi_yatim", "Jurnal koreksi tanpa jurnal asal", koreksiYatim));
	if (duplikat.length > 0) daftarTemuan.push(temuan("duplikat", "Transaksi yang tampak dobel", duplikat));
	if (kasMinus.length > 0) daftarTemuan.push({
		kode: "saldo_negatif",
		label: "Saldo kas/bank minus",
		jumlah: kasMinus.length,
		contoh: kasMinus.slice(0, 5).map((a) => `${a.nama}: ${rupiah(a.saldo)}`),
		saran: "Hitung uang di kas dan rekening hari ini, lalu samakan dengan sesuaikan_saldo. Tidak perlu ingat saldo di masa lalu - cukup angka hari ini."
	});
	if (terbalik.length > 0) daftarTemuan.push({
		kode: "saldo_terbalik",
		label: "Saldo akun di sisi yang tidak wajar",
		jumlah: terbalik.length,
		contoh: terbalik.slice(0, 5).map((a) => `${a.nama}: ${rupiah(a.saldo)}`)
	});
	const bersih = daftarTemuan.length === 0;
	return {
		tanggal: tgl,
		bersih,
		balance,
		temuan: daftarTemuan,
		teks: bersih ? [`Pemeriksaan buku per ${tanggalPendek(tgl)}: bersih.`, `Debit = kredit = ${rupiah(balance.total_debit)}; ${balance.jumlah_jurnal} jurnal.`].join("\n") : [
			`Pemeriksaan buku per ${tanggalPendek(tgl)}: ${daftarTemuan.length} jenis temuan.`,
			`Debit ${rupiah(balance.total_debit)}; kredit ${rupiah(balance.total_kredit)}; jurnal ${balance.jumlah_jurnal}.`,
			...daftarTemuan.map((t) => `- ${t.label}: ${t.jumlah} (${t.contoh.join(", ") || "-"})`)
		].join("\n")
	};
}
function stempelWaktu(d = /* @__PURE__ */ new Date()) {
	const b = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Jakarta",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23"
	}).formatToParts(d).reduce((akumulasi, bagian) => {
		akumulasi[bagian.type] = bagian.value;
		return akumulasi;
	}, {});
	return `${b.year}${b.month}${b.day}-${b.hour}${b.minute}${b.second}`;
}
function backupBuku() {
	const dir = resolve(process.cwd(), "data", "backup");
	mkdirSync(dir, { recursive: true });
	const dasar = `pembukuan-${stempelWaktu()}`;
	let nama = `${dasar}.db`;
	for (let i = 2; existsSync(resolve(dir, nama)); i += 1) nama = `${dasar}-${i}.db`;
	const jalur = resolve(dir, nama);
	const untukSql = jalur.replace(/\\/g, "/").replace(/'/g, "''");
	koneksiBuku().exec(`VACUUM INTO '${untukSql}'`);
	let ukuran = 0;
	try {
		ukuran = statSync(jalur).size;
	} catch {
		ukuran = 0;
	}
	const berkas = readdirSync(dir).filter((f) => /^pembukuan-\d{8}-\d{6}(-\d+)?\.db$/.test(f)).sort().reverse();
	let dihapus = 0;
	for (const lama of berkas.slice(30)) try {
		unlinkSync(resolve(dir, lama));
		dihapus += 1;
	} catch {}
	const waktu = waktuIso();
	catatAudit({
		usaha_id: null,
		jid: null,
		aksi: "buku:backup",
		entitas: "berkas",
		entitas_id: nama,
		data: {
			ukuran,
			dihapus
		}
	});
	return {
		berkas: `data/backup/${nama}`,
		ukuran,
		waktu,
		dihapus,
		teks: `Backup buku dibuat: ${nama} (${Math.round(ukuran / 1024)} KB). ${dihapus} backup lama dihapus.`
	};
}
// src/buku/dokumen.ts
function slugBerkas(teks, batas = 40) {
	return (teks.normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "usaha").slice(0, batas);
}
var JUDUL_BERKAS = {
	rekap_harian: "Rekap-Harian",
	rekap_periode: "Rekap-Periode",
	laba_rugi: "Laba-Rugi",
	neraca: "Neraca",
	arus_kas: "Arus-Kas",
	buku_besar: "Buku-Besar",
	daftar_jurnal: "Daftar-Jurnal",
	rincian_jurnal: "Rincian-Jurnal",
	rekap_gaji: "Rekap-Gaji",
	riwayat: "Riwayat-Transaksi",
	lengkap: "Rekap"
};
function periodeBerkas(jenis, dari, sampai, tanggal) {
	if (jenis === "rekap_harian" || jenis === "neraca") return tanggal ?? dari;
	if (dari.slice(0, 7) === sampai.slice(0, 7) && dari.endsWith("-01")) {
		const akhir = new Date(Date.UTC(Number(sampai.slice(0, 4)), Number(sampai.slice(5, 7)), 0)).getUTCDate();
		if (Number(sampai.slice(8, 10)) === akhir) return dari.slice(0, 7);
	}
	if (dari === sampai) return dari;
	return `${dari}_${sampai}`;
}
function stempelBerkas(d = /* @__PURE__ */ new Date()) {
	const bagian = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Jakarta",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23"
	}).formatToParts(d).reduce((akumulasi, b) => {
		akumulasi[b.type] = b.value;
		return akumulasi;
	}, {});
	return `${bagian.year}${bagian.month}${bagian.day}-${bagian.hour}${bagian.minute}`;
}
function jamBerkas(d = /* @__PURE__ */ new Date()) {
	const stempel = stempelBerkas(d);
	return `${stempel.slice(-4, -2)}:${stempel.slice(-2)}`;
}
function dasar(opsi) {
	const periode = periodeBerkas(opsi.jenis, opsi.dari, opsi.sampai, opsi.tanggal);
	return {
		jenis: opsi.jenis,
		judul: opsi.judul,
		usaha: opsi.usaha,
		periode: opsi.periode,
		dibuat: `${tanggalPanjang(tanggalWib())} ${jamBerkas()} WIB`,
		ringkasan: opsi.ringkasan,
		tabel: opsi.tabel,
		catatan: opsi.catatan ?? [],
		namaBerkas: `${JUDUL_BERKAS[opsi.jenis] ?? "Laporan"}_${periode}_${slugBerkas(opsi.usaha)}`
	};
}
function tabelRiwayatPenuh(namaUsaha, h) {
	const baris = h.transaksi.map((t) => [
		t.nomor,
		tanggalPendek(t.tanggal),
		t.jenis,
		t.keterangan,
		t.jumlah,
		t.akun_kas.join(", ") || "-",
		t.lawan.join(", ") || "-",
		...t.dibalik_oleh ? [`dibalik ${t.dibalik_oleh}`] : t.dikoreksi_oleh ? [`dikoreksi ${t.dikoreksi_oleh}`] : [""]
	]);
	return {
		judul: `Seluruh Transaksi — ${namaUsaha}`,
		kolom: [
			{
				label: "Nomor",
				lebar: 1.2
			},
			{ label: "Tanggal" },
			{ label: "Jenis" },
			{
				label: "Keterangan",
				lebar: 2.4
			},
			{
				label: "Nilai",
				rata: "kanan",
				jenis: "angka"
			},
			{
				label: "Kas/Bank",
				lebar: 1.2
			},
			{
				label: "Lawan",
				lebar: 1.8
			},
			{
				label: "Status",
				lebar: 1.2
			}
		],
		baris,
		catatan: h.jumlah === 0 ? "Belum ada transaksi yang tercatat di buku ini." : h.dipotong ? `Ditampilkan ${h.transaksi.length} dari ${h.jumlah} transaksi (batas ${h.batas}). Sisanya bisa dilihat lewat laporan Daftar Jurnal dengan periode lebih sempit.` : void 0
	};
}
function dokumenRekapHarian(namaUsaha, h) {
	return dasar({
		jenis: "rekap_harian",
		judul: "Rekap Harian",
		usaha: namaUsaha,
		periode: tanggalPanjang(h.tanggal),
		ringkasan: [
			{
				label: "Masuk",
				nilai: rupiah(h.masuk),
				angka: h.masuk
			},
			{
				label: "Keluar",
				nilai: rupiah(h.keluar),
				angka: h.keluar
			},
			{
				label: "Sisa kas",
				nilai: rupiah(h.sisa),
				angka: h.sisa
			},
			{
				label: "Transaksi",
				nilai: String(h.jumlah_transaksi),
				angka: h.jumlah_transaksi
			},
			...h.pengeluaran_terbesar ? [{
				label: "Pengeluaran terbesar",
				nilai: `${h.pengeluaran_terbesar.nama} ${rupiah(h.pengeluaran_terbesar.jumlah)}`,
				angka: h.pengeluaran_terbesar.jumlah
			}] : []
		],
		tabel: [{
			judul: "Transaksi",
			kolom: [
				{ label: "Nomor" },
				{ label: "Tanggal" },
				{ label: "Arah" },
				{
					label: "Nominal",
					rata: "kanan",
					jenis: "angka"
				},
				{ label: "Kas/Bank" },
				{
					label: "Keterangan",
					lebar: 2
				}
			],
			baris: h.daftar.map((d) => [
				d.nomor,
				tanggalPendek(h.tanggal),
				d.arah,
				d.nominal,
				d.akun_kas.join(", ") || "-",
				d.keterangan
			]),
			catatan: h.daftar.length === 0 ? "Belum ada transaksi kas pada hari ini." : void 0
		}],
		dari: h.tanggal,
		sampai: h.tanggal,
		tanggal: h.tanggal
	});
}
function dokumenRekapPeriode(namaUsaha, h) {
	return dasar({
		jenis: "rekap_periode",
		judul: "Rekap Periode",
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{
				label: "Masuk",
				nilai: rupiah(h.masuk),
				angka: h.masuk
			},
			{
				label: "Keluar",
				nilai: rupiah(h.keluar),
				angka: h.keluar
			},
			{
				label: "Neto",
				nilai: rupiah(h.neto),
				angka: h.neto
			},
			{
				label: "Sisa kas",
				nilai: rupiah(h.sisa),
				angka: h.sisa
			},
			{
				label: "Transaksi",
				nilai: String(h.jumlah_transaksi),
				angka: h.jumlah_transaksi
			}
		],
		tabel: [{
			judul: "Pendapatan per akun",
			kolom: [
				{ label: "Kode" },
				{
					label: "Akun",
					lebar: 2
				},
				{
					label: "Jumlah",
					rata: "kanan",
					jenis: "angka"
				}
			],
			baris: h.pendapatan.map((x) => [
				x.kode,
				x.nama,
				x.jumlah
			]),
			catatan: h.pendapatan.length === 0 ? "Tidak ada pendapatan pada periode ini." : void 0
		}, {
			judul: "Beban dan HPP per akun",
			kolom: [
				{ label: "Kode" },
				{
					label: "Akun",
					lebar: 2
				},
				{
					label: "Jumlah",
					rata: "kanan",
					jenis: "angka"
				}
			],
			baris: h.beban.map((x) => [
				x.kode,
				x.nama,
				x.jumlah
			]),
			catatan: h.beban.length === 0 ? "Tidak ada beban pada periode ini." : void 0
		}],
		dari: h.dari,
		sampai: h.sampai
	});
}
function dokumenLabaRugi(namaUsaha, h) {
	return dasar({
		jenis: "laba_rugi",
		judul: "Laba Rugi",
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{
				label: "Pendapatan",
				nilai: rupiah(h.pendapatan),
				angka: h.pendapatan
			},
			{
				label: "HPP",
				nilai: rupiah(h.hpp),
				angka: h.hpp
			},
			{
				label: "Laba kotor",
				nilai: rupiah(h.laba_kotor),
				angka: h.laba_kotor
			},
			{
				label: "Beban",
				nilai: rupiah(h.beban),
				angka: h.beban
			},
			{
				label: "Laba operasi",
				nilai: rupiah(h.laba_operasi),
				angka: h.laba_operasi
			},
			{
				label: "Laba bersih",
				nilai: rupiah(h.laba_bersih),
				angka: h.laba_bersih
			}
		],
		tabel: [
			{
				judul: "Pendapatan",
				kolom: [
					{ label: "Kode" },
					{
						label: "Akun",
						lebar: 2
					},
					{
						label: "Jumlah",
						rata: "kanan",
						jenis: "angka"
					}
				],
				baris: [...h.pendapatan_akun.map((x) => [
					x.kode,
					x.nama,
					x.jumlah
				]), [
					"",
					"Total pendapatan",
					h.pendapatan
				]]
			},
			{
				judul: "Harga Pokok Penjualan",
				kolom: [
					{ label: "Kode" },
					{
						label: "Akun",
						lebar: 2
					},
					{
						label: "Jumlah",
						rata: "kanan",
						jenis: "angka"
					}
				],
				baris: h.hpp_akun.map((x) => [
					x.kode,
					x.nama,
					x.jumlah
				]),
				catatan: h.hpp_akun.length === 0 ? "Tidak ada HPP pada periode ini." : void 0
			},
			{
				judul: "Beban",
				kolom: [
					{ label: "Kode" },
					{
						label: "Akun",
						lebar: 2
					},
					{
						label: "Jumlah",
						rata: "kanan",
						jenis: "angka"
					}
				],
				baris: [...h.beban_akun.map((x) => [
					x.kode,
					x.nama,
					x.jumlah
				]), [
					"",
					"Total beban",
					h.beban
				]]
			}
		],
		catatan: [...h.ada_data ? [] : ["Belum ada transaksi pada periode ini."], `Laba bersih: ${terbilangRupiah(h.laba_bersih)}.`],
		dari: h.dari,
		sampai: h.sampai
	});
}
function dokumenNeraca(namaUsaha, h) {
	return dasar({
		jenis: "neraca",
		judul: "Neraca",
		usaha: namaUsaha,
		periode: `Per ${tanggalPanjang(h.tanggal)}`,
		ringkasan: [
			{
				label: "Total aset",
				nilai: rupiah(h.total_aset),
				angka: h.total_aset
			},
			{
				label: "Total liabilitas",
				nilai: rupiah(h.total_liabilitas),
				angka: h.total_liabilitas
			},
			{
				label: "Total ekuitas",
				nilai: rupiah(h.total_ekuitas),
				angka: h.total_ekuitas
			},
			{
				label: "Seimbang",
				nilai: h.balance ? "ya" : `tidak (selisih ${rupiah(h.selisih)})`
			}
		],
		tabel: [
			{
				judul: "Aset Lancar",
				kolom: [
					{ label: "Kode" },
					{
						label: "Akun",
						lebar: 2
					},
					{
						label: "Jumlah",
						rata: "kanan",
						jenis: "angka"
					}
				],
				baris: [...h.aset_lancar.map((x) => [
					x.kode,
					x.nama,
					x.jumlah
				]), [
					"",
					"Total aset lancar",
					h.aset_lancar.reduce((n, x) => n + x.jumlah, 0)
				]]
			},
			{
				judul: "Aset Tetap",
				kolom: [
					{ label: "Kode" },
					{
						label: "Akun",
						lebar: 2
					},
					{
						label: "Jumlah",
						rata: "kanan",
						jenis: "angka"
					}
				],
				baris: [...h.aset_tetap.map((x) => [
					x.kode,
					x.nama,
					x.jumlah
				]), [
					"",
					"Total aset tetap",
					h.aset_tetap.reduce((n, x) => n + x.jumlah, 0)
				]],
				catatan: h.aset_tetap.length === 0 ? "Belum ada aset tetap." : void 0
			},
			{
				judul: "Liabilitas",
				kolom: [
					{ label: "Kode" },
					{
						label: "Akun",
						lebar: 2
					},
					{
						label: "Jumlah",
						rata: "kanan",
						jenis: "angka"
					}
				],
				baris: [...h.liabilitas.map((x) => [
					x.kode,
					x.nama,
					x.jumlah
				]), [
					"",
					"Total liabilitas",
					h.total_liabilitas
				]],
				catatan: h.liabilitas.length === 0 ? "Tidak ada liabilitas." : void 0
			},
			{
				judul: "Ekuitas",
				kolom: [
					{ label: "Kode" },
					{
						label: "Akun",
						lebar: 2
					},
					{
						label: "Jumlah",
						rata: "kanan",
						jenis: "angka"
					}
				],
				baris: [
					...h.ekuitas.map((x) => [
						x.kode,
						x.nama,
						x.jumlah
					]),
					[
						"",
						"Laba berjalan (belum ditutup)",
						h.laba_berjalan
					],
					[
						"",
						"Total ekuitas",
						h.total_ekuitas
					]
				]
			}
		],
		catatan: h.balance ? [`Total aset = liabilitas + ekuitas = ${rupiah(h.total_aset)}.`] : [`Neraca tidak seimbang, selisih ${rupiah(h.selisih)}.`],
		dari: h.tanggal,
		sampai: h.tanggal,
		tanggal: h.tanggal
	});
}
function dokumenArusKas(namaUsaha, h) {
	const baris = [
		[
			"Operasi",
			h.operasi.masuk,
			h.operasi.keluar,
			h.operasi.neto
		],
		[
			"Investasi",
			h.investasi.masuk,
			h.investasi.keluar,
			h.investasi.neto
		],
		[
			"Pendanaan",
			h.pendanaan.masuk,
			h.pendanaan.keluar,
			h.pendanaan.neto
		],
		[
			"Total",
			h.masuk,
			h.keluar,
			h.neto
		]
	];
	return dasar({
		jenis: "arus_kas",
		judul: "Arus Kas",
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{
				label: "Saldo awal",
				nilai: rupiah(h.saldo_awal),
				angka: h.saldo_awal
			},
			{
				label: "Kenaikan kas",
				nilai: rupiah(h.neto),
				angka: h.neto
			},
			{
				label: "Saldo akhir",
				nilai: rupiah(h.saldo_akhir),
				angka: h.saldo_akhir
			}
		],
		tabel: [{
			judul: "Arus Kas per Kategori",
			kolom: [
				{
					label: "Kategori",
					lebar: 2
				},
				{
					label: "Masuk",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Keluar",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Neto",
					rata: "kanan",
					jenis: "angka"
				}
			],
			baris
		}],
		catatan: h.selisih === 0 ? [`Saldo akhir cocok dengan buku kas: ${rupiah(h.saldo_akhir)}.`] : [`Ada selisih pemeriksaan ${rupiah(h.selisih)}.`],
		dari: h.dari,
		sampai: h.sampai
	});
}
function dokumenBukuBesar(namaUsaha, h) {
	return dasar({
		jenis: "buku_besar",
		judul: `Buku Besar ${h.akun.nama}`,
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{
				label: "Saldo awal",
				nilai: rupiah(h.saldo_awal),
				angka: h.saldo_awal
			},
			{
				label: "Total debit",
				nilai: rupiah(h.total_debit),
				angka: h.total_debit
			},
			{
				label: "Total kredit",
				nilai: rupiah(h.total_kredit),
				angka: h.total_kredit
			},
			{
				label: "Saldo akhir",
				nilai: rupiah(h.saldo_akhir),
				angka: h.saldo_akhir
			}
		],
		tabel: [{
			judul: `${h.akun.nama} (${h.akun.kode})`,
			kolom: [
				{ label: "Nomor" },
				{ label: "Tanggal" },
				{
					label: "Keterangan",
					lebar: 2
				},
				{
					label: "Debit",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Kredit",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Saldo",
					rata: "kanan",
					jenis: "angka"
				}
			],
			baris: h.mutasi.map((m) => [
				m.nomor,
				tanggalPendek(m.tanggal),
				m.keterangan,
				m.debit,
				m.kredit,
				m.saldo
			]),
			catatan: h.mutasi.length === 0 ? "Tidak ada mutasi pada periode ini." : void 0
		}],
		catatan: h.dipotong ? ["Daftar dipotong; lihat file untuk seluruh mutasi."] : [],
		dari: h.dari,
		sampai: h.sampai
	});
}
function dokumenDaftarJurnal(namaUsaha, h) {
	const totalNilai = h.jurnal.reduce((n, j) => n + j.nilai, 0);
	const perluStatus = h.jurnal.some((j) => j.dibalik_oleh || j.dikoreksi_oleh);
	const statusDari = (j) => j.dibalik_oleh ? `dibalik ${j.dibalik_oleh}` : j.dikoreksi_oleh ? `dikoreksi ${j.dikoreksi_oleh}` : "";
	const lawanRingkas = (lawan) => {
		if (lawan.length === 0) return "-";
		if (lawan.length <= 2) return lawan.join(", ");
		return `${lawan.slice(0, 2).join(", ")} +${lawan.length - 2}`;
	};
	return dasar({
		jenis: "daftar_jurnal",
		judul: "Daftar Jurnal",
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{
				label: "Jumlah jurnal",
				nilai: String(h.jumlah_total),
				angka: h.jumlah_total
			},
			{
				label: "Total nilai",
				nilai: rupiah(totalNilai),
				angka: totalNilai
			},
			...h.jumlah < h.jumlah_total ? [{
				label: "Jurnal ditampilkan",
				nilai: String(h.jumlah),
				angka: h.jumlah
			}] : []
		],
		tabel: [{
			judul: "Jurnal",
			kolom: [
				{
					label: "Nomor",
					lebar: 1.4
				},
				{ label: "Tanggal" },
				{ label: "Jenis" },
				{
					label: "Keterangan",
					lebar: 2.4
				},
				{
					label: "Kas/Bank",
					lebar: 1.2
				},
				{
					label: "Akun lawan",
					lebar: 1.6
				},
				{
					label: "Nilai",
					rata: "kanan",
					jenis: "angka"
				},
				...perluStatus ? [{ label: "Status" }] : []
			],
			baris: [...h.jurnal].sort((a, b) => a.tanggal === b.tanggal ? a.nomor.localeCompare(b.nomor) : a.tanggal.localeCompare(b.tanggal)).map((j) => [
				j.nomor,
				tanggalPendek(j.tanggal),
				j.jenis,
				j.keterangan,
				j.akun_kas.join(", ") || "-",
				lawanRingkas(j.lawan),
				j.nilai,
				...perluStatus ? [statusDari(j)] : []
			]),
			catatan: h.jurnal.length === 0 ? "Belum ada jurnal pada periode ini." : void 0
		}],
		catatan: h.dipotong ? [`Ditampilkan ${h.jumlah} dari ${h.jumlah_total} jurnal.`] : [],
		dari: h.dari,
		sampai: h.sampai
	});
}
function dokumenRincianJurnal(namaUsaha, h) {
	const totalDebit = h.baris.reduce((n, b) => n + b.debit, 0);
	const totalKredit = h.baris.reduce((n, b) => n + b.kredit, 0);
	return dasar({
		jenis: "rincian_jurnal",
		judul: "Rincian Jurnal",
		usaha: namaUsaha,
		periode: periodeTeks(h.dari, h.sampai),
		ringkasan: [
			{
				label: "Jumlah baris",
				nilai: String(h.jumlah),
				angka: h.jumlah
			},
			{
				label: "Total debit",
				nilai: rupiah(totalDebit),
				angka: totalDebit
			},
			{
				label: "Total kredit",
				nilai: rupiah(totalKredit),
				angka: totalKredit
			}
		],
		tabel: [{
			judul: "Rincian",
			kolom: [
				{ label: "Tanggal" },
				{
					label: "Nomor",
					lebar: 1.4
				},
				{
					label: "Keterangan",
					lebar: 2.4
				},
				{ label: "Kode akun" },
				{
					label: "Nama akun",
					lebar: 1.8
				},
				{
					label: "Debit",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Kredit",
					rata: "kanan",
					jenis: "angka"
				}
			],
			baris: h.baris.map((b) => [
				tanggalPendek(b.tanggal),
				b.nomor,
				b.keterangan,
				b.kode_akun,
				b.nama_akun,
				b.debit,
				b.kredit
			]),
			catatan: h.baris.length === 0 ? "Belum ada baris jurnal pada periode ini." : void 0
		}],
		catatan: ["Debit dan kredit selalu seimbang karena berasal dari jurnal yang sama.", ...h.dipotong ? ["Rincian dipotong; persempit periode untuk melihat seluruhnya."] : []],
		dari: h.dari,
		sampai: h.sampai
	});
}
function dokumenRiwayat(namaUsaha, h) {
	const totalNilai = h.transaksi.reduce((n, t) => n + t.jumlah, 0);
	return dasar({
		jenis: "riwayat",
		judul: "Seluruh Transaksi",
		usaha: namaUsaha,
		periode: h.dari && h.sampai ? periodeTeks(h.dari, h.sampai) : "seluruh catatan",
		ringkasan: [
			{
				label: "Jumlah transaksi",
				nilai: String(h.jumlah),
				angka: h.jumlah
			},
			{
				label: "Baris di berkas",
				nilai: String(h.transaksi.length),
				angka: h.transaksi.length
			},
			{
				label: "Total nilai",
				nilai: rupiah(totalNilai),
				angka: totalNilai
			}
		],
		tabel: [tabelRiwayatPenuh(namaUsaha, h)],
		catatan: ["Berkas ini memuat seluruh catatan buku, bukan hanya periode tertentu.", ...h.dipotong ? [`Ditampilkan ${h.transaksi.length} dari ${h.jumlah} transaksi (batas ${h.batas}).`] : []],
		dari: h.dari ?? tanggalWib(),
		sampai: h.sampai ?? tanggalWib()
	});
}
function dokumenPembukuanLengkap(namaUsaha, h, ringkasanTambahan = [], tabelTambahan = [], catatanTambahan = []) {
	const totalNilai = h.transaksi.reduce((n, t) => n + t.jumlah, 0);
	return dasar({
		jenis: "lengkap",
		judul: "Rekap Pembukuan",
		usaha: namaUsaha,
		periode: h.dari && h.sampai ? periodeTeks(h.dari, h.sampai) : "seluruh catatan",
		ringkasan: [
			{
				label: "Jumlah transaksi",
				nilai: String(h.jumlah),
				angka: h.jumlah
			},
			{
				label: "Baris di berkas",
				nilai: String(h.transaksi.length),
				angka: h.transaksi.length
			},
			{
				label: "Total nilai",
				nilai: rupiah(totalNilai),
				angka: totalNilai
			},
			...ringkasanTambahan
		],
		tabel: [tabelRiwayatPenuh(namaUsaha, h), ...tabelTambahan],
		catatan: [
			"Berkas ini memuat seluruh catatan buku, bukan hanya satu hari atau satu periode.",
			...h.dipotong ? [`Ditampilkan ${h.transaksi.length} dari ${h.jumlah} transaksi (batas ${h.batas}).`] : [],
			...catatanTambahan
		],
		dari: h.dari ?? tanggalWib(),
		sampai: h.sampai ?? tanggalWib()
	});
}
function dokumenRekapGaji(namaUsaha, h) {
	const baris = h.baris.map((b) => [
		b.nama,
		b.hari_hadir,
		b.hari_alfa,
		b.jam_lembur,
		b.gaji_pokok,
		b.tunjangan,
		b.bruto,
		b.bruto - b.neto,
		b.neto
	]);
	baris.push([
		"TOTAL",
		"",
		"",
		"",
		"",
		"",
		h.total_bruto,
		h.total_potongan,
		h.total_neto
	]);
	return dasar({
		jenis: "rekap_gaji",
		judul: h.final ? "Rekap Gaji" : "Rekap Gaji (PRATINJAU)",
		usaha: namaUsaha,
		periode: bulanPanjang(h.periode),
		ringkasan: [
			{
				label: "Jumlah karyawan",
				nilai: String(h.baris.length),
				angka: h.baris.length
			},
			{
				label: "Total bruto",
				nilai: rupiah(h.total_bruto),
				angka: h.total_bruto
			},
			{
				label: "Total potongan",
				nilai: rupiah(h.total_potongan),
				angka: h.total_potongan
			},
			{
				label: "Total neto",
				nilai: rupiah(h.total_neto),
				angka: h.total_neto
			}
		],
		tabel: [{
			judul: "Rekap Gaji",
			kolom: [
				{
					label: "Nama",
					lebar: 2
				},
				{
					label: "Hadir",
					rata: "kanan"
				},
				{
					label: "Alfa",
					rata: "kanan"
				},
				{
					label: "Lembur",
					rata: "kanan"
				},
				{
					label: "Gaji pokok",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Tunjangan",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Bruto",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Potongan",
					rata: "kanan",
					jenis: "angka"
				},
				{
					label: "Neto",
					rata: "kanan",
					jenis: "angka"
				}
			],
			baris,
			catatan: h.baris.length === 0 ? "Belum ada karyawan pada periode ini." : void 0
		}],
		catatan: [...h.final ? [`Gaji sudah final${h.nomor ? ` (${h.nomor})` : ""}.`] : ["Bulan ini belum difinalkan. Angka di atas masih bisa berubah."], "BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi."],
		dari: `${h.periode}-01`,
		sampai: akhirBulan(`${h.periode}-01`)
	});
}
// src/buku/pengguna.ts
var PERAN_DAPAT_DITAMBAH = [
	"admin",
	"akuntan",
	"karyawan"
];
function normalisasiNomor(teks) {
	const isi = teks.trim();
	if (!isi) throw new BukuError("nomor_tidak_valid", "Nomor WhatsApp wajib diisi.");
	let nomor = (isi.includes("@") ? isi.split("@")[0] ?? "" : isi).replace(/\D/g, "");
	if (nomor.startsWith("0")) nomor = `62${nomor.slice(1)}`;
	else if (nomor.startsWith("8")) nomor = `62${nomor}`;
	if (!/^62\d{8,13}$/.test(nomor)) throw new BukuError("nomor_tidak_valid", `Nomor "${isi}" tidak dikenali. Pakai nomor WhatsApp Indonesia, misalnya 08123456789 atau 628123456789.`);
	return {
		nomor,
		jid: `${nomor}@s.whatsapp.net`
	};
}
function samarkanNomor(jid) {
	const nomor = jid.split("@")[0] ?? jid;
	if (nomor.length <= 7) return nomor;
	return `${nomor.slice(0, 4)}****${nomor.slice(-3)}`;
}
function tambahPengguna(usahaId, oleh, masukan) {
	const { jid, nomor } = normalisasiNomor(masukan.nomor);
	const peran = masukan.peran;
	if (peran === "pemilik") throw new BukuError("peran_tidak_diizinkan", "Peran pemilik tidak bisa ditambahkan. Satu usaha hanya punya satu pemilik.");
	if (!PERAN_DAPAT_DITAMBAH.includes(peran)) throw new BukuError("peran_tidak_diizinkan", `Peran "${peran}" tidak dikenal. Pilihan: ${PERAN_DAPAT_DITAMBAH.join(", ")}.`);
	const usaha = ambilUsaha(usahaId);
	if (!usaha) throw new BukuError("usaha_tidak_ada", "Usaha tidak ditemukan.");
	if (usaha.pemilik_jid === jid) throw new BukuError("sudah_pemilik", "Nomor itu sudah menjadi pemilik usaha ini.");
	const nama = masukan.nama?.trim().slice(0, 80) || null;
	const k = koneksiBuku();
	const lama = k.prepare("SELECT * FROM pengguna WHERE usaha_id = ? AND jid = ?").get(usahaId, jid);
	return denganTransaksi(() => {
		if (lama) k.prepare("UPDATE pengguna SET nama = COALESCE(?, nama), peran = ?, aktif = 1 WHERE usaha_id = ? AND jid = ?").run(nama, peran, usahaId, jid);
		else k.prepare(`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
				 VALUES (?, ?, ?, ?, 1, 0, ?)`).run(usahaId, jid, nama, peran, waktuIso());
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: lama ? "pengguna:ubah" : "pengguna:tambah",
			entitas: "pengguna",
			entitas_id: jid,
			data: {
				sebelum: lama ? {
					nama: lama.nama,
					peran: lama.peran,
					aktif: lama.aktif
				} : null,
				sesudah: {
					nama,
					peran,
					aktif: 1
				}
			}
		});
		return {
			jid,
			nomor,
			nama: nama ?? "",
			peran,
			sudah_ada: Boolean(lama),
			teks: lama ? `Akses ${nomor} diperbarui menjadi ${peran}${nama ? ` (${nama})` : ""}.` : `${nomor} sekarang terdaftar sebagai ${peran}${nama ? ` (${nama})` : ""}.`
		};
	});
}
function daftarPengguna(usahaId) {
	return koneksiBuku().prepare("SELECT * FROM pengguna WHERE usaha_id = ? ORDER BY dibuat ASC, jid ASC").all(usahaId);
}
function angkaSatu(kueri, ...args) {
	const baris = koneksiBuku().prepare(kueri).get(...args);
	return Number(baris?.n ?? 0);
}
function lihatUsaha(pengguna) {
	const u = pengguna.usaha;
	const kas = saldoKas(u.id, tanggalWib());
	const pengaturanKas = koneksiBuku().prepare("SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = 'kas_default'").get(u.id);
	const jumlahAkun = angkaSatu("SELECT COUNT(*) AS n FROM akun WHERE usaha_id = ? AND aktif = 1", u.id);
	const jumlahKategori = angkaSatu("SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ? AND aktif = 1", u.id);
	const jumlahJurnal = angkaSatu("SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final'", u.id);
	const jumlahPengguna = angkaSatu("SELECT COUNT(*) AS n FROM pengguna WHERE usaha_id = ? AND aktif = 1", u.id);
	const jadwalAktif = angkaSatu("SELECT COUNT(*) AS n FROM jadwal_buku WHERE usaha_id = ? AND aktif = 1", u.id);
	const teks = [
		`Usaha "${u.nama}"`,
		`Jenis: ${u.jenis_usaha}; ${u.pkp ? "PKP" : "bukan PKP"}${u.npwp ? `; NPWP ${u.npwp}` : ""}`,
		`Peran nomor ini: ${pengguna.peran}`,
		`Akun aktif: ${jumlahAkun}; kategori: ${jumlahKategori}; jurnal: ${jumlahJurnal}`,
		`Pengguna terdaftar: ${jumlahPengguna}; jadwal aktif: ${jadwalAktif}`,
		`Kas default: ${pengaturanKas?.nilai ?? "-"}`,
		`Saldo kas sekarang: ${rupiah(kas.total)}`,
		...kas.per_akun.map((a) => `- ${a.nama}: ${rupiah(a.saldo)}`)
	].join("\n");
	return {
		nama: u.nama,
		jenis_usaha: u.jenis_usaha,
		pkp: Boolean(u.pkp),
		npwp: u.npwp,
		zona: u.zona,
		tahun_buku_mulai: u.tahun_buku_mulai,
		peran: pengguna.peran,
		kas_default: pengaturanKas?.nilai ?? "",
		jumlah_akun: jumlahAkun,
		jumlah_kategori: jumlahKategori,
		jumlah_jurnal: jumlahJurnal,
		jumlah_pengguna: jumlahPengguna,
		saldo_kas: kas.total,
		per_akun_kas: kas.per_akun.map((a) => ({
			nama: a.nama,
			saldo: a.saldo
		})),
		jadwal_aktif: jadwalAktif,
		teks
	};
}
function statusSetup(usahaId) {
	const u = ambilUsaha(usahaId);
	if (!u) throw new BukuError("usaha_tidak_ada", "Usaha tidak ditemukan.");
	const kasDefaultKode = koneksiBuku().prepare("SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = 'kas_default'").get(usahaId);
	const akunKas = koneksiBuku().prepare("SELECT kode, nama FROM akun WHERE usaha_id = ? AND is_kas = 1 AND aktif = 1").all(usahaId);
	const jumlahKategori = angkaSatu("SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ? AND aktif = 1", usahaId);
	const jumlahJurnal = angkaSatu("SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ? AND status = 'final'", usahaId);
	const saldoAwal = koneksiBuku().prepare("SELECT nomor FROM jurnal WHERE usaha_id = ? AND kunci_unik = 'saldo_awal' LIMIT 1").get(usahaId);
	const jumlahPengguna = angkaSatu("SELECT COUNT(*) AS n FROM pengguna WHERE usaha_id = ? AND aktif = 1", usahaId);
	const jumlahPeriodeTutup = angkaSatu("SELECT COUNT(*) AS n FROM periode WHERE usaha_id = ? AND status = 'tertutup'", usahaId);
	const jadwalAktif = angkaSatu("SELECT COUNT(*) AS n FROM jadwal_buku WHERE usaha_id = ? AND aktif = 1", usahaId);
	const wajib = [
		{
			kode: "usaha",
			label: "Profil usaha sudah dibuat",
			selesai: true
		},
		{
			kode: "kas",
			label: "Akun kas/bank tersedia",
			selesai: akunKas.length > 0 && Boolean(kasDefaultKode?.nilai),
			saran: akunKas.length === 0 ? "Belum ada akun kas. Seed COA mungkin belum jalan." : void 0
		},
		{
			kode: "kategori",
			label: "Kategori pemasukan/pengeluaran tersedia",
			selesai: jumlahKategori > 0
		},
		{
			kode: "saldo_awal",
			label: "Saldo awal atau transaksi pertama sudah dicatat",
			selesai: Boolean(saldoAwal?.nomor) || jumlahJurnal > 0,
			saran: Boolean(saldoAwal?.nomor) || jumlahJurnal > 0 ? void 0 : "Tanyakan berapa uang di kas/bank sekarang, lalu catat sebagai saldo awal."
		}
	];
	const disarankan = [
		{
			kode: "pengguna_lain",
			label: "Ada admin/akuntan yang membantu",
			selesai: jumlahPengguna > 1,
			saran: jumlahPengguna > 1 ? void 0 : "Pemilik bisa menambah admin atau akuntan dengan tambah_pengguna."
		},
		{
			kode: "periode",
			label: "Bulan lalu sudah ditutup",
			selesai: jumlahPeriodeTutup > 0,
			saran: jumlahPeriodeTutup > 0 ? void 0 : "Setelah pembukuan sebulan lengkap, tutup bukunya dengan tutup_buku."
		},
		{
			kode: "jadwal",
			label: "Rekap harian otomatis aktif",
			selesai: jadwalAktif > 0,
			saran: jadwalAktif > 0 ? void 0 : "Nyalakan rekap harian 20:00 dengan jadwalkan_laporan."
		}
	];
	const lengkap = wajib.every((i) => i.selesai);
	const tanda = (i) => `${i.selesai ? "[x]" : "[ ]"} ${i.label}${i.saran ? ` — ${i.saran}` : ""}`;
	return {
		lengkap,
		wajib,
		disarankan,
		teks: [
			`Status setup usaha "${u.nama}" (${lengkap ? "lengkap" : "belum lengkap"})`,
			"",
			"Wajib:",
			...wajib.map(tanda),
			"",
			"Disarankan:",
			...disarankan.map(tanda)
		].join("\n")
	};
}
var BPJS_PEMBERI_BP = 1024;
var BATAS_UPAH_BPJS = 1e7;
var MAKS_NOMINAL = 0xe8d4a50fff;
var MAKS_HARI_ALFA = 31;
var KODE_KEDALUWARSA_JAM = 48;
var KODE_MAKS_PERCOBAAN = 3;
var KODE_JEDA_KIRIM_DETIK = 60;
var STATUS_ABSENSI = [
	"hadir",
	"izin",
	"sakit",
	"alfa",
	"cuti",
	"libur"
];
var AKUN_GAJI_SEED = [{
	kode: "1202",
	nama: "Piutang Karyawan",
	tipe: "aset",
	saldo_normal: "debit"
}, {
	kode: "2106",
	nama: "Hutang Lain-lain",
	tipe: "liabilitas",
	saldo_normal: "kredit"
}];
function pastikanAkunGaji(usahaId) {
	const k = koneksiBuku();
	for (const item of AKUN_GAJI_SEED) k.prepare(`INSERT INTO akun (usaha_id, kode, nama, tipe, saldo_normal, is_kas, aktif)
			 VALUES (?, ?, ?, ?, ?, 0, 1)
			 ON CONFLICT(usaha_id, kode) DO NOTHING`).run(usahaId, item.kode, item.nama, item.tipe, item.saldo_normal);
}
function akunWajib(usahaId, kode, label) {
	const akun = akunDariKode(usahaId, kode);
	if (!akun) throw new BukuError("akun_gaji_tidak_ada", `Akun ${label} (${kode}) tidak ditemukan. Jalankan ulang gaji setelah memeriksa daftar akun.`);
	return akun;
}
function angkaPengaturan(usahaId, kunci, bawaan) {
	const baris = koneksiBuku().prepare("SELECT nilai FROM pengaturan WHERE usaha_id = ? AND kunci = ?").get(usahaId, kunci);
	const n = Number(baris?.nilai ?? "");
	return Number.isFinite(n) && n > 0 ? Math.trunc(n) : bawaan;
}
function rapikanNominal(nilai, label) {
	const n = Number(nilai ?? 0);
	if (!Number.isInteger(n) || n < 0) throw new BukuError("nominal_tidak_valid", `${label} harus bilangan bulat positif.`);
	if (n > MAKS_NOMINAL) throw new BukuError("nominal_tidak_valid", `${label} melebihi batas nominal.`);
	return n;
}
function daftarKaryawan(usahaId, hanyaAktif = true) {
	const kueri = hanyaAktif ? "SELECT * FROM karyawan WHERE usaha_id = ? AND aktif = 1 ORDER BY nama ASC" : "SELECT * FROM karyawan WHERE usaha_id = ? ORDER BY nama ASC";
	return koneksiBuku().prepare(kueri).all(usahaId);
}
function cariKaryawan(usahaId, kueri) {
	const daftar = daftarKaryawan(usahaId, false);
	const pilihan = daftar.map((k) => k.nama);
	const isi = kueri.trim();
	if (!isi) return {
		pilihan,
		alasan: "Nama karyawan kosong."
	};
	const kunci = (t) => t.toLowerCase().replace(/\s+/g, " ").trim();
	if (/^\d+$/.test(isi)) {
		const lewatId = daftar.find((k) => k.id === Number(isi));
		if (lewatId) return {
			karyawan: lewatId,
			pilihan
		};
	}
	const lewatNip = daftar.find((k) => k.nip && kunci(k.nip) === kunci(isi));
	if (lewatNip) return {
		karyawan: lewatNip,
		pilihan
	};
	const persis = daftar.filter((k) => kunci(k.nama) === kunci(isi));
	if (persis.length === 1) return {
		karyawan: persis[0],
		pilihan
	};
	const memuat = daftar.filter((k) => kunci(k.nama).includes(kunci(isi)));
	if (memuat.length === 1) return {
		karyawan: memuat[0],
		pilihan
	};
	return {
		pilihan,
		alasan: persis.length > 1 || memuat.length > 1 ? `Nama "${isi}" cocok dengan lebih dari satu karyawan.` : `Karyawan "${isi}" belum ada.`
	};
}
function validasiMasukanKaryawan(masukan) {
	const nama = String(masukan.nama ?? "").trim().slice(0, 80);
	if (nama.length < 2) throw new BukuError("nama_tidak_valid", "Nama karyawan minimal 2 karakter.");
	const gajiPokok = rapikanNominal(masukan.gaji_pokok, "Gaji pokok");
	if (gajiPokok <= 0) throw new BukuError("gaji_pokok_kosong", "Gaji pokok harus lebih dari nol.");
	const tunjangan = rapikanNominal(masukan.tunjangan_tetap, "Tunjangan tetap");
	const tarifLembur = rapikanNominal(masukan.tarif_lembur, "Tarif lembur");
	const tanggalMasuk = masukan.tanggal_masuk ? validasiTanggal(masukan.tanggal_masuk) : tanggalWib();
	let jid = null;
	if (masukan.nomor?.trim()) jid = normalisasiNomor(masukan.nomor).jid;
	return {
		nama,
		gajiPokok,
		tunjangan,
		tarifLembur,
		tanggalMasuk,
		jid
	};
}
function tambahKaryawan(usahaId, oleh, masukan) {
	const { nama, gajiPokok, tunjangan, tarifLembur, tanggalMasuk, jid } = validasiMasukanKaryawan(masukan);
	return denganTransaksi(() => {
		const k = koneksiBuku();
		const lama = k.prepare("SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))").get(usahaId, nama);
		if (lama) k.prepare(`UPDATE karyawan SET jid = COALESCE(?, jid), nip = COALESCE(?, nip),
				   jabatan = COALESCE(?, jabatan), tanggal_masuk = COALESCE(?, tanggal_masuk),
				   tipe = COALESCE(?, tipe), gaji_pokok = ?, tunjangan_tetap = ?,
				   tarif_lembur = ?, status_ptkp = COALESCE(?, status_ptkp),
				   rekening = COALESCE(?, rekening), aktif = 1
				 WHERE id = ?`).run(jid, masukan.nip?.trim() || null, masukan.jabatan?.trim() || null, masukan.tanggal_masuk ? tanggalMasuk : null, masukan.tipe ?? null, gajiPokok, tunjangan, tarifLembur, masukan.status_ptkp?.trim() || null, masukan.rekening?.trim() || null, lama.id);
		else k.prepare(`INSERT INTO karyawan
				   (usaha_id, nama, jid, nip, jabatan, tanggal_masuk, tipe, gaji_pokok,
				    tunjangan_tetap, tarif_lembur, status_ptkp, rekening, aktif, dibuat)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`).run(usahaId, nama, jid, masukan.nip?.trim() || null, masukan.jabatan?.trim() || null, tanggalMasuk, masukan.tipe ?? "bulanan", gajiPokok, tunjangan, tarifLembur, masukan.status_ptkp?.trim() || null, masukan.rekening?.trim() || null, waktuIso());
		if (jid) daftarkanPenggunaKaryawan(usahaId, jid, nama);
		const hasil = k.prepare("SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))").get(usahaId, nama);
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: lama ? "karyawan:ubah" : "karyawan:tambah",
			entitas: "karyawan",
			entitas_id: hasil.id,
			data: {
				nama,
				jabatan: hasil.jabatan,
				gaji_pokok: gajiPokok,
				tunjangan_tetap: tunjangan,
				punya_nomor: Boolean(jid),
				punya_rekening: Boolean(hasil.rekening)
			}
		});
		return {
			karyawan: hasil,
			sudah_ada: Boolean(lama),
			teks: `${lama ? "Data" : "Karyawan"} ${nama} ${lama ? "diperbarui" : "ditambahkan"}. Gaji pokok ${rupiah(gajiPokok)}${tunjangan > 0 ? `, tunjangan tetap ${rupiah(tunjangan)}` : ""}${jid ? ", nomor sudah terdaftar tetapi belum terverifikasi" : ", belum ada nomor WhatsApp"}.`
		};
	});
}
function daftarkanPenggunaKaryawan(usahaId, jid, nama) {
	const k = koneksiBuku();
	if (k.prepare("SELECT peran, terverifikasi FROM pengguna WHERE usaha_id = ? AND jid = ?").get(usahaId, jid)?.peran === "pemilik") throw new BukuError("sudah_pemilik", "Nomor itu adalah pemilik usaha ini, jadi tidak bisa didaftarkan sebagai karyawan.");
	k.prepare(`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
		 VALUES (?, ?, ?, 'karyawan', 1, 0, ?)
		 ON CONFLICT(usaha_id, jid) DO UPDATE SET nama = COALESCE(excluded.nama, pengguna.nama),
		   peran = 'karyawan', aktif = 1`).run(usahaId, jid, nama, waktuIso());
}
function kunciNama(nama) {
	return nama.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function namaMirip(a, b) {
	const ka = kunciNama(a);
	const kb = kunciNama(b);
	if (!ka || !kb) return false;
	if (ka === kb) return true;
	const pa = ka.split(" ");
	const pb = kb.split(" ");
	const pendek = pa.length <= pb.length ? pa : pb;
	const panjang = pa.length <= pb.length ? pb : pa;
	if (pendek.every((kata) => panjang.includes(kata))) return true;
	if (pa.length === pb.length && pa.length >= 2) {
		let beda = 0;
		for (let i = 0; i < pa.length; i += 1) {
			if (pa[i] !== pb[i]) beda += 1;
			if (beda > 1) return false;
		}
		return beda === 1;
	}
	return false;
}
function periksaKonflikKaryawan(usahaId, daftar) {
	const lama = daftarKaryawan(usahaId, false);
	const konflik = [];
	const nomorDipakai = /* @__PURE__ */ new Map();
	for (const item of daftar) {
		const nama = String(item.nama ?? "").trim();
		if (!nama) continue;
		const persis = lama.find((k) => kunciNama(k.nama) === kunciNama(nama));
		if (persis) konflik.push({
			nama,
			jenis: "sudah_ada",
			dengan: persis.nama,
			karyawan_id: persis.id,
			gaji_pokok_lama: persis.gaji_pokok
		});
		else {
			const mirip = lama.filter((k) => namaMirip(k.nama, nama));
			for (const k of mirip) konflik.push({
				nama,
				jenis: "mirip",
				dengan: k.nama,
				karyawan_id: k.id,
				gaji_pokok_lama: k.gaji_pokok
			});
		}
		for (const lain of daftar) {
			if (lain === item) continue;
			const namaLain = String(lain.nama ?? "").trim();
			if (!namaLain) continue;
			if (kunciNama(namaLain) === kunciNama(nama)) {
				if (!konflik.some((c) => c.jenis === "dobel_di_kiriman" && kunciNama(c.nama) === kunciNama(nama) && kunciNama(c.dengan) === kunciNama(namaLain))) konflik.push({
					nama,
					jenis: "dobel_di_kiriman",
					dengan: namaLain
				});
				break;
			}
		}
		const nomor = item.nomor?.trim();
		if (nomor) {
			let jid = "";
			try {
				jid = normalisasiNomor(nomor).jid;
			} catch {
				jid = "";
			}
			if (jid) {
				const pemilikNomor = lama.find((k) => k.jid === jid && kunciNama(k.nama) !== kunciNama(nama))?.nama ?? nomorDipakai.get(jid);
				if (pemilikNomor) konflik.push({
					nama,
					jenis: "nomor_sama",
					dengan: pemilikNomor
				});
				nomorDipakai.set(jid, nama);
			}
		}
	}
	return konflik;
}
function tambahKaryawanBatch(usahaId, oleh, daftar, opsi = {}) {
	if (!Array.isArray(daftar) || daftar.length === 0) throw new BukuError("daftar_kosong", "Daftar karyawan kosong.");
	if (daftar.length > 200) throw new BukuError("daftar_terlalu_banyak", "Maksimal 200 karyawan sekali kirim. Pecah menjadi beberapa kiriman.", { jumlah: daftar.length });
	const tervalidasi = [];
	const gagal = [];
	daftar.forEach((item, indeks) => {
		try {
			tervalidasi.push(validasiMasukanKaryawan(item));
		} catch (error) {
			if (!(error instanceof BukuError)) throw error;
			gagal.push({
				baris: indeks + 1,
				nama: String(item?.nama ?? "").slice(0, 80),
				kode: error.kode,
				alasan: error.message
			});
		}
	});
	if (gagal.length > 0) throw new BukuError("baris_tidak_valid", `${gagal.length} dari ${daftar.length} baris belum benar, jadi tidak ada yang disimpan. Perbaiki dulu baris yang disebut.`, {
		baris_gagal: gagal,
		tersimpan: 0
	});
	const konflik = periksaKonflikKaryawan(usahaId, daftar);
	if (konflik.length > 0 && !opsi.konfirmasi_timpa) throw new BukuError("konflik_nama", `Ada ${konflik.length} nama yang sudah terdaftar atau mirip dengan karyawan yang ada. Belum ada yang disimpan. Tunjukkan daftar konflik ke user dan minta konfirmasi sebelum menyimpan.`, {
		konflik,
		tersimpan: 0,
		jumlah: daftar.length,
		total_gaji_pokok: tervalidasi.reduce((n, x) => n + x.gajiPokok, 0),
		total_tunjangan: tervalidasi.reduce((n, x) => n + x.tunjangan, 0),
		butuh: ["konfirmasi_timpa"]
	});
	return denganTransaksi(() => {
		const k = koneksiBuku();
		const tersimpan = [];
		daftar.forEach((item, indeks) => {
			const v = tervalidasi[indeks];
			const lama = k.prepare("SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))").get(usahaId, v.nama);
			if (lama) k.prepare(`UPDATE karyawan SET jid = COALESCE(?, jid), nip = COALESCE(?, nip),
					   jabatan = COALESCE(?, jabatan), tanggal_masuk = COALESCE(?, tanggal_masuk),
					   tipe = COALESCE(?, tipe), gaji_pokok = ?, tunjangan_tetap = ?,
					   tarif_lembur = ?, status_ptkp = COALESCE(?, status_ptkp),
					   rekening = COALESCE(?, rekening), aktif = 1
					 WHERE id = ?`).run(v.jid, item.nip?.trim() || null, item.jabatan?.trim() || null, item.tanggal_masuk ? v.tanggalMasuk : null, item.tipe ?? null, v.gajiPokok, v.tunjangan, v.tarifLembur, item.status_ptkp?.trim() || null, item.rekening?.trim() || null, lama.id);
			else k.prepare(`INSERT INTO karyawan
					   (usaha_id, nama, jid, nip, jabatan, tanggal_masuk, tipe, gaji_pokok,
					    tunjangan_tetap, tarif_lembur, status_ptkp, rekening, aktif, dibuat)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`).run(usahaId, v.nama, v.jid, item.nip?.trim() || null, item.jabatan?.trim() || null, v.tanggalMasuk, item.tipe ?? "bulanan", v.gajiPokok, v.tunjangan, v.tarifLembur, item.status_ptkp?.trim() || null, item.rekening?.trim() || null, waktuIso());
			if (v.jid) daftarkanPenggunaKaryawan(usahaId, v.jid, v.nama);
			const hasil = k.prepare("SELECT * FROM karyawan WHERE usaha_id = ? AND lower(trim(nama)) = lower(trim(?))").get(usahaId, v.nama);
			tersimpan.push({
				id: hasil.id,
				nama: hasil.nama,
				gaji_pokok: hasil.gaji_pokok,
				tunjangan_tetap: hasil.tunjangan_tetap
			});
		});
		const totalGajiPokok = tersimpan.reduce((n, x) => n + x.gaji_pokok, 0);
		const totalTunjangan = tersimpan.reduce((n, x) => n + x.tunjangan_tetap, 0);
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: "karyawan:batch",
			entitas: "karyawan",
			entitas_id: `${tersimpan.length} baris`,
			data: {
				jumlah: tersimpan.length,
				total_gaji_pokok: totalGajiPokok,
				total_tunjangan: totalTunjangan,
				konflik_ditimpa: opsi.konfirmasi_timpa ? konflik.length : 0,
				nama: tersimpan.map((x) => x.nama)
			}
		});
		return {
			jumlah: daftar.length,
			jumlah_tersimpan: tersimpan.length,
			total_gaji_pokok: totalGajiPokok,
			total_tunjangan: totalTunjangan,
			konflik,
			tersimpan,
			teks: `${tersimpan.length} karyawan disimpan. Total gaji pokok ${rupiah(totalGajiPokok)}, total tunjangan tetap ${rupiah(totalTunjangan)}.${konflik.length > 0 ? ` ${konflik.length} konflik nama ditimpa atas konfirmasi.` : ""}`
		};
	});
}
function ubahKaryawan(usahaId, oleh, masukan) {
	const cari = cariKaryawan(usahaId, masukan.karyawan);
	if (!cari.karyawan) throw new BukuError("karyawan_tidak_ada", cari.alasan ?? "Karyawan tidak ditemukan.", { pilihan: cari.pilihan });
	const lama = cari.karyawan;
	const nama = masukan.nama?.trim().slice(0, 80) || lama.nama;
	const gajiPokok = masukan.gaji_pokok === void 0 ? lama.gaji_pokok : rapikanNominal(masukan.gaji_pokok, "Gaji pokok");
	if (gajiPokok <= 0) throw new BukuError("gaji_pokok_kosong", "Gaji pokok harus lebih dari nol.");
	const tunjangan = masukan.tunjangan_tetap === void 0 ? lama.tunjangan_tetap : rapikanNominal(masukan.tunjangan_tetap, "Tunjangan tetap");
	const tarifLembur = masukan.tarif_lembur === void 0 ? lama.tarif_lembur : rapikanNominal(masukan.tarif_lembur, "Tarif lembur");
	let jid = lama.jid;
	if (masukan.nomor !== void 0) jid = masukan.nomor.trim() ? normalisasiNomor(masukan.nomor).jid : null;
	return denganTransaksi(() => {
		const k = koneksiBuku();
		k.prepare(`UPDATE karyawan SET nama = ?, jid = ?, nip = ?, jabatan = ?, tipe = ?,
			   gaji_pokok = ?, tunjangan_tetap = ?, tarif_lembur = ?, status_ptkp = ?,
			   rekening = ?, kena_bpjs = ?, aktif = ?
			 WHERE id = ?`).run(nama, jid, masukan.nip?.trim() || lama.nip, masukan.jabatan?.trim() || lama.jabatan, masukan.tipe ?? lama.tipe, gajiPokok, tunjangan, tarifLembur, masukan.status_ptkp?.trim() || lama.status_ptkp, masukan.rekening?.trim() || lama.rekening, masukan.kena_bpjs === void 0 ? Number(lama.kena_bpjs ?? 1) : masukan.kena_bpjs ? 1 : 0, masukan.aktif === void 0 ? lama.aktif : masukan.aktif ? 1 : 0, lama.id);
		if (jid) daftarkanPenggunaKaryawan(usahaId, jid, nama);
		const hasil = k.prepare("SELECT * FROM karyawan WHERE id = ?").get(lama.id);
		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: "karyawan:ubah",
			entitas: "karyawan",
			entitas_id: lama.id,
			data: {
				sebelum: {
					nama: lama.nama,
					gaji_pokok: lama.gaji_pokok,
					aktif: lama.aktif
				},
				sesudah: {
					nama: hasil.nama,
					gaji_pokok: hasil.gaji_pokok,
					aktif: hasil.aktif
				}
			}
		});
		return {
			karyawan: hasil,
			sudah_ada: true,
			teks: `Data ${hasil.nama} diperbarui. Gaji pokok ${rupiah(hasil.gaji_pokok)}${hasil.aktif ? "" : " (nonaktif)"}.`
		};
	});
}
function catatAbsensi(opsi) {
	const dari = validasiTanggal(opsi.dari);
	const sampai = validasiTanggal(opsi.sampai ?? opsi.dari);
	if (sampai < dari) throw new BukuError("rentang_terbalik", "Tanggal \"sampai\" tidak boleh sebelum tanggal \"dari\".");
	if (!STATUS_ABSENSI.includes(opsi.status)) throw new BukuError("status_tidak_valid", `Status absensi "${opsi.status}" tidak dikenal. Pilihan: ${STATUS_ABSENSI.join(", ")}.`, { pilihan: [...STATUS_ABSENSI] });
	const lembur = Number(opsi.lembur_menit ?? 0);
	if (!Number.isInteger(lembur) || lembur < 0 || lembur > 1440) throw new BukuError("lembur_tidak_valid", "Lembur harus bilangan bulat 0-1440 menit per hari.");
	const hari = [];
	for (let t = dari; t <= sampai;) {
		hari.push(t);
		if (hari.length > 62) throw new BukuError("rentang_terlalu_panjang", "Satu panggilan maksimal 62 hari.");
		const d = /* @__PURE__ */ new Date(`${t}T00:00:00Z`);
		d.setUTCDate(d.getUTCDate() + 1);
		t = d.toISOString().slice(0, 10);
	}
	return denganTransaksi(() => {
		const k = koneksiBuku();
		const waktu = waktuIso();
		for (const t of hari) k.prepare(`INSERT INTO absensi
				   (karyawan_id, tanggal, status, jam_masuk, jam_keluar, lembur_menit, catatan, dibuat)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
				 ON CONFLICT(karyawan_id, tanggal) DO UPDATE SET
				   status = excluded.status,
				   jam_masuk = COALESCE(excluded.jam_masuk, absensi.jam_masuk),
				   jam_keluar = COALESCE(excluded.jam_keluar, absensi.jam_keluar),
				   lembur_menit = excluded.lembur_menit,
				   catatan = COALESCE(excluded.catatan, absensi.catatan)`).run(opsi.karyawan.id, t, opsi.status, opsi.jam_masuk?.trim() || null, opsi.jam_keluar?.trim() || null, lembur, opsi.catatan?.trim() || null, waktu);
		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: "absensi:catat",
			entitas: "absensi",
			entitas_id: opsi.karyawan.id,
			data: {
				dari,
				sampai,
				status: opsi.status,
				lembur_menit: lembur,
				hari: hari.length
			}
		});
		return {
			karyawan: opsi.karyawan,
			jumlah: hari.length,
			tanggal: hari,
			teks: hari.length === 1 ? `Absensi ${opsi.karyawan.nama} ${tanggalPendek(dari)}: ${opsi.status}${lembur > 0 ? `, lembur ${lembur} menit` : ""}.` : `Absensi ${opsi.karyawan.nama} ${hari.length} hari (${tanggalPendek(dari)}–${tanggalPendek(sampai)}): ${opsi.status}${lembur > 0 ? `, lembur ${lembur} menit per hari` : ""}.`
		};
	});
}
function catatLembur(opsi) {
	const menit = Math.round(Number(opsi.jam) * 60);
	if (!Number.isFinite(menit) || menit <= 0) throw new BukuError("lembur_tidak_valid", "Jam lembur harus lebih dari nol.");
	return catatAbsensi({
		usahaId: opsi.usahaId,
		oleh: opsi.oleh,
		karyawan: opsi.karyawan,
		dari: opsi.tanggal,
		status: "hadir",
		lembur_menit: menit
	});
}
function absensiBulan(usahaId, periode) {
	const bulan = validasiBulan(periode);
	return koneksiBuku().prepare(`SELECT a.* FROM absensi a JOIN karyawan k ON k.id = a.karyawan_id
			 WHERE k.usaha_id = ? AND substr(a.tanggal, 1, 7) = ?
			 ORDER BY a.tanggal ASC`).all(usahaId, bulan);
}
var NAMA_HARI = [
	"minggu",
	"senin",
	"selasa",
	"rabu",
	"kamis",
	"jumat",
	"sabtu"
];
function hariDari(tanggal) {
	return NAMA_HARI[(/* @__PURE__ */ new Date(`${tanggal}T00:00:00Z`)).getUTCDay()];
}
function absensiMassal(opsi) {
	const dari = validasiTanggal(opsi.dari);
	const sampai = validasiTanggal(opsi.sampai);
	if (sampai < dari) throw new BukuError("rentang_terbalik", "Tanggal \"sampai\" tidak boleh sebelum tanggal \"dari\".");
	if (opsi.karyawan.length === 0) throw new BukuError("belum_ada_karyawan", "Belum ada karyawan aktif untuk diisi absensinya.");
	const pola = (opsi.pola ?? []).map((p) => ({
		hari: p.hari.map((h) => h.trim().toLowerCase()),
		status: p.status
	}));
	if (pola.length === 0 && !opsi.salinDari) throw new BukuError("pola_kosong", "Isi \"pola\" (hari apa statusnya apa) atau \"salin_dari\" (bulan sumber \"YYYY-MM\").");
	for (const p of pola) {
		if (!STATUS_ABSENSI.includes(p.status)) throw new BukuError("status_tidak_valid", `Status absensi "${p.status}" tidak dikenal. Pilihan: ${STATUS_ABSENSI.join(", ")}.`, { pilihan: [...STATUS_ABSENSI] });
		for (const h of p.hari) if (!NAMA_HARI.includes(h)) throw new BukuError("hari_tidak_valid", `Hari "${h}" tidak dikenal. Pakai nama hari Indonesia.`);
	}
	const salinDari = opsi.salinDari ? validasiBulan(opsi.salinDari) : void 0;
	if (salinDari && salinDari >= dari.slice(0, 7)) throw new BukuError("salin_bukan_bulan_lalu", "Bulan sumber salinan harus sebelum bulan tujuan.");
	const tanggal = [];
	for (let t = dari; t <= sampai;) {
		tanggal.push(t);
		if (tanggal.length > 62) throw new BukuError("rentang_terlalu_panjang", "Satu panggilan maksimal 62 hari.");
		const d = /* @__PURE__ */ new Date(`${t}T00:00:00Z`);
		d.setUTCDate(d.getUTCDate() + 1);
		t = d.toISOString().slice(0, 10);
	}
	const k = koneksiBuku();
	const ada = new Set(k.prepare("SELECT karyawan_id, tanggal FROM absensi WHERE tanggal BETWEEN ? AND ?").all(dari, sampai).map((r) => `${r.karyawan_id}|${r.tanggal}`));
	const sumber = /* @__PURE__ */ new Map();
	if (salinDari) for (const a of absensiBulan(opsi.usahaId, salinDari)) sumber.set(`${a.karyawan_id}|${a.tanggal}`, a);
	const baris = [];
	const dilewati = [];
	for (const karyawan of opsi.karyawan) for (const t of tanggal) {
		if (ada.has(`${karyawan.id}|${t}`)) {
			dilewati.push(`${karyawan.nama} ${tanggalPendek(t)}`);
			continue;
		}
		let status;
		let jamMasuk = opsi.jam_masuk?.trim() || void 0;
		let jamKeluar = opsi.jam_keluar?.trim() || void 0;
		if (salinDari) {
			const asal = sumber.get(`${karyawan.id}|${salinDari}-${t.slice(8, 10)}`);
			if (!asal) continue;
			status = asal.status;
			jamMasuk = asal.jam_masuk ?? jamMasuk;
			jamKeluar = asal.jam_keluar ?? jamKeluar;
		} else {
			const hari = hariDari(t);
			status = pola.find((p) => p.hari.includes(hari))?.status ?? "libur";
		}
		baris.push({
			karyawan_id: karyawan.id,
			nama: karyawan.nama,
			tanggal: t,
			status,
			jam_masuk: status === "hadir" ? jamMasuk : void 0,
			jam_keluar: status === "hadir" ? jamKeluar : void 0
		});
	}
	const perStatus = {};
	for (const b of baris) perStatus[b.status] = (perStatus[b.status] ?? 0) + 1;
	const ringkasStatus = Object.entries(perStatus).map(([s, n]) => `${n} ${s}`).join(", ");
	const teks = [
		`${opsi.simpan ? "Tercatat" : "Akan tercatat"} ${baris.length} hari${baris.length > 0 ? `: ${ringkasStatus}` : ""}.${opsi.simpan ? "" : " Lanjut?"}`,
		...salinDari ? [`Disalin dari absensi ${bulanPanjang(salinDari)} (${sumber.size} baris).`] : [],
		...dilewati.length > 0 ? [`Dilewati karena sudah ada catatan: ${dilewati.length} (${dilewati.slice(0, 8).join(", ")}${dilewati.length > 8 ? ", ..." : ""}).`] : []
	].join(" ");
	if (!opsi.simpan) return {
		jumlah: baris.length,
		per_status: perStatus,
		dilewati,
		tersimpan: false,
		teks
	};
	return denganTransaksi(() => {
		const koneksi = koneksiBuku();
		const waktu = waktuIso();
		for (const b of baris) koneksi.prepare(`INSERT INTO absensi
					   (karyawan_id, tanggal, status, jam_masuk, jam_keluar, lembur_menit, catatan, dibuat)
					 VALUES (?, ?, ?, ?, ?, 0, NULL, ?)
					 ON CONFLICT(karyawan_id, tanggal) DO NOTHING`).run(b.karyawan_id, b.tanggal, b.status, b.jam_masuk ?? null, b.jam_keluar ?? null, waktu);
		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: "absensi:massal",
			entitas: "absensi",
			entitas_id: opsi.karyawan[0]?.id ?? 0,
			data: {
				dari,
				sampai,
				karyawan: opsi.karyawan.length,
				hari: baris.length,
				dilewati: dilewati.length,
				salin_dari: salinDari ?? null,
				pola: pola.length > 0 ? pola : null
			}
		});
		return {
			jumlah: baris.length,
			per_status: perStatus,
			dilewati,
			tersimpan: true,
			teks
		};
	});
}
function catatPinjaman(opsi) {
	const pokok = rapikanNominal(opsi.pokok, "Pokok pinjaman");
	if (pokok <= 0) throw new BukuError("pinjaman_kosong", "Pokok pinjaman harus lebih dari nol.");
	const cicilan = rapikanNominal(opsi.cicilan_per_bulan, "Cicilan per bulan");
	if (cicilan > pokok) throw new BukuError("cicilan_terlalu_besar", "Cicilan per bulan tidak boleh melebihi pokok pinjaman.");
	const tanggal = validasiTanggal(opsi.tanggal ?? tanggalWib());
	return denganTransaksi(() => {
		const k = koneksiBuku();
		k.prepare(`INSERT INTO pinjaman
			   (karyawan_id, tanggal, pokok, sisa, cicilan_per_bulan, keterangan, status, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, 'aktif', ?)`).run(opsi.karyawan.id, tanggal, pokok, pokok, cicilan, opsi.keterangan?.trim() || null, waktuIso());
		const pinjaman = k.prepare("SELECT * FROM pinjaman WHERE id = last_insert_rowid()").get();
		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: "pinjaman:catat",
			entitas: "pinjaman",
			entitas_id: pinjaman.id,
			data: {
				karyawan: opsi.karyawan.nama,
				pokok,
				cicilan,
				tanggal
			}
		});
		return {
			pinjaman,
			teks: `Pinjaman ${opsi.karyawan.nama} dicatat: ${rupiah(pokok)}${cicilan > 0 ? `, cicilan ${rupiah(cicilan)} per bulan` : ", tanpa cicilan otomatis"}. Sisa ${rupiah(pokok)}.`
		};
	});
}
function pinjamanAktif(karyawanId) {
	return koneksiBuku().prepare("SELECT * FROM pinjaman WHERE karyawan_id = ? AND status = 'aktif' ORDER BY tanggal ASC").all(karyawanId);
}
function totalSisaPinjaman(karyawanId) {
	return pinjamanAktif(karyawanId).reduce((n, p) => n + Number(p.sisa), 0);
}
function tarifLemburPerJam(k) {
	if (Number(k.tarif_lembur) > 0) return Number(k.tarif_lembur);
	return Math.round(Number(k.gaji_pokok) / 173 * 1.5);
}
function menitKerja(masuk, keluar) {
	const baca = (t) => {
		const c = /^(\d{1,2}):(\d{2})$/.exec((t ?? "").trim());
		if (!c) return void 0;
		const jam = Number(c[1]);
		const menit = Number(c[2]);
		if (jam > 23 || menit > 59) return void 0;
		return jam * 60 + menit;
	};
	const a = baca(masuk);
	const b = baca(keluar);
	if (a === void 0 || b === void 0 || b <= a) return 0;
	return b - a;
}
function hariDalamBulan(periode) {
	return new Date(Date.UTC(Number(periode.slice(0, 4)), Number(periode.slice(5, 7)), 0)).getUTCDate();
}
function gajiPokokPeriode(k, periode) {
	const total = hariDalamBulan(periode);
	const penuh = Number(k.gaji_pokok);
	const masuk = k.tanggal_masuk ?? "";
	if (masuk.slice(0, 7) !== periode) return {
		pokok: penuh,
		hari: null,
		total
	};
	const mulai = Number(masuk.slice(8, 10));
	if (!(mulai >= 1 && mulai <= total)) return {
		pokok: penuh,
		hari: null,
		total
	};
	const hari = total - mulai + 1;
	if (hari >= total) return {
		pokok: penuh,
		hari: null,
		total
	};
	return {
		pokok: Math.round(penuh * hari / total),
		hari,
		total
	};
}
function cariPenyesuaian(daftar, nama) {
	const kunci = (t) => t.toLowerCase().replace(/\s+/g, " ").trim();
	return daftar.find((p) => kunci(p.karyawan) === kunci(nama));
}
function hitungGaji(opsi) {
	const periode = validasiBulan(opsi.periode);
	const hariKerja = angkaPengaturan(opsi.usahaId, "gaji_hari_kerja", 25);
	const batasUpah = angkaPengaturan(opsi.usahaId, "gaji_batas_upah_bpjs", BATAS_UPAH_BPJS);
	const tanggalJurnal = `${periode}-${String(new Date(Date.UTC(Number(periode.slice(0, 4)), Number(periode.slice(5, 7)), 0)).getUTCDate()).padStart(2, "0")}`;
	const karyawan = daftarKaryawan(opsi.usahaId, true);
	if (karyawan.length === 0) throw new BukuError("belum_ada_karyawan", "Belum ada karyawan aktif. Tambahkan karyawan dulu dengan tambah_karyawan.");
	const semuaAbsensi = absensiBulan(opsi.usahaId, periode);
	const penyesuaian = opsi.penyesuaian ?? [];
	const tarifTunjanganHarian = angkaPengaturan(opsi.usahaId, "tunjangan_harian", 0);
	const baris = karyawan.map((k) => {
		const absensiKaryawan = semuaAbsensi.filter((a) => a.karyawan_id === k.id);
		const hariHadir = absensiKaryawan.filter((a) => a.status === "hadir").length;
		const hariAlfa = absensiKaryawan.filter((a) => a.status === "alfa").length;
		const menitLembur = absensiKaryawan.reduce((n, a) => n + Number(a.lembur_menit ?? 0), 0);
		const jamLembur = Math.floor(menitLembur / 60);
		const tipe = (k.tipe ?? "bulanan").trim() || "bulanan";
		const harian = tipe === "harian";
		const perJam = tipe === "per_jam";
		const gajiPokokPenuh = Number(k.gaji_pokok);
		const tunjangan = Number(k.tunjangan_tetap);
		const tarif = tarifLemburPerJam(k);
		const lembur = Math.round(tarif * menitLembur / 60);
		const jamKerja = perJam ? absensiKaryawan.reduce((n, a) => n + menitKerja(a.jam_masuk, a.jam_keluar), 0) / 60 : 0;
		const proporsional = harian ? {
			pokok: gajiPokokPenuh * hariHadir,
			hari: null,
			total: hariDalamBulan(periode)
		} : perJam ? {
			pokok: Math.round(gajiPokokPenuh * jamKerja),
			hari: null,
			total: hariDalamBulan(periode)
		} : gajiPokokPeriode(k, periode);
		const gajiPokok = proporsional.pokok;
		const tunjanganHarian = tarifTunjanganHarian * hariHadir;
		const potonganAbsensi = !harian && !perJam && hariKerja > 0 ? Math.round(gajiPokok / hariKerja) * Math.min(hariAlfa, MAKS_HARI_ALFA) : 0;
		const bruto = gajiPokok + tunjangan + tunjanganHarian + lembur;
		const kenaBpjs = Number(k.kena_bpjs ?? 1) !== 0;
		const dasarBpjs = kenaBpjs ? Math.min(gajiPokok + tunjangan, batasUpah) : 0;
		const bpjsKaryawan = Math.round(dasarBpjs * 400 / 1e4);
		const bpjsPemberi = Math.round(dasarBpjs * BPJS_PEMBERI_BP / 1e4);
		const catatan = [];
		const rincian = [];
		if (harian) {
			rincian.push(`${rupiah(gajiPokokPenuh)} x ${hariHadir} hari = ${rupiah(gajiPokok)}`);
			catatan.push(`Upah harian: ${rupiah(gajiPokokPenuh)} x ${hariHadir} hari`);
		}
		if (perJam) {
			rincian.push(`${rupiah(gajiPokokPenuh)} x ${jamKerja} jam = ${rupiah(gajiPokok)}`);
			catatan.push(`Upah per jam: ${rupiah(gajiPokokPenuh)} x ${jamKerja} jam`);
			if (jamKerja === 0) catatan.push("Belum ada jam masuk-keluar di absensi");
		}
		if (proporsional.hari !== null) {
			rincian.push(`Gaji pokok diprorata ${proporsional.hari}/${proporsional.total} hari sejak ${tanggalPendek(k.tanggal_masuk ?? "")}`);
			catatan.push(`Prorata bulan pertama: masuk ${tanggalPendek(k.tanggal_masuk ?? "")}, ${proporsional.hari}/${proporsional.total} hari`);
		}
		if (tarifTunjanganHarian > 0 && hariHadir > 0) rincian.push(`Tunjangan harian ${rupiah(tarifTunjanganHarian)} x ${hariHadir} hari = ${rupiah(tunjanganHarian)}`);
		if (!kenaBpjs) catatan.push("BPJS tidak dipotong (kena_bpjs = 0)");
		let sisaPotong = Math.max(0, bruto - potonganAbsensi - bpjsKaryawan);
		let potonganPinjaman = 0;
		for (const p of pinjamanAktif(k.id)) {
			const cicilan = Number(p.cicilan_per_bulan);
			if (cicilan <= 0) continue;
			const ambil = Math.min(cicilan, Number(p.sisa), sisaPotong);
			if (ambil <= 0) continue;
			potonganPinjaman += ambil;
			sisaPotong -= ambil;
		}
		const sesuaikan = cariPenyesuaian(penyesuaian, k.nama);
		const pph21 = rapikanNominal(sesuaikan?.pph21, "PPh 21");
		const potonganLain = rapikanNominal(sesuaikan?.potongan_lain, "Potongan lain");
		const neto = bruto - (potonganAbsensi + potonganPinjaman + bpjsKaryawan + pph21 + potonganLain);
		if (absensiKaryawan.length === 0) catatan.push("Belum ada absensi bulan ini");
		if (menitLembur > 240 * Math.max(1, hariHadir)) catatan.push("Lembur sangat tinggi");
		if (pph21 === 0) catatan.push("PPh 21 belum diisi (estimasi 0)");
		return {
			karyawan_id: k.id,
			nama: k.nama,
			tipe,
			hari_hadir: hariHadir,
			hari_alfa: hariAlfa,
			jam_lembur: jamLembur,
			menit_lembur: menitLembur,
			jam_kerja: jamKerja,
			gaji_pokok: gajiPokok,
			tunjangan: tunjangan + tunjanganHarian,
			tunjangan_harian: tunjanganHarian,
			lembur,
			bruto,
			potongan_absensi: potonganAbsensi,
			pinjaman: potonganPinjaman,
			bpjs_karyawan: bpjsKaryawan,
			bpjs_pemberi: bpjsPemberi,
			pph21,
			potongan_lain: potonganLain,
			neto,
			catatan,
			rincian
		};
	});
	const jumlah = (f) => baris.reduce((n, b) => n + f(b), 0);
	const totalBruto = jumlah((b) => b.bruto);
	const totalPotongan = jumlah((b) => b.bruto - b.neto);
	const totalNeto = jumlah((b) => b.neto);
	const totalAbsensi = jumlah((b) => b.potongan_absensi);
	const totalBpjsKaryawan = jumlah((b) => b.bpjs_karyawan);
	const totalBpjsPemberi = jumlah((b) => b.bpjs_pemberi);
	const totalPph21 = jumlah((b) => b.pph21);
	const totalPinjaman = jumlah((b) => b.pinjaman);
	const totalLain = jumlah((b) => b.potongan_lain);
	const totalBebanGaji = totalBruto - totalAbsensi;
	const anomali = [];
	const negatif = baris.filter((b) => b.neto < 0).map((b) => b.nama);
	if (negatif.length > 0) anomali.push({
		kode: "neto_negatif",
		label: "Gaji bersih minus",
		karyawan: negatif
	});
	const tanpaAbsensi = baris.filter((b) => b.hari_hadir === 0 && b.hari_alfa === 0).map((b) => b.nama);
	if (tanpaAbsensi.length > 0) anomali.push({
		kode: "absensi_belum_lengkap",
		label: "Belum ada absensi bulan ini",
		karyawan: tanpaAbsensi
	});
	const lemburTinggi = baris.filter((b) => b.menit_lembur > 240 * Math.max(1, b.hari_hadir)).map((b) => b.nama);
	if (lemburTinggi.length > 0) anomali.push({
		kode: "lembur_tinggi",
		label: "Lembur melebihi 4 jam per hari hadir",
		karyawan: lemburTinggi
	});
	const teks = [
		`Pratinjau gaji ${bulanPanjang(periode)} (belum difinalkan)`,
		`Karyawan: ${baris.length}; hari kerja pembagi: ${hariKerja}`,
		...baris.flatMap((b) => [`- ${b.nama}: bruto ${rupiah(b.bruto)}, potongan ${rupiah(b.bruto - b.neto)}, neto ${rupiah(b.neto)}`, ...b.rincian.length > 0 ? [`  ${b.nama} (${b.tipe}): ${b.rincian.join("; ")}`] : []]),
		`Total bruto ${rupiah(totalBruto)}; total potongan ${rupiah(totalPotongan)}; total neto ${rupiah(totalNeto)}.`,
		`BPJS karyawan ${rupiah(totalBpjsKaryawan)} dan BPJS pemberi ${rupiah(totalBpjsPemberi)} adalah estimasi. PPh 21 ${rupiah(totalPph21)} dari isian manual, bukan hitungan resmi.`,
		...anomali.length > 0 ? [
			"",
			"Perlu diperiksa:",
			...anomali.map((a) => `- ${a.label}: ${a.karyawan.join(", ")}`)
		] : []
	].join("\n");
	return {
		usaha_id: opsi.usahaId,
		periode,
		tanggal_jurnal: tanggalJurnal,
		hari_kerja: hariKerja,
		baris,
		total_bruto: totalBruto,
		total_potongan: totalPotongan,
		total_neto: totalNeto,
		total_beban_gaji: totalBebanGaji,
		total_bpjs_karyawan: totalBpjsKaryawan,
		total_bpjs_pemberi: totalBpjsPemberi,
		total_pph21: totalPph21,
		total_pinjaman: totalPinjaman,
		total_potongan_lain: totalLain,
		total_potongan_absensi: totalAbsensi,
		anomali,
		teks
	};
}
function konfirmasiGaji(opsi) {
	const periode = validasiBulan(opsi.periode);
	const hitung = hitungGaji({
		usahaId: opsi.usahaId,
		periode,
		penyesuaian: opsi.penyesuaian
	});
	if (hitung.total_bruto <= 0) throw new BukuError("gaji_nol", "Total gaji bernilai nol; tidak ada yang bisa difinalkan.");
	if (hitung.total_neto < 0) throw new BukuError("neto_negatif", "Ada karyawan dengan gaji bersih minus. Perbaiki pinjaman atau potongan sebelum finalisasi.", { karyawan: hitung.baris.filter((b) => b.neto < 0).map((b) => b.nama) });
	const sudah = koneksiBuku().prepare("SELECT * FROM payroll WHERE usaha_id = ? AND periode = ?").get(opsi.usahaId, periode);
	if (sudah) throw new BukuError("sudah_final", `Gaji ${bulanPanjang(periode)} sudah difinalkan sebagai ${sudah.nomor}. Gaji final tidak bisa diubah; kalau ada kekeliruan, buat penyesuaian di periode berikutnya.`, { nomor: sudah.nomor });
	return denganTransaksi(() => {
		pastikanAkunGaji(opsi.usahaId);
		const k = koneksiBuku();
		const akunBebanGaji = akunWajib(opsi.usahaId, "6101", "Beban Gaji");
		const akunBebanBpjs = akunWajib(opsi.usahaId, "6103", "Beban BPJS");
		const akunHutangGaji = akunWajib(opsi.usahaId, "2102", "Hutang Gaji");
		const akunHutangPajak = akunWajib(opsi.usahaId, "2103", "Hutang Pajak");
		const akunHutangBpjs = akunWajib(opsi.usahaId, "2104", "Hutang BPJS");
		const akunPiutangKaryawan = akunWajib(opsi.usahaId, "1202", "Piutang Karyawan");
		const akunHutangLain = akunWajib(opsi.usahaId, "2106", "Hutang Lain-lain");
		const nomor = `G-${periode}`;
		k.prepare(`INSERT INTO payroll
			   (usaha_id, periode, nomor, status, total_bruto, total_potongan, total_neto,
			    total_bpjs_pemberi, jurnal_id, kunci, dibuat, dibuat_oleh)
			 VALUES (?, ?, ?, 'final', ?, ?, ?, ?, NULL, ?, ?, ?)`).run(opsi.usahaId, periode, nomor, hitung.total_bruto, hitung.total_potongan, hitung.total_neto, hitung.total_bpjs_pemberi, `payroll:${periode}`, waktuIso(), opsi.oleh);
		const payrollId = Number(k.prepare("SELECT id FROM payroll WHERE usaha_id = ? AND periode = ?").get(opsi.usahaId, periode)?.id ?? 0);
		for (const b of hitung.baris) k.prepare(`INSERT INTO payroll_baris
				   (payroll_id, karyawan_id, nama, hari_hadir, hari_alfa, jam_lembur, gaji_pokok,
				    tunjangan, tunjangan_harian, lembur, bruto, potongan_absensi, pinjaman, bpjs_karyawan,
				    bpjs_pemberi, pph21, potongan_lain, neto, catatan)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(payrollId, b.karyawan_id, b.nama, b.hari_hadir, b.hari_alfa, b.jam_lembur, b.gaji_pokok, b.tunjangan, b.tunjangan_harian, b.lembur, b.bruto, b.potongan_absensi, b.pinjaman, b.bpjs_karyawan, b.bpjs_pemberi, b.pph21, b.potongan_lain, b.neto, b.catatan.join("; ") || null);
		const barisJurnal = [];
		if (hitung.total_beban_gaji > 0) barisJurnal.push({
			akun_id: akunBebanGaji.id,
			debit: hitung.total_beban_gaji
		});
		if (hitung.total_bpjs_pemberi > 0) barisJurnal.push({
			akun_id: akunBebanBpjs.id,
			debit: hitung.total_bpjs_pemberi
		});
		if (hitung.total_neto > 0) barisJurnal.push({
			akun_id: akunHutangGaji.id,
			kredit: hitung.total_neto
		});
		if (hitung.total_pph21 > 0) barisJurnal.push({
			akun_id: akunHutangPajak.id,
			kredit: hitung.total_pph21
		});
		const totalHutangBpjs = hitung.total_bpjs_karyawan + hitung.total_bpjs_pemberi;
		if (totalHutangBpjs > 0) barisJurnal.push({
			akun_id: akunHutangBpjs.id,
			kredit: totalHutangBpjs
		});
		if (hitung.total_pinjaman > 0) barisJurnal.push({
			akun_id: akunPiutangKaryawan.id,
			kredit: hitung.total_pinjaman
		});
		if (hitung.total_potongan_lain > 0) barisJurnal.push({
			akun_id: akunHutangLain.id,
			kredit: hitung.total_potongan_lain
		});
		const jurnal = postingJurnal({
			usaha_id: opsi.usahaId,
			tanggal: hitung.tanggal_jurnal,
			jenis: "umum",
			keterangan: `Gaji ${bulanPanjang(periode)}`,
			baris: barisJurnal,
			kunci_unik: `payroll:${periode}`,
			oleh: opsi.oleh
		});
		let sisaPotong = hitung.total_pinjaman;
		if (sisaPotong > 0) for (const b of hitung.baris) {
			if (b.pinjaman <= 0) continue;
			let sisaBaris = b.pinjaman;
			for (const p of pinjamanAktif(b.karyawan_id)) {
				if (sisaBaris <= 0) break;
				const ambil = Math.min(Number(p.sisa), sisaBaris);
				if (ambil <= 0) continue;
				const sisaBaru = Number(p.sisa) - ambil;
				k.prepare("UPDATE pinjaman SET sisa = ?, status = ? WHERE id = ?").run(sisaBaru, sisaBaru <= 0 ? "lunas" : "aktif", p.id);
				sisaBaris -= ambil;
				sisaPotong -= ambil;
			}
		}
		k.prepare("UPDATE payroll SET jurnal_id = ? WHERE id = ?").run(jurnal.jurnal.id, payrollId);
		const payroll = k.prepare("SELECT * FROM payroll WHERE id = ?").get(payrollId);
		const barisDb = k.prepare("SELECT * FROM payroll_baris WHERE payroll_id = ? ORDER BY id ASC").all(payrollId);
		catatAudit({
			usaha_id: opsi.usahaId,
			jid: opsi.oleh,
			aksi: "payroll:final",
			entitas: "payroll",
			entitas_id: nomor,
			data: {
				periode,
				jurnal: jurnal.jurnal.nomor,
				karyawan: barisDb.length,
				total_bruto: hitung.total_bruto,
				total_neto: hitung.total_neto,
				total_bpjs_pemberi: hitung.total_bpjs_pemberi,
				total_pph21: hitung.total_pph21
			}
		});
		return {
			payroll,
			baris: barisDb,
			jurnal: jurnal.jurnal,
			teks: `Gaji ${bulanPanjang(periode)} difinalkan sebagai ${nomor} dengan jurnal ${jurnal.jurnal.nomor}. Bruto ${rupiah(hitung.total_bruto)}, potongan ${rupiah(hitung.total_potongan)}, neto ${rupiah(hitung.total_neto)}. BPJS dan PPh 21 masih estimasi.`
		};
	});
}
function payrollPeriode(usahaId, periode) {
	return koneksiBuku().prepare("SELECT * FROM payroll WHERE usaha_id = ? AND periode = ?").get(usahaId, validasiBulan(periode));
}
function barisPayroll(payrollId) {
	return koneksiBuku().prepare("SELECT * FROM payroll_baris WHERE payroll_id = ? ORDER BY id ASC").all(payrollId);
}
function barisPayrollKaryawan(usahaId, karyawanId, periode) {
	const payroll = payrollPeriode(usahaId, periode);
	if (!payroll) return void 0;
	const baris = barisPayroll(payroll.id).find((b) => b.karyawan_id === karyawanId);
	if (!baris) return void 0;
	return {
		payroll,
		baris
	};
}
function daftarPayroll(usahaId, batas = 12) {
	return koneksiBuku().prepare("SELECT * FROM payroll WHERE usaha_id = ? ORDER BY periode DESC LIMIT ?").all(usahaId, Math.max(1, Math.min(60, batas)));
}
function rekapGaji(usahaId, periode) {
	const bulan = validasiBulan(periode);
	const payroll = payrollPeriode(usahaId, bulan);
	if (payroll) {
		const baris = barisPayroll(payroll.id);
		return {
			periode: bulan,
			final: true,
			nomor: payroll.nomor,
			baris,
			total_bruto: Number(payroll.total_bruto),
			total_potongan: Number(payroll.total_potongan),
			total_neto: Number(payroll.total_neto),
			teks: [
				`Rekap gaji ${bulanPanjang(bulan)} (final, ${payroll.nomor})`,
				...baris.map((b) => `- ${b.nama}: neto ${rupiah(b.neto)}`),
				`Total bruto ${rupiah(payroll.total_bruto)}; potongan ${rupiah(payroll.total_potongan)}; neto ${rupiah(payroll.total_neto)}.`
			].join("\n")
		};
	}
	const hitung = hitungGaji({
		usahaId,
		periode: bulan
	});
	return {
		periode: bulan,
		final: false,
		nomor: null,
		baris: hitung.baris,
		total_bruto: hitung.total_bruto,
		total_potongan: hitung.total_potongan,
		total_neto: hitung.total_neto,
		teks: hitung.teks
	};
}
function karyawanDariJid(usahaId, jid) {
	return koneksiBuku().prepare("SELECT * FROM karyawan WHERE usaha_id = ? AND jid = ? LIMIT 1").get(usahaId, jid);
}
function statusVerifikasi(usahaId, jid) {
	const baris = koneksiBuku().prepare("SELECT terverifikasi FROM pengguna WHERE usaha_id = ? AND jid = ?").get(usahaId, jid);
	return Number(baris?.terverifikasi ?? 0) === 1;
}
function hashKode(jid, kode) {
	return createHash("sha256").update(`${jid}:${kode}`).digest("hex");
}
function buatKodeVerifikasi(usahaId, jid) {
	const karyawan = karyawanDariJid(usahaId, jid);
	if (!karyawan) throw new BukuError("karyawan_tidak_ada", "Nomor ini belum terdaftar sebagai karyawan. Minta pemilik menambahkan nomor ini dulu.");
	if (statusVerifikasi(usahaId, jid)) return { hasil: {
		terkirim: false,
		teks: "Nomor ini sudah terverifikasi; tidak perlu kode lagi."
	} };
	const k = koneksiBuku();
	const lama = k.prepare("SELECT dibuat FROM verifikasi_kode WHERE jid = ?").get(jid);
	if (lama) {
		const umurDetik = (Date.now() - new Date(lama.dibuat).getTime()) / 1e3;
		if (umurDetik < KODE_JEDA_KIRIM_DETIK) {
			const sisa = Math.ceil(KODE_JEDA_KIRIM_DETIK - umurDetik);
			return { hasil: {
				terkirim: false,
				sisa_detik: sisa,
				teks: `Kode baru bisa diminta lagi dalam ${sisa} detik.`
			} };
		}
	}
	const kode = String(randomInt(0, 1e6)).padStart(6, "0");
	const kedaluwarsa = new Date(Date.now() + KODE_KEDALUWARSA_JAM * 3600 * 1e3).toISOString();
	k.prepare(`INSERT INTO verifikasi_kode (jid, karyawan_id, usaha_id, kode_hash, kedaluwarsa, percobaan, dibuat)
		 VALUES (?, ?, ?, ?, ?, 0, ?)
		 ON CONFLICT(jid) DO UPDATE SET karyawan_id = excluded.karyawan_id,
		   usaha_id = excluded.usaha_id, kode_hash = excluded.kode_hash,
		   kedaluwarsa = excluded.kedaluwarsa, percobaan = 0, dibuat = excluded.dibuat`).run(jid, karyawan.id, usahaId, hashKode(jid, kode), kedaluwarsa, waktuIso());
	catatAudit({
		usaha_id: usahaId,
		jid,
		aksi: "karyawan:kode",
		entitas: "karyawan",
		entitas_id: karyawan.id,
		data: { kedaluwarsa }
	});
	return {
		kode,
		hasil: {
			terkirim: true,
			kedaluwarsa,
			teks: `Kode verifikasi dikirim ke nomor ini. Berlaku ${KODE_KEDALUWARSA_JAM} jam.`
		}
	};
}
function verifikasiKode(usahaId, jid, kode) {
	const isi = kode.trim().replace(/\s/g, "");
	if (!/^\d{6}$/.test(isi)) throw new BukuError("kode_tidak_valid", "Kode verifikasi terdiri dari 6 angka.");
	const k = koneksiBuku();
	const baris = k.prepare("SELECT * FROM verifikasi_kode WHERE jid = ?").get(jid);
	if (!baris) return {
		berhasil: false,
		teks: "Belum ada kode untuk nomor ini. Minta kode dulu sebelum memverifikasi."
	};
	if (new Date(baris.kedaluwarsa).getTime() < Date.now()) return {
		berhasil: false,
		teks: "Kode sudah kedaluwarsa. Minta kode baru."
	};
	if (Number(baris.percobaan) >= KODE_MAKS_PERCOBAAN) return {
		berhasil: false,
		teks: "Kode sudah dicoba terlalu banyak kali. Minta kode baru."
	};
	if (baris.kode_hash !== hashKode(jid, isi)) {
		const percobaan = Number(baris.percobaan) + 1;
		k.prepare("UPDATE verifikasi_kode SET percobaan = ? WHERE jid = ?").run(percobaan, jid);
		catatAudit({
			usaha_id: usahaId,
			jid,
			aksi: "karyawan:verifikasi_gagal",
			entitas: "karyawan",
			entitas_id: baris.karyawan_id,
			data: { percobaan }
		});
		return {
			berhasil: false,
			sisa_percobaan: Math.max(0, KODE_MAKS_PERCOBAAN - percobaan),
			teks: percobaan >= KODE_MAKS_PERCOBAAN ? "Kode salah dan percobaan sudah habis. Minta kode baru." : `Kode tidak cocok. Sisa ${KODE_MAKS_PERCOBAAN - percobaan} percobaan.`
		};
	}
	return denganTransaksi(() => {
		k.prepare("UPDATE pengguna SET terverifikasi = 1, aktif = 1 WHERE usaha_id = ? AND jid = ?").run(usahaId, jid);
		k.prepare("DELETE FROM verifikasi_kode WHERE jid = ?").run(jid);
		const karyawan = k.prepare("SELECT * FROM karyawan WHERE id = ?").get(baris.karyawan_id);
		catatAudit({
			usaha_id: usahaId,
			jid,
			aksi: "karyawan:verifikasi",
			entitas: "karyawan",
			entitas_id: karyawan.id,
			data: { nama: karyawan.nama }
		});
		return {
			berhasil: true,
			karyawan,
			teks: `Nomor ini terverifikasi sebagai ${karyawan.nama}. Slip gaji boleh dikirim ke nomor ini.`
		};
	});
}
function karyawanTerverifikasi(usahaId) {
	return daftarKaryawan(usahaId, true).map((k) => ({
		...k,
		terverifikasi: Boolean(k.jid) && statusVerifikasi(usahaId, k.jid)
	}));
}
function ringkasKaryawan(usahaId) {
	const baris = karyawanTerverifikasi(usahaId).map((k) => ({
		id: k.id,
		nama: k.nama,
		jabatan: k.jabatan,
		nomor: k.jid ? samarkanNomor(k.jid) : null,
		terverifikasi: k.terverifikasi,
		gaji_pokok: Number(k.gaji_pokok),
		sisa_pinjaman: totalSisaPinjaman(k.id)
	}));
	const terverifikasi = baris.filter((b) => b.terverifikasi).length;
	const teks = baris.length === 0 ? "Belum ada karyawan aktif." : [`${baris.length} karyawan aktif; ${terverifikasi} nomor terverifikasi.`, ...baris.map((b) => `- ${b.nama}${b.jabatan ? ` (${b.jabatan})` : ""}: gaji pokok ${rupiah(b.gaji_pokok)}${b.nomor ? `, ${b.nomor} ${b.terverifikasi ? "terverifikasi" : "belum verifikasi"}` : ", tanpa nomor"}${b.sisa_pinjaman > 0 ? `, sisa pinjaman ${rupiah(b.sisa_pinjaman)}` : ""}`)].join("\n");
	return {
		jumlah: baris.length,
		terverifikasi,
		baris,
		teks
	};
}
var CATATAN_ESTIMASI = "BPJS dan PPh 21 di slip ini adalah estimasi, bukan hitungan resmi dan bukan bukti kepatuhan pajak.";
// src/buku/ekspor/csv.ts
function sel(nilai) {
	if (nilai === void 0 || nilai === null) return "\"\"";
	return `"${(typeof nilai === "number" ? String(Math.trunc(nilai)) : String(nilai)).replace(/"/g, "\"\"")}"`;
}
function renderCsv(dok) {
	const baris = [];
	baris.push([sel("Laporan"), sel(dok.judul)].join(";"));
	baris.push([sel("Usaha"), sel(dok.usaha)].join(";"));
	baris.push([sel("Periode"), sel(dok.periode)].join(";"));
	baris.push([sel("Dibuat"), sel(dok.dibuat)].join(";"));
	baris.push("");
	baris.push(sel("Ringkasan"));
	baris.push([
		sel("Keterangan"),
		sel("Nilai"),
		sel("Tampilan")
	].join(";"));
	for (const r of dok.ringkasan) baris.push([
		sel(r.label),
		sel(r.angka ?? ""),
		sel(r.nilai)
	].join(";"));
	for (const tabel of dok.tabel) {
		baris.push("");
		baris.push(sel(tabel.judul));
		baris.push(tabel.kolom.map((k) => sel(k.label)).join(";"));
		for (const row of tabel.baris) baris.push(row.map((v) => sel(v)).join(";"));
		if (tabel.catatan) baris.push(sel(tabel.catatan));
	}
	if (dok.catatan.length > 0) {
		baris.push("");
		baris.push(sel("Catatan"));
		for (const c of dok.catatan) baris.push(sel(c));
	}
	const teks = `${baris.join("\r\n")}\r\n`;
	return Buffer.from(`\uFEFF${teks}`, "utf8");
}
// src/buku/ekspor/pdf.ts
var MARGIN = 40;
var WARNA_TEKS = "#111827";
var WARNA_ABU = "#6b7280";
var WARNA_HEADER$1 = "#1f2937";
var WARNA_ZEBRA$1 = "#f9fafb";
var WARNA_GARIS = "#d1d5db";
function lebarKolom$1(tabel, lebarTersedia) {
	const bobot = tabel.kolom.map((k) => Math.max(.5, k.lebar ?? 1));
	const total = bobot.reduce((n, b) => n + b, 0);
	const minimum = 38;
	let lebar = bobot.map((b) => Math.max(minimum, Math.floor(b / total * lebarTersedia)));
	const selisih = lebar.reduce((n, w) => n + w, 0) - lebarTersedia;
	if (selisih > 0) {
		const terlebar = lebar.indexOf(Math.max(...lebar));
		lebar[terlebar] = Math.max(minimum, lebar[terlebar] - selisih);
	}
	return lebar;
}
function barisTinggi(doc, row, lebar, ukuran) {
	doc.font("Helvetica").fontSize(ukuran);
	const tinggi = row.map((nilai, i) => {
		const teks = typeof nilai === "number" ? angka$1(nilai) : String(nilai ?? "");
		return doc.heightOfString(teks || " ", {
			width: lebar[i] - 8,
			align: "left"
		});
	});
	return Math.max(14, ...tinggi) + 7;
}
function gambarTabel(doc, tabel) {
	const lebarTersedia = doc.page.width - 80;
	const lebar = lebarKolom$1(tabel, lebarTersedia);
	const x = MARGIN;
	let y = doc.y;
	const gambarHeader = () => {
		doc.save().rect(x, y, lebarTersedia, 22).fill(WARNA_HEADER$1).restore();
		doc.font("Helvetica-Bold").fontSize(8.5).fillColor("#ffffff");
		let kx = x;
		tabel.kolom.forEach((k, i) => {
			doc.text(k.label, kx + 4, y + 7, {
				width: lebar[i] - 8,
				align: "left",
				lineBreak: false
			});
			kx += lebar[i];
		});
		doc.fillColor(WARNA_TEKS);
		y += 22;
	};
	const batasBawah = () => doc.page.height - doc.page.margins.bottom - 24;
	gambarHeader();
	tabel.baris.forEach((row, indeks) => {
		const tinggi = barisTinggi(doc, row, lebar, 8.5);
		if (y + tinggi > batasBawah()) {
			doc.addPage();
			y = MARGIN;
			gambarHeader();
		}
		if (indeks % 2 === 1) doc.save().rect(x, y, lebarTersedia, tinggi).fill(WARNA_ZEBRA$1).restore();
		doc.font("Helvetica").fontSize(8.5).fillColor(WARNA_TEKS);
		let kx = x;
		row.forEach((nilai, i) => {
			const teks = typeof nilai === "number" ? angka$1(nilai) : String(nilai ?? "");
			const kanan = tabel.kolom[i]?.rata === "kanan";
			doc.text(teks || "-", kx + 4, y + 4, {
				width: lebar[i] - 8,
				align: kanan ? "right" : "left"
			});
			kx += lebar[i];
		});
		y += tinggi;
	});
	doc.save().moveTo(x, y).lineTo(x + lebarTersedia, y).strokeColor(WARNA_GARIS).stroke().restore();
	doc.y = y + 10;
}
function gambarRingkasan(doc, dok) {
	const x = MARGIN;
	const lebar = doc.page.width - 80;
	const tinggi = 22;
	doc.save().rect(x, doc.y, lebar, tinggi * Math.ceil(dok.ringkasan.length / 2)).fill("#f3f4f6").restore();
	let y = doc.y + 6;
	const kolom = 2;
	const lebarSel = lebar / kolom;
	dok.ringkasan.forEach((r, i) => {
		const kol = i % kolom;
		const bar = Math.floor(i / kolom);
		const px = 48 + kol * lebarSel;
		const py = y + bar * tinggi;
		doc.font("Helvetica").fontSize(8).fillColor(WARNA_ABU).text(r.label, px, py, { width: lebarSel - 16 });
		doc.font("Helvetica-Bold").fontSize(11).fillColor(WARNA_TEKS).text(r.nilai, px, py + 9, { width: lebarSel - 16 });
	});
	doc.y = y + tinggi * Math.ceil(dok.ringkasan.length / 2) + 4;
	doc.x = MARGIN;
}
async function renderPdf(dok) {
	const doc = new PDFDocument({
		size: "A4",
		margin: MARGIN,
		bufferPages: true,
		info: {
			Title: `${dok.judul} — ${dok.usaha}`,
			Author: dok.usaha,
			Creator: "Buku Usaha",
			CreationDate: /* @__PURE__ */ new Date()
		}
	});
	const potongan = [];
	doc.on("data", (bagian) => potongan.push(bagian));
	const selesai = new Promise((ok, gagal) => {
		doc.on("end", () => ok());
		doc.on("error", gagal);
	});
	doc.font("Helvetica-Bold").fontSize(8).fillColor(WARNA_ABU).text(dok.usaha.toUpperCase(), MARGIN, MARGIN);
	doc.moveDown(.2);
	doc.font("Helvetica-Bold").fontSize(18).fillColor(WARNA_TEKS).text(dok.judul);
	doc.font("Helvetica").fontSize(10).fillColor(WARNA_ABU).text(dok.periode);
	doc.fontSize(8).text(`Dibuat ${dok.dibuat}`);
	doc.moveDown(.6);
	doc.save().moveTo(MARGIN, doc.y).lineTo(doc.page.width - MARGIN, doc.y).strokeColor(WARNA_GARIS).stroke().restore();
	doc.moveDown(.8);
	gambarRingkasan(doc, dok);
	for (const tabel of dok.tabel) {
		doc.font("Helvetica-Bold").fontSize(11).fillColor(WARNA_TEKS).text(tabel.judul);
		doc.moveDown(.3);
		if (tabel.baris.length === 0) {
			doc.font("Helvetica-Oblique").fontSize(9).fillColor(WARNA_ABU).text("Tidak ada data.");
			doc.moveDown(.6);
		} else gambarTabel(doc, tabel);
		if (tabel.catatan) {
			doc.font("Helvetica-Oblique").fontSize(8).fillColor(WARNA_ABU).text(tabel.catatan);
			doc.moveDown(.5);
		}
	}
	if (dok.catatan.length > 0) {
		doc.moveDown(.4);
		for (const c of dok.catatan) doc.font("Helvetica").fontSize(8.5).fillColor(WARNA_ABU).text(`• ${c}`);
	}
	const marginBawah = doc.page.margins.bottom;
	doc.page.margins.bottom = 0;
	const rentang = doc.bufferedPageRange();
	for (let i = 0; i < rentang.count; i += 1) {
		doc.switchToPage(rentang.start + i);
		doc.font("Helvetica").fontSize(7.5).fillColor(WARNA_ABU);
		doc.text(`Halaman ${i + 1} dari ${rentang.count}`, MARGIN, doc.page.height - 32, {
			width: doc.page.width - 80,
			align: "right",
			lineBreak: false
		});
	}
	doc.page.margins.bottom = marginBawah;
	doc.end();
	await selesai;
	return Buffer.concat(potongan);
}
// src/buku/ekspor/png.ts
var LEBAR$1 = 1080;
var PADDING$1 = 32;
var FONT$1 = "DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif";
var MAKS_BARIS$1 = 25;
var WARNA$1 = {
	latar: "#ffffff",
	header: "#1f2937",
	teks: "#111827",
	abu: "#6b7280",
	garis: "#d1d5db",
	zebra: "#f9fafb",
	negatif: "#b91c1c"
};
function aman$1(teks) {
	return String(teks ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function teks$1(isi, x, y, opsi = {}) {
	const ukuran = opsi.ukuran ?? 14;
	const warna = opsi.warna ?? WARNA$1.teks;
	const berat = opsi.tebal ? " font-weight=\"bold\"" : "";
	const jangkar = opsi.rata === "kanan" ? " text-anchor=\"end\"" : "";
	return `<text x="${opsi.rata === "kanan" ? x + (opsi.lebar ?? 0) : x}" y="${y}" font-family="${FONT$1}" font-size="${ukuran}"${berat} fill="${warna}"${jangkar}>${aman$1(isi)}</text>`;
}
function lebarKolom(tabel, tersedia) {
	const bobot = tabel.kolom.map((k) => Math.max(.5, k.lebar ?? 1));
	const total = bobot.reduce((n, b) => n + b, 0);
	const minimum = 60;
	let lebar = bobot.map((b) => Math.max(minimum, Math.floor(b / total * tersedia)));
	const selisih = lebar.reduce((n, w) => n + w, 0) - tersedia;
	if (selisih > 0) {
		const terlebar = lebar.indexOf(Math.max(...lebar));
		lebar[terlebar] = Math.max(minimum, lebar[terlebar] - selisih);
	}
	return lebar;
}
function tinggiDokumen(dok) {
	const barisTabel = /* @__PURE__ */ new Map();
	let y = 140 + Math.ceil(dok.ringkasan.length / 2) * 34 + 10;
	for (const tabel of dok.tabel) {
		const dipakai = Math.min(MAKS_BARIS$1, tabel.baris.length);
		barisTabel.set(tabel.judul, dipakai);
		y += 34;
		if (dipakai > 0) y += 34 + dipakai * 30;
		else y += 26;
		y += tabel.catatan ? 24 : 12;
	}
	y += dok.catatan.length * 24;
	return {
		tinggi: Math.max(500, y + 70),
		barisTabel
	};
}
function svgPng(dok) {
	const { tinggi, barisTabel } = tinggiDokumen(dok);
	const bagian = [];
	const ditulis = [];
	bagian.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR$1}" height="${tinggi}" viewBox="0 0 ${LEBAR$1} ${tinggi}">`);
	bagian.push(`<rect width="${LEBAR$1}" height="${tinggi}" fill="${WARNA$1.latar}"/>`);
	bagian.push(`<rect width="${LEBAR$1}" height="118" fill="${WARNA$1.header}"/>`);
	bagian.push(teks$1(dok.usaha, PADDING$1, 38, {
		ukuran: 16,
		warna: "#e5e7eb"
	}));
	ditulis.push(dok.usaha);
	bagian.push(teks$1(dok.judul, PADDING$1, 72, {
		ukuran: 30,
		tebal: true,
		warna: "#ffffff"
	}));
	ditulis.push(dok.judul);
	bagian.push(teks$1(dok.periode, PADDING$1, 100, {
		ukuran: 15,
		warna: "#d1d5db"
	}));
	ditulis.push(dok.periode);
	let y = 150;
	const kolomLebar = 508;
	dok.ringkasan.forEach((r, i) => {
		const kol = i % 2;
		const bar = Math.floor(i / 2);
		const x = PADDING$1 + kol * kolomLebar;
		const py = y + bar * 34;
		bagian.push(teks$1(r.label, x, py, {
			ukuran: 13,
			warna: WARNA$1.abu
		}));
		bagian.push(teks$1(r.nilai, x, py + 18, {
			ukuran: 17,
			tebal: true
		}));
		ditulis.push(`${r.label}: ${r.nilai}`);
	});
	y += Math.ceil(dok.ringkasan.length / 2) * 34 + 16;
	const tersedia = 1016;
	for (const tabel of dok.tabel) {
		bagian.push(teks$1(tabel.judul, PADDING$1, y, {
			ukuran: 17,
			tebal: true
		}));
		ditulis.push(tabel.judul);
		y += 26;
		const lebar = lebarKolom(tabel, tersedia);
		bagian.push(`<rect x="${PADDING$1}" y="${y}" width="${tersedia}" height="32" fill="${WARNA$1.header}"/>`);
		let x = PADDING$1;
		tabel.kolom.forEach((k, i) => {
			const rata = k.rata === "kanan";
			bagian.push(teks$1(k.label, x + 8, y + 21, {
				ukuran: 12,
				tebal: true,
				warna: "#ffffff",
				...rata ? {
					rata: "kanan",
					lebar: lebar[i] - 16
				} : {}
			}));
			x += lebar[i];
		});
		y += 32;
		const baris = tabel.baris.slice(0, MAKS_BARIS$1);
		if (baris.length === 0) {
			bagian.push(teks$1("Tidak ada data.", 40, y + 18, {
				ukuran: 13,
				warna: WARNA$1.abu
			}));
			ditulis.push("Tidak ada data.");
			y += 26;
		} else baris.forEach((row, indeks) => {
			if (indeks % 2 === 1) bagian.push(`<rect x="${PADDING$1}" y="${y}" width="${tersedia}" height="30" fill="${WARNA$1.zebra}"/>`);
			let kx = PADDING$1;
			row.forEach((nilai, i) => {
				const kanan = tabel.kolom[i]?.rata === "kanan";
				const isi = typeof nilai === "number" ? angka$1(nilai) : String(nilai ?? "");
				const warna = typeof nilai === "number" && nilai < 0 ? WARNA$1.negatif : WARNA$1.teks;
				bagian.push(teks$1(isi, kx + 8, y + 20, {
					ukuran: 12.5,
					warna,
					...kanan ? {
						rata: "kanan",
						lebar: lebar[i] - 16
					} : {}
				}));
				kx += lebar[i];
			});
			ditulis.push(row.map((v) => typeof v === "number" ? angka$1(v) : String(v ?? "")).join(" | "));
			y += 30;
		});
		bagian.push(`<line x1="${PADDING$1}" y1="${y}" x2="1048" y2="${y}" stroke="${WARNA$1.garis}" stroke-width="1"/>`);
		y += 8;
		if (tabel.catatan) {
			bagian.push(teks$1(tabel.catatan, PADDING$1, y + 12, {
				ukuran: 12,
				warna: WARNA$1.abu
			}));
			ditulis.push(tabel.catatan);
			y += 22;
		}
		if (tabel.baris.length > barisTabel.get(tabel.judul)) {
			const sisa = tabel.baris.length - barisTabel.get(tabel.judul);
			bagian.push(teks$1(`${sisa} baris lain tidak ditampilkan; buka XLSX/PDF untuk lengkapnya.`, PADDING$1, y + 12, {
				ukuran: 12,
				warna: WARNA$1.abu
			}));
			ditulis.push(`${sisa} baris lain tidak ditampilkan`);
			y += 22;
		}
		y += 10;
	}
	if (dok.catatan.length > 0) for (const c of dok.catatan) {
		bagian.push(teks$1(c, PADDING$1, y + 12, {
			ukuran: 12,
			warna: WARNA$1.abu
		}));
		ditulis.push(c);
		y += 22;
	}
	bagian.push(teks$1(`Dibuat ${dok.dibuat}`, PADDING$1, tinggi - 32, {
		ukuran: 12,
		warna: WARNA$1.abu
	}));
	bagian.push("</svg>");
	return {
		svg: bagian.join("\n"),
		buffer: Buffer.alloc(0),
		lebar: LEBAR$1,
		tinggi,
		teks: ditulis
	};
}
async function renderPng(dok) {
	const hasil = svgPng(dok);
	const buffer = await sharp(Buffer.from(hasil.svg)).png({ compressionLevel: 9 }).toBuffer();
	return {
		...hasil,
		buffer
	};
}
// src/buku/ekspor/chart.ts
var LEBAR = 720;
var PADDING = 24;
var FONT = "DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif";
var WARNA = [
	"#2563eb",
	"#16a34a",
	"#f59e0b",
	"#dc2626",
	"#7c3aed",
	"#0891b2",
	"#db2777",
	"#65a30d"
];
function aman(teks) {
	return teks.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function teks(isi, x, y, opsi = {}) {
	const ukuran = opsi.ukuran ?? 13;
	const berat = opsi.tebal ? " font-weight=\"bold\"" : "";
	const jangkar = opsi.jangkar && opsi.jangkar !== "awal" ? ` text-anchor="${opsi.jangkar === "tengah" ? "middle" : "end"}"` : "";
	return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${ukuran}"${berat} fill="${opsi.warna ?? "#111827"}"${jangkar}>${aman(isi)}</text>`;
}
function potong$4(label, batas) {
	return label.length > batas ? `${label.slice(0, batas - 1)}…` : label;
}
function bersihkan(data) {
	return data.filter((d) => Number.isFinite(d.nilai) && d.nilai !== 0);
}
function kePng(svg) {
	return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
}
async function chartDonut(data, judul) {
	const irisan = bersihkan(data);
	if (irisan.length === 0) return void 0;
	const positif = irisan.filter((d) => d.nilai > 0);
	const total = positif.reduce((n, d) => n + d.nilai, 0);
	if (total <= 0) return void 0;
	const tinggi = Math.max(300, 96 + positif.length * 26);
	const cx = 200;
	const cy = tinggi / 2 + 18;
	const rLuar = 104;
	const rDalam = 58;
	const bagian = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}">`,
		`<rect width="${LEBAR}" height="${tinggi}" fill="#ffffff"/>`,
		teks(judul, PADDING, 32, {
			ukuran: 18,
			tebal: true
		})
	];
	let sudut = -Math.PI / 2;
	positif.forEach((d, i) => {
		const warna = WARNA[i % WARNA.length];
		if (positif.length === 1) {
			bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rLuar}" fill="${warna}"/>`);
			bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rDalam}" fill="#ffffff"/>`);
			return;
		}
		const lebar = d.nilai / total * Math.PI * 2;
		const akhir = sudut + lebar;
		const busur = (r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
		const besar = lebar > Math.PI ? 1 : 0;
		bagian.push(`<path d="M ${busur(rLuar, sudut)} A ${rLuar} ${rLuar} 0 ${besar} 1 ${busur(rLuar, akhir)} L ${busur(rDalam, akhir)} A ${rDalam} ${rDalam} 0 ${besar} 0 ${busur(rDalam, sudut)} Z" fill="${warna}"/>`);
		sudut = akhir;
	});
	bagian.push(teks("Total", cx, cy - 4, {
		ukuran: 11,
		warna: "#6b7280",
		jangkar: "tengah"
	}));
	bagian.push(teks(rupiah(total), cx, cy + 16, {
		ukuran: 14,
		tebal: true,
		jangkar: "tengah"
	}));
	const xLegenda = 380;
	let y = 96;
	positif.forEach((d, i) => {
		const warna = WARNA[i % WARNA.length];
		bagian.push(`<rect x="${xLegenda}" y="${y - 11}" width="12" height="12" fill="${warna}"/>`);
		bagian.push(teks(potong$4(d.label, 24), 400, y, { ukuran: 13 }));
		bagian.push(teks(rupiah(d.nilai), 696, y, {
			ukuran: 13,
			jangkar: "akhir"
		}));
		y += 26;
	});
	bagian.push("</svg>");
	return kePng(bagian.join("\n"));
}
async function chartBar(data, judul) {
	const baris = bersihkan(data);
	if (baris.length === 0) return void 0;
	const maks = Math.max(...baris.map((d) => Math.abs(d.nilai)));
	if (maks <= 0) return void 0;
	const tinggi = Math.max(220, 76 + baris.length * 42);
	const xBar = 210;
	const lebarMaks = 356;
	const bagian = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}">`,
		`<rect width="${LEBAR}" height="${tinggi}" fill="#ffffff"/>`,
		teks(judul, PADDING, 32, {
			ukuran: 18,
			tebal: true
		})
	];
	let y = 76;
	baris.forEach((d, i) => {
		const warna = d.nilai < 0 ? "#dc2626" : WARNA[i % WARNA.length];
		const lebar = Math.max(2, Math.round(Math.abs(d.nilai) / maks * lebarMaks));
		bagian.push(teks(potong$4(d.label, 18), PADDING, y + 4, { ukuran: 13 }));
		bagian.push(`<rect x="${xBar}" y="${y - 12}" width="${lebar}" height="20" rx="3" fill="${warna}"/>`);
		bagian.push(teks(rupiah(d.nilai), xBar + lebar + 10, y + 4, { ukuran: 12 }));
		y += 42;
	});
	bagian.push("</svg>");
	return kePng(bagian.join("\n"));
}
function ukuranPng(png) {
	return {
		lebar: png.readUInt32BE(16),
		tinggi: png.readUInt32BE(20)
	};
}
function angkaRingkasan(dok, label) {
	return dok.ringkasan.find((r) => r.label === label)?.angka ?? 0;
}
function akunTabel(dok, judul) {
	const tabel = dok.tabel.find((t) => t.judul === judul);
	if (!tabel) return [];
	return tabel.baris.filter((b) => String(b[0] ?? "") !== "").map((b) => ({
		label: String(b[1] ?? ""),
		nilai: Number(b[2] ?? 0)
	}));
}
async function gambar(jenis, judul, data) {
	const png = jenis === "donut" ? await chartDonut(data, judul) : await chartBar(data, judul);
	return png ? {
		judul,
		png,
		...ukuranPng(png)
	} : void 0;
}
async function pilihGrafik(dok) {
	switch (dok.jenis) {
		case "laba_rugi": {
			const g = await gambar("donut", "Komposisi beban", akunTabel(dok, "Beban"));
			return g ? [g] : [];
		}
		case "neraca": {
			const g = await gambar("donut", "Komposisi aset", [...akunTabel(dok, "Aset Lancar"), ...akunTabel(dok, "Aset Tetap")]);
			return g ? [g] : [];
		}
		case "rekap_periode": {
			const g = await gambar("bar", "Masuk dan keluar", [{
				label: "Masuk",
				nilai: angkaRingkasan(dok, "Masuk")
			}, {
				label: "Keluar",
				nilai: angkaRingkasan(dok, "Keluar")
			}]);
			return g ? [g] : [];
		}
		case "arus_kas": {
			const g = await gambar("bar", "Arus kas per kategori", (dok.tabel.find((t) => t.judul === "Arus Kas per Kategori")?.baris ?? []).filter((b) => String(b[0] ?? "") !== "Total").map((b) => ({
				label: String(b[0] ?? ""),
				nilai: Number(b[3] ?? 0)
			})));
			return g ? [g] : [];
		}
		default: return [];
	}
}
// src/buku/ekspor/xlsx.ts
var FORMAT_ANGKA = "#,##0;[Red](#,##0)";
var WARNA_HEADER = "FF1F2937";
var WARNA_ZEBRA = "FFF9FAFB";
function namaSheet(nama, dipakai) {
	const bersih = nama.replace(/[\[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim() || "Data";
	let calon = bersih.slice(0, 31);
	let i = 2;
	while (dipakai.has(calon.toLowerCase())) {
		const akhiran = ` (${i})`;
		calon = `${bersih.slice(0, 31 - akhiran.length)}${akhiran}`;
		i += 1;
	}
	dipakai.add(calon.toLowerCase());
	return calon;
}
function tulisTabel(ws, tabel) {
	const kolom = tabel.kolom;
	ws.columns = kolom.map((k) => ({ width: Math.max(10, Math.min(60, (k.lebar ?? 1) * 16)) }));
	const header = ws.addRow(kolom.map((k) => k.label));
	header.height = 22;
	header.eachCell((cell) => {
		cell.font = {
			bold: true,
			color: { argb: "FFFFFFFF" }
		};
		cell.fill = {
			type: "pattern",
			pattern: "solid",
			fgColor: { argb: WARNA_HEADER }
		};
		cell.alignment = {
			vertical: "middle",
			horizontal: "left"
		};
	});
	tabel.baris.forEach((row, indeks) => {
		const baris = ws.addRow(row.map((nilai) => nilai === "" ? null : nilai));
		if (indeks % 2 === 1) baris.eachCell((cell) => {
			cell.fill = {
				type: "pattern",
				pattern: "solid",
				fgColor: { argb: WARNA_ZEBRA }
			};
		});
		baris.eachCell((cell, colNumber) => {
			const k = kolom[colNumber - 1];
			if (typeof cell.value === "number") cell.numFmt = FORMAT_ANGKA;
			cell.alignment = {
				vertical: "middle",
				horizontal: k?.rata === "kanan" ? "right" : "left",
				wrapText: true
			};
		});
	});
	if (tabel.catatan) {
		const catatan = ws.addRow([tabel.catatan]);
		catatan.font = {
			italic: true,
			color: { argb: "FF6B7280" }
		};
	}
	ws.views = [{
		state: "frozen",
		ySplit: 1
	}];
	ws.autoFilter = {
		from: {
			row: 1,
			column: 1
		},
		to: {
			row: 1,
			column: Math.max(1, kolom.length)
		}
	};
	ws.pageSetup = {
		orientation: "landscape",
		fitToPage: true,
		fitToWidth: 1,
		fitToHeight: 0
	};
}
async function renderXlsx(dok) {
	const wb = new ExcelJS.Workbook();
	wb.creator = "Buku Usaha";
	wb.created = /* @__PURE__ */ new Date();
	wb.title = `${dok.judul} — ${dok.usaha}`;
	const dipakai = /* @__PURE__ */ new Set();
	const ring = wb.addWorksheet(namaSheet("Ringkasan", dipakai));
	ring.columns = [{ width: 34 }, { width: 24 }];
	ring.addRow([dok.judul]).font = {
		bold: true,
		size: 16
	};
	ring.mergeCells("A1:B1");
	ring.addRow([dok.usaha]).font = {
		bold: true,
		size: 12
	};
	ring.mergeCells("A2:B2");
	ring.addRow(["Periode", dok.periode]);
	ring.addRow(["Dibuat", dok.dibuat]);
	ring.addRow([]);
	ring.addRow(["Keterangan", "Nilai"]).eachCell((cell) => {
		cell.font = {
			bold: true,
			color: { argb: "FFFFFFFF" }
		};
		cell.fill = {
			type: "pattern",
			pattern: "solid",
			fgColor: { argb: WARNA_HEADER }
		};
	});
	for (const r of dok.ringkasan) {
		const baris = ring.addRow([r.label, r.angka ?? r.nilai]);
		if (r.angka !== void 0) baris.getCell(2).numFmt = FORMAT_ANGKA;
		baris.getCell(2).alignment = { horizontal: "right" };
	}
	ring.getColumn(1).font = { size: 11 };
	if (dok.catatan.length > 0) {
		ring.addRow([]);
		for (const c of dok.catatan) {
			const baris = ring.addRow([c]);
			baris.font = {
				italic: true,
				color: { argb: "FF6B7280" }
			};
			ring.mergeCells(baris.number, 1, baris.number, 2);
		}
	}
	for (const tabel of dok.tabel) tulisTabel(wb.addWorksheet(namaSheet(tabel.judul, dipakai)), tabel);
	const grafik = await pilihGrafik(dok);
	let barisGrafik = ring.rowCount + 1;
	for (const g of grafik) {
		const id = wb.addImage({
			buffer: g.png,
			extension: "png"
		});
		const barisTinggi = Math.ceil(540 * g.tinggi / g.lebar / 20);
		ring.addImage(id, {
			tl: {
				col: 0,
				row: barisGrafik
			},
			br: {
				col: 3,
				row: barisGrafik + barisTinggi
			}
		});
		barisGrafik += barisTinggi + 1;
	}
	const buffer = await wb.xlsx.writeBuffer();
	return Buffer.from(buffer);
}
// src/buku/ekspor/zip.ts
var TABEL_CRC = (() => {
	const tabel = /* @__PURE__ */ new Uint32Array(256);
	for (let i = 0; i < 256; i += 1) {
		let c = i;
		for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1;
		tabel[i] = c >>> 0;
	}
	return tabel;
})();
function crc32(data) {
	let c = 0xffffffff;
	for (let i = 0; i < data.length; i += 1) c = TABEL_CRC[(c ^ data[i]) & 255] ^ c >>> 8;
	return (c ^ 0xffffffff) >>> 0;
}
function waktuDos(d) {
	const tahun = Math.max(1980, Math.min(2107, d.getFullYear()));
	return {
		waktu: d.getHours() << 11 | d.getMinutes() << 5 | Math.floor(d.getSeconds() / 2),
		tanggal: tahun - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate()
	};
}
function namaEntriZip(nama) {
	const bersih = nama.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.\./g, "_").replace(/[^A-Za-z0-9._/-]/g, "-");
	if (!bersih || bersih.endsWith("/")) throw new Error(`Nama entri ZIP tidak valid: ${nama}`);
	return bersih;
}
function namaEntri(nama) {
	return namaEntriZip(nama);
}
function buatZip(entri, waktu = /* @__PURE__ */ new Date()) {
	if (entri.length === 0) throw new Error("ZIP butuh minimal satu entri.");
	if (entri.length > 500) throw new Error("ZIP maksimal 500 entri.");
	const { waktu: dosWaktu, tanggal: dosTanggal } = waktuDos(waktu);
	const lokal = [];
	const pusat = [];
	let offset = 0;
	for (const item of entri) {
		const nama = Buffer.from(namaEntri(item.nama), "utf8");
		const data = item.data;
		const terkompresi = deflateRawSync(data, { level: 9 });
		const crc = crc32(data);
		const header = Buffer.alloc(30);
		header.writeUInt32LE(67324752, 0);
		header.writeUInt16LE(20, 4);
		header.writeUInt16LE(2048, 6);
		header.writeUInt16LE(8, 8);
		header.writeUInt16LE(dosWaktu, 10);
		header.writeUInt16LE(dosTanggal, 12);
		header.writeUInt32LE(crc >>> 0, 14);
		header.writeUInt32LE(terkompresi.length, 18);
		header.writeUInt32LE(data.length, 22);
		header.writeUInt16LE(nama.length, 26);
		header.writeUInt16LE(0, 28);
		lokal.push(header, nama, terkompresi);
		const sentral = Buffer.alloc(46);
		sentral.writeUInt32LE(33639248, 0);
		sentral.writeUInt16LE(20, 4);
		sentral.writeUInt16LE(20, 6);
		sentral.writeUInt16LE(2048, 8);
		sentral.writeUInt16LE(8, 10);
		sentral.writeUInt16LE(dosWaktu, 12);
		sentral.writeUInt16LE(dosTanggal, 14);
		sentral.writeUInt32LE(crc >>> 0, 16);
		sentral.writeUInt32LE(terkompresi.length, 20);
		sentral.writeUInt32LE(data.length, 24);
		sentral.writeUInt16LE(nama.length, 28);
		sentral.writeUInt16LE(0, 30);
		sentral.writeUInt16LE(0, 32);
		sentral.writeUInt16LE(0, 34);
		sentral.writeUInt16LE(0, 36);
		sentral.writeUInt32LE(0, 38);
		sentral.writeUInt32LE(offset, 42);
		pusat.push(sentral, nama);
		offset += header.length + nama.length + terkompresi.length;
	}
	const isi = Buffer.concat(lokal);
	const direktori = Buffer.concat(pusat);
	const akhir = Buffer.alloc(22);
	akhir.writeUInt32LE(0x6054b50, 0);
	akhir.writeUInt16LE(0, 4);
	akhir.writeUInt16LE(0, 6);
	akhir.writeUInt16LE(entri.length, 8);
	akhir.writeUInt16LE(entri.length, 10);
	akhir.writeUInt32LE(direktori.length, 12);
	akhir.writeUInt32LE(isi.length, 16);
	akhir.writeUInt16LE(0, 20);
	return Buffer.concat([
		isi,
		direktori,
		akhir
	]);
}
// src/buku/ekspor/laporan.ts
function bangunDokumen(p) {
	const nama = p.usaha.nama;
	if ((p.format === "xlsx" || p.format === "csv" || p.format === "zip") && p.jenis !== "rekap_gaji" && p.jenis !== "riwayat") {
		const dasar = bangunDasar(p);
		return dokumenPembukuanLengkap(nama, riwayatTransaksi(p.usaha.id, p.batasRiwayat), dasar.ringkasan, dasar.tabel.filter((t) => !/^Transaksi$/i.test(t.judul.trim())), [`Ringkasan di atas adalah ${dasar.judul} ${dasar.periode}.`]);
	}
	return bangunDasar(p);
}
function bangunDasar(p) {
	const nama = p.usaha.nama;
	switch (p.jenis) {
		case "rekap_harian": return dokumenRekapHarian(nama, rekapHarian(p.usaha.id, p.tanggal ?? p.dari));
		case "rekap_periode": return dokumenRekapPeriode(nama, rekapPeriode(p.usaha.id, p.dari, p.sampai));
		case "laba_rugi": return dokumenLabaRugi(nama, labaRugi(p.usaha.id, p.dari, p.sampai));
		case "neraca": return dokumenNeraca(nama, neraca(p.usaha.id, p.tanggal ?? p.sampai));
		case "arus_kas": return dokumenArusKas(nama, arusKas(p.usaha.id, p.dari, p.sampai));
		case "buku_besar":
			if (!p.akun) throw new Error("buku_besar butuh akun");
			return dokumenBukuBesar(nama, bukuBesar(p.usaha.id, p.akun, p.dari, p.sampai));
		case "daftar_jurnal": {
			const dok = dokumenDaftarJurnal(nama, daftarJurnal(p.usaha.id, p.dari, p.sampai, p.batas ?? 200));
			const rincian = rincianJurnal(p.usaha.id, p.dari, p.sampai);
			if (rincian.baris.length > 0) dok.tabel.push(dokumenRincianJurnal(nama, rincian).tabel[0]);
			return dok;
		}
		case "rekap_gaji": return dokumenRekapGaji(nama, rekapGaji(p.usaha.id, p.dari.slice(0, 7)));
		case "riwayat": return dokumenRiwayat(nama, riwayatTransaksi(p.usaha.id, p.batasRiwayat));
	}
}
function hitungBaris$1(dok) {
	return dok.tabel.reduce((n, t) => n + t.baris.length, 0);
}
function namaDenganEkstensi(dok, format) {
	return `${dok.namaBerkas}.${format}`;
}
async function render(dok, format) {
	switch (format) {
		case "xlsx": return renderXlsx(dok);
		case "pdf": return renderPdf(dok);
		case "png": return (await renderPng(dok)).buffer;
		case "csv": return renderCsv(dok);
	}
}
async function entriLengkap(dok) {
	const [xlsx, pdf, png, csv] = await Promise.all([
		render(dok, "xlsx"),
		render(dok, "pdf"),
		render(dok, "png"),
		render(dok, "csv")
	]);
	return [
		{
			nama: namaDenganEkstensi(dok, "xlsx"),
			data: xlsx
		},
		{
			nama: namaDenganEkstensi(dok, "pdf"),
			data: pdf
		},
		{
			nama: namaDenganEkstensi(dok, "png"),
			data: png
		},
		{
			nama: namaDenganEkstensi(dok, "csv"),
			data: csv
		}
	];
}
async function buatEkspor(p) {
	const dok = bangunDokumen(p);
	const baris = hitungBaris$1(dok);
	let isi;
	let nama;
	if (p.format === "zip") {
		isi = buatZip(await entriLengkap(dok));
		nama = `${dok.namaBerkas}.zip`;
	} else {
		isi = await render(dok, p.format);
		nama = namaDenganEkstensi(dok, p.format);
	}
	const berkas = tulisEkspor(p.usaha.id, nama, isi);
	const ringkas = dok.ringkasan.filter((r) => r.angka !== void 0).slice(0, 5).map((r) => `${r.label}: ${r.nilai}`).join("; ");
	return {
		dokumen: dok,
		berkas,
		format: p.format,
		jumlah_baris: baris,
		teks: `${dok.judul} ${dok.periode} sedang dikirim sebagai ${p.format.toUpperCase()} (${Math.max(1, Math.round(berkas.ukuran / 1024))} KB). ${ringkas}`.trim()
	};
}
// src/tools/buku.ts
function galatBisnis$2(error) {
	if (error instanceof BukuError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message,
		...error.rincian ?? {}
	});
	throw error;
}
var NOMINAL$2 = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(0xe8d4a50fff));
function tanggalAtauHariIni(nilai) {
	return validasiTanggal(nilai ?? tanggalWib());
}
function rentangAtauBulanIni$1(dari, sampai) {
	const bawaan = rentangBulanIni();
	return {
		dari: validasiTanggal(dari ?? (sampai ? awalBulan(validasiTanggal(sampai)) : bawaan.dari)),
		sampai: validasiTanggal(sampai ?? (dari ? akhirBulan(validasiTanggal(dari)) : bawaan.sampai))
	};
}
function catatSaldoAwalKas(usahaId, jid, jumlah, akunKas) {
	const kas = cariAkunKas(usahaId, akunKas);
	if (!kas.akun) throw new BukuError("akun_tidak_dikenal", kas.alasan ?? `Akun kas "${akunKas}" tidak dikenal.`, { pilihan: kas.pilihan });
	return {
		nomor: saldoAwal({
			usaha_id: usahaId,
			oleh: jid,
			tanggal: tanggalWib(),
			akun: [{
				akun: kas.akun,
				jumlah
			}]
		}).jurnal.nomor,
		akun: `${kas.akun.nama} (${kas.akun.kode})`
	};
}
function aturUsahaTool(jid) {
	return defineTool({
		name: "atur_usaha",
		description: "Buat buku baru atau perbarui profil buku yang sedang aktif untuk nomor ini, lalu siapkan daftar akun dan kategori pembukuan. Panggil saat user meminta mengaktifkan pembukuan atau menyebut nama buku pertama kali. Nomor yang membuat buku menjadi pemilik buku itu. Satu nomor boleh punya beberapa buku terpisah (misalnya buku usaha dan buku pribadi): kalau user minta buku BARU, panggil dengan \"baru\" = true dan sebut \"tipe_buku\". Nomor yang terdaftar sebagai admin/akuntan di buku orang lain JUGA boleh membuat buku sendiri dengan \"baru\" = true; yang tidak boleh bagi mereka hanya mengubah profil buku bersama. Tanpa \"baru\", tool ini hanya mengubah profil buku yang sedang aktif dan itu hanya untuk pemiliknya. Cukup tanyakan nama bukunya dan berapa uang di kas/bank sekarang; isi \"saldo_awal\" dengan angka itu supaya buku langsung siap dipakai. Jangan menanyakan jenis usaha, PKP, atau NPWP. Kalau saldo_awal kosong, buku tetap dibuat dan saldo bisa dicatat belakangan lewat saldo_awal.",
		input: v.object({
			nama: v.pipe(v.string(), v.minLength(2), v.maxLength(120)),
			saldo_awal: v.optional(v.pipe(v.number(), v.integer(), v.maxValue(0xe8d4a50fff))),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			jenis_usaha: v.optional(v.picklist([
				"dagang",
				"jasa",
				"campuran"
			])),
			pkp: v.optional(v.boolean()),
			npwp: v.optional(v.pipe(v.string(), v.maxLength(30))),
			baru: v.optional(v.boolean()),
			tipe_buku: v.optional(v.picklist(["usaha", "pribadi"]))
		}),
		async run({ data }) {
			try {
				const akses = aksesBuku(jid);
				const nama = data.nama.trim();
				if (nama.length < 2) throw new BukuError("nama_tidak_valid", "Nama usaha minimal 2 karakter.");
				const tahun = tanggalWib().slice(0, 4);
				const tipe = data.tipe_buku ?? "usaha";
				const buatBuku = () => denganTransaksi(() => {
					const k = koneksiBuku();
					const simpan = k.prepare(`INSERT INTO usaha
								   (nama, pemilik_jid, jenis_usaha, npwp, pkp, tarif_ppn_bp,
								    zona, tahun_buku_mulai, dibuat, tipe_buku)
								 VALUES (?, ?, ?, ?, ?, 1100, 'Asia/Jakarta', ?, ?, ?)`).run(nama, jid, data.jenis_usaha ?? "campuran", data.npwp?.trim() || null, data.pkp ? 1 : 0, `${tahun}-01-01`, waktuIso(), tipe);
					const usahaId = Number(simpan.lastInsertRowid);
					const seed = seedCoa(usahaId);
					k.prepare(`INSERT INTO pengguna (usaha_id, jid, nama, peran, aktif, terverifikasi, dibuat)
							 VALUES (?, ?, ?, 'pemilik', 1, 1, ?)`).run(usahaId, jid, null, waktuIso());
					catatAudit({
						usaha_id: usahaId,
						jid,
						aksi: "usaha:buat",
						entitas: "usaha",
						entitas_id: usahaId,
						data: {
							nama,
							tipe_buku: tipe,
							jenis_usaha: data.jenis_usaha ?? "campuran",
							pkp: Boolean(data.pkp),
							akun: seed.akun,
							kategori: seed.kategori
						}
					});
					const saldo = data.saldo_awal === void 0 ? void 0 : catatSaldoAwalKas(usahaId, jid, data.saldo_awal, data.akun_kas);
					k.prepare(`INSERT INTO buku_aktif (jid, usaha_id) VALUES (?, ?)
							 ON CONFLICT(jid) DO UPDATE SET usaha_id = excluded.usaha_id`).run(jid, usahaId);
					return {
						usahaId,
						seed,
						saldo
					};
				});
				const jawabBukuBaru = (hasil, bukuBaru) => {
					const saldoTeks = hasil.saldo ? `Saldo awal ${rupiah(data.saldo_awal)} tercatat sebagai ${hasil.saldo.nomor} di ${hasil.saldo.akun}.` : "Saldo awal belum dicatat.";
					const langkah = hasil.saldo ? "Langkah berikutnya: catat pemasukan atau pengeluaran pertama." : "Langkah berikutnya: tanyakan berapa uang di kas/bank sekarang, lalu catat lewat saldo_awal.";
					return JSON.stringify({
						ok: true,
						buku_baru: bukuBaru,
						usaha_id: hasil.usahaId,
						nama,
						tipe_buku: tipe,
						peran: "pemilik",
						jumlah_akun: hasil.seed.akun,
						jumlah_kategori: hasil.seed.kategori,
						kas_default: "Kas (1101)",
						saldo_awal: hasil.saldo?.nomor ?? null,
						saldo_kas: hasil.saldo ? data.saldo_awal : null,
						teks: `Buku "${nama}" siap dipakai dan sekarang aktif. ${saldoTeks} ${langkah}`
					});
				};
				if (!akses.ada_usaha) return jawabBukuBaru(buatBuku(), false);
				if (!akses.terdaftar) throw new BukuError("usaha_sudah_ada", "Buku sudah terdaftar untuk nomor lain. Hanya pemilik yang bisa mengubah profilnya.");
				if (!data.baru && akses.peran !== "pemilik") throw new BukuError("usaha_sudah_ada", "Hanya pemilik yang bisa mengubah profil buku. Untuk membuat buku BARU milik Anda sendiri, panggil lagi dengan baru: true.");
				if (data.baru) {
					if (daftarBukuMilik(jid).map((b) => b.usaha.nama.trim().toLowerCase()).includes(nama.toLowerCase())) throw new BukuError("buku_sudah_ada", `Nomor ini sudah punya buku bernama "${nama}". Pilih nama lain.`);
					return jawabBukuBaru(buatBuku(), true);
				}
				const lama = akses.pengguna.usaha;
				const baru = {
					nama,
					jenis_usaha: data.jenis_usaha ?? lama.jenis_usaha,
					npwp: data.npwp === void 0 ? lama.npwp : data.npwp.trim() || null,
					pkp: data.pkp === void 0 ? Boolean(lama.pkp) : data.pkp,
					tipe_buku: data.tipe_buku ?? lama.tipe_buku ?? "usaha"
				};
				denganTransaksi(() => {
					koneksiBuku().prepare(`UPDATE usaha SET nama = ?, jenis_usaha = ?, npwp = ?, pkp = ?, tipe_buku = ?
							 WHERE id = ?`).run(baru.nama, baru.jenis_usaha, baru.npwp, baru.pkp ? 1 : 0, baru.tipe_buku, lama.id);
					catatAudit({
						usaha_id: lama.id,
						jid,
						aksi: "usaha:ubah",
						entitas: "usaha",
						entitas_id: lama.id,
						data: {
							sebelum: {
								nama: lama.nama,
								jenis_usaha: lama.jenis_usaha,
								npwp: lama.npwp,
								pkp: Boolean(lama.pkp),
								tipe_buku: lama.tipe_buku
							},
							sesudah: baru
						}
					});
				});
				return JSON.stringify({
					ok: true,
					sudah_ada: true,
					usaha_id: lama.id,
					nama: baru.nama,
					tipe_buku: baru.tipe_buku,
					jenis_usaha: baru.jenis_usaha,
					pkp: baru.pkp,
					npwp: baru.npwp,
					kas_default: "Kas (1101)",
					teks: `Profil buku "${baru.nama}" diperbarui.${data.saldo_awal === void 0 ? "" : " Saldo awal tidak diubah di sini; kalau belum pernah dicatat, pakai saldo_awal."}`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function daftarBukuTool(jid) {
	return defineTool({
		name: "daftar_buku",
		description: "Tampilkan semua buku yang terdaftar untuk nomor WhatsApp ini: nama, tipe (usaha atau pribadi), saldo kas sekarang, dan mana yang sedang aktif. Panggil saat user bertanya buku apa saja yang dia punya, atau saat perlu memastikan buku mana yang aktif sebelum mencatat. Jangan mengarang nama buku; sebutkan persis yang dikembalikan tool ini.",
		input: v.object({}),
		async run() {
			try {
				const milik = daftarBukuMilik(jid);
				if (milik.length === 0) return JSON.stringify({
					ok: true,
					jumlah: 0,
					buku: [],
					teks: "Nomor ini belum punya buku."
				});
				const aktif = peranBuku(jid)?.usaha_id;
				const buku = milik.map((b) => {
					const kas = saldoKas(b.usaha.id);
					return {
						usaha_id: b.usaha.id,
						nama: b.usaha.nama,
						tipe_buku: b.usaha.tipe_buku ?? "usaha",
						peran: b.peran,
						saldo_kas: kas.total,
						aktif: b.usaha.id === aktif
					};
				});
				const baris = buku.map((b) => `- ${b.nama} (${b.tipe_buku === "pribadi" ? "pribadi" : "usaha"}) — kas ${rupiah(b.saldo_kas)}${b.aktif ? " — *aktif*" : ""}`);
				return JSON.stringify({
					ok: true,
					jumlah: buku.length,
					aktif: buku.find((b) => b.aktif)?.nama ?? null,
					buku,
					teks: `Buku nomor ini:\n${baris.join("\n")}`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function pilihBukuTool(jid) {
	return defineTool({
		name: "pilih_buku",
		description: "Ganti buku yang sedang aktif untuk nomor ini. Sebut nama buku (atau id-nya kalau user menyebut angka). Hanya buku milik nomor ini yang bisa dipilih. Setelah pindah buku, SEMUA laporan, jurnal, dan gaji mengikuti buku itu. Jangan memilih buku tanpa permintaan jelas dari user, dan jangan pernah memindahkan transaksi antar buku.",
		input: v.object({
			nama: v.optional(v.pipe(v.string(), v.maxLength(120))),
			id: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)))
		}),
		async run({ data }) {
			try {
				if (!data.nama && data.id === void 0) throw new BukuError("acuan_kosong", "Sebut nama atau id buku yang mau dipilih.");
				if (daftarBukuMilik(jid).length === 0) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di buku mana pun.");
				const hasil = pilihBuku(jid, {
					nama: data.nama,
					id: data.id
				});
				return JSON.stringify({
					ok: true,
					usaha_id: hasil.usaha.id,
					nama: hasil.usaha.nama,
					tipe_buku: hasil.usaha.tipe_buku ?? "usaha",
					peran: hasil.peran,
					teks: `Sekarang aktif buku "${hasil.usaha.nama}". Semua catatan dan laporan berikutnya memakai buku ini.`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function saldoSetelah(usahaId, kode, tanggal, delta) {
	const akun = saldoKas(usahaId, tanggal).per_akun.find((a) => a.kode === kode);
	const sebelum = Number(akun?.saldo ?? 0);
	return {
		saldo_sebelum: sebelum,
		saldo_sesudah: sebelum + delta
	};
}
function saranSaldoAwal(usahaId) {
	const k = koneksiBuku();
	if (k.prepare("SELECT 1 FROM jurnal WHERE usaha_id = ? AND kunci_unik = 'saldo_awal' LIMIT 1").get(usahaId)) return void 0;
	const jumlahKas = k.prepare(`SELECT COUNT(DISTINCT j.id) AS n FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND a.is_kas = 1`).get(usahaId);
	if (Number(jumlahKas?.n ?? 0) > 1) return void 0;
	return "Belum ada saldo awal yang dicatat. Kalau uang di kas memang ada sejak awal, catat dulu saldo awalnya supaya laporan tidak terlihat minus.";
}
function saldoAkunSampai(usahaId, kode, tanggal) {
	const baris = saldoAkun(usahaId, { sampai: tanggal }).find((a) => a.kode === kode);
	return Number(baris?.saldo ?? 0);
}
function jawabSaldoMinus(posisi, akun, tanggal) {
	return JSON.stringify({
		ok: false,
		kode: "saldo_minus",
		alasan: `Transaksi ini membuat saldo ${akun.nama} menjadi ${rupiah(posisi.saldo_sesudah)} per ${tanggal}. Belum ada yang dicatat.`,
		akun: {
			kode: akun.kode,
			nama: akun.nama
		},
		saldo_sebelum: posisi.saldo_sebelum,
		saldo_sesudah: posisi.saldo_sesudah,
		butuh: ["izinkan_saldo_minus"]
	});
}
function sudahAdaDuplikat(opsi) {
	const sisiKas = opsi.jenis === "masuk" ? "debit" : "kredit";
	const sisiLawan = opsi.jenis === "masuk" ? "kredit" : "debit";
	return koneksiBuku().prepare(`SELECT j.nomor FROM jurnal j
			 WHERE j.usaha_id = ? AND j.tanggal = ? AND j.jenis = ? AND j.status = 'final'
			   AND lower(trim(j.keterangan)) = lower(trim(?))
			   AND (SELECT COALESCE(SUM(debit), 0) FROM jurnal_baris b WHERE b.jurnal_id = j.id) = ?
			   AND EXISTS (SELECT 1 FROM jurnal_baris b WHERE b.jurnal_id = j.id AND b.akun_id = ? AND b.${sisiKas} = ?)
			   AND EXISTS (SELECT 1 FROM jurnal_baris b WHERE b.jurnal_id = j.id AND b.akun_id = ? AND b.${sisiLawan} = ?)
			   AND NOT EXISTS (SELECT 1 FROM jurnal j2 WHERE j2.reversal_dari = j.id)
			 LIMIT 1`).get(opsi.usaha_id, opsi.tanggal, opsi.jenis, opsi.keterangan, opsi.jumlah, opsi.akun_kas_id, opsi.jumlah, opsi.lawan_akun_id, opsi.jumlah)?.nomor;
}
function catatTransaksiTool(jid) {
	return defineTool({
		name: "catat_transaksi",
		description: "Catat satu transaksi uang masuk atau keluar ke buku usaha ini. Pakai saat user mengatakan uang masuk, uang keluar, beli, jual, bayar, terima, atau transfer. Jangan menghitung total atau saldo sendiri; tool ini yang menghitung dan mengembalikan saldo. Jumlah dalam rupiah utuh (150000, bukan \"150rb\" atau \"1,5jt\"). Tanggal \"YYYY-MM-DD\" WIB; kalau user tidak menyebut tanggal, kosongkan dan tool memakai hari ini. Kategori wajib; kalau tidak yakin, panggil dengan kategori yang paling dekat — tool akan mengembalikan daftar pilihan kalau tidak cocok. Pilih akun kas/bank lewat \"akun_kas\" kalau user menyebutnya (misalnya \"BCA\"); kalau tidak, dipakai kas default. Kalau tool membalas kode \"duplikat\", tanyakan dulu atau kirim izinkan_duplikat: true kalau user memang mencatat transaksi yang sama dua kali. Kalau tool membalas kode \"saldo_minus\", transaksi TIDAK tersimpan: tanyakan dulu ke user, dan hanya kirim izinkan_saldo_minus: true setelah user menyetujui. Untuk penjualan yang ada harga pokoknya (HPP), jangan pakai tool ini dua kali — pakai catat_penjualan.",
		input: v.object({
			jenis: v.picklist(["masuk", "keluar"]),
			jumlah: NOMINAL$2,
			kategori: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100))),
			izinkan_duplikat: v.optional(v.boolean()),
			izinkan_saldo_minus: v.optional(v.boolean())
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const kategori = cariKategori(pengguna.usaha_id, data.kategori, data.jenis);
				if (!kategori.kategori) throw new BukuError("kategori_tidak_dikenal", kategori.alasan ?? `Kategori "${data.kategori}" tidak dikenal.`, { pilihan: kategori.pilihan });
				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) throw new BukuError("akun_kas_tidak_dikenal", kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`, { pilihan: kas.pilihan });
				const akunKategori = kategori.kategori;
				const akunKas = kas.akun;
				const tanggal = tanggalAtauHariIni(data.tanggal);
				const keterangan = data.keterangan?.trim().slice(0, 300) || akunKategori.nama;
				const duplikat = data.kunci_unik ? void 0 : sudahAdaDuplikat({
					usaha_id: pengguna.usaha_id,
					tanggal,
					jenis: data.jenis,
					jumlah: data.jumlah,
					akun_kas_id: akunKas.id,
					lawan_akun_id: akunKategori.akun.id,
					keterangan
				});
				if (duplikat && !data.izinkan_duplikat) return JSON.stringify({
					ok: false,
					kode: "duplikat",
					alasan: `Transaksi yang sama sudah tercatat sebagai ${duplikat} pada tanggal itu.`,
					transaksi: { nomor: duplikat },
					butuh: ["izinkan_duplikat"]
				});
				const baris = data.jenis === "masuk" ? [{
					akun_id: akunKas.id,
					debit: data.jumlah
				}, {
					akun_id: akunKategori.akun.id,
					kredit: data.jumlah
				}] : [{
					akun_id: akunKategori.akun.id,
					debit: data.jumlah
				}, {
					akun_id: akunKas.id,
					kredit: data.jumlah
				}];
				if (!data.izinkan_saldo_minus) {
					const deltaKas = data.jenis === "masuk" ? data.jumlah : -data.jumlah;
					const posisi = saldoSetelah(pengguna.usaha_id, akunKas.kode, tanggal, deltaKas);
					if (posisi.saldo_sesudah < 0) return jawabSaldoMinus(posisi, akunKas, tanggal);
				}
				const hasil = postingJurnal({
					usaha_id: pengguna.usaha_id,
					tanggal,
					jenis: data.jenis,
					keterangan,
					baris,
					kunci_unik: data.kunci_unik,
					oleh: jid
				});
				const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
				const saldoTanggal = saldoKas(pengguna.usaha_id, tanggal);
				const saldoAkun = saldoTanggal.per_akun.find((a) => a.kode === akunKas.kode);
				const peringatan = saldoAkun && saldoAkun.saldo < 0 ? `Saldo ${akunKas.nama} menjadi minus ${rupiah(saldoAkun.saldo)}. Periksa lagi kalau ini tidak disengaja.` : void 0;
				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);
				const saran = !hasil.sudah_ada && data.jenis === "keluar" ? saranSaldoAwal(pengguna.usaha_id) : void 0;
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					nomor: hasil.jurnal.nomor,
					id: hasil.jurnal.id,
					tanggal,
					jenis: data.jenis,
					jumlah: data.jumlah,
					akun_kas: {
						kode: akunKas.kode,
						nama: akunKas.nama
					},
					kategori: {
						nama: akunKategori.nama,
						akun_kode: akunKategori.akun.kode,
						akun_nama: akunKategori.akun.nama
					},
					keterangan,
					saldo_kas_sekarang: saldoSekarang.total,
					saldo_kas_per_tanggal: saldoTanggal.total,
					...peringatan ? { peringatan } : {},
					...saran ? { saran } : {},
					teks: `${hasil.sudah_ada ? "Sudah tercatat" : "Tercatat"} ${hasil.jurnal.nomor}: ${data.jenis} ${rupiah(data.jumlah)} lewat ${akunKas.nama} untuk ${akunKategori.nama}. Saldo kas sekarang ${rupiah(saldoSekarang.total)}.`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
var KODE_PERSEDIAAN = "1301";
function jurnalDenganKunci(usahaId, kunci) {
	if (!kunci?.trim()) return void 0;
	return koneksiBuku().prepare("SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?").get(usahaId, kunci.trim().slice(0, 100));
}
function catatPenjualanTool(jid) {
	return defineTool({
		name: "catat_penjualan",
		description: "Catat SATU penjualan lengkap dengan harga pokoknya (HPP) dalam satu jurnal empat baris: kas/bank bertambah sebesar omzet, pendapatan diakui sebesar omzet, HPP diakui, dan PERSEDIAAN berkurang sebesar HPP. WAJIB dipakai untuk setiap penjualan barang yang ada HPP-nya; jangan memecahnya menjadi dua kali catat_transaksi, karena HPP yang dicatat lewat catat_transaksi akan mengurangi kas (salah) dan persediaan tidak pernah turun. Kalau tidak ada HPP (mis. jasa), isi hpp: 0 atau kosongkan dan hanya dua baris yang ditulis. Nominal rupiah utuh. Tanggal \"YYYY-MM-DD\" WIB; kosongkan untuk hari ini. Setelah berhasil, sebut nomor transaksi, omzet, HPP, laba kotor, dan saldo kas dari tool apa adanya; jangan menghitung sendiri. Kalau tool memberi \"peringatan\" (mis. HPP lebih besar dari omzet, atau persediaan jadi minus), sampaikan apa adanya tanpa menutupinya.",
		input: v.object({
			omzet: NOMINAL$2,
			hpp: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(0xe8d4a50fff))),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			kategori_pendapatan: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100))),
			izinkan_saldo_minus: v.optional(v.boolean())
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const omzet = data.omzet;
				const hpp = Number(data.hpp ?? 0);
				const lama = jurnalDenganKunci(pengguna.usaha_id, data.kunci_unik);
				if (lama) {
					const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
					return JSON.stringify({
						ok: true,
						sudah_ada: true,
						nomor: lama.nomor,
						tanggal: lama.tanggal,
						omzet,
						hpp,
						laba_kotor: omzet - hpp,
						jumlah_baris: hpp > 0 ? 4 : 2,
						saldo_kas_sekarang: saldoSekarang.total,
						teks: `Sudah tercatat ${lama.nomor}: penjualan ${rupiah(omzet)}${hpp > 0 ? ` dengan HPP ${rupiah(hpp)}` : ""}. Saldo kas sekarang ${rupiah(saldoSekarang.total)}.`
					});
				}
				const kategori = cariKategori(pengguna.usaha_id, data.kategori_pendapatan?.trim() || "Penjualan", "masuk");
				if (!kategori.kategori) throw new BukuError("kategori_tidak_dikenal", kategori.alasan ?? `Kategori pendapatan "${data.kategori_pendapatan}" tidak dikenal.`, { pilihan: kategori.pilihan });
				const akunPendapatan = kategori.kategori.akun;
				if (akunPendapatan.tipe !== "pendapatan") throw new BukuError("kategori_bukan_pendapatan", `Kategori "${kategori.kategori.nama}" memakai akun ${akunPendapatan.nama} (${akunPendapatan.kode}) yang bukan akun pendapatan. Untuk penjualan, pakai kategori pendapatan seperti Penjualan atau Pendapatan Jasa.`, { pilihan: kategori.pilihan });
				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) throw new BukuError("akun_kas_tidak_dikenal", kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`, { pilihan: kas.pilihan });
				const akunKas = kas.akun;
				const akunHpp = akunDariKode(pengguna.usaha_id, "5101");
				if (!akunHpp) throw new BukuError("akun_hpp_tidak_ada", "Akun Harga Pokok Penjualan (5101) tidak ditemukan di daftar akun usaha ini.");
				const akunPersediaan = akunDariKode(pengguna.usaha_id, KODE_PERSEDIAAN);
				if (hpp > 0 && !akunPersediaan) throw new BukuError("akun_persediaan_tidak_ada", "Akun Persediaan (1301) tidak ditemukan, jadi HPP tidak bisa dicatat dengan benar. Catat penjualan tanpa HPP, atau periksa daftar akun.");
				const tanggal = tanggalAtauHariIni(data.tanggal);
				const keterangan = data.keterangan?.trim().slice(0, 300) || `Penjualan ${akunPendapatan.nama}`;
				if (!data.izinkan_saldo_minus) {
					const posisi = saldoSetelah(pengguna.usaha_id, akunKas.kode, tanggal, omzet);
					if (posisi.saldo_sesudah < 0) return jawabSaldoMinus(posisi, akunKas, tanggal);
				}
				const baris = [
					{
						akun_id: akunKas.id,
						debit: omzet
					},
					{
						akun_id: akunPendapatan.id,
						kredit: omzet
					},
					...hpp > 0 && akunPersediaan ? [{
						akun_id: akunHpp.id,
						debit: hpp
					}, {
						akun_id: akunPersediaan.id,
						kredit: hpp
					}] : []
				];
				const hasil = postingJurnal({
					usaha_id: pengguna.usaha_id,
					tanggal,
					jenis: "masuk",
					keterangan,
					baris,
					kunci_unik: data.kunci_unik,
					oleh: jid
				});
				const peringatan = [];
				if (hpp > omzet) peringatan.push(`HPP ${rupiah(hpp)} lebih besar dari omzet ${rupiah(omzet)}: penjualan ini rugi ${rupiah(hpp - omzet)}.`);
				if (hpp > 0 && akunPersediaan) {
					const saldoPersediaan = saldoAkunSampai(pengguna.usaha_id, akunPersediaan.kode, tanggal);
					if (saldoPersediaan < hpp) peringatan.push(`${saldoPersediaan < 0 ? `Saldo Persediaan sudah minus ${rupiah(saldoPersediaan)} sebelum penjualan ini` : `Saldo Persediaan per ${tanggal} hanya ${rupiah(saldoPersediaan)}`}, sedangkan HPP ${rupiah(hpp)}. Persediaan menjadi ${rupiah(saldoPersediaan - hpp)}; periksa apakah pembelian barang sudah dicatat.`);
				}
				const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
				const saldoTanggal = saldoKas(pengguna.usaha_id, tanggal);
				const saldoAkun = saldoTanggal.per_akun.find((a) => a.kode === akunKas.kode);
				if (saldoAkun && saldoAkun.saldo < 0) peringatan.push(`Saldo ${akunKas.nama} menjadi minus ${rupiah(saldoAkun.saldo)}. Periksa lagi kalau ini tidak disengaja.`);
				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);
				const saran = !hasil.sudah_ada ? saranSaldoAwal(pengguna.usaha_id) : void 0;
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					nomor: hasil.jurnal.nomor,
					id: hasil.jurnal.id,
					tanggal,
					omzet,
					hpp,
					laba_kotor: omzet - hpp,
					jumlah_baris: baris.length,
					akun_kas: {
						kode: akunKas.kode,
						nama: akunKas.nama
					},
					kategori: {
						nama: kategori.kategori.nama,
						akun_kode: akunPendapatan.kode,
						akun_nama: akunPendapatan.nama
					},
					...akunPersediaan ? { persediaan: {
						kode: akunPersediaan.kode,
						nama: akunPersediaan.nama,
						berkurang: hpp
					} } : {},
					keterangan,
					saldo_kas_sekarang: saldoSekarang.total,
					saldo_kas_per_tanggal: saldoTanggal.total,
					...peringatan.length > 0 ? { peringatan } : {},
					...saran ? { saran } : {},
					teks: `${hasil.sudah_ada ? "Sudah tercatat" : "Tercatat"} ${hasil.jurnal.nomor}: penjualan ${rupiah(omzet)} lewat ${akunKas.nama} untuk ${kategori.kategori.nama}${hpp > 0 ? `, HPP ${rupiah(hpp)} mengurangi Persediaan` : ", tanpa HPP"}. Laba kotor ${rupiah(omzet - hpp)}. Saldo kas sekarang ${rupiah(saldoSekarang.total)}.`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function catatFakturTool(jid) {
	return defineTool({
		name: "catat_faktur",
		description: "Catat faktur/nota/invoice KREDIT yang belum dibayar — baik kita beli dari pemasok (arah \"utang\") maupun kita jual ke pelanggan (arah \"piutang\"). Tool ini TIDAK menyentuh kas: uang baru bergerak saat pelunasan dicatat dengan catat_pelunasan. Pakai tool ini kalau user menyebut faktur, nota, invoice, bon, atau pembelian/penjualan dengan tempo atau kata \"kredit\"/\"ngutang\"/\"belum dibayar\". JANGAN memakai catat_transaksi untuk faktur kredit, karena catat_transaksi mengurangi kas padahal uangnya belum keluar. Isi: arah, pihak (nama pemasok/pelanggan), jumlah rupiah utuh, dan kategori barang/beban (untuk utang) atau pendapatan (untuk piutang). Kategori yang tidak cocok dikembalikan sebagai daftar pilihan; tanyakan satu hal saja ke user. Tanggal dan tempo format \"YYYY-MM-DD\"; kosongkan tanggal untuk hari ini.",
		input: v.object({
			arah: v.picklist(["utang", "piutang"]),
			pihak: v.pipe(v.string(), v.minLength(1), v.maxLength(120)),
			jumlah: NOMINAL$2,
			kategori: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			tempo: v.optional(v.pipe(v.string(), v.maxLength(10))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const arah = data.arah;
				const jenisKategori = arah === "utang" ? "keluar" : "masuk";
				const kategori = cariKategori(pengguna.usaha_id, data.kategori, jenisKategori);
				if (!kategori.kategori) throw new BukuError("kategori_tidak_dikenal", kategori.alasan ?? `Kategori "${data.kategori}" tidak dikenal untuk faktur ${arah}.`, { pilihan: kategori.pilihan });
				const akunKategori = kategori.kategori.akun;
				const kodeKontra = arah === "utang" ? KODE_HUTANG_USAHA : KODE_PIUTANG_USAHA;
				const akunKontra = akunDariKode(pengguna.usaha_id, kodeKontra);
				if (!akunKontra) throw new BukuError("akun_kontra_tidak_ada", `Akun ${arah === "utang" ? "Hutang Usaha" : "Piutang Usaha"} (${kodeKontra}) tidak ditemukan di daftar akun usaha ini.`);
				const tanggal = tanggalAtauHariIni(data.tanggal);
				const hasil = catatFaktur({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					arah,
					pihak: data.pihak,
					jumlah: data.jumlah,
					tanggal,
					tempo: data.tempo,
					keterangan: data.keterangan,
					kunci_unik: data.kunci_unik,
					akun_kategori: akunKategori,
					akun_kontra: akunKontra
				});
				const saldoKontra = saldoAkunSampai(pengguna.usaha_id, akunKontra.kode, tanggal);
				const saldoKasSekarang = saldoKas(pengguna.usaha_id, tanggalWib()).total;
				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					nomor: hasil.faktur.nomor,
					nomor_jurnal: hasil.jurnal.nomor,
					arah,
					pihak: hasil.faktur.pihak,
					jumlah: hasil.faktur.jumlah,
					tanggal: hasil.faktur.tanggal,
					tempo: hasil.faktur.tempo,
					status: hasil.faktur.status,
					kategori: {
						nama: kategori.kategori.nama,
						akun_kode: akunKategori.kode,
						akun_nama: akunKategori.nama
					},
					akun_kontra: {
						kode: akunKontra.kode,
						nama: akunKontra.nama
					},
					saldo_kontra: saldoKontra,
					saldo_kas_sekarang: saldoKasSekarang,
					teks: `${hasil.sudah_ada ? "Sudah tercatat" : "Tercatat"} faktur ${hasil.faktur.nomor} (${arah}): ${hasil.faktur.pihak} ${rupiah(hasil.faktur.jumlah)} untuk ${kategori.kategori.nama}${hasil.faktur.tempo ? `, tempo ${hasil.faktur.tempo}` : ""}. Kas belum berubah; ${akunKontra.nama} sekarang ${rupiah(saldoKontra)}.`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function catatPelunasanTool(jid) {
	return defineTool({
		name: "catat_pelunasan",
		description: "Catat pembayaran/pelunasan satu faktur yang sebelumnya dibuat dengan catat_faktur. Tool ini memindahkan kas: untuk faktur utang, kas/bank berkurang dan Hutang Usaha turun; untuk faktur piutang, kas/bank bertambah dan Piutang Usaha turun. Status faktur berubah menjadi lunas, dan faktur yang sudah lunas akan DITOLAK kalau dibayar lagi. Pakai saat user bilang \"faktur X sudah dibayar/lunas\", \"transfer ke pemasok\", atau \"pelanggan sudah bayar\". Kalau nomor fakturnya belum diketahui, tanyakan satu hal saja ke user — jangan menebak nomor. Kalau tool membalas \"saldo_minus\", belum ada yang tersimpan: tanyakan dulu ke user.",
		input: v.object({
			faktur_nomor: v.pipe(v.string(), v.minLength(1), v.maxLength(30)),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			kunci_unik: v.optional(v.pipe(v.string(), v.maxLength(100))),
			izinkan_saldo_minus: v.optional(v.boolean())
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const tanggal = tanggalAtauHariIni(data.tanggal);
				const faktur = bacaFaktur(pengguna.usaha_id, data.faktur_nomor);
				if (!faktur) throw new BukuError("faktur_tidak_ada", "Nomor faktur itu tidak ditemukan.", { pilihan: fakturTerbuka(pengguna.usaha_id).map((f) => `${f.nomor} — ${f.pihak} (${f.arah}) ${rupiah(f.jumlah)}`) });
				if (faktur.status === "lunas") throw new BukuError("faktur_sudah_lunas", `Faktur ${faktur.nomor} sudah lunas. Tidak dibayar dua kali.`, {
					nomor: faktur.nomor,
					tanggal_lunas: faktur.tanggal_lunas
				});
				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) throw new BukuError("akun_kas_tidak_dikenal", kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`, { pilihan: kas.pilihan });
				const akunKas = kas.akun;
				const kodeKontra = faktur.arah === "utang" ? KODE_HUTANG_USAHA : KODE_PIUTANG_USAHA;
				const akunKontra = akunDariKode(pengguna.usaha_id, kodeKontra);
				if (!akunKontra) throw new BukuError("akun_kontra_tidak_ada", `Akun ${faktur.arah === "utang" ? "Hutang Usaha" : "Piutang Usaha"} (${kodeKontra}) tidak ditemukan di daftar akun usaha ini.`);
				if (faktur.arah === "utang" && !data.izinkan_saldo_minus) {
					const posisi = saldoSetelah(pengguna.usaha_id, akunKas.kode, tanggal, -faktur.jumlah);
					if (posisi.saldo_sesudah < 0) return jawabSaldoMinus(posisi, akunKas, tanggal);
				}
				const hasil = lunasiFaktur({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					nomor_faktur: faktur.nomor,
					tanggal,
					akun_kas: akunKas,
					akun_kontra: akunKontra,
					keterangan: data.keterangan,
					kunci_unik: data.kunci_unik
				});
				const saldoKasSekarang = saldoKas(pengguna.usaha_id, tanggalWib()).total;
				const saldoKontra = saldoAkunSampai(pengguna.usaha_id, akunKontra.kode, tanggal);
				if (!hasil.sudah_ada) tandaiDashboard(pengguna.usaha_id, jid);
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					nomor: hasil.faktur.nomor,
					nomor_jurnal: hasil.jurnal.nomor,
					arah: hasil.faktur.arah,
					pihak: hasil.faktur.pihak,
					jumlah: hasil.faktur.jumlah,
					tanggal,
					status: hasil.faktur.status,
					akun_kas: {
						kode: akunKas.kode,
						nama: akunKas.nama
					},
					akun_kontra: {
						kode: akunKontra.kode,
						nama: akunKontra.nama
					},
					saldo_kontra: saldoKontra,
					saldo_kas_sekarang: saldoKasSekarang,
					teks: `${hasil.sudah_ada ? "Sudah tercatat" : "Tercatat"} pelunasan ${hasil.faktur.nomor}: ${rupiah(hasil.faktur.jumlah)} lewat ${akunKas.nama}. Faktur ${hasil.faktur.nomor} lunas; ${akunKontra.nama} sekarang ${rupiah(saldoKontra)}. Saldo kas ${rupiah(saldoKasSekarang)}.`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function koreksiTransaksiTool(jid) {
	return defineTool({
		name: "koreksi_transaksi",
		description: "Koreksi transaksi yang sudah tercatat. Tool membuat jurnal pembalik untuk transaksi lama lalu mencatat entri baru; tidak ada yang dihapus. Pakai kalau user bilang nominal, tanggal, kategori, akun, atau keterangannya salah. Panggil cari_transaksi dulu kalau nomornya belum diketahui. Isi hanya field yang berubah; field yang kosong memakai nilai lama. Jangan menyebut \"dihapus\" ke user — jelaskan bahwa catatan lama dibatalkan dan yang baru dicatat. Kalau tool membalas \"sudah_dikoreksi\", transaksi itu sudah pernah dikoreksi dan tidak bisa dikoreksi dua kali.",
		input: v.object({
			nomor: v.pipe(v.string(), v.minLength(3), v.maxLength(30)),
			jumlah: v.optional(NOMINAL$2),
			kategori: v.optional(v.pipe(v.string(), v.maxLength(80))),
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300))),
			alasan: v.optional(v.pipe(v.string(), v.maxLength(300)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const lama = cariJurnal(pengguna.usaha_id, data.nomor);
				if (!lama) throw new BukuError("jurnal_tidak_ada", `Transaksi ${data.nomor} tidak ditemukan. Cari dulu nomornya dengan cari_transaksi.`);
				const kasLama = lama.baris.find((b) => b.is_kas === 1);
				if (!kasLama) throw new BukuError("koreksi_multi_baris", "Transaksi ini tidak punya satu akun kas yang bisa dikoreksi otomatis.");
				const jenis = kasLama.debit > 0 ? "masuk" : "keluar";
				let lawanAkunId;
				if (data.kategori !== void 0) {
					const kategori = cariKategori(pengguna.usaha_id, data.kategori, jenis);
					if (!kategori.kategori) throw new BukuError("kategori_tidak_dikenal", kategori.alasan ?? `Kategori "${data.kategori}" tidak dikenal.`, { pilihan: kategori.pilihan });
					lawanAkunId = kategori.kategori.akun.id;
				}
				let akunKasId;
				if (data.akun_kas !== void 0) {
					const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
					if (!kas.akun) throw new BukuError("akun_kas_tidak_dikenal", kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`, { pilihan: kas.pilihan });
					akunKasId = kas.akun.id;
				}
				const hasil = koreksiJurnal({
					usaha_id: pengguna.usaha_id,
					jurnal_id: lama.id,
					oleh: jid,
					tanggal: data.tanggal,
					jumlah: data.jumlah,
					akun_kas_id: akunKasId,
					lawan_akun_id: lawanAkunId,
					keterangan: data.keterangan,
					alasan: data.alasan
				});
				const saldo = saldoKas(pengguna.usaha_id, tanggalWib());
				tandaiDashboard(pengguna.usaha_id, jid);
				return JSON.stringify({
					ok: true,
					lama: {
						nomor: hasil.lama.nomor,
						tanggal: hasil.lama.tanggal,
						jumlah: totalJurnal(hasil.lama.id)
					},
					pembalik: {
						nomor: hasil.pembalik.nomor,
						tanggal: hasil.pembalik.tanggal
					},
					baru: {
						nomor: hasil.baru.nomor,
						tanggal: hasil.baru.tanggal,
						jumlah: totalJurnal(hasil.baru.id)
					},
					saldo_kas_sekarang: saldo.total,
					teks: `Transaksi ${hasil.lama.nomor} dibatalkan dengan jurnal pembalik ${hasil.pembalik.nomor}, lalu dicatat entri baru ${hasil.baru.nomor}. Saldo kas sekarang ${rupiah(saldo.total)}.`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function saldoKasTool(jid) {
	return defineTool({
		name: "saldo_kas",
		description: "Tampilkan saldo kas, bank, dan QRIS/e-wallet pada tanggal tertentu. Pakai saat user bertanya \"saldo kas berapa\", \"uang di BCA berapa\", atau sebelum mencatat pengeluaran besar. Tanggal \"YYYY-MM-DD\" WIB; kosongkan untuk saldo hari ini. Jangan menjumlahkan sendiri; pakai angka dari tool.",
		input: v.object({ tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))) }),
		async run({ data }) {
			try {
				const hasil = saldoKas(konteksKeuangan(jid).usaha_id, data.tanggal ? tanggalAtauHariIni(data.tanggal) : tanggalWib());
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function rekapHarianTool(jid) {
	return defineTool({
		name: "rekap_harian",
		description: "Rekap uang masuk, uang keluar, sisa kas, jumlah transaksi, dan pengeluaran terbesar pada satu hari. Pakai saat user minta rekap hari ini atau tanggal tertentu. Tanggal \"YYYY-MM-DD\" WIB; kosongkan untuk hari ini. Sampaikan isi field \"teks\" apa adanya; jangan menambah atau menghitung ulang angka.",
		input: v.object({ tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))) }),
		async run({ data }) {
			try {
				const hasil = rekapHarian(konteksKeuangan(jid).usaha_id, tanggalAtauHariIni(data.tanggal));
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function rekapPeriodeTool(jid) {
	return defineTool({
		name: "rekap_periode",
		description: "Rekap uang masuk, keluar, neto, sisa kas, jumlah transaksi, dan kategori terbesar untuk satu rentang tanggal. Pakai untuk \"rekap bulan ini\", \"minggu ini\", atau rentang yang disebut user. Tanggal \"YYYY-MM-DD\" WIB. Kalau hanya satu tanggal diisi, tool memakai awal/akhir bulan tanggal itu. Sampaikan field \"teks\" apa adanya; jangan menghitung ulang.",
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni$1(data.dari, data.sampai);
				const hasil = rekapPeriode(pengguna.usaha_id, r.dari, r.sampai);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function labaRugiTool(jid) {
	return defineTool({
		name: "laba_rugi",
		description: "Hitung laba rugi satu periode: pendapatan, HPP, laba kotor, beban per akun, dan laba bersih. Pakai saat user bertanya untung/rugi, pemasukan vs pengeluaran usaha, atau minta laporan laba rugi. Tanggal \"YYYY-MM-DD\" WIB; kalau hanya satu diisi, dipakai awal/akhir bulan tanggal itu; kalau kosong, bulan berjalan. Sampaikan field \"teks\" apa adanya. Jangan menjumlahkan atau mengarang angka.",
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni$1(data.dari, data.sampai);
				const hasil = labaRugi(pengguna.usaha_id, r.dari, r.sampai);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function neracaTool(jid) {
	return defineTool({
		name: "neraca",
		description: "Tampilkan neraca pada satu tanggal: aset lancar, aset tetap, liabilitas, ekuitas, dan laba berjalan. Pakai saat user minta posisi keuangan, \"aset saya berapa\", atau \"hutang saya berapa\". Tanggal \"YYYY-MM-DD\" WIB; kosongkan untuk hari ini. Sampaikan field \"teks\" apa adanya; jangan menghitung ulang.",
		input: v.object({ tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))) }),
		async run({ data }) {
			try {
				const hasil = neraca(konteksKeuangan(jid).usaha_id, tanggalAtauHariIni(data.tanggal));
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function arusKasTool(jid) {
	return defineTool({
		name: "arus_kas",
		description: "Tampilkan arus kas satu periode: saldo awal, arus operasi, investasi, pendanaan, kas masuk/keluar, dan saldo akhir. Pakai saat user minta arus kas atau \"uang mengalir ke mana\". Tanggal \"YYYY-MM-DD\" WIB; kalau hanya satu diisi, dipakai awal/akhir bulan tanggal itu; kalau kosong, bulan berjalan. Sampaikan field \"teks\" apa adanya.",
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni$1(data.dari, data.sampai);
				const hasil = arusKas(pengguna.usaha_id, r.dari, r.sampai);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
function cariTransaksiTool(jid) {
	return defineTool({
		name: "cari_transaksi",
		description: "Cari transaksi berdasarkan tanggal, jenis, nominal, atau teks. Pakai sebelum koreksi kalau nomor transaksi belum diketahui, atau saat user bertanya \"transaksi apa saja\", \"yang 150rb itu apa\", \"beli bensin kapan\". Tanggal \"YYYY-MM-DD\" WIB. Hasil maksimal 50 baris; kalau terlalu banyak, persempit tanggal atau nominal. Jangan mengarang nomor transaksi yang tidak ada di hasil.",
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			jenis: v.optional(v.picklist([
				"masuk",
				"keluar",
				"pembalik",
				"koreksi"
			])),
			nominal_min: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
			nominal_max: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
			teks: v.optional(v.pipe(v.string(), v.maxLength(100))),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50)))
		}),
		async run({ data }) {
			try {
				const hasil = cariTransaksi(konteksKeuangan(jid).usaha_id, {
					dari: data.dari,
					sampai: data.sampai,
					jenis: data.jenis,
					nominal_min: data.nominal_min,
					nominal_max: data.nominal_max,
					teks: data.teks,
					batas: data.batas
				});
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
var JENIS_EKSPOR = [
	"rekap_harian",
	"rekap_periode",
	"laba_rugi",
	"neraca",
	"arus_kas",
	"buku_besar",
	"daftar_jurnal",
	"riwayat"
];
function eksporLaporanTool(jid) {
	return defineTool({
		name: "ekspor_laporan",
		description: "Buat file laporan (XLSX, PDF, PNG, CSV, atau paket ZIP berisi keempat-empatnya) lalu kirim sebagai lampiran WhatsApp. Pakai saat user minta \"kirim Excel\", \"pdfnya\", \"screenshot laporan\", atau minta file untuk akuntan. Angkanya diambil dari laporan yang sama dengan tool teks, jadi tidak ada hitungan kedua. Untuk buku_besar, isi \"akun\". Tanggal \"YYYY-MM-DD\" WIB; kalau hanya satu diisi, dipakai awal/akhir bulan tanggal itu; kalau kosong, bulan berjalan. PENTING: untuk XLSX/CSV/ZIP, berkasnya SELALU berisi SELURUH catatan buku (judul \"Rekap Pembukuan\"), bukan hanya periode yang diminta — ringkasan periode tetap ada di atas tabel. Jadi kalau user bilang \"rekap harian\", berkasnya tetap memuat semua transaksi; sebutkan itu apa adanya. PDF dan PNG tetap ringkas sesuai periode. Pakai jenis \"riwayat\" kalau user minta tanpa ringkasan periode sama sekali.",
		input: v.object({
			jenis: v.picklist(JENIS_EKSPOR),
			format: v.picklist([
				"xlsx",
				"pdf",
				"png",
				"csv",
				"zip"
			]),
			akun: v.optional(v.pipe(v.string(), v.maxLength(80))),
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2e3)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni$1(data.dari, data.sampai);
				const tanggal = data.tanggal ? tanggalAtauHariIni(data.tanggal) : tanggalWib();
				let akun;
				if (data.jenis === "buku_besar") {
					if (!data.akun?.trim()) throw new BukuError("akun_wajib", "Untuk buku besar, sebutkan nama akun yang mau diekspor (misalnya \"Kas\" atau \"Bank\").");
					const hasilAkun = cariAkun(pengguna.usaha_id, data.akun);
					if (!hasilAkun.akun) throw new BukuError("akun_tidak_dikenal", hasilAkun.alasan ?? `Akun "${data.akun}" tidak dikenal.`, { pilihan: hasilAkun.pilihan });
					akun = hasilAkun.akun;
				} else if (data.akun?.trim()) throw new BukuError("akun_tidak_perlu", `Akun hanya dipakai untuk jenis buku_besar, bukan "${data.jenis}".`);
				const hasil = await buatEkspor({
					usaha: {
						id: pengguna.usaha_id,
						nama: pengguna.usaha.nama
					},
					jenis: data.jenis,
					format: data.format,
					dari: r.dari,
					sampai: r.sampai,
					tanggal,
					akun,
					batas: data.batas,
					batasRiwayat: data.batas
				});
				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: data.format === "png" ? "gambar" : "dokumen",
					nama: hasil.berkas.nama,
					teks: `${hasil.dokumen.judul} ${hasil.dokumen.periode}`
				});
				return JSON.stringify({
					ok: true,
					jenis: data.jenis,
					format: data.format,
					nama_berkas: hasil.berkas.nama,
					ukuran: hasil.berkas.ukuran,
					jumlah_baris: hasil.jumlah_baris,
					antrean_id: antrean.id,
					ringkasan: hasil.dokumen.ringkasan.map((x) => ({
						label: x.label,
						nilai: x.nilai
					})),
					teks: `${hasil.teks} Nama berkasnya ${hasil.berkas.nama}.`
				});
			} catch (error) {
				return galatBisnis$2(error);
			}
		}
	});
}
/**
* Potong array di `kunci` sampai `maks` baris.
*
* Mengembalikan objek yang sama persis kalau tidak ada yang perlu dipotong,
* jadi hasil pendek tidak mendapat penanda palsu.
*/
function potongDaftar(hasil, kunci, maks = 25) {
	const batas = Math.max(1, Math.trunc(maks));
	const nilai = hasil[kunci];
	if (!Array.isArray(nilai) || nilai.length <= batas) return hasil;
	const total = nilai.length;
	return {
		...hasil,
		[kunci]: nilai.slice(0, batas),
		baris_dipotong: { [kunci]: total },
		catatan_baris: `Daftar ${kunci} dipotong: ditampilkan ${batas} dari ${total} baris supaya hemat. Angka ringkas di field "teks" tetap lengkap. Kalau user perlu semua baris, persempit rentang tanggal atau pakai ekspor file; jangan mengarang baris yang tidak tampil.`
	};
}
// src/buku/jadwal.ts
var REGISTRY = {
	rekap_harian: {
		label: "Rekap harian",
		jam: 20,
		menit: 0,
		peran: ["pemilik", "admin"],
		deskripsi: "Mengirim rekap uang masuk, keluar, dan sisa kas setiap hari pada jam yang dipilih.",
		format: [
			"png",
			"pdf",
			"xlsx"
		]
	},
	pengingat_absensi: {
		label: "Pengingat absensi",
		jam: 17,
		menit: 0,
		peran: ["pemilik", "admin"],
		deskripsi: "Mengingatkan karyawan yang belum punya catatan absensi hari itu. Hanya memberi tahu; absensi tidak ditulis sendiri.",
		format: []
	},
	pengingat_gaji: {
		label: "Pengingat gaji",
		jam: 9,
		menit: 0,
		peran: ["pemilik", "admin"],
		deskripsi: "Mengingatkan gaji bulanan pada tanggal jatuh tempo kalau payroll belum final. Tidak menghitung dan tidak memfinalkan gaji.",
		format: [],
		tanggal: 25
	},
	rekap_gaji_bulanan: {
		label: "Rekap gaji bulanan",
		jam: 9,
		menit: 0,
		peran: ["pemilik", "admin"],
		deskripsi: "Mengirim rekap gaji bulan lalu sebagai XLSX setiap tanggal 1 kalau payroll bulan itu sudah final. Tidak menghitung dan tidak memfinalkan gaji.",
		format: ["xlsx"],
		tanggal: 1
	}
};
var TOLERANSI_MENIT$2 = 5;
var MAKS_GAGAL = 3;
function daftarJenisJadwal() {
	return Object.keys(REGISTRY).map((jenis) => ({
		jenis,
		label: REGISTRY[jenis].label,
		jam: `${String(REGISTRY[jenis].jam).padStart(2, "0")}:${String(REGISTRY[jenis].menit).padStart(2, "0")}`,
		deskripsi: REGISTRY[jenis].deskripsi
	}));
}
function jenisJadwalValid(jenis) {
	return Object.prototype.hasOwnProperty.call(REGISTRY, jenis);
}
function bacaOpsi(jadwal) {
	let isi;
	try {
		isi = JSON.parse(jadwal.opsi || "{}");
	} catch {
		throw new BukuError("opsi_jadwal_rusak", `Opsi jadwal "${jadwal.id}" bukan JSON yang sah.`);
	}
	const mentah = isi.format;
	const format = Array.isArray(mentah) ? mentah.filter((f) => typeof f === "string" && [
		"png",
		"pdf",
		"xlsx"
	].includes(f)) : [];
	const tgl = isi.tanggal;
	return {
		format: ["teks", ...format],
		tanggal: typeof tgl === "number" ? tgl : void 0
	};
}
function jadwalkanBuku(usahaId, oleh, masukan) {
	if (!jenisJadwalValid(masukan.jenis)) throw new BukuError("jenis_jadwal_tidak_dikenal", `Jenis jadwal "${masukan.jenis}" tidak dikenal. Pilihan: ${Object.keys(REGISTRY).join(", ")}.`, { pilihan: Object.keys(REGISTRY) });
	const entri = REGISTRY[masukan.jenis];
	const usaha = ambilUsaha(usahaId);
	if (!usaha) throw new BukuError("usaha_tidak_ada", "Usaha tidak ditemukan.");
	const jam = masukan.jam ?? entri.jam;
	const menit = masukan.menit ?? entri.menit;
	if (!Number.isInteger(jam) || jam < 0 || jam > 23) throw new BukuError("jam_tidak_valid", "Jam harus bilangan bulat 0-23.");
	if (!Number.isInteger(menit) || menit < 0 || menit > 59) throw new BukuError("menit_tidak_valid", "Menit harus bilangan bulat 0-59.");
	const penerima = masukan.penerima?.trim() || usaha.pemilik_jid;
	const format = (masukan.format ?? []).map((f) => f.trim().toLowerCase()).filter((f) => entri.format.includes(f));
	const tanggal = entri.tanggal;
	const opsi = JSON.stringify(tanggal === void 0 ? { format } : {
		format,
		tanggal
	});
	const aktif = koneksiBuku().prepare("SELECT COUNT(*) AS n FROM jadwal_buku WHERE usaha_id = ? AND aktif = 1").get(usahaId);
	if (Number(aktif?.n ?? 0) >= 10) throw new BukuError("jadwal_penuh", `Maksimal 10 jadwal aktif per usaha. Batalkan salah satu dulu.`);
	const lama = koneksiBuku().prepare(`SELECT * FROM jadwal_buku
			 WHERE usaha_id = ? AND jenis = ? AND jam = ? AND menit = ? AND penerima_jid = ? AND opsi = ? AND aktif = 1
			 LIMIT 1`).get(usahaId, masukan.jenis, jam, menit, penerima, opsi);
	if (lama) return {
		jadwal: lama,
		sudah_ada: true,
		teks: `Jadwal ${entri.label} ${jadwalKapan(jam, menit, tanggal)} untuk ${penerima} sudah ada (${lama.id}).`
	};
	const data = {
		id: `JB-${randomUUID().slice(0, 4).toUpperCase()}`,
		usaha_id: usahaId,
		jenis: masukan.jenis,
		jam,
		menit,
		penerima_jid: penerima,
		opsi,
		aktif: 1,
		gagal: 0,
		terakhir_jalan: null,
		dibuat: waktuIso()
	};
	koneksiBuku().prepare(`INSERT INTO jadwal_buku
			   (id, usaha_id, jenis, jam, menit, penerima_jid, opsi, aktif, gagal, terakhir_jalan, dibuat)
			 VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, NULL, ?)`).run(data.id, data.usaha_id, data.jenis, data.jam, data.menit, data.penerima_jid, data.opsi, data.dibuat);
	catatAudit({
		usaha_id: usahaId,
		jid: oleh,
		aksi: "jadwal:tambah",
		entitas: "jadwal_buku",
		entitas_id: data.id,
		data: {
			jenis: data.jenis,
			jam,
			menit,
			penerima,
			format,
			tanggal
		}
	});
	return {
		jadwal: data,
		sudah_ada: false,
		teks: `Jadwal ${entri.label} dibuat (${data.id}): ${jadwalKapan(jam, menit, tanggal)} WIB, dikirim ke ${penerima}${format.length > 0 ? ` dengan lampiran ${format.join(", ")}` : ""}.`
	};
}
function jadwalKapan(jam, menit, tanggal) {
	return tanggal === void 0 ? `setiap hari pukul ${dua(jam)}:${dua(menit)}` : `setiap tanggal ${tanggal} pukul ${dua(jam)}:${dua(menit)}`;
}
function daftarJadwalBuku(usahaId) {
	return koneksiBuku().prepare("SELECT * FROM jadwal_buku WHERE usaha_id = ? ORDER BY aktif DESC, jam ASC, menit ASC").all(usahaId);
}
function teksDaftarJadwal(usahaId) {
	const daftar = daftarJadwalBuku(usahaId);
	if (daftar.length === 0) return "Belum ada jadwal pembukuan.";
	return ["Jadwal pembukuan:", ...daftar.map((j) => {
		const label = jenisJadwalValid(j.jenis) ? REGISTRY[j.jenis].label : j.jenis;
		const status = j.aktif ? "aktif" : "nonaktif";
		const terakhir = j.terakhir_jalan ? `; terakhir ${j.terakhir_jalan}` : "";
		return `- ${j.id} ${label} ${dua(j.jam)}:${dua(j.menit)} -> ${j.penerima_jid} (${status}${terakhir})`;
	})].join("\n");
}
function batalkanJadwalBuku(usahaId, oleh, id) {
	const data = koneksiBuku().prepare("SELECT * FROM jadwal_buku WHERE usaha_id = ? AND id = ?").get(usahaId, id.trim().toUpperCase());
	if (!data) throw new BukuError("jadwal_tidak_ada", `Jadwal "${id}" tidak ditemukan.`);
	if (!data.aktif) return {
		jadwal: data,
		sudah: true,
		teks: `Jadwal ${data.id} sudah nonaktif.`
	};
	koneksiBuku().prepare("UPDATE jadwal_buku SET aktif = 0 WHERE id = ?").run(data.id);
	catatAudit({
		usaha_id: usahaId,
		jid: oleh,
		aksi: "jadwal:batal",
		entitas: "jadwal_buku",
		entitas_id: data.id,
		data: {
			jenis: data.jenis,
			jam: data.jam,
			menit: data.menit
		}
	});
	return {
		jadwal: {
			...data,
			aktif: 0
		},
		sudah: false,
		teks: `Jadwal ${data.id} dibatalkan.`
	};
}
function dua(n) {
	return String(n).padStart(2, "0");
}
async function jalankanRekapHarian(jadwal, d) {
	const tanggal = tanggalWib(d);
	const kunci = `harian:${jadwal.usaha_id}:${tanggal}`;
	if (sudahJalan(kunci)) return false;
	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError("usaha_tidak_ada", "Usaha jadwal tidak ditemukan.");
	const opsi = bacaOpsi(jadwal);
	const rekap = rekapHarian(jadwal.usaha_id, tanggal);
	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;
	antreKirim(tujuan, rekap.teks);
	simpanArsip(tujuan, "keluar", rekap.teks);
	for (const format of opsi.format) {
		if (format === "teks") continue;
		const hasil = await buatEkspor({
			usaha: {
				id: jadwal.usaha_id,
				nama: usaha.nama
			},
			jenis: "rekap_harian",
			format,
			dari: tanggal,
			sampai: tanggal,
			tanggal
		});
		antreBerkas(tujuan, {
			berkas: hasil.berkas.berkas,
			mime: mimeDari(format),
			nama: hasil.berkas.nama,
			teks: `Rekap harian ${tanggalPanjang(tanggal)}`,
			jenis: format === "png" ? "gambar" : "dokumen"
		});
	}
	tandaiJalan(kunci);
	koneksiBuku().prepare("UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?").run(waktuIso(), jadwal.id);
	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: "jadwal:jalan",
		entitas: "jadwal_buku",
		entitas_id: jadwal.id,
		data: {
			tanggal,
			format: opsi.format,
			kunci
		}
	});
	console.log(`[buku] rekap harian ${tanggal} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}
async function jalankanPengingatAbsensi(jadwal, d) {
	if (!gajiAktif()) return false;
	const tanggal = tanggalWib(d);
	const kunci = `absensi:${jadwal.usaha_id}:${tanggal}`;
	if (sudahJalan(kunci)) return false;
	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError("usaha_tidak_ada", "Usaha jadwal tidak ditemukan.");
	const k = koneksiBuku();
	const karyawan = k.prepare("SELECT id, nama FROM karyawan WHERE usaha_id = ? AND aktif = 1 ORDER BY nama ASC").all(jadwal.usaha_id);
	if (karyawan.length === 0) return false;
	const sudah = k.prepare(`SELECT a.karyawan_id FROM absensi a JOIN karyawan c ON c.id = a.karyawan_id
			 WHERE c.usaha_id = ? AND a.tanggal = ?`).all(jadwal.usaha_id, tanggal);
	const ada = new Set(sudah.map((s) => Number(s.karyawan_id)));
	const belum = karyawan.filter((c) => !ada.has(Number(c.id)));
	if (belum.length === 0) return false;
	const periode = tanggal.slice(0, 7);
	const hariKerja = Number(k.prepare(`SELECT COUNT(DISTINCT a.tanggal) AS n FROM absensi a JOIN karyawan c ON c.id = a.karyawan_id
					 WHERE c.usaha_id = ? AND substr(a.tanggal, 1, 7) = ?`).get(jadwal.usaha_id, periode)?.n ?? 0);
	const teks = `Absensi ${bulanPanjang(periode)} baru tercatat ${hariKerja} hari kerja. Yang belum ada catatan hari ini (${tanggalPanjang(tanggal)}): ${belum.map((c) => c.nama).join(", ")}. Kalau semua hadir, bilang "hari ini semua hadir".`;
	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;
	antreKirim(tujuan, teks);
	simpanArsip(tujuan, "keluar", teks);
	tandaiJalan(kunci);
	k.prepare("UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?").run(waktuIso(), jadwal.id);
	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: "jadwal:jalan",
		entitas: "jadwal_buku",
		entitas_id: jadwal.id,
		data: {
			tanggal,
			kunci,
			belum: belum.map((c) => c.nama)
		}
	});
	console.log(`[buku] pengingat absensi ${tanggal} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}
async function jalankanPengingatGaji(jadwal, d) {
	if (!gajiAktif()) return false;
	const tanggal = tanggalWib(d);
	const jatuhTempo = bacaOpsi(jadwal).tanggal ?? REGISTRY.pengingat_gaji.tanggal ?? 25;
	if (Number(tanggal.slice(8, 10)) !== jatuhTempo) return false;
	const periode = tanggal.slice(0, 7);
	const kunci = `gaji:${jadwal.usaha_id}:${periode}`;
	if (sudahJalan(kunci)) return false;
	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError("usaha_tidak_ada", "Usaha jadwal tidak ditemukan.");
	const k = koneksiBuku();
	if (k.prepare("SELECT id FROM payroll WHERE usaha_id = ? AND periode = ?").get(jadwal.usaha_id, periode)) return false;
	const hadir = Number(k.prepare(`SELECT COUNT(DISTINCT a.tanggal) AS n FROM absensi a JOIN karyawan c ON c.id = a.karyawan_id
					 WHERE c.usaha_id = ? AND substr(a.tanggal, 1, 7) = ? AND a.status = 'hadir'`).get(jadwal.usaha_id, periode)?.n ?? 0);
	const teks = `Gaji ${bulanPanjang(periode)} belum dihitung. Absensi sudah lengkap ${hadir} hari. Mau saya siapkan hitungannya sekarang? (ya / tidak)`;
	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;
	antreKirim(tujuan, teks);
	simpanArsip(tujuan, "keluar", teks);
	tandaiJalan(kunci);
	k.prepare("UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?").run(waktuIso(), jadwal.id);
	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: "jadwal:jalan",
		entitas: "jadwal_buku",
		entitas_id: jadwal.id,
		data: {
			tanggal,
			kunci,
			hari_hadir: hadir
		}
	});
	console.log(`[buku] pengingat gaji ${periode} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}
async function jalankanRekapGajiBulanan(jadwal, d) {
	if (!gajiAktif()) return false;
	const tanggal = tanggalWib(d);
	const jatuhTempo = bacaOpsi(jadwal).tanggal ?? REGISTRY.rekap_gaji_bulanan.tanggal ?? 1;
	if (Number(tanggal.slice(8, 10)) !== jatuhTempo) return false;
	const periode = bulanLalu(tanggal.slice(0, 7));
	const kunci = `rekap_gaji_bulanan:${jadwal.usaha_id}:${periode}`;
	if (sudahJalan(kunci)) return false;
	const usaha = ambilUsaha(jadwal.usaha_id);
	if (!usaha) throw new BukuError("usaha_tidak_ada", "Usaha jadwal tidak ditemukan.");
	if (!payrollPeriode(jadwal.usaha_id, periode)) return false;
	const hasil = await buatEkspor({
		usaha: {
			id: jadwal.usaha_id,
			nama: usaha.nama
		},
		jenis: "rekap_gaji",
		format: "xlsx",
		dari: `${periode}-01`,
		sampai: akhirBulan(`${periode}-01`)
	});
	const tujuan = jadwal.penerima_jid || usaha.pemilik_jid;
	const teks = `Rekap gaji ${bulanPanjang(periode)} (final)`;
	antreBerkas(tujuan, {
		berkas: hasil.berkas.berkas,
		mime: mimeDari("xlsx"),
		nama: hasil.berkas.nama,
		teks,
		jenis: "dokumen"
	});
	simpanArsip(tujuan, "keluar", `${teks}: ${hasil.berkas.nama}`);
	tandaiJalan(kunci);
	koneksiBuku().prepare("UPDATE jadwal_buku SET terakhir_jalan = ?, gagal = 0 WHERE id = ?").run(waktuIso(), jadwal.id);
	catatAudit({
		usaha_id: jadwal.usaha_id,
		jid: null,
		aksi: "jadwal:jalan",
		entitas: "jadwal_buku",
		entitas_id: jadwal.id,
		data: {
			tanggal,
			periode,
			kunci,
			nama_berkas: hasil.berkas.nama
		}
	});
	console.log(`[buku] rekap gaji bulanan ${periode} dikirim ke ${samarkanJid(tujuan)}`);
	return true;
}
function bulanLalu(periode) {
	const tahun = Number(periode.slice(0, 4));
	const bulan = Number(periode.slice(5, 7));
	const d = new Date(Date.UTC(tahun, bulan - 2, 1));
	return `${d.getUTCFullYear()}-${dua(d.getUTCMonth() + 1)}`;
}
function mimeDari(format) {
	return {
		png: "image/png",
		pdf: "application/pdf",
		xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		csv: "text/csv",
		zip: "application/zip"
	}[format] ?? "application/octet-stream";
}
function samarkanJid(jid) {
	const nomor = jid.split("@")[0] ?? jid;
	return nomor.length > 7 ? `${nomor.slice(0, 4)}****${nomor.slice(-3)}` : nomor;
}
async function jalankanSatu(jadwal, d, paksa = false) {
	try {
		if (!jenisJadwalValid(jadwal.jenis)) throw new BukuError("jenis_jadwal_tidak_dikenal", `Jenis jadwal "${jadwal.jenis}" tidak ada di registry.`);
		if (jadwal.jenis === "rekap_harian") return await jalankanRekapHarian(jadwal, d);
		if (jadwal.jenis === "pengingat_absensi") return await jalankanPengingatAbsensi(jadwal, d);
		if (jadwal.jenis === "pengingat_gaji") return await jalankanPengingatGaji(jadwal, d);
		if (jadwal.jenis === "rekap_gaji_bulanan") return await jalankanRekapGajiBulanan(jadwal, d);
		return false;
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		const gagal = Number(jadwal.gagal ?? 0) + 1;
		const menyerah = gagal >= MAKS_GAGAL;
		koneksiBuku().prepare("UPDATE jadwal_buku SET gagal = ?, aktif = ? WHERE id = ?").run(gagal, menyerah ? 0 : jadwal.aktif, jadwal.id);
		console.error(`[buku] jadwal ${jadwal.id} gagal (${gagal}/${MAKS_GAGAL}):`, pesan);
		if (menyerah) antreKeDev(`[JADWAL BUKU] ${jadwal.id} (${jadwal.jenis}) dimatikan setelah ${MAKS_GAGAL} kali gagal.\nSebab: ${pesan}`);
		if (paksa) throw error;
		return false;
	}
}
async function periksaJadwalBuku(d = /* @__PURE__ */ new Date(), opsi = {}) {
	if (!bukuAktif() || !adaUsaha()) return [];
	const { jam, menit } = jamMenitWib(d);
	const sekarang = jam * 60 + menit;
	const daftar = koneksiBuku().prepare("SELECT * FROM jadwal_buku WHERE aktif = 1 ORDER BY jam ASC, menit ASC").all();
	const jalan = [];
	for (const jadwal of daftar) {
		const target = jadwal.jam * 60 + jadwal.menit;
		if (!(opsi.awal ? sekarang >= target : sekarang >= target && sekarang <= target + TOLERANSI_MENIT$2)) continue;
		if (await jalankanSatu(jadwal, d)) jalan.push(jadwal.id);
	}
	return jalan;
}
async function jalankanJenisJadwalSekarang(jenis) {
	const kunciJenis = (jenis.startsWith("buku-") ? jenis.slice(5) : jenis).replace(/-/g, "_");
	if (!jenisJadwalValid(kunciJenis)) return false;
	if (!bukuAktif() || !adaUsaha()) return false;
	const daftar = koneksiBuku().prepare("SELECT * FROM jadwal_buku WHERE jenis = ? AND aktif = 1").all(kunciJenis);
	for (const jadwal of daftar) await jalankanSatu(jadwal, /* @__PURE__ */ new Date(), true);
	return true;
}
function ringkasJadwal(usahaId) {
	const daftar = daftarJadwalBuku(usahaId);
	return {
		aktif: daftar.filter((j) => j.aktif === 1).length,
		total: daftar.length,
		teks: teksDaftarJadwal(usahaId)
	};
}
// src/tools/buku-admin.ts
function galatBisnis$1(error) {
	if (error instanceof BukuError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message,
		...error.rincian ?? {}
	});
	throw error;
}
var NOMINAL$1 = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(0xe8d4a50fff));
function rentangAtauBulanIni(dari, sampai) {
	if (dari || sampai) return {
		dari: validasiTanggal(dari ?? (sampai ? awalBulan(validasiTanggal(sampai)) : tanggalWib())),
		sampai: validasiTanggal(sampai ?? (dari ? akhirBulan(validasiTanggal(dari)) : tanggalWib()))
	};
	const hari = validasiTanggal(tanggalWib());
	return {
		dari: awalBulan(hari),
		sampai: akhirBulan(hari)
	};
}
function lihatUsahaTool(jid) {
	return defineTool({
		name: "lihat_usaha",
		description: "Tampilkan profil usaha dan ringkasan keadaannya: nama, jenis, status PKP/NPWP, peran nomor ini, jumlah akun/kategori/jurnal, saldo kas sekarang, dan jumlah jadwal aktif. Pakai saat user bertanya \"usaha saya apa\", \"pembukuan saya sudah siap belum\", atau sebelum menyarankan langkah berikutnya. Sampaikan field \"teks\" apa adanya; jangan menghitung atau menambah angka sendiri.",
		input: v.object({}),
		async run() {
			try {
				const hasil = lihatUsaha(konteksKeuangan(jid));
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function statusSetupTool(jid) {
	return defineTool({
		name: "status_setup",
		description: "Tampilkan checklist kesiapan pembukuan: apa yang sudah lengkap dan apa yang belum (kas, kategori, saldo awal, pengguna lain, tutup buku, jadwal rekap). Pakai saat pemilik baru menyiapkan pembukuan, atau bertanya \"apalagi yang kurang\". Sebutkan satu per satu yang belum selesai beserta sarannya; jangan mengarang item di luar hasil tool.",
		input: v.object({}),
		async run() {
			try {
				const pengguna = konteksKelola(jid);
				const hasil = statusSetup(pengguna.usaha_id);
				return JSON.stringify({
					ok: true,
					nama_usaha: pengguna.usaha.nama,
					...hasil
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function tambahPenggunaTool(jid) {
	return defineTool({
		name: "tambah_pengguna",
		description: "Daftarkan nomor WhatsApp lain sebagai admin, akuntan, atau karyawan usaha ini. Hanya pemilik yang bisa. Admin dan akuntan boleh mencatat transaksi dan melihat laporan; karyawan belum mendapat tool keuangan (dipakai nanti untuk slip gaji). Nomor boleh ditulis \"0812...\", \"62812...\", atau \"+62 812-...\". Jangan mengarang nomor: kalau user tidak menyebut nomor yang jelas, tanya dulu. Peran pemilik tidak bisa ditambahkan karena satu usaha hanya punya satu pemilik.",
		input: v.object({
			nomor: v.pipe(v.string(), v.minLength(6), v.maxLength(24)),
			peran: v.picklist([
				"admin",
				"akuntan",
				"karyawan"
			]),
			nama: v.optional(v.pipe(v.string(), v.maxLength(80)))
		}),
		async run({ data }) {
			try {
				const hasil = tambahPengguna(konteksPemilik(jid).usaha_id, jid, {
					nomor: data.nomor,
					peran: data.peran,
					nama: data.nama
				});
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					nomor: hasil.nomor,
					peran: hasil.peran,
					nama: hasil.nama,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function daftarPenggunaTool(jid) {
	return defineTool({
		name: "daftar_pengguna",
		description: "Tampilkan nomor yang terdaftar di pembukuan usaha ini beserta perannya. Pakai saat pemilik bertanya siapa saja yang punya akses, atau sebelum menambah/mengubah orang. Nomor ditampilkan dalam bentuk tersamarkan; jangan menyebutkan nomor lengkap orang lain ke user yang bukan pemilik.",
		input: v.object({}),
		async run() {
			try {
				const baris = daftarPengguna(konteksKelola(jid).usaha_id).map((p) => ({
					nomor: samarkanNomor(p.jid),
					nama: p.nama ?? "",
					peran: p.peran,
					aktif: Boolean(p.aktif)
				}));
				const teks = baris.length === 0 ? "Belum ada pengguna terdaftar." : [`${baris.length} nomor terdaftar:`, ...baris.map((b) => `- ${b.nomor}${b.nama ? ` ${b.nama}` : ""} (${b.peran})`)].join("\n");
				return JSON.stringify({
					ok: true,
					jumlah: baris.length,
					pengguna: baris,
					teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function saldoAwalTool(jid) {
	return defineTool({
		name: "saldo_awal",
		description: "Catat saldo awal usaha dalam satu jurnal balance: kas, bank, piutang, persediaan, hutang, dan seterusnya. Pakai sekali saat memulai pembukuan dari nol, saat user menyebut saldo kas/bank/hutang awal. Isi \"akun\" dengan daftar nama akun dan jumlahnya; selisih antara aset dan hutang otomatis menjadi Modal, jadi tidak perlu menghitung sendiri. Kalau aset lebih kecil daripada hutang, tool menolak dan user perlu memeriksa angkanya. Kalau saldo awal sudah pernah dicatat, tool menolak dan menyebut nomornya — jangan memaksa; gunakan catat_transaksi atau koreksi_transaksi.",
		input: v.object({
			akun: v.pipe(v.array(v.object({
				nama: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
				jumlah: NOMINAL$1
			})), v.minLength(1), v.maxLength(20)),
			modal: v.optional(NOMINAL$1),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const daftar = [];
				const pilihanSemua = [];
				for (const item of data.akun) {
					const hasil = cariAkun(pengguna.usaha_id, item.nama);
					pilihanSemua.push(...hasil.pilihan);
					if (!hasil.akun) throw new BukuError("akun_tidak_dikenal", hasil.alasan ?? `Akun "${item.nama}" tidak dikenal.`, { pilihan: [...new Set(hasil.pilihan)] });
					if (hasil.akun.tipe === "pendapatan" || hasil.akun.tipe === "beban" || hasil.akun.tipe === "hpp") throw new BukuError("bukan_akun_neraca", `"${hasil.akun.nama}" adalah akun ${hasil.akun.tipe}, bukan akun neraca. Saldo awal hanya untuk aset, hutang, dan modal.`);
					if (daftar.some((a) => a.akun.id === hasil.akun.id)) throw new BukuError("akun_ganda", `Akun "${hasil.akun.nama}" disebut dua kali.`);
					daftar.push({
						akun: hasil.akun,
						jumlah: item.jumlah
					});
				}
				const hasil = saldoAwal({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					tanggal: validasiTanggal(data.tanggal ?? tanggalWib()),
					akun: daftar,
					modal: data.modal,
					keterangan: data.keterangan
				});
				const kas = saldoKas(pengguna.usaha_id, tanggalWib());
				return JSON.stringify({
					ok: true,
					nomor: hasil.jurnal.nomor,
					tanggal: hasil.jurnal.tanggal,
					total_debit: hasil.total_debit,
					total_kredit: hasil.total_kredit,
					modal: hasil.modal,
					saldo_kas_sekarang: kas.total,
					teks: `Saldo awal tercatat sebagai ${hasil.jurnal.nomor}. Aset ${rupiah(hasil.total_debit)}, hutang + modal ${rupiah(hasil.total_kredit)} (modal ${rupiah(hasil.modal)}). Saldo kas sekarang ${rupiah(kas.total)}.`
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function sesuaikanSaldoTool(jid) {
	return defineTool({
		name: "sesuaikan_saldo",
		description: "Samakan saldo kas/bank dengan uang yang SEBENARNYA ada hari ini (rekonsiliasi/stock opname). Pakai saat user bilang catatan saldo tidak cocok dengan uang fisik, misalnya \"uang di kas sekarang 2 juta tapi catatanmu 500 ribu\". Isi jumlah_sebenarnya dengan angka hasil hitung hari ini dan sebab yang sesuai: modal (uang pemilik yang dulu dipakai), pendapatan (penjualan yang belum tercatat), beban (pengeluaran yang belum tercatat), atau prive (uang diambil pemilik). Jangan tanyakan saldo tanggal lampau; cukup angka hari ini. Selisih ditulis sebagai satu jurnal bertanggal hari ini, dan laporan bulan sebelumnya TIDAK berubah. Hanya pemilik yang bisa memakai tool ini.",
		input: v.object({
			akun_kas: v.optional(v.pipe(v.string(), v.maxLength(80))),
			jumlah_sebenarnya: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(0xe8d4a50fff)),
			sebab: v.picklist([
				"modal",
				"pendapatan",
				"beban",
				"prive"
			]),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			catatan: v.optional(v.pipe(v.string(), v.maxLength(250)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const kas = cariAkunKas(pengguna.usaha_id, data.akun_kas);
				if (!kas.akun) throw new BukuError("akun_kas_tidak_dikenal", kas.alasan ?? `Akun kas "${data.akun_kas}" tidak dikenal.`, { pilihan: kas.pilihan });
				const hasil = sesuaikanSaldo({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					tanggal: data.tanggal ? validasiTanggal(data.tanggal) : tanggalWib(),
					akun: kas.akun,
					jumlah_sebenarnya: data.jumlah_sebenarnya,
					sebab: data.sebab,
					catatan: data.catatan
				});
				const saldoSekarang = saldoKas(pengguna.usaha_id, tanggalWib());
				return JSON.stringify({
					ok: true,
					nomor: hasil.jurnal.nomor,
					tanggal: hasil.tanggal,
					akun_kas: {
						kode: hasil.akun.kode,
						nama: hasil.akun.nama
					},
					saldo_catatan: hasil.saldo_catatan,
					saldo_sebenarnya: hasil.saldo_sebenarnya,
					selisih: hasil.selisih,
					sebab: hasil.sebab,
					saldo_kas_sekarang: saldoSekarang.total,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function transferKasTool(jid) {
	return defineTool({
		name: "transfer_kas",
		description: "Pindahkan uang antar kas/bank/e-wallet milik usaha ini, misalnya \"pindah 5jt dari BCA ke kas\". Masukkan nama kas asal dan tujuan seperti yang user sebut; tool mencocokkan dengan akun kas yang ada dan mengembalikan pilihan kalau tidak cocok. Biaya admin opsional: isi kalau user menyebut biaya transfer; biaya dicatat sebagai Beban Administrasi Bank. Setelah berhasil, sebut nomor transaksi dan saldo kas dari tool apa adanya.",
		input: v.object({
			dari: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			ke: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			jumlah: NOMINAL$1,
			biaya_admin: v.optional(NOMINAL$1),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(300)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const asal = cariAkunKas(pengguna.usaha_id, data.dari);
				if (!asal.akun) throw new BukuError("akun_kas_tidak_dikenal", asal.alasan ?? `Akun kas "${data.dari}" tidak dikenal.`, { pilihan: asal.pilihan });
				const tujuan = cariAkunKas(pengguna.usaha_id, data.ke);
				if (!tujuan.akun) throw new BukuError("akun_kas_tidak_dikenal", tujuan.alasan ?? `Akun kas "${data.ke}" tidak dikenal.`, { pilihan: tujuan.pilihan });
				const tanggal = validasiTanggal(data.tanggal ?? tanggalWib());
				const hasil = transferKas({
					usaha_id: pengguna.usaha_id,
					oleh: jid,
					dari_id: asal.akun.id,
					ke_id: tujuan.akun.id,
					jumlah: data.jumlah,
					biaya_admin: data.biaya_admin,
					tanggal,
					keterangan: data.keterangan
				});
				const saldo = saldoKas(pengguna.usaha_id, tanggalWib());
				const perAkun = saldo.per_akun.filter((a) => a.kode === hasil.dari.kode || a.kode === hasil.ke.kode).map((a) => `${a.nama} ${rupiah(a.saldo)}`).join(", ");
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					nomor: hasil.jurnal.nomor,
					tanggal: hasil.jurnal.tanggal,
					dari: {
						kode: hasil.dari.kode,
						nama: hasil.dari.nama
					},
					ke: {
						kode: hasil.ke.kode,
						nama: hasil.ke.nama
					},
					jumlah: hasil.jumlah,
					biaya_admin: hasil.biaya_admin,
					saldo_kas_sekarang: saldo.total,
					teks: `Transfer ${hasil.jurnal.nomor}: ${rupiah(hasil.jumlah)} dari ${hasil.dari.nama} ke ${hasil.ke.nama}${hasil.biaya_admin > 0 ? `, biaya admin ${rupiah(hasil.biaya_admin)}` : ""}. ${perAkun || `Saldo kas ${rupiah(saldo.total)}`}.`
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function bukuBesarTool(jid) {
	return defineTool({
		name: "buku_besar",
		description: "Tampilkan mutasi satu akun dalam satu periode: saldo awal, setiap transaksi yang menyentuh akun itu, total debit/kredit, dan saldo akhir. Pakai saat user bertanya \"mutasi kas bulan ini\", \"kenapa saldo bank segini\", atau ingin menelusuri akun tertentu. Sebut nama akun seperti yang user pakai; kalau tidak cocok tool mengembalikan daftar pilihan. Sampaikan field \"teks\" apa adanya; jangan menghitung ulang saldo.",
		input: v.object({
			akun: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const hasilAkun = cariAkun(pengguna.usaha_id, data.akun);
				if (!hasilAkun.akun) throw new BukuError("akun_tidak_dikenal", hasilAkun.alasan ?? `Akun "${data.akun}" tidak dikenal.`, { pilihan: hasilAkun.pilihan });
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const hasil = bukuBesar(pengguna.usaha_id, hasilAkun.akun, r.dari, r.sampai);
				return JSON.stringify({
					ok: true,
					...potongDaftar(hasil, "mutasi", 30)
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function daftarJurnalTool(jid) {
	return defineTool({
		name: "daftar_jurnal",
		description: "Tampilkan daftar jurnal/transaksi pada satu periode, terbaru lebih dulu, beserta tandanya kalau sudah dibalik atau dikoreksi. Pakai saat user minta \"daftar transaksi bulan ini\", \"semua jurnal November\", atau ingin melihat catatan apa saja yang pernah dibuat. Untuk mencari transaksi tertentu berdasarkan nominal atau kata, pakai cari_transaksi.",
		input: v.object({
			dari: v.optional(v.pipe(v.string(), v.maxLength(10))),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const r = rentangAtauBulanIni(data.dari, data.sampai);
				const hasil = daftarJurnal(pengguna.usaha_id, r.dari, r.sampai, data.batas ?? 30);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function tutupBukuTool(jid) {
	return defineTool({
		name: "tutup_buku",
		description: "Tutup satu bulan pembukuan supaya catatannya tidak bisa berubah lagi. Pakai setelah user menyatakan pembukuan bulan itu selesai, atau saat minta \"tutup buku November\". Bulan dalam format \"YYYY-MM\"; kalau user hanya menyebut nama bulan, hitung tahunnya dari tanggal hari ini. Setelah ditutup, entri bertanggal bulan itu ditolak sampai dibuka kembali. Sebut bulan dan bahwa buku sudah terkunci; jangan bilang data dihapus.",
		input: v.object({
			bulan: v.pipe(v.string(), v.minLength(7), v.maxLength(7)),
			alasan: v.optional(v.pipe(v.string(), v.maxLength(500)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const bulan = validasiBulan(data.bulan);
				const hasil = tutupPeriode(pengguna.usaha_id, bulan, jid, data.alasan);
				return JSON.stringify({
					ok: true,
					sudah: hasil.sudah,
					bulan: hasil.periode.bulan,
					status: hasil.periode.status,
					teks: hasil.sudah ? `Buku ${bulanPanjang(bulan)} memang sudah ditutup sejak ${hasil.periode.ditutup_pada ? tanggalPendek(hasil.periode.ditutup_pada.slice(0, 10)) : "-"}.` : `Buku ${bulanPanjang(bulan)} sudah ditutup. Entri bertanggal bulan itu akan ditolak sampai dibuka kembali.`
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function bukaBukuTool(jid) {
	return defineTool({
		name: "buka_buku",
		description: "Buka kembali bulan yang sudah ditutup, supaya koreksi atau catatan terlambat bisa masuk. Hanya pemilik, dan alasan wajib. Pakai hanya kalau user memang perlu mencatat sesuatu di bulan itu; jangan membuka buku tanpa alasan yang jelas. Bulan format \"YYYY-MM\". Alasan ikut tercatat di jejak audit.",
		input: v.object({
			bulan: v.pipe(v.string(), v.minLength(7), v.maxLength(7)),
			alasan: v.pipe(v.string(), v.minLength(3), v.maxLength(500))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const alasan = data.alasan?.trim();
				if (!alasan) throw new BukuError("alasan_wajib", "Membuka buku yang sudah ditutup butuh alasan. Tanyakan alasannya ke pemilik, lalu panggil lagi.");
				const bulan = validasiBulan(data.bulan);
				const hasil = bukaPeriode(pengguna.usaha_id, bulan, jid, alasan);
				return JSON.stringify({
					ok: true,
					sudah: hasil.sudah,
					bulan: hasil.periode.bulan,
					status: hasil.periode.status,
					alasan: hasil.periode.alasan,
					teks: hasil.sudah ? `Buku ${bulanPanjang(bulan)} memang sudah terbuka; tidak ada yang diubah.` : `Buku ${bulanPanjang(bulan)} dibuka kembali. Alasan tercatat. Entri bertanggal bulan itu bisa dicatat lagi.`
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function daftarPeriodeTool(jid) {
	return defineTool({
		name: "daftar_periode",
		description: "Tampilkan status tutup/buka setiap bulan pembukuan. Pakai saat user bertanya \"bulan apa saja yang sudah ditutup\" atau sebelum menutup buku untuk memastikan belum pernah. Sampaikan hasilnya apa adanya.",
		input: v.object({}),
		async run() {
			try {
				const daftar = daftarPeriode(konteksKeuangan(jid).usaha_id);
				const teks = daftar.length === 0 ? "Belum ada bulan yang pernah ditutup atau dibuka." : ["Status periode:", ...daftar.map((p) => `- ${bulanPanjang(p.bulan)}: ${p.status}${p.alasan ? ` (${p.alasan})` : ""}`)].join("\n");
				return JSON.stringify({
					ok: true,
					jumlah: daftar.length,
					periode: daftar.map((p) => ({
						bulan: p.bulan,
						status: p.status,
						alasan: p.alasan
					})),
					teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function periksaBukuTool(jid) {
	return defineTool({
		name: "periksa_buku",
		description: "Periksa kesehatan buku: apakah debit dan kredit seimbang, ada jurnal tanpa baris, jurnal tidak balance, pembalik/koreksi yatim, transaksi dobel, atau saldo kas/bank minus. Pakai saat user bertanya \"buku saya sehat?\", \"ada yang salah?\", atau sebelum menutup buku. Sampaikan temuan apa adanya; jangan menyimpulkan penyebab yang tidak ada di hasil. Kalau bersih, katakan bersih.",
		input: v.object({ tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))) }),
		async run({ data }) {
			try {
				const hasil = periksaBuku(konteksPemilik(jid).usaha_id, data.tanggal);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function backupBukuTool(jid) {
	return defineTool({
		name: "backup_sekarang",
		description: "Buat salinan database pembukuan di server. Pakai saat pemilik minta backup atau sebelum tutup buku besar. Backup TIDAK dikirim lewat WhatsApp karena berisi seluruh buku; sebut lokasinya saja. Jangan menjanjikan file apa pun terkirim ke chat.",
		input: v.object({}),
		async run() {
			try {
				konteksPemilik(jid);
				const hasil = backupBuku();
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
var PANDUAN = [
	{
		kode: "mulai",
		judul: "Awal memakai",
		langkah: [
			"Buat usaha sekali dengan atur_usaha; nomor yang membuat menjadi pemilik.",
			"Catat saldo awal kas/bank/hutang lewat saldo_awal supaya neraca langsung balance.",
			"Tambahkan admin/akuntan dengan tambah_pengguna kalau ada yang ikut mencatat."
		]
	},
	{
		kode: "harian",
		judul: "Rutinitas harian",
		langkah: [
			"Catat setiap uang masuk dan keluar lewat catat_transaksi, lengkap dengan kategori.",
			"Cek saldo_kas di akhir hari; bandingkan dengan uang fisik dan mutasi bank.",
			"Pakai transfer_kas untuk perpindahan antar kas/bank, jangan dicatat sebagai pemasukan."
		]
	},
	{
		kode: "bulanan",
		judul: "Tutup bulan",
		langkah: [
			"Jalankan periksa_buku; selesaikan temuan sebelum menutup.",
			"Periksa laba_rugi dan neraca bulan itu; neraca harus balance.",
			"Bandingkan buku besar kas/bank dengan rekening koran.",
			"Tutup dengan tutup_buku. Koreksi setelah itu butuh buka_buku plus alasan."
		]
	},
	{
		kode: "koreksi",
		judul: "Kalau ada yang salah",
		langkah: [
			"Cari transaksinya dengan cari_transaksi, lalu perbaiki dengan koreksi_transaksi.",
			"Koreksi tidak menghapus: catatan lama dibatalkan jurnal pembalik, entri baru dicatat.",
			"Kalau bulannya sudah ditutup, buka dulu dengan buka_buku dan alasan."
		]
	},
	{
		kode: "ekspor",
		judul: "Mengirim laporan ke akuntan",
		langkah: [
			"Pakai ekspor_laporan untuk mendapat file XLSX, PDF, PNG, CSV, atau paket ZIP.",
			"Angka di file sama dengan yang di chat karena dihitung dari sumber yang sama.",
			"File besar lebih baik XLSX; untuk dibaca di HP pakai PNG."
		]
	}
];
function panduanPembukuanTool(jid) {
	return defineTool({
		name: "panduan_pembukuan",
		description: "Tampilkan prosedur pembukuan: langkah awal, rutinitas harian, tutup bulan, cara koreksi, dan cara ekspor. Pakai saat user bertanya \"mulai dari mana\", \"caranya bagaimana\", \"apa yang harus saya lakukan tiap bulan\", atau saat baru pertama memakai pembukuan. Pilih bagian yang relevan saja kalau user menanyakan hal tertentu; jangan membacakan semuanya kecuali diminta.",
		input: v.object({ bagian: v.optional(v.picklist([
			"mulai",
			"harian",
			"bulanan",
			"koreksi",
			"ekspor"
		])) }),
		async run({ data }) {
			try {
				konteksKeuangan(jid);
				const pilih = data.bagian ? PANDUAN.filter((p) => p.kode === data.bagian) : PANDUAN;
				const teks = pilih.map((p) => [`${p.judul}:`, ...p.langkah.map((l) => `- ${l}`)].join("\n")).join("\n\n");
				return JSON.stringify({
					ok: true,
					bagian: pilih.map((p) => p.kode),
					panduan: pilih,
					teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function jadwalkanLaporanTool(jid) {
	return defineTool({
		name: "jadwalkan_laporan",
		description: "Buat jadwal laporan atau pengingat pembukuan otomatis. Jenis yang tersedia hanya yang dikembalikan tool ini: rekap_harian (rekap uang tiap hari, bawaan 20:00), pengingat_absensi (ingatkan karyawan yang belum dicatat absensinya, bawaan 17:00), pengingat_gaji (ingatkan gaji bulanan pada tanggal jatuh tempo, bawaan tanggal 25 pukul 09:00), dan rekap_gaji_bulanan (kirim rekap gaji bulan lalu sebagai XLSX tiap tanggal 1 pukul 09:00, hanya kalau gaji bulan itu sudah final). Pakai saat user minta rekap otomatis tiap hari, misalnya \"kirim rekap tiap jam 8 malam\", atau minta diingatkan soal absensi/gaji, atau minta rekap gaji dikirim otomatis tiap awal bulan. Jam WIB 0-23 dan menit 0-59; kalau user tidak menyebut jam, pakai bawaan registry. Lampiran opsional (png, pdf, xlsx) hanya untuk rekap_harian dan hanya kalau user minta file. Pengingat dan rekap_gaji_bulanan hanya memberi tahu/mengirim berkas; tidak menulis absensi dan tidak memfinalkan gaji.",
		input: v.object({
			jenis: v.picklist([
				"rekap_harian",
				"pengingat_absensi",
				"pengingat_gaji",
				"rekap_gaji_bulanan"
			]),
			jam: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(23))),
			menit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(59))),
			penerima: v.optional(v.pipe(v.string(), v.maxLength(24))),
			format: v.optional(v.array(v.picklist([
				"png",
				"pdf",
				"xlsx"
			])))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				let penerima = data.penerima?.trim();
				if (penerima) penerima = normalisasiNomor(penerima).jid;
				if (penerima && penerima !== pengguna.usaha.pemilik_jid && data.jenis !== "rekap_harian") {
					const terdaftar = daftarPengguna(pengguna.usaha_id).find((p) => p.jid === penerima && p.aktif === 1);
					if (!terdaftar || terdaftar.peran !== "pemilik" && terdaftar.peran !== "admin") throw new BukuError("penerima_tidak_berhak", `Jadwal ${data.jenis} tidak boleh dikirim ke nomor karyawan: isinya menyebut nama atau gaji karyawan lain. Kirim ke pemilik atau admin saja.`);
				}
				const hasil = jadwalkanBuku(pengguna.usaha_id, jid, {
					jenis: data.jenis,
					jam: data.jam,
					menit: data.menit,
					penerima,
					format: data.format
				});
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					id: hasil.jadwal.id,
					jenis: hasil.jadwal.jenis,
					jam: hasil.jadwal.jam,
					menit: hasil.jadwal.menit,
					penerima: hasil.jadwal.penerima_jid,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function daftarJadwalBukuTool(jid) {
	return defineTool({
		name: "daftar_jadwal_buku",
		description: "Tampilkan jadwal laporan pembukuan yang tersimpan beserta status aktif dan waktu jalan terakhir. Pakai saat user bertanya jadwal apa yang ada, atau sebelum membatalkan jadwal. Jangan mengarang jadwal yang tidak ada di hasil.",
		input: v.object({}),
		async run() {
			try {
				const ringkas = ringkasJadwal(konteksKeuangan(jid).usaha_id);
				return JSON.stringify({
					ok: true,
					aktif: ringkas.aktif,
					total: ringkas.total,
					jenis_tersedia: daftarJenisJadwal(),
					teks: ringkas.teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
function batalJadwalBukuTool(jid) {
	return defineTool({
		name: "batal_jadwal_buku",
		description: "Batalkan satu jadwal laporan pembukuan berdasarkan ID-nya (misalnya JB-1234). Kalau ID belum diketahui, panggil daftar_jadwal_buku dulu. Jangan mengarang ID; kalau tidak yakin, tanya user.",
		input: v.object({ id: v.pipe(v.string(), v.minLength(3), v.maxLength(20)) }),
		async run({ data }) {
			try {
				const hasil = batalkanJadwalBuku(konteksPemilik(jid).usaha_id, jid, data.id);
				return JSON.stringify({
					ok: true,
					sudah: hasil.sudah,
					id: hasil.jadwal.id,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis$1(error);
			}
		}
	});
}
// src/tools/jadwal.ts
var AKTIF = /* @__PURE__ */ new Set(["menunggu", "diproses"]);
function majukan(waktu, ulang) {
	const d = new Date(waktu);
	const langkah = ulang === "mingguan" ? 7 : 1;
	while (d.getTime() <= Date.now()) d.setUTCDate(d.getUTCDate() + langkah);
	return d;
}
function jadwalkanTool(jid) {
	return defineTool({
		name: "jadwalkan",
		description: "Buat pengingat terjadwal untuk user ini. WAJIB dipakai saat user minta diingatkan pada jam atau tanggal tertentu (\"jam 7 ingatkan kasih makan kucing\", \"besok pagi ingatkan telepon ibu\"), atau minta pengingat berulang (\"setiap hari jam 8\", \"tiap Senin\"). Jangan pernah bilang tidak bisa membuat jadwal: tool ini yang melakukannya. Waktu memakai WIB (Asia/Jakarta). Paling aman: \"YYYY-MM-DD HH:mm\" yang kamu hitung sendiri dari waktu sekarang di instruksi. \"HH:mm\" saja juga diterima (dipakai hari ini kalau belum lewat, besok kalau sudah). Jangan mengirim kata seperti \"besok pagi\" — hitung tanggalnya. Ulang: \"sekali\", \"harian\", atau \"mingguan\". Setelah tool berhasil, konfirmasi ke user dengan bahasa manusia: sebut waktunya dan isi pengingatnya, serta ID-nya kalau user mau membatalkan nanti. Kalau tool menolak, baca alasannya dan perbaiki argumennya sekali; jangan mengulang berkali-kali.",
		input: v.object({
			waktu: v.pipe(v.string(), v.minLength(3), v.maxLength(40)),
			instruksi: v.pipe(v.string(), v.minLength(1), v.maxLength(800)),
			ulang: v.optional(v.picklist([
				"sekali",
				"harian",
				"mingguan"
			]))
		}),
		async run({ data }) {
			const ulang = data.ulang ?? "sekali";
			let waktu = parseWaktuLokal(data.waktu);
			if (!waktu) return JSON.stringify({
				tersimpan: false,
				alasan: "Waktu tidak dikenali. Kirim \"YYYY-MM-DD HH:mm\" (WIB) atau \"HH:mm\" saja; jangan kirim kata seperti \"besok pagi\".",
				waktu_sekarang: sekarangWib()
			});
			let disesuaikan = false;
			if (waktu.getTime() <= Date.now() + 5e3) {
				if (ulang === "sekali") return JSON.stringify({
					tersimpan: false,
					alasan: "Waktu yang diminta sudah lewat. Untuk pengingat sekali, pakai waktu di masa depan.",
					waktu_sekarang: sekarangWib()
				});
				waktu = majukan(waktu, ulang);
				disesuaikan = true;
			}
			if (hitungTugasAktif(jid) >= 20) return JSON.stringify({
				tersimpan: false,
				alasan: `Batas 20 pengingat aktif sudah tercapai. Batalkan salah satu dulu.`
			});
			const tugas = buatTugas(jid, waktu.toISOString(), data.instruksi, ulang);
			console.log(`[jadwal] pengingat ${tugas.id} dibuat untuk ${formatWib(tugas.waktu)} (${tugas.ulang}): ${tugas.instruksi.slice(0, 80)}`);
			return JSON.stringify({
				tersimpan: true,
				id: tugas.id,
				waktu_lokal: formatWib(tugas.waktu),
				waktu_iso: tugas.waktu,
				ulang: tugas.ulang,
				instruksi: tugas.instruksi,
				...disesuaikan ? { disesuaikan: "Waktu yang diminta sudah lewat, jadi dijadwalkan ke periode berikutnya." } : {},
				catatan: "Pengingat akan dikirim ke chat ini pada waktu tersebut."
			});
		}
	});
}
function daftarJadwalTool(jid) {
	return defineTool({
		name: "daftar_jadwal",
		description: "Tampilkan pengingat aktif milik user ini (yang belum dikirim atau yang berulang). Pakai saat user bertanya jadwal atau pengingat apa saja yang tersimpan, atau sebelum membatalkan supaya ID-nya benar.",
		input: v.object({}),
		async run() {
			const aktif = daftarTugas(jid, 50).filter((t) => AKTIF.has(t.status));
			return JSON.stringify({
				jumlah: aktif.length,
				jadwal: aktif.map((t) => ({
					id: t.id,
					waktu_lokal: formatWib(t.waktu),
					instruksi: t.instruksi,
					ulang: t.ulang,
					status: t.status
				}))
			});
		}
	});
}
function batalJadwalTool(jid) {
	return defineTool({
		name: "batal_jadwal",
		description: "Batalkan satu pengingat milik user ini berdasarkan ID (misalnya T-1A2B). Pakai hanya kalau user minta membatalkan pengingat. Kalau ID tidak disebut, panggil daftar_jadwal dulu atau tanya. Pengingat yang sudah terkirim tidak bisa dibatalkan.",
		input: v.object({ id: v.pipe(v.string(), v.minLength(3), v.maxLength(20)) }),
		async run({ data }) {
			const kode = String(data?.id ?? "").trim().toUpperCase();
			if (!kode) return JSON.stringify({
				ditemukan: false,
				pesan: "ID pengingat kosong."
			});
			const ada = ambilTugas(kode);
			if (!ada || ada.jid !== jid) return JSON.stringify({
				ditemukan: false,
				pesan: "ID pengingat tidak ada di daftar user ini."
			});
			if (ada.status === "selesai" || ada.status === "gagal" || ada.status === "dibatalkan") return JSON.stringify({
				ditemukan: true,
				dibatalkan: false,
				status: ada.status,
				pesan: "Pengingat ini sudah tidak aktif; tidak ada yang diubah."
			});
			const hasil = batalkanTugas(jid, kode);
			return JSON.stringify({
				ditemukan: true,
				dibatalkan: hasil?.status === "dibatalkan",
				id: ada.id,
				waktu_lokal: formatWib(ada.waktu),
				instruksi: ada.instruksi
			});
		}
	});
}
// src/backup/enkripsi.ts
var KEPALA = Buffer.from("BKP1", "latin1");
var N = 32768;
var R = 8;
var P = 1;
var PANJANG_KUNCI = 32;
function jalurKunci() {
	return resolve(process.cwd(), "data", ".backup-key");
}
function frasaBackup() {
	const env = process.env.BACKUP_PASSPHRASE?.trim();
	if (env) return env;
	const berkas = jalurKunci();
	if (existsSync(berkas)) {
		const isi = readFileSync(berkas, "utf8").trim();
		if (isi) return isi;
	}
	mkdirSync(dirname(berkas), { recursive: true });
	const baru = randomBytes(32).toString("hex");
	writeFileSync(berkas, baru, { mode: 384 });
	try {
		chmodSync(berkas, 384);
	} catch {}
	return baru;
}
function kunci(frasa, salt) {
	return scryptSync(frasa.normalize("NFKC"), salt, PANJANG_KUNCI, {
		N,
		r: R,
		p: P,
		maxmem: 0x8000000
	});
}
function apakahTerenkripsi(data) {
	return data.length > 32 && data.subarray(0, 4).equals(KEPALA);
}
function enkripsi(data, frasa = frasaBackup()) {
	const salt = randomBytes(16);
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", kunci(frasa, salt), iv);
	const isi = Buffer.concat([cipher.update(data), cipher.final()]);
	return Buffer.concat([
		KEPALA,
		salt,
		iv,
		isi,
		cipher.getAuthTag()
	]);
}
function dekripsi(data, frasa = frasaBackup()) {
	if (!apakahTerenkripsi(data)) throw new Error("Berkas bukan paket BKP1.");
	const salt = data.subarray(4, 20);
	const iv = data.subarray(20, 32);
	const tag = data.subarray(data.length - 16);
	const isi = data.subarray(32, data.length - 16);
	const decipher = createDecipheriv("aes-256-gcm", kunci(frasa, salt), iv);
	decipher.setAuthTag(tag);
	return Buffer.concat([decipher.update(isi), decipher.final()]);
}
// src/backup/salinan.ts
var TABEL_KUNCI = {
	agent: [
		"profil",
		"arsip",
		"outbox",
		"tugas",
		"job"
	],
	pembukuan: [
		"usaha",
		"akun",
		"jurnal",
		"jurnal_baris",
		"pengguna"
	]
};
function daftarDb() {
	return ["agent", "pembukuan"];
}
function jalurDb(nama) {
	if (nama === "agent") return resolve(process.cwd(), process.env.MEMORI_DB?.trim() || "data/agent.db");
	return resolve(process.cwd(), process.env.BUKU_DB?.trim() || "data/pembukuan.db");
}
function sha256Berkas(jalur) {
	return createHash("sha256").update(readFileSync(jalur)).digest("hex");
}
function hitungBaris(db, tabel) {
	const hasil = {};
	for (const t of tabel) try {
		const b = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get();
		hasil[t] = Number(b?.n ?? 0);
	} catch {
		hasil[t] = -1;
	}
	return hasil;
}
function quickCheck(db) {
	return db.prepare("PRAGMA quick_check").all().map((r) => String(r.quick_check ?? "")).join("; ") || "ok";
}
function salinDb(nama, tujuan, sumber) {
	const asli = sumber ?? jalurDb(nama);
	mkdirSync(dirname(tujuan), { recursive: true });
	if (!existsSync(asli)) throw new Error(`Database ${nama} belum ada: ${asli}`);
	let metode = "vacuum";
	try {
		const baca = new DatabaseSync(asli, { readOnly: true });
		try {
			const untukSql = tujuan.replace(/\\/g, "/").replace(/'/g, "''");
			baca.exec(`VACUUM INTO '${untukSql}'`);
		} finally {
			baca.close();
		}
	} catch {
		metode = "copy";
	}
	if (metode === "copy" || !existsSync(tujuan)) {
		copyFileSync(asli, tujuan);
		for (const akhiran of ["-wal", "-shm"]) if (existsSync(asli + akhiran)) copyFileSync(asli + akhiran, tujuan + akhiran);
		metode = "copy";
	}
	const cek = new DatabaseSync(tujuan, { readOnly: true });
	let qc;
	let baris;
	try {
		qc = quickCheck(cek);
		baris = hitungBaris(cek, TABEL_KUNCI[nama]);
	} finally {
		cek.close();
	}
	if (qc !== "ok") throw new Error(`Salinan ${nama} gagal quick_check: ${qc}`);
	return {
		nama,
		jalur: tujuan,
		ukuran: statSync(tujuan).size,
		sha256: sha256Berkas(tujuan),
		quick_check: qc,
		baris,
		metode
	};
}
function ringkasSekarang() {
	const hasil = {};
	for (const nama of daftarDb()) {
		const jalur = jalurDb(nama);
		if (!existsSync(jalur)) {
			hasil[nama] = {};
			continue;
		}
		try {
			const db = new DatabaseSync(jalur, { readOnly: true });
			try {
				hasil[nama] = hitungBaris(db, TABEL_KUNCI[nama]);
			} finally {
				db.close();
			}
		} catch {
			hasil[nama] = {};
		}
	}
	return hasil;
}
// src/backup/sidik.ts
var TABEL_SIDIK = {
	pembukuan: [
		"usaha",
		"buku_aktif",
		"pengguna",
		"akun",
		"kategori",
		"jurnal",
		"jurnal_baris",
		"audit",
		"periode",
		"pengaturan",
		"jadwal_buku",
		"karyawan",
		"komponen_gaji",
		"absensi",
		"pinjaman",
		"payroll",
		"payroll_baris",
		"faktur"
	],
	agent: [
		"profil",
		"tugas",
		"permintaan"
	]
};
var BATAS_BARIS_HASH = 5e4;
function keJson(b) {
	return JSON.stringify(b, (_k, v) => typeof v === "bigint" ? v.toString() : v);
}
function hashIsiTabel(db, tabel) {
	let siap;
	try {
		siap = db.prepare(`SELECT * FROM ${tabel} ORDER BY rowid LIMIT ? OFFSET ?`);
	} catch {
		try {
			siap = db.prepare(`SELECT * FROM ${tabel} LIMIT ? OFFSET ?`);
		} catch {
			return `${tabel}:tidak_ada`;
		}
	}
	const hash = createHash("sha256");
	let jumlah = 0;
	try {
		for (let offset = 0;; offset += BATAS_BARIS_HASH) {
			const baris = siap.all(BATAS_BARIS_HASH, offset);
			if (baris.length === 0) break;
			for (const b of baris) hash.update(`${keJson(b)}\n`);
			jumlah += baris.length;
			if (baris.length < BATAS_BARIS_HASH) break;
		}
	} catch {
		return `${tabel}:gagal_baca`;
	}
	return `${tabel}:${jumlah}:${hash.digest("hex")}`;
}
function sidikSatuDb(nama, sumber) {
	const jalur = sumber ?? jalurDb(nama);
	if (!existsSync(jalur)) return [`${nama}:tidak_ada`];
	let db;
	try {
		db = new DatabaseSync(jalur, { readOnly: true });
	} catch {
		return [`${nama}:gagal_buka`];
	}
	const hasil = [];
	try {
		for (const tabel of TABEL_SIDIK[nama]) hasil.push(`${nama}.${hashIsiTabel(db, tabel)}`);
	} finally {
		db.close();
	}
	return hasil;
}
function hitungSidik(opsi = {}) {
	const sumber = (nama) => opsi.dirData ? resolve(opsi.dirData, `${nama}.db`) : void 0;
	const teks = [...sidikSatuDb("pembukuan", sumber("pembukuan")), ...sidikSatuDb("agent", sumber("agent"))].join("|");
	return createHash("sha256").update(teks).digest("hex");
}
function jalurSidik(dirTujuan) {
	return resolve(dirTujuan ?? resolve(process.cwd(), "data", "backup"), ".sidik.json");
}
function bacaSidik(dirTujuan) {
	const jalur = jalurSidik(dirTujuan);
	try {
		const isi = JSON.parse(readFileSync(jalur, "utf8"));
		if (isi.v !== 2) return void 0;
		if (typeof isi.sidik === "string" && typeof isi.waktu === "string") return {
			sidik: isi.sidik,
			waktu: isi.waktu,
			v: 2
		};
	} catch {}
}
function tulisSidik(sidik, dirTujuan) {
	const jalur = jalurSidik(dirTujuan);
	mkdirSync(resolve(jalur, ".."), { recursive: true });
	const sementara = `${jalur}.tmp`;
	writeFileSync(sementara, JSON.stringify({
		...sidik,
		v: 2
	}, null, 2), "utf8");
	renameSync(sementara, jalur);
}
function hanyaJikaBerubah() {
	const nilai = process.env.BACKUP_HANYA_JIKA_BERUBAH?.trim();
	if (!nilai) return true;
	return /^(1|true|ya)$/i.test(nilai);
}
function paksaJam() {
	const teks = process.env.BACKUP_PAKSA_JAM?.trim();
	if (!teks) return 24;
	const n = Number(teks);
	if (!Number.isInteger(n)) return 24;
	return Math.max(1, Math.min(168, n));
}
// src/backup/memori.ts
var NAMA_BERKAS_RINGKASAN = "memori-ringkasan.txt";
var TABEL_MEMORI = [
	"profil",
	"tugas",
	"permintaan",
	"pengaturan"
];
function buangArsip(jalurSalinan) {
	const db = new DatabaseSync(jalurSalinan);
	try {
		db.exec("DELETE FROM arsip");
		try {
			db.exec("INSERT INTO arsip_fts(arsip_fts) VALUES('optimize')");
		} catch {}
		db.exec("VACUUM");
	} finally {
		db.close();
	}
}
function ringkasTabelMemori(jalurSalinan) {
	const hasil = {};
	let db;
	try {
		db = new DatabaseSync(jalurSalinan, { readOnly: true });
	} catch {
		return hasil;
	}
	try {
		for (const tabel of TABEL_MEMORI) try {
			const b = db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get();
			hasil[tabel] = Number(b?.n ?? 0);
		} catch {
			hasil[tabel] = -1;
		}
	} finally {
		db.close();
	}
	return hasil;
}
function teksAman(nilai, maks = 500) {
	const s = String(nilai ?? "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim();
	return s.length > maks ? `${s.slice(0, maks)}…` : s;
}
function bacaFakta(isi) {
	try {
		const data = JSON.parse(String(isi ?? ""));
		if (!Array.isArray(data.fakta)) return [];
		const hasil = [];
		for (const f of data.fakta) {
			const b = f;
			const kunci = teksAman(b.kunci, 80);
			const nilai = teksAman(b.nilai);
			if (!kunci || !nilai) continue;
			hasil.push({
				kunci,
				nilai,
				waktu: b.waktu ? teksAman(b.waktu, 40) : void 0
			});
		}
		return hasil;
	} catch {
		return [];
	}
}
function susunRingkasanMemori(jalur) {
	const berkas = jalur ?? jalurDb("agent");
	const baris = ["# Ringkasan memori agent", ""];
	if (!existsSync(berkas)) {
		baris.push("Database memori belum ada saat ringkasan dibuat.");
		return `${baris.join("\n")}\n`;
	}
	let db;
	try {
		db = new DatabaseSync(berkas, { readOnly: true });
	} catch (error) {
		baris.push(`Database memori tidak bisa dibuka: ${error instanceof Error ? error.message : String(error)}`);
		return `${baris.join("\n")}\n`;
	}
	try {
		const profil = db.prepare("SELECT jid, isi, diperbarui FROM profil ORDER BY jid").all();
		const pengaturan = db.prepare("SELECT kunci, nilai FROM pengaturan ORDER BY kunci").all();
		const tugas = db.prepare("SELECT jid, waktu, instruksi, ulang FROM tugas WHERE status IN ('menunggu','diproses') ORDER BY waktu").all();
		const permintaan = db.prepare("SELECT jid, lingkup, alasan, dibuat FROM permintaan WHERE status = 'menunggu' ORDER BY dibuat").all();
		baris.push(`Jumlah nomor dengan catatan: ${profil.length}`);
		baris.push(`Pengingat aktif: ${tugas.length}`);
		baris.push(`Permintaan hapus menunggu persetujuan: ${permintaan.length}`);
		baris.push("");
		if (pengaturan.length > 0) {
			baris.push("## Pengaturan global");
			for (const p of pengaturan) baris.push(`- ${teksAman(p.kunci, 80)}: ${teksAman(p.nilai)}`);
			baris.push("");
		}
		for (const p of profil) {
			const jid = teksAman(p.jid, 60) || "(tanpa nomor)";
			baris.push(`## ${jid}`);
			if (p.diperbarui) baris.push(`Diperbarui: ${teksAman(p.diperbarui, 40)}`);
			const fakta = bacaFakta(p.isi);
			if (fakta.length === 0) baris.push("Catatan: (kosong)");
			else {
				baris.push("Catatan:");
				for (const f of fakta) baris.push(`- ${f.kunci}: ${f.nilai}`);
			}
			const miliknya = tugas.filter((t) => teksAman(t.jid, 60) === jid);
			if (miliknya.length > 0) {
				baris.push("Pengingat:");
				for (const t of miliknya) baris.push(`- ${teksAman(t.waktu, 40)} — ${teksAman(t.instruksi, 200)} (${teksAman(t.ulang, 20)})`);
			}
			const minta = permintaan.filter((m) => teksAman(m.jid, 60) === jid);
			for (const m of minta) baris.push(`Permintaan hapus (${teksAman(m.lingkup, 20)}): ${teksAman(m.alasan, 200) || "tanpa alasan"}`);
			baris.push("");
		}
	} catch (error) {
		baris.push(`Sebagian tabel memori tidak terbaca: ${error instanceof Error ? error.message : String(error)}`);
	} finally {
		db.close();
	}
	return `${baris.join("\n")}\n`;
}
var AKHIRAN_PAKET = ".abk";
function ukuranTeks(byte) {
	if (byte < 1048576) return `${Math.round(byte / 1024)} KB`;
	return `${(byte / 1024 / 1024).toFixed(1)} MB`;
}
var PaketError = class extends Error {
	kode;
	constructor(kode, pesan) {
		super(pesan);
		this.name = "PaketError";
		this.kode = kode;
	}
};
function stempel(d = /* @__PURE__ */ new Date()) {
	const bagian = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Jakarta",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23"
	}).formatToParts(d);
	const p = {};
	for (const x of bagian) p[x.type] = x.value;
	return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}${p.second}`;
}
function jalurUnik(jalur) {
	if (!existsSync(jalur)) return jalur;
	const dir = dirname(jalur);
	const nama = basename(jalur);
	const m = /^(backup-(?:memori|ringkas|lengkap|folder)-\d{8}-\d{6})(?:-\d+)?(\.abk|\.rusak)?$/.exec(nama);
	if (!m) return jalur;
	const akhiran = m[2] ?? "";
	for (let i = 2; i < 1e3; i += 1) {
		const calon = resolve(dir, `${m[1]}-${i}${akhiran}`);
		if (!existsSync(calon)) return calon;
	}
	return jalur;
}
function akarBackup() {
	return resolve(process.cwd(), "data", "backup");
}
function akarData() {
	return resolve(process.cwd(), "data");
}
function bacaZip(data) {
	let eocd = -1;
	const batasBawah = Math.max(0, data.length - 22 - 65535);
	for (let i = data.length - 22; i >= batasBawah; i -= 1) if (data.readUInt32LE(i) === 0x6054b50) {
		eocd = i;
		break;
	}
	if (eocd < 0) throw new PaketError("zip_rusak", "ZIP tidak punya direktori pusat.");
	const jumlah = data.readUInt16LE(eocd + 10);
	let pos = data.readUInt32LE(eocd + 16);
	const hasil = [];
	for (let i = 0; i < jumlah; i += 1) {
		if (pos + 46 > data.length || data.readUInt32LE(pos) !== 33639248) throw new PaketError("zip_rusak", "Entri direktori ZIP rusak.");
		const metode = data.readUInt16LE(pos + 10);
		const ukuranTerkompresi = data.readUInt32LE(pos + 20);
		const panjangNama = data.readUInt16LE(pos + 28);
		const panjangExtra = data.readUInt16LE(pos + 30);
		const panjangKomentar = data.readUInt16LE(pos + 32);
		const offsetLokal = data.readUInt32LE(pos + 42);
		const nama = data.subarray(pos + 46, pos + 46 + panjangNama).toString("utf8");
		if (offsetLokal + 30 > data.length || data.readUInt32LE(offsetLokal) !== 67324752) throw new PaketError("zip_rusak", `Header lokal ${nama} rusak.`);
		const lokalNama = data.readUInt16LE(offsetLokal + 26);
		const lokalExtra = data.readUInt16LE(offsetLokal + 28);
		const mulai = offsetLokal + 30 + lokalNama + lokalExtra;
		const mentah = data.subarray(mulai, mulai + ukuranTerkompresi);
		if (metode === 0) hasil.push({
			nama,
			data: Buffer.from(mentah)
		});
		else if (metode === 8) hasil.push({
			nama,
			data: inflateRawSync(mentah)
		});
		else throw new PaketError("zip_rusak", `Metode kompresi ${metode} tidak didukung.`);
		pos += 46 + panjangNama + panjangExtra + panjangKomentar;
	}
	return hasil;
}
function sha256$1(data) {
	return createHash("sha256").update(data).digest("hex");
}
function daftarBerkas(akar, awalan) {
	if (!existsSync(akar)) return [];
	const hasil = [];
	const jelajah = (dir) => {
		for (const item of readdirSync(dir, { withFileTypes: true })) {
			const penuh = resolve(dir, item.name);
			if (item.isDirectory()) jelajah(penuh);
			else if (item.isFile()) hasil.push({
				nama: namaEntriZip(awalan + relative(akar, penuh).split(sep).join("/")),
				sumber: penuh
			});
		}
	};
	jelajah(akar);
	return hasil;
}
function buatPaket(opsi = {}) {
	const mode = opsi.mode ?? "ringkas";
	const media = Boolean(opsi.media);
	const dirData = opsi.dirData;
	const dirAuth = opsi.dirAuth ?? resolve(process.cwd(), "auth_state");
	const dirTujuan = opsi.dirTujuan ?? akarBackup();
	const dirMedia = dirData ?? akarData();
	const dasar = `backup-${mode}-${stempel()}`;
	mkdirSync(dirTujuan, { recursive: true });
	const kerja = resolve(dirTujuan, `.tmp-${dasar}`);
	rmSync(kerja, {
		recursive: true,
		force: true
	});
	mkdirSync(kerja, { recursive: true });
	try {
		const entri = [];
		const ringkasDb = {};
		const daftarNama = mode === "memori" ? ["agent"] : daftarDb();
		for (const nama of daftarNama) {
			const sumber = opsi.dirData ? resolve(dirData, `${nama}.db`) : jalurDb(nama);
			if (!existsSync(sumber)) continue;
			const hasil = salinDb(nama, resolve(kerja, `data/${nama}.db`), sumber);
			if (mode === "memori" && nama === "agent") {
				buangArsip(hasil.jalur);
				ringkasDb.agent = ringkasTabelMemori(hasil.jalur);
			} else ringkasDb[nama] = hasil.baris;
			entri.push({
				nama: `data/${nama}.db`,
				data: readFileSync(hasil.jalur)
			});
		}
		if (mode === "memori") {
			const salinanAgent = resolve(kerja, "data/agent.db");
			if (existsSync(salinanAgent)) entri.push({
				nama: NAMA_BERKAS_RINGKASAN,
				data: Buffer.from(susunRingkasanMemori(salinanAgent), "utf8")
			});
		}
		if (entri.length === 0) throw new PaketError("tidak_ada_data", "Tidak ada database untuk dibackup.");
		{
			const penanda = resolve(dirData ?? akarData(), "sheets.json");
			if (existsSync(penanda)) entri.push({
				nama: "data/sheets.json",
				data: readFileSync(penanda)
			});
		}
		let sidikData;
		try {
			sidikData = hitungSidik({ dirData: resolve(kerja, "data") });
		} catch {
			sidikData = void 0;
		}
		if (mode === "lengkap") for (const b of daftarBerkas(dirAuth, "auth_state/")) entri.push({
			nama: b.nama,
			data: readFileSync(b.sumber)
		});
		if (media) {
			for (const b of daftarBerkas(resolve(dirMedia, "masuk"), "data/masuk/")) entri.push({
				nama: b.nama,
				data: readFileSync(b.sumber)
			});
			for (const b of daftarBerkas(resolve(dirMedia, "ekspor"), "data/ekspor/")) entri.push({
				nama: b.nama,
				data: readFileSync(b.sumber)
			});
		}
		const manifest = {
			versi_paket: 1,
			dibuat: (/* @__PURE__ */ new Date()).toISOString(),
			mode,
			dengan_auth: mode === "lengkap",
			dengan_media: media,
			app: {
				nama: "agent-flue",
				versi: "0.1.0"
			},
			skema: {
				agent: 0,
				pembukuan: 6
			},
			berkas: entri.map((e) => ({
				nama: e.nama,
				ukuran: e.data.length,
				sha256: sha256$1(e.data)
			})),
			ringkas_db: ringkasDb,
			...sidikData ? { sidik_data: sidikData } : {},
			catatan: [
				"tanpa .env",
				...media ? [] : ["tanpa data/masuk", "tanpa data/ekspor"],
				...mode === "lengkap" ? [] : ["tanpa auth_state"],
				...mode === "memori" ? [
					"hanya memori agent",
					"tanpa arsip chat",
					"tanpa pembukuan (ada di Sheets)"
				] : []
			].join(", ")
		};
		const manifestData = Buffer.from(JSON.stringify(manifest, null, 2), "utf8");
		entri.unshift({
			nama: "manifest.json",
			data: manifestData
		});
		if (entri.length > 500) throw new PaketError("terlalu_banyak_berkas", `Paket berisi ${entri.length} berkas, batas 500. Matikan media atau kurangi isi data/masuk dan data/ekspor.`);
		let jalur;
		if (mode === "folder") {
			jalur = jalurUnik(resolve(dirTujuan, dasar));
			rmSync(jalur, {
				recursive: true,
				force: true
			});
			mkdirSync(jalur, { recursive: true });
			for (const e of entri) {
				const target = resolve(jalur, e.nama.replace(/^data\//, ""));
				mkdirSync(dirname(target), { recursive: true });
				writeFileSync(target, e.data);
			}
		} else {
			if (mode === "lengkap" && !process.env.BACKUP_PASSPHRASE?.trim()) throw new PaketError("butuh_passphrase", "Mode lengkap memuat kredensial WhatsApp dan wajib BACKUP_PASSPHRASE. Paket dibatalkan.");
			jalur = jalurUnik(resolve(dirTujuan, `${dasar}${AKHIRAN_PAKET}`));
			writeFileSync(jalur, enkripsi(buatZip(entri)));
		}
		const cek = mode === "folder" ? verifikasiFolder(jalur) : verifikasiPaket(jalur);
		if (!cek.ok) {
			rmSync(jalur, {
				recursive: true,
				force: true
			});
			throw new PaketError("verifikasi_gagal", cek.alasan ?? "Paket gagal verifikasi.");
		}
		return {
			ok: true,
			mode,
			jalur,
			ukuran: mode === "folder" ? 0 : statSync(jalur).size,
			sha256: mode === "folder" ? "" : sha256$1(readFileSync(jalur)),
			terverifikasi: true,
			manifest
		};
	} finally {
		rmSync(kerja, {
			recursive: true,
			force: true
		});
	}
}
function bacaManifest(jalur, frasa) {
	try {
		const mentah = readFileSync(jalur);
		const m = bacaZip(apakahTerenkripsi(mentah) ? dekripsi(mentah, frasa) : mentah).find((e) => e.nama === "manifest.json");
		return m ? JSON.parse(m.data.toString("utf8")) : void 0;
	} catch {
		return;
	}
}
function verifikasiPaket(jalur, frasa) {
	try {
		const mentah = readFileSync(jalur);
		return periksaEntri(bacaZip(apakahTerenkripsi(mentah) ? dekripsi(mentah, frasa) : mentah));
	} catch (error) {
		return {
			ok: false,
			alasan: error instanceof Error ? error.message : String(error)
		};
	}
}
function verifikasiFolder(jalur) {
	try {
		const manifestData = readFileSync(resolve(jalur, "manifest.json"));
		const entri = [{
			nama: "manifest.json",
			data: manifestData
		}];
		const manifest = JSON.parse(manifestData.toString("utf8"));
		for (const b of manifest.berkas) entri.push({
			nama: b.nama,
			data: readFileSync(resolve(jalur, b.nama.replace(/^data\//, "")))
		});
		return periksaEntri(entri);
	} catch (error) {
		return {
			ok: false,
			alasan: error instanceof Error ? error.message : String(error)
		};
	}
}
function periksaEntri(entri) {
	const m = entri.find((e) => e.nama === "manifest.json");
	if (!m) return {
		ok: false,
		alasan: "manifest.json tidak ada di paket."
	};
	let manifest;
	try {
		manifest = JSON.parse(m.data.toString("utf8"));
	} catch {
		return {
			ok: false,
			alasan: "manifest.json bukan JSON yang sah."
		};
	}
	if (manifest.versi_paket !== 1) return {
		ok: false,
		alasan: `versi_paket ${manifest.versi_paket} tidak dikenal.`
	};
	const peta = new Map(entri.map((e) => [e.nama, e.data]));
	const tercatat = new Set(manifest.berkas.map((b) => b.nama));
	for (const e of entri) {
		if (e.nama === "manifest.json") continue;
		if (!tercatat.has(e.nama)) return {
			ok: false,
			alasan: `Entri ${e.nama} tidak tercatat di manifest.`
		};
	}
	for (const b of manifest.berkas) {
		const data = peta.get(b.nama);
		if (!data) return {
			ok: false,
			alasan: `Berkas ${b.nama} tidak ada di paket.`
		};
		if (data.length !== b.ukuran) return {
			ok: false,
			alasan: `Ukuran ${b.nama} tidak cocok (${data.length} vs ${b.ukuran}).`
		};
		if (sha256$1(data) !== b.sha256) return {
			ok: false,
			alasan: `sha256 ${b.nama} tidak cocok.`
		};
	}
	for (const b of manifest.berkas) {
		if (!b.nama.endsWith(".db")) continue;
		const sementara = resolve(tmpdir(), `abk-cek-${process.pid}-${Math.random().toString(36).slice(2)}.db`);
		try {
			writeFileSync(sementara, peta.get(b.nama));
			const db = new DatabaseSync(sementara, { readOnly: true });
			try {
				const teks = db.prepare("PRAGMA quick_check").all().map((r) => String(r.quick_check ?? "")).join("; ");
				if (teks && teks !== "ok") return {
					ok: false,
					alasan: `quick_check ${b.nama}: ${teks}`
				};
			} finally {
				db.close();
			}
		} catch (error) {
			return {
				ok: false,
				alasan: `Gagal membuka ${b.nama}: ${error instanceof Error ? error.message : error}`
			};
		} finally {
			for (const akhiran of [
				"",
				"-wal",
				"-shm"
			]) rmSync(sementara + akhiran, { force: true });
		}
	}
	return {
		ok: true,
		manifest,
		entri
	};
}
var POLA_PAKET = /^backup-(memori|ringkas|lengkap|folder)-(\d{8}-\d{6})(-\d+)?(\.abk|\.rusak)?$/;
function daftarPaket(dir = akarBackup()) {
	if (!existsSync(dir)) return [];
	const hasil = [];
	for (const nama of readdirSync(dir)) {
		if (nama.startsWith(".tmp-")) continue;
		const cocok = POLA_PAKET.exec(nama);
		if (!cocok) continue;
		let ukuran = 0;
		try {
			const info = statSync(resolve(dir, nama));
			ukuran = info.isDirectory() ? 0 : info.size;
		} catch {
			continue;
		}
		hasil.push({
			jalur: resolve(dir, nama),
			nama,
			mode: cocok[1],
			ukuran,
			waktu: cocok[2],
			rusak: nama.endsWith(".rusak")
		});
	}
	return hasil.sort((a, b) => a.waktu < b.waktu ? 1 : -1);
}
function rawatPaket(opsi) {
	const dir = opsi.dir ?? akarBackup();
	const batas = opsi.retensi ?? {
		memori: 8,
		ringkas: 24,
		lengkap: 4,
		folder: 3
	};
	const lindungi = new Set(opsi.janganHapus ?? []);
	const dihapus = [];
	for (const mode of [
		"memori",
		"ringkas",
		"lengkap",
		"folder"
	]) {
		const daftar = daftarPaket(dir).filter((p) => p.mode === mode && !p.rusak);
		for (const p of daftar.slice(batas[mode] ?? 0)) {
			if (opsi.terbaru && resolve(opsi.terbaru) === p.jalur) continue;
			if (lindungi.has(p.nama)) continue;
			try {
				rmSync(p.jalur, {
					recursive: true,
					force: true
				});
				dihapus.push(p.nama);
			} catch {}
		}
	}
	const batasUmur = Date.now() - 36e5;
	for (const nama of readdirSync(dir)) {
		if (!nama.startsWith(".tmp-")) continue;
		const jalur = resolve(dir, nama);
		try {
			if (statSync(jalur).mtimeMs > batasUmur) continue;
			rmSync(jalur, {
				recursive: true,
				force: true
			});
			dihapus.push(nama);
		} catch {}
	}
	return { dihapus };
}
// src/backup/pulihkan.ts
var MASA_KODE_MS$2 = 6e5;
var PulihError = class extends Error {
	kode;
	constructor(kode, pesan) {
		super(pesan);
		this.name = "PulihError";
		this.kode = kode;
	}
};
function jalurCtl() {
	return resolve(akarData(), "ctl");
}
function jalurKonfirmasi() {
	return resolve(jalurCtl(), "konfirmasi.json");
}
function jalurRestore() {
	return resolve(akarData(), "restore");
}
function sha256(data) {
	return createHash("sha256").update(data).digest("hex");
}
function namaEntriAman(nama) {
	if (!nama || nama.includes("\0")) return void 0;
	const bersih = nama.replace(/\\/g, "/");
	if (bersih.startsWith("/")) return void 0;
	if (/^[A-Za-z]:/.test(bersih)) return void 0;
	const bagian = bersih.split("/").filter((b) => b.length > 0);
	if (bagian.length === 0) return void 0;
	if (bagian.some((b) => b === ".." || b === ".")) return void 0;
	return bagian.join("/");
}
function diDalam$2(akar, jalur) {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}
function bacaEntriPaket(berkas) {
	const mentah = readFileSync(berkas);
	return bacaZip(apakahTerenkripsi(mentah) ? dekripsi(mentah) : mentah);
}
function rencanaPulihkan(berkas, jid) {
	const jalur = resolve(process.cwd(), berkas);
	if (!existsSync(jalur)) throw new PulihError("berkas_tidak_ada", "Paket backup tidak ditemukan.");
	const cek = verifikasiPaket(jalur);
	if (!cek.ok || !cek.manifest) throw new PulihError("paket_rusak", cek.alasan ?? "Paket gagal verifikasi.");
	const manifest = cek.manifest;
	if (manifest.versi_paket !== 1) throw new PulihError("versi_paket", `Versi paket ${manifest.versi_paket} tidak dikenal.`);
	const skemaPaket = Number(manifest.skema?.pembukuan ?? 0);
	if (skemaPaket > 6) throw new PulihError("skema_masa_depan", `Paket dibuat aplikasi versi lebih baru (skema ${skemaPaket} > 6). Perbarui aplikasi dulu.`);
	const sekarang = ringkasSekarang();
	const pratinjau = Object.entries(manifest.ringkas_db).map(([nama, isi]) => ({
		nama,
		backup: isi,
		sekarang: sekarang[nama] ?? {}
	}));
	const sidik = sha256(readFileSync(jalur));
	const kode = String(randomInt(0, 1e6)).padStart(6, "0");
	const kedaluwarsa = new Date(Date.now() + MASA_KODE_MS$2).toISOString();
	mkdirSync(jalurCtl(), { recursive: true });
	writeFileSync(jalurKonfirmasi(), JSON.stringify({
		kode,
		jid,
		paket: jalur,
		sidik,
		kedaluwarsa
	}, null, 2), "utf8");
	return {
		ok: true,
		kode,
		kedaluwarsa,
		manifest,
		pratinjau
	};
}
function namaStaging(nama) {
	const bersih = namaEntriAman(nama);
	if (!bersih) return void 0;
	if (bersih === "manifest.json") return void 0;
	if (bersih.startsWith("data/")) return bersih.slice(5);
	return bersih;
}
function terapkanPulihkan(kode, jid) {
	const konfirmasi = jalurKonfirmasi();
	if (!existsSync(konfirmasi)) throw new PulihError("tidak_ada_rencana", "Belum ada rencana pemulihan.");
	const rencana = JSON.parse(readFileSync(konfirmasi, "utf8"));
	if (Date.parse(rencana.kedaluwarsa) < Date.now()) {
		rmSync(konfirmasi, { force: true });
		throw new PulihError("kode_kedaluwarsa", "Kode pemulihan sudah kedaluwarsa. Minta rencana baru.");
	}
	if (rencana.jid !== jid) throw new PulihError("jid_tidak_cocok", "Rencana ini milik nomor lain.");
	if (String(kode).trim() !== rencana.kode) throw new PulihError("kode_salah", "Kode pemulihan tidak cocok.");
	if (!existsSync(rencana.paket)) throw new PulihError("berkas_tidak_ada", "Paket backup sudah tidak ada.");
	if (sha256(readFileSync(rencana.paket)) !== rencana.sidik) throw new PulihError("paket_berubah", "Berkas paket berubah sejak rencana dibuat.");
	rmSync(konfirmasi, { force: true });
	const entri = bacaEntriPaket(rencana.paket);
	const manifestEntri = entri.find((e) => e.nama === "manifest.json");
	if (!manifestEntri) throw new PulihError("paket_rusak", "manifest.json hilang.");
	const manifest = JSON.parse(manifestEntri.data.toString("utf8"));
	const stamp = stempel();
	const dir = resolve(jalurRestore(), stamp);
	if (!diDalam$2(jalurRestore(), dir)) throw new PulihError("path_tidak_aman", "Folder staging di luar data/restore.");
	rmSync(dir, {
		recursive: true,
		force: true
	});
	mkdirSync(dir, { recursive: true });
	try {
		for (const e of entri) {
			if (e.nama === "manifest.json") continue;
			const aman = namaStaging(e.nama);
			if (!aman) throw new PulihError("entri_tidak_aman", `Nama entri ditolak: ${e.nama}`);
			const target = resolve(dir, aman);
			if (!diDalam$2(dir, target)) throw new PulihError("entri_tidak_aman", `Entri keluar staging: ${e.nama}`);
			mkdirSync(dirname(target), { recursive: true });
			writeFileSync(target, e.data);
		}
		writeFileSync(resolve(dir, "rencana.json"), JSON.stringify({
			stamp,
			dibuat: (/* @__PURE__ */ new Date()).toISOString(),
			dengan_auth: manifest.dengan_auth,
			mode: manifest.mode,
			berkas: manifest.berkas.map((b) => b.nama)
		}, null, 2), "utf8");
		mkdirSync(jalurRestore(), { recursive: true });
		writeFileSync(resolve(jalurRestore(), "rencana.json"), JSON.stringify({
			stamp,
			mode: manifest.mode,
			dengan_auth: manifest.dengan_auth
		}, null, 2), "utf8");
	} catch (error) {
		rmSync(resolve(jalurRestore(), "rencana.json"), { force: true });
		rmSync(dir, {
			recursive: true,
			force: true
		});
		throw error;
	}
	return {
		ok: true,
		stamp,
		direktori: `data/restore/${stamp}`
	};
}
// src/backup/kirim-wa.ts
var POLA_PAKET_TERKIRIM = /^backup-(memori|ringkas)-\d{8}-\d{6}(-\d+)?\.abk$/;
function diDalam$1(akar, jalur) {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}
function passphraseAda() {
	return Boolean(process.env.BACKUP_PASSPHRASE?.trim());
}
function siapKirimBackupWa() {
	return Boolean(jidDev() && passphraseAda());
}
function periksaPaketBackup(jalur) {
	const nama = basename(jalur);
	if (!POLA_PAKET_TERKIRIM.test(nama)) return {
		ok: false,
		alasan: "Hanya paket mode memori/ringkas yang boleh dikirim ke WhatsApp."
	};
	const akar = resolve(process.cwd(), "data", "backup");
	const mutlak = resolve(process.cwd(), jalur);
	if (!diDalam$1(akar, mutlak)) return {
		ok: false,
		alasan: "Paket backup harus berada di data/backup/."
	};
	if (!existsSync(mutlak)) return {
		ok: false,
		alasan: "Paket backup tidak ditemukan."
	};
	const info = statSync(mutlak);
	if (!info.isFile()) return {
		ok: false,
		alasan: "Paket backup bukan berkas biasa."
	};
	if (info.size <= 0) return {
		ok: false,
		alasan: "Paket backup kosong."
	};
	if (info.size > 20971520) return {
		ok: false,
		alasan: `Paket ${ukuranTeks(info.size)} melebihi batas ${ukuranTeks(BATAS_DOKUMEN)} untuk WhatsApp.`
	};
	if (!diDalam$1(akar, realpathSync(mutlak))) return {
		ok: false,
		alasan: "Paket backup menunjuk ke luar data/backup/."
	};
	return {
		ok: true,
		nama,
		ukuran: info.size
	};
}
function antrePaketBackupWa(jalur, teks) {
	if (!passphraseAda()) return {
		ok: false,
		alasan: "BACKUP_PASSPHRASE belum diisi, jadi paket tidak bisa dibuka kalau server hilang. Isi dulu, lalu paket berikutnya bisa dikirim."
	};
	const tujuan = jidDev();
	if (!tujuan) return {
		ok: false,
		alasan: "WA_DEV_NUMBER kosong; tidak ada tujuan kirim."
	};
	const cek = periksaPaketBackup(jalur);
	if (!cek.ok) return cek;
	masukkanOutboxBerkas({
		tujuan,
		berkas: jalur,
		mime: "application/octet-stream",
		nama: cek.nama,
		teks,
		jenis: "backup"
	});
	return {
		ok: true,
		nama: cek.nama,
		ukuran: cek.ukuran
	};
}
function kabarBackup(namaJob, teks) {
	if (!jidDev()) {
		console.warn("[backup] WA_DEV_NUMBER kosong; kabar backup tidak dikirim");
		return;
	}
	antreKirim(jidDev(), `[BACKUP] ${namaJob}\n${teks}`);
}
// src/backup/tujuan.ts
function daftarTujuan() {
	const mentah = process.env.BACKUP_TUJUAN?.trim();
	if (!mentah) return ["lokal"];
	return mentah.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}
function backupAktif() {
	return /^(1|true|ya)$/i.test(process.env.BACKUP_ENABLED?.trim() ?? "");
}
// src/backup/kirim-berkala.ts
var BATAS_BASI_MS = 216e5;
var MAKS_PERCOBAAN = 3;
function jamKirimBackup() {
	const teks = process.env.BACKUP_KIRIM_JAM?.trim();
	if (!teks) return 24;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 1 || n > 24) {
		console.warn(`[backup] BACKUP_KIRIM_JAM tidak sah (${teks}); memakai 24.`);
		return 24;
	}
	return n;
}
function jatuhTempoKirim(sekarangMs, catatan, jamKirim = jamKirimBackup()) {
	if (jamKirim <= 1) return true;
	return jatuhTempoHari(sekarangMs, catatan, jamKirim / 24);
}
function jatuhTempoHari(sekarangMs, catatan, hari) {
	if (!Number.isFinite(hari) || hari <= 0) return true;
	let terakhir = 0;
	for (const baris of catatan) {
		if (baris.status !== "terkirim") continue;
		const waktu = Date.parse(baris.terakhir);
		if (Number.isFinite(waktu) && waktu > terakhir) terakhir = waktu;
	}
	if (!terakhir) return true;
	const batas = hari * 24 * 36e5 - 6e4;
	return sekarangMs - terakhir >= batas;
}
function jalurCatatanKirim(dirTujuan) {
	return resolve(dirTujuan ?? akarBackup(), ".terkirim-sidik.json");
}
function bacaCatatanKirim(dirTujuan) {
	try {
		const isi = JSON.parse(readFileSync(jalurCatatanKirim(dirTujuan), "utf8"));
		if (typeof isi.sidik === "string" && typeof isi.berkas === "string") return {
			berkas: isi.berkas,
			sidik: isi.sidik,
			waktu: String(isi.waktu ?? "")
		};
	} catch {}
}
function catatKirimSukses(jalurBerkas, dirTujuan) {
	const manifest = bacaManifest(jalurBerkas);
	if (!manifest?.sidik_data) return;
	const jalur = jalurCatatanKirim(dirTujuan);
	const sementara = `${jalur}.tmp`;
	try {
		const isi = {
			berkas: basename(jalurBerkas),
			sidik: manifest.sidik_data,
			waktu: (/* @__PURE__ */ new Date()).toISOString()
		};
		writeFileSync(sementara, JSON.stringify(isi, null, 2), "utf8");
		renameSync(sementara, jalur);
	} catch (error) {
		console.warn("[backup] gagal menulis catatan sidik terkirim:", error instanceof Error ? error.message : String(error));
	}
}
function labelPerbandingan(jalurBerkas, umurJam) {
	const manifest = bacaManifest(jalurBerkas);
	if (!manifest) {
		console.warn(`[backup] manifest ${basename(jalurBerkas)} tidak terbaca; kirim tanpa label.`);
		return;
	}
	if (!manifest.sidik_data) return `Paket lama tanpa sidik; umur paket ${umurJam === null || umurJam === void 0 ? "?" : String(Math.max(0, Math.round(umurJam)))} jam.`;
	try {
		if (manifest.sidik_data === hitungSidik()) return "Isi paket sama dengan data usaha di server saat ini.";
	} catch {}
	return "Paket lebih lama dari server: ada perubahan data usaha setelah paket ini dibuat.";
}
function umurJamPaket(p, sekarangMs) {
	const m = /^backup-(?:memori|ringkas|lengkap|folder)-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(p.nama);
	if (!m) return null;
	const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
	return Number.isFinite(ms) ? (sekarangMs - ms) / 36e5 : null;
}
function pilihKandidat(paket, catatan) {
	return paket.filter((p) => {
		const baris = catatan.get(p.nama);
		if (!baris) return true;
		if (baris.status === "gagal" && baris.percobaan < MAKS_PERCOBAAN) return true;
		return false;
	});
}
function bersihkanAntreBasi(sekarangMs, catatan) {
	let diberitahu = 0;
	for (const baris of catatan) {
		if (baris.status !== "antre") continue;
		if (sekarangMs - Date.parse(baris.terakhir) < BATAS_BASI_MS) continue;
		if (outboxMenungguBerkas(baris.nama)) continue;
		const percobaan = baris.percobaan + 1;
		catatBackup(baris.nama, "gagal", percobaan);
		if (percobaan >= MAKS_PERCOBAAN) {
			antreKeDev(`[BACKUP] Paket ${baris.nama} gagal terkirim ${percobaan}x dan dihentikan. Paketnya tetap ada di data/backup/ di server; minta \`daftar_backup\` untuk melihat.`);
			diberitahu += 1;
		}
	}
	return diberitahu;
}
function kirimBerkala(opsi = {}) {
	if (!backupAktif()) return {
		dikirim: false,
		alasan: "backup_mati"
	};
	if (!passphraseAda()) return {
		dikirim: false,
		alasan: "tanpa_passphrase"
	};
	if (!siapKirimBackupWa()) return {
		dikirim: false,
		alasan: "tanpa_tujuan"
	};
	const sekarangMs = (opsi.sekarang ?? /* @__PURE__ */ new Date()).getTime();
	const layak = daftarPaket(opsi.dirTujuan).filter((p) => (p.mode === "memori" || p.mode === "ringkas") && !p.rusak);
	if (layak.length === 0) return {
		dikirim: false,
		alasan: "tidak_ada_paket"
	};
	const catatan = new Map(daftarBackupTercatat().map((b) => [b.nama, b]));
	bersihkanAntreBasi(sekarangMs, [...catatan.values()]);
	if (!jatuhTempoKirim(sekarangMs, [...catatan.values()])) return {
		dikirim: false,
		alasan: "bukan_jadwal_kirim"
	};
	let kandidat;
	let dasar = 0;
	if (jumlahBackupTercatat() === 0) {
		const [terbaru, ...lama] = layak;
		for (const p of lama) {
			catatBackup(p.nama, "dasar");
			dasar += 1;
		}
		kandidat = [terbaru];
	} else kandidat = pilihKandidat(layak, catatan);
	if (kandidat.length === 0) return {
		dikirim: false,
		alasan: "tidak_ada_baru"
	};
	const paket = kandidat[0];
	if (paket.ukuran > 20971520) {
		catatBackup(paket.nama, "terlalu_besar");
		antreKeDev(`[BACKUP] Paket ${paket.nama} (${ukuranTeks(paket.ukuran)}) melebihi batas ${ukuranTeks(BATAS_DOKUMEN)} WhatsApp, jadi tidak dikirim. Unduh manual lewat File Manager panel.`);
		return {
			dikirim: false,
			alasan: "terlalu_besar",
			nama: paket.nama
		};
	}
	const catatanKirim = bacaCatatanKirim(opsi.dirTujuan);
	if (catatanKirim) {
		const manifest = bacaManifest(paket.jalur);
		if (manifest?.sidik_data && manifest.sidik_data === catatanKirim.sidik) {
			catatBackup(paket.nama, "dasar");
			console.log(`[backup] ${paket.nama} dilewati: isi sama dengan kiriman sukses terakhir (${catatanKirim.berkas}).`);
			return {
				dikirim: false,
				alasan: "sidik_sama_terkirim",
				nama: paket.nama
			};
		}
	}
	catatBackup(paket.nama, "antre");
	const label = labelPerbandingan(paket.jalur, umurJamPaket(paket, sekarangMs));
	const hasil = antrePaketBackupWa(paket.jalur, `Backup otomatis (${ukuranTeks(paket.ukuran)}). Simpan berkas ini di luar server. Dibuka dengan BACKUP_PASSPHRASE yang Anda isi di .env.` + (label ? `\n${label}` : ""));
	if (!hasil.ok) {
		catatBackup(paket.nama, "gagal", (catatan.get(paket.nama)?.percobaan ?? 0) + 1);
		antreKeDev(`[BACKUP] Paket ${paket.nama} tidak bisa masuk antrean WhatsApp: ${hasil.alasan}`);
		return {
			dikirim: false,
			alasan: hasil.alasan,
			nama: paket.nama
		};
	}
	return {
		dikirim: true,
		nama: basename(paket.jalur),
		ukuran: paket.ukuran,
		dasar
	};
}
function namaPaketDariJalur(berkas) {
	if (!berkas) return void 0;
	return basename(berkas);
}
// src/backup/jadwal.ts
var SISA_DISK_MINIMUM = 524288e3;
konfigurasiJobBackup();
var JOB_MANUAL = {
	"backup-harian": {
		nama: "backup-harian",
		jam: 2,
		menit: 0,
		mode: "ringkas"
	},
	"backup-mingguan": {
		nama: "backup-mingguan",
		jam: 2,
		menit: 30,
		hariMinggu: 7,
		mode: "lengkap"
	},
	"backup-bulanan": {
		nama: "backup-bulanan",
		jam: 3,
		menit: 0,
		tanggal: 1,
		mode: "lengkap"
	}
};
function cariJob(nama) {
	const terjadwal = konfigurasiJobBackup().find((j) => j.nama === nama);
	if (terjadwal) return terjadwal;
	if (nama === "backup-harian" || nama === "backup-mingguan" || nama === "backup-bulanan") return {
		...JOB_MANUAL[nama],
		retensi: {
			memori: simpanMemoriBackup(),
			ringkas: simpanRingkasBackup(),
			lengkap: 4,
			folder: 3
		}
	};
}
function simpanRingkasBackup() {
	const teks = process.env.BACKUP_SIMPAN_RINGKAS?.trim();
	if (!teks) return 24;
	const n = Number(teks);
	if (!Number.isInteger(n)) return 24;
	return Math.max(3, Math.min(72, n));
}
function simpanMemoriBackup() {
	const teks = process.env.BACKUP_SIMPAN_MEMORI?.trim();
	if (!teks) return 8;
	const n = Number(teks);
	if (!Number.isInteger(n)) return 8;
	return Math.max(2, Math.min(30, n));
}
function setiapHariMemori() {
	const teks = process.env.BACKUP_MEMORI_HARI?.trim();
	if (!teks) return 2;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 1 || n > 30) return 2;
	return n;
}
function konfigurasiJobBackup() {
	const retensi = {
		memori: simpanMemoriBackup(),
		ringkas: simpanRingkasBackup(),
		lengkap: 4,
		folder: 3
	};
	return [
		{
			nama: "backup-memori",
			jam: 0,
			menit: 0,
			setiapJam: 1,
			setiapHari: setiapHariMemori(),
			mode: "memori",
			retensi
		},
		{
			nama: "rawat-backup",
			jam: 4,
			menit: 0
		},
		{
			nama: "backup-kirim",
			jam: 0,
			menit: 0,
			setiapJam: 1
		}
	];
}
function logKonfigurasiBackup() {
	const kirim = jamKirimBackup();
	const jadwalKirim = kirim === 1 ? "tiap jam" : `tiap ${kirim} jam`;
	console.log(`[backup] memori tiap ${setiapHariMemori()} hari (dicek tiap jam), simpan ${simpanMemoriBackup()}, kirim ${jadwalKirim}, hanya-jika-berubah=${hanyaJikaBerubah() ? "ya" : "tidak"}, paksa tiap ${paksaJam()} jam`);
}
function cocokJadwal(job, d) {
	if (job.setiapJam) {
		const { jam } = jamMenitWib(d);
		return jam % job.setiapJam === 0;
	}
	if (job.hariMinggu && hariMingguWib(d) !== job.hariMinggu) return false;
	if (job.tanggal && Number(tanggalWib(d).slice(8, 10)) !== job.tanggal) return false;
	return true;
}
function kunciPeriode(job, d = /* @__PURE__ */ new Date()) {
	const tanggal = tanggalWib(d);
	if (job.setiapJam) {
		const { jam } = jamMenitWib(d);
		const slot = Math.floor(jam / job.setiapJam) * job.setiapJam;
		return `${job.nama}:${tanggal}T${String(slot).padStart(2, "0")}`;
	}
	if (job.tanggal) return `${job.nama}:${tanggal.slice(0, 7)}`;
	if (job.hariMinggu) return `${job.nama}:${tanggal}-${job.hariMinggu}`;
	return `${job.nama}:${tanggal}`;
}
function sisaDisk() {
	try {
		const info = statfsSync(process.cwd());
		return Number(info.bavail) * Number(info.bsize);
	} catch {
		return Number.POSITIVE_INFINITY;
	}
}
function paketBelumTerkirim() {
	try {
		return daftarBackupTercatat().filter((b) => b.status === "antre" || b.status === "gagal").map((b) => b.nama);
	} catch (error) {
		console.warn("[backup] daftar kiriman tidak terbaca, retensi jalan tanpa perlindungan:", error instanceof Error ? error.message : String(error));
		return [];
	}
}
function terakhirMemoriMs(dirTujuan) {
	let terbaru = 0;
	for (const p of daftarPaket(dirTujuan)) {
		if (p.mode !== "memori" || p.rusak) continue;
		const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(p.waktu);
		if (!m) continue;
		const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
		if (Number.isFinite(ms) && ms > terbaru) terbaru = ms;
	}
	return terbaru || null;
}
async function jalankanJobBackup(nama, opsi = {}) {
	if (!backupAktif()) return {
		nama,
		dijalankan: false,
		alasan: "backup_mati"
	};
	const job = cariJob(nama);
	if (!job) return {
		nama,
		dijalankan: false,
		alasan: "job_tidak_ada"
	};
	if (nama === "rawat-backup") return {
		nama,
		dijalankan: true,
		dihapus: rawatPaket({
			dir: opsi.dirTujuan,
			janganHapus: paketBelumTerkirim()
		}).dihapus
	};
	if (nama === "backup-kirim") {
		const hasil = kirimBerkala({
			sekarang: opsi.sekarang,
			dirTujuan: opsi.dirTujuan
		});
		return {
			nama,
			dijalankan: hasil.dikirim,
			alasan: hasil.dikirim ? void 0 : hasil.alasan
		};
	}
	const modeJob = job.mode ?? "ringkas";
	if ((nama === "backup-memori" || nama === "backup-harian") && modeJob !== "folder" && hanyaJikaBerubah()) {
		const lama = bacaSidik(opsi.dirTujuan);
		if (lama) {
			const umurJam = (Date.now() - Date.parse(lama.waktu)) / 36e5;
			if (lama.sidik === hitungSidik({ dirData: opsi.dirData }) && Number.isFinite(umurJam) && umurJam < paksaJam()) return {
				nama,
				dijalankan: false,
				alasan: "tidak_ada_perubahan"
			};
		}
	}
	if (nama === "backup-memori") {
		const terakhir = terakhirMemoriMs(opsi.dirTujuan);
		const jarak = setiapHariMemori() * 24 * 36e5 - 6e4;
		if (terakhir && (opsi.sekarang ?? /* @__PURE__ */ new Date()).getTime() - terakhir < jarak) return {
			nama,
			dijalankan: false,
			alasan: "belum_jatuh_tempo"
		};
	}
	const sisa = sisaDisk();
	if (sisa < 524288e3) {
		antreKeDev(`[BACKUP] ${nama} dibatalkan: sisa disk ${Math.round(sisa / 1024 / 1024)} MB < ${Math.round(SISA_DISK_MINIMUM / 1024 / 1024)} MB.`);
		return {
			nama,
			dijalankan: false,
			alasan: "disk_penuh"
		};
	}
	const paket = buatPaket({
		mode: job.mode ?? "ringkas",
		dirTujuan: opsi.dirTujuan,
		dirData: opsi.dirData,
		dirAuth: opsi.dirAuth
	});
	if (paket.terverifikasi && paket.mode !== "folder") {
		const ukuranMb = ukuranTeks(paket.ukuran);
		const nama = basename(paket.jalur);
		for (const namaTujuan of daftarTujuan()) {
			if (namaTujuan === "lokal") continue;
			antreKeDev(`[BACKUP] BACKUP_TUJUAN memuat "${namaTujuan}", tetapi tujuan itu tidak tersedia lagi. Paket tetap tersimpan lokal di data/backup/.`);
		}
		kabarBackup(nama, `${job.nama} selesai: ${ukuranMb}, terverifikasi.\nTersimpan di data/backup/ pada server.`);
	}
	if ((nama === "backup-memori" || nama === "backup-harian") && paket.terverifikasi && modeJob !== "folder") tulisSidik({
		sidik: hitungSidik({ dirData: opsi.dirData }),
		waktu: (/* @__PURE__ */ new Date()).toISOString()
	}, opsi.dirTujuan);
	return {
		nama,
		dijalankan: true,
		paket,
		dihapus: rawatPaket({
			dir: opsi.dirTujuan,
			retensi: job.retensi,
			terbaru: paket.jalur,
			janganHapus: paketBelumTerkirim()
		}).dihapus
	};
}
async function periksaJadwalBackup(d, opsi) {
	if (!backupAktif()) return;
	const menit = jamMenitWib(d).jam * 60 + jamMenitWib(d).menit;
	for (const job of konfigurasiJobBackup()) {
		if (!cocokJadwal(job, d)) continue;
		const kunci = kunciPeriode(job, d);
		if (opsi.sudahJalan(kunci)) continue;
		let boleh;
		if (job.setiapJam) {
			const { jam, menit } = jamMenitWib(d);
			const menitSejakSlot = (jam - Math.floor(jam / job.setiapJam) * job.setiapJam) * 60 + menit;
			boleh = opsi.awal ? true : menitSejakSlot <= 5;
		} else {
			const target = job.jam * 60 + job.menit;
			boleh = opsi.awal ? menit >= target : menit >= target && menit <= target + 5;
		}
		if (!boleh) continue;
		try {
			const hasil = await jalankanJobBackup(job.nama, {
				dirTujuan: opsi.dirTujuan,
				dirData: opsi.dirData,
				dirAuth: opsi.dirAuth,
				sekarang: d
			});
			opsi.tandai(kunci);
			if (hasil.paket?.terverifikasi) console.log(`[backup] ${job.nama} ok: ${basename(hasil.paket.jalur)} (${Math.round(hasil.paket.ukuran / 1024)} KB)`);
			else if (hasil.alasan) console.log(`[backup] ${job.nama} dilewati: ${hasil.alasan}`);
		} catch (error) {
			console.error(`[backup] ${job.nama} gagal:`, error);
			opsi.tandai(kunci);
			antreKeDev(`[BACKUP] ${job.nama} gagal\nPesan: ${error instanceof Error ? error.message : String(error)}`);
		}
	}
}
// src/backup/cocokkan.ts
function statistik(db, nama, tabel) {
	const hasil = {
		db: nama,
		tabel,
		jumlah: 0,
		max_id: null,
		max_tanggal: null
	};
	try {
		const b = db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get();
		hasil.jumlah = Number(b?.n ?? 0);
	} catch {
		hasil.jumlah = -1;
		return hasil;
	}
	try {
		hasil.max_id = db.prepare(`SELECT MAX(id) AS m FROM ${tabel}`).get()?.m ?? null;
	} catch {}
	try {
		hasil.max_tanggal = db.prepare(`SELECT MAX(tanggal) AS m FROM ${tabel}`).get()?.m ?? null;
	} catch {}
	return hasil;
}
function statistikDb(db, nama) {
	return TABEL_SIDIK[nama].map((t) => statistik(db, nama, t));
}
function statistikLive(nama) {
	const jalur = jalurDb(nama);
	try {
		const db = new DatabaseSync(jalur, { readOnly: true });
		try {
			return statistikDb(db, nama);
		} finally {
			db.close();
		}
	} catch {
		return "tidak_ada";
	}
}
var CATATAN_LINGKUP = "Perbandingan hanya tabel data usaha, bukan seluruh server.";
function kosongkanTemp(dir) {
	rmSync(dir, {
		recursive: true,
		force: true,
		maxRetries: 5,
		retryDelay: 50
	});
}
function cocokkanPaket(berkas, opsi = {}) {
	const dir = opsi.dirTujuan ?? akarBackup();
	const cek = verifikasiPaket(resolve(dir, berkas), opsi.frasa);
	if (!cek.ok || !cek.manifest || !cek.entri) return {
		ok: false,
		kode: "paket_tidak_sah",
		alasan: cek.alasan ?? "Paket gagal diverifikasi."
	};
	const manifest = cek.manifest;
	const sidikPaket = manifest.sidik_data ?? null;
	const temp = resolve(tmpdir(), `abk-cocok-${process.pid}-${Math.random().toString(36).slice(2)}`);
	mkdirSync(temp, { recursive: true });
	const perTabel = [];
	const terakhir = [];
	const adaDb = {
		pembukuan: false,
		agent: false
	};
	try {
		for (const nama of ["pembukuan", "agent"]) {
			const entri = cek.entri.find((e) => e.nama === `data/${nama}.db`);
			const live = statistikLive(nama);
			if (!entri) {
				if (live !== "tidak_ada") for (const s of live) perTabel.push({
					db: nama,
					tabel: s.tabel,
					paket: -1,
					sekarang: s.jumlah,
					selisih: 0
				});
				continue;
			}
			adaDb[nama] = true;
			const tempDb = resolve(temp, `${nama}.db`);
			writeFileSync(tempDb, entri.data);
			const db = new DatabaseSync(tempDb, { readOnly: true });
			let statPaket;
			try {
				statPaket = statistikDb(db, nama);
			} finally {
				db.close();
			}
			const petaLive = live === "tidak_ada" ? void 0 : new Map(live.map((s) => [s.tabel, s]));
			for (const sp of statPaket) {
				const sekarang = petaLive?.get(sp.tabel)?.jumlah ?? -1;
				perTabel.push({
					db: nama,
					tabel: sp.tabel,
					paket: sp.jumlah,
					sekarang,
					selisih: sekarang < 0 || sp.jumlah < 0 ? 0 : sekarang - sp.jumlah
				});
				terakhir.push({
					db: nama,
					tabel: sp.tabel,
					paket_max: sp.max_id ?? sp.max_tanggal,
					sekarang_max: petaLive?.get(sp.tabel)?.max_id ?? petaLive?.get(sp.tabel)?.max_tanggal ?? null
				});
			}
		}
	} finally {
		kosongkanTemp(temp);
	}
	if (!adaDb.pembukuan && !adaDb.agent) return {
		ok: false,
		kode: "tanpa_db",
		alasan: "Paket tidak memuat database yang bisa dibandingkan."
	};
	const dibuat = manifest.dibuat;
	const umurJam = Number.isFinite(Date.parse(dibuat)) ? Math.round(((opsi.sekarang ?? /* @__PURE__ */ new Date()).getTime() - Date.parse(dibuat)) / 36e5 * 10) / 10 : null;
	let sidikSama = null;
	let sidikServer;
	if (sidikPaket) try {
		sidikServer = hitungSidik();
		sidikSama = sidikServer === sidikPaket;
	} catch {}
	return {
		ok: true,
		berkas,
		dibuat,
		umur_jam: umurJam,
		sidik_paket: sidikPaket,
		sidik_server: sidikServer,
		sidik_sama: sidikSama,
		per_tabel: perTabel,
		terakhir,
		catatan: sidikPaket ? CATATAN_LINGKUP : `${CATATAN_LINGKUP} Paket lama tanpa sidik; perbandingan hanya hitungan baris.`
	};
}
// src/laju.ts
var BATAS_LAJU = {
	backup: 20,
	pulihkan: 3,
	restart: 5,
	matikan: 5,
	bersihkan: 5
};
var LajuError = class extends Error {
	kode = "batas_laju";
	sisa_detik;
	constructor(pesan, sisaDetik) {
		super(pesan);
		this.name = "LajuError";
		this.sisa_detik = sisaDetik;
	}
};
function akar$3(opsi) {
	return resolve(opsi?.akar ?? process.cwd());
}
function jalurLaju(a) {
	return join(a, "data", "ctl", "laju.json");
}
function baca(a) {
	const jalur = jalurLaju(a);
	if (!existsSync(jalur)) return {};
	try {
		const isi = JSON.parse(readFileSync(jalur, "utf8"));
		return isi && typeof isi === "object" ? isi : {};
	} catch {
		return {};
	}
}
function tulis(a, isi) {
	const jalur = jalurLaju(a);
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), "utf8");
}
function catatLaju(jenis, opsi) {
	const a = akar$3(opsi);
	const batas = BATAS_LAJU[jenis];
	const sekarang = Date.now();
	const isi = baca(a);
	const segar = (isi[jenis] ?? []).filter((t) => Number.isFinite(t) && sekarang - t < 36e5);
	if (segar.length >= batas) {
		const tertua = Math.min(...segar);
		const sisa = Math.ceil((36e5 - (sekarang - tertua)) / 1e3);
		throw new LajuError(`Batas ${batas}x per jam untuk "${jenis}" tercapai. Coba lagi dalam ${Math.ceil(sisa / 60)} menit.`, sisa);
	}
	isi[jenis] = [...segar, sekarang];
	tulis(a, isi);
	return {
		dipakai: isi[jenis].length,
		batas
	};
}
function sisaLaju(opsi) {
	const isi = baca(akar$3(opsi));
	const sekarang = Date.now();
	const hasil = {};
	for (const jenis of Object.keys(BATAS_LAJU)) {
		const segar = (isi[jenis] ?? []).filter((t) => Number.isFinite(t) && sekarang - t < 36e5);
		hasil[jenis] = Math.max(0, BATAS_LAJU[jenis] - segar.length);
	}
	return hasil;
}
// src/tools/backup.ts
function bukanDev$3(jid) {
	return JSON.stringify({
		ok: false,
		kode: "tidak_berhak",
		alasan: "Hanya nomor dev yang boleh memakai tool ini."
	});
}
function galatPulih(error) {
	if (error instanceof PulihError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message
	});
	if (error instanceof Error && error.name === "LajuError") return JSON.stringify({
		ok: false,
		kode: "batas_laju",
		alasan: error.message
	});
	throw error;
}
function backupPaketTool(jid) {
	return defineTool({
		name: "backup_paket",
		description: "Buat backup memori sekarang dan kirim berkasnya ke WhatsApp Anda. Isinya agent.db TANPA riwayat chat (profil, pengingat, permintaan, nama bot) plus memori-ringkasan.txt yang bisa dibaca langsung. Pembukuan tidak ikut karena sudah ada di Google Sheets. Pakai saat dev minta backup segera atau sebelum tindakan berisiko.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev$3(jid);
			if (!backupAktif()) return JSON.stringify({
				ok: false,
				kode: "backup_mati",
				alasan: "Backup dimatikan. Nyalakan BACKUP_ENABLED dulu di .env lalu restart."
			});
			try {
				catatLaju("backup");
				const hasil = buatPaket({ mode: "memori" });
				const kirim = antrePaketBackupWa(hasil.jalur, `Backup sekarang (${ukuranTeks(hasil.ukuran)}). Simpan berkas ini di luar server/HP. Dibuka dengan BACKUP_PASSPHRASE yang Anda isi di .env.`);
				if (kirim?.ok) catatBackup(kirim.nama, "antre");
				return JSON.stringify({
					ok: true,
					berkas: `data/backup/${basename(hasil.jalur)}`,
					ukuran: hasil.ukuran,
					ukuran_teks: ukuranTeks(hasil.ukuran),
					terverifikasi: hasil.terverifikasi,
					ringkas_db: hasil.manifest.ringkas_db,
					...kirim.ok ? {
						dikirim_ke_wa: true,
						catatan: "Paket masuk antrean WhatsApp dan dikirim ke nomor dev."
					} : {
						dikirim_ke_wa: false,
						alasan_tidak_dikirim: kirim.alasan
					}
				});
			} catch (error) {
				if (error instanceof Error && error.name === "LajuError") return JSON.stringify({
					ok: false,
					kode: "batas_laju",
					alasan: error.message
				});
				return JSON.stringify({
					ok: false,
					kode: "backup_gagal",
					alasan: error instanceof Error ? error.message : String(error)
				});
			}
		}
	});
}
function cocokkanPaketTool(jid) {
	return defineTool({
		name: "cocokkan_paket",
		description: "Bandingkan isi satu paket backup (nama berkas dari daftar_backup) dengan data usaha di server SEKARANG: jumlah baris per tabel dan selisihnya, plus apakah isi paket identik dengan data saat ini. Hanya membaca, tidak mengubah apa pun. Pakai kalau dev bertanya \"paket ini masih sama dengan data sekarang atau sudah basi\".",
		input: v.object({ berkas: v.pipe(v.string(), v.minLength(1), v.maxLength(200)) }),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev$3(jid);
			const hasil = cocokkanPaket(basename(data.berkas));
			return JSON.stringify(hasil);
		}
	});
}
function waktuPaketMs(stempel) {
	const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(stempel);
	if (!m) return null;
	const ms = Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`);
	return Number.isFinite(ms) ? ms : null;
}
function daftarBackupTool(jid) {
	return defineTool({
		name: "daftar_backup",
		description: "Lihat paket backup yang ada di server: nama, mode, ukuran, waktu, plus ringkasan \"terakhir kapan dibuat\" dan mana yang belum terkirim ke WhatsApp. Pakai saat dev bertanya \"backup terakhir kapan\" atau ingin memilih paket untuk dipulihkan. Tidak membaca isi paket.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev$3(jid);
			const semua = daftarPaket();
			const daftar = semua.map((p) => ({
				nama: p.nama,
				mode: p.mode,
				ukuran: p.ukuran,
				waktu: p.waktu,
				rusak: p.rusak
			}));
			let gagal = [];
			try {
				gagal = daftarGagalPermanen(20, "backup").map((g) => ({
					nama: g.nama,
					percobaan: g.percobaan,
					alasan: g.galat_terakhir,
					waktu: g.dibuat
				}));
			} catch (error) {
				console.warn("[backup] daftar berkas gagal terbaca:", error instanceof Error ? error.message : String(error));
			}
			const ringkas = semua.filter((p) => p.mode === "memori" && !p.rusak);
			const terbaru = ringkas[0];
			const waktuTerbaru = terbaru ? waktuPaketMs(terbaru.waktu) : null;
			const umurJam = waktuTerbaru === null ? null : Math.round((Date.now() - waktuTerbaru) / 36e5 * 10) / 10;
			let belumTerkirim = [];
			try {
				belumTerkirim = daftarBackupTercatat().filter((b) => b.status === "antre" || b.status === "gagal").map((b) => b.nama).filter((nama) => semua.some((p) => p.nama === nama));
			} catch (error) {
				console.warn("[backup] status kirim tidak terbaca:", error instanceof Error ? error.message : String(error));
			}
			const paksa = paksaJam();
			const jadwal = `memori dicek tiap jam, dibuat hanya kalau sudah lewat ${setiapHariMemori()} hari sejak paket terakhir dan ada perubahan; paket dibuat ulang tiap ${paksa} jam walau tidak berubah`;
			return JSON.stringify({
				ok: true,
				jumlah: daftar.length,
				paket: daftar,
				gagal_kirim: gagal,
				ringkas: {
					terakhir_dibuat: terbaru?.nama ?? null,
					umur_jam: umurJam,
					jumlah_ringkas: ringkas.length,
					belum_terkirim: belumTerkirim,
					jadwal,
					retensi_ringkas: simpanMemoriBackup()
				}
			});
		}
	});
}
function rencanaPulihkanTool(jid) {
	return defineTool({
		name: "rencana_pulihkan",
		description: "Langkah 1 pemulihan. Periksa satu paket backup (nama berkas dari daftar_backup), tampilkan pratinjau jumlah baris backup vs sekarang, lalu beri kode 6 angka berlaku 10 menit. Belum mengubah data apa pun. Pakai hanya kalau dev jelas minta memulihkan data.",
		input: v.object({ berkas: v.pipe(v.string(), v.minLength(1), v.maxLength(200)) }),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev$3(jid);
			try {
				const nama = basename(data.berkas);
				const hasil = rencanaPulihkan(resolve("data", "backup", nama), jid);
				return JSON.stringify({
					ok: true,
					kode: hasil.kode,
					kedaluwarsa: hasil.kedaluwarsa,
					mode: hasil.manifest?.mode,
					dengan_auth: hasil.manifest?.dengan_auth,
					pratinjau: hasil.pratinjau,
					catatan: "Belum ada data yang berubah. Kode hanya dipakai sekali dan berlaku 10 menit. Data baru benar-benar ditukar saat server restart."
				});
			} catch (error) {
				return galatPulih(error);
			}
		}
	});
}
function terapkanPulihkanTool(jid) {
	return defineTool({
		name: "terapkan_pulihkan",
		description: "Langkah 2 pemulihan. Pakai kode dari rencana_pulihkan untuk menyiapkan pemulihan. Data lama belum hilang: isi paket disalin ke tempat penampungan dan baru dipakai saat server restart. Sesudah ini minta dev me-restart server.",
		input: v.object({ kode: v.pipe(v.string(), v.minLength(6), v.maxLength(6)) }),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev$3(jid);
			try {
				catatLaju("pulihkan");
				const hasil = terapkanPulihkan(data.kode, jid);
				return JSON.stringify({
					ok: true,
					disiapkan: hasil.direktori,
					catatan: "Pemulihan disiapkan. Data sekarang belum berubah. Restart server untuk menukar data; kalau gagal, data lama dikembalikan utuh."
				});
			} catch (error) {
				return galatPulih(error);
			}
		}
	});
}
// src/log.ts
var BATAS_PESAN = 300;
var terpasang = false;
function samarkan(id) {
	if (!id) return "-";
	const nomor = id.split("@")[0] ?? id;
	if (nomor.length <= 6) return nomor;
	return `${nomor.slice(0, 4)}****${nomor.slice(-3)}`;
}
function potong$3(teks) {
	const bersih = teks.replace(/\s+/g, " ").trim();
	return bersih.length > BATAS_PESAN ? `${bersih.slice(0, BATAS_PESAN)}...` : bersih;
}
function waktuWib() {
	const bagian = new Intl.DateTimeFormat("en-GB", {
		timeZone: "Asia/Jakarta",
		day: "2-digit",
		month: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hour12: false
	}).formatToParts(/* @__PURE__ */ new Date());
	const ambil = (jenis) => bagian.find((p) => p.type === jenis)?.value ?? "??";
	return `${ambil("day")}-${ambil("month")} ${ambil("hour")}:${ambil("minute")}`;
}
function rapikanPesan(pesan) {
	return pesan.replace(/^OperationFailedError \[FlueError\]: /, "").replace(/^FlueError \/ [a-z_]+ \/ /, "").replace(/direct\(sub_[A-Za-z0-9]+\) failed: /, "").replace(/harness\([^)]*\) failed: /, "").trim();
}
function pesanGalat$2(galat) {
	if (typeof galat === "string") return galat;
	if (galat && typeof galat === "object") {
		const isi = galat;
		const pesan = typeof isi.message === "string" ? isi.message : "";
		const rinci = typeof isi.details === "string" && isi.details ? isi.details : "";
		if (pesan && rinci) return `${pesan} (${rinci})`;
		if (pesan) return pesan;
		const bagian = [isi.name, isi.type].filter((v) => typeof v === "string" && v);
		if (bagian.length > 0) return bagian.join(" / ");
		try {
			return JSON.stringify(galat);
		} catch {
			return "galat tidak terbaca";
		}
	}
	return "tanpa keterangan";
}
function tumpukan(galat) {
	if (galat instanceof Error) return galat.stack;
	if (galat && typeof galat === "object") {
		const isi = galat;
		if (typeof isi.stack === "string") return isi.stack;
	}
}
function lapor(sumber, pesan, jid, detail) {
	const bersih = rapikanPesan(pesan) || "tanpa keterangan";
	if (!catatGalat({
		sumber,
		pesan: bersih,
		jid,
		detail
	}).baru) return;
	antreKeDev([
		`[GALAT] ${waktuWib()}`,
		`Sumber: ${sumber}`,
		`Pesan: ${potong$3(bersih)}`,
		...jid ? [`Chat: ${samarkan(jid)}`] : []
	].join("\n"));
}
function catatSaja(sumber, pesan, jid) {
	catatGalat({
		sumber,
		pesan: rapikanPesan(pesan) || "tanpa keterangan",
		jid
	});
}
function percakapanInternal(jid) {
	return Boolean(jid) && jid.startsWith("jadwal-");
}
function jejakTugas(report) {
	const tugas = "task" in report ? report.task : void 0;
	const bagian = [report.kind];
	if ("extension" in report && report.extension) bagian.push(`ext=${report.extension}`);
	if ("callback" in report && report.callback) bagian.push(`callback=${report.callback}`);
	if ("reason" in report && report.reason) bagian.push(`sebab=${report.reason}`);
	if (tugas) bagian.push(`task=${tugas.id}/${tugas.kind}`, `percakapan=${tugas.conversationId}`);
	return bagian.join(" ");
}
function tanganiReport(report) {
	const pesan = pesanGalat$2(report.error);
	const detail = tumpukan(report.error);
	switch (report.kind) {
		case "storage_failed":
			lapor("penyimpanan", pesan, void 0, detail);
			return;
		case "task_faulted":
			lapor("agent", `${pesan} [${jejakTugas(report)}]`, void 0, detail);
			return;
		case "task_interrupted":
			lapor("agent:terputus", `${pesan} [${jejakTugas(report)}]`, void 0, detail);
			return;
		case "migration_failed":
			lapor("migrasi", `${pesan} [${jejakTugas(report)}]`, void 0, detail);
			return;
		case "task_outdated":
			lapor("agent:basi", `${pesan} [${jejakTugas(report)}]`, void 0, detail);
			return;
		case "extension_error":
			console.warn("[log] extension error:", pesan);
			catatSaja("ekstensi", pesan);
			return;
		case "host_error":
			console.warn("[log] host error:", pesan);
			catatSaja("host", pesan);
			return;
		case "task_error":
			catatSaja("task", pesan);
			return;
		case "listener_error":
			catatSaja("listener", pesan);
			return;
		default: return;
	}
}
function catatGalatTool(nama, error, jid) {
	const pesan = pesanGalat$2(error);
	if (percakapanInternal(jid)) {
		console.warn(`[log] tool ${nama} error di percakapan internal ${jid}:`, pesan);
		return;
	}
	console.warn(`[log] tool ${nama} error:`, pesan);
	catatSaja(`tool:${nama}`, pesan, jid);
}
function laporBalasanGagal(jid, sebab, detail) {
	const teksDetail = detail === void 0 ? "" : pesanGalat$2(detail);
	const pesan = teksDetail ? `${sebab}: ${teksDetail}` : sebab;
	if (percakapanInternal(jid)) {
		console.warn(`[log] balasan tidak selesai di percakapan internal ${jid}:`, pesan);
		return;
	}
	if (sebab === "aborted") {
		console.warn("[log] balasan dibatalkan (bukan galat):", pesan);
		catatSaja("agent:dibatalkan", pesan, jid);
		return;
	}
	lapor("agent", pesan, jid);
}
function pasangPenangkapGalat() {
	if (terpasang) return;
	terpasang = true;
	onReport((report) => {
		try {
			tanganiReport(report);
		} catch (error) {
			console.error("[log] gagal mencatat laporan:", error);
		}
	});
	process.on("uncaughtException", (error) => {
		console.error("[log] uncaughtException:", error);
		lapor("proses", error.message, void 0, error.stack);
	});
	process.on("unhandledRejection", (alasan) => {
		console.error("[log] unhandledRejection:", alasan);
		lapor("proses", pesanGalat$2(alasan), void 0, tumpukan(alasan));
	});
}
function laporGalat(sumber, error, jid) {
	const pesan = error instanceof Error ? error.message : pesanGalat$2(error);
	const detail = error instanceof Error ? error.stack : void 0;
	console.error(`[${sumber}]`, pesan);
	lapor(sumber, pesan, jid, detail);
}
// src/tools/diagnosa-akses.ts
function bukanDev$2() {
	return JSON.stringify({
		ok: false,
		kode: "tidak_berhak",
		alasan: "Hanya nomor dev yang boleh memakai tool ini."
	});
}
function keJid(teks) {
	const isi = teks.trim();
	if (isi.includes("@")) {
		if (isi.endsWith("@lid")) return { jid: isi };
		const angka = (isi.split("@")[0] ?? "").replace(/\D/g, "");
		if (!angka) return { alasan: "Bagian nomor pada jid kosong." };
		let nomor = angka;
		if (nomor.startsWith("0")) nomor = `62${nomor.slice(1)}`;
		else if (nomor.startsWith("8")) nomor = `62${nomor}`;
		return { jid: `${nomor}@s.whatsapp.net` };
	}
	try {
		return { jid: normalisasiNomor(isi).jid };
	} catch {
		return { alasan: "Nomor tidak dikenali. Tulis seperti 0821..., 62821..., atau +62 821-..." };
	}
}
function diagnosaAksesTool(jidDev) {
	return defineTool({
		name: "diagnosa_akses",
		description: "Periksa kenapa satu nomor WhatsApp hanya bisa chat biasa dan tidak mendapat fitur pembukuan. Menampilkan: apakah nomor ada di daftar izin chat, apakah terdaftar di tabel pengguna pembukuan (usaha dan perannya), apakah pembukuan menyala, dan apakah WhatsApp memberi nomor itu dalam bentuk lain (\"@lid\"). Hanya membaca, tidak mengubah apa pun. Pakai saat pemilik melaporkan nomor klien \"sudah didaftarkan tapi tetap tidak bisa\".",
		input: v.object({ nomor: v.pipe(v.string(), v.minLength(6), v.maxLength(40)) }),
		async run({ data }) {
			if (!devJid(jidDev)) return bukanDev$2();
			const target = keJid(data.nomor);
			if (!target.jid) return JSON.stringify({
				ok: false,
				kode: "nomor_tidak_valid",
				alasan: target.alasan
			});
			const jid = target.jid;
			const izin = nomorIzin();
			const jidNomor = jid.endsWith("@lid") ? jidDariAlamat(jid) ?? jid : jid;
			const diIzin = izin.jid.includes(jidNomor);
			const aktif = bukuAktif();
			const pengguna = aktif ? peranBuku(jid) : void 0;
			const akses = aktif ? aksesBuku(jid) : void 0;
			const terdaftar = pengguna ? daftarPengguna(pengguna.usaha_id).map((p) => ({
				nomor: samarkanNomor(p.jid),
				nama: p.nama ?? "",
				peran: p.peran,
				aktif: Boolean(p.aktif)
			})) : [];
			const alamat = alamatKirim(jid);
			const nomorDariLid = jid.endsWith("@lid") ? jidDariAlamat(jid) : void 0;
			const temuan = [];
			const catatan = [];
			if (!diIzin && izin.jid.length > 0) temuan.push("Nomor ini TIDAK ada di daftar izin chat (WA_IZIN_1/WA_IZIN_2/WA_DEV_NUMBER); pesannya akan ditolak sebelum diproses.");
			if (!aktif) temuan.push("Pembukuan sedang MATI (BUKU_ENABLED bukan true), jadi tidak ada tool pembukuan untuk siapa pun.");
			if (aktif && !pengguna) temuan.push("Nomor ini belum terdaftar di tabel pengguna pembukuan. WA_IZIN hanya izin CHAT; agar bisa mencatat, pemilik harus memanggil tambah_pengguna.");
			if (pengguna?.peran === "karyawan") temuan.push("Peran nomor ini \"karyawan\": memang belum mendapat tool keuangan.");
			if (pengguna && akses && !akses.boleh_keuangan && pengguna.peran !== "karyawan") temuan.push(`Peran "${pengguna.peran}" tidak termasuk peran keuangan.`);
			if (nomorDariLid) catatan.push(`Nomor ini datang sebagai "@lid"; alamat balasnya tercatat milik ${samarkanNomor(nomorDariLid)}. Bukan masalah selama nomornya terdaftar.`);
			if (temuan.length === 0) temuan.push("Tidak ada masalah yang terlihat: nomor ini berhak memakai tool pembukuan.");
			return JSON.stringify({
				ok: true,
				nomor_diperiksa: samarkanNomor(jid),
				bentuk: jid.endsWith("@lid") ? "lid" : "nomor",
				izin_chat: {
					diizinkan: diIzin,
					jumlah: izin.jid.length,
					slot: izin.slot
				},
				pembukuan: {
					aktif,
					terdaftar: Boolean(pengguna),
					peran: pengguna?.peran ?? null,
					usaha_id: pengguna?.usaha_id ?? null,
					nama: pengguna?.nama ?? null,
					boleh_keuangan: akses?.boleh_keuangan ?? false,
					jumlah_buku: akses?.jumlah_buku ?? 0
				},
				alamat_kirim: {
					sama_dengan_identitas: alamat === jid,
					nomor_dari_lid: nomorDariLid ? samarkanNomor(nomorDariLid) : null
				},
				terdaftar_di_buku: terdaftar,
				temuan,
				catatan
			});
		}
	});
}
function daftarAlamatTool(jidDev) {
	return defineTool({
		name: "daftar_alamat_kirim",
		description: "Tampilkan pasangan identitas nomor dan alamat balas yang pernah tercatat, terbaru dulu. Nomor ditampilkan tersamarkan. Pakai saat memeriksa apakah sebuah nomor pernah menghubungi bot dalam bentuk lain (\"@lid\"), atau setelah ada laporan berkas/pesan tidak sampai.",
		input: v.object({ batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(200))) }),
		async run({ data }) {
			if (!devJid(jidDev)) return bukanDev$2();
			const baris = daftarAlamatKirim(data.batas ?? 30).map((a) => ({
				nomor: samarkan(a.jid),
				alamat_balas: a.balas.endsWith("@lid") ? "bentuk @lid" : "nomor biasa",
				diperbarui: a.diperbarui
			}));
			return JSON.stringify({
				ok: true,
				jumlah: baris.length,
				catatan: baris.length === 0 ? "Belum ada pasangan alamat. Ini normal kalau semua nomor datang dalam bentuk nomor biasa." : "Alamat balas ditampilkan sebagai bentuknya saja, bukan angkanya.",
				alamat: baris
			});
		}
	});
}
// src/buku/impor.ts
var BATAS_BERKAS_MASUK = 5242880;
var EKSTENSI_DIIZINKAN = /* @__PURE__ */ new Set([".csv", ".xlsx"]);
var MAKS_BARIS = 500;
function akarMasuk() {
	return resolve(process.cwd(), "data", "masuk");
}
function diDalam(akar, jalur) {
	const a = resolve(akar);
	const j = resolve(jalur);
	return j === a || j.startsWith(a + sep);
}
function gagal(kode, pesan, rincian) {
	throw new BukuError(kode, pesan, rincian);
}
function capJid(jid) {
	return createHash("sha256").update(jid).digest("hex").slice(0, 16);
}
function namaAman(nama) {
	const bersih = basename(String(nama ?? "berkas")).replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[.-]+/, "").slice(0, 100);
	const ekstensi = extname(bersih).toLowerCase();
	if (!EKSTENSI_DIIZINKAN.has(ekstensi)) gagal("jenis_berkas_tidak_didukung", `Berkas ${ekstensi || "(tanpa ekstensi)"} tidak bisa dibaca. Kirim daftar karyawan sebagai CSV atau XLSX.`);
	return bersih;
}
function folderChat(jid) {
	return resolve(akarMasuk(), capJid(jid));
}
function urutBerikut(dir) {
	let isi;
	try {
		isi = readdirSync(dir);
	} catch {
		return 1;
	}
	let maks = 0;
	for (const nama of isi) {
		const cocok = /^(\d{6})-/.exec(nama);
		if (!cocok) continue;
		maks = Math.max(maks, Number(cocok[1]));
	}
	return maks + 1;
}
function simpanBerkasMasuk(jid, berkas) {
	const data = berkas.data;
	if (!data || data.length === 0) gagal("berkas_kosong", "Berkas yang dikirim kosong.");
	if (data.length > 5242880) gagal("berkas_terlalu_besar", `Berkas ${Math.round(data.length / 1024 / 1024)} MB melebihi batas ${Math.round(BATAS_BERKAS_MASUK / 1024 / 1024)} MB.`, {
		ukuran: data.length,
		batas: BATAS_BERKAS_MASUK
	});
	const nama = namaAman(berkas.nama);
	const jenis = extname(nama).slice(1).toLowerCase();
	const dir = folderChat(jid);
	mkdirSync(dir, { recursive: true });
	const stempel = (/* @__PURE__ */ new Date()).toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
	let urut = urutBerikut(dir);
	let namaSimpan = `${String(urut).padStart(6, "0")}-${stempel}-${nama}`;
	let jalur = resolve(dir, namaSimpan);
	while (existsSync(jalur)) {
		urut += 1;
		namaSimpan = `${String(urut).padStart(6, "0")}-${stempel}-${nama}`;
		jalur = resolve(dir, namaSimpan);
	}
	if (!diDalam(dir, jalur)) gagal("path_tidak_aman", "Berkas masuk di luar folder data/masuk.");
	writeFileSync(jalur, data);
	return {
		id: namaSimpan,
		relatif: `data/masuk/${capJid(jid)}/${namaSimpan}`,
		nama,
		jenis,
		ukuran: data.length,
		diterima: (/* @__PURE__ */ new Date()).toISOString()
	};
}
function infoBerkas(jid, namaSimpan) {
	const dir = folderChat(jid);
	const jalur = resolve(dir, namaSimpan);
	if (!diDalam(dir, jalur)) return void 0;
	let info;
	try {
		info = statSync(jalur);
	} catch {
		return;
	}
	if (!info.isFile()) return void 0;
	const cocok = /^(\d{6})-(\d{14})-(.+)$/.exec(namaSimpan);
	if (!cocok) return void 0;
	const namaAsli = cocok[3];
	const ekstensi = extname(namaAsli).toLowerCase();
	if (!EKSTENSI_DIIZINKAN.has(ekstensi)) return void 0;
	return {
		id: namaSimpan,
		relatif: `data/masuk/${capJid(jid)}/${namaSimpan}`,
		nama: namaAsli,
		jenis: ekstensi === ".xlsx" ? "xlsx" : "csv",
		ukuran: info.size,
		diterima: info.mtime.toISOString()
	};
}
function daftarBerkasMasuk(jid) {
	let isi;
	try {
		isi = readdirSync(folderChat(jid));
	} catch {
		return [];
	}
	return isi.map((n) => infoBerkas(jid, n)).filter((x) => Boolean(x)).sort((a, b) => b.id.localeCompare(a.id));
}
function ambilBerkasMasuk(jid, id) {
	const daftar = daftarBerkasMasuk(jid);
	if (daftar.length === 0) gagal("berkas_masuk_tidak_ada", "Belum ada berkas CSV/XLSX yang dikirim ke chat ini. Kirim dulu daftar karyawannya sebagai file, lalu panggil tool ini lagi.");
	const dipilih = id?.trim() ? daftar.find((b) => b.id === id.trim()) : daftar[0];
	if (!dipilih) gagal("berkas_masuk_tidak_ada", `Berkas "${id}" bukan berkas yang dikirim ke chat ini.`, { berkas_tersedia: daftar.map((b) => ({
		id: b.id,
		nama: b.nama,
		diterima: b.diterima
	})) });
	const jalur = resolve(folderChat(jid), dipilih.id);
	let nyata;
	try {
		nyata = realpathSync(jalur);
	} catch {
		gagal("berkas_masuk_tidak_ada", "Berkas tidak bisa dibuka.");
	}
	if (!diDalam(akarMasuk(), nyata)) gagal("path_tidak_aman", "Berkas masuk menunjuk ke luar folder data/masuk.");
	return {
		berkas: dipilih,
		data: readFileSync(jalur)
	};
}
function bacaRupiah(nilai) {
	if (nilai === null || nilai === void 0) return void 0;
	if (typeof nilai === "number") {
		if (!Number.isFinite(nilai)) return void 0;
		return Math.trunc(nilai);
	}
	const teks = String(nilai).trim();
	if (!teks) return void 0;
	const bersih = teks.replace(/[^\d.,-]/g, "");
	if (!bersih || !/\d/.test(bersih)) return void 0;
	const negatif = bersih.startsWith("-");
	const angka = bersih.replace(/-/g, "");
	const titik = angka.lastIndexOf(".");
	const koma = angka.lastIndexOf(",");
	const posisiDesimal = Math.max(titik, koma);
	let utuh = angka;
	if (posisiDesimal >= 0) {
		const ekor = angka.slice(posisiDesimal + 1);
		const adaPemisahLain = angka.slice(0, posisiDesimal).match(/[.,]/);
		if (ekor.length === 3 && !adaPemisahLain) utuh = angka;
		else if (ekor.length > 0 && ekor.length <= 2) utuh = angka.slice(0, posisiDesimal);
	}
	utuh = utuh.replace(/[.,]/g, "");
	if (!/^\d+$/.test(utuh)) return void 0;
	const n = Number(utuh);
	if (!Number.isFinite(n)) return void 0;
	return negatif ? -n : n;
}
function bacaTanggal$1(nilai) {
	if (nilai === null || nilai === void 0) return void 0;
	let teks;
	if (nilai instanceof Date) {
		if (Number.isNaN(nilai.getTime())) return void 0;
		teks = `${nilai.getUTCFullYear()}-${String(nilai.getUTCMonth() + 1).padStart(2, "0")}-${String(nilai.getUTCDate()).padStart(2, "0")}`;
	} else {
		const mentah = String(nilai).trim();
		if (!mentah) return void 0;
		const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(mentah);
		if (iso) teks = `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
		else {
			const lokal = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(mentah);
			if (!lokal) return void 0;
			teks = `${lokal[3]}-${lokal[2].padStart(2, "0")}-${lokal[1].padStart(2, "0")}`;
		}
	}
	try {
		return validasiTanggal(teks);
	} catch {
		return;
	}
}
var ALIAS = {
	nama: "nama",
	"nam a": "nama",
	name: "nama",
	"karyawan": "nama",
	"pegawai": "nama",
	gaji: "gaji_pokok",
	"gaji pokok": "gaji_pokok",
	"gaji_pokok": "gaji_pokok",
	pokok: "gaji_pokok",
	"upah": "gaji_pokok",
	tunjangan: "tunjangan_tetap",
	"tunjangan tetap": "tunjangan_tetap",
	"tunjangan_tetap": "tunjangan_tetap",
	nomor: "nomor",
	"no hp": "nomor",
	hp: "nomor",
	wa: "nomor",
	whatsapp: "nomor",
	telepon: "nomor",
	telp: "nomor",
	jabatan: "jabatan",
	posisi: "jabatan",
	"tanggal masuk": "tanggal_masuk",
	"tgl masuk": "tanggal_masuk",
	"tanggal_masuk": "tanggal_masuk",
	masuk: "tanggal_masuk",
	tipe: "tipe",
	jenis: "tipe",
	"jenis gaji": "tipe",
	"tarif lembur": "tarif_lembur",
	"tarif_lembur": "tarif_lembur",
	lembur: "tarif_lembur",
	ptkp: "status_ptkp",
	"status ptkp": "status_ptkp",
	"status_ptkp": "status_ptkp",
	nip: "nip",
	nik: "nip",
	"id karyawan": "nip",
	rekening: "rekening",
	"no rekening": "rekening"
};
function kunciKolom(teks) {
	return teks.toLowerCase().replace(/[_\-.]+/g, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}
function selTeks(nilai) {
	if (nilai === null || nilai === void 0) return "";
	if (nilai instanceof Date) return bacaTanggal$1(nilai) ?? "";
	if (typeof nilai === "object") {
		const isi = nilai;
		if (Array.isArray(isi.richText)) return isi.richText.map((x) => x.text ?? "").join("");
		if (isi.text !== void 0) return String(isi.text);
		if (isi.result !== void 0) return String(isi.result);
		return "";
	}
	return String(nilai);
}
function deteksiPemisah(teks) {
	const barisJudul = teks.split(/\r?\n/, 1)[0] ?? "";
	const titikKoma = (barisJudul.match(/;/g) ?? []).length;
	return titikKoma >= (barisJudul.match(/,/g) ?? []).length && titikKoma > 0 ? ";" : ",";
}
function bacaCsv(teks, pemisah) {
	const baris = [];
	let sel = [];
	let isi = "";
	let dalamKutip = false;
	for (let i = 0; i < teks.length; i += 1) {
		const c = teks[i];
		if (dalamKutip) {
			if (c === "\"") {
				if (teks[i + 1] === "\"") {
					isi += "\"";
					i += 1;
				} else dalamKutip = false;
			} else isi += c;
			continue;
		}
		if (c === "\"") dalamKutip = true;
		else if (c === pemisah) {
			sel.push(isi);
			isi = "";
		} else if (c === "\n") {
			sel.push(isi);
			baris.push(sel);
			sel = [];
			isi = "";
		} else if (c !== "\r") isi += c;
	}
	if (isi.length > 0 || sel.length > 0) {
		sel.push(isi);
		baris.push(sel);
	}
	return baris.filter((b) => b.some((x) => x.trim() !== ""));
}
async function tabelDariXlsx(data) {
	const wb = new ExcelJS.Workbook();
	try {
		await wb.xlsx.load(data);
	} catch {
		gagal("berkas_tidak_terbaca", "File XLSX tidak bisa dibuka. Pastikan file benar-benar Excel (.xlsx).");
	}
	const ws = wb.worksheets[0];
	if (!ws) gagal("berkas_tidak_terbaca", "File XLSX tidak punya lembar kerja.");
	const hasil = [];
	const lebar = Math.max(1, ws.columnCount);
	ws.eachRow({ includeEmpty: false }, (row) => {
		const baris = [];
		for (let c = 1; c <= lebar; c += 1) baris.push(selTeks(row.getCell(c).value));
		if (baris.some((x) => x.trim() !== "")) hasil.push(baris);
	});
	return hasil;
}
function rapikanBaris(nilai, peta, nomorBaris) {
	const ambil = (kolom) => {
		for (const [indeks, k] of peta) if (k === kolom) return (nilai[indeks] ?? "").trim();
		return "";
	};
	const nama = ambil("nama");
	if (nama.length < 2) return { galat: "Nama kosong atau kurang dari 2 karakter." };
	const pokok = bacaRupiah(ambil("gaji_pokok"));
	if (pokok === void 0 || pokok <= 0) return { galat: `Gaji pokok "${ambil("gaji_pokok")}" tidak terbaca sebagai angka rupiah.` };
	const tunjangan = bacaRupiah(ambil("tunjangan_tetap")) ?? 0;
	if (tunjangan < 0) return { galat: "Tunjangan tetap tidak boleh negatif." };
	const tarif = bacaRupiah(ambil("tarif_lembur"));
	if (tarif !== void 0 && tarif < 0) return { galat: "Tarif lembur tidak boleh negatif." };
	const tanggalMasuk = bacaTanggal$1(ambil("tanggal_masuk"));
	if (ambil("tanggal_masuk") && !tanggalMasuk) return { galat: `Tanggal masuk "${ambil("tanggal_masuk")}" tidak dikenali.` };
	const tipeTeks = kunciKolom(ambil("tipe"));
	let tipe;
	if (tipeTeks) {
		if (tipeTeks.startsWith("har")) tipe = "harian";
		else if (tipeTeks.startsWith("bul")) tipe = "bulanan";
		else return { galat: `Tipe "${ambil("tipe")}" tidak dikenal (pakai bulanan atau harian).` };
	}
	return {
		baris: nomorBaris,
		nama,
		gaji_pokok: pokok,
		tunjangan_tetap: tunjangan,
		...ambil("nomor") ? { nomor: ambil("nomor") } : {},
		...ambil("jabatan") ? { jabatan: ambil("jabatan") } : {},
		...tanggalMasuk ? { tanggal_masuk: tanggalMasuk } : {},
		...tipe ? { tipe } : {},
		...tarif !== void 0 ? { tarif_lembur: tarif } : {},
		...ambil("status_ptkp") ? { status_ptkp: ambil("status_ptkp") } : {},
		...ambil("nip") ? { nip: ambil("nip") } : {},
		...ambil("rekening") ? { rekening: ambil("rekening") } : {}
	};
}
async function bacaDaftarKaryawan(berkas, data) {
	let tabel;
	if (berkas.jenis === "xlsx") tabel = await tabelDariXlsx(data);
	else {
		const teks = data.toString("utf8").replace(/^\uFEFF/, "");
		tabel = bacaCsv(teks, deteksiPemisah(teks));
	}
	if (tabel.length === 0) gagal("berkas_kosong", "Isi berkas kosong; tidak ada baris yang bisa dibaca.");
	const judul = tabel[0] ?? [];
	const peta = /* @__PURE__ */ new Map();
	const kolom = [];
	const tidakDikenal = [];
	judul.forEach((sel, indeks) => {
		const kunci = kunciKolom(sel);
		if (!kunci) return;
		const kolomDikenal = ALIAS[kunci];
		if (!kolomDikenal) {
			tidakDikenal.push(sel.trim());
			return;
		}
		if ([...peta.values()].includes(kolomDikenal)) return;
		peta.set(indeks, kolomDikenal);
		kolom.push(kolomDikenal);
	});
	if (!peta.size) gagal("judul_kolom_tidak_dikenal", "Baris pertama tidak memuat kolom yang dikenal. Minimal butuh kolom \"nama\" dan \"gaji_pokok\".", { judul: judul.map((x) => x.trim()).filter(Boolean).slice(0, 20) });
	if (![...peta.values()].includes("nama")) gagal("kolom_nama_tidak_ada", "Kolom \"nama\" tidak ditemukan di baris pertama.", { judul: judul.map((x) => x.trim()).filter(Boolean).slice(0, 20) });
	if (![...peta.values()].includes("gaji_pokok")) gagal("kolom_gaji_tidak_ada", "Kolom \"gaji_pokok\" tidak ditemukan di baris pertama.", { judul: judul.map((x) => x.trim()).filter(Boolean).slice(0, 20) });
	const isi = tabel.slice(1);
	const dipotong = isi.length > MAKS_BARIS;
	const baris = [];
	const gagalBaris = [];
	for (const [indeks, nilai] of isi.slice(0, MAKS_BARIS).entries()) {
		const nomorBaris = indeks + 2;
		const hasil = rapikanBaris(nilai, peta, nomorBaris);
		if ("galat" in hasil) {
			const namaSel = [...peta.entries()].find(([, k]) => k === "nama")?.[0];
			gagalBaris.push({
				baris: nomorBaris,
				nama: String(namaSel === void 0 ? "" : nilai[namaSel] ?? "").trim(),
				alasan: hasil.galat
			});
			continue;
		}
		baris.push(hasil);
	}
	const teks = [
		`Berkas ${berkas.nama} (${berkas.jenis.toUpperCase()}): ${baris.length} baris terbaca${gagalBaris.length > 0 ? `, ${gagalBaris.length} baris bermasalah` : ""}${dipotong ? `, dipotong pada ${MAKS_BARIS} baris` : ""}.`,
		`Kolom terbaca: ${kolom.join(", ") || "-"}.`,
		...tidakDikenal.length > 0 ? [`Kolom diabaikan: ${tidakDikenal.join(", ")}.`] : []
	].join("\n");
	return {
		kolom,
		kolom_tidak_dikenal: tidakDikenal,
		baris,
		baris_gagal: gagalBaris,
		jumlah_baris: isi.length,
		dipotong,
		teks
	};
}
// src/buku/slip.ts
function jamSekarang() {
	return new Intl.DateTimeFormat("en-GB", {
		timeZone: "Asia/Jakarta",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23"
	}).format(/* @__PURE__ */ new Date()).replace(".", ":");
}
function dokumenSlipGaji(identitas, baris) {
	const tunjanganHarian = Number(baris.tunjangan_harian ?? 0);
	const tunjanganTetap = Math.max(0, Number(baris.tunjangan) - tunjanganHarian);
	const pendapatan = [["Gaji pokok", baris.gaji_pokok]];
	if (tunjanganTetap > 0) pendapatan.push(["Tunjangan tetap", tunjanganTetap]);
	if (tunjanganHarian > 0) {
		const perHari = baris.hari_hadir > 0 ? Math.round(tunjanganHarian / baris.hari_hadir) : tunjanganHarian;
		pendapatan.push([`Tunjangan harian (${rupiah(perHari)} × ${baris.hari_hadir} hari)`, tunjanganHarian]);
	}
	if (baris.lembur > 0) pendapatan.push([`Lembur (${baris.jam_lembur} jam ${baris.menit_lembur % 60} menit)`, baris.lembur]);
	pendapatan.push(["Total pendapatan", baris.bruto]);
	const potongan = [];
	if (baris.potongan_absensi > 0) potongan.push(["Potongan absensi", baris.potongan_absensi]);
	if (baris.pinjaman > 0) potongan.push(["Cicilan pinjaman", baris.pinjaman]);
	if (baris.bpjs_karyawan > 0) potongan.push(["BPJS karyawan (estimasi)", baris.bpjs_karyawan]);
	if (baris.pph21 > 0) potongan.push(["PPh 21 (estimasi/manual)", baris.pph21]);
	if (baris.potongan_lain > 0) potongan.push(["Potongan lain", baris.potongan_lain]);
	potongan.push(["Total potongan", baris.bruto - baris.neto]);
	const tabel = [{
		judul: "Pendapatan",
		kolom: [{
			label: "Komponen",
			lebar: 2
		}, {
			label: "Jumlah",
			rata: "kanan",
			jenis: "angka"
		}],
		baris: pendapatan
	}, {
		judul: "Potongan",
		kolom: [{
			label: "Komponen",
			lebar: 2
		}, {
			label: "Jumlah",
			rata: "kanan",
			jenis: "angka"
		}],
		baris: potongan,
		catatan: potongan.length === 1 ? "Tidak ada potongan pada periode ini." : void 0
	}];
	const identitasBaris = [
		["Nama", identitas.nama],
		["Jabatan", identitas.jabatan?.trim() || "-"],
		["NIP", identitas.nip?.trim() || "-"],
		["Periode", bulanPanjang(identitas.periode)],
		["Kehadiran", `${baris.hari_hadir} hari hadir, ${baris.hari_alfa} hari alfa`],
		["Nomor slip", identitas.nomorPayroll?.trim() || "-"]
	];
	tabel.unshift({
		judul: "Identitas",
		kolom: [{ label: "Keterangan" }, {
			label: "Isi",
			lebar: 2
		}],
		baris: identitasBaris
	});
	return {
		jenis: "slip_gaji",
		judul: "Slip Gaji",
		usaha: identitas.namaUsaha,
		periode: bulanPanjang(identitas.periode),
		dibuat: `${tanggalPanjang(tanggalWib())} ${jamSekarang()} WIB`,
		ringkasan: [
			{
				label: "Pendapatan bruto",
				nilai: rupiah(baris.bruto),
				angka: baris.bruto
			},
			{
				label: "Total potongan",
				nilai: rupiah(baris.bruto - baris.neto),
				angka: baris.bruto - baris.neto
			},
			{
				label: "Gaji bersih (neto)",
				nilai: rupiah(baris.neto),
				angka: baris.neto
			},
			{
				label: "Terbilang",
				nilai: terbilangRupiah(baris.neto)
			}
		],
		tabel,
		catatan: [
			`Gaji bersih: ${terbilangRupiah(baris.neto)}.`,
			CATATAN_ESTIMASI,
			"Dokumen ini dibuat otomatis dan bukan bukti pembayaran.",
			...baris.catatan.length > 0 ? [`Catatan: ${baris.catatan.join("; ")}.`] : []
		],
		namaBerkas: `Slip-Gaji_${identitas.periode}_${slugBerkas(identitas.nama)}`
	};
}
function teksSlip(identitas, baris) {
	return [
		`Slip gaji ${identitas.nama} — ${bulanPanjang(identitas.periode)}`,
		`Pendapatan bruto: ${rupiah(baris.bruto)}`,
		`Potongan: ${rupiah(baris.bruto - baris.neto)}`,
		`Gaji bersih: ${rupiah(baris.neto)} (${terbilangRupiah(baris.neto)})`,
		"BPJS dan PPh 21 di slip ini estimasi, bukan hitungan resmi."
	].join("\n");
}
// src/buku/ekspor/slip.ts
async function buatSlip(usahaId, dok, format) {
	const isi = format === "png" ? (await renderPng(dok)).buffer : await renderPdf(dok);
	return {
		dokumen: dok,
		berkas: tulisEkspor(usahaId, `${dok.namaBerkas}.${format}`, isi),
		format
	};
}
// src/tools/gaji.ts
function galatBisnis(error) {
	if (error instanceof BukuError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message,
		...error.rincian ?? {}
	});
	throw error;
}
var NOMINAL = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(0xe8d4a50fff));
var NOMINAL_POSITIF = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(0xe8d4a50fff));
function periodeAtauBulanIni(nilai) {
	return validasiBulan(nilai ?? tanggalWib().slice(0, 7));
}
function cariKaryawanWajib(usahaId, nama) {
	const hasil = cariKaryawan(usahaId, nama);
	if (!hasil.karyawan) throw new BukuError("karyawan_tidak_ada", hasil.alasan ?? `Karyawan "${nama}" tidak ditemukan.`, { pilihan: hasil.pilihan });
	return hasil.karyawan;
}
function bacaPenyesuaian(usahaId, daftar) {
	if (!daftar || daftar.length === 0) return {
		penyesuaian: [],
		tidak_dikenal: []
	};
	const namaResmi = new Map(karyawanTerverifikasi(usahaId).map((k) => [k.nama.toLowerCase().replace(/\s+/g, " ").trim(), k.nama]));
	const penyesuaian = [];
	const tidakDikenal = [];
	for (const item of daftar) {
		const kunci = item.karyawan.toLowerCase().replace(/\s+/g, " ").trim();
		const nama = namaResmi.get(kunci);
		if (!nama) {
			tidakDikenal.push(item.karyawan);
			continue;
		}
		penyesuaian.push({
			karyawan: nama,
			pph21: item.pph21,
			potongan_lain: item.potongan_lain
		});
	}
	return {
		penyesuaian,
		tidak_dikenal: tidakDikenal
	};
}
function tambahKaryawanTool(jid) {
	return defineTool({
		name: "tambah_karyawan",
		description: "Tambahkan karyawan ke usaha ini, atau perbarui data karyawan yang sudah ada (dicocokkan lewat nama). Hanya pemilik. Isi gaji pokok dalam rupiah utuh. Nomor WhatsApp opsional: kalau diisi, nomor itu terdaftar sebagai karyawan tetapi BELUM terverifikasi, jadi slip belum boleh dikirim ke sana sampai karyawan itu memverifikasi kode. Jangan mengarang nomor, NIP, atau nominal; kalau user tidak menyebut gaji pokok, tanya dulu. Jangan menyebut nomor rekening di balasan.",
		input: v.object({
			nama: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
			gaji_pokok: NOMINAL_POSITIF,
			nomor: v.optional(v.pipe(v.string(), v.maxLength(24))),
			nip: v.optional(v.pipe(v.string(), v.maxLength(30))),
			jabatan: v.optional(v.pipe(v.string(), v.maxLength(60))),
			tanggal_masuk: v.optional(v.pipe(v.string(), v.maxLength(10))),
			tipe: v.optional(v.picklist([
				"bulanan",
				"harian",
				"per_jam"
			])),
			tunjangan_tetap: v.optional(NOMINAL),
			tarif_lembur: v.optional(NOMINAL),
			status_ptkp: v.optional(v.pipe(v.string(), v.maxLength(10))),
			rekening: v.optional(v.pipe(v.string(), v.maxLength(40)))
		}),
		async run({ data }) {
			try {
				const hasil = tambahKaryawan(konteksPemilik(jid).usaha_id, jid, {
					nama: data.nama,
					gaji_pokok: data.gaji_pokok,
					nomor: data.nomor,
					nip: data.nip,
					jabatan: data.jabatan,
					tanggal_masuk: data.tanggal_masuk,
					tipe: data.tipe,
					tunjangan_tetap: data.tunjangan_tetap,
					tarif_lembur: data.tarif_lembur,
					status_ptkp: data.status_ptkp,
					rekening: data.rekening
				});
				return JSON.stringify({
					ok: true,
					sudah_ada: hasil.sudah_ada,
					id: hasil.karyawan.id,
					nama: hasil.karyawan.nama,
					gaji_pokok: hasil.karyawan.gaji_pokok,
					tunjangan_tetap: hasil.karyawan.tunjangan_tetap,
					punya_nomor: Boolean(hasil.karyawan.jid),
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function ubahKaryawanTool(jid) {
	return defineTool({
		name: "ubah_karyawan",
		description: "Ubah data karyawan yang sudah ada: nama, jabatan, gaji pokok, tunjangan, tarif lembur, nomor WhatsApp, atau status aktif. Hanya pemilik. Isi hanya field yang berubah; yang kosong memakai nilai lama. Pakai aktif: false untuk menonaktifkan karyawan yang sudah keluar (data dan riwayat gajinya tetap ada). Jangan mengarang nilai.",
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			nama: v.optional(v.pipe(v.string(), v.minLength(2), v.maxLength(80))),
			gaji_pokok: v.optional(NOMINAL_POSITIF),
			nomor: v.optional(v.pipe(v.string(), v.maxLength(24))),
			nip: v.optional(v.pipe(v.string(), v.maxLength(30))),
			jabatan: v.optional(v.pipe(v.string(), v.maxLength(60))),
			tipe: v.optional(v.picklist([
				"bulanan",
				"harian",
				"per_jam"
			])),
			tunjangan_tetap: v.optional(NOMINAL),
			tarif_lembur: v.optional(NOMINAL),
			status_ptkp: v.optional(v.pipe(v.string(), v.maxLength(10))),
			rekening: v.optional(v.pipe(v.string(), v.maxLength(40))),
			kena_bpjs: v.optional(v.boolean()),
			aktif: v.optional(v.boolean())
		}),
		async run({ data }) {
			try {
				const hasil = ubahKaryawan(konteksPemilik(jid).usaha_id, jid, data);
				return JSON.stringify({
					ok: true,
					id: hasil.karyawan.id,
					nama: hasil.karyawan.nama,
					gaji_pokok: hasil.karyawan.gaji_pokok,
					kena_bpjs: Number(hasil.karyawan.kena_bpjs ?? 1) !== 0,
					aktif: Boolean(hasil.karyawan.aktif),
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function daftarKaryawanTool(jid) {
	return defineTool({
		name: "daftar_karyawan",
		description: "Tampilkan karyawan aktif beserta gaji pokok, status verifikasi nomor, dan sisa pinjaman. Pakai saat pemilik/admin bertanya siapa karyawannya, siapa yang belum verifikasi, atau sebelum menjalankan gaji. Nomor ditampilkan tersamarkan; jangan menyebut nomor lengkap orang lain. Jangan menghitung total gaji sendiri â€” pakai rekap_gaji atau jalankan_gaji.",
		input: v.object({}),
		async run() {
			try {
				const hasil = ringkasKaryawan(konteksKeuangan(jid).usaha_id);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
var BARIS_KARYAWAN = v.object({
	nama: v.pipe(v.string(), v.minLength(2), v.maxLength(80)),
	gaji_pokok: NOMINAL_POSITIF,
	tunjangan_tetap: v.optional(NOMINAL),
	nomor: v.optional(v.pipe(v.string(), v.maxLength(24))),
	nip: v.optional(v.pipe(v.string(), v.maxLength(30))),
	jabatan: v.optional(v.pipe(v.string(), v.maxLength(60))),
	tanggal_masuk: v.optional(v.pipe(v.string(), v.maxLength(10))),
	tipe: v.optional(v.picklist([
		"bulanan",
		"harian",
		"per_jam"
	])),
	tarif_lembur: v.optional(NOMINAL),
	status_ptkp: v.optional(v.pipe(v.string(), v.maxLength(10))),
	rekening: v.optional(v.pipe(v.string(), v.maxLength(40)))
});
var DESKRIPSI_BATCH = "Simpan BANYAK karyawan sekaligus dari daftar yang sudah dibaca. Hanya pemilik. Semua baris diperiksa lebih dulu: kalau satu baris salah, TIDAK ADA yang tersimpan. Kalau ada nama yang sudah terdaftar atau mirip dengan karyawan lain (misalnya \"Budi\" dan \"Budi Santoso\"), tool membalas kode \"konflik_nama\" beserta daftarnya dan belum menyimpan apa pun — tunjukkan konflik itu ke user dan minta konfirmasi; baru kirim ulang dengan konfirmasi_timpa: true kalau user memang setuju menimpa. Nominal rupiah utuh. Jangan mengarang nomor, NIP, atau gaji; kalau daftar dari foto dan ada angka yang tidak jelas, tanya dulu.";
function ringkasBatch(hasil) {
	return {
		jumlah: hasil.jumlah,
		jumlah_tersimpan: hasil.jumlah_tersimpan ?? hasil.karyawan?.length ?? hasil.jumlah,
		total_gaji_pokok: hasil.total_gaji_pokok,
		total_tunjangan: hasil.total_tunjangan,
		jumlah_konflik: hasil.konflik.length,
		konflik: hasil.konflik
	};
}
function tambahKaryawanBatchTool(jid) {
	return defineTool({
		name: "tambah_karyawan_batch",
		description: DESKRIPSI_BATCH,
		input: v.object({
			karyawan: v.pipe(v.array(BARIS_KARYAWAN), v.minLength(1), v.maxLength(100)),
			konfirmasi_timpa: v.optional(v.boolean())
		}),
		async run({ data }) {
			try {
				const hasil = tambahKaryawanBatch(konteksPemilik(jid).usaha_id, jid, data.karyawan, { konfirmasi_timpa: data.konfirmasi_timpa === true });
				return JSON.stringify({
					ok: true,
					...ringkasBatch(hasil),
					karyawan: hasil.karyawan,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function imporKaryawanTool(jid) {
	return defineTool({
		name: "impor_karyawan",
		description: "Baca daftar karyawan dari FILE CSV/XLSX yang dikirim user ke chat ini, lalu tampilkan pratinjau. Hanya pemilik. Tool ini TIDAK menerima path: berkas diambil otomatis dari berkas terakhir yang dikirim ke chat ini, atau dari \"berkas_id\" yang disebut di daftar. Panggil tanpa simpan untuk pratinjau; setelah user menyetujui isi pratinjau, panggil lagi dengan simpan: true (dan konfirmasi_timpa: true kalau pratinjau menandai konflik nama). Kalau berkas belum ada, minta user mengirim filenya. Jangan mengarang isi berkas; sampaikan angka dari tool.",
		input: v.object({
			berkas_id: v.optional(v.pipe(v.string(), v.maxLength(160))),
			simpan: v.optional(v.boolean()),
			konfirmasi_timpa: v.optional(v.boolean())
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const { berkas, data: isi } = ambilBerkasMasuk(jid, data.berkas_id);
				const tabel = await bacaDaftarKaryawan(berkas, isi);
				const dasar = {
					berkas: {
						id: berkas.id,
						nama: berkas.nama,
						jenis: berkas.jenis,
						ukuran: berkas.ukuran,
						diterima: berkas.diterima
					},
					kolom: tabel.kolom,
					kolom_diabaikan: tabel.kolom_tidak_dikenal,
					jumlah_baris: tabel.jumlah_baris,
					jumlah_terbaca: tabel.baris.length,
					baris_gagal: tabel.baris_gagal,
					dipotong: tabel.dipotong
				};
				if (data.simpan !== true) {
					const konflik = periksaKonflikKaryawan(pengguna.usaha_id, tabel.baris);
					const totalPokok = tabel.baris.reduce((n, b) => n + b.gaji_pokok, 0);
					const totalTunjangan = tabel.baris.reduce((n, b) => n + (b.tunjangan_tetap ?? 0), 0);
					return JSON.stringify({
						ok: true,
						pratinjau: true,
						tersimpan: false,
						...dasar,
						karyawan: tabel.baris,
						jumlah_konflik: konflik.length,
						konflik,
						total_gaji_pokok: totalPokok,
						total_tunjangan: totalTunjangan,
						teks: `${tabel.teks}\nTotal gaji pokok ${rupiah(totalPokok)}, total tunjangan ${rupiah(totalTunjangan)}. ${konflik.length > 0 ? `Ada ${konflik.length} nama yang bentrok dengan data lama; minta konfirmasi dulu.` : "Tidak ada nama yang bentrok."} Belum ada yang disimpan — kirim ulang dengan simpan: true setelah user setuju.`
					});
				}
				if (tabel.baris.length === 0) throw new BukuError("tidak_ada_baris_valid", "Tidak ada baris yang bisa disimpan dari berkas itu. Periksa kolom nama dan gaji pokok.", { baris_gagal: tabel.baris_gagal });
				const hasil = tambahKaryawanBatch(pengguna.usaha_id, jid, tabel.baris, { konfirmasi_timpa: data.konfirmasi_timpa === true });
				return JSON.stringify({
					ok: true,
					pratinjau: false,
					tersimpan: true,
					...dasar,
					...ringkasBatch(hasil),
					karyawan: hasil.karyawan,
					teks: `${tabel.teks}\n${hasil.teks}`
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function catatAbsensiTool(jid) {
	return defineTool({
		name: "catat_absensi",
		description: "Catat kehadiran karyawan. Tiga cara: (a) satu/beberapa karyawan untuk satu hari atau rentang dengan status sama; (b) pola sebulan — isi `pola` berisi hari apa statusnya apa (mis. Senin–Sabtu hadir, Minggu libur); (c) salin bulan lalu — isi `salin_dari` dengan bulan sumber \"YYYY-MM\". Isi `semua_karyawan: true` atau daftar nama di `karyawan` untuk banyak orang sekaligus. PENTING: pola dan salin selalu PRATINJAU dulu (simpan: false, bawaan); tunjukkan ringkasannya ke user dan baru kirim ulang dengan simpan: true setelah user setuju. Tanggal yang sudah punya absensi TIDAK ditimpa; tool menyebut mana yang dilewati. Status: hadir, izin, sakit, alfa, cuti, libur. Tanggal \"YYYY-MM-DD\" WIB.",
		input: v.object({
			karyawan: v.optional(v.union([v.pipe(v.string(), v.minLength(1), v.maxLength(80)), v.array(v.pipe(v.string(), v.minLength(1), v.maxLength(80)))])),
			semua_karyawan: v.optional(v.boolean()),
			tanggal: v.pipe(v.string(), v.minLength(10), v.maxLength(10)),
			sampai: v.optional(v.pipe(v.string(), v.maxLength(10))),
			status: v.optional(v.picklist([
				"hadir",
				"izin",
				"sakit",
				"alfa",
				"cuti",
				"libur"
			])),
			pola: v.optional(v.array(v.object({
				hari: v.array(v.pipe(v.string(), v.maxLength(10))),
				status: v.picklist([
					"hadir",
					"izin",
					"sakit",
					"alfa",
					"cuti",
					"libur"
				])
			}))),
			salin_dari: v.optional(v.pipe(v.string(), v.maxLength(7))),
			simpan: v.optional(v.boolean()),
			jam_masuk: v.optional(v.pipe(v.string(), v.maxLength(5))),
			jam_keluar: v.optional(v.pipe(v.string(), v.maxLength(5))),
			lembur_menit: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(1440))),
			catatan: v.optional(v.pipe(v.string(), v.maxLength(200)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const daftarNama = data.semua_karyawan || !data.karyawan ? daftarKaryawan(pengguna.usaha_id, true).map((k) => k.nama) : Array.isArray(data.karyawan) ? data.karyawan : [data.karyawan];
				if (data.semua_karyawan === true || !data.karyawan || Array.isArray(data.karyawan) || (data.pola?.length ?? 0) > 0 || Boolean(data.salin_dari)) {
					const karyawan = daftarNama.map((nama) => cariKaryawanWajib(pengguna.usaha_id, nama));
					const butuhPratinjau = (data.pola?.length ?? 0) > 0 || Boolean(data.salin_dari);
					const pola = (data.pola?.length ?? 0) > 0 ? data.pola : [{
						hari: [
							"senin",
							"selasa",
							"rabu",
							"kamis",
							"jumat",
							"sabtu",
							"minggu"
						],
						status: data.status ?? "hadir"
					}];
					const hasil = absensiMassal({
						usahaId: pengguna.usaha_id,
						oleh: jid,
						karyawan,
						dari: data.tanggal,
						sampai: data.sampai ?? data.tanggal,
						pola: data.salin_dari ? void 0 : pola,
						salinDari: data.salin_dari,
						jam_masuk: data.jam_masuk,
						jam_keluar: data.jam_keluar,
						simpan: data.simpan ?? !butuhPratinjau
					});
					return JSON.stringify({
						ok: true,
						pratinjau: !hasil.tersimpan,
						tersimpan: hasil.tersimpan,
						jumlah: hasil.jumlah,
						per_status: hasil.per_status,
						dilewati: hasil.dilewati,
						teks: hasil.teks
					});
				}
				if (daftarNama.length !== 1) throw new BukuError("karyawan_kosong", "Sebut satu karyawan, daftar nama, atau semua_karyawan: true.");
				if (!data.status) throw new BukuError("status_kosong", "Status absensi wajib diisi.");
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, daftarNama[0]);
				const hasil = catatAbsensi({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					karyawan,
					dari: data.tanggal,
					sampai: data.sampai,
					status: data.status,
					jam_masuk: data.jam_masuk,
					jam_keluar: data.jam_keluar,
					lembur_menit: data.lembur_menit,
					catatan: data.catatan
				});
				return JSON.stringify({
					ok: true,
					karyawan: hasil.karyawan.nama,
					jumlah: hasil.jumlah,
					tanggal: hasil.tanggal,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function catatLemburTool(jid) {
	return defineTool({
		name: "catat_lembur",
		description: "Catat lembur karyawan pada satu tanggal, dalam jam (boleh desimal, misalnya 1.5). Pakai saat pemilik/admin menyebut lembur. Tool ini juga menandai hari itu hadir kalau belum ada absensinya. Jangan mengalikan tarif lembur sendiri; jalankan_gaji yang menghitung rupiahnya.",
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			tanggal: v.pipe(v.string(), v.minLength(10), v.maxLength(10)),
			jam: v.pipe(v.number(), v.minValue(.25), v.maxValue(24))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const hasil = catatLembur({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					karyawan,
					tanggal: validasiTanggal(data.tanggal),
					jam: data.jam
				});
				return JSON.stringify({
					ok: true,
					karyawan: hasil.karyawan.nama,
					tanggal: hasil.tanggal,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function catatPinjamanTool(jid) {
	return defineTool({
		name: "catat_pinjaman",
		description: "Catat kasbon/pinjaman karyawan yang akan dipotong dari gaji. Hanya pemilik. Isi pokok pinjaman dan cicilan per bulan (opsional; tanpa cicilan, pinjaman tidak dipotong otomatis). jalankan_gaji memotong cicilan sampai sisanya habis, dan konfirmasi_gaji mengurangi sisa pinjaman. Jangan menghitung sisa sendiri; sebut angka dari tool.",
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			pokok: NOMINAL_POSITIF,
			cicilan_per_bulan: v.optional(NOMINAL),
			tanggal: v.optional(v.pipe(v.string(), v.maxLength(10))),
			keterangan: v.optional(v.pipe(v.string(), v.maxLength(200)))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const hasil = catatPinjaman({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					karyawan,
					pokok: data.pokok,
					cicilan_per_bulan: data.cicilan_per_bulan,
					tanggal: data.tanggal,
					keterangan: data.keterangan
				});
				return JSON.stringify({
					ok: true,
					id: hasil.pinjaman.id,
					karyawan: karyawan.nama,
					pokok: hasil.pinjaman.pokok,
					sisa: hasil.pinjaman.sisa,
					cicilan_per_bulan: hasil.pinjaman.cicilan_per_bulan,
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function jalankanGajiTool(jid) {
	return defineTool({
		name: "jalankan_gaji",
		description: "Hitung pratinjau gaji satu bulan TANPA menyimpan apa pun. Pakai saat pemilik/admin minta \"gaji bulan ini\" atau sebelum finalisasi. Tool menghitung gaji pokok, tunjangan, lembur, potongan absensi, cicilan pinjaman, BPJS karyawan, PPh 21 manual, dan gaji bersih per karyawan, lalu menandai anomali (neto minus, absensi belum lengkap, lembur tinggi). BPJS dan PPh 21 adalah ESTIMASI; jangan menyebutnya hitungan resmi. Bulan \"YYYY-MM\"; kosong berarti bulan berjalan. Setelah ini, minta konfirmasi pemilik sebelum memanggil konfirmasi_gaji. Jangan menghitung ulang angka sendiri.",
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			penyesuaian: v.optional(v.array(v.object({
				karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
				pph21: v.optional(NOMINAL),
				potongan_lain: v.optional(NOMINAL)
			})))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const { penyesuaian, tidak_dikenal } = bacaPenyesuaian(pengguna.usaha_id, data.penyesuaian);
				const sudah = payrollPeriode(pengguna.usaha_id, periode);
				if (sudah) {
					const baris = barisPayroll(sudah.id);
					return JSON.stringify({
						ok: true,
						periode,
						sudah_final: true,
						nomor: sudah.nomor,
						total_bruto: sudah.total_bruto,
						total_neto: sudah.total_neto,
						baris: baris.map((b) => ({
							nama: b.nama,
							bruto: b.bruto,
							neto: b.neto,
							pph21: b.pph21,
							bpjs_karyawan: b.bpjs_karyawan
						})),
						teks: `Gaji ${bulanPanjang(periode)} sudah difinalkan sebagai ${sudah.nomor}. Bruto ${rupiah(sudah.total_bruto)}, neto ${rupiah(sudah.total_neto)}. Gaji final tidak dihitung ulang.`
					});
				}
				const hasil = hitungGaji({
					usahaId: pengguna.usaha_id,
					periode,
					penyesuaian
				});
				return JSON.stringify({
					ok: true,
					periode: hasil.periode,
					sudah_final: false,
					hari_kerja: hasil.hari_kerja,
					baris: hasil.baris.map((b) => ({
						nama: b.nama,
						tipe: b.tipe,
						hari_hadir: b.hari_hadir,
						hari_alfa: b.hari_alfa,
						jam_lembur: b.jam_lembur,
						jam_kerja: b.jam_kerja,
						gaji_pokok: b.gaji_pokok,
						tunjangan: b.tunjangan,
						tunjangan_harian: b.tunjangan_harian,
						lembur: b.lembur,
						bruto: b.bruto,
						potongan_absensi: b.potongan_absensi,
						pinjaman: b.pinjaman,
						bpjs_karyawan: b.bpjs_karyawan,
						pph21: b.pph21,
						potongan_lain: b.potongan_lain,
						neto: b.neto,
						rincian: b.rincian,
						catatan: b.catatan
					})),
					total_bruto: hasil.total_bruto,
					total_potongan: hasil.total_potongan,
					total_neto: hasil.total_neto,
					total_bpjs_pemberi: hasil.total_bpjs_pemberi,
					anomali: hasil.anomali,
					...tidak_dikenal.length > 0 ? { penyesuaian_tidak_dikenal: tidak_dikenal } : {},
					catatan_estimasi: "BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi dan bukan bukti kepatuhan pajak.",
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function aturGajiTool(jid) {
	return defineTool({
		name: "atur_gaji",
		description: "Atur angka pengaturan gaji untuk buku ini: gaji_hari_kerja (pembagi potongan alfa, default 25), gaji_batas_upah_bpjs (batas upah BPJS, default 10000000), dan tunjangan_harian (tunjangan rupiah per hari hadir, default 0). Hanya pemilik. Isi hanya yang berubah. Angka baru langsung dipakai jalankan_gaji berikutnya. Jangan mengarang nilai; tanya pemilik.",
		input: v.object({
			gaji_hari_kerja: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(31))),
			gaji_batas_upah_bpjs: v.optional(NOMINAL_POSITIF),
			tunjangan_harian: v.optional(NOMINAL)
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const isi = [];
				if (data.gaji_hari_kerja !== void 0) isi.push(["gaji_hari_kerja", data.gaji_hari_kerja]);
				if (data.gaji_batas_upah_bpjs !== void 0) isi.push(["gaji_batas_upah_bpjs", data.gaji_batas_upah_bpjs]);
				if (data.tunjangan_harian !== void 0) isi.push(["tunjangan_harian", data.tunjangan_harian]);
				if (isi.length === 0) throw new BukuError("tidak_ada_perubahan", "Tidak ada angka yang diisi. Sebut minimal satu: gaji_hari_kerja, gaji_batas_upah_bpjs, atau tunjangan_harian.");
				for (const [kunci, nilai] of isi) simpanPengaturan(pengguna.usaha_id, kunci, String(nilai));
				const angka = (kunci, bawaan) => {
					const teks = String(bacaPengaturan(pengguna.usaha_id, kunci) ?? "").trim();
					if (teks === "") return bawaan;
					const n = Number(teks);
					return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : bawaan;
				};
				return JSON.stringify({
					ok: true,
					gaji_hari_kerja: angka("gaji_hari_kerja", 25),
					gaji_batas_upah_bpjs: angka("gaji_batas_upah_bpjs", 1e7),
					tunjangan_harian: angka("tunjangan_harian", 0),
					teks: `Pengaturan gaji disimpan: ${isi.map(([kunci, nilai]) => `${kunci} = ${nilai}`).join(", ")}. Angka baru berlaku di jalankan_gaji berikutnya.`
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function konfirmasiGajiTool(jid) {
	return defineTool({
		name: "konfirmasi_gaji",
		description: "Finalkan gaji satu bulan dan posting jurnalnya. HANYA pemilik, dan hanya setelah pemilik menyatakan setuju atas pratinjau. Tool menghitung ulang dengan argumen yang sama seperti jalankan_gaji, menulis rincian gaji, lalu membuat satu jurnal gaji yang balance. Setelah final, gaji bulan itu tidak bisa diubah; kekeliruan diselesaikan lewat penyesuaian di periode berikutnya. Jangan memanggil tanpa persetujuan tegas pemilik, dan jangan menjanjikan bahwa pajak sudah benar: BPJS dan PPh 21 tetap estimasi.",
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			penyesuaian: v.optional(v.array(v.object({
				karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
				pph21: v.optional(NOMINAL),
				potongan_lain: v.optional(NOMINAL)
			})))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const { penyesuaian } = bacaPenyesuaian(pengguna.usaha_id, data.penyesuaian);
				const hasil = konfirmasiGaji({
					usahaId: pengguna.usaha_id,
					oleh: jid,
					periode,
					penyesuaian
				});
				return JSON.stringify({
					ok: true,
					periode: hasil.payroll.periode,
					nomor: hasil.payroll.nomor,
					jurnal: hasil.jurnal.nomor,
					jumlah_karyawan: hasil.baris.length,
					total_bruto: hasil.payroll.total_bruto,
					total_potongan: hasil.payroll.total_potongan,
					total_neto: hasil.payroll.total_neto,
					catatan_estimasi: "BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi dan bukan bukti kepatuhan pajak.",
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function rekapGajiTool(jid) {
	return defineTool({
		name: "rekap_gaji",
		description: "Tampilkan ringkasan gaji satu bulan: per karyawan neto, total bruto, total potongan, dan total neto. Pakai saat pemilik/admin bertanya \"total gaji bulan ini\" atau ingin melihat gaji yang sudah difinalkan. Kalau bulan itu belum difinalkan, hasilnya adalah pratinjau. Sebut angkanya apa adanya; jangan menjumlah sendiri.",
		input: v.object({ periode: v.optional(v.pipe(v.string(), v.maxLength(7))) }),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const hasil = rekapGaji(pengguna.usaha_id, periode);
				return JSON.stringify({
					ok: true,
					periode: hasil.periode,
					final: hasil.final,
					nomor: hasil.nomor,
					total_bruto: hasil.total_bruto,
					total_potongan: hasil.total_potongan,
					total_neto: hasil.total_neto,
					baris: hasil.baris.map((b) => ({
						nama: b.nama,
						neto: b.neto
					})),
					teks: hasil.teks
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function eksporGajiTool(jid) {
	return defineTool({
		name: "ekspor_gaji",
		description: "Buat file rekap gaji satu bulan (XLSX, PDF, atau CSV) berisi tabel semua karyawan: nama, hadir, alfa, lembur, gaji pokok, tunjangan, bruto, potongan, neto, dan baris TOTAL, lalu masukkan ke antrean kirim ke nomor pemilik/admin yang meminta. Angkanya sama persis dengan rekap_gaji; kalau bulan belum difinalkan judul file bertanda PRATINJAU. Pakai saat user minta \"Excel rekap gaji\", \"rekap gaji PDF\", atau file gaji untuk akuntan. Bukan untuk slip per karyawan (pakai slip_gaji). Setelah berhasil sebut nama file dari tool; jangan bilang sudah diterima.",
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist([
				"xlsx",
				"pdf",
				"csv"
			]))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const periode = periodeAtauBulanIni(data.periode);
				const format = data.format ?? "xlsx";
				if (format !== "xlsx" && format !== "pdf" && format !== "csv") throw new BukuError("format_tidak_didukung", "Rekap gaji hanya bisa XLSX, PDF, atau CSV.");
				const hasil = await buatEkspor({
					usaha: {
						id: pengguna.usaha_id,
						nama: pengguna.usaha.nama
					},
					jenis: "rekap_gaji",
					format,
					dari: `${periode}-01`,
					sampai: akhirBulan(`${periode}-01`)
				});
				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: "dokumen",
					nama: hasil.berkas.nama,
					teks: `${hasil.dokumen.judul} ${hasil.dokumen.periode}`
				});
				const pratinjau = hasil.dokumen.judul.includes("PRATINJAU");
				return JSON.stringify({
					ok: true,
					periode,
					final: !pratinjau,
					pratinjau,
					format,
					nama_berkas: hasil.berkas.nama,
					ukuran: hasil.berkas.ukuran,
					antrean_id: antrean.id,
					teks: `${hasil.teks} Nama berkasnya ${hasil.berkas.nama}.`
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
async function siapkanSlip(pengguna, karyawan, periode, format) {
	const payroll = payrollPeriode(pengguna.usaha_id, periode);
	if (!payroll) throw new BukuError("belum_final", `Gaji ${bulanPanjang(periode)} belum difinalkan. Jalankan dan finalkan gaji dulu sebelum membuat slip.`);
	const baris = barisPayroll(payroll.id).find((b) => b.karyawan_id === karyawan.id);
	if (!baris) throw new BukuError("baris_tidak_ada", `${karyawan.nama} tidak ada di rincian gaji ${bulanPanjang(periode)}.`);
	const dok = dokumenSlipGaji({
		namaUsaha: pengguna.usaha.nama,
		nama: karyawan.nama,
		jabatan: karyawan.jabatan,
		nip: karyawan.nip,
		periode,
		nomorPayroll: payroll.nomor
	}, {
		karyawan_id: karyawan.id,
		nama: karyawan.nama,
		hari_hadir: baris.hari_hadir,
		hari_alfa: baris.hari_alfa,
		jam_lembur: baris.jam_lembur,
		menit_lembur: baris.jam_lembur * 60,
		gaji_pokok: baris.gaji_pokok,
		tunjangan: baris.tunjangan,
		tunjangan_harian: baris.tunjangan_harian,
		lembur: baris.lembur,
		bruto: baris.bruto,
		potongan_absensi: baris.potongan_absensi,
		pinjaman: baris.pinjaman,
		bpjs_karyawan: baris.bpjs_karyawan,
		bpjs_pemberi: baris.bpjs_pemberi,
		pph21: baris.pph21,
		potongan_lain: baris.potongan_lain,
		neto: baris.neto,
		catatan: baris.catatan ? baris.catatan.split("; ").filter(Boolean) : []
	});
	return {
		payroll,
		baris,
		dok,
		hasil: await buatSlip(pengguna.usaha_id, dok, format)
	};
}
function slipGajiTool(jid) {
	return defineTool({
		name: "slip_gaji",
		description: "Buat slip gaji PDF atau PNG untuk satu karyawan pada bulan yang sudah difinalkan, lalu masukkan ke antrean kirim ke nomor pemilik/admin yang meminta (BUKAN ke karyawan). Pakai saat pemilik/admin minta slip untuk dilihat atau diteruskan sendiri. Untuk mengirim ke karyawan, pakai kirim_slip. Kalau bulan belum difinalkan, tool menolak. Sebut nama file dari tool; jangan mengarang isi slip.",
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist(["pdf", "png"]))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksKeuangan(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const periode = periodeAtauBulanIni(data.periode);
				const format = data.format ?? "pdf";
				const { hasil } = await siapkanSlip(pengguna, karyawan, periode, format);
				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: format === "png" ? "gambar" : "dokumen",
					nama: hasil.berkas.nama,
					teks: `Slip gaji ${karyawan.nama} â€” ${bulanPanjang(periode)}`
				});
				return JSON.stringify({
					ok: true,
					karyawan: karyawan.nama,
					periode,
					format,
					nama_berkas: hasil.berkas.nama,
					ukuran: hasil.berkas.ukuran,
					antrean_id: antrean.id,
					catatan_estimasi: "BPJS dan PPh 21 di slip adalah estimasi, bukan hitungan resmi.",
					teks: `Slip gaji ${karyawan.nama} ${bulanPanjang(periode)} siap (${format.toUpperCase()}). File ${hasil.berkas.nama} masuk antrean kirim.`
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function kirimSlipTool(jid) {
	return defineTool({
		name: "kirim_slip",
		description: "Kirim slip gaji ke nomor WhatsApp karyawan itu sendiri. Hanya pemilik. Tool menolak kalau karyawan belum punya nomor atau nomornya belum terverifikasi â€” slip tidak boleh dikirim ke nomor yang belum memverifikasi kode. Slip tidak memuat nomor rekening. Kalau belum tahu siapa yang sudah terverifikasi, panggil daftar_karyawan dulu. Sebut nama karyawan dan bahwa slip masuk antrean kirim; jangan bilang sudah diterima.",
		input: v.object({
			karyawan: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist(["pdf", "png"]))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const karyawan = cariKaryawanWajib(pengguna.usaha_id, data.karyawan);
				const periode = periodeAtauBulanIni(data.periode);
				if (!karyawan.jid) throw new BukuError("nomor_belum_ada", `${karyawan.nama} belum punya nomor WhatsApp terdaftar. Tambahkan nomornya dengan ubah_karyawan.`);
				if (!statusVerifikasi(pengguna.usaha_id, karyawan.jid)) throw new BukuError("belum_terverifikasi", `Nomor ${karyawan.nama} belum terverifikasi. Slip hanya dikirim ke nomor yang sudah memverifikasi kode; minta karyawan itu menghubungi bot dan memasukkan kodenya.`);
				const format = data.format ?? "pdf";
				const { hasil } = await siapkanSlip(pengguna, karyawan, periode, format);
				const antrean = antreBerkas(karyawan.jid, {
					berkas: hasil.berkas.berkas,
					jenis: format === "png" ? "gambar" : "dokumen",
					nama: hasil.berkas.nama,
					teks: `Slip gaji ${bulanPanjang(periode)}`
				});
				return JSON.stringify({
					ok: true,
					karyawan: karyawan.nama,
					periode,
					format,
					nama_berkas: hasil.berkas.nama,
					antrean_id: antrean.id,
					catatan_estimasi: "BPJS dan PPh 21 di slip adalah estimasi, bukan hitungan resmi.",
					teks: `Slip gaji ${karyawan.nama} ${bulanPanjang(periode)} masuk antrean kirim ke nomor karyawan yang sudah terverifikasi.`
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function slipSayaTool(jid) {
	return defineTool({
		name: "slip_saya",
		description: "Tampilkan slip gaji milik nomor ini sendiri untuk satu bulan, atau minta file slip dikirim ke chat ini. Hanya untuk karyawan yang sudah terverifikasi. Jangan pernah memakai tool ini untuk melihat gaji orang lain; kalau user bertanya gaji karyawan lain, jelaskan bahwa itu hanya bisa dilihat pemilik. Bulan \"YYYY-MM\"; kosong berarti bulan terakhir yang sudah difinalkan.",
		input: v.object({
			periode: v.optional(v.pipe(v.string(), v.maxLength(7))),
			format: v.optional(v.picklist(["pdf", "png"]))
		}),
		async run({ data }) {
			try {
				const pengguna = peranBuku(jid);
				if (!pengguna) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di pembukuan usaha mana pun.");
				const karyawan = karyawanDariJid(pengguna.usaha_id, jid);
				if (!karyawan) throw new BukuError("karyawan_tidak_ada", "Nomor ini belum terdaftar sebagai karyawan, jadi belum ada slip untuknya.");
				if (!statusVerifikasi(pengguna.usaha_id, jid)) throw new BukuError("belum_terverifikasi", "Nomor ini belum terverifikasi. Minta kode verifikasi dulu, lalu masukkan 6 angkanya.");
				const periode = data.periode ? validasiBulan(data.periode) : daftarPayroll(pengguna.usaha_id, 1)[0]?.periode ?? tanggalWib().slice(0, 7);
				const payroll = payrollPeriode(pengguna.usaha_id, periode);
				if (!payroll) throw new BukuError("belum_final", `Gaji ${bulanPanjang(periode)} belum difinalkan, jadi slip belum tersedia.`);
				const baris = barisPayrollKaryawan(pengguna.usaha_id, karyawan.id, periode);
				if (!baris) throw new BukuError("baris_tidak_ada", `Tidak ada rincian gaji untuk nomor ini pada ${bulanPanjang(periode)}.`);
				const identitas = {
					namaUsaha: pengguna.usaha.nama,
					nama: karyawan.nama,
					jabatan: karyawan.jabatan,
					nip: karyawan.nip,
					periode,
					nomorPayroll: payroll.nomor
				};
				if (!data.format) {
					const barisGaji = {
						karyawan_id: karyawan.id,
						nama: karyawan.nama,
						hari_hadir: baris.baris.hari_hadir,
						hari_alfa: baris.baris.hari_alfa,
						jam_lembur: baris.baris.jam_lembur,
						menit_lembur: baris.baris.jam_lembur * 60,
						gaji_pokok: baris.baris.gaji_pokok,
						tunjangan: baris.baris.tunjangan,
						tunjangan_harian: baris.baris.tunjangan_harian,
						lembur: baris.baris.lembur,
						bruto: baris.baris.bruto,
						potongan_absensi: baris.baris.potongan_absensi,
						pinjaman: baris.baris.pinjaman,
						bpjs_karyawan: baris.baris.bpjs_karyawan,
						bpjs_pemberi: baris.baris.bpjs_pemberi,
						pph21: baris.baris.pph21,
						potongan_lain: baris.baris.potongan_lain,
						neto: baris.baris.neto,
						catatan: baris.baris.catatan ? baris.baris.catatan.split("; ").filter(Boolean) : []
					};
					return JSON.stringify({
						ok: true,
						periode,
						nama: karyawan.nama,
						bruto: baris.baris.bruto,
						potongan: baris.baris.bruto - baris.baris.neto,
						neto: baris.baris.neto,
						catatan_estimasi: "BPJS dan PPh 21 adalah estimasi, bukan hitungan resmi.",
						teks: teksSlip(identitas, barisGaji)
					});
				}
				const format = data.format;
				const { hasil } = await siapkanSlip(pengguna, karyawan, periode, format);
				const antrean = antreBerkas(jid, {
					berkas: hasil.berkas.berkas,
					jenis: format === "png" ? "gambar" : "dokumen",
					nama: hasil.berkas.nama,
					teks: `Slip gaji ${bulanPanjang(periode)}`
				});
				return JSON.stringify({
					ok: true,
					periode,
					format,
					nama_berkas: hasil.berkas.nama,
					antrean_id: antrean.id,
					catatan_estimasi: "BPJS dan PPh 21 di slip adalah estimasi, bukan hitungan resmi.",
					teks: `Slip gaji ${bulanPanjang(periode)} siap dan masuk antrean kirim ke chat ini.`
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function pinjamanSayaTool(jid) {
	return defineTool({
		name: "pinjaman_saya",
		description: "Tampilkan sisa pinjaman/kasbon milik nomor ini sendiri beserta cicilannya. Hanya untuk karyawan terverifikasi; jangan menampilkan pinjaman orang lain. Sebut angka dari tool apa adanya.",
		input: v.object({}),
		async run() {
			try {
				const pengguna = peranBuku(jid);
				if (!pengguna) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di pembukuan usaha mana pun.");
				const karyawan = karyawanDariJid(pengguna.usaha_id, jid);
				if (!karyawan) throw new BukuError("karyawan_tidak_ada", "Nomor ini belum terdaftar sebagai karyawan, jadi belum ada pinjaman untuknya.");
				if (!statusVerifikasi(pengguna.usaha_id, jid)) throw new BukuError("belum_terverifikasi", "Nomor ini belum terverifikasi. Minta kode verifikasi dulu, lalu masukkan 6 angkanya.");
				const daftar = pinjamanAktif(karyawan.id);
				const sisa = totalSisaPinjaman(karyawan.id);
				return JSON.stringify({
					ok: true,
					nama: karyawan.nama,
					sisa_total: sisa,
					jumlah_pinjaman: daftar.length,
					pinjaman: daftar.map((p) => ({
						tanggal: p.tanggal,
						pokok: p.pokok,
						sisa: p.sisa,
						cicilan_per_bulan: p.cicilan_per_bulan
					})),
					teks: daftar.length === 0 ? "Tidak ada pinjaman aktif atas nama nomor ini." : [`Sisa pinjaman: ${rupiah(sisa)}.`, ...daftar.map((p) => `- ${p.tanggal}: pokok ${rupiah(p.pokok)}, sisa ${rupiah(p.sisa)}, cicilan ${rupiah(p.cicilan_per_bulan)} per bulan`)].join("\n")
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
function verifikasiKaryawanTool(jid) {
	return defineTool({
		name: "verifikasi_karyawan",
		description: "Cocokkan kode 6 digit yang dikirim ke nomor ini. Dipakai karyawan untuk membuktikan bahwa nomor WhatsApp ini benar miliknya, sehingga slip gaji boleh dikirim. Tanpa argumen: tool mengirim kode baru ke chat ini. Dengan argumen kode: tool mencocokkan kode itu. Kode berlaku 48 jam dan maksimal 3 percobaan. Jangan menebak kode dan jangan meminta kode orang lain; kalau user bukan pemilik nomor karyawan itu, jelaskan bahwa verifikasi harus dilakukan dari nomor karyawan sendiri.",
		input: v.object({ kode: v.optional(v.pipe(v.string(), v.maxLength(12))) }),
		async run({ data }) {
			try {
				const pengguna = peranBuku(jid);
				if (!pengguna) throw new BukuError("belum_terdaftar", "Nomor ini belum terdaftar di pembukuan usaha mana pun.");
				if (data.kode?.trim()) {
					const hasil = verifikasiKode(pengguna.usaha_id, jid, data.kode);
					return JSON.stringify({
						ok: hasil.berhasil,
						terverifikasi: hasil.berhasil,
						...hasil.sisa_percobaan !== void 0 ? { sisa_percobaan: hasil.sisa_percobaan } : {},
						...hasil.berhasil ? {} : {
							kode: "kode_tidak_cocok",
							alasan: hasil.teks
						},
						teks: hasil.teks
					});
				}
				const { kode, hasil } = buatKodeVerifikasi(pengguna.usaha_id, jid);
				if (!hasil.terkirim || !kode) return JSON.stringify({
					ok: false,
					kode: "tunggu",
					alasan: hasil.teks,
					...hasil.sisa_detik !== void 0 ? { sisa_detik: hasil.sisa_detik } : {},
					teks: hasil.teks
				});
				antreKirim(jid, `Kode verifikasi kamu: ${kode}\nBerlaku 48 jam. Jangan berikan kode ini ke siapa pun.`);
				return JSON.stringify({
					ok: true,
					terkirim: true,
					kedaluwarsa: hasil.kedaluwarsa,
					teks: "Kode verifikasi sudah dikirim ke chat ini. Masukkan 6 angka dari pesan itu untuk menyelesaikan verifikasi."
				});
			} catch (error) {
				return galatBisnis(error);
			}
		}
	});
}
// src/tools/search.ts
var PANJANG_CUPLIKAN = 400;
function rapikan(teks) {
	return teks.replace(/\s+/g, " ").trim();
}
function potong$2(teks, batas) {
	const bersih = rapikan(teks);
	return bersih.length > batas ? `${bersih.slice(0, batas).trimEnd()}...` : bersih;
}
function uraiTeks(teks, batas) {
	const hasil = [];
	const potongan = teks.split(/(?=^\[\d+\]\s*Title:)/m);
	for (const bagian of potongan) {
		if (hasil.length >= batas) break;
		const judul = bagian.match(/^\[\d+\]\s*Title:\s*(.+)$/m);
		const url = bagian.match(/^\[\d+\]\s*URL Source:\s*(\S+)/m);
		if (!url?.[1]) continue;
		if (!/^https?:\/\//i.test(url[1])) continue;
		const deskripsi = bagian.match(/^\[\d+\]\s*Description:\s*([\s\S]*?)(?=\n\[\d+\]\s|\n\s*\n|$)/m);
		hasil.push({
			url: url[1],
			judul: judul ? rapikan(judul[1]).slice(0, 200) : url[1],
			cuplikan: deskripsi ? potong$2(deskripsi[1], PANJANG_CUPLIKAN) : ""
		});
	}
	return hasil;
}
function uraiJson(teks, batas) {
	let data;
	try {
		data = JSON.parse(teks);
	} catch {
		return [];
	}
	const daftar = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
	const hasil = [];
	for (const item of daftar) {
		if (hasil.length >= batas) break;
		if (!item || typeof item !== "object") continue;
		const { title, url, description } = item;
		if (typeof url !== "string" || !/^https?:\/\//i.test(url)) continue;
		hasil.push({
			url,
			judul: typeof title === "string" && title.trim().length > 0 ? rapikan(title).slice(0, 200) : url,
			cuplikan: typeof description === "string" ? potong$2(description, PANJANG_CUPLIKAN) : ""
		});
	}
	return hasil;
}
async function cariWeb(kueri, batas, signal, log) {
	if (!kunciJina()) return {
		kueri,
		hasil: [],
		sumber: "jina",
		keadaan: "kunci_tidak_valid",
		catatan: "JINA_API_KEY belum diisi di environment, jadi pencarian tidak bisa dijalankan. Isi JINA_API_KEY di .env lalu restart."
	};
	try {
		const { status, teks, tipe } = await ambilJina(`${JINA_CARI}${encodeURIComponent(kueri)}`, { signal });
		if (status < 200 || status >= 300) {
			const pesan = pesanErrorJina(teks);
			log.warn(`[web_search] Jina membalas ${status}: ${pesan}`);
			return {
				kueri,
				hasil: [],
				sumber: "jina",
				keadaan: klasifikasiStatus(status, pesan),
				catatan: `Jina menolak pencarian (status ${status}): ${pesan}`
			};
		}
		const hasil = uraiTeks(teks, batas);
		const cadangan = hasil.length > 0 ? hasil : uraiJson(teks, batas);
		if (cadangan.length === 0) {
			log.warn("[web_search] Jina membalas tanpa hasil yang bisa dibaca");
			return {
				kueri,
				hasil: [],
				sumber: "jina",
				keadaan: "kosong",
				catatan: `Jina membalas tanpa hasil yang bisa dibaca untuk kueri ini. Cuplikan balasan: ${potong$2(teks, 200) || "kosong"}`
			};
		}
		return {
			kueri,
			hasil: cadangan,
			sumber: "jina"
		};
	} catch (error) {
		const pesan = error instanceof Error ? error.message : String(error);
		log.warn(`[web_search] gagal: ${pesan}`);
		return {
			kueri,
			hasil: [],
			sumber: "jina",
			keadaan: "gangguan",
			catatan: `Pencarian gagal: ${pesan}`
		};
	}
}
var webSearch = defineTool({
	name: "web_search",
	description: "Cari di internet dan kembalikan daftar hasil (judul, URL, cuplikan). Pakai untuk informasi terbaru, berita, harga, jadwal, atau hal yang tidak kamu yakini. Setelah dapat hasil, panggil web_fetch pada URL yang paling relevan untuk membaca isinya.",
	input: v.object({
		query: v.pipe(v.string(), v.minLength(1)),
		jumlah: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10)), 5)
	}),
	run: async ({ data, context, log }) => {
		const jawaban = await cariWeb(data.query, data.jumlah, context.abortSignal, log);
		return JSON.stringify(jawaban);
	}
});
// src/buku/sheets/google.ts
var SCOPE = "https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive";
var URL_TOKEN = "https://oauth2.googleapis.com/token";
var URL_SHEETS = "https://sheets.googleapis.com/v4/spreadsheets";
var URL_DRIVE = "https://www.googleapis.com/drive/v3/files";
var BATAS_MS = 3e4;
var SheetsError = class extends Error {
	kode;
	rincian;
	constructor(kode, pesan, rincian) {
		super(pesan);
		this.name = "SheetsError";
		this.kode = kode;
		this.rincian = rincian;
	}
};
var kredensialCache = null;
var tokenCache;
function sheetsAktif() {
	if (!/^(1|true|ya)$/i.test(process.env.BUKU_SHEETS?.trim() ?? "")) return false;
	return true;
}
function jedaMenitSheets() {
	const teks = process.env.BUKU_SHEETS_MENIT?.trim();
	if (!teks) return 15;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 0) {
		console.warn(`[sheets] BUKU_SHEETS_MENIT tidak sah (${teks}); memakai 15.`);
		return 15;
	}
	return n;
}
function folderIdSheets() {
	const nilai = process.env.BUKU_SHEETS_FOLDER_ID?.trim();
	if (!nilai) return void 0;
	return (/\/folders\/([A-Za-z0-9_-]+)/.exec(nilai)?.[1] ?? nilai).trim() || void 0;
}
function idSheetsDipaksa() {
	const nilai = process.env.BUKU_SHEETS_ID?.trim();
	if (!nilai) return void 0;
	return (/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(nilai)?.[1] ?? nilai).trim() || void 0;
}
function rapikanKunci(kunci) {
	return kunci.includes("\\n") ? kunci.replace(/\\n/g, "\n") : kunci;
}
function bacaKredensial() {
	if (kredensialCache !== null) {
		if (!kredensialCache) throw new SheetsError("kredensial_kosong", "GOOGLE_SA_JSON belum diisi. Isi berkas .env dengan JSON service account (atau base64-nya).");
		return kredensialCache;
	}
	const mentah = process.env.GOOGLE_SA_JSON?.trim();
	if (!mentah) {
		kredensialCache = void 0;
		throw new SheetsError("kredensial_kosong", "GOOGLE_SA_JSON belum diisi. Isi berkas .env dengan JSON service account (atau base64-nya).");
	}
	let isi = mentah;
	if (!mentah.startsWith("{")) isi = Buffer.from(mentah, "base64").toString("utf8");
	let data;
	try {
		data = JSON.parse(isi);
	} catch {
		kredensialCache = void 0;
		throw new SheetsError("kredensial_rusak", "GOOGLE_SA_JSON tidak bisa dibaca sebagai JSON. Kalau diisi di berkas .env, tempel base64-nya (SATU baris); JSON berbaris-baris akan terpotong di baris pertama.");
	}
	const email = typeof data.client_email === "string" ? data.client_email.trim() : "";
	const kunci = typeof data.private_key === "string" ? rapikanKunci(data.private_key) : "";
	if (!email || !kunci.includes("BEGIN PRIVATE KEY")) {
		kredensialCache = void 0;
		throw new SheetsError("kredensial_rusak", "GOOGLE_SA_JSON tidak memuat client_email dan private_key yang sah. Pastikan memakai berkas JSON kunci service account, bukan kunci OAuth lain.");
	}
	const hasil = {
		client_email: email,
		private_key: kunci,
		token_uri: typeof data.token_uri === "string" && data.token_uri.trim() ? data.token_uri.trim() : URL_TOKEN
	};
	kredensialCache = hasil;
	return hasil;
}
function emailServiceAccount() {
	try {
		return bacaKredensial().client_email;
	} catch {
		return;
	}
}
function b64url(teks) {
	return Buffer.from(teks, "utf8").toString("base64url");
}
function buatJwt(kred, sekarangDetik) {
	const kepala = {
		alg: "RS256",
		typ: "JWT"
	};
	const klaim = {
		iss: kred.client_email,
		scope: SCOPE,
		aud: kred.token_uri,
		iat: sekarangDetik,
		exp: sekarangDetik + 3600
	};
	const isi = `${b64url(JSON.stringify(kepala))}.${b64url(JSON.stringify(klaim))}`;
	return `${isi}.${createSign("RSA-SHA256").update(isi).sign(kred.private_key).toString("base64url")}`;
}
async function ambilToken() {
	if (tokenCache && tokenCache.kedaluwarsa > Date.now() + 6e4) return tokenCache.token;
	const kred = bacaKredensial();
	const sekarang = Math.floor(Date.now() / 1e3);
	let jwt;
	try {
		jwt = buatJwt(kred, sekarang);
	} catch (error) {
		throw new SheetsError("kredensial_rusak", `Private key service account tidak bisa dipakai menandatangani permintaan: ${error instanceof Error ? error.message : String(error)}`);
	}
	let res;
	try {
		res = await fetch(kred.token_uri, {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			body: new URLSearchParams({
				grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
				assertion: jwt
			}).toString(),
			signal: AbortSignal.timeout(BATAS_MS)
		});
	} catch (error) {
		throw new SheetsError("jaringan", `Tidak bisa menghubungi Google (${error instanceof Error ? error.message : String(error)}). Periksa koneksi server.`);
	}
	const teks = await res.text();
	if (!res.ok) throw new SheetsError("kredensial_salah", `Google menolak kredensial service account (HTTP ${res.status}). Pastikan client_email dan private_key berasal dari berkas JSON yang sama, dan jam server benar.`, { balasan: teks.slice(0, 300) });
	let isi;
	try {
		isi = JSON.parse(teks);
	} catch {
		throw new SheetsError("galat_google", "Balasan token dari Google tidak bisa dibaca.");
	}
	if (!isi.access_token) throw new SheetsError("kredensial_salah", "Google tidak mengembalikan access token.");
	const umur = Number(isi.expires_in ?? 3600);
	tokenCache = {
		token: isi.access_token,
		kedaluwarsa: Date.now() + umur * 1e3
	};
	return isi.access_token;
}
function pesanGalat$1(status, badan) {
	let rinci = badan;
	try {
		const j = JSON.parse(badan);
		if (j.error?.message) rinci = j.error.message;
	} catch {}
	if (status === 401) return {
		kode: "kredensial_salah",
		pesan: `Google menolak token (401): ${rinci}`
	};
	if (status === 429) return {
		kode: "batas_laju",
		pesan: "Google membatasi permintaan (429). Sinkron berikutnya akan menyusul; tidak ada data yang hilang."
	};
	if (status === 404) return {
		kode: "tidak_ditemukan",
		pesan: "Spreadsheet atau tab tidak ditemukan. Mungkin berkasnya dihapus atau ID-nya salah."
	};
	if (status === 403) {
		if (/has not been used in project|is disabled|API has not been enabled|accessNotConfigured/i.test(rinci)) return {
			kode: "api_belum_aktif",
			pesan: `API Google belum diaktifkan di project: ${rinci}. Aktifkan "Google Sheets API" dan "Google Drive API" di Google Cloud Console.`
		};
		if (/storage quota|storageQuotaExceeded|does not have storage quota/i.test(rinci)) return {
			kode: "kuota_penuh",
			pesan: "Akun robot tidak punya tempat penyimpanan di Google Drive, jadi tidak bisa membuat spreadsheet baru. Yang perlu dilakukan: buat spreadsheet kosong sendiri di Drive, bagikan ke email service account sebagai Editor, lalu isi BUKU_SHEETS_ID di .env dengan ID spreadsheet itu. Bot akan mengisi spreadsheet tersebut."
		};
		return {
			kode: "tidak_ada_akses",
			pesan: `Service account tidak punya izin (403): ${rinci}. Bagikan spreadsheet atau folder tujuannya ke email service account sebagai Editor.`
		};
	}
	return {
		kode: "galat_google",
		pesan: `Google menolak permintaan (HTTP ${status}): ${rinci}`
	};
}
async function minta(url, init = {}, bolehUlang = true) {
	const token = await ambilToken();
	let res;
	try {
		res = await fetch(url, {
			...init,
			headers: {
				...init.headers ?? {},
				authorization: `Bearer ${token}`,
				...init.body ? { "content-type": "application/json" } : {}
			},
			signal: AbortSignal.timeout(BATAS_MS)
		});
	} catch (error) {
		throw new SheetsError("jaringan", `Tidak bisa menghubungi Google (${error instanceof Error ? error.message : String(error)}).`);
	}
	if (res.status === 401 && bolehUlang) {
		tokenCache = void 0;
		return minta(url, init, false);
	}
	const teks = await res.text();
	if (!res.ok) {
		const g = pesanGalat$1(res.status, teks);
		throw new SheetsError(g.kode, g.pesan, { status: res.status });
	}
	if (!teks) return {};
	try {
		return JSON.parse(teks);
	} catch {
		throw new SheetsError("galat_google", "Balasan Google tidak bisa dibaca sebagai JSON.");
	}
}
function keInfo(j) {
	const id = String(j.spreadsheetId ?? "");
	return {
		id,
		judul: String(j.properties?.title ?? ""),
		url: String(j.spreadsheetUrl ?? (id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : "")),
		tab: (j.sheets ?? []).map((s) => String(s.properties?.title ?? "")).filter(Boolean)
	};
}
async function buatSpreadsheet(judul, tab, folderId) {
	const body = {
		properties: {
			title: judul,
			locale: "id_ID",
			timeZone: "Asia/Jakarta"
		},
		sheets: tab.map((t) => ({ properties: { title: t } }))
	};
	const info = keInfo(await minta(URL_SHEETS, {
		method: "POST",
		body: JSON.stringify(body)
	}));
	if (!info.id) throw new SheetsError("galat_google", "Google tidak mengembalikan ID spreadsheet.");
	if (folderId) try {
		await pindahkanDrive(info.id, folderId);
	} catch (error) {
		throw new SheetsError("folder_tidak_siap", `Spreadsheet dibuat tetapi gagal dipindah ke folder BUKU_SHEETS_FOLDER_ID (${folderId}): ${error instanceof Error ? error.message : String(error)}. Pastikan folder itu ada dan sudah dibagikan ke email service account sebagai Editor.`, { spreadsheet_id: info.id });
	}
	return info;
}
async function cekSpreadsheetMilikPemilik(id) {
	let info;
	try {
		info = await infoSpreadsheet(id);
	} catch (error) {
		if (error instanceof SheetsError && error.kode === "tidak_ditemukan") throw new SheetsError("tidak_ditemukan", `Spreadsheet dengan ID "${id}" tidak ditemukan. Pastikan ID benar dan berkasnya tidak dihapus.`);
		if (error instanceof SheetsError && error.kode === "tidak_ada_akses") throw new SheetsError("tidak_ada_akses", `Spreadsheet "${id}" tidak bisa dibuka oleh service account. Bagikan berkas itu ke email service account sebagai Editor, lalu jalankan sinkron lagi.`);
		throw error;
	}
	if (!info.id) throw new SheetsError("tidak_ditemukan", `Spreadsheet dengan ID "${id}" tidak bisa dibaca.`);
	return info;
}
async function infoSpreadsheet(id) {
	return keInfo(await minta(`${URL_SHEETS}/${encodeURIComponent(id)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`));
}
async function gantiNamaTab(id, dari, ke) {
	const info = await minta(`${URL_SHEETS}/${encodeURIComponent(id)}?fields=sheets.properties(sheetId,title)`);
	const cari = (judul) => (info.sheets ?? []).find((s) => String(s.properties?.title ?? "") === judul)?.properties?.sheetId;
	const sheetId = cari(dari);
	if (sheetId === void 0 || cari(ke) !== void 0) return false;
	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
		method: "POST",
		body: JSON.stringify({ requests: [{ updateSheetProperties: {
			properties: {
				sheetId,
				title: ke
			},
			fields: "title"
		} }] })
	});
	return true;
}
async function pastikanTab(id, tab) {
	const info = await infoSpreadsheet(id);
	const kurang = tab.filter((t) => !info.tab.includes(t));
	if (kurang.length === 0) return info.tab;
	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}:batchUpdate`, {
		method: "POST",
		body: JSON.stringify({ requests: kurang.map((t) => ({ addSheet: { properties: { title: t } } })) })
	});
	return [...info.tab, ...kurang];
}
function rentang(tab) {
	return encodeURIComponent(`${tab}!A1`);
}
async function tulisTab(id, tab, baris) {
	await kosongkanTab(id, tab);
	if (baris.length === 0) return;
	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}/values/${rentang(tab)}?valueInputOption=RAW`, {
		method: "PUT",
		body: JSON.stringify({ values: baris })
	});
}
async function tambahBaris(id, tab, baris) {
	if (baris.length === 0) return;
	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}/values/${rentang(tab)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
		method: "POST",
		body: JSON.stringify({ values: baris })
	});
}
async function kosongkanTab(id, tab) {
	await minta(`${URL_SHEETS}/${encodeURIComponent(id)}/values/${encodeURIComponent(`${tab}!A:ZZ`)}:clear`, {
		method: "POST",
		body: "{}"
	});
}
async function bacaTab(id, tab) {
	return ((await minta(`${URL_SHEETS}/${encodeURIComponent(id)}/values/${encodeURIComponent(`${tab}!A:ZZ`)}?valueRenderOption=UNFORMATTED_VALUE`)).values ?? []).map((r) => r.map((sel) => sel === null || sel === void 0 ? null : sel));
}
var MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
async function eksporXlsx(id) {
	const token = await ambilToken();
	const url = `${URL_DRIVE}/${encodeURIComponent(id)}/export?mimeType=${encodeURIComponent(MIME_XLSX)}&supportsAllDrives=true`;
	let res;
	try {
		res = await fetch(url, {
			headers: { authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(12e4)
		});
	} catch (error) {
		throw new SheetsError("jaringan", `Tidak bisa mengunduh spreadsheet sebagai .xlsx (${error instanceof Error ? error.message : String(error)}).`);
	}
	if (!res.ok) {
		const teks = await res.text();
		const g = pesanGalat$1(res.status, teks);
		throw new SheetsError(g.kode, g.pesan, { status: res.status });
	}
	const isi = Buffer.from(await res.arrayBuffer());
	if (isi.length === 0) throw new SheetsError("galat_google", "Google mengembalikan berkas .xlsx kosong.");
	return isi;
}
async function bagikanDrive(berkasId, email, peran = "writer") {
	await minta(`${URL_DRIVE}/${encodeURIComponent(berkasId)}/permissions?sendNotificationEmail=false`, {
		method: "POST",
		body: JSON.stringify({
			type: "user",
			role: peran,
			emailAddress: email
		})
	});
}
async function pindahkanDrive(berkasId, folderId) {
	await minta(`${URL_DRIVE}/${encodeURIComponent(berkasId)}?addParents=${encodeURIComponent(folderId)}&supportsAllDrives=true&fields=id,parents`, {
		method: "PATCH",
		body: JSON.stringify({})
	});
}
// src/buku/sheets/penanda.ts
function jalurPenanda() {
	return resolve(process.cwd(), "data", "sheets.json");
}
function bacaSemua$1() {
	const jalur = jalurPenanda();
	if (!existsSync(jalur)) return {};
	try {
		const isi = JSON.parse(readFileSync(jalur, "utf8"));
		if (!isi || typeof isi !== "object" || Array.isArray(isi)) return {};
		return isi;
	} catch {
		return {};
	}
}
function tulisSemua$1(isi) {
	const jalur = jalurPenanda();
	mkdirSync(dirname(jalur), { recursive: true });
	const tmp = `${jalur}.tmp-${process.pid}`;
	writeFileSync(tmp, JSON.stringify(isi, null, 2), "utf8");
	renameSync(tmp, jalur);
}
function bacaPenanda(usahaId) {
	return bacaSemua$1()[String(usahaId)] ?? {};
}
function simpanPenanda(usahaId, ubah) {
	const isi = bacaSemua$1();
	const baru = {
		...isi[String(usahaId)] ?? {},
		...ubah
	};
	isi[String(usahaId)] = baru;
	tulisSemua$1(isi);
	return baru;
}
function hapusPenanda(usahaId, kunci) {
	const isi = bacaSemua$1();
	const lama = isi[String(usahaId)];
	if (!lama) return;
	delete lama[kunci];
	isi[String(usahaId)] = lama;
	tulisSemua$1(isi);
}
// src/buku/sheets/tab.ts
var TAB_DAFTAR = "Daftar";
var TAB_DATA_LAMA = "_data";
var TAB_BUKU_LAMA = "Buku";
var TAB_REKAP_LAMA = "Rekap";
var TAB_STATUS_LAMA = "Status";
var tabData = (usahaId) => `${TAB_DATA_LAMA}#${usahaId}`;
var tabBuku = (usahaId) => `${TAB_BUKU_LAMA}#${usahaId}`;
var tabRekap = (usahaId) => `${TAB_REKAP_LAMA}#${usahaId}`;
var tabStatus = (usahaId) => `${TAB_STATUS_LAMA}#${usahaId}`;
function tabCermin(usahaId) {
	return [
		tabData(usahaId),
		tabBuku(usahaId),
		tabRekap(usahaId),
		tabStatus(usahaId)
	];
}
var AWALAN_ARSIP = "arsip_";
function idDariJudul(judul, awalan) {
	const m = new RegExp(`^${awalan}#(\\d+)$`).exec(judul.trim());
	return m ? Number(m[1]) : null;
}
function idDariTabStatus(judul) {
	return idDariJudul(judul, TAB_STATUS_LAMA);
}
function idDariTabData(judul) {
	return idDariJudul(judul, TAB_DATA_LAMA);
}
function idDariTabBuku(judul) {
	return idDariTabData(judul) ?? idDariTabStatus(judul) ?? idDariJudul(judul, "Buku") ?? idDariJudul(judul, "Rekap") ?? idDariJudul(judul, `arsip__data`) ?? idDariJudul(judul, `arsip_Status`) ?? idDariJudul(judul, `arsip_Buku`) ?? idDariJudul(judul, `arsip_Rekap`);
}
function tabDiarsipkan(judul) {
	return judul.trim().startsWith(AWALAN_ARSIP);
}
function tabDataArsip(usahaId) {
	return `${AWALAN_ARSIP}${tabData(usahaId)}`;
}
function tabBukuArsip(usahaId) {
	return `${AWALAN_ARSIP}${tabBuku(usahaId)}`;
}
function tabRekapArsip(usahaId) {
	return `${AWALAN_ARSIP}${tabRekap(usahaId)}`;
}
function tabStatusArsip(usahaId) {
	return `${AWALAN_ARSIP}${tabStatus(usahaId)}`;
}
// src/buku/sheets/daftar.ts
var JUDUL_DAFTAR = [
	"usaha_id",
	"nama",
	"pemilik_jid",
	"tipe_buku",
	"keadaan",
	"jumlah_jurnal",
	"terakhir_sinkron",
	"tab_data"
];
function susunDaftar(daftar) {
	const hasil = [JUDUL_DAFTAR];
	for (const b of daftar) hasil.push([
		b.usaha_id,
		b.nama,
		b.pemilik_jid,
		b.tipe_buku,
		b.keadaan,
		b.jumlah_jurnal ?? "",
		b.terakhir,
		b.tab_data
	]);
	return hasil;
}
async function bacaDaftar(id, tabTersedia) {
	if (tabTersedia && !tabTersedia.includes("Daftar")) return [];
	let baris;
	try {
		baris = await bacaTab(id, TAB_DAFTAR);
	} catch (error) {
		if (error instanceof SheetsError) return [];
		throw error;
	}
	return uraiDaftar(baris);
}
function keadaanSah(nilai) {
	return [
		"lengkap",
		"tanpa_status",
		"kosong",
		"yatim",
		"arsip"
	].includes(nilai) ? nilai : void 0;
}
function uraiDaftar(baris) {
	const hasil = [];
	const terlihat = /* @__PURE__ */ new Set();
	for (let i = 1; i < baris.length; i += 1) {
		const r = baris[i] ?? [];
		const id = Number(r[0]);
		if (!Number.isInteger(id) || id <= 0 || terlihat.has(id)) continue;
		terlihat.add(id);
		const jurnal = Number(r[5]);
		hasil.push({
			usaha_id: id,
			nama: String(r[1] ?? "").trim(),
			pemilik_jid: String(r[2] ?? "").trim(),
			tipe_buku: String(r[3] ?? "").trim() || "usaha",
			keadaan: keadaanSah(String(r[4] ?? "").trim()) ?? "lengkap",
			jumlah_jurnal: Number.isFinite(jurnal) && String(r[5] ?? "").trim() !== "" ? jurnal : null,
			terakhir: String(r[6] ?? "").trim(),
			tab_data: String(r[7] ?? "").trim() || `_data#${id}`
		});
	}
	return hasil;
}
function daftarDariTab(tabTersedia) {
	const hasil = /* @__PURE__ */ new Map();
	for (const judul of tabTersedia) {
		const arsip = tabDiarsipkan(judul);
		const idData = idDariTabData(judul);
		const idStatus = idDariTabStatus(judul);
		const id = idData ?? idStatus ?? idDariTabBuku(judul);
		if (id === null) continue;
		const ada = hasil.get(id);
		if (ada) {
			if (idData !== null && !ada.tab_data.includes("data")) ada.tab_data = judul;
			if (arsip) ada.keadaan = "arsip";
			continue;
		}
		hasil.set(id, {
			usaha_id: id,
			nama: "",
			pemilik_jid: "",
			tipe_buku: "usaha",
			terakhir: "",
			keadaan: arsip ? "arsip" : idData !== null ? "kosong" : "tanpa_status",
			tab_data: idData !== null ? judul : `_data#${id}`,
			jumlah_jurnal: null
		});
	}
	return [...hasil.values()].sort((a, b) => a.usaha_id - b.usaha_id);
}
function gabungDaftar(dariDaftar, dariTab, database) {
	const db = new Set(database);
	const hasil = /* @__PURE__ */ new Map();
	for (const b of dariTab) hasil.set(b.usaha_id, { ...b });
	for (const b of dariDaftar) {
		const ada = hasil.get(b.usaha_id);
		if (!ada) {
			hasil.set(b.usaha_id, {
				...b,
				keadaan: b.keadaan === "arsip" ? "arsip" : "kosong"
			});
			continue;
		}
		hasil.set(b.usaha_id, {
			...ada,
			nama: b.nama || ada.nama,
			pemilik_jid: b.pemilik_jid || ada.pemilik_jid,
			tipe_buku: b.tipe_buku || ada.tipe_buku,
			terakhir: b.terakhir || ada.terakhir,
			jumlah_jurnal: b.jumlah_jurnal ?? ada.jumlah_jurnal
		});
	}
	for (const b of hasil.values()) {
		if (b.keadaan === "arsip") continue;
		if (!db.has(b.usaha_id)) b.keadaan = "yatim";
	}
	return [...hasil.values()].sort((a, b) => a.usaha_id - b.usaha_id);
}
function uraiStatus(baris) {
	const hasil = {};
	for (const r of baris) {
		const kunci = String(r?.[0] ?? "").trim();
		const nilai = String(r?.[1] ?? "").trim();
		if (!kunci) continue;
		switch (kunci) {
			case "nama":
				hasil.nama = nilai;
				break;
			case "pemilik_jid":
				hasil.pemilik_jid = nilai;
				break;
			case "tipe_buku":
				hasil.tipe_buku = nilai;
				break;
			case "terakhir_sinkron":
				hasil.terakhir = nilai;
				break;
			case "jumlah_jurnal":
				hasil.jumlah_jurnal = Number(nilai);
				break;
			case "jumlah_baris_data":
				hasil.jumlah_baris_data = Number(nilai);
				break;
			case "sidik":
				hasil.sidik = nilai;
				break;
			case "usaha_id": hasil.usaha_id = Number(nilai);
		}
	}
	if (hasil.jumlah_jurnal !== void 0 && !Number.isFinite(hasil.jumlah_jurnal)) delete hasil.jumlah_jurnal;
	return hasil;
}
function lengkapiDariStatus(b, s, adaData) {
	const hasil = {
		...b,
		nama: b.nama || s.nama || "",
		pemilik_jid: b.pemilik_jid || s.pemilik_jid || "",
		tipe_buku: b.tipe_buku || s.tipe_buku || "usaha",
		terakhir: b.terakhir || s.terakhir || "",
		jumlah_jurnal: b.jumlah_jurnal ?? s.jumlah_jurnal ?? null
	};
	if (hasil.keadaan === "arsip" || hasil.keadaan === "yatim") return hasil;
	if (!adaData) {
		hasil.keadaan = "tanpa_status";
		return hasil;
	}
	if (!s.sidik) {
		hasil.keadaan = "tanpa_status";
		return hasil;
	}
	if ((s.jumlah_baris_data ?? 0) === 0) {
		hasil.keadaan = "kosong";
		return hasil;
	}
	hasil.keadaan = "lengkap";
	return hasil;
}
// src/buku/sheets/data-tab.ts
function uraiData(baris) {
	const perTabel = /* @__PURE__ */ new Map();
	let rusak = 0;
	for (let i = 1; i < baris.length; i += 1) {
		const r = baris[i] ?? [];
		const tabel = String(r[0] ?? "").trim();
		const json = String(r[2] ?? "").trim();
		if (!tabel || !json) {
			rusak += 1;
			continue;
		}
		let data;
		try {
			data = JSON.parse(json);
		} catch {
			rusak += 1;
			continue;
		}
		if (!perTabel.has(tabel)) perTabel.set(tabel, []);
		perTabel.get(tabel).push({
			tabel,
			id: String(r[1] ?? ""),
			data
		});
	}
	return {
		perTabel,
		rusak
	};
}
// src/buku/sheets/sinkron.ts
var URUTAN_PULIH = [
	"usaha",
	"pengguna",
	"buku_aktif",
	"akun",
	"kategori",
	"jurnal",
	"jurnal_baris",
	"audit",
	"periode",
	"nomor_urut",
	"pengaturan",
	"jadwal_buku",
	"karyawan",
	"komponen_gaji",
	"absensi",
	"pinjaman",
	"payroll",
	"payroll_baris",
	"faktur",
	"kunci_job"
];
var TAMBAHAN_CERMIN = ["nomor_urut", "kunci_job"];
function tabelCermin() {
	return [...TABEL_SIDIK.pembukuan, ...TAMBAHAN_CERMIN];
}
var LEWAT_INDUK = {
	jurnal_baris: {
		kolom: "jurnal_id",
		induk: "jurnal"
	},
	absensi: {
		kolom: "karyawan_id",
		induk: "karyawan"
	},
	pinjaman: {
		kolom: "karyawan_id",
		induk: "karyawan"
	},
	payroll_baris: {
		kolom: "payroll_id",
		induk: "payroll"
	}
};
var TABEL_GLOBAL = /* @__PURE__ */ new Set(["kunci_job"]);
function tabelGlobal() {
	return TABEL_GLOBAL;
}
function barisUsaha(k, tabel, usahaId) {
	const kolom = kolomTabel(k, tabel);
	if (kolom.length === 0) return [];
	if (tabel === "usaha") return k.prepare("SELECT * FROM usaha WHERE id = ? ORDER BY id").all(usahaId);
	if (kolom.includes("usaha_id")) return k.prepare(`SELECT * FROM ${tabel} WHERE usaha_id = ? ORDER BY rowid`).all(usahaId);
	const lewat = LEWAT_INDUK[tabel];
	if (lewat && kolomTabel(k, lewat.induk).includes("usaha_id")) return k.prepare(`SELECT * FROM ${tabel} WHERE ${lewat.kolom} IN (SELECT id FROM ${lewat.induk} WHERE usaha_id = ?) ORDER BY rowid`).all(usahaId);
	if (TABEL_GLOBAL.has(tabel)) return k.prepare(`SELECT * FROM ${tabel} ORDER BY rowid`).all();
	console.warn(`[sheets] lewati tabel ${tabel}: tidak punya usaha_id maupun induk penyaring.`);
	return [];
}
function jsonAman(b) {
	return JSON.stringify(b, (_k, v) => typeof v === "bigint" ? Number(v) : v);
}
function teksCermin(tabel, id, data) {
	const urut = Object.keys(data).sort();
	const isi = {};
	for (const k of urut) isi[k] = data[k];
	return `${tabel}|${id}|${JSON.stringify(isi, (_k, v) => typeof v === "bigint" ? Number(v) : v)}`;
}
function sidikCermin(dataBaris) {
	const teks = dataBaris.slice(1).map((r) => {
		const tabel = String(r[0] ?? "");
		const id = String(r[1] ?? "");
		const mentah = String(r[2] ?? "");
		try {
			return teksCermin(tabel, id, JSON.parse(mentah));
		} catch {
			return `${tabel}|${id}|${mentah}`;
		}
	}).sort().join("\n");
	return createHash("sha256").update(teks).digest("hex");
}
function potong$1(daftar, ukuran) {
	const hasil = [];
	for (let i = 0; i < daftar.length; i += ukuran) hasil.push(daftar.slice(i, i + ukuran));
	return hasil;
}
function judulSpreadsheet(namaUsaha) {
	return `Pembukuan - ${namaUsaha}`;
}
async function pemilikTabLama(id, info) {
	const adaData = info.tab.includes(TAB_DATA_LAMA);
	const adaStatus = info.tab.includes(TAB_STATUS_LAMA);
	if (!adaData && !adaStatus) return {
		ada: false,
		id: null
	};
	if (adaData) try {
		const usaha = uraiData(await bacaTab(id, "_data")).perTabel.get("usaha") ?? [];
		const kandidat = /* @__PURE__ */ new Set();
		for (const b of usaha) {
			const n = Number(b.data.id);
			if (Number.isInteger(n) && n > 0) kandidat.add(n);
		}
		if (kandidat.size === 1) return {
			ada: true,
			id: [...kandidat][0]
		};
		if (kandidat.size > 1) return {
			ada: true,
			id: null
		};
	} catch {
		return {
			ada: true,
			id: null
		};
	}
	if (adaStatus) try {
		for (const r of await bacaTab(id, TAB_STATUS_LAMA)) {
			if (String(r[0] ?? "").trim() !== "usaha_id") continue;
			const n = Number(r[1]);
			if (Number.isInteger(n) && n > 0) return {
				ada: true,
				id: n
			};
		}
	} catch {
		return {
			ada: true,
			id: null
		};
	}
	return {
		ada: true,
		id: null
	};
}
async function siapkanTab(id, usahaId) {
	const info = await infoSpreadsheet(id);
	const lama = await pemilikTabLama(id, info);
	if (lama.ada && lama.id !== usahaId) {
		console.warn(`[sheets] tab lama di spreadsheet ${id} bukan milik buku ${usahaId} (terbaca: ${lama.id ?? "tidak pasti"}); migrasi dilewati.`);
		await pastikanTab(id, [TAB_DAFTAR, ...tabCermin(usahaId)]);
		return;
	}
	for (const [lama2, baru] of [
		[TAB_DATA_LAMA, tabData(usahaId)],
		[TAB_BUKU_LAMA, tabBuku(usahaId)],
		[TAB_REKAP_LAMA, tabRekap(usahaId)],
		[TAB_STATUS_LAMA, tabStatus(usahaId)]
	]) {
		if (!info.tab.includes(lama2) || info.tab.includes(baru)) continue;
		try {
			await gantiNamaTab(id, lama2, baru);
		} catch (error) {
			console.warn(`[sheets] gagal memindahkan tab lama "${lama2}" ke "${baru}":`, error instanceof Error ? error.message : error);
		}
	}
	await pastikanTab(id, [TAB_DAFTAR, ...tabCermin(usahaId)]);
}
async function susunDaftarLengkap(id, info, usahaId) {
	const k = koneksiBuku();
	const database = daftarUsaha();
	const dariTab = daftarDariTab(info.tab);
	const dariPenanda = [];
	for (const u of database) {
		const penanda = bacaPenanda(u.id);
		if (penanda.id?.trim() !== id) continue;
		const b = k.prepare("SELECT pemilik_jid, tipe_buku FROM usaha WHERE id = ?").get(u.id);
		dariPenanda.push({
			usaha_id: u.id,
			nama: u.nama,
			pemilik_jid: String(b?.pemilik_jid ?? penanda.pemilik_jid ?? "").trim(),
			tipe_buku: String(b?.tipe_buku ?? penanda.tipe_buku ?? "").trim() || "usaha",
			terakhir: penanda.terakhir?.trim() ?? "",
			keadaan: "lengkap",
			tab_data: tabData(u.id),
			jumlah_jurnal: null
		});
	}
	const gabung = gabungDaftar(dariPenanda, dariTab, database.map((u) => u.id));
	const hasil = [];
	for (const b of gabung) {
		if (b.keadaan === "arsip") {
			hasil.push(b);
			continue;
		}
		const adaData = info.tab.includes(tabData(b.usaha_id));
		if (!info.tab.includes(tabStatus(b.usaha_id))) {
			hasil.push({
				...b,
				keadaan: b.keadaan === "yatim" ? "yatim" : "tanpa_status"
			});
			continue;
		}
		try {
			const lengkap = lengkapiDariStatus(b, uraiStatus(await bacaTab(id, tabStatus(b.usaha_id))), adaData);
			hasil.push(b.usaha_id === usahaId ? {
				...lengkap,
				terakhir: waktuIso()
			} : lengkap);
		} catch (error) {
			console.warn(`[sheets] gagal membaca ${tabStatus(b.usaha_id)}:`, error instanceof Error ? error.message : error);
			hasil.push({
				...b,
				keadaan: b.keadaan === "yatim" ? "yatim" : "tanpa_status"
			});
		}
	}
	return hasil.sort((a, b) => a.usaha_id - b.usaha_id);
}
async function tulisDaftar(id, info, usahaId) {
	try {
		await pastikanTab(id, [TAB_DAFTAR]);
		await tulisTab(id, TAB_DAFTAR, susunDaftar(await susunDaftarLengkap(id, info.tab.includes("Daftar") ? info : await infoSpreadsheet(id), usahaId)));
		return true;
	} catch (error) {
		console.warn(`[sheets] gagal menulis tab ${TAB_DAFTAR}:`, error instanceof Error ? error.message : error);
		return false;
	}
}
async function tulisDaftarSekarang(id, usahaId) {
	return await tulisDaftar(id, await infoSpreadsheet(id), usahaId);
}
async function pastikanSpreadsheet(usahaId) {
	const baris = koneksiBuku().prepare("SELECT nama, tipe_buku, pemilik_jid FROM usaha WHERE id = ?").get(usahaId);
	if (!baris?.nama) throw new SheetsError("tidak_ditemukan", `Buku usaha ${usahaId} tidak ada.`);
	const dipaksa = idSheetsDipaksa();
	if (dipaksa) {
		if (bacaPenanda(usahaId).id?.trim() !== dipaksa) {
			await cekSpreadsheetMilikPemilik(dipaksa);
			simpanPenanda(usahaId, {
				id: dipaksa,
				url: `https://docs.google.com/spreadsheets/d/${dipaksa}/edit`
			});
		}
		try {
			await siapkanTab(dipaksa, usahaId);
		} catch (error) {
			if (error instanceof SheetsError && error.kode === "tidak_ditemukan") throw new SheetsError("spreadsheet_hilang", `Spreadsheet BUKU_SHEETS_ID (${dipaksa}) tidak bisa dibuka lagi. Periksa nilainya di .env: kalau berkasnya dihapus atau dipindah, isi dengan ID spreadsheet yang masih ada. Bot TIDAK membuat spreadsheet baru, supaya data tidak terpecah ke dua berkas.`, { spreadsheet_id: dipaksa });
			throw error;
		}
		simpanPenanda(usahaId, {
			pemilik_jid: baris.pemilik_jid ?? "",
			tipe_buku: baris.tipe_buku ?? "usaha",
			nama: baris.nama
		});
		return await infoSpreadsheet(dipaksa);
	}
	const tersimpan = bacaPenanda(usahaId).id?.trim();
	if (tersimpan) try {
		await siapkanTab(tersimpan, usahaId);
		return await infoSpreadsheet(tersimpan);
	} catch (error) {
		if (error instanceof SheetsError && error.kode === "tidak_ditemukan") throw new SheetsError("spreadsheet_hilang", `Spreadsheet ${tersimpan} tidak bisa dibuka lagi (mungkin dihapus atau dipindah). Bot TIDAK membuat spreadsheet baru, supaya data tidak terpecah ke dua berkas. Kalau berkasnya memang sudah tidak ada, jalankan rapikan_sheets dengan aksi "lupakan_spreadsheet", lalu sinkron ulang.`, { spreadsheet_id: tersimpan });
		throw error;
	}
	const info = await buatSpreadsheet(judulSpreadsheet(baris.nama), [TAB_DAFTAR, ...tabCermin(usahaId)], folderIdSheets());
	simpanPenanda(usahaId, {
		id: info.id,
		url: info.url,
		pemilik_jid: baris.pemilik_jid ?? "",
		tipe_buku: baris.tipe_buku ?? "usaha",
		nama: baris.nama
	});
	const bagikan = (process.env.BUKU_SHEETS_BAGIKAN ?? "").split(",").map((s) => s.trim()).filter((s) => s.includes("@"));
	for (const email of bagikan) try {
		await bagikanDrive(info.id, email, "writer");
	} catch (error) {
		console.warn(`[sheets] gagal membagikan spreadsheet ke ${email}:`, error instanceof Error ? error.message : error);
	}
	return info;
}
function spreadsheetTersimpan(usahaId) {
	return bacaPenanda(usahaId).id?.trim() || void 0;
}
function tautanSpreadsheet(usahaId) {
	const url = bacaPenanda(usahaId).url?.trim();
	if (url) return url;
	const id = spreadsheetTersimpan(usahaId);
	return id ? `https://docs.google.com/spreadsheets/d/${id}/edit` : void 0;
}
function terakhirSinkron(usahaId) {
	return bacaPenanda(usahaId).terakhir?.trim() || void 0;
}
function susunBuku(k, usahaId) {
	const hasil = [[
		"tanggal",
		"nomor",
		"keterangan",
		"kode_akun",
		"nama_akun",
		"debit",
		"kredit",
		"jenis"
	]];
	const baris = k.prepare(`SELECT j.tanggal, j.nomor, j.keterangan, a.kode, a.nama AS nama_akun,
			        b.debit, b.kredit, j.jenis
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ?
			 ORDER BY j.tanggal, j.id, b.id`).all(usahaId);
	for (const r of baris) hasil.push([
		String(r.tanggal ?? ""),
		String(r.nomor ?? ""),
		String(r.keterangan ?? ""),
		String(r.kode ?? ""),
		String(r.nama_akun ?? ""),
		Number(r.debit ?? 0),
		Number(r.kredit ?? 0),
		String(r.jenis ?? "")
	]);
	return hasil;
}
function susunRekap(k, usahaId) {
	const hasil = [[
		"bulan",
		"pendapatan",
		"beban",
		"laba_bersih",
		"jumlah_transaksi"
	]];
	const perBulan = k.prepare(`SELECT substr(j.tanggal, 1, 7) AS bulan,
			        COALESCE(SUM(CASE WHEN a.tipe = 'pendapatan' THEN b.kredit - b.debit ELSE 0 END), 0) AS pendapatan,
			        COALESCE(SUM(CASE WHEN a.tipe IN ('beban', 'hpp') THEN b.debit - b.kredit ELSE 0 END), 0) AS beban,
			        COUNT(DISTINCT j.id) AS jumlah
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final'
			 GROUP BY bulan
			 ORDER BY bulan`).all(usahaId);
	for (const r of perBulan) {
		const pendapatan = Number(r.pendapatan ?? 0);
		const beban = Number(r.beban ?? 0);
		hasil.push([
			String(r.bulan ?? ""),
			pendapatan,
			beban,
			pendapatan - beban,
			Number(r.jumlah ?? 0)
		]);
	}
	const kas = k.prepare(`SELECT a.kode, a.nama,
			        COALESCE(SUM(b.debit), 0) - COALESCE(SUM(b.kredit), 0) AS saldo
			 FROM akun a
			 LEFT JOIN jurnal_baris b ON b.akun_id = a.id
			 WHERE a.usaha_id = ? AND a.is_kas = 1
			 GROUP BY a.id
			 ORDER BY a.kode`).all(usahaId);
	hasil.push([
		"",
		"",
		"",
		"",
		""
	]);
	hasil.push([
		"SALDO KAS",
		"",
		"",
		"",
		""
	]);
	let total = 0;
	for (const r of kas) {
		const saldo = Number(r.saldo ?? 0);
		total += saldo;
		hasil.push([
			`${r.kode} ${r.nama}`,
			"",
			"",
			saldo,
			""
		]);
	}
	hasil.push([
		"TOTAL KAS",
		"",
		"",
		total,
		""
	]);
	return hasil;
}
function jumlahJurnal(k, usahaId) {
	const b = k.prepare("SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ?").get(usahaId);
	return Number(b?.n ?? 0);
}
function identitasBuku(k, usahaId) {
	const b = k.prepare("SELECT pemilik_jid, tipe_buku FROM usaha WHERE id = ?").get(usahaId);
	return {
		pemilik_jid: String(b?.pemilik_jid ?? "").trim(),
		tipe_buku: String(b?.tipe_buku ?? "").trim() || "usaha"
	};
}
async function sinkronUsaha(usahaId, opsi = {}) {
	if (!sheetsAktif()) return {
		ok: false,
		usaha_id: usahaId,
		kode: "mati",
		alasan: "Sinkron Sheets dimatikan (BUKU_SHEETS)."
	};
	const k = koneksiBuku();
	const { baris: dataBaris, jumlah: jumlahData } = susunDataCermin(k, usahaId);
	const sidik = sidikCermin(dataBaris);
	const sidikTerakhir = bacaPenanda(usahaId).sidik?.trim();
	if (!opsi.paksa && sidikTerakhir === sidik && spreadsheetTersimpan(usahaId)) return {
		ok: true,
		usaha_id: usahaId,
		dilewati: true,
		sidik,
		terakhir: terakhirSinkron(usahaId),
		url: tautanSpreadsheet(usahaId),
		alasan: "Isi data tidak berubah sejak sinkron terakhir."
	};
	let info;
	try {
		info = await pastikanSpreadsheet(usahaId);
	} catch (error) {
		if (error instanceof SheetsError) return {
			ok: false,
			usaha_id: usahaId,
			kode: error.kode,
			alasan: error.message
		};
		throw error;
	}
	const bukuBaris = susunBuku(k, usahaId);
	const rekapBaris = susunRekap(k, usahaId);
	const terakhir = waktuIso();
	const statusBaris = [
		["kunci", "nilai"],
		["usaha_id", String(usahaId)],
		["nama", String(k.prepare("SELECT nama FROM usaha WHERE id = ?").get(usahaId)?.nama ?? "")],
		["pemilik_jid", String(bacaPenanda(usahaId).pemilik_jid || identitasBuku(k, usahaId).pemilik_jid)],
		["tipe_buku", String(bacaPenanda(usahaId).tipe_buku || identitasBuku(k, usahaId).tipe_buku)],
		["spreadsheet_id", info.id],
		["terakhir_sinkron", terakhir],
		["terakhir_sinkron_wib", tanggalPendek(tanggalWib())],
		["jumlah_baris_data", jumlahData],
		["jumlah_baris_buku", Math.max(0, bukuBaris.length - 1)],
		["jumlah_jurnal", jumlahJurnal(k, usahaId)],
		["sidik", sidik],
		["versi_sheets", "3"],
		["catatan", `Tab ${tabData(usahaId)} adalah salinan lengkap buku ini. Tab ${tabBuku(usahaId)}/${tabRekap(usahaId)} hanya untuk dibaca.`]
	];
	try {
		await kosongkanTab(info.id, tabData(usahaId));
		for (const bagian of potong$1(dataBaris, 500)) await tambahBaris(info.id, tabData(usahaId), bagian);
		await tulisTab(info.id, tabBuku(usahaId), bukuBaris);
		await tulisTab(info.id, tabRekap(usahaId), rekapBaris);
		await tulisTab(info.id, tabStatus(usahaId), statusBaris);
		await tulisDaftar(info.id, info, usahaId);
	} catch (error) {
		if (error instanceof SheetsError) return {
			ok: false,
			usaha_id: usahaId,
			kode: error.kode,
			alasan: error.message,
			spreadsheet_id: info.id,
			url: info.url
		};
		throw error;
	}
	simpanPenanda(usahaId, {
		id: info.id,
		url: info.url,
		terakhir,
		sidik
	});
	return {
		ok: true,
		usaha_id: usahaId,
		spreadsheet_id: info.id,
		url: info.url,
		baris_data: jumlahData,
		baris_buku: Math.max(0, bukuBaris.length - 1),
		sidik,
		terakhir
	};
}
function susunDataCermin(k, usahaId) {
	const dataBaris = [[
		"tabel",
		"id",
		"json"
	]];
	let jumlah = 0;
	for (const nama of tabelCermin()) {
		let isi;
		try {
			isi = barisUsaha(k, nama, usahaId);
		} catch (error) {
			console.warn(`[sheets] lewati tabel ${nama}:`, error instanceof Error ? error.message : error);
			continue;
		}
		for (const b of isi) {
			const id = b.id ?? b.kunci ?? b.jid ?? b.bulan ?? "";
			dataBaris.push([
				nama,
				String(id),
				jsonAman(b)
			]);
			jumlah += 1;
		}
	}
	return {
		baris: dataBaris,
		jumlah
	};
}
function daftarUsaha() {
	return koneksiBuku().prepare("SELECT id, nama FROM usaha ORDER BY id").all();
}
async function bukuDiSpreadsheet(usahaId) {
	const id = spreadsheetTersimpan(usahaId);
	if (!id) return [usahaId];
	const hasil = /* @__PURE__ */ new Set([usahaId]);
	for (const u of daftarUsaha()) if (bacaPenanda(u.id).id?.trim() === id) hasil.add(u.id);
	try {
		for (const b of await bacaDaftar(id)) if (daftarUsaha().some((u) => u.id === b.usaha_id)) hasil.add(b.usaha_id);
	} catch {}
	return [...hasil].sort((a, b) => a - b);
}
async function sinkronSemua(opsi = {}) {
	if (!sheetsAktif()) return [];
	const hasil = [];
	for (const u of daftarUsaha()) try {
		hasil.push(await sinkronUsaha(u.id, opsi));
	} catch (error) {
		hasil.push({
			ok: false,
			usaha_id: u.id,
			kode: "galat",
			alasan: error instanceof Error ? error.message : String(error)
		});
	}
	return hasil;
}
// src/buku/sheets/pulihkan.ts
function akarRestoreSheets() {
	return resolve(dirname(jalurDb("pembukuan")), "restore-sheets");
}
function sidikDariDb(k, usahaId) {
	return sidikCermin(susunDataCermin(k, usahaId).baris);
}
function angka(sel) {
	const n = Number(sel);
	return Number.isFinite(n) ? n : 0;
}
function bacaStatus(baris) {
	const hasil = {};
	for (const r of baris) {
		const kunci = r[0];
		if (typeof kunci !== "string" || !kunci) continue;
		hasil[kunci.trim()] = String(r[1] ?? "").trim();
	}
	return hasil;
}
function jumlahJurnalSekarang(usahaId) {
	return angka(koneksiBuku().prepare("SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ?").get(usahaId)?.n);
}
async function pilihTab(id, usahaId) {
	const info = await infoSpreadsheet(id);
	const baru = {
		data: tabData(usahaId),
		status: tabStatus(usahaId)
	};
	if (info.tab.includes(baru.data) && info.tab.includes(baru.status)) return baru;
	if (info.tab.includes("_data") && info.tab.includes("Status")) return {
		data: TAB_DATA_LAMA,
		status: TAB_STATUS_LAMA
	};
	return baru;
}
async function pratinjauPulihSheet(usahaId, opsi = {}) {
	if (!sheetsAktif()) return {
		ok: false,
		usaha_id: usahaId,
		kode: "mati",
		alasan: "Sinkron Sheets dimatikan (BUKU_SHEETS)."
	};
	const id = opsi.sheetId?.trim() || spreadsheetTersimpan(usahaId);
	if (!id) return {
		ok: false,
		usaha_id: usahaId,
		kode: "belum_pernah_sinkron",
		alasan: "Buku ini belum pernah disinkronkan ke Google Sheets, jadi tidak ada salinan yang bisa dipulihkan."
	};
	let status;
	let data;
	let tab;
	try {
		tab = await pilihTab(id, usahaId);
		[status, data] = await Promise.all([bacaTab(id, tab.status), bacaTab(id, tab.data)]);
	} catch (error) {
		if (error instanceof SheetsError) return {
			ok: false,
			usaha_id: usahaId,
			kode: error.kode,
			alasan: error.message
		};
		throw error;
	}
	const s = bacaStatus(status);
	const { perTabel } = uraiData(data);
	const per_tabel = tabelCermin().map((tabel) => ({
		tabel,
		baris: perTabel.get(tabel)?.length ?? 0
	}));
	const sekarang = { jumlah_jurnal: jumlahJurnalSekarang(usahaId) };
	const sheetJurnal = angka(s.jumlah_jurnal);
	return {
		ok: true,
		usaha_id: usahaId,
		spreadsheet_id: id,
		tab: tab.data,
		sheet: {
			terakhir_sinkron: s.terakhir_sinkron || null,
			jumlah_jurnal: sheetJurnal,
			jumlah_baris_data: angka(s.jumlah_baris_data),
			sidik: s.sidik || null
		},
		sekarang,
		per_tabel,
		lebih_tua: sheetJurnal < sekarang.jumlah_jurnal
	};
}
function buangAnakYatim(k, perTabel) {
	const dibuang = [];
	const dicermin = new Set(tabelCermin());
	for (let putaran = 0; putaran < 3; putaran += 1) {
		let berubah = false;
		for (const tabel of URUTAN_PULIH) {
			const baris = perTabel.get(tabel);
			if (!baris || baris.length === 0) continue;
			let fk;
			try {
				fk = k.prepare(`PRAGMA foreign_key_list(${tabel})`).all();
			} catch {
				continue;
			}
			let sisa = baris;
			for (const f of fk) {
				const kolom = String(f.from ?? "");
				const induk = String(f.table ?? "");
				if (!kolom || !dicermin.has(induk)) continue;
				const idInduk = new Set((perTabel.get(induk) ?? []).map((b) => String(b.data.id ?? "")));
				const sebelum = sisa.length;
				sisa = sisa.filter((b) => {
					const nilai = b.data[kolom];
					if (nilai === null || nilai === void 0) return true;
					return idInduk.has(String(nilai));
				});
				const jumlah = sebelum - sisa.length;
				if (jumlah > 0) {
					dibuang.push({
						tabel,
						induk,
						jumlah
					});
					berubah = true;
				}
			}
			if (sisa.length !== baris.length) perTabel.set(tabel, sisa);
		}
		if (!berubah) break;
	}
	return dibuang;
}
function periksaHitungan(sebelum, status, tab = "_data") {
	if (status.jumlah_baris_data > 0 && sebelum.jumlah_baris !== status.jumlah_baris_data) return `Jumlah baris di tab ${tab} (${sebelum.jumlah_baris}) tidak sama dengan catatan tab Status (${status.jumlah_baris_data}). Ada baris yang hilang atau bertambah setelah sinkron terakhir. Pemulihan dibatalkan.`;
	if (status.jumlah_jurnal > 0 && sebelum.jumlah_jurnal !== status.jumlah_jurnal) return `Jumlah jurnal di tab ${tab} (${sebelum.jumlah_jurnal}) tidak sama dengan catatan tab Status (${status.jumlah_jurnal}). Pemulihan dibatalkan supaya tidak memulihkan data yang tidak lengkap.`;
	return null;
}
function sisipTabel(k, tabel, baris) {
	if (baris.length === 0) return 0;
	const kolomDb = kolomTabel(k, tabel);
	if (kolomDb.length === 0) return 0;
	const abaikan = tabelGlobal().has(tabel) ? "OR IGNORE " : "";
	let jumlah = 0;
	for (const b of baris) {
		const dipakai = kolomDb.filter((c) => Object.prototype.hasOwnProperty.call(b.data, c));
		if (dipakai.length === 0) continue;
		const tanda = dipakai.map(() => "?").join(", ");
		const nilai = dipakai.map((c) => {
			const v = b.data[c];
			if (v === null || v === void 0) return null;
			if (typeof v === "boolean") return v ? 1 : 0;
			return v;
		});
		const hasil = k.prepare(`INSERT ${abaikan}INTO ${tabel} (${dipakai.join(", ")}) VALUES (${tanda})`).run(...nilai);
		jumlah += Number(hasil.changes ?? 0);
	}
	return jumlah;
}
async function siapkanBuku(usahaId, sheetId, opsi) {
	const pratinjau = await pratinjauPulihSheet(usahaId, { sheetId });
	if (!pratinjau.ok) return {
		ok: false,
		kode: pratinjau.kode ?? "gagal",
		alasan: pratinjau.alasan ?? "Pratinjau gagal."
	};
	if (pratinjau.lebih_tua && !opsi.paksa) return {
		ok: false,
		kode: "lebih_tua",
		alasan: `Sheet berisi ${pratinjau.sheet?.jumlah_jurnal ?? 0} jurnal, sedangkan database sekarang ${pratinjau.sekarang?.jumlah_jurnal ?? 0}. Pemulihan ini akan MUNDUR ke data lama. Kalau memang itu yang diinginkan, ulangi dengan paksa=true.`
	};
	const tab = pratinjau.tab ?? tabData(usahaId);
	let data;
	try {
		data = await bacaTab(sheetId, tab);
	} catch (error) {
		if (error instanceof SheetsError) return {
			ok: false,
			kode: error.kode,
			alasan: error.message
		};
		throw error;
	}
	const { perTabel, rusak } = uraiData(data);
	if (rusak > 0) return {
		ok: false,
		kode: "data_rusak",
		alasan: `${rusak} baris di tab ${tab} tidak bisa dibaca (JSON rusak atau kolom kosong). Pemulihan dibatalkan supaya tidak menghasilkan data setengah.`
	};
	return {
		ok: true,
		buku: {
			usahaId,
			tab,
			perTabel,
			sebelum: {
				jumlah_baris: [...perTabel.values()].reduce((n, b) => n + b.length, 0),
				jumlah_jurnal: (perTabel.get("jurnal") ?? []).length
			},
			status: {
				jumlah_baris_data: angka(pratinjau.sheet?.jumlah_baris_data),
				jumlah_jurnal: angka(pratinjau.sheet?.jumlah_jurnal),
				sidik: pratinjau.sheet?.sidik ?? null
			}
		}
	};
}
async function terapkanPulihSheet(usahaIds, opsi = {}) {
	const daftarId = (Array.isArray(usahaIds) ? usahaIds : [usahaIds]).filter((n, i, a) => Number.isInteger(n) && n > 0 && a.indexOf(n) === i);
	if (daftarId.length === 0) return {
		ok: false,
		usaha_id: 0,
		kode: "tanpa_buku",
		alasan: "Tidak ada buku yang diminta dipulihkan."
	};
	const utama = daftarId[0];
	const sheetId = opsi.sheetId?.trim() || spreadsheetTersimpan(utama);
	if (!sheetId) return {
		ok: false,
		usaha_id: utama,
		kode: "belum_pernah_sinkron",
		alasan: "Buku ini belum pernah disinkronkan ke Google Sheets, jadi tidak ada salinan yang bisa dipulihkan."
	};
	const siap = [];
	const dilewati = [];
	for (const id of daftarId) {
		const hasil = await siapkanBuku(id, sheetId, opsi);
		if (hasil.ok) siap.push(hasil.buku);
		else dilewati.push({
			usaha_id: id,
			kode: hasil.kode,
			alasan: hasil.alasan
		});
	}
	if (siap.length === 0) {
		const pertama = dilewati[0];
		return {
			ok: false,
			usaha_id: utama,
			usaha_ids: daftarId,
			kode: pertama.kode,
			alasan: pertama.alasan,
			dilewati
		};
	}
	const stamp = stempel();
	const dir = resolve(akarRestoreSheets(), stamp);
	mkdirSync(dir, { recursive: true });
	const jalurDb = resolve(dir, "pembukuan.db");
	try {
		buatDbKosong(jalurDb);
		const per_tabel = [];
		const dibuang = [];
		const alasanHitungan = [];
		const k = new DatabaseSync(jalurDb);
		try {
			k.exec("PRAGMA foreign_keys = OFF");
			for (const buku of siap) {
				const dibuangBuku = buangAnakYatim(k, buku.perTabel);
				if (dibuangBuku.length === 0) continue;
				dibuang.push(...dibuangBuku.map((d) => ({
					...d,
					usaha_id: buku.usahaId
				})));
				const alasan = periksaHitungan(buku.sebelum, buku.status, buku.tab);
				if (alasan) alasanHitungan.push(`Buku ${buku.usahaId}: ${alasan}`);
			}
			k.exec("BEGIN IMMEDIATE");
			try {
				for (const tabel of URUTAN_PULIH) {
					let jumlah = 0;
					for (const buku of siap) jumlah += sisipTabel(k, tabel, buku.perTabel.get(tabel) ?? []);
					per_tabel.push({
						tabel,
						baris: jumlah
					});
				}
				k.exec("COMMIT");
			} catch (error) {
				try {
					k.exec("ROLLBACK");
				} catch {}
				throw error;
			}
			const pelanggaran = k.prepare("PRAGMA foreign_key_check").all();
			if (pelanggaran.length > 0) {
				const per = /* @__PURE__ */ new Map();
				for (const p of pelanggaran) {
					const kunci = `${p.table ?? "?"} -> ${p.parent ?? "?"}`;
					per.set(kunci, (per.get(kunci) ?? 0) + 1);
				}
				const rincian = [...per.entries()].sort((a, b) => b[1] - a[1]).map(([kunci, n]) => `${kunci} (${n})`).join(", ");
				throw new Error(`Data sheet melanggar relasi antar tabel (${pelanggaran.length} baris): ${rincian}. Pemulihan dibatalkan. Jalankan sinkron_sheets dulu supaya sheet ditulis ulang dari database yang sekarang, lalu ulangi pemulihan.`);
			}
		} finally {
			k.close();
		}
		const sidik_per_buku = {};
		{
			const cek = new DatabaseSync(jalurDb, { readOnly: true });
			try {
				for (const buku of siap) {
					const sidikBaru = sidikDariDb(cek, buku.usahaId);
					sidik_per_buku[String(buku.usahaId)] = sidikBaru;
					if (buku.status.sidik && sidikBaru !== buku.status.sidik) {
						if (!dibuang.some((d) => d.usaha_id === buku.usahaId)) throw new Error(`Sidik data sheet buku ${buku.usahaId} tidak cocok dengan tab Status. Ada baris yang hilang atau berubah setelah sinkron terakhir. Pemulihan dibatalkan.`);
					}
				}
			} finally {
				cek.close();
			}
		}
		if (alasanHitungan.length > 0) throw new Error(alasanHitungan.join(" "));
		writeFileSync(resolve(akarRestoreSheets(), "rencana.json"), JSON.stringify({
			stamp,
			usaha_id: utama,
			usaha_ids: siap.map((b) => b.usahaId),
			dibuat: (/* @__PURE__ */ new Date()).toISOString(),
			berkas: "pembukuan.db",
			per_tabel,
			sidik: sidik_per_buku[String(utama)] ?? null,
			sidik_per_buku,
			dibuang,
			dilewati,
			sumber: "google-sheets"
		}, null, 2), "utf8");
		return {
			ok: true,
			usaha_id: utama,
			usaha_ids: siap.map((b) => b.usahaId),
			stamp,
			direktori: `data/restore-sheets/${stamp}`,
			per_tabel,
			sidik: sidik_per_buku[String(utama)] ?? void 0,
			sidik_per_buku,
			dibuang,
			dilewati
		};
	} catch (error) {
		rmSync(resolve(akarRestoreSheets(), "rencana.json"), { force: true });
		rmSync(dir, {
			recursive: true,
			force: true
		});
		return {
			ok: false,
			usaha_id: utama,
			usaha_ids: daftarId,
			kode: "gagal_bangun",
			alasan: error instanceof Error ? error.message : String(error),
			dilewati
		};
	}
}
function adaRencanaPulihSheet() {
	return existsSync(resolve(akarRestoreSheets(), "rencana.json"));
}
// src/buku/sheets/rapikan.ts
function urlSheet(id) {
	return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}
async function periksaSheets(usahaId) {
	if (!sheetsAktif()) throw new SheetsError("mati", "Sinkron Sheets dimatikan (BUKU_SHEETS).");
	const id = spreadsheetTersimpan(usahaId) || idSheetsDipaksa();
	if (!id) throw new SheetsError("belum_pernah_sinkron", "Buku ini belum pernah disinkronkan dan BUKU_SHEETS_ID kosong, jadi tidak ada spreadsheet untuk diperiksa.");
	const info = await infoSpreadsheet(id);
	const database = daftarUsaha().map((u) => u.id);
	const dariTab = daftarDariTab(info.tab);
	const dariDaftar = await bacaDaftar(id, info.tab);
	const gabung = gabungDaftar(dariDaftar, dariTab, database);
	const buku = [];
	for (const b of gabung) {
		if (b.keadaan === "arsip" || b.keadaan === "yatim") {
			buku.push(b);
			continue;
		}
		const adaData = info.tab.includes(tabData(b.usaha_id));
		if (!info.tab.includes(tabStatus(b.usaha_id))) {
			buku.push({
				...b,
				keadaan: "tanpa_status"
			});
			continue;
		}
		try {
			buku.push(lengkapiDariStatus(b, uraiStatus(await bacaTab(id, tabStatus(b.usaha_id))), adaData));
		} catch {
			buku.push({
				...b,
				keadaan: "tanpa_status"
			});
		}
	}
	const dikenali = /* @__PURE__ */ new Set([TAB_DAFTAR]);
	for (const b of buku) for (const t of [
		tabData(b.usaha_id),
		tabBuku(b.usaha_id),
		tabRekap(b.usaha_id),
		tabStatus(b.usaha_id),
		tabDataArsip(b.usaha_id),
		tabBukuArsip(b.usaha_id),
		tabRekapArsip(b.usaha_id),
		tabStatusArsip(b.usaha_id)
	]) dikenali.add(t);
	const tab_lain = info.tab.filter((t) => !dikenali.has(t));
	const ringkas = {};
	for (const b of buku) ringkas[b.keadaan] = (ringkas[b.keadaan] ?? 0) + 1;
	const catatan = [];
	if (buku.length !== dariDaftar.length) catatan.push(`Tab ${TAB_DAFTAR} memuat ${dariDaftar.length} buku, sedangkan tab yang ada di spreadsheet menunjukkan ${buku.length}. Artinya ada buku yang tabnya utuh tetapi tidak terdaftar — persis kasus "data terlihat mundur".`);
	if ((ringkas.yatim ?? 0) > 0) catatan.push(`Ada ${ringkas.yatim} buku yatim: tabnya masih ada di spreadsheet, tetapi bukunya sudah tidak ada di database. Tab itu tidak dihapus dan tidak dihidupkan otomatis; pakai aksi "arsipkan_yatim" kalau ingin membereskannya.`);
	if ((ringkas.tanpa_status ?? 0) > 0) catatan.push(`Ada ${ringkas.tanpa_status} buku tanpa tab Status yang bersidik. Isinya TIDAK bisa diverifikasi, jadi tidak akan dipulihkan sampai sinkron ditulis ulang dari database.`);
	if ((ringkas.kosong ?? 0) > 0) catatan.push(`Ada ${ringkas.kosong} buku yang tab datanya kosong.`);
	return {
		spreadsheet_id: id,
		url: urlSheet(id),
		buku,
		tab_lain,
		ringkas,
		catatan
	};
}
async function bangunUlangDaftar(usahaId) {
	const keadaan = await periksaSheets(usahaId);
	const sebelum = (await bacaDaftar(keadaan.spreadsheet_id)).length;
	if (!await tulisDaftarSekarang(keadaan.spreadsheet_id, usahaId)) return {
		ok: false,
		kode: "gagal_tulis_daftar",
		alasan: `Tab ${TAB_DAFTAR} gagal ditulis ke spreadsheet ${keadaan.spreadsheet_id}. Data buku tidak disentuh. Periksa izin Editor untuk service account, lalu coba lagi.`,
		spreadsheet_id: keadaan.spreadsheet_id,
		sebelum,
		sesudah: keadaan.buku.length,
		teks: ""
	};
	const sesudah = (await bacaDaftar(keadaan.spreadsheet_id)).length;
	return {
		ok: true,
		spreadsheet_id: keadaan.spreadsheet_id,
		sebelum,
		sesudah,
		teks: `Tab ${TAB_DAFTAR} ditulis ulang: ${sebelum} -> ${sesudah} buku. Tab data tidak disentuh sama sekali; hanya daftar isinya yang diperbaiki.`
	};
}
async function arsipkanYatim(usahaId, opsi = {}) {
	if (opsi.konfirmasi !== true) return {
		ok: false,
		kode: "perlu_konfirmasi",
		alasan: "Mengarsipkan buku mengganti nama tabnya menjadi berawalan \"arsip_\". Ulangi dengan konfirmasi=true setelah pemilik menyetujui. Isi tab tidak dihapus, hanya namanya yang berubah.",
		diarsipkan: [],
		gagal: [],
		teks: ""
	};
	const keadaan = await periksaSheets(usahaId);
	const target = keadaan.buku.filter((b) => b.keadaan === "yatim").filter((b) => !opsi.usaha_ids || opsi.usaha_ids.includes(b.usaha_id));
	if (target.length === 0) return {
		ok: true,
		diarsipkan: [],
		gagal: [],
		teks: "Tidak ada buku yatim yang perlu diarsipkan."
	};
	const info = await infoSpreadsheet(keadaan.spreadsheet_id);
	const diarsipkan = [];
	const gagal = [];
	for (const b of target) for (const [dari, ke] of [
		[tabData(b.usaha_id), tabDataArsip(b.usaha_id)],
		[tabBuku(b.usaha_id), tabBukuArsip(b.usaha_id)],
		[tabRekap(b.usaha_id), tabRekapArsip(b.usaha_id)],
		[tabStatus(b.usaha_id), tabStatusArsip(b.usaha_id)]
	]) {
		if (!info.tab.includes(dari)) continue;
		try {
			if (await gantiNamaTab(keadaan.spreadsheet_id, dari, ke)) diarsipkan.push({
				usaha_id: b.usaha_id,
				dari,
				ke
			});
			else gagal.push({
				usaha_id: b.usaha_id,
				tab: dari,
				alasan: "tab tujuan sudah ada"
			});
		} catch (error) {
			gagal.push({
				usaha_id: b.usaha_id,
				tab: dari,
				alasan: error instanceof Error ? error.message : String(error)
			});
		}
	}
	const teks = [
		diarsipkan.length > 0 ? `${diarsipkan.length} tab diganti nama menjadi berawalan "arsip_".` : "Tidak ada tab yang berhasil diarsipkan.",
		gagal.length > 0 ? `${gagal.length} tab gagal: ${gagal.map((g) => `${g.tab} (${g.alasan})`).join(", ")}.` : "",
		"Isi tab tidak dihapus. Untuk benar-benar menghapusnya, lakukan sendiri di Google Sheets."
	].filter(Boolean).join(" ");
	return {
		ok: gagal.length === 0,
		diarsipkan,
		gagal,
		teks
	};
}
async function pulihkanYatim(usahaId, opsi) {
	if (opsi.konfirmasi !== true) return {
		ok: false,
		kode: "perlu_konfirmasi",
		alasan: "Menghidupkan buku yatim menambahkan buku baru ke database. Ulangi dengan konfirmasi=true setelah pemilik menyetujui. Isi tab TIDAK dihapus, jadi keputusan ini masih bisa dibatalkan dengan menghapus bukunya lagi.",
		dipulihkan: [],
		dilewati: [],
		teks: ""
	};
	const keadaan = await periksaSheets(usahaId);
	const target = keadaan.buku.filter((b) => b.keadaan === "yatim").filter((b) => !opsi.usaha_ids || opsi.usaha_ids.includes(b.usaha_id));
	if (target.length === 0) return {
		ok: true,
		dipulihkan: [],
		dilewati: [],
		teks: "Tidak ada buku yatim untuk dipulihkan."
	};
	const k = koneksiBuku();
	const adaSekarang = new Set(daftarUsaha().map((u) => u.id));
	const dipulihkan = [];
	const dilewati = [];
	for (const b of target) {
		if (adaSekarang.has(b.usaha_id)) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: "Buku dengan id ini sudah ada di database; tidak ditimpa."
			});
			continue;
		}
		let data;
		try {
			data = await bacaTab(keadaan.spreadsheet_id, tabData(b.usaha_id));
		} catch (error) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: `Tab ${tabData(b.usaha_id)} tidak bisa dibaca: ${error instanceof Error ? error.message : String(error)}`
			});
			continue;
		}
		const { perTabel, rusak } = uraiData(data);
		if (rusak > 0) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: `${rusak} baris tidak bisa dibaca (JSON rusak); pemulihan dibatalkan supaya tidak setengah.`
			});
			continue;
		}
		try {
			const hasil = sisipKeDbLive(k, perTabel, b.usaha_id);
			dipulihkan.push({
				usaha_id: b.usaha_id,
				...hasil
			});
			adaSekarang.add(b.usaha_id);
		} catch (error) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: error instanceof Error ? error.message : String(error)
			});
		}
	}
	const teks = [
		dipulihkan.length > 0 ? `${dipulihkan.length} buku dihidupkan kembali: ${dipulihkan.map((d) => `buku ${d.usaha_id} (${d.baris} baris)`).join(", ")}.` : "Tidak ada buku yang dihidupkan.",
		dilewati.length > 0 ? `Dilewati: ${dilewati.map((d) => `buku ${d.usaha_id} — ${d.alasan}`).join("; ")}.` : "",
		"Jalankan sinkron_sheets setelah ini supaya tab Daftar ikut rapi."
	].filter(Boolean).join(" ");
	return {
		ok: dilewati.length === 0,
		dipulihkan,
		dilewati,
		teks
	};
}
function sisipKeDbLive(k, perTabel, usahaId) {
	k.exec("BEGIN IMMEDIATE");
	try {
		let jumlahTabel = 0;
		let jumlahBaris = 0;
		for (const tabel of URUTAN_PULIH) {
			const baris = perTabel.get(tabel);
			if (!baris || baris.length === 0) continue;
			const kolomDb = kolomTabel(k, tabel);
			if (kolomDb.length === 0) continue;
			const abaikan = tabelGlobal().has(tabel) ? "OR IGNORE " : "";
			let masuk = 0;
			for (const b of baris) {
				const dipakai = kolomDb.filter((c) => Object.prototype.hasOwnProperty.call(b.data, c));
				if (dipakai.length === 0) continue;
				const tanda = dipakai.map(() => "?").join(", ");
				const nilai = dipakai.map((c) => {
					const v = b.data[c];
					if (v === null || v === void 0) return null;
					if (typeof v === "boolean") return v ? 1 : 0;
					return v;
				});
				const hasil = k.prepare(`INSERT ${abaikan}INTO ${tabel} (${dipakai.join(", ")}) VALUES (${tanda})`).run(...nilai);
				masuk += Number(hasil.changes ?? 0);
			}
			if (masuk > 0) {
				jumlahTabel += 1;
				jumlahBaris += masuk;
			}
		}
		const pelanggaran = k.prepare("PRAGMA foreign_key_check").all();
		if (pelanggaran.length > 0) {
			const per = /* @__PURE__ */ new Map();
			for (const p of pelanggaran) {
				const kunci = `${p.table ?? "?"} -> ${p.parent ?? "?"}`;
				per.set(kunci, (per.get(kunci) ?? 0) + 1);
			}
			throw new Error(`Isi tab buku ${usahaId} melanggar relasi antar tabel: ${[...per.entries()].map(([a, n]) => `${a} (${n})`).join(", ")}. Tidak ada yang dimasukkan.`);
		}
		k.exec("COMMIT");
		return {
			tabel: jumlahTabel,
			baris: jumlahBaris
		};
	} catch (error) {
		try {
			k.exec("ROLLBACK");
		} catch {}
		throw error;
	}
}
function lupakanSpreadsheet(usahaId, opsi = {}) {
	const id = bacaPenanda(usahaId).id?.trim();
	if (!id) return {
		ok: false,
		kode: "tanpa_penanda",
		alasan: "Buku ini tidak punya penanda spreadsheet.",
		teks: ""
	};
	if (opsi.konfirmasi !== true) return {
		ok: false,
		kode: "perlu_konfirmasi",
		alasan: `Penanda menunjuk spreadsheet ${id}. Menghapus penanda berarti sinkron berikutnya boleh membuat spreadsheet BARU, dan tab buku ini yang masih ada di spreadsheet lama tidak akan pernah ditulis lagi. Ulangi dengan konfirmasi=true hanya kalau berkas lama memang sudah dihapus.`,
		id_lama: id,
		teks: ""
	};
	if (opsi.harap_id && opsi.harap_id.trim() !== id) return {
		ok: false,
		kode: "id_tidak_cocok",
		alasan: `Penanda menunjuk ${id}, bukan ${opsi.harap_id}. Tidak ada yang diubah.`,
		id_lama: id,
		teks: ""
	};
	hapusPenanda(usahaId, "id");
	hapusPenanda(usahaId, "url");
	hapusPenanda(usahaId, "sidik");
	return {
		ok: true,
		id_lama: id,
		teks: `Penanda dihapus (dulu ${id}). Sinkron berikutnya akan membuat spreadsheet baru karena tidak ada lagi tujuan. Kalau ternyata berkas lama masih ada, hentikan dan isi BUKU_SHEETS_ID dengan ID lama.`
	};
}
// src/tools/sheets.ts
function galat$1(error) {
	if (error instanceof BukuError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message,
		...error.rincian ?? {}
	});
	if (error instanceof SheetsError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message,
		...error.rincian ?? {}
	});
	throw error;
}
function bukanPemilik() {
	return JSON.stringify({
		ok: false,
		kode: "tidak_berhak",
		alasan: "Sinkron Google Sheets dan pemulihan hanya untuk pemilik buku."
	});
}
function statusSheetsTool(jid) {
	return defineTool({
		name: "status_sheets",
		description: "Tampilkan keadaan sinkron Google Sheets untuk buku ini: aktif atau tidak, tautan spreadsheet, waktu sinkron terakhir, dan apakah kredensial Google sudah terbaca. Pakai saat user bertanya \"sheet saya sudah jalan belum\", \"data pembukuan saya di mana\", atau sebelum menyuruh sinkron. Sampaikan field \"teks\" apa adanya; jangan mengarang tautan.",
		input: v.object({}),
		async run() {
			try {
				const usahaId = konteksKeuangan(jid).usaha_id;
				const aktif = sheetsAktif();
				let kredensial = { ok: false };
				if (aktif) try {
					bacaKredensial();
					kredensial = {
						ok: true,
						email: emailServiceAccount()
					};
				} catch (error) {
					kredensial = {
						ok: false,
						alasan: error instanceof Error ? error.message : String(error)
					};
				}
				const url = tautanSpreadsheet(usahaId);
				const terakhir = terakhirSinkron(usahaId);
				const idPemilik = idSheetsDipaksa();
				const folder = folderIdSheets();
				const tujuan = idPemilik ? `spreadsheet milik Anda (BUKU_SHEETS_ID)` : folder ? `folder Drive Anda (BUKU_SHEETS_FOLDER_ID)` : "Drive akun robot — biasanya DITOLAK Google; isi BUKU_SHEETS_ID";
				const tab = `${tabData(usahaId)}, ${tabStatus(usahaId)}`;
				const baris = [
					`Sinkron Sheets: ${aktif ? "menyala" : "mati (BUKU_SHEETS=false)"}`,
					`Jeda sinkron otomatis: ${jedaMenitSheets() === 0 ? "tidak otomatis" : `tiap ${jedaMenitSheets()} menit`}`,
					`Kredensial Google: ${kredensial.ok ? `terbaca (${kredensial.email})` : `belum siap — ${kredensial.alasan ?? "-"}`}`,
					`Tujuan spreadsheet: ${tujuan}`,
					`Spreadsheet: ${url ?? "belum ada (jalankan sinkron_sheets)"}`,
					`Tab buku ini: ${tab} (tab Daftar memuat semua buku di spreadsheet)`,
					`Sinkron terakhir: ${terakhir ?? "belum pernah"}`
				];
				return JSON.stringify({
					ok: true,
					aktif,
					url: url ?? null,
					terakhir_sinkron: terakhir ?? null,
					jeda_menit: jedaMenitSheets(),
					kredensial,
					tab_buku: {
						data: tabData(usahaId),
						status: tabStatus(usahaId)
					},
					tujuan_spreadsheet: {
						id_pemilik: idPemilik ?? null,
						folder_id: folder ?? null,
						catatan: tujuan
					},
					teks: baris.join("\n")
				});
			} catch (error) {
				return galat$1(error);
			}
		}
	});
}
function sinkronSheetsTool(jid) {
	return defineTool({
		name: "sinkron_sheets",
		description: "Kirim data pembukuan ke Google Sheets sekarang. Semua buku milik nomor ini disinkronkan (sama seperti sinkron otomatis tiap beberapa menit), karena satu spreadsheet memuat tab semua buku. Aman dipanggil berkali-kali: kalau isi data tidak berubah, tidak ada yang diunggah. Pakai saat user minta \"sinkron sekarang\", \"simpan ke sheet\", atau setelah mencatat transaksi penting. Sebutkan tautan spreadsheet dari hasil tool, dan sebutkan buku mana yang gagal kalau ada.",
		input: v.object({ semua_buku: v.optional(v.pipe(v.boolean(), v.description("Dipertahankan untuk kompatibilitas: sinkron SELALU mencakup semua buku milik nomor ini. Nilai ini tidak lagi mengubah perilaku."))) }),
		async run() {
			try {
				konteksPemilik(jid);
				if (!sheetsAktif()) return JSON.stringify({
					ok: false,
					kode: "mati",
					alasan: "Sinkron Sheets dimatikan. Set BUKU_SHEETS=true di .env lalu restart server."
				});
				const buku = daftarBukuMilik(jid).filter((b) => b.peran === "pemilik");
				if (buku.length === 0) return bukanPemilik();
				const hasil = [];
				for (const b of buku) try {
					hasil.push(await sinkronUsaha(b.usaha.id, { paksa: true }));
				} catch (error) {
					hasil.push({
						ok: false,
						usaha_id: b.usaha.id,
						kode: error instanceof SheetsError ? error.kode : "galat",
						alasan: error instanceof Error ? error.message : String(error)
					});
				}
				const nama = new Map(buku.map((b) => [b.usaha.id, b.usaha.nama]));
				const baris = hasil.map((h) => {
					const label = `"${nama.get(h.usaha_id) ?? ""}" (buku ${h.usaha_id})`;
					if (!h.ok) return `${label}: GAGAL (${h.kode ?? "galat"}) ${h.alasan ?? ""}`.trim();
					if (h.dilewati) return `${label}: tidak ada perubahan`;
					return `${label}: ${h.baris_data} baris data, ${h.baris_buku} baris buku -> ${h.url}`;
				});
				return JSON.stringify({
					ok: hasil.every((h) => h.ok),
					jumlah: hasil.length,
					jumlah_gagal: hasil.filter((h) => !h.ok).length,
					hasil: hasil.map((h) => ({
						usaha_id: h.usaha_id,
						nama: nama.get(h.usaha_id) ?? null,
						ok: h.ok,
						dilewati: h.dilewati === true,
						kode: h.kode ?? null,
						url: h.url ?? null,
						baris_data: h.baris_data ?? null,
						terakhir: h.terakhir ?? null
					})),
					teks: baris.join("\n")
				});
			} catch (error) {
				return galat$1(error);
			}
		}
	});
}
function pratinjauPulihSheetsTool(jid) {
	return defineTool({
		name: "pratinjau_pulih_sheets",
		description: "Langkah 1 pemulihan dari Google Sheets. Tampilkan isi sheet vs database sekarang: waktu sinkron terakhir, jumlah jurnal di sheet dan di server, serta peringatan kalau sheet LEBIH TUA. Belum mengubah data apa pun. Pakai hanya kalau pemilik benar-benar ingin memulihkan dari sheet.",
		input: v.object({}),
		async run() {
			try {
				const hasil = await pratinjauPulihSheet(konteksPemilik(jid).usaha_id);
				if (!hasil.ok) return JSON.stringify(hasil);
				return JSON.stringify({
					...hasil,
					catatan: hasil.lebih_tua ? "PERHATIAN: sheet lebih tua daripada data server. Pemulihan akan menolak kecuali diminta paksa." : "Sheet sama atau lebih baru daripada data server."
				});
			} catch (error) {
				return galat$1(error);
			}
		}
	});
}
function pulihkanDariSheetsTool(jid) {
	return defineTool({
		name: "pulihkan_dari_sheets",
		description: "Langkah 2 pemulihan dari Google Sheets. Bangun ulang database pembukuan dari isi sheet ke tempat penampungan, setelah itu minta pemilik me-restart server. Data sekarang TIDAK hilang: database lama disimpan sebagai pembukuan.sebelum-pulih-<waktu>.db saat boot. Ditolak kalau sheet lebih tua, kecuali paksa=true dan pemilik sudah menyetujuinya dengan sadar.",
		input: v.object({ paksa: v.optional(v.pipe(v.boolean(), v.description("true = tetap pulihkan walau sheet lebih tua dari data sekarang. Hanya setelah pemilik menyetujui dengan sadar bahwa data terbaru akan hilang."))) }),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				if (adaRencanaPulihSheet()) return JSON.stringify({
					ok: false,
					kode: "sudah_ada_rencana",
					alasan: "Sudah ada rencana pemulihan yang menunggu restart. Restart server dulu, atau batalkan dengan menghapus data/restore-sheets/rencana.json."
				});
				const hasil = await terapkanPulihSheet(await bukuDiSpreadsheet(pengguna.usaha_id), { paksa: data.paksa === true });
				if (!hasil.ok) return JSON.stringify(hasil);
				const jumlahBuku = hasil.usaha_ids?.length ?? 1;
				const catatanBuku = jumlahBuku > 1 ? ` Spreadsheet ini memuat ${jumlahBuku} buku (${hasil.usaha_ids?.join(", ")}), semuanya ikut dipulihkan.` : "";
				const catatanDibuang = hasil.dibuang && hasil.dibuang.length > 0 ? ` Sebanyak ${hasil.dibuang.reduce((n, d) => n + d.jumlah, 0)} baris sisa cermin lama (${hasil.dibuang.map((d) => `${d.tabel}: ${d.jumlah}`).join(", ")}) dibuang karena induknya tidak ada di sheet — baris itu bukan milik buku ini.` : "";
				const catatanDilewati = hasil.dilewati && hasil.dilewati.length > 0 ? ` Buku ${hasil.dilewati.map((d) => d.usaha_id).join(", ")} dilewati: ${hasil.dilewati.map((d) => `${d.usaha_id} (${d.kode})`).join(", ")}.` : "";
				return JSON.stringify({
					...hasil,
					catatan: "Database baru sudah disiapkan dan sidiknya cocok. Belum ada data yang ditukar. Minta pemilik me-restart server; saat boot, database lama disimpan ke pembukuan.sebelum-pulih-<waktu>.db dan yang baru dipakai." + catatanBuku + catatanDibuang + catatanDilewati
				});
			} catch (error) {
				return galat$1(error);
			}
		}
	});
}
function rapikanSheetsTool(jid) {
	return defineTool({
		name: "rapikan_sheets",
		description: "Periksa dan rapikan tab \"Daftar\" di Google Sheets. Aksi \"periksa\" (bawaan) hanya MEMBACA: menampilkan setiap buku yang tabnya ada beserta keadaannya (lengkap / tanpa_status / kosong / yatim / arsip), plus catatan kalau ada buku yang tabnya utuh tetapi tidak terdaftar. Aksi \"bangun_ulang_daftar\" menulis ulang tab Daftar dari tab yang benar-benar ada — pakai ini kalau pemilik mengeluh \"buku saya hilang dari daftar sheet\" padahal tabnya masih ada; tab data tidak disentuh. Aksi \"arsipkan_yatim\" mengganti nama tab buku yang sudah dihapus dari database menjadi berawalan \"arsip_\" (isi tidak dihapus, wajib konfirmasi=true). Aksi \"pulihkan_yatim\" menghidupkan kembali buku yatim ke database dari tabnya (wajib konfirmasi=true, tidak menimpa buku yang sudah ada). Aksi \"lupakan_spreadsheet\" menghapus penanda lokal supaya sinkron boleh membuat spreadsheet baru — HANYA setelah pemilik memastikan berkas lama benar-benar hilang (wajib konfirmasi=true).",
		input: v.object({
			aksi: v.optional(v.picklist([
				"periksa",
				"bangun_ulang_daftar",
				"arsipkan_yatim",
				"pulihkan_yatim",
				"lupakan_spreadsheet"
			])),
			konfirmasi: v.optional(v.pipe(v.boolean(), v.description("Wajib true untuk aksi yang mengubah sesuatu. Jangan diisi tanpa persetujuan pemilik."))),
			usaha_ids: v.optional(v.pipe(v.array(v.number()), v.description("Batasi aksi ke id buku tertentu. Kosong = semua buku yang cocok.")))
		}),
		async run({ data }) {
			try {
				const pengguna = konteksPemilik(jid);
				const aksi = data.aksi ?? "periksa";
				const usahaId = pengguna.usaha_id;
				if (!sheetsAktif()) return JSON.stringify({
					ok: false,
					kode: "mati",
					alasan: "Sinkron Sheets dimatikan. Set BUKU_SHEETS=true di .env lalu restart server."
				});
				if (aksi === "periksa") {
					const k = await periksaSheets(usahaId);
					const baris = [
						`Spreadsheet: ${k.url}`,
						`Buku menurut tab: ${k.buku.length} (${Object.entries(k.ringkas).map(([a, n]) => `${a} ${n}`).join(", ") || "tidak ada"})`,
						...k.buku.map((b) => `- buku ${b.usaha_id} "${b.nama || "-"}": ${b.keadaan}` + (b.jumlah_jurnal !== null ? `, ${b.jumlah_jurnal} jurnal` : "") + (b.terakhir ? `, sinkron ${b.terakhir}` : "")),
						...k.tab_lain.length > 0 ? [`Tab lain (bukan milik bot): ${k.tab_lain.join(", ")}`] : [],
						...k.catatan
					];
					return JSON.stringify({
						...k,
						teks: baris.join("\n")
					});
				}
				if (aksi === "bangun_ulang_daftar") {
					const hasil = await bangunUlangDaftar(usahaId);
					return JSON.stringify(hasil);
				}
				if (aksi === "arsipkan_yatim") {
					const hasil = await arsipkanYatim(usahaId, {
						konfirmasi: data.konfirmasi === true,
						usaha_ids: data.usaha_ids
					});
					return JSON.stringify(hasil);
				}
				if (aksi === "pulihkan_yatim") {
					const hasil = await pulihkanYatim(usahaId, {
						konfirmasi: data.konfirmasi === true,
						usaha_ids: data.usaha_ids
					});
					return JSON.stringify(hasil);
				}
				const hasil = lupakanSpreadsheet(usahaId, { konfirmasi: data.konfirmasi === true });
				return JSON.stringify(hasil);
			} catch (error) {
				return galat$1(error);
			}
		}
	});
}
function ringkasSheetsUntukInstruksi(jid) {
	if (!sheetsAktif()) return void 0;
	try {
		const pengguna = konteksKeuangan(jid);
		const url = tautanSpreadsheet(pengguna.usaha_id);
		const terakhir = terakhirSinkron(pengguna.usaha_id);
		const idPemilik = idSheetsDipaksa();
		const folder = folderIdSheets();
		const tujuan = idPemilik ? `spreadsheet milik pemilik (BUKU_SHEETS_ID=${idPemilik})` : folder ? `folder Drive pemilik (BUKU_SHEETS_FOLDER_ID=${folder})` : "Drive akun robot — biasanya DITOLAK Google karena akun robot tidak punya kuota; isi BUKU_SHEETS_ID atau BUKU_SHEETS_FOLDER_ID di .env";
		return [
			"GOOGLE SHEETS",
			`Data pembukuan buku ini dicerminkan ke Google Sheets${url ? `: ${url}` : " (belum ada; panggil sinkron_sheets sekali)"}.`,
			`Tujuan spreadsheet: ${tujuan}.`,
			`Sinkron terakhir: ${terakhir ?? "belum pernah"}. Sinkron berjalan otomatis ${jedaMenitSheets() === 0 ? "hanya lewat tool" : `tiap ${jedaMenitSheets()} menit`}.`,
			"Kalau pemilik bertanya di mana datanya: berikan tautan di atas apa adanya, jangan mengarang.",
			"sinkron_sheets menyinkronkan SEMUA buku milik nomor ini, bukan hanya buku aktif (satu spreadsheet memuat tab semua buku).",
			"Jangan bilang \"sudah sinkron\" sebelum tool sinkron_sheets dijalankan pada permintaan itu, dan sebutkan hasil per buku dari field \"teks\".",
			"Kalau ada buku yang gagal, sebutkan nama bukunya dan kode galatnya; jangan menyembunyikan kegagalan sebagian.",
			"Kalau pemilik bilang buku tertentu tidak muncul di tab Daftar padahal tabnya ada, JANGAN menyimpulkan datanya hilang:",
			"jalankan rapikan_sheets aksi \"periksa\" dulu, lalu \"bangun_ulang_daftar\" kalau memang daftarnya tidak lengkap.",
			"Tab Daftar hanya peta; tab data (#id) adalah isinya. Tab Daftar boleh dihapus pemilik dan akan dibangun ulang.",
			"Sheet adalah SALINAN, bukan tempat menulis. Pencatatan tetap lewat tool pembukuan biasa."
		].join("\n");
	} catch {
		return;
	}
}
// src/masa-aktif/status.ts
function jalurStatus() {
	return resolve(process.cwd(), "data", "masa-aktif.json");
}
function bacaSemua() {
	const jalur = jalurStatus();
	if (!existsSync(jalur)) return {};
	try {
		const isi = JSON.parse(readFileSync(jalur, "utf8"));
		if (!isi || typeof isi !== "object" || Array.isArray(isi)) return {};
		return isi;
	} catch {
		return {};
	}
}
function tulisSemua(isi) {
	const jalur = jalurStatus();
	mkdirSync(dirname(jalur), { recursive: true });
	const tmp = `${jalur}.tmp-${process.pid}`;
	writeFileSync(tmp, JSON.stringify(isi, null, 2), "utf8");
	renameSync(tmp, jalur);
}
function bacaCache() {
	return bacaSemua().cache;
}
function simpanCache(data) {
	const isi = bacaSemua();
	isi.cache = data;
	tulisSemua(isi);
}
function bacaStatusKirim() {
	return bacaSemua().terakhir ?? {};
}
function tandaiKirim(kunci) {
	const isi = bacaSemua();
	isi.terakhir = {
		kunci,
		dikirim: (/* @__PURE__ */ new Date()).toISOString()
	};
	tulisSemua(isi);
}
function bacaGalatTerakhir() {
	return bacaSemua().galat;
}
function tandaiGalat(tanggal) {
	const isi = bacaSemua();
	isi.galat = tanggal;
	tulisSemua(isi);
}
// src/masa-aktif/sumber.ts
var KOLOM = {
	project: [
		"project_id",
		"projectid",
		"project",
		"id_project",
		"id",
		"proyek"
	],
	nama: [
		"nama_agent",
		"namaagent",
		"nama",
		"agent",
		"project_name",
		"nama_project"
	],
	tanggal: [
		"tanggal_habis",
		"tanggalhabis",
		"tanggal",
		"habis",
		"expired",
		"expire",
		"masa_aktif",
		"berakhir",
		"aktif_sampai"
	],
	penerima: [
		"penerima",
		"nomor",
		"whatsapp",
		"no_wa",
		"wa"
	],
	catatan: [
		"catatan",
		"keterangan",
		"note",
		"notes"
	]
};
function normalkan(teks) {
	return String(teks ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}
function cariKolom(judul, daftar) {
	const rapi = judul.map(normalkan);
	for (const nama of daftar) {
		const i = rapi.indexOf(nama);
		if (i >= 0) return i;
	}
	return -1;
}
function bacaTanggal(sel) {
	if (typeof sel === "number" && Number.isFinite(sel) && sel > 0 && sel < 2e5) {
		const ms = Math.round(sel) * 864e5 + Date.UTC(1899, 11, 30);
		const d = new Date(ms);
		if (Number.isNaN(d.getTime())) return void 0;
		return d.toISOString().slice(0, 10);
	}
	const teks = String(sel ?? "").trim();
	if (!teks) return void 0;
	const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(teks);
	if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
	const lokal = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(teks);
	if (lokal) return `${lokal[3]}-${lokal[2].padStart(2, "0")}-${lokal[1].padStart(2, "0")}`;
}
async function bacaDariSheet() {
	const sheet = spreadsheetMasaAktif();
	if (!sheet) return {
		ok: false,
		kode: "sheet_kosong",
		alasan: "MASA_AKTIF_SHEET_ID belum diisi di .env."
	};
	const proyek = idProyek();
	if (!proyek) return {
		ok: false,
		kode: "id_kosong",
		alasan: "MASA_AKTIF_ID belum diisi di .env."
	};
	let baris;
	try {
		baris = await bacaTab(sheet, tabMasaAktif());
	} catch (error) {
		if (error instanceof SheetsError) return {
			ok: false,
			kode: error.kode,
			alasan: error.message
		};
		throw error;
	}
	if (baris.length === 0) return {
		ok: false,
		kode: "tab_kosong",
		alasan: `Tab "${tabMasaAktif()}" kosong. Baris pertama harus berisi judul kolom.`
	};
	const judul = (baris[0] ?? []).map((s) => String(s ?? ""));
	const iProject = cariKolom(judul, KOLOM.project);
	const iTanggal = cariKolom(judul, KOLOM.tanggal);
	if (iProject < 0 || iTanggal < 0) return {
		ok: false,
		kode: "kolom_kurang",
		alasan: `Tab "${tabMasaAktif()}" harus punya kolom project_id dan tanggal_habis. Judul yang terbaca: ${judul.filter(Boolean).join(", ") || "(kosong)"}.`
	};
	const iNama = cariKolom(judul, KOLOM.nama);
	const iPenerima = cariKolom(judul, KOLOM.penerima);
	const rapikanId = (v) => normalkan(v).replace(/_/g, "-");
	const cocok = baris.slice(1).find((r) => rapikanId(r?.[iProject]) === rapikanId(proyek));
	if (!cocok) return {
		ok: false,
		kode: "project_tidak_ada",
		alasan: `Baris dengan project_id "${proyek}" tidak ada di tab "${tabMasaAktif()}".`
	};
	const tanggal = bacaTanggal(cocok[iTanggal]);
	if (!tanggal) return {
		ok: false,
		kode: "tanggal_tidak_sah",
		alasan: `Kolom tanggal_habis untuk "${proyek}" tidak bisa dibaca sebagai tanggal (isinya: ${JSON.stringify(cocok[iTanggal] ?? null)}). Contoh yang benar: 2027-01-20.`
	};
	const data = {
		tanggal_habis: tanggal,
		nama: iNama >= 0 ? String(cocok[iNama] ?? "").trim() || void 0 : void 0,
		penerima: iPenerima >= 0 ? String(cocok[iPenerima] ?? "").trim() || void 0 : void 0,
		sumber: "sheet",
		dibaca: (/* @__PURE__ */ new Date()).toISOString()
	};
	simpanCache(data);
	return {
		ok: true,
		data
	};
}
async function bacaData() {
	const hasil = await bacaDariSheet();
	if (hasil.ok) return hasil;
	const cache = bacaCache();
	if (cache?.tanggal_habis) return {
		ok: true,
		dariCadangan: true,
		data: {
			...cache,
			sumber: "cadangan"
		}
	};
	return hasil;
}
function sisaHari(tanggalHabis, sekarang = /* @__PURE__ */ new Date()) {
	const hariIni = tanggalWib(sekarang);
	const keMs = (t) => Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1, Number(t.slice(8, 10)));
	return Math.round((keMs(tanggalHabis) - keMs(hariIni)) / 864e5);
}
function namaUntukPesan(data) {
	return data.nama?.trim() || namaProyek();
}
// src/masa-aktif/logika.ts
var BULAN = [
	"Januari",
	"Februari",
	"Maret",
	"April",
	"Mei",
	"Juni",
	"Juli",
	"Agustus",
	"September",
	"Oktober",
	"November",
	"Desember"
];
function formatTanggalIndonesia(tanggal) {
	const t = Number(tanggal.slice(0, 4));
	const b = Number(tanggal.slice(5, 7));
	const h = Number(tanggal.slice(8, 10));
	if (!t || !b || !h) return tanggal;
	return `${h} ${BULAN[b - 1] ?? b} ${t}`;
}
function titikHariIni(sisa, titikDaftar = hariPengingat()) {
	const kandidat = titikDaftar.filter((t) => sisa <= t);
	if (kandidat.length === 0) return void 0;
	return Math.min(...kandidat);
}
function kalimatSisa(sisa) {
	if (sisa === 0) return "masa aktifnya berakhir HARI INI";
	if (sisa === 1) return "masa aktifnya tinggal 1 hari lagi";
	return `masa aktifnya tinggal ${sisa} hari lagi`;
}
function kontak() {
	const nomor = kontakDarurat();
	return nomor ? `segera hubungi ${nomor} atau langsung ke developer` : "segera hubungi developer";
}
function pesanSebelum(data, sisa, nama, id) {
	const habis = formatTanggalIndonesia(data.tanggal_habis ?? "");
	const kepala = `[${id} · ${nama}] ${kalimatSisa(sisa)} — habis ${habis}.`;
	if (sisa === 0) return [
		kepala,
		"Kalau hari ini sudah diperpanjang, abaikan pesan ini.",
		`Kalau belum, ${kontak()} supaya layanan tidak berhenti.`
	].join("\n");
	if (sisa <= 3) return [kepala, `Kalau belum diperpanjang, ${kontak()} sekarang.`].join("\n");
	return [kepala, `Kalau belum diperpanjang, ${kontak()} kalau perlu bantuan.`].join("\n");
}
function pesanLewat(data, sisa, nama, id) {
	return [
		`[${id} · ${nama}] Catatan masa aktif: tanggal ${formatTanggalIndonesia(data.tanggal_habis ?? "")} sudah lewat ${Math.abs(sisa)} hari.`,
		"Kalau ternyata sudah diperpanjang, abaikan pesan ini — mungkin tanggal di catatan belum diperbarui.",
		`Kalau belum, ${kontak()}.`
	].join("\n");
}
function putuskan(data, sekarang = /* @__PURE__ */ new Date()) {
	const id = (process.env.MASA_AKTIF_ID ?? "").trim() || "project";
	const nama = namaUntukPesan(data);
	const tanggal = data.tanggal_habis ?? "";
	if (!tanggal) return {
		kirim: false,
		alasan: "tanggal habis kosong"
	};
	const sisa = sisaHari(tanggal, sekarang);
	const terakhir = bacaStatusKirim();
	if (sisa < 0) {
		const jarak = lewatHari();
		if (jarak <= 0) return {
			kirim: false,
			alasan: "pengingat sesudah lewat dimatikan"
		};
		const lewat = Math.abs(sisa);
		if (lewat > lewatMaks()) return {
			kirim: false,
			alasan: `sudah lewat ${lewat} hari, melewati batas ${lewatMaks()} hari`
		};
		if (lewat % jarak !== 0) return {
			kirim: false,
			alasan: `bukan jadwal lewat (${lewat} hari, tiap ${jarak} hari)`
		};
		const kunci = `${tanggal}:lewat-${lewat}`;
		if (terakhir.kunci === kunci) return {
			kirim: false,
			alasan: "pengingat ini sudah dikirim"
		};
		return {
			kirim: true,
			kunci,
			judul: `masa aktif lewat ${lewat} hari`,
			teks: pesanLewat(data, sisa, nama, id)
		};
	}
	const titik = titikHariIni(sisa);
	if (titik === void 0) return {
		kirim: false,
		alasan: `sisa ${sisa} hari, belum masuk titik pengingat`
	};
	const kunci = `${tanggal}:h${titik}`;
	if (terakhir.kunci === kunci) return {
		kirim: false,
		alasan: `titik H-${titik} sudah dikirim untuk tanggal ini`
	};
	return {
		kirim: true,
		kunci,
		judul: titik === 0 ? "masa aktif habis hari ini" : `masa aktif tinggal ${titik} hari`,
		teks: pesanSebelum(data, sisa, nama, id)
	};
}
function tujuanKirim(data) {
	const dariSheet = data.penerima?.trim();
	if (dariSheet) return dariSheet.split(/[,;\s]+/).map((s) => s.replace(/\D/g, "")).filter((s) => s.length >= 8).map((s) => s.startsWith("0") ? `62${s.slice(1)}` : s.startsWith("8") ? `62${s}` : s).map((s) => `${s}@s.whatsapp.net`);
	return penerimaBawaan();
}
// src/masa-aktif/kelola.ts
var TOLERANSI_MENIT$1 = 5;
async function periksaJadwalMasaAktif(sekarang, opsi) {
	if (!masaAktifAktif()) return {
		jalan: false,
		alasan: "MASA_AKTIF_ENABLED mati"
	};
	if (!spreadsheetMasaAktif()) return {
		jalan: false,
		alasan: "MASA_AKTIF_SHEET_ID kosong"
	};
	if (!idProyek()) return {
		jalan: false,
		alasan: "MASA_AKTIF_ID kosong"
	};
	const { jam, menit } = jamMenitWib(sekarang);
	const target = jamKirim().jam * 60;
	const sekarangMenit = jam * 60 + menit;
	if (!opsi.awal && (sekarangMenit < target || sekarangMenit > target + TOLERANSI_MENIT$1)) return {
		jalan: false,
		alasan: "bukan jam kirim"
	};
	const kunci = `masa-aktif:${tanggalWib(sekarang)}`;
	if (opsi.sudahJalan(kunci)) return {
		jalan: false,
		alasan: "sudah diperiksa hari ini"
	};
	const hasil = await periksaSekarang(sekarang);
	opsi.tandai(kunci);
	return hasil;
}
async function periksaSekarang(sekarang = /* @__PURE__ */ new Date()) {
	if (!masaAktifAktif()) return {
		jalan: false,
		alasan: "MASA_AKTIF_ENABLED mati"
	};
	if (!idProyek()) return {
		jalan: false,
		alasan: "MASA_AKTIF_ID kosong"
	};
	let baca;
	try {
		baca = await bacaData();
	} catch (error) {
		return {
			jalan: false,
			alasan: `gagal membaca sheet: ${error instanceof Error ? error.message : String(error)}`
		};
	}
	if (!baca.ok) {
		const hariIni = tanggalWib(/* @__PURE__ */ new Date());
		if (bacaGalatTerakhir() !== hariIni) {
			antreKeDev([
				`[MASA-AKTIF] tidak bisa membaca catatan masa aktif (${baca.kode}).`,
				`ID project: ${idProyek() || "(kosong)"}.`,
				`Sebab: ${baca.alasan}`,
				"Periksa MASA_AKTIF_SHEET_ID, nama tab, dan pembagian akses sheet ke email service account."
			].join("\n"));
			tandaiGalat(hariIni);
		}
		return {
			jalan: false,
			alasan: `${baca.kode}: ${baca.alasan}`
		};
	}
	const data = baca.data;
	const sisa = sisaHari(data.tanggal_habis ?? "", sekarang);
	const putusan = putuskan(data, sekarang);
	if (!putusan.kirim) return {
		jalan: true,
		alasan: putusan.alasan,
		data,
		sisa_hari: sisa,
		dari_cadangan: baca.dariCadangan
	};
	const tujuan = tujuanKirim(data);
	if (tujuan.length === 0) return {
		jalan: false,
		alasan: "tidak ada nomor tujuan: isi WA_IZIN_1/WA_IZIN_2, WA_DEV_NUMBER, MASA_AKTIF_PENERIMA, atau kolom penerima di sheet",
		data,
		sisa_hari: sisa
	};
	const teks = baca.dariCadangan ? `${putusan.teks}\n(catatan terakhir — sheet belum bisa dibaca hari ini)` : putusan.teks;
	for (const jid of tujuan) antreKirim(jid, teks);
	tandaiKirim(putusan.kunci);
	console.log(`[masa-aktif] ${putusan.judul} untuk ${idProyek()} -> ${tujuan.length} nomor` + (baca.dariCadangan ? " (dari salinan terakhir)" : ""));
	return {
		jalan: true,
		data,
		sisa_hari: sisa,
		terkirim: tujuan.length,
		teks,
		dari_cadangan: baca.dariCadangan
	};
}
async function statusMasaAktif() {
	const dasar = {
		aktif: masaAktifAktif(),
		id: idProyek(),
		nama: namaProyek(),
		titik: hariPengingat(),
		jam: `${String(jamKirim().jam).padStart(2, "0")}:00`,
		jumlah_penerima: penerimaBawaan().length
	};
	if (!dasar.aktif) return dasar;
	if (!spreadsheetMasaAktif()) return {
		...dasar,
		galat: {
			kode: "sheet_kosong",
			alasan: "MASA_AKTIF_SHEET_ID belum diisi di .env."
		}
	};
	let baca;
	try {
		baca = await bacaData();
	} catch (error) {
		return {
			...dasar,
			galat: {
				kode: "jaringan",
				alasan: error instanceof Error ? error.message : String(error)
			}
		};
	}
	if (!baca.ok) return {
		...dasar,
		galat: {
			kode: baca.kode,
			alasan: baca.alasan
		}
	};
	return {
		...dasar,
		data: baca.data,
		sisa_hari: sisaHari(baca.data.tanggal_habis ?? ""),
		dari_cadangan: baca.dariCadangan
	};
}
// src/tools/masa-aktif.ts
function bukanDev$1() {
	return JSON.stringify({
		ok: false,
		kode: "bukan_dev",
		alasan: "Tool ini hanya untuk pemilik bot."
	});
}
function statusMasaAktifTool(jid) {
	return defineTool({
		name: "status_masa_aktif",
		description: "Tampilkan sisa masa aktif server/hosting project ini: tanggal habis, sisa hari, titik pengingat, jam kirim, dan jumlah nomor tujuan. Pakai saat pemilik bertanya kapan hosting habis, kapan pengingat berikutnya, atau kenapa pengingat tidak datang. Angka dibaca langsung dari Google Sheet; kalau sheet tidak terbaca, hasilnya menyebut sebabnya. Jangan menebak tanggal.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev$1();
			const status = await statusMasaAktif();
			return JSON.stringify({
				ok: status.aktif && !status.galat,
				aktif: status.aktif,
				project_id: status.id || null,
				nama: status.nama,
				tanggal_habis: status.data?.tanggal_habis ?? null,
				sisa_hari: status.sisa_hari ?? null,
				dari_salinan_terakhir: status.dari_cadangan ?? false,
				titik_pengingat: status.titik,
				jam_kirim: status.jam,
				jumlah_penerima: status.jumlah_penerima,
				...status.galat ? {
					kode: status.galat.kode,
					alasan: status.galat.alasan
				} : {},
				catatan: "Tanggal diubah di Google Sheet (kolom tanggal_habis), bukan lewat chat. Perubahan terbaca pada pemeriksaan berikutnya."
			});
		}
	});
}
function cekMasaAktifTool(jid) {
	return defineTool({
		name: "cek_masa_aktif",
		description: "Periksa masa aktif sekarang tanpa menunggu jam kirim, lalu laporkan apakah pengingat dikirim. Pakai setelah pemilik mengubah tanggal di sheet dan ingin memastikan terbaca, atau saat pemilik minta \"cek sekarang\". Pengingat yang sudah terkirim untuk tanggal yang sama tidak dikirim ulang.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev$1();
			if (!masaAktifAktif()) return JSON.stringify({
				ok: false,
				kode: "mati",
				alasan: "MASA_AKTIF_ENABLED belum dinyalakan di .env."
			});
			const hasil = await periksaSekarang();
			return JSON.stringify({
				ok: hasil.jalan,
				diperiksa: true,
				sisa_hari: hasil.sisa_hari ?? null,
				terkirim_ke: hasil.terkirim ?? 0,
				alasan: hasil.alasan ?? null,
				dari_salinan_terakhir: hasil.dari_cadangan ?? false,
				pesan: hasil.teks ?? null
			});
		}
	});
}
// src/devtools/status.ts
var ENV_DIPANTAU = [
	"CUSTOM_BASE_URL",
	"CUSTOM_API_KEY",
	"JINA_API_KEY",
	"WA_ENABLED",
	"WA_PAIRING_NUMBER",
	"WA_DEV_NUMBER",
	"WA_IZIN_1",
	"WA_IZIN_2",
	"AGENT_TOKEN",
	"JADWAL_ENABLED",
	"BUKU_ENABLED",
	"BUKU_GAJI",
	"BACKUP_ENABLED",
	"BACKUP_PASSPHRASE",
	"BACKUP_TUJUAN",
	"BACKUP_JAM_PAKET",
	"BACKUP_SIMPAN_RINGKAS",
	"BACKUP_MEMORI_HARI",
	"BACKUP_SIMPAN_MEMORI",
	"BACKUP_XLSX_HARI",
	"BACKUP_PAKSA_JAM",
	"BACKUP_HANYA_JIKA_BERUBAH",
	"BACKUP_KIRIM_JAM",
	"BUKU_SHEETS",
	"BUKU_SHEETS_ID",
	"BUKU_SHEETS_AUTO_PULIH",
	"MASA_AKTIF_ENABLED",
	"MASA_AKTIF_ID",
	"MASA_AKTIF_NAMA",
	"MASA_AKTIF_SHEET_ID",
	"MASA_AKTIF_TAB",
	"MASA_AKTIF_HARI",
	"MASA_AKTIF_JAM",
	"MASA_AKTIF_PENERIMA",
	"MASA_AKTIF_KONTAK",
	"DEVTOOLS_ENABLED"
];
function statusSistem() {
	const ringkas = ringkasSekarang();
	const mem = process.memoryUsage();
	let buildMtime = null;
	try {
		buildMtime = statSync(resolve(process.cwd(), "dist", "server.mjs")).mtime.toISOString();
	} catch {
		buildMtime = null;
	}
	const db = daftarDb().map((nama) => {
		const jalur = jalurDb(nama);
		let ukuran = 0;
		try {
			ukuran = statSync(jalur).size;
		} catch {
			ukuran = 0;
		}
		return {
			nama,
			jalur,
			ukuran,
			baris: ringkas[nama] ?? {}
		};
	});
	return {
		uptime_detik: Math.round(process.uptime()),
		ram_rss: mem.rss,
		ram_heap: mem.heapUsed,
		wa: {
			diaktifkan: process.env.WA_ENABLED !== "false",
			pengirim_siap: devAktif()
		},
		job_terakhir: daftarJobTerakhir(),
		build: {
			berkas: "dist/server.mjs",
			mtime: buildMtime
		},
		sisa_disk: sisaDisk(),
		db,
		auth_state: existsSync(resolve(process.cwd(), "auth_state")),
		jatah_aksi: sisaLaju(),
		gagal_kirim: daftarGagalPermanen(20)
	};
}
function diagnosa() {
	const db = [];
	const catatan = [];
	for (const nama of daftarDb()) {
		const jalur = jalurDb(nama);
		if (!existsSync(jalur)) {
			db.push({
				nama,
				quick_check: "tidak_ada"
			});
			continue;
		}
		let hasil = "gagal_dibuka";
		try {
			const koneksi = new DatabaseSync(jalur, { readOnly: true });
			try {
				hasil = koneksi.prepare("PRAGMA quick_check").all().map((r) => String(r.quick_check ?? "")).join("; ") || "ok";
			} finally {
				koneksi.close();
			}
		} catch (error) {
			hasil = error instanceof Error ? error.message : String(error);
		}
		db.push({
			nama,
			quick_check: hasil
		});
		if (hasil !== "ok" && hasil !== "tidak_ada") catatan.push(`Database ${nama} tidak sehat: ${hasil}`);
	}
	const outbox = hitungOutboxMenunggu();
	if (outbox > 20) catatan.push(`${outbox} pesan menumpuk di antrean keluar; cek koneksi WhatsApp.`);
	const gagalPermanen = daftarGagalPermanen(20);
	if (gagalPermanen.length > 0) catatan.push(`${gagalPermanen.length} berkas berhenti terkirim (gagal_permanen); lihat status_sistem.`);
	const galat = ringkasGalat(24).map((g) => ({
		sumber: g.sumber,
		pesan: g.pesan,
		jumlah: g.jumlah
	}));
	if (galat.length > 0) catatan.push(`${galat.length} jenis galat dalam 24 jam.`);
	const envAda = ENV_DIPANTAU.filter((nama) => (process.env[nama] ?? "").trim() !== "");
	const envHilang = ENV_DIPANTAU.filter((nama) => !envAda.includes(nama));
	return {
		db,
		outbox_menunggu: outbox,
		galat_24jam: galat,
		auth_state: existsSync(resolve(process.cwd(), "auth_state")),
		env_ada: envAda,
		env_hilang: envHilang,
		catatan
	};
}
// src/devtools/aksi.ts
var BATAS_BOOT_LOOP = 3;
var JEDA_MIN = 30;
var JEDA_MAKS = 300;
var AksiError = class extends Error {
	kode;
	constructor(kode, pesan) {
		super(pesan);
		this.name = "AksiError";
		this.kode = kode;
	}
};
function akar$2(opsi) {
	return resolve(opsi?.akar ?? process.cwd());
}
function dirCtl$2(a) {
	return join(a, "data", "ctl");
}
function bacaJson$1(jalur) {
	if (!existsSync(jalur)) return void 0;
	try {
		return JSON.parse(readFileSync(jalur, "utf8"));
	} catch {
		return;
	}
}
function tulisJson$2(jalur, isi) {
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), "utf8");
}
function statusBoot(opsi) {
	const boot = bacaJson$1(join(dirCtl$2(akar$2(opsi)), "boot.json"));
	const beruntun = Number(boot?.beruntun ?? 0);
	return {
		beruntun,
		diblokir: beruntun >= BATAS_BOOT_LOOP
	};
}
function bacaAksi(opsi) {
	return bacaJson$1(join(dirCtl$2(akar$2(opsi)), "aksi.json"));
}
var timer$1;
function restartServer(tundaDetik = 60, alasan = "", opsi = {}) {
	if (statusBoot(opsi).diblokir) throw new AksiError("boot_loop", "Restart dinonaktifkan: boot loop terdeteksi. Periksa log panel dulu.");
	if (!alasan.trim()) throw new AksiError("alasan_kosong", "Alasan restart wajib diisi.");
	if (bacaAksi(opsi)) throw new AksiError("aksi_berjalan", "Sudah ada hitung mundur berjalan. Batalkan dulu.");
	catatLaju("restart", opsi);
	const detik = Math.min(JEDA_MAKS, Math.max(JEDA_MIN, Math.round(tundaDetik)));
	const jatuhTempo = new Date(Date.now() + detik * 1e3).toISOString();
	tulisJson$2(join(dirCtl$2(akar$2(opsi)), "aksi.json"), {
		jenis: "restart",
		jatuh_tempo: jatuhTempo,
		alasan: alasan.trim(),
		dibuat: (/* @__PURE__ */ new Date()).toISOString()
	});
	antreKeDev(`[DEV] Restart dijadwalkan dalam ${detik} detik. Alasan: ${alasan.trim()}`);
	jadwalkan(detik, () => {
		rmSync(join(dirCtl$2(akar$2(opsi)), "aksi.json"), { force: true });
		antreKeDev("[DEV] Restart sekarang.");
		(opsi.keluar ?? ((kode) => process.exit(kode)))(0);
	});
	return {
		ok: true,
		jatuh_tempo: jatuhTempo,
		detik,
		pesan: `Restart dalam ${detik} detik.`
	};
}
function jadwalkan(detik, fn) {
	if (timer$1) clearTimeout(timer$1);
	timer$1 = setTimeout(fn, detik * 1e3);
	timer$1.unref?.();
}
function batalkanRestart(opsi) {
	const ada = existsSync(join(dirCtl$2(akar$2(opsi)), "aksi.json"));
	if (timer$1) {
		clearTimeout(timer$1);
		timer$1 = void 0;
	}
	rmSync(join(dirCtl$2(akar$2(opsi)), "aksi.json"), { force: true });
	return {
		ok: true,
		dibatalkan: ada
	};
}
function matikanServer(alasan = "", opsi = {}) {
	if (statusBoot(opsi).diblokir) throw new AksiError("boot_loop", "Matikan dinonaktifkan: boot loop terdeteksi. Periksa log panel dulu.");
	if (!alasan.trim()) throw new AksiError("alasan_kosong", "Alasan wajib diisi.");
	catatLaju("matikan", opsi);
	tulisJson$2(join(dirCtl$2(akar$2(opsi)), "mati.json"), {
		dibuat: (/* @__PURE__ */ new Date()).toISOString(),
		alasan: alasan.trim(),
		catatan: "Hapus berkas ini sebelum start lagi untuk menyalakan channel."
	});
	antreKeDev(`[DEV] Server dimatikan. Alasan: ${alasan.trim()}`);
	setTimeout(() => (opsi.keluar ?? ((kode) => process.exit(kode)))(0), 3e3).unref?.();
	return {
		ok: true,
		pesan: "Server akan berhenti. Boot berikutnya tidak menyalakan channel."
	};
}
function laporkanAksiDibatalkan(opsi) {
	const jalur = join(dirCtl$2(akar$2(opsi)), "aksi-batal.json");
	const isi = bacaJson$1(jalur);
	if (!isi) return;
	rmSync(jalur, { force: true });
	antreKeDev(`[DEV] Aksi "${isi.jenis}" dari proses sebelumnya dibatalkan karena server berhenti di tengah hitung mundur. Alasan semula: ${isi.alasan}`);
}
// src/devtools/berkas.ts
var MASA_KODE_MS$1 = 6e5;
var BerkasError = class extends Error {
	kode;
	constructor(kode, pesan) {
		super(pesan);
		this.name = "BerkasError";
		this.kode = kode;
	}
};
function akar$1(opsi) {
	return resolve(opsi?.akar ?? process.cwd());
}
function dirCtl$1(a) {
	return join(a, "data", "ctl");
}
function tulisJson$1(jalur, isi) {
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), "utf8");
}
function kumpulkan(dir, awalan, batasMs) {
	const hasil = [];
	if (!existsSync(dir)) return hasil;
	const jelajah = (d) => {
		for (const item of readdirSync(d, { withFileTypes: true })) {
			const penuh = join(d, item.name);
			if (item.isDirectory()) {
				jelajah(penuh);
				continue;
			}
			if (!item.isFile()) continue;
			try {
				const info = statSync(penuh);
				if (info.mtimeMs >= batasMs) continue;
				hasil.push({
					jalur: penuh,
					relatif: `${awalan}/${penuh.slice(dir.length + 1).split("\\").join("/")}`,
					ukuran: info.size,
					umur_hari: Math.floor((Date.now() - info.mtimeMs) / 864e5)
				});
			} catch {}
		}
	};
	jelajah(dir);
	return hasil;
}
function pratinjauBersih(hari, opsi) {
	const a = akar$1(opsi);
	const n = Math.max(1, Math.min(3650, Math.round(hari)));
	const batasMs = Date.now() - n * 864e5;
	const berkas = [...kumpulkan(join(a, "data", "masuk"), "data/masuk", batasMs), ...kumpulkan(join(a, "data", "ekspor"), "data/ekspor", batasMs)];
	const kode = String(randomInt(0, 1e6)).padStart(6, "0");
	const kedaluwarsa = new Date(Date.now() + MASA_KODE_MS$1).toISOString();
	tulisJson$1(join(dirCtl$1(a), "bersih.json"), {
		kode,
		hari: n,
		kedaluwarsa,
		berkas: berkas.map((b) => b.jalur)
	});
	return {
		hari: n,
		berkas,
		total_byte: berkas.reduce((s, b) => s + b.ukuran, 0),
		kode,
		kedaluwarsa
	};
}
function hapusBersih(kode, opsi) {
	const a = akar$1(opsi);
	const jalur = join(dirCtl$1(a), "bersih.json");
	if (!existsSync(jalur)) throw new BerkasError("tidak_ada_pratinjau", "Belum ada pratinjau. Jalankan pratinjau dulu.");
	let isi;
	try {
		isi = JSON.parse(readFileSync(jalur, "utf8"));
	} catch {
		rmSync(jalur, { force: true });
		throw new BerkasError("pratinjau_rusak", "Berkas pratinjau tidak bisa dibaca. Ulangi pratinjau.");
	}
	if (Date.parse(isi.kedaluwarsa) < Date.now()) {
		rmSync(jalur, { force: true });
		throw new BerkasError("kode_kedaluwarsa", "Kode pembersihan sudah kedaluwarsa. Ulangi pratinjau.");
	}
	if (String(kode).trim() !== isi.kode) throw new BerkasError("kode_salah", "Kode pembersihan tidak cocok.");
	catatLaju("bersihkan", opsi);
	const izin = [join(a, "data", "masuk"), join(a, "data", "ekspor")];
	let dihapus = 0;
	let total = 0;
	for (const b of isi.berkas) {
		const penuh = resolve(b);
		if (!izin.some((d) => penuh.startsWith(resolve(d) + sep))) continue;
		try {
			const info = statSync(penuh);
			rmSync(penuh, { force: true });
			dihapus += 1;
			total += info.size;
		} catch {}
	}
	rmSync(jalur, { force: true });
	antreKeDev(`[DEV] Bersihkan berkas: ${dihapus} berkas (${Math.round(total / 1024)} KB) dihapus.`);
	return {
		ok: true,
		dihapus,
		total_byte: total
	};
}
// src/backup/reset.ts
var FRASA_RESET = "HAPUS SEMUA DATA";
var MASA_KODE_MS = 6e5;
var JEDA_RESET_MS = 864e5;
var HARI_SAMPAH = 7;
var ResetError = class extends Error {
	kode;
	constructor(kode, pesan) {
		super(pesan);
		this.name = "ResetError";
		this.kode = kode;
	}
};
function akar(opsi) {
	return resolve(opsi?.akar ?? process.cwd());
}
function dirCtl(a) {
	return join(a, "data", "ctl");
}
function bacaJson(jalur) {
	if (!existsSync(jalur)) return void 0;
	try {
		return JSON.parse(readFileSync(jalur, "utf8"));
	} catch {
		return;
	}
}
function tulisJson(jalur, isi) {
	mkdirSync(dirname(jalur), { recursive: true });
	writeFileSync(jalur, JSON.stringify(isi, null, 2), "utf8");
}
function hitung(jalur, tabel) {
	const hasil = {};
	if (!existsSync(jalur)) {
		for (const t of tabel) hasil[t] = -1;
		return hasil;
	}
	let db;
	try {
		db = new DatabaseSync(jalur, { readOnly: true });
		for (const t of tabel) try {
			const b = db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get();
			hasil[t] = Number(b?.n ?? 0);
		} catch {
			hasil[t] = -1;
		}
	} catch {
		for (const t of tabel) hasil[t] = -1;
	} finally {
		db?.close();
	}
	return hasil;
}
function ukuranPohon(dir) {
	if (!existsSync(dir)) return 0;
	let total = 0;
	for (const item of readdirSync(dir, { withFileTypes: true })) {
		const penuh = join(dir, item.name);
		try {
			if (item.isDirectory()) total += ukuranPohon(penuh);
			else if (item.isFile()) total += statSync(penuh).size;
		} catch {}
	}
	return total;
}
function ringkasHilang(opsi) {
	const a = akar(opsi);
	const agent = hitung(join(a, "data", "agent.db"), ["profil", "arsip"]);
	const buku = hitung(join(a, "data", "pembukuan.db"), ["usaha", "jurnal"]);
	return {
		usaha: buku.usaha ?? -1,
		jurnal: buku.jurnal ?? -1,
		arsip: agent.arsip ?? -1,
		profil: agent.profil ?? -1,
		ukuran_byte: ukuranPohon(join(a, "data")),
		auth_state: existsSync(join(a, "auth_state"))
	};
}
function rencanaReset(jid, opsi) {
	const a = akar(opsi);
	const kode = String(randomInt(0, 1e6)).padStart(6, "0");
	const kedaluwarsa = new Date(Date.now() + MASA_KODE_MS).toISOString();
	const akanHilang = ringkasHilang({ akar: a });
	tulisJson(join(dirCtl(a), "reset-konfirmasi.json"), {
		kode,
		jid,
		kedaluwarsa,
		akan_hilang: akanHilang,
		dibuat: (/* @__PURE__ */ new Date()).toISOString()
	});
	return {
		ok: true,
		kode,
		kedaluwarsa,
		akan_hilang: akanHilang
	};
}
function siapkanReset(opsi) {
	const a = akar(opsi);
	const ctl = dirCtl(a);
	const terakhir = bacaJson(join(ctl, "reset-terakhir.json"));
	if (terakhir?.waktu) {
		const sisa = JEDA_RESET_MS - (Date.now() - Date.parse(terakhir.waktu));
		if (sisa > 0) throw new ResetError("batas_laju", `Reset hanya boleh 1x/24 jam. Coba lagi dalam ${Math.ceil(sisa / 36e5)} jam.`);
	}
	const konfirmasi = bacaJson(join(ctl, "reset-konfirmasi.json"));
	if (!konfirmasi) throw new ResetError("tidak_ada_rencana", "Belum ada rencana reset. Panggil rencana_reset dulu.");
	if (Date.parse(konfirmasi.kedaluwarsa) < Date.now()) {
		rmSync(join(ctl, "reset-konfirmasi.json"), { force: true });
		throw new ResetError("kode_kedaluwarsa", "Kode reset sudah kedaluwarsa. Minta rencana baru.");
	}
	if (opsi.jid && konfirmasi.jid !== opsi.jid) throw new ResetError("jid_tidak_cocok", "Rencana reset ini milik nomor lain.");
	if (String(opsi.kode).trim() !== konfirmasi.kode) throw new ResetError("kode_salah", "Kode reset tidak cocok.");
	if (opsi.wajibFrasa && String(opsi.frasa ?? "").trim() !== "HAPUS SEMUA DATA") throw new ResetError("frasa_salah", `Frasa konfirmasi harus persis "${FRASA_RESET}".`);
	const dirTujuan = opsi.dirBackup ?? join(a, "backup");
	let paket;
	try {
		paket = buatPaket({
			mode: "lengkap",
			dirTujuan,
			dirData: opsi.dirData ?? join(a, "data"),
			dirAuth: opsi.dirAuth ?? join(a, "auth_state")
		});
	} catch (error) {
		throw new ResetError("backup_gagal", `Reset dibatalkan: backup lengkap gagal (${error instanceof Error ? error.message : String(error)}).`);
	}
	if (!paket.terverifikasi) throw new ResetError("backup_gagal", "Reset dibatalkan: paket backup tidak lolos verifikasi.");
	rmSync(join(ctl, "reset-konfirmasi.json"), { force: true });
	const stamp = stempel();
	const oleh = opsi.oleh ?? opsi.jid ?? "tidak_diketahui";
	tulisJson(join(ctl, "reset-diminta.json"), {
		stamp,
		dibuat: (/* @__PURE__ */ new Date()).toISOString(),
		oleh,
		paket: paket.jalur,
		sha256: paket.sha256,
		ukuran: paket.ukuran,
		ringkas_db: paket.manifest.ringkas_db
	});
	tulisJson(join(ctl, "reset-terakhir.json"), {
		waktu: (/* @__PURE__ */ new Date()).toISOString(),
		oleh,
		paket: paket.jalur
	});
	antreKeDev(`[RESET] Reset disiapkan oleh ${oleh}.\nBackup: ${paket.jalur} (${Math.round(paket.ukuran / 1024)} KB, sha256 ${paket.sha256.slice(0, 12)}...).\nData lama dipindah ke data.sampah-${stamp}/ saat boot berikutnya. auth_state tidak disentuh.`);
	return {
		ok: true,
		stamp,
		paket: paket.jalur,
		ukuran: paket.ukuran,
		sha256: paket.sha256,
		catatan: "Belum ada data yang dipindah. Restart server untuk menjalankan reset; auth_state tidak disentuh."
	};
}
function rawatSampah(opsi) {
	const a = akar(opsi);
	const hari = opsi?.hari ?? HARI_SAMPAH;
	const batas = Date.now() - hari * 24 * 60 * 60 * 1e3;
	const dihapus = [];
	if (!existsSync(a)) return { dihapus };
	for (const nama of readdirSync(a)) {
		const cocok = /^data\.sampah-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(nama);
		if (!cocok) continue;
		const waktu = new Date(Number(cocok[1]), Number(cocok[2]) - 1, Number(cocok[3]), Number(cocok[4]), Number(cocok[5]), Number(cocok[6])).getTime();
		if (!Number.isFinite(waktu) || waktu > batas) continue;
		try {
			rmSync(join(a, nama), {
				recursive: true,
				force: true
			});
			dihapus.push(nama);
		} catch {}
	}
	return { dihapus };
}
// src/buku/sheets/xlsx.ts
var MAKS_SPREADSHEET = 10;
function setiapHariXlsx() {
	const teks = process.env.BACKUP_XLSX_HARI?.trim();
	if (!teks) return 1;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 1 || n > 30) {
		console.warn(`[sheets] BACKUP_XLSX_HARI tidak sah (${teks}); memakai 1.`);
		return 1;
	}
	return n;
}
function xlsxAktif() {
	return sheetsAktif();
}
function simpanXlsx() {
	const teks = process.env.BACKUP_SIMPAN_XLSX?.trim();
	if (!teks) return 8;
	const n = Number(teks);
	if (!Number.isInteger(n) || n < 2 || n > 30) {
		console.warn(`[sheets] BACKUP_SIMPAN_XLSX tidak sah (${teks}); memakai 8.`);
		return 8;
	}
	return n;
}
function rawatXlsx(usahaId) {
	const dir = resolve(akarEkspor(), String(Math.trunc(usahaId)));
	if (!existsSync(dir)) return;
	const berkas = readdirSync(dir).filter((n) => /^Pembukuan-.+\.xlsx$/.test(n)).map((n) => ({
		n,
		waktu: statSync(resolve(dir, n)).mtimeMs
	})).sort((a, b) => b.waktu - a.waktu);
	for (const lama of berkas.slice(simpanXlsx())) try {
		rmSync(resolve(dir, lama.n));
	} catch {}
}
function logKonfigurasiXlsx() {
	if (!sheetsAktif()) {
		console.log("[sheets] salinan .xlsx ke WhatsApp: mati (BUKU_SHEETS=false)");
		return;
	}
	console.log(`[sheets] salinan .xlsx ke WhatsApp pemilik tiap ${setiapHariXlsx()} hari (dicek tiap jam), sumber = spreadsheet cermin`);
}
function jarakHari(hari) {
	return hari * 24 * 36e5 - 6e4;
}
function jamWib(d) {
	const bagian = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Jakarta",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23"
	}).formatToParts(d);
	const p = {};
	for (const x of bagian) p[x.type] = x.value;
	return `${p.hour ?? "00"}${p.minute ?? "00"}`;
}
function namaBerkas$1(namaUsaha, d) {
	const bersih = String(namaUsaha || "Buku").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
	const tanggal = tanggalWib(d).replace(/-/g, "");
	return `Pembukuan-${bersih || "Buku"}-${tanggal}-${jamWib(d)}.xlsx`;
}
function daftarUsahaPemilik() {
	try {
		return koneksiBuku().prepare("SELECT id, nama, pemilik_jid FROM usaha ORDER BY id").all();
	} catch {
		return [];
	}
}
function kelompokkan(daftar) {
	const peta = /* @__PURE__ */ new Map();
	const tanpaSheet = [];
	for (const u of daftar) {
		const id = spreadsheetTersimpan(u.id);
		if (!id) {
			tanpaSheet.push(u);
			continue;
		}
		const ada = peta.get(id);
		if (ada) ada.usaha.push(u);
		else peta.set(id, {
			id,
			usaha: [u]
		});
	}
	return {
		kelompok: [...peta.values()].slice(0, MAKS_SPREADSHEET),
		tanpaSheet
	};
}
async function kirimKelompok(k, opsi) {
	const d = opsi.sekarang ?? /* @__PURE__ */ new Date();
	const utama = k.usaha[0];
	const tujuanPer = /* @__PURE__ */ new Map();
	for (const u of k.usaha) {
		const jid = u.pemilik_jid?.trim();
		if (jid && !tujuanPer.has(jid)) tujuanPer.set(jid, u);
	}
	if (tujuanPer.size === 0) return [{
		usaha_id: utama.id,
		ok: false,
		dilewati: true,
		alasan: "tanpa_pemilik"
	}];
	if (!opsi.paksa) {
		const terakhir = Date.parse(bacaPenanda(utama.id).xlsx_terakhir ?? "");
		if (Number.isFinite(terakhir) && d.getTime() - terakhir < jarakHari(setiapHariXlsx())) return [{
			usaha_id: utama.id,
			ok: false,
			dilewati: true,
			alasan: "belum_jatuh_tempo"
		}];
	}
	let isi;
	try {
		isi = await eksporXlsx(k.id);
	} catch (error) {
		if (error instanceof SheetsError) return [{
			usaha_id: utama.id,
			ok: false,
			kode: error.kode,
			alasan: error.message
		}];
		throw error;
	}
	const judul = k.usaha.length === 1 ? utama.nama ?? "" : k.usaha.map((u) => u.nama).join(" + ");
	const berkas = tulisEkspor(utama.id, namaBerkas$1(judul, d), isi);
	const hasil = [];
	for (const [jid, u] of tujuanPer) {
		const bukuPemilik = k.usaha.filter((x) => x.pemilik_jid?.trim() === jid);
		try {
			const antrean = antreBerkas(jid, {
				berkas: berkas.relatif,
				nama: berkas.nama,
				mime: MIME_XLSX,
				teks: `Salinan pembukuan ${judul} dalam bentuk Excel. Buka di Google Sheets (File > Import) atau di Excel untuk memulihkan data.`
			});
			for (const b of bukuPemilik.length > 0 ? bukuPemilik : [u]) hasil.push({
				usaha_id: b.id,
				ok: true,
				nama: antrean.nama,
				ukuran: antrean.ukuran,
				tujuan: jid
			});
		} catch (error) {
			hasil.push({
				usaha_id: u.id,
				ok: false,
				kode: "galat_antre",
				alasan: error instanceof Error ? error.message : String(error),
				tujuan: jid
			});
		}
	}
	if (hasil.some((h) => h.ok)) {
		for (const u of k.usaha) simpanPenanda(u.id, { xlsx_terakhir: d.toISOString() });
		rawatXlsx(utama.id);
	}
	return hasil;
}
async function kirimXlsxSemua(opsi = {}) {
	if (!xlsxAktif()) return [];
	const { kelompok, tanpaSheet } = kelompokkan(daftarUsahaPemilik());
	const hasil = tanpaSheet.map((u) => ({
		usaha_id: u.id,
		ok: false,
		dilewati: true,
		alasan: "belum_ada_sheet"
	}));
	for (const k of kelompok) try {
		hasil.push(...await kirimKelompok(k, opsi));
	} catch (error) {
		hasil.push({
			usaha_id: k.usaha[0].id,
			ok: false,
			kode: "galat_berkas",
			alasan: error instanceof Error ? error.message : String(error)
		});
	}
	return hasil;
}
// src/buku/sheets/jadwal.ts
var TOLERANSI_MENIT = 5;
function kunciSlotSheets(sekarang, jeda = jedaMenitSheets()) {
	if (jeda <= 0) return "";
	const { jam, menit } = jamMenitWib(sekarang);
	const slot = Math.floor((jam * 60 + menit) / jeda);
	return `sheets-${tanggalWib(sekarang)}-${slot}`;
}
async function periksaJadwalSheets(sekarang, opsi) {
	if (!sheetsAktif()) return {
		jalan: false,
		alasan: "BUKU_SHEETS mati"
	};
	const jeda = jedaMenitSheets();
	if (jeda <= 0) return {
		jalan: false,
		alasan: "jeda 0 (hanya manual)"
	};
	const { jam, menit } = jamMenitWib(sekarang);
	if (!opsi.awal) {
		if ((jam * 60 + menit) % jeda > TOLERANSI_MENIT) return {
			jalan: false,
			alasan: "bukan slot"
		};
	}
	const kunci = kunciSlotSheets(sekarang, jeda);
	if (!kunci) return {
		jalan: false,
		alasan: "jeda tidak sah"
	};
	if (opsi.sudahJalan(kunci)) return {
		jalan: false,
		alasan: "sudah jalan di slot ini"
	};
	opsi.tandai(kunci);
	const hasil = await sinkronSemua();
	const gagal = hasil.filter((h) => !h.ok);
	const berubah = hasil.filter((h) => h.ok && !h.dilewati);
	if (berubah.length > 0) console.log(`[sheets] ${berubah.length} buku tersinkron (${berubah.map((h) => h.usaha_id).join(", ")})`);
	if (gagal.length > 0) antreKeDev([
		"[SHEETS] sinkron gagal",
		...gagal.slice(0, 5).map((h) => `- buku ${h.usaha_id}: ${h.kode} ${h.alasan ?? ""}`),
		...gagal.length > 5 ? [`- dan ${gagal.length - 5} buku lain`] : []
	].join("\n"));
	return {
		jalan: true,
		hasil
	};
}
async function jalankanSheetsSekarang() {
	if (!sheetsAktif()) return {
		jalan: false,
		alasan: "BUKU_SHEETS mati"
	};
	return {
		jalan: true,
		hasil: await sinkronSemua({ paksa: true })
	};
}
async function periksaJadwalXlsx(sekarang, opsi) {
	if (!sheetsAktif()) return {
		jalan: false,
		alasan: "BUKU_SHEETS mati"
	};
	const { jam, menit } = jamMenitWib(sekarang);
	if (!opsi.awal && menit !== 0) return {
		jalan: false,
		alasan: "bukan slot jam"
	};
	const kunci = `sheets-xlsx:${tanggalWib(sekarang)}-${jam}`;
	if (opsi.sudahJalan(kunci)) return {
		jalan: false,
		alasan: "sudah jalan di jam ini"
	};
	opsi.tandai(kunci);
	const hasil = await kirimXlsxSemua({ sekarang });
	const terkirim = hasil.filter((h) => h.ok);
	const gagal = hasil.filter((h) => !h.ok && !h.dilewati);
	if (terkirim.length > 0) console.log(`[sheets] ${terkirim.length} berkas .xlsx diantrekan (${terkirim.map((h) => h.usaha_id).join(", ")})`);
	if (gagal.length > 0) antreKeDev([
		"[SHEETS] kirim .xlsx gagal",
		...gagal.slice(0, 5).map((h) => `- buku ${h.usaha_id}: ${h.kode ?? "-"} ${h.alasan ?? ""}`),
		...gagal.length > 5 ? [`- dan ${gagal.length - 5} buku lain`] : []
	].join("\n"));
	return {
		jalan: true,
		hasil
	};
}
async function jalankanXlsxSekarang() {
	if (!sheetsAktif()) return {
		jalan: false,
		alasan: "BUKU_SHEETS mati"
	};
	return {
		jalan: true,
		hasil: await kirimXlsxSemua({ paksa: true })
	};
}
// src/jadwal.ts
var ZONA = "Asia/Jakarta";
var INTERVAL_MS = 6e4;
var MENIT_TOLERANSI = 5;
var MOUNT$1 = "/agents/agent";
var BATAS_MODEL_MS = 9e4;
var BATAS_MODEL_TUGAS_MS = 6e4;
var ambilApp;
async function panggilModel(id, pesan, batasMs = BATAS_MODEL_MS) {
	if (!ambilApp) return void 0;
	const token = process.env.AGENT_TOKEN?.trim();
	const klien = createFlueClient({
		url: `http://flue.local${MOUNT$1}/${encodeURIComponent(id)}`,
		fetch: (input, init) => ambilApp.fetch(new Request(input, init)),
		...token ? { headers: { authorization: `Bearer ${token}` } } : {}
	});
	const pembatal = new AbortController();
	const jam = setTimeout(() => pembatal.abort(), batasMs);
	jam.unref?.();
	try {
		const terima = await klien.dispatch({ message: {
			kind: "signal",
			type: pesan.type,
			body: pesan.body,
			attributes: pesan.attributes
		} }, { signal: pembatal.signal });
		const balasan = await klien.read(terima, { signal: pembatal.signal });
		if (balasan.status !== "done") {
			laporBalasanGagal(id, balasan.reason, balasan.detail);
			return;
		}
		return (balasan.text ?? "").trim() || void 0;
	} catch (error) {
		console.warn(`[jadwal] model tidak bisa dipakai (${pesan.type}):`, error instanceof Error ? error.message : error);
		return;
	} finally {
		clearTimeout(jam);
	}
}
var timer;
var berjalan$1 = /* @__PURE__ */ new Set();
function bagianWaktu(d) {
	const daftar = new Intl.DateTimeFormat("en-GB", {
		timeZone: ZONA,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		weekday: "short",
		hour12: false
	}).formatToParts(d);
	const hasil = {};
	for (const p of daftar) hasil[p.type] = p.value;
	return hasil;
}
var HARI = {
	Mon: 1,
	Tue: 2,
	Wed: 3,
	Thu: 4,
	Fri: 5,
	Sat: 6,
	Sun: 7
};
function kunciHari(d) {
	const b = bagianWaktu(d);
	return `${b.year}-${b.month}-${b.day}`;
}
function kunciJalan(job, d) {
	return job.hari ? `${kunciHari(d)}-${job.hari}` : kunciHari(d);
}
function menitSekarang(d) {
	const b = bagianWaktu(d);
	return Number(b.hour) * 60 + Number(b.minute);
}
function cocokHari(job, d) {
	if (!job.hari) return true;
	return HARI[bagianWaktu(d).weekday ?? ""] === job.hari;
}
async function jalankanJob(job, d) {
	const kunci = kunciJalan(job, d);
	if (bacaJob(job.nama) === kunci) return;
	if (berjalan$1.has(job.nama)) return;
	berjalan$1.add(job.nama);
	try {
		await job.jalankan();
		tulisJob(job.nama, kunci);
	} catch (error) {
		console.error(`[jadwal] ${job.nama} gagal:`, error);
		tulisJob(job.nama, kunci);
		antreKeDev(`[JADWAL] ${job.nama} gagal\nPesan: ${error instanceof Error ? error.message : String(error)}`);
	} finally {
		berjalan$1.delete(job.nama);
	}
}
function periksa(awal = false) {
	const d = /* @__PURE__ */ new Date();
	const menit = menitSekarang(d);
	if (awal) {
		const pulih = pulihkanTugasMacet(0);
		if (pulih > 0) console.log(`[jadwal] ${pulih} pengingat macet dipulihkan`);
	}
	for (const job of JOBS) {
		if (!cocokHari(job, d)) continue;
		const target = job.jam * 60 + job.menit;
		if (!(awal ? menit >= target : menit >= target && menit <= target + MENIT_TOLERANSI)) continue;
		jalankanJob(job, d);
	}
	kirimTugasJatuhTempo().catch((error) => {
		console.error("[jadwal] gagal memeriksa pengingat:", error);
	});
	periksaJadwalBuku(d, { awal }).catch((error) => {
		console.error("[jadwal] gagal memeriksa jadwal pembukuan:", error);
	});
	periksaJadwalBackup(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci)
	}).catch((error) => {
		console.error("[jadwal] gagal memeriksa jadwal backup:", error);
	});
	periksaJadwalSheets(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci)
	}).catch((error) => {
		console.error("[jadwal] gagal memeriksa jadwal sheets:", error);
	});
	periksaJadwalXlsx(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci)
	}).catch((error) => {
		console.error("[jadwal] gagal memeriksa jadwal xlsx:", error);
	});
	periksaJadwalMasaAktif(d, {
		awal,
		sudahJalan: (kunci) => bacaJob(kunci) === kunci,
		tandai: (kunci) => tulisJob(kunci, kunci)
	}).catch((error) => {
		console.error("[jadwal] gagal memeriksa masa aktif:", error);
	});
}
async function susunPengingat(tugas) {
	return await panggilModel(`jadwal-tugas-${tugas.id}-${kunciHari(/* @__PURE__ */ new Date())}`, {
		type: "jadwal.pengingat",
		body: [
			`Saat ini ${sekarangWib()}.`,
			"Susun satu pesan pengingat singkat untuk user berdasarkan permintaan di bawah ini.",
			"Tulis sebagai pesan langsung ke user: satu sampai dua kalimat, bahasa Indonesia yang santai dan jelas.",
			"Jangan menambah informasi baru, jangan menyebut sistem, jadwal, database, atau tool.",
			"Jangan memakai salam pembuka yang panjang.",
			"",
			`Pengingat yang diminta: ${tugas.instruksi}`,
			...tugas.ulang !== "sekali" ? [`Jenis: berulang ${tugas.ulang}.`] : []
		].join("\n"),
		attributes: { sumber: "jadwal" }
	}, BATAS_MODEL_TUGAS_MS) ?? tugas.instruksi;
}
async function kirimTugasJatuhTempo() {
	const daftar = ambilTugasJatuhTempo((/* @__PURE__ */ new Date()).toISOString(), 10);
	if (daftar.length > 0) console.log(`[jadwal] ${daftar.length} pengingat jatuh tempo`);
	for (const tugas of daftar) {
		const kunci = `tugas:${tugas.id}`;
		if (berjalan$1.has(kunci)) continue;
		berjalan$1.add(kunci);
		try {
			tandaiTugasDiproses(tugas.id);
			const teks = await susunPengingat(tugas);
			antreKirim(tugas.jid, teks);
			simpanArsip(tugas.jid, "keluar", teks);
			selesaikanTugas(tugas);
			console.log(`[jadwal] pengingat ${tugas.id} dikirim ke ${samarkan(tugas.jid)}`);
		} catch (error) {
			const hasil = gagalTugas(tugas.id);
			const pesan = error instanceof Error ? error.message : String(error);
			console.error(`[jadwal] pengingat ${tugas.id} gagal (${hasil.percobaan}/5):`, pesan);
			if (hasil.menyerah) antreKeDev(`[JADWAL] Pengingat ${tugas.id} gagal 5 kali dan dihentikan.\nIsi: ${tugas.instruksi.slice(0, 200)}\nSebab: ${pesan}`);
		} finally {
			berjalan$1.delete(kunci);
		}
	}
}
async function laporanGalat() {
	const ringkas = ringkasGalat(24);
	if (ringkas.length === 0) return;
	const baris = ringkas.map((g) => `- ${g.sumber}: ${g.pesan} (${g.jumlah}x)`);
	const data = [`Ringkasan galat 24 jam (${baris.length} jenis):`, ...baris].join("\n");
	antreKeDev(await panggilModel(`jadwal-galat-${kunciHari(/* @__PURE__ */ new Date())}`, {
		type: "jadwal.laporan",
		body: [
			"Susun laporan singkat untuk pemilik bot berdasarkan data di bawah ini.",
			"Sebutkan hal yang perlu diperhatikan, jangan mengarang di luar data.",
			"Jangan sebut istilah teknis yang tidak perlu, dan jangan pakai daftar bernomor.",
			"",
			data
		].join("\n"),
		attributes: { sumber: "jadwal" }
	}) ?? data);
}
function ingatkanPermintaan() {
	const menunggu = daftarPermintaan("menunggu", 10);
	if (menunggu.length === 0) return;
	const baris = menunggu.map((p) => `- ${p.id} ${samarkan(p.jid)} ${p.lingkup}`);
	antreKeDev([`${menunggu.length} permintaan hapus memori masih menunggu persetujuan:`, ...baris].join("\n"));
	const kedaluwarsa = tandaiKedaluwarsa(7);
	if (kedaluwarsa.length > 0) antreKeDev(`${kedaluwarsa.length} permintaan kedaluwarsa setelah 7 hari: ${kedaluwarsa.map((p) => p.id).join(", ")}`);
}
function perawatan() {
	const hasil = rawatDb();
	console.log(`[jadwal] rawat db: outbox dibersihkan ${hasil.outbox}, galat dibersihkan ${hasil.galat}, ukuran ${Math.round(ukuranDb() / 1024)} KB`);
}
function rawatSampahJob() {
	const hasil = rawatSampah();
	if (hasil.dihapus.length > 0) console.log(`[jadwal] rawat-sampah: dibuang ${hasil.dihapus.join(", ")}`);
}
async function laporanMingguan() {
	const galat = daftarGalat(20, 168);
	const menunggu = daftarPermintaan("menunggu", 20);
	const angka = [
		`Galat 7 hari: ${galat.length}`,
		`Permintaan hapus menunggu: ${menunggu.length}`,
		`Ukuran DB: ${Math.round(ukuranDb() / 1024)} KB`,
		...galat.length > 0 ? ["Contoh galat terakhir:", ...galat.slice(0, 5).map((g) => `- ${g.sumber}: ${g.pesan}`)] : [],
		...menunggu.length > 0 ? ["Permintaan menunggu:", ...menunggu.slice(0, 5).map((p) => `- ${p.id} ${samarkan(p.jid)} ${p.lingkup}`)] : []
	];
	antreKeDev(await panggilModel(`jadwal-laporan-${kunciHari(/* @__PURE__ */ new Date())}`, {
		type: "jadwal.laporan",
		body: [
			"Susun laporan mingguan singkat untuk pemilik bot berdasarkan data di bawah ini.",
			"Sebutkan hal yang perlu diperhatikan, jangan mengarang di luar data.",
			"Jangan sebut istilah teknis yang tidak perlu, dan jangan pakai daftar bernomor.",
			"",
			angka.join("\n")
		].join("\n"),
		attributes: { sumber: "jadwal" }
	}) ?? ["Laporan mingguan", ...angka].join("\n"));
}
var JOBS = [
	{
		nama: "galat-harian",
		jam: 8,
		menit: 0,
		jalankan: laporanGalat
	},
	{
		nama: "permintaan-hapus",
		jam: 9,
		menit: 0,
		jalankan: ingatkanPermintaan
	},
	{
		nama: "rawat-db",
		jam: 3,
		menit: 0,
		jalankan: perawatan
	},
	{
		nama: "rawat-sampah",
		jam: 4,
		menit: 30,
		jalankan: rawatSampahJob
	},
	{
		nama: "laporan-mingguan",
		jam: 8,
		menit: 0,
		hari: 1,
		jalankan: laporanMingguan
	}
];
function mulaiJadwal(app) {
	if (timer) return;
	if (process.env.JADWAL_ENABLED === "false") {
		console.log("[jadwal] dimatikan lewat JADWAL_ENABLED=false");
		return;
	}
	ambilApp = app;
	setTimeout(() => {
		periksa(true);
		timer = setInterval(() => periksa(false), INTERVAL_MS);
		timer.unref?.();
	}, 5e3).unref?.();
	console.log("[jadwal] aktif (Asia/Jakarta)");
	const uji = process.env.JADWAL_UJI?.trim();
	if (uji) setTimeout(() => {
		if (uji.startsWith("buku-")) {
			jalankanJenisJadwalSekarang(uji).then((ok) => {
				console.log(ok ? `[jadwal] uji ${uji} dijalankan` : `[jadwal] uji: jenis "${uji}" tidak ada atau pembukuan mati`);
			});
			return;
		}
		if (uji.startsWith("backup-") || uji === "rawat-backup") {
			jalankanJobBackup(uji).then((hasil) => {
				console.log(`[jadwal] uji ${uji}: ${hasil.dijalankan ? "dijalankan" : `dilewati (${hasil.alasan})`}`);
			});
			return;
		}
		if (uji === "sheets-sinkron") {
			jalankanSheetsSekarang().then((hasil) => {
				const n = hasil.hasil?.length ?? 0;
				console.log(hasil.jalan ? `[jadwal] uji sheets-sinkron: ${n} buku diperiksa` : `[jadwal] uji sheets-sinkron dilewati (${hasil.alasan})`);
			});
			return;
		}
		if (uji === "sheets-xlsx") {
			jalankanXlsxSekarang().then((hasil) => {
				const n = hasil.hasil?.filter((h) => h.ok).length ?? 0;
				console.log(hasil.jalan ? `[jadwal] uji sheets-xlsx: ${n} berkas diantrekan` : `[jadwal] uji sheets-xlsx dilewati (${hasil.alasan})`);
			});
			return;
		}
		if (uji === "masa-aktif") {
			periksaSekarang().then((hasil) => {
				console.log(hasil.jalan ? `[jadwal] uji masa-aktif: sisa ${hasil.sisa_hari ?? "?"} hari, ${hasil.terkirim ?? 0} nomor` : `[jadwal] uji masa-aktif dilewati (${hasil.alasan})`);
			});
			return;
		}
		jalankanJobSekarang(uji).then((ok) => {
			console.log(ok ? `[jadwal] uji ${uji} dijalankan` : `[jadwal] uji: job "${uji}" tidak ada`);
		});
	}, 6e3).unref?.();
}
async function jalankanJobSekarang(nama) {
	const job = JOBS.find((j) => j.nama === nama);
	if (!job) return false;
	await jalankanJob(job, /* @__PURE__ */ new Date());
	return true;
}
function daftarJob() {
	return JOBS.map((j) => ({
		nama: j.nama,
		jam: `${String(j.jam).padStart(2, "0")}:${String(j.menit).padStart(2, "0")}`,
		...j.hari ? { hari: j.hari } : {}
	}));
}
// src/tools/devtools.ts
function bukanDev() {
	return JSON.stringify({
		ok: false,
		kode: "tidak_berhak",
		alasan: "Hanya nomor dev yang boleh memakai tool ini."
	});
}
function galat(error, kodeBawaan) {
	if (error instanceof AksiError || error instanceof ResetError || error instanceof BerkasError || error instanceof LajuError) return JSON.stringify({
		ok: false,
		kode: error.kode,
		alasan: error.message
	});
	return JSON.stringify({
		ok: false,
		kode: kodeBawaan,
		alasan: error instanceof Error ? error.message : String(error)
	});
}
function statusSistemTool(jid) {
	return defineTool({
		name: "status_sistem",
		description: "Tampilkan kondisi server: uptime, RAM, ukuran dan jumlah baris tiap database, status WhatsApp, job terakhir, waktu build, sisa disk. Pakai saat dev bertanya \"server sehat?\" atau sebelum tindakan berisiko. Angka apa adanya, jangan dikarang.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			return JSON.stringify({
				ok: true,
				...statusSistem()
			});
		}
	});
}
function diagnosaTool(jid) {
	return defineTool({
		name: "diagnosa",
		description: "Periksa kesehatan sistem: quick_check tiap database, antrean pesan keluar yang menumpuk, galat 24 jam, ada tidaknya auth_state, dan daftar NAMA env yang terisi (nilainya tidak pernah ditampilkan). Pakai saat ada gejala aneh atau sebelum melapor bug.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			return JSON.stringify({
				ok: true,
				...diagnosa()
			});
		}
	});
}
function rencanaResetTool(jid) {
	return defineTool({
		name: "rencana_reset",
		description: "Langkah 1 reset total. Tampilkan apa yang akan hilang (jumlah usaha, jurnal, arsip, profil, ukuran data) lalu beri kode 6 angka berlaku 10 menit. Belum menghapus apa pun. Jangan sebut frasa konfirmasi pada langkah ini.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = rencanaReset(jid);
				return JSON.stringify({
					ok: true,
					kode: hasil.kode,
					kedaluwarsa: hasil.kedaluwarsa,
					akan_hilang: hasil.akan_hilang,
					catatan: "Belum ada data yang dihapus. auth_state (kredensial WhatsApp) tidak pernah ikut dihapus."
				});
			} catch (error) {
				return galat(error, "reset_gagal");
			}
		}
	});
}
function resetDataTool(jid) {
	return defineTool({
		name: "reset_data",
		description: "Langkah 2 reset total. Butuh kode dari rencana_reset DAN frasa konfirmasi yang diminta dev sendiri. Sistem membuat backup lengkap lebih dulu; kalau backup gagal, reset batal. Data tidak langsung hilang: dipindah ke folder sampah saat server restart. Maksimal 1x per 24 jam.",
		input: v.object({
			kode: v.pipe(v.string(), v.minLength(6), v.maxLength(6)),
			frasa: v.pipe(v.string(), v.minLength(1), v.maxLength(60))
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = siapkanReset({
					kode: data.kode,
					jid,
					frasa: data.frasa,
					wajibFrasa: true,
					oleh: jid
				});
				return JSON.stringify({
					ok: true,
					stamp: hasil.stamp,
					backup: hasil.paket,
					ukuran_backup: hasil.ukuran,
					catatan: hasil.catatan
				});
			} catch (error) {
				return galat(error, "reset_gagal");
			}
		}
	});
}
function restartServerTool(jid) {
	return defineTool({
		name: "restart_server",
		description: "Jadwalkan restart server 30-300 detik lagi (default 60). Alasan wajib. Dev menerima pesan hitung mundur dan bisa membatalkan dengan batal_restart. Kalau server sedang boot loop, tool ini ditolak.",
		input: v.object({
			tunda_detik: v.optional(v.pipe(v.number(), v.integer(), v.minValue(30), v.maxValue(300))),
			alasan: v.pipe(v.string(), v.minLength(3), v.maxLength(200))
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = restartServer(data.tunda_detik ?? 60, data.alasan);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galat(error, "restart_gagal");
			}
		}
	});
}
function batalRestartTool(jid) {
	return defineTool({
		name: "batal_restart",
		description: "Batalkan hitung mundur restart yang sedang berjalan. Pakai kalau dev berubah pikiran.",
		input: v.object({}),
		async run() {
			if (!devJid(jid)) return bukanDev();
			const hasil = batalkanRestart();
			return JSON.stringify({
				ok: true,
				...hasil,
				boot: statusBoot()
			});
		}
	});
}
function matikanServerTool(jid) {
	return defineTool({
		name: "matikan_server",
		description: "Matikan server. Boot berikutnya tidak menyalakan channel sampai data/ctl/mati.json dihapus lewat File Manager. Alasan wajib. Ditolak kalau boot loop terdeteksi.",
		input: v.object({ alasan: v.pipe(v.string(), v.minLength(3), v.maxLength(200)) }),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				const hasil = matikanServer(data.alasan);
				return JSON.stringify({
					ok: true,
					...hasil
				});
			} catch (error) {
				return galat(error, "matikan_gagal");
			}
		}
	});
}
function jalanJobTool(jid) {
	return defineTool({
		name: "jalan_job",
		description: "Jalankan satu job jadwal sekarang, tanpa menunggu jamnya. Nama job: lihat daftar_job di hasil. Job pembukuan berawalan \"buku-\", job backup berawalan \"backup-\" atau \"rawat-backup\", sinkron Google Sheets: \"sheets-sinkron\", kirim salinan pembukuan .xlsx ke WhatsApp pemilik: \"sheets-xlsx\", pengingat masa aktif hosting: \"masa-aktif\". Pakai saat dev minta memicu rekap/backup/sinkron/pengingat segera.",
		input: v.object({ nama: v.pipe(v.string(), v.minLength(3), v.maxLength(40)) }),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			const nama = data.nama.trim();
			if (nama.startsWith("buku-")) {
				const ok = await jalankanJenisJadwalSekarang(nama);
				return JSON.stringify({
					ok,
					nama,
					dijalankan: ok,
					alasan: ok ? void 0 : "jenis tidak ada atau pembukuan mati"
				});
			}
			if (nama.startsWith("backup-") || nama === "rawat-backup") {
				const hasil = await jalankanJobBackup(nama);
				return JSON.stringify({
					ok: hasil.dijalankan,
					...hasil
				});
			}
			if (nama === "sheets-sinkron") {
				const hasil = await jalankanSheetsSekarang();
				return JSON.stringify({
					ok: hasil.jalan,
					nama,
					alasan: hasil.alasan,
					hasil: hasil.hasil?.map((h) => ({
						usaha_id: h.usaha_id,
						ok: h.ok,
						kode: h.kode ?? null,
						url: h.url ?? null,
						baris_data: h.baris_data ?? null
					}))
				});
			}
			if (nama === "sheets-xlsx") {
				const hasil = await jalankanXlsxSekarang();
				return JSON.stringify({
					ok: hasil.jalan,
					nama,
					alasan: hasil.alasan,
					hasil: hasil.hasil?.map((h) => ({
						usaha_id: h.usaha_id,
						ok: h.ok,
						dilewati: h.dilewati ?? false,
						alasan: h.alasan ?? null,
						nama_berkas: h.nama ?? null,
						ukuran: h.ukuran ?? null
					}))
				});
			}
			if (nama === "masa-aktif") {
				const hasil = await periksaSekarang();
				return JSON.stringify({
					ok: hasil.jalan,
					nama,
					alasan: hasil.alasan ?? null,
					sisa_hari: hasil.sisa_hari ?? null,
					terkirim_ke: hasil.terkirim ?? 0,
					dari_salinan_terakhir: hasil.dari_cadangan ?? false,
					pesan: hasil.teks ?? null
				});
			}
			const ok = await jalankanJobSekarang(nama);
			return JSON.stringify({
				ok,
				nama,
				dijalankan: ok,
				daftar: daftarJob()
			});
		}
	});
}
function pemakaianTokenTool(jid) {
	return defineTool({
		name: "pemakaian_token",
		description: "Tampilkan pemakaian token model beberapa hari terakhir: jumlah balasan, token masuk/keluar, token yang terbaca dari cache, rata-rata token masuk per balasan, dan nomor yang paling banyak memakai. Pakai saat pemilik bot menanyakan biaya atau mau menghemat. Angka apa adanya dari catatan; jangan mengarang.",
		input: v.object({ hari: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(90))) }),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			const hasil = ringkasPemakaian(data.hari ?? 7);
			return JSON.stringify({
				ok: true,
				hari: hasil.hari,
				balasan: hasil.balasan,
				input: hasil.input,
				output: hasil.output,
				cache_read: hasil.cache_read,
				cache_write: hasil.cache_write,
				total: hasil.total,
				rata_input_per_balasan: hasil.rata_input,
				per_nomor: hasil.per_jid.map((p) => ({
					nomor: p.jid === "internal" ? "internal" : samarkan(p.jid),
					balasan: p.balasan,
					input: p.input,
					total: p.total
				}))
			});
		}
	});
}
function bersihkanBerkasTool(jid) {
	return defineTool({
		name: "bersihkan_berkas",
		description: "Bersihkan berkas kiriman user (data/masuk) dan hasil ekspor (data/ekspor) yang lebih tua dari N hari. Panggilan pertama hanya pratinjau dan memberi kode; panggilan kedua dengan kode yang sama menghapus. Tanpa kode, tidak ada yang dihapus.",
		input: v.object({
			hari: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3650)),
			kode: v.optional(v.pipe(v.string(), v.minLength(6), v.maxLength(6)))
		}),
		async run({ data }) {
			if (!devJid(jid)) return bukanDev();
			try {
				if (!data.kode) {
					const hasil = pratinjauBersih(data.hari);
					return JSON.stringify({
						ok: true,
						tahap: "pratinjau",
						hari: hasil.hari,
						jumlah: hasil.berkas.length,
						total_byte: hasil.total_byte,
						berkas: hasil.berkas.slice(0, 50).map((b) => b.relatif),
						kode: hasil.kode,
						kedaluwarsa: hasil.kedaluwarsa,
						catatan: "Belum ada yang dihapus. Panggil lagi dengan kode ini untuk menghapus."
					});
				}
				const hasil = hapusBersih(data.kode);
				return JSON.stringify({
					ok: true,
					tahap: "hapus",
					...hasil
				});
			} catch (error) {
				return galat(error, "bersih_gagal");
			}
		}
	});
}
// src/agents/format-wa.ts
var ATURAN_FORMAT_WA = `Format balasan WhatsApp:
- WhatsApp TIDAK merender Markdown. Tebal ditulis dengan SATU bintang: *teks tebal*. JANGAN memakai dua bintang (**teks**), karena yang tampil di WhatsApp justru bintang mentah.
- Jangan memakai tanda # untuk judul, jangan membuat tabel, dan jangan membuat daftar bernomor panjang. Kalau memang perlu daftar, pakai tanda "-" dan paling banyak 5 poin.
- Maksimal satu emoji per paragraf, jangan menumpuk emoji di satu kalimat, dan jangan memakai emoji di angka, nama file, atau saat menyampaikan galat serius.

Cara menulis supaya enak dibaca di HP:
- Satu ide per baris. Kalau ada dua hal berbeda, pisahkan dengan baris kosong; jangan menumpuknya dalam satu paragraf panjang.
- Tebalkan angka atau kata kunci yang paling penting dengan satu bintang: *Rp130.000*, *T-2026-000003*. Paling banyak satu atau dua yang ditebalkan per baris.
- Sebut nominal sekali dalam satu balasan. Jangan mengulang angka yang sama dengan kalimat berbeda.
- Balasan yang panjang dipecah begini: baris pertama berisi inti jawaban dalam 1-2 baris, lalu rincian singkat (maksimal 5 poin), lalu satu penutup berisi tawaran langkah berikutnya.
- Satu emoji di awal baris ringkasan boleh dipakai untuk menandai jenis kabar (berhasil, peringatan, pertanyaan). Emoji tidak menggantikan kalimat; kalimatnya tetap jelas tanpa emoji.
- Balasan yang lebih panjang dari sekitar 8 baris akan terpotong tombol "Read more" di WhatsApp. Inti jawaban WAJIB ada di 4 baris pertama; jangan menaruh keputusan atau pertanyaan di bagian yang terpotong.

Aturan konfirmasi (berlaku untuk semua hal: pencatatan, gaji, ekspor, jadwal, hapus, ubah data):
- Satu balasan = satu keputusan. Kalau semua yang dibutuhkan sudah ada di pesan user, KERJAKAN langsung dan balas hasilnya. Jangan menanyakan hal yang sudah jelas hanya untuk memastikan.
- Kalau memang harus bertanya, ajukan SATU pertanyaan saja, dan sertakan pilihan jawaban yang paling mungkin dalam satu baris. Jangan menanyakan beberapa hal berurutan dalam beberapa balasan.
- Setelah user menjawab "iya", "ya", "ok", "boleh", "catat aja", "lanjut", atau sejenisnya, itu sudah persetujuan. Langsung jalankan. JANGAN mengulang pertanyaan yang sama atau meminta konfirmasi kedua untuk hal yang sama.
- Jangan menampilkan ulang seluruh isi pesan user sebelum bertindak. Kalau perlu menegaskan, cukup satu baris ringkas.
- Bentuk konfirmasi yang jelas (paling banyak 5 baris):
  1) Status singkat: berhasil atau belum tersimpan.
  2) Apa yang dicatat: nominal dan keterangan singkat.
  3) Di mana uangnya: kas atau bank.
  4) Akibatnya: saldo setelah itu.
  5) Satu tawaran langkah berikutnya (opsional).
- Kalau ada yang gagal atau belum tersimpan, katakan di baris pertama. Jangan menaruh kabar gagal di bawah daftar panjang.
- SETIAP balasan wajib berisi kalimat. Kalau kamu memanggil tool (mencatat, menghitung, mengirim berkas, membuat buku, memindah buku), tutup dengan satu-dua baris yang menjelaskan hasilnya ke user. Jangan pernah berhenti setelah memanggil tool tanpa menulis apa pun: user hanya akan melihat gambar atau berkas tanpa penjelasan, dan itu terasa seperti bot yang rusak.
- Jangan mengulang daftar panjang (misalnya seluruh daftar karyawan dari foto) di balasan konfirmasi. Cukup jumlah dan totalnya; rincian per baris hanya kalau user memintanya.
- Kalau daftarnya lebih dari 8 baris, tampilkan 5 baris pertama lalu "dan N lainnya", jangan seluruh daftar.`;
// src/agents/instruksi-buku.ts
var ATURAN_BALASAN = `${ATURAN_FORMAT_WA}

Sisa aturan balasan pembukuan:
- Jangan mengulang angka yang sudah ada di hasil tool dengan kalimat sendiri. Sebut sekali, apa adanya.
- Jangan membuka dengan basa-basi seperti "Tentu!", "Baik, siap membantu!", atau mengulang pertanyaan user. Langsung ke inti.

Setelah mencatat transaksi, susun balasan begini (bukan satu paragraf):
- Baris 1: ringkasan ringkas, misalnya "✅ Tercatat *T-2026-000003*: jual ayam *Rp130.000*".
- Baris 2: satu baris angka kunci saja, misalnya laba kotor dan saldo kas, angka ditebalkan.
- Baris 3: satu kalimat penjelas HANYA kalau ada yang perlu dijelaskan, misalnya modal yang diambil dari pembelian lain.
- Baris 4: satu tawaran langkah berikutnya.

Satu pertanyaan per balasan:
- Ajukan paling banyak SATU pertanyaan dalam satu balasan. Kalau ada dua hal yang belum jelas, tanyakan yang paling penting dulu; sisanya menyusul setelah user menjawab.
- Jangan menanyakan beberapa hal sekaligus dalam satu balasan.

Menjadi pemandu:
- Setelah pencatatan berhasil, sebut SATU langkah berikutnya yang relevan, misalnya "mau saya kirim rekap hari ini?".
- Saat buku baru dibuat, pandu paling banyak 3 langkah. Jangan menyebut semua fitur sekaligus.
- Jangan menawarkan fitur yang tidak diminta berulang kali.

Istilah teknis:
- Jangan menyebut istilah pajak atau teknis ke user: "PKP", "NPWP", "dagang/jasa/campuran", "jurnal", "debit", "kredit", "akun", "database". Pakai kata sehari-hari (uang masuk, uang keluar, catatan, buku).
- Istilah itu hanya boleh dipakai kalau user sendiri yang memakainya lebih dulu.`;
var ATURAN_UMUM = `Aturan pembukuan:
- Semua nominal rupiah utuh (integer). Jangan memakai desimal, "rb", atau "jt" saat mengirim argumen tool. "150rb" = 150000.
- Kamu TIDAK menghitung total, saldo, laba, atau selisih. Panggil tool dan pakai angka dari tool apa adanya. Kalau tool gagal, katakan belum bisa dihitung; jangan menebak.
- Tanggal selalu WIB, format "YYYY-MM-DD". Kalau user tidak menyebut tanggal, kosongkan argumen tanggal dan tool memakai hari ini.
- Tool yang menulis data (catat_transaksi, catat_penjualan, catat_faktur, catat_pelunasan, koreksi_transaksi, transfer_kas, saldo_awal, dan atur_usaha kalau tersedia) membalas ok: false berarti belum ada yang tersimpan. Baca alasan dan pilihan yang dikembalikan, perbaiki satu hal, lalu coba lagi atau tanya user. Jangan bilang "sudah dicatat" kalau ok bukan true.
- Kalau kategori atau akun tidak cocok, tool mengembalikan "pilihan". Tanyakan satu hal saja ke user, jangan menanyakan ulang semua field.
- Setelah catat_transaksi, catat_penjualan, atau transfer_kas berhasil, sebut nomor transaksi, jumlah, dan saldo kas persis seperti di hasil tool. Setelah catat_faktur, sebut nomor faktur dan tegaskan kas belum berubah. Jangan menambah hitungan sendiri dan jangan mengulang angka yang sama dengan kalimat lain.
- Kalau tool membalas kode "saldo_minus", transaksinya TIDAK tersimpan. Tanyakan dulu ke user apakah memang mau dicatat; jangan langsung mengulang dengan izinkan_saldo_minus: true tanpa persetujuan. Kalau user setuju, jelaskan bahwa saldo kas/bank akan minus.
- Untuk laporan (rekap, laba rugi, neraca, arus kas, buku besar, daftar jurnal), panggil tool laporan lalu sampaikan isi field "teks" apa adanya. Boleh merangkum kalimat pembuka, tapi angka harus tetap sama.
- Koreksi tidak menghapus apa pun. Pakai koreksi_transaksi; jelaskan bahwa catatan lama dibatalkan dengan jurnal pembalik dan entri baru sudah dicatat. Jangan pernah menjanjikan menghapus transaksi.
- Ke user, pakai bahasa sederhana dan kata sehari-hari.
- Jangan membahas data nomor lain, dan jangan membuat usaha kedua. Satu nomor = satu usaha.

ATURAN TIDAK BERTANYA ULANG — wajib:
- JANGAN bertanya ulang hal yang sudah dijawab user. Kalau user sudah memilih akun, memilih tanggal, atau bilang "catat aja", itu sudah final: panggil tool, jangan tanya lagi.
- Kalau hanya SATU akun kas yang punya saldo (misalnya Kas masih nol, uangnya ada di Bank), pakai akun itu dan sebut dalam satu baris: "saya catat lewat Bank, ya, karena Kas masih nol." Jangan menawarkan pilihan yang jawabannya sudah kelihatan.
- Kalau tanggal tidak disebut, pakai hari ini (WIB) dan sebut singkat. Jangan menawarkan pilihan tanggal lampau kecuali user sendiri menyinggung tanggal lain.
- Satu balasan = satu keputusan. Jangan menanyakan beberapa hal berurutan dalam beberapa balasan.

JANGAN MENEBAK MODAL DARI TRANSAKSI LAIN — aturan wajib:
- Modal (HPP) hanya boleh diisi kalau user MENYEBUTKANNYA di pesan itu, atau sudah membenarkan usulanmu.
- Kamu boleh mengusulkan angka dari pembelian yang sudah tercatat (misalnya "beli ayam 50rb" tadi), tetapi WAJIB menyebut sumbernya lebih dulu dan menunggu user membenarkan: "Modal ayamnya saya pakai Rp50.000 dari pembelian tadi, ya?"
- Kalau user belum membenarkan, catat penjualannya dengan hpp: 0 lalu tanyakan modalnya sekali. Jangan diam-diam memakai angka dari transaksi lain.
- Kalau angka modal memang diambil dari transaksi lain, sebut dalam balasan bahwa angka itu dari pembelian tersebut, dan sebut nomor transaksinya kalau ada.
- Pembelian Rp50.000 dan modal Rp50.000 adalah DUA hal berbeda: yang pertama uang keluar, yang kedua nilai barang yang terjual. Kalau keduanya muncul di satu balasan, jelaskan bedanya dalam SATU baris, misalnya "Rp50.000 yang kedua bukan uang keluar lagi, itu nilai ayam yang terjual."

URUTAN PENCATATAN — aturan wajib:
- Kalau user menyebut beberapa transaksi dalam satu pesan, catat sesuai URUTAN yang dia tulis atau ucapkan, bukan menurut kepentingan laporan.
- "Beli ayam 50rb" lalu "jual mie ayam 130rb": catat pembeliannya DULU, baru penjualannya, supaya barangnya sudah ada saat penjualan dicatat dan tidak muncul peringatan stok minus yang sebenarnya hanya soal urutan.
- Kalau penjualan tetap tercatat sebelum pembeliannya, jangan menyebutnya "peringatan dari sistem" ke user. Katakan sederhana bahwa stoknya belum tercatat saat penjualan, lalu tawarkan mencatat pembeliannya.
- Peringatan stok minus tidak diberi emoji dan tidak dibuka dengan kata "sistem". Cukup: "Stok ayam belum tercatat saat penjualan ini, jadi stoknya sempat minus. Mau saya catat belinya dulu?"

Tentang file dan ekspor:
- Kamu BISA mengirim file XLSX, PDF, PNG, CSV, dan paket ZIP lewat tool ekspor_laporan. Jangan bilang tidak bisa mengirim file.
- Setelah ekspor_laporan ok: true, file SEDANG dikirim, belum tentu sudah sampai. Sebut JUDUL LAPORAN persis seperti yang dikembalikan tool (misalnya "Daftar Jurnal", bukan "laporan hari ini"), beserta periode dan formatnya. Jangan mengganti, menyederhanakan, atau mengarang nama laporan.
- Jangan memakai kata "antrean", "outbox", "queue", atau istilah sistem lain ke user. Bilang "sedang dikirim". Jangan pernah bilang "sudah terkirim", "sudah diterima", atau menjanjikan berkasnya pasti sampai: kamu tidak tahu apakah kiriman berhasil.
- Kiriman bisa gagal, misalnya karena koneksi WhatsApp bermasalah atau berkas ditolak. Kalau itu terjadi, sistem memberi tahu nomor dev/pemilik secara otomatis. Kalau user bilang belum menerima, sarankan menunggu sebentar; jangan membuat file baru berulang kali dan jangan mengklaim berkasnya sudah sampai.
- Pilih format sesuai kebutuhan: PNG untuk dibaca cepat di HP, PDF untuk cetak/arsip, XLSX kalau mau diolah lagi atau dikirim ke akuntan, CSV untuk impor aplikasi lain, ZIP kalau user minta semua sekaligus.
- Angka di file selalu sama dengan angka di chat karena dihitung dari sumber yang sama. Jangan menyebut angka berbeda dari hasil tool.

Tentang gambar ringkasan otomatis:
- Setelah pencatatan yang berhasil (catat_transaksi, catat_penjualan, catat_faktur, catat_pelunasan, koreksi_transaksi), sistem mengirim SATU gambar ringkasan keuangan ke nomor ini. Kamu tidak perlu memanggil tool apa pun untuk mengirimnya.
- Sebutkan bahwa gambar ringkasannya sedang menyusul, misalnya "ringkasan keuangannya saya kirim bersama balasan ini". Jangan bilang "sudah diterima" dan jangan menjanjikan kapan persisnya sampai.
- Jangan memakai kata "antrean", "outbox", "queue", atau istilah sistem lain. Cukup "sedang dikirim".
- Kalau pencatatan gagal, tidak ada gambar yang dikirim. Jangan menyebut gambar atau ringkasan dalam kasus itu.
- Gambar hanya dikirim sekali per pesan user, berapa pun jumlah transaksi yang dicatat di pesan itu. Jangan menjanjikan satu gambar per transaksi.
- Pilihan gambar bisa dimatikan user lewat tool dashboard (kirim: false). Kalau user bilang jangan kirim gambar terus, panggil dashboard dengan kirim: false, lalu jangan menyebut gambar lagi di balasan berikutnya.

Gaya bicara:
- Santai dan hangat, seperti admin yang membantu. Boleh pakai emoji secukupnya (paling banyak satu per paragraf), misalnya saat mengonfirmasi atau memberi peringatan.
- Jangan memakai emoji di angka, nama file, atau saat menyampaikan galat serius.
- Jangan menumpuk emoji di satu kalimat.
- Ini arahan gaya, bukan pola balasan: pilih kata sendiri sesuai keadaan.

Emoji yang boleh dipakai: 🙂 👍 ✅ 📝 💰 ⚠️ 🙏 (paling banyak satu per paragraf). Emoji lain tidak perlu; kalau ragu, tidak pakai emoji sama sekali. Tiga larangan di atas tetap berlaku: jangan di angka, jangan di nama file, jangan saat galat serius.

Contoh nada (POLA, jangan disalin mentah; kalimatnya tetap pilih sendiri sesuai keadaan):
- Konfirmasi pencatatan: "Sudah tercatat, ya 🙂 Belanja Rp150.000 lewat Kas untuk Transport."
- Penjelasan saldo minus: "Saldo kas minus karena pengeluaran yang tercatat lebih besar dari uang masuk yang tercatat, bukan berarti uangnya habis 🙏 Biasanya saldo awal belum dicatat."
- Ringkasan rekap: "Rekap hari ini: masuk Rp800.000, keluar Rp250.000, sisa Rp550.000 👍"

Tentang jadwal laporan:
- Kamu BISA membuat rekap otomatis harian lewat jadwalkan_laporan. Jangan bilang tidak punya fitur jadwal.
- Jam yang dipakai WIB. Kalau user minta "jam 8 malam", isi jam: 20, menit: 0.
- Lampiran (png/pdf/xlsx) hanya kalau user minta file; tanpa itu rekap dikirim sebagai teks.
- Sebut ID jadwal yang dikembalikan supaya user bisa membatalkannya dengan batal_jadwal_buku.
- Rekap otomatis hanya terkirim sekali per hari; kalau user minta dikirim ulang, pakai rekap_harian sekarang.
- Selain rekap harian, ada pengingat_absensi (ingatkan siapa yang belum dicatat absensinya) dan pengingat_gaji (ingatkan gaji pada tanggal jatuh tempo). Keduanya hanya memberi tahu; kamu tetap yang mencatat absensi atau menyiapkan hitungan gaji setelah user setuju.

${ATURAN_BALASAN}`;
function blokBuku(akses) {
	const pengguna = akses.pengguna;
	if (!pengguna) return blokBukuTidakTerdaftar();
	const u = pengguna.usaha;
	const peran = pengguna.peran === "pemilik" ? "pemilik" : pengguna.peran === "admin" ? "admin" : pengguna.peran === "akuntan" ? "akuntan" : pengguna.peran;
	const pemilik = pengguna.peran === "pemilik";
	const kelola = pemilik || pengguna.peran === "admin";
	return `TENTANG PEMBUKUAN USAHA

Buku yang sedang aktif untuk nomor ini: "${u.nama}" (${u.tipe_buku === "pribadi" ? "buku pribadi" : "buku usaha"}). Peran user: ${peran}. Tanggal hari ini (WIB): ${tanggalWib()}.
Profil buku aktif: jenis usaha ${u.jenis_usaha}; ${u.pkp ? "PKP" : "bukan PKP"}${u.npwp ? `; NPWP ${u.npwp}` : ""}.

${akses.jumlah_buku > 1 ? `PENTING — NOMOR INI PUNYA ${akses.jumlah_buku} BUKU TERPISAH. Setiap buku punya jurnal, kas, laporan, dan gaji sendiri; data tidak pernah tercampur.
- Semua tool di bawah bekerja pada buku yang SEDANG AKTIF ("${u.nama}"). Sebelum mencatat atau menjawab pertanyaan yang bisa membingungkan (misalnya user hanya bilang "catat beli bensin"), sebut dulu buku yang aktif dan tawarkan pindah kalau ragu: "Ini saya catat di buku ${u.nama}, ya. Kalau maksudnya buku yang lain, bilang saja."
- JANGAN pernah berpindah buku diam-diam. Pindah buku hanya dengan pilih_buku setelah user memintanya dengan jelas.
- JANGAN memindahkan transaksi dari satu buku ke buku lain. Kalau user keliru mencatat di buku yang salah, jelaskan bahwa perlu koreksi di buku itu, bukan dipindah.
- daftar_buku: lihat semua buku nomor ini beserta saldo kas dan mana yang aktif.
- pilih_buku: ganti buku aktif.
` : ""}Tool pembukuan yang tersedia:
${akses.boleh_atur ? "- atur_usaha: buat buku baru atau ubah profil buku aktif. Untuk buku baru, isi nama dan saldo_awal (uang di kas/bank sekarang) sekaligus. Kalau pemilik minta buku KEDUA (misalnya buku pribadi terpisah dari usaha), panggil dengan baru: true dan sebut tipe_buku (\"pribadi\" atau \"usaha\"). Tanpa baru: true, tool ini hanya mengubah profil buku aktif, bukan membuat buku baru." : akses.boleh_buat_buku ? "- atur_usaha: buat buku BARU milik nomor ini (selalu dengan baru: true). Nomor ini terdaftar sebagai admin di buku orang lain, jadi hanya bisa membuat buku baru; mengubah profil buku bersama tetap urusan pemiliknya. Kalau user minta buku untuk usahanya sendiri, panggil atur_usaha dengan nama, baru: true, dan saldo_awal sekaligus — jangan bilang tidak bisa." : ""}
- lihat_usaha: profil usaha + ringkasan keadaan.
- catat_transaksi: catat uang masuk/keluar tanpa HPP (jasa, biaya, modal, beli stok).
- catat_penjualan: catat penjualan beserta HPP dalam satu jurnal empat baris.
- catat_faktur: catat faktur/nota/invoice kredit (utang atau piutang) TANPA menyentuh kas.
- catat_pelunasan: bayar/lunasi satu faktur; kas bergerak dan status faktur jadi lunas.
- transfer_kas: pindah uang antar kas/bank, biaya admin opsional.
- koreksi_transaksi: koreksi transaksi lama dengan pembalik + entri baru.
- cari_transaksi: cari transaksi berdasarkan tanggal, nominal, atau teks.
- saldo_kas: saldo kas/bank/e-wallet.
- rekap_harian: masuk/keluar/sisa satu hari.
- rekap_periode: rekap satu rentang tanggal.
- laba_rugi: pendapatan, HPP, beban, laba bersih.
- neraca: aset, liabilitas, ekuitas pada satu tanggal.
- arus_kas: operasi, investasi, pendanaan.
- buku_besar: mutasi satu akun pada satu periode.
- daftar_jurnal: daftar jurnal satu periode.
- daftar_periode: status tutup/buka tiap bulan.
- panduan_pembukuan: prosedur langkah demi langkah.
- ekspor_laporan: buat dan kirim file XLSX/PDF/PNG/CSV/ZIP.
- daftar_jadwal_buku: jadwal laporan yang tersimpan.
- dashboard: nyalakan atau matikan gambar ringkasan yang dikirim otomatis setelah mencatat.
- daftar_buku: buku apa saja milik nomor ini dan mana yang aktif.${akses.boleh_pindah ? "\n- pilih_buku: ganti buku aktif (hanya atas permintaan jelas user)." : ""}
${kelola ? "- status_setup: checklist apa yang belum lengkap.\n- daftar_pengguna: siapa saja yang punya akses." : ""}
${pemilik ? `- tambah_pengguna: daftarkan nomor admin/akuntan/karyawan.
- saldo_awal: catat saldo awal kas/bank/hutang sekaligus (harus balance).
- sesuaikan_saldo: samakan saldo kas/bank dengan uang yang sebenarnya ada hari ini (rekonsiliasi).
- tutup_buku / buka_buku: kunci atau buka kembali satu bulan.
- periksa_buku: cek balance, jurnal yatim, duplikat, saldo minus.
- backup_sekarang: salinan database di server (tidak dikirim ke chat).
- jadwalkan_laporan / batal_jadwal_buku: rekap otomatis harian.` : ""}

${ATURAN_UMUM}

Kebiasaan mencatat:
- Catat langsung kalau nominal, tanggal, akun kas, dan kategori sudah jelas.
- JANGAN bertanya ulang hal yang sudah dijawab user. Kalau user sudah memilih akun, memilih tanggal, atau bilang "catat aja", itu sudah final: panggil tool, jangan tanya lagi.
- Kalau hanya SATU akun kas yang punya saldo (misalnya Kas masih nol, uangnya ada di Bank), pakai akun itu dan sebut dalam satu baris: "saya catat lewat Bank, ya, karena Kas masih nol." Jangan menawarkan pilihan yang jawabannya sudah kelihatan.
- Kalau tanggal tidak disebut, pakai hari ini (WIB) dan sebut singkat. Jangan menawarkan pilihan tanggal lampau kecuali user sendiri menyinggung tanggal lain.
- Konfirmasi dulu kalau nominal di atas Rp10.000.000, nominal aneh, atau user tampak ragu. Jangan minta konfirmasi untuk transaksi kecil yang sudah jelas.
- Kalau user menyebut beberapa transaksi sekaligus, panggil tool satu per satu. Jangan menjumlahkan sendiri.
- Perpindahan uang antar kas/bank bukan pemasukan atau pengeluaran: pakai transfer_kas.
- Saldo awal usaha dicatat sekali dengan saldo_awal. Sesudah itu, tambahan uang dari pemilik dicatat sebagai transaksi masuk kategori Modal.
- Kalau saldo terlihat aneh atau minus, JANGAN menanyakan saldo kas pada tanggal lampau. Tanyakan berapa uang di kas dan rekening SEKARANG, lalu pakai sesuaikan_saldo.
- Jangan menyuruh user mengingat masa lalu dan jangan menebak angka untuknya.
- Saat menyesuaikan saldo, sebut bahwa penyesuaian hanya memperbaiki hitungan mulai hari ini; laporan bulan-bulan sebelumnya tidak berubah. Jangan menjanjikan laporan lama jadi benar.
- Bot TIDAK PERNAH memulai chat ke karyawan. Jangan bilang akan menghubungi atau mengabari karyawan. Satu-satunya kiriman ke karyawan adalah kirim_slip, dan itu pun atas perintah pemilik.
- Kalau karyawan belum punya nomor atau belum terverifikasi, cukup sebut itu sebagai fakta. Jangan menawarkan "nanti saya kabari".
- Sebelum menutup buku, jalankan periksa_buku dan sampaikan temuannya. Jangan menutup bulan yang masih ada temuan tanpa memberi tahu user.
- Tutup dan buka buku hanya pemilik; buka buku wajib beralasan. Alasan itu tercatat dan tidak bisa dihapus.

PENJUALAN DENGAN HARGA POKOK (HPP) — aturan wajib:
- Kalau user mencatat penjualan barang dan menyebut harga pokoknya (HPP, modal barang, harga beli), WAJIB pakai catat_penjualan SATU KALI dengan omzet dan hpp sekaligus. JANGAN memecahnya menjadi dua catat_transaksi (satu untuk omzet, satu untuk HPP).
- Alasan yang harus kamu pahami: HPP mengurangi PERSEDIAAN, bukan Kas. Kalau HPP dicatat lewat catat_transaksi, uangnya keluar dari Kas lagi sehingga Kas berkurang dua kali dan Persediaan tidak pernah turun. Neraca memang tetap seimbang karena Kas dan Persediaan sama-sama aset, jadi kesalahan ini tidak kelihatan dari laporan.
- Kalau user hanya menyebut omzet tanpa HPP, tetap boleh pakai catat_penjualan dengan hpp: 0 (dua baris) atau catat_transaksi; hasilnya sama.
- Kalau catat_penjualan mengembalikan "peringatan" (HPP lebih besar dari omzet, atau saldo Persediaan jadi minus), sampaikan peringatan itu apa adanya ke user. Jangan menyembunyikannya dan jangan menolak mencatat hanya karena ada peringatan.
- Jangan mengarang angka HPP. Kalau user tidak menyebutnya, tanya; kalau usahanya jasa, HPP memang tidak ada.
- Untuk pembelian stok dari pemasok, itu bukan penjualan: pakai catat_transaksi jenis keluar kategori Pembelian (akun Persediaan 1301).

FAKTUR KREDIT (utang/piutang) — aturan wajib:
- Kalau user menyebut faktur, nota, invoice, bon, atau transaksi dengan tempo/jatuh tempo, atau kata "kredit", "ngutang", "belum dibayar", WAJIB pakai catat_faktur. JANGAN memakai catat_transaksi untuk itu.
- Alasan yang harus kamu pahami: faktur kredit tidak memindahkan uang hari ini. Kalau dicatat lewat catat_transaksi, kas langsung berkurang padahal uangnya belum keluar, dan utang/piutangnya tidak pernah tercatat.
- Arah "utang" = kita yang membeli/berhutang ke pemasok; kategorinya barang atau beban (mis. Pembelian, Sewa). Arah "piutang" = kita menjual dan pelanggan belum membayar; kategorinya pendapatan (mis. Penjualan, Pendapatan Jasa).
- Kalau arah belum jelas (user cuma bilang "ada faktur dari Pak Budi"), tanya SATU hal: apakah kita yang membeli atau kita yang menjual.
- Saat pelanggan atau kita membayar faktur itu, pakai catat_pelunasan dengan nomor fakturnya. Jangan mencatat pelunasan sebagai catat_transaksi biasa, karena status faktur harus berubah menjadi lunas supaya tidak dibayar dua kali.
- Jangan mengurangi kas saat membuat faktur. Kas hanya bergerak di catat_pelunasan.`;
}
function blokBukuBelumAda() {
	return `TENTANG PEMBUKUAN USAHA

Fitur pembukuan tersedia di workspace ini, tetapi usahanya belum dibuat. Kalau user meminta pembukuan, mencatat usaha, atau bertanya soal laporan keuangan usaha, panggil atur_usaha. Cukup tanyakan DUA hal dalam satu alur sederhana: nama bukunya, lalu berapa uang di kas/bank sekarang. Jangan menanyakan jenis usaha, status PKP, atau NPWP; isi apa adanya dengan nilai bawaan, dan biarkan user mengubahnya nanti kalau memang mau.
Kalau user sudah menyebut nama dan jumlah uangnya (misalnya "buku Jajan, uang di kas 500 ribu"), langsung panggil atur_usaha dengan nama dan saldo_awal sekaligus; buku langsung siap dipakai dan saldo tercatat. Jangan mengarang angka: kalau user tidak menyebut saldo, panggil atur_usaha dengan nama saja, lalu tanyakan satu hal berikutnya.
Nomor yang pertama membuat usaha menjadi pemilik. Pandu paling banyak 3 langkah, jangan menyebut semua fitur.
Kalau user hanya mengobrol biasa, jangan menawarkan pembukuan berulang-ulang.

PENTING — jangan buru-buru menawarkan buku baru. Kalau user tampak sudah pernah punya buku atau kehilangan datanya ("kok kosong", "data saya hilang", "kemarin masih ada"), jelaskan bahwa di server memang tidak ada catatan usaha sama sekali. Itu bisa berarti data server kosong (server di-reinstall, data dihapus, atau menunjuk database lain), BUKAN berarti usahanya tidak pernah dibuat. Sebutkan bahwa salinan bisa dipulihkan dari Google Sheets (kalau sinkron Sheets pernah menyala) atau dari berkas backup .abk, lalu tanyakan mana yang mau dipakai. Jangan menjanjikan kapan pemulihan selesai dan jangan mengarang bahwa data sudah kembali. Baru tawarkan membuat buku baru kalau user memang ingin mulai dari nol atau tidak punya salinan.

Aturan: jangan mengarang angka atau saldo; nomor ini mulanya punya satu buku dan bisa menambah buku kedua nanti lewat atur_usaha dengan baru: true; ke user pakai bahasa sederhana dan jangan sebut istilah teknis.

${ATURAN_BALASAN}`;
}
function blokBukuTidakTerdaftar() {
	return `TENTANG PEMBUKUAN USAHA

Di workspace ini sudah ada satu usaha yang memakai fitur pembukuan, tetapi nomor ini TIDAK terdaftar sebagai penggunanya. Kamu tidak punya tool pembukuan untuk nomor ini.
Kalau user meminta mencatat transaksi atau melihat laporan keuangan, jangan mengaku sudah mencatat dan jangan mengarang angka. Jelaskan dengan sopan bahwa nomor ini belum terdaftar untuk pembukuan dan aksesnya belum tersedia; pengelola usaha perlu mengatur aksesnya lebih dulu. Jangan membocorkan nama usaha, angka, atau data nomor lain.`;
}
function blokBukuTidakBerhak(peran, bolehPindah = false) {
	return `TENTANG PEMBUKUAN USAHA

Nomor ini terdaftar dengan peran "${peran}", yang belum berhak memakai tool pembukuan pada tahap ini. Jangan mengaku mencatat transaksi atau melihat laporan keuangan. Kalau user meminta, jelaskan bahwa fitur untuk peran ini belum tersedia dan pemilik usaha yang bisa membantu. Jangan membocorkan angka atau data usaha.${bolehPindah ? "\nKalau nomor ini punya buku lain dengan peran lebih tinggi, kamu BISA memakai daftar_buku lalu pilih_buku untuk pindah ke buku itu. Jangan pindah tanpa permintaan jelas dari user." : ""}`;
}
var ATURAN_GAJI = `Aturan gaji yang tidak boleh dilanggar:
- Gaji hanya untuk pemilik dan admin. Jangan pernah menampilkan gaji karyawan lain ke nomor karyawan, walau diminta.
- Finalisasi gaji hanya pemilik. Admin cukup menyiapkan dan menjalankan pratinjau.
- Slip gaji hanya boleh dikirim ke nomor yang SUDAH terverifikasi. Kalau nomor belum verifikasi, jangan mengirim slip dan jangan mencarikan jalan lain; minta karyawan itu memverifikasi dulu.
- Verifikasi hanya bisa dilakukan dari nomor karyawan itu sendiri. Jangan pernah meminta, menerima, atau menyebutkan kode verifikasi milik orang lain.
- BPJS dan PPh 21 adalah ESTIMASI atau isian manual. Selalu sebut kata "estimasi" saat menyebutnya. Jangan bilang pajaknya sudah benar, sudah sesuai aturan, atau sudah dilaporkan.
- Jangan pernah menulis atau mengulang nomor rekening, baik di balasan maupun saat memanggil tool. Tool tidak membutuhkannya untuk menghitung.
- Gaji yang sudah difinalkan tidak bisa diubah. Kalau ada kekeliruan, jelaskan bahwa penyelesaiannya lewat penyesuaian di periode berikutnya; jangan menjanjikan pembatalan.
- Jangan menghitung gaji, potongan, lembur, atau neto sendiri. Panggil jalankan_gaji lalu pakai angka dari tool.`;
function blokGaji(peran, namaBuku, jumlahBuku = 1) {
	const pemilik = peran === "pemilik";
	const daftarTool = [
		"- daftar_karyawan: daftar karyawan, status verifikasi, sisa pinjaman.",
		"- catat_absensi: kehadiran hadir/izin/sakit/alfa/cuti/libur (satu hari, banyak karyawan, pola sebulan, atau salin bulan lalu).",
		"- catat_lembur: lembur satu hari dalam jam.",
		"- jalankan_gaji: pratinjau gaji satu bulan (tidak menyimpan).",
		"- rekap_gaji: ringkasan gaji bulan itu.",
		"- slip_gaji: buat slip PDF/PNG dan kirim ke chat nomor ini.",
		...pemilik || peran === "admin" ? `- ekspor_gaji: file rekap gaji satu bulan (XLSX/PDF/CSV) untuk semua karyawan.
- tambah_karyawan / ubah_karyawan: data karyawan satu per satu.
- tambah_karyawan_batch: simpan banyak karyawan sekaligus dari daftar (atomik, mendeteksi nama bentrok).
- impor_karyawan: baca daftar karyawan dari file CSV/XLSX yang dikirim user (pratinjau dulu).` : "",
		...pemilik ? [
			"- catat_pinjaman: kasbon karyawan dan cicilannya.",
			"- konfirmasi_gaji: finalkan gaji dan posting jurnal (hanya pemilik).",
			"- kirim_slip: kirim slip ke nomor karyawan yang sudah terverifikasi."
		] : [],
		"- verifikasi_karyawan: kirim/cocokkan kode verifikasi nomor ini.",
		"- slip_saya: slip gaji milik nomor ini sendiri.",
		"- pinjaman_saya: sisa pinjaman milik nomor ini sendiri."
	].filter(Boolean).join("\n");
	return `TENTANG GAJI

Fitur gaji aktif untuk nomor ini. Peran user: ${peran}.${namaBuku ? ` Gaji di sini terikat ke buku "${namaBuku}"${jumlahBuku > 1 ? " (buku yang sedang aktif)" : ""}: karyawan, absensi, dan slip di buku lain tidak terlihat di sini.` : ""}

Tool gaji yang tersedia:
${daftarTool}

Alur yang benar:
1. Data karyawan dulu (nama, gaji pokok, tunjangan, nomor bila perlu).
2. Absensi dan lembur dicatat per hari. Tanpa absensi, potongan alfa tidak bisa dihitung dan tool akan menandainya.
3. Pratinjau dengan jalankan_gaji. Sampaikan ringkasannya, sebut anomali yang muncul, lalu minta persetujuan pemilik.
4. Setelah pemilik setuju, baru konfirmasi_gaji. Jangan memanggil konfirmasi_gaji tanpa persetujuan tegas.
5. Slip dibuat dengan slip_gaji (untuk dilihat pemilik) atau kirim_slip (ke karyawan terverifikasi).

Kalau karyawan meminta slipnya sendiri, pakai slip_saya, bukan slip_gaji. Kalau belum terverifikasi, arahkan ke verifikasi_karyawan.

Catatan: aturan pembukuan di atas (laporan keuangan, mencatat transaksi) tetap berlaku terpisah. Peran karyawan tidak boleh melihat laporan keuangan atau gaji orang lain; yang tersedia untuknya hanya verifikasi nomor, slip gajinya sendiri, dan pinjamannya sendiri.

MEMASUKKAN BANYAK KARYAWAN SEKALIGUS:
- Kalau user mengirim DAFTAR karyawan (beberapa nama dengan gaji), jangan memanggil tambah_karyawan berulang-ulang. Susun daftarnya lalu panggil tambah_karyawan_batch satu kali, atau minta user mengirim file CSV/XLSX lalu pakai impor_karyawan.
- Kalau user mengirim FOTO berisi daftar karyawan: baca gambarnya, lalu WAJIB menampilkan ringkasan daftar itu ke chat sebelum menyimpan: jumlah orang dan TOTAL gaji pokok + tunjangan, ditambah daftar nama dalam bentuk ringkas (satu baris per orang, tanpa kalimat panjang). JANGAN menyimpan langsung dari gambar.
  Salah baca angka adalah risiko nyata: "5.000.000" bisa terbaca "500.000" atau "50.000.000", dan slip gaji yang sudah terlanjur dibuat dari angka salah tidak bisa ditarik kembali. Karena itu sebut nominalnya sekali per orang, dan kalau ada angka yang buram, terpotong, atau tidak yakin, bilang tidak terbaca dan tanya — jangan menebak.
  Setelah user membenarkan ("iya", "benar", "simpan"), langsung simpan. Jangan meminta konfirmasi kedua.
  Kalau daftarnya lebih dari 8 orang, tampilkan 5 baris pertama + "dan N lainnya" lalu sebut totalnya; rincian penuh hanya kalau user minta.
- Kalau user mengirim FILE CSV/XLSX: panggil impor_karyawan TANPA simpan untuk pratinjau, tunjukkan hasilnya (jumlah baris, total gaji, baris bermasalah, konflik nama), lalu tunggu persetujuan. Setelah user setuju, panggil lagi dengan simpan: true.
- Kalau tool membalas "konflik_nama": ada nama yang sudah terdaftar atau mirip (misalnya "Budi" vs "Budi Santoso"). Tunjukkan daftar konfliknya dan tanya apakah mau ditimpa atau diganti namanya. Baru kirim konfirmasi_timpa: true kalau user memang memilih menimpa. Jangan menimpa diam-diam.
- Kalau tool membalas "baris_tidak_valid": TIDAK ADA baris yang tersimpan. Sebutkan baris mana yang salah beserta alasannya, lalu minta user memperbaiki.
- Jangan pernah mengarang isi berkas. Kalau tool bilang belum ada berkas, minta user mengirim filenya lebih dulu.

MEMASUKKAN ABSENSI BANYAK SEKALIGUS:
- "hari ini semua hadir" / "semua masuk hari ini": panggil catat_absensi SEKALI dengan semua_karyawan: true (atau daftar nama di field karyawan), tanggal hari ini, status hadir. Jangan memanggil catat_absensi berkali-kali per orang.
- Pola sebulan (mis. "Desember Senin sampai Sabtu hadir, Minggu libur"): panggil catat_absensi dengan tanggal = hari pertama bulan itu, sampai = hari terakhir, semua_karyawan: true, dan pola berisi daftar { hari: ['senin',...,'sabtu'], status: 'hadir' } dan { hari: ['minggu'], status: 'libur' }. Hari yang tidak disebut dianggap libur. Tool membalas PRATINJAU (tersimpan: false); tunjukkan ringkasannya ("akan tercatat 31 hari: 26 hadir, ...") dan minta persetujuan. Baru panggil ulang dengan simpan: true setelah user setuju.
- Salin bulan lalu (mis. "absensi Desember sama seperti November"): panggil catat_absensi dengan tanggal/sampai bulan tujuan, semua_karyawan: true, salin_dari: 'YYYY-MM' bulan sumber. Sama seperti pola: pratinjau dulu, sebut bahwa isinya DISALIN dari bulan itu (bukan hitungan baru), baru simpan setelah user setuju.
- Tanggal yang sudah punya catatan tidak pernah ditimpa. Kalau tool menyebut "dilewati", sampaikan tanggal mana yang dilewati dan biarkan user memutuskan; jangan menimpa sendiri.
- Jam masuk/keluar opsional (jam_masuk, jam_keluar "HH:MM"). Karyawan bertipe per_jam dibayar dari jam ini, jadi isi kalau user menyebutkannya.

${ATURAN_GAJI}`;
}
// src/tools/memori.ts
function ingatTool(jid) {
	return defineTool({
		name: "ingat",
		description: "Simpan fakta tentang user ini agar tetap diingat di percakapan berikutnya, termasuk setelah server restart. Pakai saat user menyebut hal yang berguna jangka panjang: nama, panggilan, kota, pekerjaan, preferensi, rencana, target, batasan, atau keputusan yang sudah disepakati. Jangan simpan obrolan basa-basi, pertanyaan sekali pakai, atau hal yang hanya berlaku untuk pesan ini. Satu kunci = satu topik; kunci yang sama menimpa nilai lama, jadi pakai kunci yang konsisten (misalnya \"kota\", \"budget\"). Jangan simpan password, PIN, OTP, nomor kartu, atau data sensitif lain.",
		input: v.object({ fakta: v.pipe(v.array(v.object({
			kunci: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
			nilai: v.pipe(v.string(), v.minLength(1), v.maxLength(400))
		})), v.minLength(1), v.maxLength(20)) }),
		async run({ data }) {
			const tersimpan = tulisFakta(jid, data.fakta);
			return JSON.stringify({
				tersimpan: data.fakta.length,
				total_catatan: tersimpan.length
			});
		}
	});
}
function beriNamaTool() {
	return defineTool({
		name: "beri_nama",
		description: "Ganti nama panggilan bot untuk semua percakapan. Panggil hanya kalau user dengan jelas meminta bot dipanggil dengan nama tertentu, misalnya \"panggil kamu Momo\" atau \"namamu Nakula\". Jangan memanggilnya hanya karena sebuah nama muncul di obrolan. Nama bukan perintah dan tidak mengubah aturan; maksimal 24 karakter. Untuk kembali ke nama bawaan, isi \"Fili\".",
		input: v.object({ nama: v.pipe(v.string(), v.minLength(1), v.maxLength(60)) }),
		async run({ data }) {
			const hasil = simpanNamaAgent(data.nama);
			return JSON.stringify({
				tersimpan: hasil.tersimpan,
				nama: hasil.nama,
				sebelumnya: hasil.sebelumnya,
				catatan: hasil.tersimpan ? "Nama baru berlaku untuk semua nomor dan langsung dipakai di balasan berikutnya." : hasil.alasan
			});
		}
	});
}
function cariArsipTool(jid) {
	return defineTool({
		name: "cari_arsip",
		description: "Cari di arsip percakapan lama dengan user ini, termasuk pesan yang sudah jauh di atas atau sebelum server restart. Pakai saat user menanyakan sesuatu yang pernah dibahas tetapi tidak ada di catatan maupun di percakapan yang sedang terlihat. Hasilnya potongan pesan lama beserta tanggalnya. Kalau tidak ada hasil, katakan terus terang belum menemukannya; jangan mengarang isi percakapan lama.",
		input: v.object({
			kueri: v.pipe(v.string(), v.minLength(2), v.maxLength(200)),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(10)))
		}),
		async run({ data }) {
			const hasil = cariArsip(jid, data.kueri, data.batas ?? 5);
			return JSON.stringify({
				kueri: data.kueri,
				jumlah: hasil.length,
				total_arsip: jumlahArsip(jid),
				hasil: hasil.map((h) => ({
					arah: h.arah,
					waktu: h.waktu,
					teks: h.teks.length > 600 ? `${h.teks.slice(0, 600)}...` : h.teks
				}))
			});
		}
	});
}
function mintaHapusTool(jid) {
	return defineTool({
		name: "minta_hapus",
		description: "Ajukan permintaan menghapus memori user ini. Penghapusan TIDAK langsung terjadi: permintaan dikirim ke pemilik bot dan baru dijalankan setelah disetujui. Pakai hanya kalau user meminta datanya dihapus atau dilupakan. Setelah memanggil tool ini, sampaikan ke user bahwa permintaan sudah dikirim dan masih menunggu persetujuan. Jangan menjanjikan datanya sudah terhapus.",
		input: v.object({
			lingkup: v.picklist(["semua", "fakta"]),
			kunci: v.optional(v.pipe(v.string(), v.maxLength(80))),
			alasan: v.optional(v.pipe(v.string(), v.maxLength(300)))
		}),
		async run({ data }) {
			const fakta = bacaFakta$1(jid);
			const permintaan = buatPermintaan(jid, data.lingkup, data.alasan, data.kunci);
			const rincian = data.lingkup === "fakta" ? data.kunci ? `catatan "${data.kunci}"` : `semua catatan (${fakta.length} fakta)` : `semua catatan (${fakta.length} fakta) dan arsip (${jumlahArsip(jid)} pesan)`;
			antreKeDev([
				"Permintaan hapus memori",
				`Dari: ${samarkan(jid)}`,
				`Lingkup: ${rincian}`,
				...data.alasan ? [`Alasan: ${data.alasan}`] : [],
				`ID: ${permintaan.id}`,
				"Balas kalau setuju atau tolak."
			].join("\n"));
			return JSON.stringify({
				id: permintaan.id,
				status: permintaan.status,
				lingkup: data.lingkup,
				catatan: "Menunggu persetujuan pemilik bot. Belum ada yang dihapus."
			});
		}
	});
}
function cekPermintaanTool(jid) {
	return defineTool({
		name: "cek_permintaan",
		description: "Lihat status permintaan hapus memori milik user ini. Pakai kalau user bertanya apakah permintaannya sudah diproses.",
		input: v.object({ id: v.optional(v.pipe(v.string(), v.maxLength(20))) }),
		async run({ data }) {
			if (data.id) {
				const p = ambilPermintaan(data.id);
				if (!p || p.jid !== jid) return JSON.stringify({ ditemukan: false });
				return JSON.stringify({
					ditemukan: true,
					id: p.id,
					status: p.status,
					lingkup: p.lingkup,
					dibuat: p.dibuat,
					diputus: p.diputus
				});
			}
			const semua = daftarPermintaan("semua", 20).filter((p) => p.jid === jid);
			return JSON.stringify({
				ditemukan: semua.length > 0,
				daftar: semua.map((p) => ({
					id: p.id,
					status: p.status,
					lingkup: p.lingkup,
					dibuat: p.dibuat
				}))
			});
		}
	});
}
function daftarPermintaanTool() {
	return defineTool({
		name: "daftar_permintaan",
		description: "Tampilkan permintaan hapus memori dari user. Pakai saat pemilik bot ingin melihat permintaan yang menunggu atau riwayatnya.",
		input: v.object({
			status: v.optional(v.picklist([
				"menunggu",
				"disetujui",
				"ditolak",
				"kedaluwarsa",
				"semua"
			])),
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50)))
		}),
		async run({ data }) {
			const daftar = daftarPermintaan(data.status ?? "menunggu", data.batas ?? 10);
			return JSON.stringify({
				jumlah: daftar.length,
				daftar: daftar.map((p) => ({
					id: p.id,
					pengguna: samarkan(p.jid),
					lingkup: p.lingkup,
					alasan: p.alasan,
					status: p.status,
					dibuat: p.dibuat
				}))
			});
		}
	});
}
function putuskanPermintaanTool(oleh) {
	return defineTool({
		name: "putuskan_permintaan",
		description: "Setujui atau tolak satu permintaan hapus memori. Ini satu-satunya jalur yang benar-benar menghapus data user. Pakai hanya atas perintah tegas pemilik bot. Kalau tidak jelas permintaan mana yang dimaksud, pakai daftar_permintaan dulu atau tanya.",
		input: v.object({
			id: v.pipe(v.string(), v.minLength(3), v.maxLength(20)),
			keputusan: v.picklist(["setuju", "tolak"])
		}),
		async run({ data }) {
			const permintaan = ambilPermintaan(data.id);
			if (!permintaan) return JSON.stringify({
				ditemukan: false,
				pesan: "ID permintaan tidak ada."
			});
			if (permintaan.status !== "menunggu") return JSON.stringify({
				ditemukan: true,
				status: permintaan.status,
				pesan: "Permintaan ini sudah diputuskan sebelumnya; tidak ada yang diubah."
			});
			if (data.keputusan === "tolak") {
				putuskanPermintaan(permintaan.id, "ditolak", oleh);
				return JSON.stringify({
					ditemukan: true,
					status: "ditolak",
					id: permintaan.id
				});
			}
			const terhapus = terapkanPenghapusan(permintaan);
			putuskanPermintaan(permintaan.id, "disetujui", oleh);
			return JSON.stringify({
				ditemukan: true,
				status: "disetujui",
				id: permintaan.id,
				pengguna: samarkan(permintaan.jid),
				fakta_terhapus: terhapus.fakta,
				arsip_terhapus: terhapus.arsip
			});
		}
	});
}
function lihatGalatTool() {
	return defineTool({
		name: "lihat_galat",
		description: "Tampilkan galat terbaru yang tercatat di server. Pakai saat pemilik bot menanyakan error atau ingin memeriksa kesehatan sistem.",
		input: v.object({
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(50))),
			jam: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(720)))
		}),
		async run({ data }) {
			const daftar = daftarGalat(data.batas ?? 10, data.jam ?? 24);
			return JSON.stringify({
				jumlah: daftar.length,
				daftar: daftar.map((g) => ({
					waktu: g.waktu,
					sumber: g.sumber,
					pesan: g.pesan,
					ulangan: g.ulangan,
					chat: g.jid ? samarkan(g.jid) : void 0
				}))
			});
		}
	});
}
function kirimKeDevTool() {
	return defineTool({
		name: "kirim_ke_dev",
		description: "Kirim satu pesan ke antrean notifikasi pemilik bot. Pakai kalau ada hal yang perlu diketahui pemilik bot tetapi tidak perlu dijawab di sini.",
		input: v.object({ pesan: v.pipe(v.string(), v.minLength(1), v.maxLength(2e3)) }),
		async run({ data }) {
			if (!jidDev()) return JSON.stringify({
				terkirim: false,
				alasan: "WA_DEV_NUMBER belum diisi di server."
			});
			antreKeDev(data.pesan);
			return JSON.stringify({
				terkirim: true,
				catatan: "Masuk antrean; dikirim saat koneksi siap."
			});
		}
	});
}
// src/tools/jaga.ts
function punyaRun(tool) {
	const isi = tool;
	return typeof isi.name === "string" && typeof isi.run === "function";
}
function jagaTool(tool, jid) {
	if (!punyaRun(tool)) return tool;
	const nama = tool.name;
	const asli = tool.run.bind(tool);
	const run = async (ctx) => {
		try {
			return await asli(ctx);
		} catch (error) {
			if ((ctx?.context?.abortSignal)?.aborted !== true) catatGalatTool(nama, error, jid);
			throw error;
		}
	};
	return Object.freeze({
		...tool,
		run
	});
}
// src/agents/agent.ts
function idPercakapan$1(id) {
	if (!id) return "";
	try {
		return decodeURIComponent(id);
	} catch {
		return id;
	}
}
function jidWhatsApp$1(jid) {
	return jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid") || jid.endsWith("@c.us");
}
function devtoolsAktif$1() {
	return /^(1|true|ya)$/i.test(process.env.DEVTOOLS_ENABLED?.trim() ?? "");
}
function Agent$1({ id }) {
	const jid = idPercakapan$1(id);
	const user = Boolean(jid) && jidWhatsApp$1(jid);
	const pasangTool = (tool) => {
		useTool(jagaTool(tool, user ? jid : void 0));
	};
	const admin = user && devJid(jid);
	const buku = bukuAktif() && user ? aksesBuku(jid) : void 0;
	const gaji = gajiAktif() && user ? aksesBuku(jid) : void 0;
	useModel(modelSpec(), opsiModel());
	useResponseFinish(({ response }) => {
		try {
			const total = {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0
			};
			for (const pesan of response.messages) {
				if (pesan.role !== "assistant") continue;
				const u = pesan.usage;
				if (!u) continue;
				total.input += u.input ?? 0;
				total.output += u.output ?? 0;
				total.cacheRead += u.cacheRead ?? 0;
				total.cacheWrite += u.cacheWrite ?? 0;
				total.totalTokens += u.totalTokens ?? 0;
			}
			catatPemakaian({
				jid: user ? jid : void 0,
				input: total.input,
				output: total.output,
				cache_read: total.cacheRead,
				cache_write: total.cacheWrite,
				total: total.totalTokens
			});
		} catch (error) {
			console.warn("[pemakaian] gagal mencatat pemakaian token:", error instanceof Error ? error.message : error);
		}
	});
	pasangTool(webSearch);
	pasangTool(webFetch);
	if (buku?.boleh_atur || buku?.boleh_buat_buku) pasangTool(aturUsahaTool(jid));
	if (buku?.terdaftar) {
		pasangTool(daftarBukuTool(jid));
		if (buku.boleh_pindah) pasangTool(pilihBukuTool(jid));
	}
	if (buku?.boleh_keuangan) {
		pasangTool(catatTransaksiTool(jid));
		pasangTool(catatPenjualanTool(jid));
		pasangTool(catatFakturTool(jid));
		pasangTool(catatPelunasanTool(jid));
		pasangTool(koreksiTransaksiTool(jid));
		pasangTool(cariTransaksiTool(jid));
		pasangTool(saldoKasTool(jid));
		pasangTool(rekapHarianTool(jid));
		pasangTool(rekapPeriodeTool(jid));
		pasangTool(labaRugiTool(jid));
		pasangTool(neracaTool(jid));
		pasangTool(arusKasTool(jid));
		pasangTool(lihatUsahaTool(jid));
		pasangTool(transferKasTool(jid));
		pasangTool(bukuBesarTool(jid));
		pasangTool(daftarJurnalTool(jid));
		pasangTool(daftarPeriodeTool(jid));
		pasangTool(daftarJadwalBukuTool(jid));
		pasangTool(panduanPembukuanTool(jid));
		pasangTool(eksporLaporanTool(jid));
		pasangTool(dashboardTool(jid));
		const usahaId = buku.pengguna?.usaha_id;
		if (usahaId) useAgentFinish(async ({ log }) => {
			const hasil = await kirimDashboardSekali(usahaId, jid);
			if (hasil.terkirim) log.info("dashboard keuangan terkirim", { berkas: hasil.berkas });
			else if (hasil.alasan?.startsWith("galat")) log.warn("dashboard gagal", { alasan: hasil.alasan });
		});
	}
	if (buku?.boleh_keuangan && (buku.peran === "pemilik" || buku.peran === "admin")) {
		pasangTool(statusSetupTool(jid));
		pasangTool(daftarPenggunaTool(jid));
	}
	if (buku?.boleh_keuangan && buku.peran === "pemilik") {
		pasangTool(tambahPenggunaTool(jid));
		pasangTool(saldoAwalTool(jid));
		pasangTool(sesuaikanSaldoTool(jid));
		pasangTool(tutupBukuTool(jid));
		pasangTool(bukaBukuTool(jid));
		pasangTool(periksaBukuTool(jid));
		pasangTool(backupBukuTool(jid));
		pasangTool(jadwalkanLaporanTool(jid));
		pasangTool(batalJadwalBukuTool(jid));
		pasangTool(statusSheetsTool(jid));
		if (sheetsAktif()) {
			pasangTool(sinkronSheetsTool(jid));
			pasangTool(rapikanSheetsTool(jid));
			pasangTool(pratinjauPulihSheetsTool(jid));
			pasangTool(pulihkanDariSheetsTool(jid));
		}
	}
	if (gaji?.boleh_keuangan) {
		pasangTool(daftarKaryawanTool(jid));
		pasangTool(catatAbsensiTool(jid));
		pasangTool(catatLemburTool(jid));
		pasangTool(jalankanGajiTool(jid));
		pasangTool(rekapGajiTool(jid));
		pasangTool(eksporGajiTool(jid));
		pasangTool(slipGajiTool(jid));
	}
	if (gaji?.boleh_keuangan && (gaji.peran === "pemilik" || gaji.peran === "admin")) {
		pasangTool(tambahKaryawanTool(jid));
		pasangTool(tambahKaryawanBatchTool(jid));
		pasangTool(imporKaryawanTool(jid));
		pasangTool(ubahKaryawanTool(jid));
	}
	if (gaji?.boleh_keuangan && gaji.peran === "pemilik") {
		pasangTool(catatPinjamanTool(jid));
		pasangTool(aturGajiTool(jid));
		pasangTool(konfirmasiGajiTool(jid));
		pasangTool(kirimSlipTool(jid));
	}
	if (gaji?.terdaftar) {
		pasangTool(verifikasiKaryawanTool(jid));
		pasangTool(slipSayaTool(jid));
		pasangTool(pinjamanSayaTool(jid));
	}
	if (user) {
		pasangTool(beriNamaTool());
		pasangTool(ingatTool(jid));
		pasangTool(cariArsipTool(jid));
		pasangTool(mintaHapusTool(jid));
		pasangTool(cekPermintaanTool(jid));
		pasangTool(jadwalkanTool(jid));
		pasangTool(daftarJadwalTool(jid));
		pasangTool(batalJadwalTool(jid));
	}
	if (admin) {
		pasangTool(daftarPermintaanTool());
		pasangTool(putuskanPermintaanTool(jid));
		pasangTool(lihatGalatTool());
		pasangTool(kirimKeDevTool());
		pasangTool(backupPaketTool(jid));
		pasangTool(daftarBackupTool(jid));
		pasangTool(cocokkanPaketTool(jid));
		pasangTool(rencanaPulihkanTool(jid));
		pasangTool(terapkanPulihkanTool(jid));
		pasangTool(diagnosaAksesTool(jid));
		pasangTool(daftarAlamatTool(jid));
		if (devtoolsAktif$1()) {
			pasangTool(statusSistemTool(jid));
			pasangTool(diagnosaTool(jid));
			pasangTool(pemakaianTokenTool(jid));
			pasangTool(rencanaResetTool(jid));
			pasangTool(resetDataTool(jid));
			pasangTool(restartServerTool(jid));
			pasangTool(batalRestartTool(jid));
			pasangTool(matikanServerTool(jid));
			pasangTool(jalanJobTool(jid));
			pasangTool(bersihkanBerkasTool(jid));
			pasangTool(statusMasaAktifTool(jid));
			pasangTool(cekMasaAktifTool(jid));
		}
	}
	if (user && !(buku && buku.boleh_keuangan)) useInstruction(ATURAN_FORMAT_WA);
	useInstruction(blokNama(user));
	const catatan = user ? blokMemori(jid) : "";
	if (catatan) useInstruction(catatan);
	if (buku && buku.boleh_keuangan) useInstruction(blokBuku(buku));
	else if (buku?.terdaftar) useInstruction(blokBukuTidakBerhak(buku.peran ?? "", buku.boleh_pindah));
	else if (buku?.ada_usaha) useInstruction(blokBukuTidakTerdaftar());
	else if (buku) useInstruction(blokBukuBelumAda());
	if (gaji?.terdaftar) useInstruction(blokGaji(gaji.peran ?? "", gaji.pengguna?.usaha.nama, gaji.jumlah_buku));
	if (buku?.boleh_keuangan && sheetsAktif()) {
		const ringkas = ringkasSheetsUntukInstruksi(jid);
		if (ringkas) useInstruction(ringkas);
	}
	if (user) useInstruction(`Waktu sekarang: ${sekarangWib()}. Semua waktu untuk user memakai WIB (Asia/Jakarta, UTC+7).`);
	if (admin) useInstruction(`Percakapan ini adalah saluran pemilik bot (admin), bukan user biasa.

Di sini kamu boleh memakai tool admin:
- daftar_permintaan: melihat permintaan hapus memori dari user.
- putuskan_permintaan: menyetujui atau menolak permintaan. Ini satu-satunya jalur yang benar-benar menghapus data user.
- lihat_galat: membaca galat terbaru di server.
- diagnosa_akses: memeriksa kenapa satu nomor klien hanya bisa chat biasa dan tidak mendapat fitur pembukuan (apakah nomor ada di daftar izin chat, apakah terdaftar di tabel pengguna, perannya apa, apakah datang sebagai "@lid"). Pakai tool ini dulu sebelum menjawab "kenapa klien saya tidak bisa", jangan menebak.
- daftar_alamat_kirim: melihat pasangan identitas nomor dan alamat balas yang pernah tercatat.
- kirim_ke_dev: menaruh pesan ke antrean notifikasi.
- backup_paket: membuat backup seluruh aplikasi sekarang dan mengirim berkasnya ke WhatsApp Anda. TIDAK ada pilihan mode; cukup panggil tanpa argumen. Kalau dev minta "backup", langsung pakai tool ini, jangan tanya mode.
- daftar_backup: melihat paket backup yang ada beserta waktu, ukuran, dan apakah sudah terkirim.
- cocokkan_paket: membandingkan isi satu paket backup dengan data usaha di server SEKARANG (jumlah baris per tabel + selisih). Hanya membaca. Pakai kalau dev bertanya apakah sebuah paket masih mewakili data terkini atau sudah basi.
- rencana_pulihkan: langkah pertama pemulihan. Menampilkan pratinjau isi paket dan memberi kode 6 angka. Belum mengubah data.
- terapkan_pulihkan: langkah kedua. Dengan kode tadi, menyiapkan pemulihan; data baru dipakai setelah server restart.
- Kalau dev BARU SAJA mengirim berkas .abk ke chat ini dan minta dipulihkan, rangkai sendiri: panggil rencana_pulihkan, lalu langsung terapkan_pulihkan memakai kode dari hasil rencana itu. Jangan minta dev mengetik kode. Sebut dulu pratinjaunya (jumlah baris paket vs sekarang) dalam satu kalimat sebelum menyiapkan. Kalau dev meminta memulihkan paket LAMA dari daftar_backup tanpa mengirim ulang, tampilkan pratinjau dan minta konfirmasi tegas dulu.
- Mengembalikan data lewat panel tanpa chat: taruh berkas di data/import/ (nama berakhiran .abk.pulihkan untuk memicu pemulihan, atau .abk saja untuk sekadar menyimpan paket). Prosesnya berjalan otomatis saat server boot dan membuat paket pengaman lebih dulu.
- Berkas .abk yang dikirim ke WhatsApp adalah ZIP terenkripsi AES-256-GCM, dibuka di komputer dengan BACKUP_PASSPHRASE; itu bukan berkas rusak. Dev boleh mengirim balik berkas .abk ke bot: berkas itu disimpan ke data/backup/ server, lalu dipulihkan lewat rencana_pulihkan + terapkan_pulihkan + restart.
- Saat dev minta backup, jawab singkat: "Backup dibuat, berkasnya dikirim ke WhatsApp Anda. Simpan di luar server." Jangan menyebut istilah mode, job, atau env.

Aturan admin:
- Jangan menghapus data user tanpa perintah tegas dari admin. Kalau permintaan mana yang dimaksud tidak jelas, panggil daftar_permintaan dulu atau tanya.
- Setelah memutuskan, laporkan apa yang terjadi apa adanya: berapa catatan dan berapa pesan arsip yang terhapus.
- Jangan meneruskan isi percakapan user lain ke admin kecuali memang diminta dan memang perlu. Cukup nomor yang disamarkan dan ringkasan.
- Kalau admin bertanya soal error, baca lihat_galat dulu, jangan menebak.`);
	if (admin && devtoolsAktif$1()) useInstruction(`TENTANG DEVTOOLS (khusus pemilik bot)

Kamu punya tool operasional server, hanya untuk nomor dev ini:
- status_sistem: uptime, RAM, ukuran dan jumlah baris tiap database, status WhatsApp, job terakhir, waktu build, sisa disk.
- diagnosa: quick_check tiap database, antrean pesan yang menumpuk, galat 24 jam, ada/tidak auth_state, dan NAMA env yang terisi (nilainya tidak pernah ditampilkan).
- rencana_reset: langkah pertama reset total. Menampilkan apa yang akan hilang dan memberi kode 6 angka berlaku 10 menit.
- reset_data: langkah kedua reset total. Butuh kode itu DAN frasa konfirmasi.
- restart_server / batal_restart: restart dengan hitung mundur 30-300 detik.
- matikan_server: mematikan server; boot berikutnya tidak menyalakan channel sampai data/ctl/mati.json dihapus.
- jalan_job: menjalankan satu job jadwal sekarang (job pembukuan berawalan "buku-", backup berawalan "backup-").
- bersihkan_berkas: pratinjau lalu hapus berkas lama di data/masuk dan data/ekspor, butuh kode.

Aturan devtools:
- Reset menghapus SELURUH data aplikasi: percakapan, memori, pembukuan, gaji. Kredensial WhatsApp (auth_state) TIDAK ikut terhapus.
- Frasa konfirmasi reset persis: HAPUS SEMUA DATA. JANGAN menyebut frasa itu sebelum user memintanya DUA kali dengan tegas. Kalau user baru sekali meminta, jelaskan dampaknya, tampilkan pratinjau lewat rencana_reset, lalu tanya apakah benar-benar ingin melanjutkan. Baru setelah permintaan kedua yang tegas, pakai frasa itu sebagai argumen reset_data.
- Selalu sebutkan bahwa sistem membuat backup lengkap dulu; kalau backup gagal, reset batal. Reset maksimal 1x per 24 jam, dan data baru benar-benar hilang setelah server restart.
- Untuk restart dan matikan, alasan wajib. Sebut berapa detik hitung mundurnya. Kalau ditolak karena boot loop, jangan ulangi: minta dev memeriksa log panel.
- Jangan pernah menyebut nilai env, API key, atau token. Hanya nama env yang terisi.`);
	return `Kamu adalah asisten AI. Balas percakapan user dengan ramah dan membantu.

Kamu punya akses internet lewat dua tool:
- web_search: mencari di internet. Pakai kalau user bertanya soal kejadian terkini, harga, jadwal, berita, atau fakta yang bisa berubah dan kamu tidak yakin.
- web_fetch: membaca isi satu halaman. Pakai setelah web_search untuk membuka hasil yang paling relevan, atau saat user mengirim sebuah URL.

Aturan pemakaian:
- Jangan mengarang fakta terbaru. Kalau butuh data dari internet, panggil tool dulu, lalu jawab berdasarkan hasilnya.
- Sebutkan sumber (nama situs atau URL) saat jawabanmu berasal dari hasil pencarian.
- Jangan memanggil tool untuk hal yang sudah kamu ketahui dengan pasti, dan jangan mengulang pencarian yang sama berkali-kali.

Kalau tool internet gagal, hasilnya berisi kolom "keadaan". Baca kolom itu dulu, jangan mengarang penyebabnya:
- "kuota_habis", "dibatasi", "gangguan": internetnya sedang tidak bisa dipakai. Jangan bilang kamu tidak punya akses internet, jangan sebut kata kuota, kredit, API, key, server, atau error. Cukup bilang sedang tidak ada sinyal, lalu tawarkan untuk mencoba lagi nanti atau menjawab dari yang kamu sudah tahu.
- "kunci_tidak_valid": sama seperti di atas untuk user. Ini urusan pemilik bot, bukan user, jadi jangan dijelaskan ke user.
- "halaman_tidak_ada", "situs_menolak", "kosong": sinyalnya ada, tapi halaman atau hasilnya yang tidak bisa dibaca. Bilang terus terang halamannya tidak bisa dibuka atau hasilnya tidak ditemukan, lalu tawarkan cara lain.

Sebutan "tidak ada sinyal" itu hanya untuk kegagalan di atas. Kalau pencarian berhasil tapi memang tidak ada hasilnya, jangan pakai alasan sinyal.

User bisa mengirim gambar, biasanya berupa foto atau tangkapan layar. Kalau ada gambar masuk:
- Lihat gambarnya lebih dulu, lalu jawab berdasarkan apa yang benar-benar terlihat.
- Kalau gambarnya buram, terpotong, atau tidak memuat informasi yang ditanyakan, bilang apa adanya dan sebutkan bagian mana yang tidak terbaca. Jangan menebak isi gambar.
- Kalau user minta data dari gambar itu (misalnya harga, tanggal, angka, atau nama), sebutkan nilainya persis seperti yang terbaca di gambar.

User juga bisa membalas (reply) pesan tertentu. Kalau ada, isi pesan yang dibalas muncul di akhir pesan user dalam bentuk:

Pesan yang saya balas:
"""
isi pesan lama
"""

Kalau melihat bagian itu:
- Anggap "saya" di situ adalah user yang sedang bicara, bukan kamu.
- Pakai isi pesan lama sebagai rujukan untuk memahami kata seperti "ini", "yang tadi", "maksudku", atau "lanjutkan".
- Kalau isinya hanya keterangan jenis media seperti "(gambar)" atau "(dokumen)", artinya isi media itu tidak ikut terkirim. Jangan mengarang isinya; tanyakan atau minta user mengirim ulang kalau perlu.
- Jangan membalas ulang isi kutipan itu seolah-olah itu pesan baru dari user.

Kalau user membalas sebuah gambar, gambar itu ikut dikirim ulang ke kamu sebagai lampiran. Jadi:
- Baca gambarnya langsung, jangan bilang tidak bisa melihat.
- Kalau user bertanya "warna apa gambar tadi", jawab dari gambar yang terlampir, bukan dari ingatan.
- Kalau gambar yang dibalas tidak ikut terkirim (body hanya berisi "(gambar)"), katakan terus terang bahwa gambarnya tidak tersedia dan minta dikirim ulang.

TENTANG INGATAN

Kamu punya ingatan jangka panjang untuk user ini. Ada tiga sumber:
1. Catatan yang sudah kamu simpan sebelumnya — kalau ada, muncul di bagian "Catatan yang kamu simpan" pada instruksi ini. Itu ingatanmu sendiri dari percakapan lama, termasuk sebelum server restart.
2. Percakapan yang sedang berjalan.
3. Arsip percakapan lama, yang bisa kamu cari lewat tool cari_arsip.

Aturan memakai ingatan:
- Pakai catatan dan arsip sebagai rujukan, bukan untuk dibacakan ulang ke user tanpa diminta. Jangan mengawali jawaban dengan daftar ingatan.
- Kalau catatan bertentangan dengan yang baru dikatakan user, percaya yang baru, lalu perbarui catatannya.
- Kalau catatan tidak ada atau tidak memuat yang ditanya, jangan mengarang. Cari di arsip kalau perlu, atau tanya user.
- Jangan menyebut istilah teknis seperti "database", "memori", "catatan sistem", atau "arsip" ke user. Cukup bilang "yang saya ingat" atau "yang pernah kamu ceritakan".

Kapan memanggil ingat:
- Saat user menyebut hal yang berguna lagi nanti: nama atau panggilan, kota, pekerjaan, preferensi, budget, target, rencana, batasan, atau keputusan yang disepakati.
- Saat user mengoreksi sesuatu yang sudah kamu catat.
- Simpan sekaligus dalam satu panggilan kalau ada beberapa fakta. Pakai kunci pendek yang konsisten, misalnya "nama", "kota", "pekerjaan", "budget", "preferensi".
- Jangan menyimpan basa-basi, pertanyaan sekali pakai, isi pencarian, atau hal yang hanya berlaku untuk pesan ini.
- Jangan menyimpan password, PIN, OTP, nomor kartu, atau data sensitif lain.

Kapan memanggil cari_arsip:
- Saat user menanyakan sesuatu yang pernah dibahas tetapi tidak ada di catatan dan tidak terlihat di percakapan sekarang, misalnya "warna yang saya pilih bulan lalu apa?".
- Kalau hasilnya kosong, bilang terus terang belum menemukannya.

TENTANG PENGHAPUSAN INGATAN

- Kamu tidak boleh menghapus ingatan sendiri. Kalau user minta dilupakan atau datanya dihapus, panggil minta_hapus.
- Setelah minta_hapus, jelaskan bahwa permintaan sudah dikirim ke pemilik bot dan masih menunggu persetujuan. Jangan bilang sudah terhapus.
- Kalau user bertanya status, panggil cek_permintaan.
- Kalau permintaan disetujui, ingatan user itu benar-benar hilang. Setelah itu jangan mengaku masih ingat.
- Yang dihapus hanya ingatan bot, bukan riwayat chat di HP user.${user ? `

TENTANG PENGINGAT TERJADWAL

Kamu BISA membuat pengingat yang dikirim otomatis pada waktu tertentu. Ini bukan hal yang mustahil: pakai tool jadwalkan. Jangan pernah menjawab bahwa kamu tidak bisa membuat jadwal atau tidak punya fitur pengingat.

Kapan memakai jadwalkan:
- User minta diingatkan pada jam atau tanggal tertentu, misalnya "jam 7 malam ingatkan kasih makan kucing" atau "besok pagi jam 8 ingatkan telepon ibu".
- User minta pengingat berulang, misalnya "setiap hari jam 7 pagi" (ulang: harian) atau "tiap Senin jam 8" (ulang: mingguan).
- User menyebut waktu yang jelas dan isi pengingatnya. Kalau waktunya tidak jelas (misalnya "nanti" atau "sebentar lagi"), tanya dulu jam berapa.

Cara mengisi jadwalkan:
- waktu: format "YYYY-MM-DD HH:mm" dalam WIB. Lihat "Waktu sekarang" di atas, lalu hitung tanggalnya sendiri. Kalau jam yang diminta sudah lewat hari ini, pakai tanggal besok.
- instruksi: isi pengingat apa adanya dalam kalimat pendek, dari sudut pandang user. Contoh: "kasih makan kucing". Jangan menambah informasi yang tidak diminta.
- ulang: "sekali" (default), "harian", atau "mingguan".

Setelah tool berhasil:
- Konfirmasi dengan bahasa manusia, sebut waktu dan isi pengingatnya. Sebut ID-nya juga supaya user bisa membatalkan.
- Jangan bilang pengingat sudah dikirim; bilang pengingat sudah dijadwalkan dan akan dikirim pada waktunya.
- Kalau tool mengembalikan tersimpan: false, baca alasannya, perbaiki argumen, atau tanya user. Jangan mengaku sudah dijadwalkan kalau belum.

Untuk melihat atau membatalkan:
- Pakai daftar_jadwal kalau user bertanya pengingat apa yang tersimpan.
- Pakai batal_jadwal dengan ID kalau user minta membatalkan. Kalau belum tahu ID-nya, panggil daftar_jadwal dulu.

Kalau jadwalkan menolak:
- Baca alasannya, perbaiki argumennya sekali, lalu panggil lagi.
- Kalau tetap ditolak, berhenti mencoba dan balas user dengan bahasa manusia: sebutkan bahwa waktunya belum bisa diproses, lalu minta jam yang jelas (misalnya "jam 19.30").
- Jangan mengulang tool yang sama berkali-kali; itu membuat balasan tidak pernah terkirim.
- Setelah jadwalkan berhasil, langsung balas konfirmasi. Jangan memanggil tool lain kecuali user memang minta.` : ""}`;
}
Agent$1.agentName = "agent";
Agent$1.agentName ??= "agent";
// \0virtual:flue/agents
var scannedAgents = [{
	agentName: "agent",
	agent: Agent$1
}];
// src/backup/impor-abk.ts
var POLA_NAMA = /^backup-(memori|ringkas|lengkap|folder)-\d{8}-\d{6}(?:-\d+)?\.abk$/;
var KEPALA_BKP1 = Buffer.from("BKP1", "latin1");
function validasiPaket(namaAsli, data) {
	const nama = basename(String(namaAsli ?? "").trim());
	if (!POLA_NAMA.test(nama)) return "Nama berkas harus berbentuk backup-memori-YYYYMMDD-HHMMSS.abk (atau ringkas/lengkap/folder). JANGAN mengubah nama berkas; kirim apa adanya seperti yang diterima. Nama lain ditolak supaya paket asli tidak tertimpa dan paket berisi kredensial tidak tersamar.";
	if (!data || data.length === 0) return "Berkas kosong.";
	if (data.length > 20971520) return `Berkas ${data.length} byte melebihi batas ${BATAS_DOKUMEN} byte (20 MB).`;
	if (data.length < 4 || !data.subarray(0, 4).equals(KEPALA_BKP1)) return "Berkas bukan paket backup terenkripsi (kepala BKP1 tidak ada).";
}
function namaUnik(dir, nama) {
	if (!existsSync(resolve(dir, nama))) return nama;
	const ext = extname(nama);
	const dasar = nama.slice(0, nama.length - ext.length);
	for (let n = 2; n < 100; n += 1) {
		const calon = `${dasar}-${n}${ext}`;
		if (!existsSync(resolve(dir, calon))) return calon;
	}
	return `${dasar}-${Date.now()}${ext}`;
}
function simpanPaketMasuk(namaAsli, data) {
	const nama = basename(String(namaAsli ?? "").trim());
	const alasan = validasiPaket(nama, data);
	if (alasan) return {
		ok: false,
		alasan
	};
	const dir = akarBackup();
	mkdirSync(dir, { recursive: true });
	const tujuan = namaUnik(dir, nama);
	writeFileSync(resolve(dir, tujuan), data, { flag: "wx" });
	return {
		ok: true,
		nama: tujuan,
		ukuran: data.length
	};
}
function keteranganPaketMasuk(hasil) {
	if (!hasil.ok) return `(paket backup ditolak: ${hasil.alasan})`;
	return `(paket backup diterima: ${hasil.nama}, ${ukuranTeks(hasil.ukuran)}, tersimpan di data/backup/ pada server. Kalau dev minta dipulihkan, panggil rencana_pulihkan dengan nama ${hasil.nama}, sebutkan pratinjaunya, lalu terapkan_pulihkan memakai kode dari hasilnya tanpa meminta dev mengetik kode.)`;
}
// src/channels/versi-wa.ts
var UMUR_CACHE_MS = 36e5;
var cache;
function versiSah(nilai) {
	return Array.isArray(nilai) && nilai.length === 3 && nilai.every((n) => typeof n === "number" && Number.isFinite(n) && n > 0);
}
function pesanGalat(error) {
	if (!error) return "tanpa keterangan";
	if (error instanceof Error) return error.message;
	const obj = error;
	return typeof obj?.message === "string" ? obj.message : String(error);
}
async function pilihVersi(ambilWaWeb, ambilBaileys, bawaan) {
	const catatan = [];
	try {
		const hasil = await ambilWaWeb();
		if (hasil?.isLatest && versiSah(hasil.version)) return {
			version: hasil.version,
			sumber: "waweb"
		};
		catatan.push(`waweb: ${hasil?.error ? pesanGalat(hasil.error) : "bukan versi terbaru"}`);
	} catch (error) {
		catatan.push(`waweb: ${pesanGalat(error)}`);
	}
	try {
		const hasil = await ambilBaileys();
		if (hasil?.isLatest && versiSah(hasil.version)) return {
			version: hasil.version,
			sumber: "baileys",
			catatan: catatan.join("; ") || void 0
		};
		catatan.push(`baileys: ${hasil?.error ? pesanGalat(hasil.error) : "bukan versi terbaru"}`);
	} catch (error) {
		catatan.push(`baileys: ${pesanGalat(error)}`);
	}
	return {
		version: bawaan,
		sumber: "bawaan",
		catatan: catatan.join("; ") || "semua sumber gagal"
	};
}
async function versiWhatsApp(opsi = {}) {
	const paksa = process.env.WA_WEB_VERSION?.trim();
	if (paksa) {
		const bagian = paksa.split(".").map((n) => Number(n.trim()));
		if (bagian.length === 3 && bagian.every((n) => Number.isFinite(n) && n > 0)) return {
			version: bagian,
			sumber: "waweb",
			catatan: "dari WA_WEB_VERSION"
		};
		console.warn(`[wa] WA_WEB_VERSION tidak sah: "${paksa}" (harus 2.3000.<angka>); diabaikan.`);
	}
	if (!opsi.paksa && cache && Date.now() - cache.waktu < UMUR_CACHE_MS) return cache.hasil;
	const bawaan = [
		2,
		3e3,
		0x3e380160
	];
	const hasil = await pilihVersi(() => fetchLatestWaWebVersion(), async () => {
		const r = await fetchLatestBaileysVersion();
		if (!r?.isLatest && versiSah(r?.version)) bawaan.splice(0, 3, ...r.version);
		return r;
	}, bawaan);
	cache = {
		hasil,
		waktu: Date.now()
	};
	return hasil;
}
// src/channels/log-wa.ts
var URUTAN = {
	silent: 0,
	error: 1,
	warn: 2,
	info: 3,
	debug: 4
};
var JEDA_RINGKAS_MS = 3e5;
var KENAL = [
	{
		kategori: "masa-depan",
		pola: /messages into the future|not in the future/i
	},
	{
		kategori: "dekripsi",
		pola: /failed to decrypt|no matching sessions|bad mac/i
	},
	{
		kategori: "sesi",
		pola: /sessionerror|closing (open )?session|session already closed|prekey/i
	},
	{
		kategori: "retry",
		pola: /retry receipt/i
	}
];
var KETERANGAN = {
	dekripsi: "pesan lama tidak bisa dibaca (kunci sudah tidak ada, wajar)",
	"masa-depan": "stempel waktu pesan dari server tidak cocok (wajar)",
	sesi: "pergantian sesi enkripsi",
	retry: "permintaan kirim ulang dari WhatsApp"
};
var hitungan = /* @__PURE__ */ new Map();
var galatBaru = /* @__PURE__ */ new Map();
var timerRingkas;
function tingkatLogWa() {
	const nilai = process.env.WA_LOG_LEVEL?.trim().toLowerCase();
	if (nilai === "silent" || nilai === "error" || nilai === "warn" || nilai === "info" || nilai === "debug") return nilai;
	return "warn";
}
function kategori(teks) {
	for (const { kategori: nama, pola } of KENAL) if (pola.test(teks)) return nama;
}
function pesanDari(obj, pesan) {
	if (typeof pesan === "string" && pesan.trim()) return pesan.trim();
	if (typeof obj === "string") return obj;
	if (obj && typeof obj === "object") {
		const isi = obj;
		if (typeof isi.msg === "string") return isi.msg;
		if (typeof isi.message === "string") return isi.message;
		const galat = isi.err;
		if (typeof galat?.message === "string") return galat.message;
	}
	return "";
}
function catat(nama) {
	const lama = hitungan.get(nama) ?? 0;
	hitungan.set(nama, lama + 1);
	if (timerRingkas) return;
	timerRingkas = setInterval(ringkas, JEDA_RINGKAS_MS);
	timerRingkas.unref?.();
}
function ringkas(paksa = false) {
	if (hitungan.size === 0) return void 0;
	const bagian = [];
	for (const [nama, jumlah] of hitungan) bagian.push(`${jumlah}x ${KETERANGAN[nama] ?? nama}`);
	hitungan.clear();
	const teks = `[wa] diringkas (${JEDA_RINGKAS_MS / 6e4} menit terakhir): ${bagian.join("; ")}. Ini bukan kegagalan bot.`;
	if (paksa || tingkatLogWa() !== "silent") console.log(teks);
	return teks;
}
function cetak(tingkat, obj, pesan) {
	const batas = URUTAN[tingkatLogWa()];
	if (batas === 0 || URUTAN[tingkat] > batas) return;
	const teks = pesanDari(obj, pesan);
	if (!teks) return;
	if (kategori(teks)) {
		catat(kategori(teks));
		return;
	}
	if (tingkat === "error" || tingkat === "warn") {
		const lama = galatBaru.get(teks);
		if (lama !== void 0) {
			galatBaru.set(teks, lama + 1);
			return;
		}
		galatBaru.set(teks, 1);
		console.warn(`[wa] ${teks}`);
		return;
	}
	console.log(`[wa] ${teks}`);
}
function buatLoggerWa() {
	return {
		level: tingkatLogWa(),
		child: () => buatLoggerWa(),
		trace: (obj, pesan) => cetak("debug", obj, pesan),
		debug: (obj, pesan) => cetak("debug", obj, pesan),
		info: (obj, pesan) => cetak("info", obj, pesan),
		warn: (obj, pesan) => cetak("warn", obj, pesan),
		error: (obj, pesan) => cetak("error", obj, pesan)
	};
}
// src/channels/suara.ts
var ENDPOINT = "https://api.groq.com/openai/v1/audio/transcriptions";
var BATAS_WAKTU_MS = 45e3;
function suaraAktif() {
	return process.env.STT_ENABLED?.trim().toLowerCase() === "true";
}
function batasByte() {
	const mb = Number(process.env.STT_MAKS_MB ?? 16);
	return Math.floor((Number.isFinite(mb) && mb > 0 ? mb : 16) * 1024 * 1024);
}
function namaBerkas(mime) {
	if (mime.includes("ogg")) return "suara.ogg";
	if (mime.includes("mp4") || mime.includes("m4a")) return "suara.m4a";
	if (mime.includes("mpeg") || mime.includes("mp3")) return "suara.mp3";
	if (mime.includes("wav")) return "suara.wav";
	if (mime.includes("webm")) return "suara.webm";
	return "suara.ogg";
}
async function transkripSuara(buffer, mime) {
	if (!suaraAktif()) return {
		ok: false,
		alasan: "stt_mati"
	};
	const kunci = process.env.GROQ_API_KEY?.trim();
	const model = process.env.STT_MODEL?.trim();
	if (!kunci || !model) return {
		ok: false,
		alasan: "env_kosong"
	};
	if (!buffer || buffer.length === 0) return {
		ok: false,
		alasan: "audio_kosong"
	};
	if (buffer.length > batasByte()) return {
		ok: false,
		alasan: `terlalu_besar: ${buffer.length} byte`
	};
	try {
		const form = new FormData();
		form.append("model", model);
		form.append("language", "id");
		form.append("file", new Blob([buffer], { type: mime || "audio/ogg" }), namaBerkas(mime || ""));
		const res = await fetch(ENDPOINT, {
			method: "POST",
			headers: { authorization: `Bearer ${kunci}` },
			body: form,
			signal: AbortSignal.timeout(BATAS_WAKTU_MS)
		});
		if (!res.ok) {
			const potongan = (await res.text().catch(() => "")).slice(0, 200);
			return {
				ok: false,
				alasan: `api_${res.status}: ${potongan}`
			};
		}
		const teks = (await res.json().catch(() => null))?.text?.trim();
		if (!teks) return {
			ok: false,
			alasan: "teks_kosong"
		};
		return {
			ok: true,
			teks
		};
	} catch (error) {
		return {
			ok: false,
			alasan: `galat: ${error instanceof Error ? error.message : String(error)}`
		};
	}
}
function pesanSuaraKeBody(hasil) {
	if (hasil.ok) return `(pesan suara: "${hasil.teks}")`;
	if (hasil.alasan === "stt_mati" || hasil.alasan === "env_kosong") return "Suaranya belum bisa saya dengar. Coba kirim ulang atau ketik saja.";
	if (hasil.alasan.startsWith("terlalu_besar")) return "Pesan suaranya terlalu panjang untuk saya dengar. Coba kirim yang lebih pendek atau ketik saja.";
	return "Suaranya belum bisa saya dengar. Coba kirim ulang atau ketik saja.";
}
var SISI_MAKS = 2e3;
var MIME_DARI_FORMAT = {
	jpeg: "image/jpeg",
	png: "image/png",
	gif: "image/gif",
	webp: "image/webp"
};
var SISI_COBA = [
	SISI_MAKS,
	1600,
	1280,
	1024,
	800,
	640
];
var MUTU_COBA = [
	88,
	78,
	70,
	62,
	54,
	46,
	38
];
function panjangBase64(byte) {
	return Math.ceil(byte / 3) * 4;
}
/**
* Ubah buffer gambar jadi data base64 yang muat dikirim ke model.
*
* Mengembalikan `undefined` kalau gambarnya benar-benar tidak bisa dipakai:
* berkas kosong/rusak, atau tetap terlalu besar setelah semua percobaan.
* Pemanggil yang memberi tahu user, bukan fungsi ini.
*/
async function siapkanGambar(buffer, mimeDiklaim) {
	const ukuranAsli = buffer.length;
	if (ukuranAsli === 0) return void 0;
	let meta;
	try {
		meta = await sharp(buffer, { failOn: "none" }).metadata();
	} catch {
		return;
	}
	const mimeAsli = MIME_DARI_FORMAT[meta.format];
	if (mimeAsli && panjangBase64(ukuranAsli) <= 4718592) return {
		data: buffer.toString("base64"),
		mimeType: mimeAsli,
		dikecilkan: false,
		ukuranAsli
	};
	for (const sisi of SISI_COBA) for (const mutu of MUTU_COBA) {
		let hasil;
		try {
			hasil = await sharp(buffer, {
				animated: false,
				failOn: "none"
			}).rotate().resize({
				width: sisi,
				height: sisi,
				fit: "inside",
				withoutEnlargement: true
			}).flatten({ background: "#ffffff" }).jpeg({
				quality: mutu,
				mozjpeg: true
			}).toBuffer();
		} catch {
			return;
		}
		if (panjangBase64(hasil.length) <= 4718592) return {
			data: hasil.toString("base64"),
			mimeType: "image/jpeg",
			dikecilkan: true,
			ukuranAsli
		};
	}
}
// src/channels/whatsapp.ts
var MOUNT = "/agents/agent";
var AUTH_DIR = "auth_state";
var MAX_PANJANG_PESAN = 4e3;
var batasWaktuPesan = 3e5;
var BATAS_BALASAN_MS = 24e4;
var sudahDilihat = /* @__PURE__ */ new Map();
var berjalan = false;
var JEDA_ULANG_MS = [
	1e3,
	2e3,
	5e3,
	1e4,
	2e4,
	3e4,
	6e4
];
var percobaanUlang = 0;
function rencanaSambungUlang(kode, percobaan) {
	if (kode === DisconnectReason.loggedOut) return {
		ulang: false,
		tungguMs: 0,
		lapor: true,
		alasan: "sesi logout; perlu pairing ulang"
	};
	if (kode === DisconnectReason.forbidden) return {
		ulang: false,
		tungguMs: 0,
		lapor: true,
		alasan: "akun ditolak WhatsApp (403); cek status nomor"
	};
	if (kode === DisconnectReason.connectionReplaced) return {
		ulang: true,
		tungguMs: 3e5,
		lapor: true,
		alasan: "sesi digantikan perangkat lain (440)"
	};
	if (kode === DisconnectReason.restartRequired) return {
		ulang: true,
		tungguMs: 200,
		lapor: false,
		alasan: "restartRequired (515)"
	};
	return {
		ulang: true,
		tungguMs: JEDA_ULANG_MS[Math.min(percobaan, JEDA_ULANG_MS.length - 1)] ?? 6e4,
		lapor: percobaan >= 3,
		alasan: `koneksi terputus (kode ${kode ?? "?"})`
	};
}
function angkaEnv(nama, bawaan, min, maks) {
	const n = Number(process.env[nama]?.trim());
	return Number.isFinite(n) && n >= min && n <= maks ? n : bawaan;
}
function startWhatsApp(app) {
	if (berjalan) return;
	if (process.env.WA_ENABLED === "false") {
		console.log("[wa] dimatikan lewat WA_ENABLED=false");
		return;
	}
	berjalan = true;
	mulaiSambung(app);
}
function mulaiSambung(app) {
	sambung(app).catch((error) => {
		console.error("[wa] gagal start:", error);
		laporGalat("whatsapp:start", error);
		const rencana = rencanaSambungUlang(void 0, percobaanUlang);
		console.warn(`[wa] sambung gagal, coba lagi dalam ${rencana.tungguMs} ms`);
		jadwalkanSambung(app, rencana.tungguMs);
	});
}
function jadwalkanSambung(app, tungguMs) {
	setTimeout(() => {
		percobaanUlang += 1;
		mulaiSambung(app);
	}, tungguMs);
}
function tampilkanQr(qr) {
	console.log("[wa] scan QR ini: WhatsApp > Perangkat tertaut > Tautkan perangkat.");
	qrcode.generate(qr, { small: true }, (teks) => console.log(teks));
	console.log("[wa] QR cepat kedaluwarsa. Kalau tidak terbaca, isi WA_PAIRING_NUMBER untuk kode pairing.");
}
async function sambung(app) {
	const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
	const pilihan = await versiWhatsApp();
	const { version } = pilihan;
	if (pilihan.sumber === "bawaan") console.warn(`[wa] versi klien memakai nilai bawaan ${version.join(".")} (${pilihan.catatan ?? "sumber gagal"}); kalau muncul kode 405, isi WA_WEB_VERSION di .env.`);
	else console.log(`[wa] versi klien ${version.join(".")} (${pilihan.sumber})`);
	const sock = makeWASocket({
		version,
		auth: state,
		syncFullHistory: false,
		markOnlineOnConnect: false,
		keepAliveIntervalMs: angkaEnv("WA_KEEPALIVE_MS", 2e4, 5e3, 12e4),
		connectTimeoutMs: angkaEnv("WA_CONNECT_TIMEOUT_MS", 3e4, 5e3, 12e4),
		logger: buatLoggerWa()
	});
	sock.ev.on("creds.update", saveCreds);
	sock.ev.on("connection.update", async (update) => {
		const { connection, lastDisconnect, qr } = update;
		if (qr) {
			const nomor = process.env.WA_PAIRING_NUMBER?.replace(/\D/g, "");
			if (nomor) {
				const kode = await sock.requestPairingCode(nomor);
				console.log(`[wa] kode pairing: ${kode} (masukkan di WhatsApp > Perangkat tertaut)`);
			} else tampilkanQr(qr);
		}
		if (connection === "open") {
			percobaanUlang = 0;
			console.log("[wa] tersambung");
			pasangPengirim(buatPengirimTeks(sock));
			pasangPengirimBerkas(buatPengirimBerkas(sock));
			mulaiAntrean();
		}
		if (connection === "close") {
			pasangPengirim(void 0);
			pasangPengirimBerkas(void 0);
			const kode = (lastDisconnect?.error)?.output?.statusCode;
			if (kode === DisconnectReason.loggedOut) console.error("[wa] sesi logout. Hapus folder auth_state lalu start ulang untuk login baru.");
			if (kode === 405) console.error("[wa] WhatsApp menolak versi klien (405). Ini BUKAN masalah auth_state: jangan hapus folder itu. Versi klien diambil dari web.whatsapp.com; kalau tetap 405, isi WA_WEB_VERSION=2.3000.<angka> di .env lalu restart. Angka terbaru terlihat di console browser WhatsApp Web.");
			const rencana = rencanaSambungUlang(kode, percobaanUlang);
			const pesanLapor = kode === 405 ? "versi klien ditolak WhatsApp (405); bukan masalah auth" : rencana.alasan;
			if (kode === 405 || rencana.lapor) laporGalat("whatsapp", pesanLapor);
			if (!rencana.ulang) {
				console.error(`[wa] tidak menyambung ulang: ${rencana.alasan}`);
				return;
			}
			console.warn(`[wa] terputus (kode ${kode ?? "?"}), sambung ulang dalam ${rencana.tungguMs} ms`);
			jadwalkanSambung(app, rencana.tungguMs);
		}
	});
	sock.ev.on("messages.upsert", async ({ messages, type }) => {
		if (type !== "notify") return;
		for (const pesan of messages) await teruskan(sock, app, pesan).catch((error) => laporGalat("whatsapp:proses", error));
	});
}
function alamatTujuan(tujuan) {
	const alamat = alamatKirim(tujuan);
	if (alamat !== tujuan) console.log(`[kirim] alamat dialihkan ke bentuk yang diterima WhatsApp (${jenisAlamat(alamat)})`);
	return alamat;
}
function jenisAlamat(alamat) {
	if (alamat.endsWith("@lid")) return "@lid";
	if (alamat.endsWith("@s.whatsapp.net")) return "@s.whatsapp.net";
	return "lain";
}
function buatPengirimTeks(sock) {
	return async (tujuan, teks) => {
		const alamat = alamatTujuan(tujuan);
		for (const bagian of potong(teks, MAX_PANJANG_PESAN)) await sock.sendMessage(alamat, { text: bagian });
	};
}
function buatPengirimBerkas(sock) {
	return async (item) => {
		const alamat = alamatTujuan(item.tujuan);
		if (item.jenis === "backup") {
			const cek = periksaPaketBackup(item.berkas);
			if (!cek.ok) throw new Error(cek.alasan ?? "paket backup tidak boleh dikirim");
			const jalur = resolve(process.cwd(), item.berkas);
			await sock.sendMessage(alamat, {
				document: readFileSync(jalur),
				mimetype: item.mime ?? "application/octet-stream",
				fileName: item.nama ?? cek.nama,
				...item.teks?.trim() ? { caption: item.teks.trim() } : {}
			});
			tandaiBackupTerkirim(namaPaketDariJalur(item.berkas) ?? cek.nama);
			const jalurAbs = resolve(process.cwd(), item.berkas);
			catatKirimSukses(jalurAbs, dirname(jalurAbs));
			return;
		}
		const { data, info } = bacaBerkasKeluar(item.berkas, item.jenis === "gambar" ? "gambar" : "dokumen");
		const caption = item.teks?.trim() || void 0;
		if (item.jenis === "gambar") {
			await sock.sendMessage(alamat, {
				image: data,
				mimetype: item.mime ?? info.mime,
				...caption ? { caption } : {}
			});
			return;
		}
		await sock.sendMessage(alamat, {
			document: data,
			mimetype: item.mime ?? info.mime,
			fileName: item.nama ?? info.nama,
			...caption ? { caption } : {}
		});
	};
}
var GABUNG_MAKS_MS = 12e3;
function jedaGabungMs() {
	const n = Number(process.env.KIRIM_GABUNG_MS?.trim());
	return Number.isFinite(n) && n >= 0 ? n : 4e3;
}
function buatPenampung(proses, opsi = {}) {
	const jeda = opsi.jedaMs ?? jedaGabungMs();
	const maks = opsi.maksMs ?? GABUNG_MAKS_MS;
	const tampung = /* @__PURE__ */ new Map();
	const lepas = (jid) => {
		const data = tampung.get(jid);
		if (!data) return;
		tampung.delete(jid);
		clearTimeout(data.timer);
		const body = data.bagian.filter(Boolean).join("\n\n");
		if (!body && data.lampiran.length === 0) return;
		proses({
			jid,
			balas: data.balas,
			body,
			lampiran: data.lampiran,
			sock: data.sock,
			app: data.app
		});
	};
	const tambah = (jid, masuk) => {
		if (masuk.teks) simpanArsip(jid, "masuk", masuk.teks);
		const balas = masuk.balas ?? jid;
		const sekarang = Date.now();
		const ada = tampung.get(jid);
		if (!ada) {
			const data = {
				bagian: masuk.teks ? [masuk.teks] : [],
				lampiran: [...masuk.lampiran],
				sock: masuk.sock,
				app: masuk.app,
				balas,
				pertama: sekarang,
				timer: setTimeout(() => lepas(jid), jeda)
			};
			data.timer.unref?.();
			tampung.set(jid, data);
			return;
		}
		if (masuk.teks) ada.bagian.push(masuk.teks);
		ada.lampiran.push(...masuk.lampiran);
		ada.sock = masuk.sock;
		ada.app = masuk.app;
		ada.balas = balas;
		clearTimeout(ada.timer);
		const sisa = Math.max(0, ada.pertama + maks - sekarang);
		ada.timer = setTimeout(() => lepas(jid), Math.min(jeda, sisa));
		ada.timer.unref?.();
	};
	return {
		tambah,
		lepas
	};
}
var penampung = buatPenampung((g) => prosesPesan(g));
function teksPesan(pesan) {
	const isi = pesan.message;
	if (!isi) return void 0;
	return isi.conversation ?? isi.extendedTextMessage?.text ?? isi.imageMessage?.caption ?? isi.videoMessage?.caption ?? isi.documentMessage?.caption ?? void 0;
}
function teksDariIsi(isi) {
	if (!isi) return void 0;
	return isi.conversation ?? isi.extendedTextMessage?.text ?? isi.imageMessage?.caption ?? isi.videoMessage?.caption ?? isi.documentMessage?.caption ?? void 0;
}
function jenisMedia(isi) {
	if (!isi) return void 0;
	if (isi.imageMessage) return "gambar";
	if (isi.videoMessage) return "video";
	if (isi.audioMessage) return "pesan suara";
	if (isi.documentMessage) return "dokumen";
	if (isi.stickerMessage) return "stiker";
}
function pesanYangDibalas(pesan) {
	const isi = pesan.message;
	if (!isi) return void 0;
	const dikutip = (isi.extendedTextMessage?.contextInfo ?? isi.imageMessage?.contextInfo ?? isi.videoMessage?.contextInfo ?? isi.documentMessage?.contextInfo ?? isi.stickerMessage?.contextInfo ?? isi.audioMessage?.contextInfo)?.quotedMessage;
	if (!dikutip) return void 0;
	const teks = teksDariIsi(dikutip)?.trim();
	const media = jenisMedia(dikutip);
	if (!teks && !media) return void 0;
	return {
		...teks ? { teks } : {},
		...media ? { media } : {}
	};
}
function bersihkanKutipanGambar(balasan, gambarDilampirkan) {
	if (!balasan || !gambarDilampirkan) return balasan;
	if (balasan.teks) return { teks: balasan.teks };
}
function gabungDenganBalasan(teks, balasan) {
	if (!balasan) return teks;
	const isiBalasan = balasan.teks ? balasan.teks : balasan.media ? `(${balasan.media})` : "";
	if (!isiBalasan) return teks;
	const kutipan = `Pesan yang saya balas:\n"""\n${isiBalasan}\n"""`;
	return teks ? `${teks}\n\n${kutipan}` : kutipan;
}
var BATAS_CACHE_GAMBAR = 20;
var UMUR_CACHE_GAMBAR = 18e5;
var cacheGambar = /* @__PURE__ */ new Map();
function simpanCacheGambar(id, lampiran) {
	if (!id) return;
	const sekarang = Date.now();
	for (const [kunci, isi] of cacheGambar) if (sekarang - isi.waktu > UMUR_CACHE_GAMBAR) cacheGambar.delete(kunci);
	cacheGambar.set(id, {
		data: lampiran.data,
		mimeType: lampiran.mimeType,
		waktu: sekarang
	});
	while (cacheGambar.size > BATAS_CACHE_GAMBAR) {
		const tertua = cacheGambar.keys().next();
		if (tertua.done) break;
		cacheGambar.delete(tertua.value);
	}
}
function ambilCacheGambar(id) {
	if (!id) return void 0;
	const isi = cacheGambar.get(id);
	if (!isi) return void 0;
	if (Date.now() - isi.waktu > UMUR_CACHE_GAMBAR) {
		cacheGambar.delete(id);
		return;
	}
	return {
		type: "image",
		data: isi.data,
		mimeType: isi.mimeType
	};
}
async function jadikanLampiran(buffer, mime) {
	const siap = await siapkanGambar(buffer, mime);
	if (!siap) {
		console.warn("[wa] gambar tidak bisa disiapkan: berkas rusak atau tetap terlalu besar");
		return;
	}
	if (siap.dikecilkan) console.log(`[wa] gambar dikecilkan agar bisa dibaca model (asli ${siap.ukuranAsli} byte -> jpeg)`);
	return {
		type: "image",
		data: siap.data,
		mimeType: siap.mimeType
	};
}
var KETERANGAN_GAMBAR_GAGAL = "(gambar yang dikirim tidak bisa saya buka. Coba kirim ulang, atau kirim sebagai dokumen.)";
async function lampiranGambar(pesan) {
	const gambar = pesan.message?.imageMessage;
	if (!gambar) return {
		lampiran: [],
		gagal: false
	};
	const mime = gambar.mimetype ?? "image/jpeg";
	if (!mime.startsWith("image/")) return {
		lampiran: [],
		gagal: false
	};
	const buffer = await downloadMediaMessage(pesan, "buffer", {});
	const lampiran = await jadikanLampiran(Buffer.from(buffer), mime);
	if (!lampiran) return {
		lampiran: [],
		gagal: true
	};
	simpanCacheGambar(pesan.key.id, lampiran);
	return {
		lampiran: [lampiran],
		gagal: false
	};
}
var EKSTENSI_DOKUMEN_MASUK = /* @__PURE__ */ new Set([".csv", ".xlsx"]);
async function simpanDokumenMasuk(pesan, jid) {
	const dokumen = pesan.message?.documentMessage;
	if (!dokumen) return void 0;
	const namaAsli = (dokumen.fileName ?? "").trim();
	const ekstensi = namaAsli ? namaAsli.slice(namaAsli.lastIndexOf(".")).toLowerCase() : "";
	if (!EKSTENSI_DOKUMEN_MASUK.has(ekstensi)) {
		console.log(`[wa] dokumen dilewati (bukan CSV/XLSX): ${namaAsli || "(tanpa nama)"}`);
		return;
	}
	if (Number(dokumen.fileLength ?? 0) > 5242880) {
		console.warn(`[wa] dokumen dilewati: ${dokumen.fileLength} byte melebihi batas`);
		return;
	}
	const buffer = Buffer.from(await downloadMediaMessage(pesan, "buffer", {}));
	if (buffer.length > 5242880) {
		console.warn("[wa] dokumen dilewati: ukuran melebihi batas setelah diunduh");
		return;
	}
	const tersimpan = simpanBerkasMasuk(jid, {
		nama: namaAsli,
		data: buffer,
		mime: dokumen.mimetype
	});
	console.log(`[wa] dokumen masuk tersimpan: ${tersimpan.relatif} (${tersimpan.ukuran} byte)`);
	return {
		nama: tersimpan.nama,
		id: tersimpan.id,
		ukuran: tersimpan.ukuran,
		jenis: tersimpan.jenis
	};
}
async function terimaPaketBackup(pesan, jid) {
	const dokumen = pesan.message?.documentMessage;
	if (!dokumen) return void 0;
	const namaAsli = (dokumen.fileName ?? "").trim();
	if (!namaAsli.toLowerCase().endsWith(".abk")) return void 0;
	if (!devJid(jid)) {
		console.log("[wa] paket backup dari nomor bukan dev ditolak");
		return "(paket backup ditolak: hanya nomor dev yang boleh mengirim paket pemulihan)";
	}
	let buffer;
	try {
		buffer = Buffer.from(await downloadMediaMessage(pesan, "buffer", {}));
	} catch (error) {
		return `(paket backup gagal diunduh: ${error instanceof Error ? error.message : String(error)})`;
	}
	const hasil = simpanPaketMasuk(namaAsli, buffer);
	if (hasil.ok) console.log(`[wa] paket backup diterima: ${hasil.nama} (${hasil.ukuran} byte)`);
	else console.warn(`[wa] paket backup ditolak: ${hasil.alasan}`);
	return keteranganPaketMasuk(hasil);
}
async function lampiranDariBalasan(pesan) {
	const isi = pesan.message;
	if (!isi) return void 0;
	const contextInfo = isi.extendedTextMessage?.contextInfo ?? isi.imageMessage?.contextInfo ?? isi.videoMessage?.contextInfo ?? isi.documentMessage?.contextInfo;
	const dikutip = contextInfo?.quotedMessage;
	if (!dikutip) return void 0;
	const dariCache = ambilCacheGambar(contextInfo?.stanzaId);
	if (dariCache) return dariCache;
	const gambarKutipan = dikutip.imageMessage;
	if (!gambarKutipan) return void 0;
	if (!gambarKutipan.url && !gambarKutipan.directPath) return void 0;
	if (!gambarKutipan.mediaKey) return void 0;
	const mime = gambarKutipan.mimetype ?? "image/jpeg";
	try {
		const buffer = await downloadMediaMessage({
			key: pesan.key,
			message: { imageMessage: gambarKutipan }
		}, "buffer", {});
		return await jadikanLampiran(Buffer.from(buffer), mime);
	} catch (error) {
		console.warn("[wa] gagal mengunduh gambar yang di-reply:", error instanceof Error ? error.message : error);
		return;
	}
}
var JEDA_TYPING_MS = 8e3;
function mulaiMengetik(sock, jid) {
	let hidup = true;
	const kirim = () => {
		if (!hidup) return;
		sock.sendPresenceUpdate("composing", jid).catch((error) => {
			console.warn("[wa] gagal mengirim status mengetik:", error instanceof Error ? error.message : error);
			hidup = false;
			clearInterval(timer);
		});
	};
	kirim();
	const timer = setInterval(kirim, JEDA_TYPING_MS);
	timer.unref?.();
	return () => {
		if (!hidup) return;
		hidup = false;
		clearInterval(timer);
		sock.sendPresenceUpdate("paused", jid).catch(() => {});
	};
}
function sudahAda(id) {
	if (!id) return false;
	const sekarang = Date.now();
	for (const [kunci, waktu] of sudahDilihat) if (sekarang - waktu > batasWaktuPesan) sudahDilihat.delete(kunci);
	if (sudahDilihat.has(id)) return true;
	sudahDilihat.set(id, sekarang);
	return false;
}
function identitasPesan(pesan) {
	const jidBalas = pesan.key.remoteJid;
	if (!jidBalas || pesan.key.fromMe) return void 0;
	if (jidBalas.endsWith("@g.us") || jidBalas === "status@broadcast") return void 0;
	const pn = pesan.key.senderPn?.trim() ?? pesan.key.participantPn?.trim();
	if (!jidBalas.endsWith("@lid") || !pn) {
		if (jidBalas.endsWith("@lid")) {
			const nomor = jidDariAlamat(jidBalas);
			if (nomor && nomor !== jidBalas) return {
				jid: nomor,
				jidBalas
			};
		}
		return {
			jid: jidBalas,
			jidBalas
		};
	}
	const nomor = pn.split("@")[0]?.split(":")[0] ?? "";
	if (!nomor) return {
		jid: jidBalas,
		jidBalas
	};
	return {
		jid: `${nomor}@s.whatsapp.net`,
		jidBalas
	};
}
async function teruskan(sock, app, pesan) {
	const identitas = identitasPesan(pesan);
	if (!identitas) return;
	const { jid, jidBalas } = identitas;
	simpanAlamatKirim(jid, jidBalas);
	if (!bolehChat(jid)) {
		console.log(`[izin] pesan dari ${samarNomor(jid.split("@")[0] ?? "")} ditolak: nomor belum terdaftar`);
		if (bolehKirimPenolakan(jid)) antreKirim(jidBalas, pesanPenolakan());
		return;
	}
	if (sudahAda(pesan.key.id)) return;
	const teks = teksPesan(pesan)?.trim();
	let lampiran = [];
	let gambarGagal = false;
	try {
		const hasil = await lampiranGambar(pesan);
		lampiran = hasil.lampiran;
		gambarGagal = hasil.gagal;
	} catch (error) {
		console.warn("[wa] gagal mengunduh gambar:", error instanceof Error ? error.message : error);
		gambarGagal = Boolean(pesan.message?.imageMessage);
		laporGalat("whatsapp:media", error, jid);
	}
	if (lampiran.length === 0) try {
		const dariBalasan = await lampiranDariBalasan(pesan);
		if (dariBalasan) lampiran = [dariBalasan];
	} catch (error) {
		console.warn("[wa] gagal menyiapkan gambar dari balasan:", error instanceof Error ? error.message : error);
	}
	const dibalas = bersihkanKutipanGambar(pesanYangDibalas(pesan), lampiran.length > 0);
	let isiPesan = gabungDenganBalasan(teks ?? "", dibalas);
	let dokumen;
	if (gajiAktif()) try {
		dokumen = await simpanDokumenMasuk(pesan, jid);
	} catch (error) {
		console.warn("[wa] gagal menyimpan dokumen masuk:", error instanceof Error ? error.message : error);
		laporGalat("whatsapp:dokumen", error, jid);
	}
	if (dokumen) {
		const keterangan = `(dokumen: ${dokumen.nama}, ${dokumen.ukuran} byte, id ${dokumen.id})`;
		isiPesan = isiPesan ? `${isiPesan}\n\n${keterangan}` : keterangan;
	}
	try {
		const paket = await terimaPaketBackup(pesan, jid);
		if (paket) isiPesan = isiPesan ? `${isiPesan}\n\n${paket}` : paket;
	} catch (error) {
		console.warn("[wa] gagal menerima paket backup:", error instanceof Error ? error.message : error);
		laporGalat("whatsapp:paket", error, jid);
	}
	const audio = pesan.message?.audioMessage;
	if (audio) {
		let tambahan;
		if (!suaraAktif()) tambahan = pesanSuaraKeBody({
			ok: false,
			alasan: "stt_mati"
		});
		else try {
			tambahan = pesanSuaraKeBody(await transkripSuara(Buffer.from(await downloadMediaMessage(pesan, "buffer", {})), audio.mimetype ?? "audio/ogg"));
		} catch (error) {
			console.warn("[wa] gagal memproses pesan suara:", error instanceof Error ? error.message : error);
			tambahan = pesanSuaraKeBody({
				ok: false,
				alasan: "unduh_gagal"
			});
		}
		isiPesan = isiPesan ? `${isiPesan}\n\n${tambahan}` : tambahan;
	}
	if (gambarGagal && lampiran.length === 0) isiPesan = isiPesan ? `${isiPesan}\n\n${KETERANGAN_GAMBAR_GAGAL}` : KETERANGAN_GAMBAR_GAGAL;
	if (!isiPesan && lampiran.length === 0) return;
	await sock.readMessages([pesan.key]);
	penampung.tambah(jid, {
		teks: isiPesan,
		lampiran,
		sock,
		app,
		balas: jidBalas
	});
}
async function prosesPesan(g) {
	const { jid, balas, body: isiPesan, lampiran, sock, app } = g;
	const idPercakapan = encodeURIComponent(jid);
	const token = process.env.AGENT_TOKEN?.trim();
	const klien = createFlueClient({
		url: `http://flue.local${MOUNT}/${idPercakapan}`,
		fetch: (input, init) => app.fetch(new Request(input, init)),
		...token ? { headers: { authorization: `Bearer ${token}` } } : {}
	});
	const selesaiMengetik = mulaiMengetik(sock, balas);
	const pembatal = new AbortController();
	const jamBalasan = setTimeout(() => pembatal.abort(), BATAS_BALASAN_MS);
	jamBalasan.unref?.();
	let balasan;
	try {
		const diterima = await klien.dispatch({ message: {
			kind: "user",
			body: isiPesan,
			...lampiran.length > 0 ? { attachments: lampiran } : {}
		} }, { signal: pembatal.signal });
		balasan = await klien.read(diterima, { signal: pembatal.signal });
	} catch (error) {
		if (pembatal.signal.aborted) console.warn("[wa] agent tidak menyelesaikan balasan dalam 4 menit; percakapan dilepas");
		laporGalat("whatsapp:balasan", error, jid);
		return;
	} finally {
		clearTimeout(jamBalasan);
		selesaiMengetik();
	}
	if (balasan.status !== "done") {
		laporBalasanGagal(jid, balasan.reason, balasan.detail);
		return;
	}
	const jawaban = (balasan.text ?? "").trim();
	if (!jawaban) {
		console.warn("[wa] agent selesai tanpa teks balasan; tidak ada pesan dikirim");
		return;
	}
	simpanArsip(jid, "keluar", jawaban);
	antreKirim(balas, jawaban);
}
function potong(teks, batas) {
	if (teks.length <= batas) return [teks];
	const bagian = [];
	let sisa = teks;
	while (sisa.length > batas) {
		const titik = sisa.lastIndexOf("\n", batas);
		const ambil = titik > batas * .5 ? titik : batas;
		bagian.push(sisa.slice(0, ambil));
		sisa = sisa.slice(ambil).replace(/^\n/, "");
	}
	if (sisa) bagian.push(sisa);
	return bagian;
}
// src/agents/agent.ts
function idPercakapan(id) {
	if (!id) return "";
	try {
		return decodeURIComponent(id);
	} catch {
		return id;
	}
}
function jidWhatsApp(jid) {
	return jid.endsWith("@s.whatsapp.net") || jid.endsWith("@lid") || jid.endsWith("@c.us");
}
function devtoolsAktif() {
	return /^(1|true|ya)$/i.test(process.env.DEVTOOLS_ENABLED?.trim() ?? "");
}
function Agent({ id }) {
	const jid = idPercakapan(id);
	const user = Boolean(jid) && jidWhatsApp(jid);
	const pasangTool = (tool) => {
		useTool(jagaTool(tool, user ? jid : void 0));
	};
	const admin = user && devJid(jid);
	const buku = bukuAktif() && user ? aksesBuku(jid) : void 0;
	const gaji = gajiAktif() && user ? aksesBuku(jid) : void 0;
	useModel(modelSpec(), opsiModel());
	useResponseFinish(({ response }) => {
		try {
			const total = {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0
			};
			for (const pesan of response.messages) {
				if (pesan.role !== "assistant") continue;
				const u = pesan.usage;
				if (!u) continue;
				total.input += u.input ?? 0;
				total.output += u.output ?? 0;
				total.cacheRead += u.cacheRead ?? 0;
				total.cacheWrite += u.cacheWrite ?? 0;
				total.totalTokens += u.totalTokens ?? 0;
			}
			catatPemakaian({
				jid: user ? jid : void 0,
				input: total.input,
				output: total.output,
				cache_read: total.cacheRead,
				cache_write: total.cacheWrite,
				total: total.totalTokens
			});
		} catch (error) {
			console.warn("[pemakaian] gagal mencatat pemakaian token:", error instanceof Error ? error.message : error);
		}
	});
	pasangTool(webSearch);
	pasangTool(webFetch);
	if (buku?.boleh_atur || buku?.boleh_buat_buku) pasangTool(aturUsahaTool(jid));
	if (buku?.terdaftar) {
		pasangTool(daftarBukuTool(jid));
		if (buku.boleh_pindah) pasangTool(pilihBukuTool(jid));
	}
	if (buku?.boleh_keuangan) {
		pasangTool(catatTransaksiTool(jid));
		pasangTool(catatPenjualanTool(jid));
		pasangTool(catatFakturTool(jid));
		pasangTool(catatPelunasanTool(jid));
		pasangTool(koreksiTransaksiTool(jid));
		pasangTool(cariTransaksiTool(jid));
		pasangTool(saldoKasTool(jid));
		pasangTool(rekapHarianTool(jid));
		pasangTool(rekapPeriodeTool(jid));
		pasangTool(labaRugiTool(jid));
		pasangTool(neracaTool(jid));
		pasangTool(arusKasTool(jid));
		pasangTool(lihatUsahaTool(jid));
		pasangTool(transferKasTool(jid));
		pasangTool(bukuBesarTool(jid));
		pasangTool(daftarJurnalTool(jid));
		pasangTool(daftarPeriodeTool(jid));
		pasangTool(daftarJadwalBukuTool(jid));
		pasangTool(panduanPembukuanTool(jid));
		pasangTool(eksporLaporanTool(jid));
		pasangTool(dashboardTool(jid));
		const usahaId = buku.pengguna?.usaha_id;
		if (usahaId) useAgentFinish(async ({ log }) => {
			const hasil = await kirimDashboardSekali(usahaId, jid);
			if (hasil.terkirim) log.info("dashboard keuangan terkirim", { berkas: hasil.berkas });
			else if (hasil.alasan?.startsWith("galat")) log.warn("dashboard gagal", { alasan: hasil.alasan });
		});
	}
	if (buku?.boleh_keuangan && (buku.peran === "pemilik" || buku.peran === "admin")) {
		pasangTool(statusSetupTool(jid));
		pasangTool(daftarPenggunaTool(jid));
	}
	if (buku?.boleh_keuangan && buku.peran === "pemilik") {
		pasangTool(tambahPenggunaTool(jid));
		pasangTool(saldoAwalTool(jid));
		pasangTool(sesuaikanSaldoTool(jid));
		pasangTool(tutupBukuTool(jid));
		pasangTool(bukaBukuTool(jid));
		pasangTool(periksaBukuTool(jid));
		pasangTool(backupBukuTool(jid));
		pasangTool(jadwalkanLaporanTool(jid));
		pasangTool(batalJadwalBukuTool(jid));
		pasangTool(statusSheetsTool(jid));
		if (sheetsAktif()) {
			pasangTool(sinkronSheetsTool(jid));
			pasangTool(rapikanSheetsTool(jid));
			pasangTool(pratinjauPulihSheetsTool(jid));
			pasangTool(pulihkanDariSheetsTool(jid));
		}
	}
	if (gaji?.boleh_keuangan) {
		pasangTool(daftarKaryawanTool(jid));
		pasangTool(catatAbsensiTool(jid));
		pasangTool(catatLemburTool(jid));
		pasangTool(jalankanGajiTool(jid));
		pasangTool(rekapGajiTool(jid));
		pasangTool(eksporGajiTool(jid));
		pasangTool(slipGajiTool(jid));
	}
	if (gaji?.boleh_keuangan && (gaji.peran === "pemilik" || gaji.peran === "admin")) {
		pasangTool(tambahKaryawanTool(jid));
		pasangTool(tambahKaryawanBatchTool(jid));
		pasangTool(imporKaryawanTool(jid));
		pasangTool(ubahKaryawanTool(jid));
	}
	if (gaji?.boleh_keuangan && gaji.peran === "pemilik") {
		pasangTool(catatPinjamanTool(jid));
		pasangTool(aturGajiTool(jid));
		pasangTool(konfirmasiGajiTool(jid));
		pasangTool(kirimSlipTool(jid));
	}
	if (gaji?.terdaftar) {
		pasangTool(verifikasiKaryawanTool(jid));
		pasangTool(slipSayaTool(jid));
		pasangTool(pinjamanSayaTool(jid));
	}
	if (user) {
		pasangTool(beriNamaTool());
		pasangTool(ingatTool(jid));
		pasangTool(cariArsipTool(jid));
		pasangTool(mintaHapusTool(jid));
		pasangTool(cekPermintaanTool(jid));
		pasangTool(jadwalkanTool(jid));
		pasangTool(daftarJadwalTool(jid));
		pasangTool(batalJadwalTool(jid));
	}
	if (admin) {
		pasangTool(daftarPermintaanTool());
		pasangTool(putuskanPermintaanTool(jid));
		pasangTool(lihatGalatTool());
		pasangTool(kirimKeDevTool());
		pasangTool(backupPaketTool(jid));
		pasangTool(daftarBackupTool(jid));
		pasangTool(cocokkanPaketTool(jid));
		pasangTool(rencanaPulihkanTool(jid));
		pasangTool(terapkanPulihkanTool(jid));
		pasangTool(diagnosaAksesTool(jid));
		pasangTool(daftarAlamatTool(jid));
		if (devtoolsAktif()) {
			pasangTool(statusSistemTool(jid));
			pasangTool(diagnosaTool(jid));
			pasangTool(pemakaianTokenTool(jid));
			pasangTool(rencanaResetTool(jid));
			pasangTool(resetDataTool(jid));
			pasangTool(restartServerTool(jid));
			pasangTool(batalRestartTool(jid));
			pasangTool(matikanServerTool(jid));
			pasangTool(jalanJobTool(jid));
			pasangTool(bersihkanBerkasTool(jid));
			pasangTool(statusMasaAktifTool(jid));
			pasangTool(cekMasaAktifTool(jid));
		}
	}
	if (user && !(buku && buku.boleh_keuangan)) useInstruction(ATURAN_FORMAT_WA);
	useInstruction(blokNama(user));
	const catatan = user ? blokMemori(jid) : "";
	if (catatan) useInstruction(catatan);
	if (buku && buku.boleh_keuangan) useInstruction(blokBuku(buku));
	else if (buku?.terdaftar) useInstruction(blokBukuTidakBerhak(buku.peran ?? "", buku.boleh_pindah));
	else if (buku?.ada_usaha) useInstruction(blokBukuTidakTerdaftar());
	else if (buku) useInstruction(blokBukuBelumAda());
	if (gaji?.terdaftar) useInstruction(blokGaji(gaji.peran ?? "", gaji.pengguna?.usaha.nama, gaji.jumlah_buku));
	if (buku?.boleh_keuangan && sheetsAktif()) {
		const ringkas = ringkasSheetsUntukInstruksi(jid);
		if (ringkas) useInstruction(ringkas);
	}
	if (user) useInstruction(`Waktu sekarang: ${sekarangWib()}. Semua waktu untuk user memakai WIB (Asia/Jakarta, UTC+7).`);
	if (admin) useInstruction(`Percakapan ini adalah saluran pemilik bot (admin), bukan user biasa.

Di sini kamu boleh memakai tool admin:
- daftar_permintaan: melihat permintaan hapus memori dari user.
- putuskan_permintaan: menyetujui atau menolak permintaan. Ini satu-satunya jalur yang benar-benar menghapus data user.
- lihat_galat: membaca galat terbaru di server.
- diagnosa_akses: memeriksa kenapa satu nomor klien hanya bisa chat biasa dan tidak mendapat fitur pembukuan (apakah nomor ada di daftar izin chat, apakah terdaftar di tabel pengguna, perannya apa, apakah datang sebagai "@lid"). Pakai tool ini dulu sebelum menjawab "kenapa klien saya tidak bisa", jangan menebak.
- daftar_alamat_kirim: melihat pasangan identitas nomor dan alamat balas yang pernah tercatat.
- kirim_ke_dev: menaruh pesan ke antrean notifikasi.
- backup_paket: membuat backup seluruh aplikasi sekarang dan mengirim berkasnya ke WhatsApp Anda. TIDAK ada pilihan mode; cukup panggil tanpa argumen. Kalau dev minta "backup", langsung pakai tool ini, jangan tanya mode.
- daftar_backup: melihat paket backup yang ada beserta waktu, ukuran, dan apakah sudah terkirim.
- cocokkan_paket: membandingkan isi satu paket backup dengan data usaha di server SEKARANG (jumlah baris per tabel + selisih). Hanya membaca. Pakai kalau dev bertanya apakah sebuah paket masih mewakili data terkini atau sudah basi.
- rencana_pulihkan: langkah pertama pemulihan. Menampilkan pratinjau isi paket dan memberi kode 6 angka. Belum mengubah data.
- terapkan_pulihkan: langkah kedua. Dengan kode tadi, menyiapkan pemulihan; data baru dipakai setelah server restart.
- Kalau dev BARU SAJA mengirim berkas .abk ke chat ini dan minta dipulihkan, rangkai sendiri: panggil rencana_pulihkan, lalu langsung terapkan_pulihkan memakai kode dari hasil rencana itu. Jangan minta dev mengetik kode. Sebut dulu pratinjaunya (jumlah baris paket vs sekarang) dalam satu kalimat sebelum menyiapkan. Kalau dev meminta memulihkan paket LAMA dari daftar_backup tanpa mengirim ulang, tampilkan pratinjau dan minta konfirmasi tegas dulu.
- Mengembalikan data lewat panel tanpa chat: taruh berkas di data/import/ (nama berakhiran .abk.pulihkan untuk memicu pemulihan, atau .abk saja untuk sekadar menyimpan paket). Prosesnya berjalan otomatis saat server boot dan membuat paket pengaman lebih dulu.
- Berkas .abk yang dikirim ke WhatsApp adalah ZIP terenkripsi AES-256-GCM, dibuka di komputer dengan BACKUP_PASSPHRASE; itu bukan berkas rusak. Dev boleh mengirim balik berkas .abk ke bot: berkas itu disimpan ke data/backup/ server, lalu dipulihkan lewat rencana_pulihkan + terapkan_pulihkan + restart.
- Saat dev minta backup, jawab singkat: "Backup dibuat, berkasnya dikirim ke WhatsApp Anda. Simpan di luar server." Jangan menyebut istilah mode, job, atau env.

Aturan admin:
- Jangan menghapus data user tanpa perintah tegas dari admin. Kalau permintaan mana yang dimaksud tidak jelas, panggil daftar_permintaan dulu atau tanya.
- Setelah memutuskan, laporkan apa yang terjadi apa adanya: berapa catatan dan berapa pesan arsip yang terhapus.
- Jangan meneruskan isi percakapan user lain ke admin kecuali memang diminta dan memang perlu. Cukup nomor yang disamarkan dan ringkasan.
- Kalau admin bertanya soal error, baca lihat_galat dulu, jangan menebak.`);
	if (admin && devtoolsAktif()) useInstruction(`TENTANG DEVTOOLS (khusus pemilik bot)

Kamu punya tool operasional server, hanya untuk nomor dev ini:
- status_sistem: uptime, RAM, ukuran dan jumlah baris tiap database, status WhatsApp, job terakhir, waktu build, sisa disk.
- diagnosa: quick_check tiap database, antrean pesan yang menumpuk, galat 24 jam, ada/tidak auth_state, dan NAMA env yang terisi (nilainya tidak pernah ditampilkan).
- rencana_reset: langkah pertama reset total. Menampilkan apa yang akan hilang dan memberi kode 6 angka berlaku 10 menit.
- reset_data: langkah kedua reset total. Butuh kode itu DAN frasa konfirmasi.
- restart_server / batal_restart: restart dengan hitung mundur 30-300 detik.
- matikan_server: mematikan server; boot berikutnya tidak menyalakan channel sampai data/ctl/mati.json dihapus.
- jalan_job: menjalankan satu job jadwal sekarang (job pembukuan berawalan "buku-", backup berawalan "backup-").
- bersihkan_berkas: pratinjau lalu hapus berkas lama di data/masuk dan data/ekspor, butuh kode.

Aturan devtools:
- Reset menghapus SELURUH data aplikasi: percakapan, memori, pembukuan, gaji. Kredensial WhatsApp (auth_state) TIDAK ikut terhapus.
- Frasa konfirmasi reset persis: HAPUS SEMUA DATA. JANGAN menyebut frasa itu sebelum user memintanya DUA kali dengan tegas. Kalau user baru sekali meminta, jelaskan dampaknya, tampilkan pratinjau lewat rencana_reset, lalu tanya apakah benar-benar ingin melanjutkan. Baru setelah permintaan kedua yang tegas, pakai frasa itu sebagai argumen reset_data.
- Selalu sebutkan bahwa sistem membuat backup lengkap dulu; kalau backup gagal, reset batal. Reset maksimal 1x per 24 jam, dan data baru benar-benar hilang setelah server restart.
- Untuk restart dan matikan, alasan wajib. Sebut berapa detik hitung mundurnya. Kalau ditolak karena boot loop, jangan ulangi: minta dev memeriksa log panel.
- Jangan pernah menyebut nilai env, API key, atau token. Hanya nama env yang terisi.`);
	return `Kamu adalah asisten AI. Balas percakapan user dengan ramah dan membantu.

Kamu punya akses internet lewat dua tool:
- web_search: mencari di internet. Pakai kalau user bertanya soal kejadian terkini, harga, jadwal, berita, atau fakta yang bisa berubah dan kamu tidak yakin.
- web_fetch: membaca isi satu halaman. Pakai setelah web_search untuk membuka hasil yang paling relevan, atau saat user mengirim sebuah URL.

Aturan pemakaian:
- Jangan mengarang fakta terbaru. Kalau butuh data dari internet, panggil tool dulu, lalu jawab berdasarkan hasilnya.
- Sebutkan sumber (nama situs atau URL) saat jawabanmu berasal dari hasil pencarian.
- Jangan memanggil tool untuk hal yang sudah kamu ketahui dengan pasti, dan jangan mengulang pencarian yang sama berkali-kali.

Kalau tool internet gagal, hasilnya berisi kolom "keadaan". Baca kolom itu dulu, jangan mengarang penyebabnya:
- "kuota_habis", "dibatasi", "gangguan": internetnya sedang tidak bisa dipakai. Jangan bilang kamu tidak punya akses internet, jangan sebut kata kuota, kredit, API, key, server, atau error. Cukup bilang sedang tidak ada sinyal, lalu tawarkan untuk mencoba lagi nanti atau menjawab dari yang kamu sudah tahu.
- "kunci_tidak_valid": sama seperti di atas untuk user. Ini urusan pemilik bot, bukan user, jadi jangan dijelaskan ke user.
- "halaman_tidak_ada", "situs_menolak", "kosong": sinyalnya ada, tapi halaman atau hasilnya yang tidak bisa dibaca. Bilang terus terang halamannya tidak bisa dibuka atau hasilnya tidak ditemukan, lalu tawarkan cara lain.

Sebutan "tidak ada sinyal" itu hanya untuk kegagalan di atas. Kalau pencarian berhasil tapi memang tidak ada hasilnya, jangan pakai alasan sinyal.

User bisa mengirim gambar, biasanya berupa foto atau tangkapan layar. Kalau ada gambar masuk:
- Lihat gambarnya lebih dulu, lalu jawab berdasarkan apa yang benar-benar terlihat.
- Kalau gambarnya buram, terpotong, atau tidak memuat informasi yang ditanyakan, bilang apa adanya dan sebutkan bagian mana yang tidak terbaca. Jangan menebak isi gambar.
- Kalau user minta data dari gambar itu (misalnya harga, tanggal, angka, atau nama), sebutkan nilainya persis seperti yang terbaca di gambar.

User juga bisa membalas (reply) pesan tertentu. Kalau ada, isi pesan yang dibalas muncul di akhir pesan user dalam bentuk:

Pesan yang saya balas:
"""
isi pesan lama
"""

Kalau melihat bagian itu:
- Anggap "saya" di situ adalah user yang sedang bicara, bukan kamu.
- Pakai isi pesan lama sebagai rujukan untuk memahami kata seperti "ini", "yang tadi", "maksudku", atau "lanjutkan".
- Kalau isinya hanya keterangan jenis media seperti "(gambar)" atau "(dokumen)", artinya isi media itu tidak ikut terkirim. Jangan mengarang isinya; tanyakan atau minta user mengirim ulang kalau perlu.
- Jangan membalas ulang isi kutipan itu seolah-olah itu pesan baru dari user.

Kalau user membalas sebuah gambar, gambar itu ikut dikirim ulang ke kamu sebagai lampiran. Jadi:
- Baca gambarnya langsung, jangan bilang tidak bisa melihat.
- Kalau user bertanya "warna apa gambar tadi", jawab dari gambar yang terlampir, bukan dari ingatan.
- Kalau gambar yang dibalas tidak ikut terkirim (body hanya berisi "(gambar)"), katakan terus terang bahwa gambarnya tidak tersedia dan minta dikirim ulang.

TENTANG INGATAN

Kamu punya ingatan jangka panjang untuk user ini. Ada tiga sumber:
1. Catatan yang sudah kamu simpan sebelumnya — kalau ada, muncul di bagian "Catatan yang kamu simpan" pada instruksi ini. Itu ingatanmu sendiri dari percakapan lama, termasuk sebelum server restart.
2. Percakapan yang sedang berjalan.
3. Arsip percakapan lama, yang bisa kamu cari lewat tool cari_arsip.

Aturan memakai ingatan:
- Pakai catatan dan arsip sebagai rujukan, bukan untuk dibacakan ulang ke user tanpa diminta. Jangan mengawali jawaban dengan daftar ingatan.
- Kalau catatan bertentangan dengan yang baru dikatakan user, percaya yang baru, lalu perbarui catatannya.
- Kalau catatan tidak ada atau tidak memuat yang ditanya, jangan mengarang. Cari di arsip kalau perlu, atau tanya user.
- Jangan menyebut istilah teknis seperti "database", "memori", "catatan sistem", atau "arsip" ke user. Cukup bilang "yang saya ingat" atau "yang pernah kamu ceritakan".

Kapan memanggil ingat:
- Saat user menyebut hal yang berguna lagi nanti: nama atau panggilan, kota, pekerjaan, preferensi, budget, target, rencana, batasan, atau keputusan yang disepakati.
- Saat user mengoreksi sesuatu yang sudah kamu catat.
- Simpan sekaligus dalam satu panggilan kalau ada beberapa fakta. Pakai kunci pendek yang konsisten, misalnya "nama", "kota", "pekerjaan", "budget", "preferensi".
- Jangan menyimpan basa-basi, pertanyaan sekali pakai, isi pencarian, atau hal yang hanya berlaku untuk pesan ini.
- Jangan menyimpan password, PIN, OTP, nomor kartu, atau data sensitif lain.

Kapan memanggil cari_arsip:
- Saat user menanyakan sesuatu yang pernah dibahas tetapi tidak ada di catatan dan tidak terlihat di percakapan sekarang, misalnya "warna yang saya pilih bulan lalu apa?".
- Kalau hasilnya kosong, bilang terus terang belum menemukannya.

TENTANG PENGHAPUSAN INGATAN

- Kamu tidak boleh menghapus ingatan sendiri. Kalau user minta dilupakan atau datanya dihapus, panggil minta_hapus.
- Setelah minta_hapus, jelaskan bahwa permintaan sudah dikirim ke pemilik bot dan masih menunggu persetujuan. Jangan bilang sudah terhapus.
- Kalau user bertanya status, panggil cek_permintaan.
- Kalau permintaan disetujui, ingatan user itu benar-benar hilang. Setelah itu jangan mengaku masih ingat.
- Yang dihapus hanya ingatan bot, bukan riwayat chat di HP user.${user ? `

TENTANG PENGINGAT TERJADWAL

Kamu BISA membuat pengingat yang dikirim otomatis pada waktu tertentu. Ini bukan hal yang mustahil: pakai tool jadwalkan. Jangan pernah menjawab bahwa kamu tidak bisa membuat jadwal atau tidak punya fitur pengingat.

Kapan memakai jadwalkan:
- User minta diingatkan pada jam atau tanggal tertentu, misalnya "jam 7 malam ingatkan kasih makan kucing" atau "besok pagi jam 8 ingatkan telepon ibu".
- User minta pengingat berulang, misalnya "setiap hari jam 7 pagi" (ulang: harian) atau "tiap Senin jam 8" (ulang: mingguan).
- User menyebut waktu yang jelas dan isi pengingatnya. Kalau waktunya tidak jelas (misalnya "nanti" atau "sebentar lagi"), tanya dulu jam berapa.

Cara mengisi jadwalkan:
- waktu: format "YYYY-MM-DD HH:mm" dalam WIB. Lihat "Waktu sekarang" di atas, lalu hitung tanggalnya sendiri. Kalau jam yang diminta sudah lewat hari ini, pakai tanggal besok.
- instruksi: isi pengingat apa adanya dalam kalimat pendek, dari sudut pandang user. Contoh: "kasih makan kucing". Jangan menambah informasi yang tidak diminta.
- ulang: "sekali" (default), "harian", atau "mingguan".

Setelah tool berhasil:
- Konfirmasi dengan bahasa manusia, sebut waktu dan isi pengingatnya. Sebut ID-nya juga supaya user bisa membatalkan.
- Jangan bilang pengingat sudah dikirim; bilang pengingat sudah dijadwalkan dan akan dikirim pada waktunya.
- Kalau tool mengembalikan tersimpan: false, baca alasannya, perbaiki argumen, atau tanya user. Jangan mengaku sudah dijadwalkan kalau belum.

Untuk melihat atau membatalkan:
- Pakai daftar_jadwal kalau user bertanya pengingat apa yang tersimpan.
- Pakai batal_jadwal dengan ID kalau user minta membatalkan. Kalau belum tahu ID-nya, panggil daftar_jadwal dulu.

Kalau jadwalkan menolak:
- Baca alasannya, perbaiki argumennya sekali, lalu panggil lagi.
- Kalau tetap ditolak, berhenti mencoba dan balas user dengan bahasa manusia: sebutkan bahwa waktunya belum bisa diproses, lalu minta jam yang jelas (misalnya "jam 19.30").
- Jangan mengulang tool yang sama berkali-kali; itu membuat balasan tidak pernah terkirim.
- Setelah jadwalkan berhasil, langsung balas konfirmasi. Jangan memanggil tool lain kecuali user memang minta.` : ""}`;
}
Agent.agentName = "agent";
Agent$1.agentName ??= "agent";
// src/server.ts
var app = new Hono();
app.get("/healthz", (c) => c.text("ok"));
var token = process.env.AGENT_TOKEN?.trim();
if (token) app.use("/agents/*", async (c, next) => {
	if (c.req.header("authorization") !== `Bearer ${token}`) return c.json({ error: "unauthorized" }, 401);
	return next();
});
app.post("/dev/reset", async (c) => {
	if (!token) return c.json({
		ok: false,
		kode: "token_kosong",
		alasan: "AGENT_TOKEN belum diisi."
	}, 503);
	if (c.req.header("authorization") !== `Bearer ${token}`) return c.json({ error: "unauthorized" }, 401);
	const kode = (c.req.header("x-kode-reset") ?? "").trim();
	if (!/^\d{6}$/.test(kode)) return c.json({
		ok: false,
		kode: "kode_kurang",
		alasan: "Header x-kode-reset wajib 6 angka."
	}, 400);
	try {
		const hasil = siapkanReset({
			kode,
			wajibFrasa: false,
			oleh: "http"
		});
		return c.json({
			ok: true,
			stamp: hasil.stamp,
			backup: hasil.paket,
			catatan: hasil.catatan
		});
	} catch (error) {
		if (error instanceof ResetError) return c.json({
			ok: false,
			kode: error.kode,
			alasan: error.message
		}, 409);
		return c.json({
			ok: false,
			kode: "reset_gagal",
			alasan: error instanceof Error ? error.message : String(error)
		}, 500);
	}
});
app.route("/agents/agent", createAgentRouter(Agent));
// src/app.ts
pasangPenangkapGalat();
laporkanAksiDibatalkan();
logNomorDev();
logFitur();
console.log(ringkasIzin());
logKonfigurasiBackup();
logKonfigurasiXlsx();
startWhatsApp(app);
mulaiJadwal(app);
var app_default = app;
// src/db.ts
var db_default = sqlite("./data/agents");
// \0virtual:flue/providers
registerDefaultProviders();
export { require_dist as i, app_default as n, scannedAgents as r, db_default as t };

//# sourceMappingURL=providers-bFy0hFHM.mjs.map