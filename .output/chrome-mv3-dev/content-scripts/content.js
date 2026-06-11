var content = (function() {
	//#region node_modules/wxt/dist/utils/define-content-script.mjs
	function defineContentScript(definition) {
		return definition;
	}
	//#endregion
	//#region src/lib/utils/constants.ts
	/** All known Dataverse regional domain suffixes */
	var DATAVERSE_DOMAINS = [
		"crm.dynamics.com",
		"crm2.dynamics.com",
		"crm3.dynamics.com",
		"crm4.dynamics.com",
		"crm5.dynamics.com",
		"crm6.dynamics.com",
		"crm7.dynamics.com",
		"crm8.dynamics.com",
		"crm9.dynamics.com",
		"crm11.dynamics.com",
		"crm12.dynamics.com",
		"crm14.dynamics.com",
		"crm15.dynamics.com",
		"crm16.dynamics.com",
		"crm17.dynamics.com",
		"crm19.dynamics.com",
		"crm20.dynamics.com",
		"crm21.dynamics.com",
		"dynamics.us",
		"dynamics.cn",
		"microsoftdynamics.de"
	];
	/** Power Pages domain suffixes */
	var POWER_PAGES_DOMAINS = ["powerappsportals.com", "microsoftcrmportals.com"];
	[
		"LogicalName",
		"SchemaName",
		"LogicalCollectionName",
		"DisplayName",
		"PrimaryIdAttribute",
		"PrimaryNameAttribute",
		"IsCustomEntity",
		"IsActivity",
		"IsIntersect"
	].join(",");
	[
		"LogicalName",
		"SchemaName",
		"AttributeType",
		"DisplayName",
		"RequiredLevel",
		"IsValidForCreate",
		"IsValidForUpdate",
		"IsValidForRead",
		"MaxLength",
		"MinValue",
		"MaxValue",
		"Precision",
		"Format",
		"FormatName",
		"ImeMode",
		"Description"
	].join(",");
	[
		"SchemaName",
		"ReferencingAttribute",
		"ReferencedEntity",
		"ReferencedEntityNavigationPropertyName",
		"ReferencingEntityNavigationPropertyName"
	].join(",");
	//#endregion
	//#region src/lib/utils/surface-detection.ts
	/**
	* Detect which surface the current page belongs to.
	* Runs in the content script context (has DOM access).
	*/
	function detectSurface() {
		const hostname = window.location.hostname.toLowerCase();
		const result = {
			surface: "unknown",
			environmentUrl: null,
			environmentName: null,
			userId: null,
			portalUrl: null
		};
		if (isModelDrivenApp()) {
			result.surface = "model-driven";
			result.environmentUrl = extractMdaEnvironmentUrl();
			result.environmentName = extractMdaEnvironmentName();
			result.userId = extractMdaUserId();
			return result;
		}
		if (isPowerPagesPortal(hostname)) {
			result.surface = "power-pages";
			result.portalUrl = window.location.origin;
			result.environmentUrl = extractPortalEnvironmentUrl();
			return result;
		}
		return result;
	}
	/**
	* Check if the current page is a Model-Driven App by probing for Xrm global.
	*/
	function isModelDrivenApp() {
		try {
			return typeof window.Xrm !== "undefined" && window.Xrm !== null;
		} catch {
			return false;
		}
	}
	/**
	* Check if the hostname matches a known Power Pages domain,
	* or if the page has the CSRF token input (custom domain support).
	*/
	function isPowerPagesPortal(hostname) {
		for (const domain of POWER_PAGES_DOMAINS) if (hostname.endsWith(domain)) return true;
		if (document.querySelector("input[name=\"__RequestVerificationToken\"]")) return true;
		return false;
	}
	/**
	* Extract environment URL from MDA's Xrm context.
	*/
	function extractMdaEnvironmentUrl() {
		try {
			const clientUrl = window.Xrm?.Utility?.getGlobalContext?.()?.getClientUrl?.();
			if (clientUrl) return clientUrl;
			const hostname = window.location.hostname;
			for (const domain of DATAVERSE_DOMAINS) if (hostname.endsWith(domain)) return `https://${hostname}`;
			return null;
		} catch {
			return null;
		}
	}
	/**
	* Extract org name from MDA context.
	*/
	function extractMdaEnvironmentName() {
		try {
			const orgName = window.Xrm?.Utility?.getGlobalContext?.()?.getOrgUniqueName?.();
			if (orgName) return orgName;
			return window.location.hostname.split(".")[0] || null;
		} catch {
			return null;
		}
	}
	/**
	* Extract user ID from MDA context.
	*/
	function extractMdaUserId() {
		try {
			const userId = window.Xrm?.Utility?.getGlobalContext?.()?.userSettings?.userId;
			return userId ? userId.replace(/[{}]/g, "") : null;
		} catch {
			return null;
		}
	}
	/**
	* Attempt to extract the Dataverse environment URL from a Power Pages page.
	* This is used for cross-tab metadata loading.
	*/
	function extractPortalEnvironmentUrl() {
		try {
			const metaTags = document.querySelectorAll("meta");
			for (const meta of metaTags) {
				const content = meta.getAttribute("content") || "";
				for (const domain of DATAVERSE_DOMAINS) if (content.includes(domain)) {
					const match = content.match(new RegExp(`https?://[^"'\\s]*${domain.replace(".", "\\.")}`, "i"));
					if (match) return match[0];
				}
			}
			const scripts = document.querySelectorAll("script:not([src])");
			for (const script of scripts) {
				const text = script.textContent || "";
				for (const domain of DATAVERSE_DOMAINS) {
					const match = text.match(new RegExp(`https?://[\\w.-]*\\.${domain.replace(".", "\\.")}`, "i"));
					if (match) return match[0];
				}
			}
			return null;
		} catch {
			return null;
		}
	}
	//#endregion
	//#region src/lib/utils/csrf.ts
	var cachedToken = null;
	var extractedAt = 0;
	/**
	* Extract the CSRF token from the page.
	* Tries shell.getTokenDeferred() first, then falls back to DOM input.
	*/
	async function extractCsrfToken() {
		try {
			if (typeof window.shell?.getTokenDeferred === "function") {
				const token = await new Promise((resolve, reject) => {
					window.shell.getTokenDeferred().done(resolve).fail(reject);
				});
				if (token) {
					cachedToken = token;
					extractedAt = Date.now();
					return token;
				}
			}
		} catch {}
		const input = document.querySelector("input[name=\"__RequestVerificationToken\"]");
		if (input?.value) {
			cachedToken = input.value;
			extractedAt = Date.now();
			return input.value;
		}
		return null;
	}
	/**
	* Get the current CSRF token status.
	*/
	function getCsrfStatus() {
		if (!cachedToken) return null;
		const ageMinutes = (Date.now() - extractedAt) / (1e3 * 60);
		return {
			token: cachedToken,
			extractedAt,
			isLikelyExpired: ageMinutes > 20
		};
	}
	//#endregion
	//#region src/entrypoints/content.ts
	var content_default = defineContentScript({
		matches: [
			"*://*.powerappsportals.com/*",
			"*://*.microsoftcrmportals.com/*",
			"*://*.crm.dynamics.com/*",
			"*://*.crm2.dynamics.com/*",
			"*://*.crm3.dynamics.com/*",
			"*://*.crm4.dynamics.com/*",
			"*://*.crm5.dynamics.com/*",
			"*://*.crm6.dynamics.com/*",
			"*://*.crm7.dynamics.com/*",
			"*://*.crm8.dynamics.com/*",
			"*://*.crm9.dynamics.com/*",
			"*://*.crm11.dynamics.com/*",
			"*://*.crm12.dynamics.com/*",
			"*://*.crm14.dynamics.com/*",
			"*://*.crm15.dynamics.com/*",
			"*://*.crm16.dynamics.com/*",
			"*://*.crm17.dynamics.com/*",
			"*://*.crm19.dynamics.com/*",
			"*://*.crm20.dynamics.com/*",
			"*://*.crm21.dynamics.com/*",
			"*://*.dynamics.us/*"
		],
		runAt: "document_idle",
		async main() {
			const surfaceInfo = detectSurface();
			try {
				chrome.runtime.sendMessage({
					type: "SURFACE_DETECTED",
					payload: surfaceInfo
				});
			} catch {}
			if (surfaceInfo.surface === "power-pages") {
				if (await extractCsrfToken()) {
					const status = getCsrfStatus();
					if (status) try {
						chrome.runtime.sendMessage({
							type: "CSRF_TOKEN",
							payload: status
						});
					} catch {}
				}
			}
			chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
				if (message.type === "GET_SURFACE_INFO") {
					sendResponse({
						success: true,
						data: detectSurface()
					});
					return true;
				}
				if (message.type === "GET_CSRF_TOKEN") {
					extractCsrfToken().then((token) => {
						const status = getCsrfStatus();
						sendResponse({
							success: !!token,
							data: status
						});
					});
					return true;
				}
				return false;
			});
		}
	});
	//#endregion
	//#region node_modules/wxt/dist/utils/internal/logger.mjs
	function print$1(method, ...args) {
		if (typeof args[0] === "string") method(`[wxt] ${args.shift()}`, ...args);
		else method("[wxt]", ...args);
	}
	/** Wrapper around `console` with a "[wxt]" prefix */
	var logger$1 = {
		debug: (...args) => print$1(console.debug, ...args),
		log: (...args) => print$1(console.log, ...args),
		warn: (...args) => print$1(console.warn, ...args),
		error: (...args) => print$1(console.error, ...args)
	};
	//#endregion
	//#region node_modules/wxt/dist/browser.mjs
	/**
	* Contains the `browser` export which you should use to access the extension
	* APIs in your project:
	*
	* ```ts
	* import { browser } from 'wxt/browser';
	*
	* browser.runtime.onInstalled.addListener(() => {
	*   // ...
	* });
	* ```
	*
	* @module wxt/browser
	*/
	var browser = globalThis.browser?.runtime?.id ? globalThis.browser : globalThis.chrome;
	//#endregion
	//#region node_modules/wxt/dist/utils/internal/custom-events.mjs
	var WxtLocationChangeEvent = class WxtLocationChangeEvent extends Event {
		static EVENT_NAME = getUniqueEventName("wxt:locationchange");
		constructor(newUrl, oldUrl) {
			super(WxtLocationChangeEvent.EVENT_NAME, {});
			this.newUrl = newUrl;
			this.oldUrl = oldUrl;
		}
	};
	/**
	* Returns an event name unique to the extension and content script that's
	* running.
	*/
	function getUniqueEventName(eventName) {
		return `${browser?.runtime?.id}:content:${eventName}`;
	}
	//#endregion
	//#region node_modules/wxt/dist/utils/internal/location-watcher.mjs
	var supportsNavigationApi = typeof globalThis.navigation?.addEventListener === "function";
	/**
	* Create a util that watches for URL changes, dispatching the custom event when
	* detected. Stops watching when content script is invalidated. Uses Navigation
	* API when available, otherwise falls back to polling.
	*/
	function createLocationWatcher(ctx) {
		let lastUrl;
		let watching = false;
		return { run() {
			if (watching) return;
			watching = true;
			lastUrl = new URL(location.href);
			if (supportsNavigationApi) globalThis.navigation.addEventListener("navigate", (event) => {
				const newUrl = new URL(event.destination.url);
				if (newUrl.href === lastUrl.href) return;
				window.dispatchEvent(new WxtLocationChangeEvent(newUrl, lastUrl));
				lastUrl = newUrl;
			}, { signal: ctx.signal });
			else ctx.setInterval(() => {
				const newUrl = new URL(location.href);
				if (newUrl.href !== lastUrl.href) {
					window.dispatchEvent(new WxtLocationChangeEvent(newUrl, lastUrl));
					lastUrl = newUrl;
				}
			}, 1e3);
		} };
	}
	//#endregion
	//#region node_modules/wxt/dist/utils/content-script-context.mjs
	/**
	* Implements
	* [`AbortController`](https://developer.mozilla.org/en-US/docs/Web/API/AbortController).
	* Used to detect and stop content script code when the script is invalidated.
	*
	* It also provides several utilities like `ctx.setTimeout` and
	* `ctx.setInterval` that should be used in content scripts instead of
	* `window.setTimeout` or `window.setInterval`.
	*
	* To create context for testing, you can use the class's constructor:
	*
	* ```ts
	* import { ContentScriptContext } from 'wxt/utils/content-scripts-context';
	*
	* test('storage listener should be removed when context is invalidated', () => {
	*   const ctx = new ContentScriptContext('test');
	*   const item = storage.defineItem('local:count', { defaultValue: 0 });
	*   const watcher = vi.fn();
	*
	*   const unwatch = item.watch(watcher);
	*   ctx.onInvalidated(unwatch); // Listen for invalidate here
	*
	*   await item.setValue(1);
	*   expect(watcher).toBeCalledTimes(1);
	*   expect(watcher).toBeCalledWith(1, 0);
	*
	*   ctx.notifyInvalidated(); // Use this function to invalidate the context
	*   await item.setValue(2);
	*   expect(watcher).toBeCalledTimes(1);
	* });
	* ```
	*/
	var ContentScriptContext = class ContentScriptContext {
		static SCRIPT_STARTED_MESSAGE_TYPE = getUniqueEventName("wxt:content-script-started");
		id;
		abortController;
		locationWatcher = createLocationWatcher(this);
		constructor(contentScriptName, options) {
			this.contentScriptName = contentScriptName;
			this.options = options;
			this.id = Math.random().toString(36).slice(2);
			this.abortController = new AbortController();
			this.stopOldScripts();
			this.listenForNewerScripts();
		}
		get signal() {
			return this.abortController.signal;
		}
		abort(reason) {
			return this.abortController.abort(reason);
		}
		get isInvalid() {
			if (browser.runtime?.id == null) this.notifyInvalidated();
			return this.signal.aborted;
		}
		get isValid() {
			return !this.isInvalid;
		}
		/**
		* Add a listener that is called when the content script's context is
		* invalidated.
		*
		* @example
		*   browser.runtime.onMessage.addListener(cb);
		*   const removeInvalidatedListener = ctx.onInvalidated(() => {
		*     browser.runtime.onMessage.removeListener(cb);
		*   });
		*   // ...
		*   removeInvalidatedListener();
		*
		* @returns A function to remove the listener.
		*/
		onInvalidated(cb) {
			this.signal.addEventListener("abort", cb);
			return () => this.signal.removeEventListener("abort", cb);
		}
		/**
		* Return a promise that never resolves. Useful if you have an async function
		* that shouldn't run after the context is expired.
		*
		* @example
		*   const getValueFromStorage = async () => {
		*     if (ctx.isInvalid) return ctx.block();
		*
		*     // ...
		*   };
		*/
		block() {
			return new Promise(() => {});
		}
		/**
		* Wrapper around `window.setInterval` that automatically clears the interval
		* when invalidated.
		*
		* Intervals can be cleared by calling the normal `clearInterval` function.
		*/
		setInterval(handler, timeout) {
			const id = setInterval(() => {
				if (this.isValid) handler();
			}, timeout);
			this.onInvalidated(() => clearInterval(id));
			return id;
		}
		/**
		* Wrapper around `window.setTimeout` that automatically clears the interval
		* when invalidated.
		*
		* Timeouts can be cleared by calling the normal `setTimeout` function.
		*/
		setTimeout(handler, timeout) {
			const id = setTimeout(() => {
				if (this.isValid) handler();
			}, timeout);
			this.onInvalidated(() => clearTimeout(id));
			return id;
		}
		/**
		* Wrapper around `window.requestAnimationFrame` that automatically cancels
		* the request when invalidated.
		*
		* Callbacks can be canceled by calling the normal `cancelAnimationFrame`
		* function.
		*/
		requestAnimationFrame(callback) {
			const id = requestAnimationFrame((...args) => {
				if (this.isValid) callback(...args);
			});
			this.onInvalidated(() => cancelAnimationFrame(id));
			return id;
		}
		/**
		* Wrapper around `window.requestIdleCallback` that automatically cancels the
		* request when invalidated.
		*
		* Callbacks can be canceled by calling the normal `cancelIdleCallback`
		* function.
		*/
		requestIdleCallback(callback, options) {
			const id = requestIdleCallback((...args) => {
				if (!this.signal.aborted) callback(...args);
			}, options);
			this.onInvalidated(() => cancelIdleCallback(id));
			return id;
		}
		addEventListener(target, type, handler, options) {
			if (type === "wxt:locationchange") {
				if (this.isValid) this.locationWatcher.run();
			}
			target.addEventListener?.(type.startsWith("wxt:") ? getUniqueEventName(type) : type, handler, {
				...options,
				signal: this.signal
			});
		}
		/**
		* @internal
		* Abort the abort controller and execute all `onInvalidated` listeners.
		*/
		notifyInvalidated() {
			this.abort("Content script context invalidated");
			logger$1.debug(`Content script "${this.contentScriptName}" context invalidated`);
		}
		stopOldScripts() {
			document.dispatchEvent(new CustomEvent(ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE, { detail: {
				contentScriptName: this.contentScriptName,
				messageId: this.id
			} }));
			if (!this.options?.noScriptStartedPostMessage) window.postMessage({
				type: ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE,
				contentScriptName: this.contentScriptName,
				messageId: this.id
			}, "*");
		}
		verifyScriptStartedEvent(event) {
			const isSameContentScript = event.detail?.contentScriptName === this.contentScriptName;
			const isFromSelf = event.detail?.messageId === this.id;
			return isSameContentScript && !isFromSelf;
		}
		listenForNewerScripts() {
			const cb = (event) => {
				if (!(event instanceof CustomEvent) || !this.verifyScriptStartedEvent(event)) return;
				this.notifyInvalidated();
			};
			document.addEventListener(ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE, cb);
			this.onInvalidated(() => document.removeEventListener(ContentScriptContext.SCRIPT_STARTED_MESSAGE_TYPE, cb));
		}
	};
	//#endregion
	//#region \0virtual:wxt-content-script-isolated-world-entrypoint?D:/Personal/Timepass/Extension/src/entrypoints/content.ts
	function print(method, ...args) {
		if (typeof args[0] === "string") method(`[wxt] ${args.shift()}`, ...args);
		else method("[wxt]", ...args);
	}
	/** Wrapper around `console` with a "[wxt]" prefix */
	var logger = {
		debug: (...args) => print(console.debug, ...args),
		log: (...args) => print(console.log, ...args),
		warn: (...args) => print(console.warn, ...args),
		error: (...args) => print(console.error, ...args)
	};
	//#endregion
	return (async () => {
		try {
			const { main, ...options } = content_default;
			return await main(new ContentScriptContext("content", options));
		} catch (err) {
			logger.error(`The content script "content" crashed on startup!`, err);
			throw err;
		}
	})();
})();

content;
//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiY29udGVudC5qcyIsIm5hbWVzIjpbInByaW50IiwibG9nZ2VyIiwiYnJvd3NlciJdLCJzb3VyY2VzIjpbIi4uLy4uLy4uL25vZGVfbW9kdWxlcy93eHQvZGlzdC91dGlscy9kZWZpbmUtY29udGVudC1zY3JpcHQubWpzIiwiLi4vLi4vLi4vc3JjL2xpYi91dGlscy9jb25zdGFudHMudHMiLCIuLi8uLi8uLi9zcmMvbGliL3V0aWxzL3N1cmZhY2UtZGV0ZWN0aW9uLnRzIiwiLi4vLi4vLi4vc3JjL2xpYi91dGlscy9jc3JmLnRzIiwiLi4vLi4vLi4vc3JjL2VudHJ5cG9pbnRzL2NvbnRlbnQudHMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvd3h0L2Rpc3QvdXRpbHMvaW50ZXJuYWwvbG9nZ2VyLm1qcyIsIi4uLy4uLy4uL25vZGVfbW9kdWxlcy9Ad3h0LWRldi9icm93c2VyL3NyYy9pbmRleC5tanMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvd3h0L2Rpc3QvYnJvd3Nlci5tanMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvd3h0L2Rpc3QvdXRpbHMvaW50ZXJuYWwvY3VzdG9tLWV2ZW50cy5tanMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvd3h0L2Rpc3QvdXRpbHMvaW50ZXJuYWwvbG9jYXRpb24td2F0Y2hlci5tanMiLCIuLi8uLi8uLi9ub2RlX21vZHVsZXMvd3h0L2Rpc3QvdXRpbHMvY29udGVudC1zY3JpcHQtY29udGV4dC5tanMiXSwic291cmNlc0NvbnRlbnQiOlsiLy8jcmVnaW9uIHNyYy91dGlscy9kZWZpbmUtY29udGVudC1zY3JpcHQudHNcbmZ1bmN0aW9uIGRlZmluZUNvbnRlbnRTY3JpcHQoZGVmaW5pdGlvbikge1xuXHRyZXR1cm4gZGVmaW5pdGlvbjtcbn1cbi8vI2VuZHJlZ2lvblxuZXhwb3J0IHsgZGVmaW5lQ29udGVudFNjcmlwdCB9O1xuIiwiLy8g4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQXG4vLyBDb25zdGFudHMg4oCUIFJlZ2lvbmFsIGRvbWFpbnMsIEFQSSBwYXRocywgZGVmYXVsdHNcbi8vIOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkFxuXG4vKiogQWxsIGtub3duIERhdGF2ZXJzZSByZWdpb25hbCBkb21haW4gc3VmZml4ZXMgKi9cbmV4cG9ydCBjb25zdCBEQVRBVkVSU0VfRE9NQUlOUyA9IFtcbiAgJ2NybS5keW5hbWljcy5jb20nLCAgICAgLy8gTkFNXG4gICdjcm0yLmR5bmFtaWNzLmNvbScsICAgIC8vIFNBTVxuICAnY3JtMy5keW5hbWljcy5jb20nLCAgICAvLyBDQU5cbiAgJ2NybTQuZHluYW1pY3MuY29tJywgICAgLy8gRVVSXG4gICdjcm01LmR5bmFtaWNzLmNvbScsICAgIC8vIEFQSlxuICAnY3JtNi5keW5hbWljcy5jb20nLCAgICAvLyBPQ0VcbiAgJ2NybTcuZHluYW1pY3MuY29tJywgICAgLy8gSlBOXG4gICdjcm04LmR5bmFtaWNzLmNvbScsICAgIC8vIElORFxuICAnY3JtOS5keW5hbWljcy5jb20nLCAgICAvLyBHQ0NcbiAgJ2NybTExLmR5bmFtaWNzLmNvbScsICAgLy8gR0JSXG4gICdjcm0xMi5keW5hbWljcy5jb20nLCAgIC8vIEZSQVxuICAnY3JtMTQuZHluYW1pY3MuY29tJywgICAvLyBaQUZcbiAgJ2NybTE1LmR5bmFtaWNzLmNvbScsICAgLy8gVUFFXG4gICdjcm0xNi5keW5hbWljcy5jb20nLCAgIC8vIEdFUlxuICAnY3JtMTcuZHluYW1pY3MuY29tJywgICAvLyBDSEVcbiAgJ2NybTE5LmR5bmFtaWNzLmNvbScsICAgLy8gTk9SXG4gICdjcm0yMC5keW5hbWljcy5jb20nLCAgIC8vIFNHUFxuICAnY3JtMjEuZHluYW1pY3MuY29tJywgICAvLyBLT1JcbiAgJ2R5bmFtaWNzLnVzJywgICAgICAgICAgLy8gR0NDIEhpZ2hcbiAgJ2R5bmFtaWNzLmNuJywgICAgICAgICAgLy8gQ2hpbmFcbiAgJ21pY3Jvc29mdGR5bmFtaWNzLmRlJywgLy8gR2VybWFueSAobGVnYWN5KVxuXSBhcyBjb25zdDtcblxuLyoqIFBvd2VyIFBhZ2VzIGRvbWFpbiBzdWZmaXhlcyAqL1xuZXhwb3J0IGNvbnN0IFBPV0VSX1BBR0VTX0RPTUFJTlMgPSBbXG4gICdwb3dlcmFwcHNwb3J0YWxzLmNvbScsXG4gICdtaWNyb3NvZnRjcm1wb3J0YWxzLmNvbScsXG5dIGFzIGNvbnN0O1xuXG4vKiogRGF0YXZlcnNlIFdlYiBBUEkgYmFzZSBwYXRoICovXG5leHBvcnQgY29uc3QgREFUQVZFUlNFX0FQSV9QQVRIID0gJy9hcGkvZGF0YS92OS4yJztcblxuLyoqIFBvd2VyIFBhZ2VzIFdlYiBBUEkgYmFzZSBwYXRoICovXG5leHBvcnQgY29uc3QgUE9XRVJfUEFHRVNfQVBJX1BBVEggPSAnL19hcGknO1xuXG4vKiogTWV0YWRhdGEgY2FjaGUgVFRMIGluIG1pbGxpc2Vjb25kcyAoMjQgaG91cnMpICovXG5leHBvcnQgY29uc3QgTUVUQURBVEFfQ0FDSEVfVFRMID0gMjQgKiA2MCAqIDYwICogMTAwMDtcblxuLyoqIENTUkYgdG9rZW4gbGlrZWx5LWV4cGlyZWQgdGhyZXNob2xkIGluIG1pbnV0ZXMgKi9cbmV4cG9ydCBjb25zdCBDU1JGX0VYUElSWV9USFJFU0hPTERfTUlOVVRFUyA9IDIwO1xuXG4vKiogTWF4aW11bSBudW1iZXIgb2YgcmVxdWVzdCBoaXN0b3J5IGVudHJpZXMgdG8ga2VlcCAqL1xuZXhwb3J0IGNvbnN0IE1BWF9ISVNUT1JZX0VOVFJJRVMgPSAyMDA7XG5cbi8qKiBPRGF0YSBoZWFkZXJzIGZvciBEYXRhdmVyc2UgKi9cbmV4cG9ydCBjb25zdCBPREFUQV9IRUFERVJTID0ge1xuICAnQWNjZXB0JzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb247IGNoYXJzZXQ9dXRmLTgnLFxuICAnT0RhdGEtVmVyc2lvbic6ICc0LjAnLFxuICAnT0RhdGEtTWF4VmVyc2lvbic6ICc0LjAnLFxuICAnUHJlZmVyJzogJ29kYXRhLmluY2x1ZGUtYW5ub3RhdGlvbnM9XCIqXCInLFxufSBhcyBjb25zdDtcblxuLyoqIFBvd2VyIFBhZ2VzIHNwZWNpZmljIGhlYWRlcnMgKi9cbmV4cG9ydCBjb25zdCBQUF9IRUFERVJTID0ge1xuICAnQWNjZXB0JzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLFxuICAnT0RhdGEtVmVyc2lvbic6ICc0LjAnLFxuICAnT0RhdGEtTWF4VmVyc2lvbic6ICc0LjAnLFxufSBhcyBjb25zdDtcblxuLyoqIFRhYmxlIG1ldGFkYXRhIGZpZWxkcyB0byBzZWxlY3QgKi9cbmV4cG9ydCBjb25zdCBUQUJMRV9MSVNUX1NFTEVDVCA9IFtcbiAgJ0xvZ2ljYWxOYW1lJyxcbiAgJ1NjaGVtYU5hbWUnLFxuICAnTG9naWNhbENvbGxlY3Rpb25OYW1lJyxcbiAgJ0Rpc3BsYXlOYW1lJyxcbiAgJ1ByaW1hcnlJZEF0dHJpYnV0ZScsXG4gICdQcmltYXJ5TmFtZUF0dHJpYnV0ZScsXG4gICdJc0N1c3RvbUVudGl0eScsXG4gICdJc0FjdGl2aXR5JyxcbiAgJ0lzSW50ZXJzZWN0Jyxcbl0uam9pbignLCcpO1xuXG4vKiogQXR0cmlidXRlIG1ldGFkYXRhIGZpZWxkcyB0byBzZWxlY3QgKi9cbmV4cG9ydCBjb25zdCBBVFRSSUJVVEVfU0VMRUNUID0gW1xuICAnTG9naWNhbE5hbWUnLFxuICAnU2NoZW1hTmFtZScsXG4gICdBdHRyaWJ1dGVUeXBlJyxcbiAgJ0Rpc3BsYXlOYW1lJyxcbiAgJ1JlcXVpcmVkTGV2ZWwnLFxuICAnSXNWYWxpZEZvckNyZWF0ZScsXG4gICdJc1ZhbGlkRm9yVXBkYXRlJyxcbiAgJ0lzVmFsaWRGb3JSZWFkJyxcbiAgJ01heExlbmd0aCcsXG4gICdNaW5WYWx1ZScsXG4gICdNYXhWYWx1ZScsXG4gICdQcmVjaXNpb24nLFxuICAnRm9ybWF0JyxcbiAgJ0Zvcm1hdE5hbWUnLFxuICAnSW1lTW9kZScsXG4gICdEZXNjcmlwdGlvbicsXG5dLmpvaW4oJywnKTtcblxuLyoqIFJlbGF0aW9uc2hpcCBmaWVsZHMgdG8gc2VsZWN0ICovXG5leHBvcnQgY29uc3QgUkVMQVRJT05TSElQX1NFTEVDVCA9IFtcbiAgJ1NjaGVtYU5hbWUnLFxuICAnUmVmZXJlbmNpbmdBdHRyaWJ1dGUnLFxuICAnUmVmZXJlbmNlZEVudGl0eScsXG4gICdSZWZlcmVuY2VkRW50aXR5TmF2aWdhdGlvblByb3BlcnR5TmFtZScsXG4gICdSZWZlcmVuY2luZ0VudGl0eU5hdmlnYXRpb25Qcm9wZXJ0eU5hbWUnLFxuXS5qb2luKCcsJyk7XG4iLCIvLyDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZBcbi8vIFN1cmZhY2UgRGV0ZWN0aW9uIOKAlCBJZGVudGlmaWVzIFBvd2VyIFBhZ2VzIHZzIE1vZGVsLURyaXZlbiBBcHBzXG4vLyDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZBcblxuaW1wb3J0IHR5cGUgeyBTdXJmYWNlVHlwZSwgU3VyZmFjZUluZm8gfSBmcm9tICcuLi9hcGkvdHlwZXMnO1xuaW1wb3J0IHsgREFUQVZFUlNFX0RPTUFJTlMsIFBPV0VSX1BBR0VTX0RPTUFJTlMgfSBmcm9tICcuL2NvbnN0YW50cyc7XG5cbi8qKlxuICogRGV0ZWN0IHdoaWNoIHN1cmZhY2UgdGhlIGN1cnJlbnQgcGFnZSBiZWxvbmdzIHRvLlxuICogUnVucyBpbiB0aGUgY29udGVudCBzY3JpcHQgY29udGV4dCAoaGFzIERPTSBhY2Nlc3MpLlxuICovXG5leHBvcnQgZnVuY3Rpb24gZGV0ZWN0U3VyZmFjZSgpOiBTdXJmYWNlSW5mbyB7XG4gIGNvbnN0IGhvc3RuYW1lID0gd2luZG93LmxvY2F0aW9uLmhvc3RuYW1lLnRvTG93ZXJDYXNlKCk7XG4gIGNvbnN0IHJlc3VsdDogU3VyZmFjZUluZm8gPSB7XG4gICAgc3VyZmFjZTogJ3Vua25vd24nLFxuICAgIGVudmlyb25tZW50VXJsOiBudWxsLFxuICAgIGVudmlyb25tZW50TmFtZTogbnVsbCxcbiAgICB1c2VySWQ6IG51bGwsXG4gICAgcG9ydGFsVXJsOiBudWxsLFxuICB9O1xuXG4gIC8vIENoZWNrIGZvciBNb2RlbC1Ecml2ZW4gQXBwIGZpcnN0IChYcm0gZ2xvYmFsKVxuICBpZiAoaXNNb2RlbERyaXZlbkFwcCgpKSB7XG4gICAgcmVzdWx0LnN1cmZhY2UgPSAnbW9kZWwtZHJpdmVuJztcbiAgICByZXN1bHQuZW52aXJvbm1lbnRVcmwgPSBleHRyYWN0TWRhRW52aXJvbm1lbnRVcmwoKTtcbiAgICByZXN1bHQuZW52aXJvbm1lbnROYW1lID0gZXh0cmFjdE1kYUVudmlyb25tZW50TmFtZSgpO1xuICAgIHJlc3VsdC51c2VySWQgPSBleHRyYWN0TWRhVXNlcklkKCk7XG4gICAgcmV0dXJuIHJlc3VsdDtcbiAgfVxuXG4gIC8vIENoZWNrIGZvciBQb3dlciBQYWdlc1xuICBpZiAoaXNQb3dlclBhZ2VzUG9ydGFsKGhvc3RuYW1lKSkge1xuICAgIHJlc3VsdC5zdXJmYWNlID0gJ3Bvd2VyLXBhZ2VzJztcbiAgICByZXN1bHQucG9ydGFsVXJsID0gd2luZG93LmxvY2F0aW9uLm9yaWdpbjtcbiAgICByZXN1bHQuZW52aXJvbm1lbnRVcmwgPSBleHRyYWN0UG9ydGFsRW52aXJvbm1lbnRVcmwoKTtcbiAgICByZXR1cm4gcmVzdWx0O1xuICB9XG5cbiAgcmV0dXJuIHJlc3VsdDtcbn1cblxuLyoqXG4gKiBDaGVjayBpZiB0aGUgY3VycmVudCBwYWdlIGlzIGEgTW9kZWwtRHJpdmVuIEFwcCBieSBwcm9iaW5nIGZvciBYcm0gZ2xvYmFsLlxuICovXG5mdW5jdGlvbiBpc01vZGVsRHJpdmVuQXBwKCk6IGJvb2xlYW4ge1xuICB0cnkge1xuICAgIC8vIEB0cy1leHBlY3QtZXJyb3Ig4oCUIFhybSBpcyBhIGdsb2JhbCBpbiBNREEgcGFnZXNcbiAgICByZXR1cm4gdHlwZW9mIHdpbmRvdy5Ycm0gIT09ICd1bmRlZmluZWQnICYmIHdpbmRvdy5Ycm0gIT09IG51bGw7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBmYWxzZTtcbiAgfVxufVxuXG4vKipcbiAqIENoZWNrIGlmIHRoZSBob3N0bmFtZSBtYXRjaGVzIGEga25vd24gUG93ZXIgUGFnZXMgZG9tYWluLFxuICogb3IgaWYgdGhlIHBhZ2UgaGFzIHRoZSBDU1JGIHRva2VuIGlucHV0IChjdXN0b20gZG9tYWluIHN1cHBvcnQpLlxuICovXG5mdW5jdGlvbiBpc1Bvd2VyUGFnZXNQb3J0YWwoaG9zdG5hbWU6IHN0cmluZyk6IGJvb2xlYW4ge1xuICAvLyBDaGVjayBrbm93biBwb3J0YWwgZG9tYWluc1xuICBmb3IgKGNvbnN0IGRvbWFpbiBvZiBQT1dFUl9QQUdFU19ET01BSU5TKSB7XG4gICAgaWYgKGhvc3RuYW1lLmVuZHNXaXRoKGRvbWFpbikpIHtcbiAgICAgIHJldHVybiB0cnVlO1xuICAgIH1cbiAgfVxuXG4gIC8vIENoZWNrIGZvciBDU1JGIHRva2VuIGlucHV0IChjdXN0b20gZG9tYWluIGZhbGxiYWNrKVxuICBjb25zdCBjc3JmSW5wdXQgPSBkb2N1bWVudC5xdWVyeVNlbGVjdG9yPEhUTUxJbnB1dEVsZW1lbnQ+KFxuICAgICdpbnB1dFtuYW1lPVwiX19SZXF1ZXN0VmVyaWZpY2F0aW9uVG9rZW5cIl0nXG4gICk7XG4gIGlmIChjc3JmSW5wdXQpIHtcbiAgICByZXR1cm4gdHJ1ZTtcbiAgfVxuXG4gIHJldHVybiBmYWxzZTtcbn1cblxuLyoqXG4gKiBFeHRyYWN0IGVudmlyb25tZW50IFVSTCBmcm9tIE1EQSdzIFhybSBjb250ZXh0LlxuICovXG5mdW5jdGlvbiBleHRyYWN0TWRhRW52aXJvbm1lbnRVcmwoKTogc3RyaW5nIHwgbnVsbCB7XG4gIHRyeSB7XG4gICAgLy8gQHRzLWV4cGVjdC1lcnJvciDigJQgWHJtIGdsb2JhbFxuICAgIGNvbnN0IGNsaWVudFVybCA9IHdpbmRvdy5Ycm0/LlV0aWxpdHk/LmdldEdsb2JhbENvbnRleHQ/LigpPy5nZXRDbGllbnRVcmw/LigpO1xuICAgIGlmIChjbGllbnRVcmwpIHJldHVybiBjbGllbnRVcmw7XG5cbiAgICAvLyBGYWxsYmFjazogZGVyaXZlIGZyb20gaG9zdG5hbWVcbiAgICBjb25zdCBob3N0bmFtZSA9IHdpbmRvdy5sb2NhdGlvbi5ob3N0bmFtZTtcbiAgICBmb3IgKGNvbnN0IGRvbWFpbiBvZiBEQVRBVkVSU0VfRE9NQUlOUykge1xuICAgICAgaWYgKGhvc3RuYW1lLmVuZHNXaXRoKGRvbWFpbikpIHtcbiAgICAgICAgcmV0dXJuIGBodHRwczovLyR7aG9zdG5hbWV9YDtcbiAgICAgIH1cbiAgICB9XG4gICAgcmV0dXJuIG51bGw7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBudWxsO1xuICB9XG59XG5cbi8qKlxuICogRXh0cmFjdCBvcmcgbmFtZSBmcm9tIE1EQSBjb250ZXh0LlxuICovXG5mdW5jdGlvbiBleHRyYWN0TWRhRW52aXJvbm1lbnROYW1lKCk6IHN0cmluZyB8IG51bGwge1xuICB0cnkge1xuICAgIC8vIEB0cy1leHBlY3QtZXJyb3Ig4oCUIFhybSBnbG9iYWxcbiAgICBjb25zdCBvcmdOYW1lID0gd2luZG93LlhybT8uVXRpbGl0eT8uZ2V0R2xvYmFsQ29udGV4dD8uKCk/LmdldE9yZ1VuaXF1ZU5hbWU/LigpO1xuICAgIGlmIChvcmdOYW1lKSByZXR1cm4gb3JnTmFtZTtcblxuICAgIC8vIEZhbGxiYWNrOiBmaXJzdCBzdWJkb21haW4gc2VnbWVudFxuICAgIGNvbnN0IHBhcnRzID0gd2luZG93LmxvY2F0aW9uLmhvc3RuYW1lLnNwbGl0KCcuJyk7XG4gICAgcmV0dXJuIHBhcnRzWzBdIHx8IG51bGw7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBudWxsO1xuICB9XG59XG5cbi8qKlxuICogRXh0cmFjdCB1c2VyIElEIGZyb20gTURBIGNvbnRleHQuXG4gKi9cbmZ1bmN0aW9uIGV4dHJhY3RNZGFVc2VySWQoKTogc3RyaW5nIHwgbnVsbCB7XG4gIHRyeSB7XG4gICAgLy8gQHRzLWV4cGVjdC1lcnJvciDigJQgWHJtIGdsb2JhbFxuICAgIGNvbnN0IHVzZXJJZCA9IHdpbmRvdy5Ycm0/LlV0aWxpdHk/LmdldEdsb2JhbENvbnRleHQ/LigpPy51c2VyU2V0dGluZ3M/LnVzZXJJZDtcbiAgICByZXR1cm4gdXNlcklkID8gdXNlcklkLnJlcGxhY2UoL1t7fV0vZywgJycpIDogbnVsbDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cbn1cblxuLyoqXG4gKiBBdHRlbXB0IHRvIGV4dHJhY3QgdGhlIERhdGF2ZXJzZSBlbnZpcm9ubWVudCBVUkwgZnJvbSBhIFBvd2VyIFBhZ2VzIHBhZ2UuXG4gKiBUaGlzIGlzIHVzZWQgZm9yIGNyb3NzLXRhYiBtZXRhZGF0YSBsb2FkaW5nLlxuICovXG5mdW5jdGlvbiBleHRyYWN0UG9ydGFsRW52aXJvbm1lbnRVcmwoKTogc3RyaW5nIHwgbnVsbCB7XG4gIHRyeSB7XG4gICAgLy8gQ2hlY2sgbWV0YSB0YWdzIG9yIGVtYmVkZGVkIGNvbmZpZyBmb3Igb3JnIFVSTFxuICAgIGNvbnN0IG1ldGFUYWdzID0gZG9jdW1lbnQucXVlcnlTZWxlY3RvckFsbCgnbWV0YScpO1xuICAgIGZvciAoY29uc3QgbWV0YSBvZiBtZXRhVGFncykge1xuICAgICAgY29uc3QgY29udGVudCA9IG1ldGEuZ2V0QXR0cmlidXRlKCdjb250ZW50JykgfHwgJyc7XG4gICAgICBmb3IgKGNvbnN0IGRvbWFpbiBvZiBEQVRBVkVSU0VfRE9NQUlOUykge1xuICAgICAgICBpZiAoY29udGVudC5pbmNsdWRlcyhkb21haW4pKSB7XG4gICAgICAgICAgY29uc3QgbWF0Y2ggPSBjb250ZW50Lm1hdGNoKG5ldyBSZWdFeHAoYGh0dHBzPzovL1teXCInXFxcXHNdKiR7ZG9tYWluLnJlcGxhY2UoJy4nLCAnXFxcXC4nKX1gLCAnaScpKTtcbiAgICAgICAgICBpZiAobWF0Y2gpIHJldHVybiBtYXRjaFswXTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cblxuICAgIC8vIENoZWNrIGZvciBlbWJlZGRlZCBzY3JpcHQgdmFyc1xuICAgIGNvbnN0IHNjcmlwdHMgPSBkb2N1bWVudC5xdWVyeVNlbGVjdG9yQWxsKCdzY3JpcHQ6bm90KFtzcmNdKScpO1xuICAgIGZvciAoY29uc3Qgc2NyaXB0IG9mIHNjcmlwdHMpIHtcbiAgICAgIGNvbnN0IHRleHQgPSBzY3JpcHQudGV4dENvbnRlbnQgfHwgJyc7XG4gICAgICBmb3IgKGNvbnN0IGRvbWFpbiBvZiBEQVRBVkVSU0VfRE9NQUlOUykge1xuICAgICAgICBjb25zdCBtYXRjaCA9IHRleHQubWF0Y2gobmV3IFJlZ0V4cChgaHR0cHM/Oi8vW1xcXFx3Li1dKlxcXFwuJHtkb21haW4ucmVwbGFjZSgnLicsICdcXFxcLicpfWAsICdpJykpO1xuICAgICAgICBpZiAobWF0Y2gpIHJldHVybiBtYXRjaFswXTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICByZXR1cm4gbnVsbDtcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cbn1cblxuLyoqXG4gKiBDaGVjayBpZiBhIGdpdmVuIFVSTCBpcyBhIERhdGF2ZXJzZSBlbnZpcm9ubWVudCBVUkwuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBpc0RhdGF2ZXJzZVVybCh1cmw6IHN0cmluZyk6IGJvb2xlYW4ge1xuICB0cnkge1xuICAgIGNvbnN0IGhvc3RuYW1lID0gbmV3IFVSTCh1cmwpLmhvc3RuYW1lLnRvTG93ZXJDYXNlKCk7XG4gICAgcmV0dXJuIERBVEFWRVJTRV9ET01BSU5TLnNvbWUoZCA9PiBob3N0bmFtZS5lbmRzV2l0aChkKSk7XG4gIH0gY2F0Y2gge1xuICAgIHJldHVybiBmYWxzZTtcbiAgfVxufVxuXG4vKipcbiAqIERldGVybWluZSB0aGUgc3VyZmFjZSB0eXBlIGZyb20gYSBVUkwgc3RyaW5nLlxuICovXG5leHBvcnQgZnVuY3Rpb24gZ2V0U3VyZmFjZUZyb21VcmwodXJsOiBzdHJpbmcpOiBTdXJmYWNlVHlwZSB7XG4gIHRyeSB7XG4gICAgY29uc3QgaG9zdG5hbWUgPSBuZXcgVVJMKHVybCkuaG9zdG5hbWUudG9Mb3dlckNhc2UoKTtcbiAgICBpZiAoREFUQVZFUlNFX0RPTUFJTlMuc29tZShkID0+IGhvc3RuYW1lLmVuZHNXaXRoKGQpKSkge1xuICAgICAgcmV0dXJuICdtb2RlbC1kcml2ZW4nO1xuICAgIH1cbiAgICBpZiAoUE9XRVJfUEFHRVNfRE9NQUlOUy5zb21lKGQgPT4gaG9zdG5hbWUuZW5kc1dpdGgoZCkpKSB7XG4gICAgICByZXR1cm4gJ3Bvd2VyLXBhZ2VzJztcbiAgICB9XG4gICAgcmV0dXJuICd1bmtub3duJztcbiAgfSBjYXRjaCB7XG4gICAgcmV0dXJuICd1bmtub3duJztcbiAgfVxufVxuIiwiLy8g4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQXG4vLyBDU1JGIFRva2VuIE1hbmFnZW1lbnQgZm9yIFBvd2VyIFBhZ2VzXG4vLyDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZBcblxuaW1wb3J0IHR5cGUgeyBDc3JmVG9rZW5JbmZvIH0gZnJvbSAnLi4vYXBpL3R5cGVzJztcbmltcG9ydCB7IENTUkZfRVhQSVJZX1RIUkVTSE9MRF9NSU5VVEVTIH0gZnJvbSAnLi9jb25zdGFudHMnO1xuXG5sZXQgY2FjaGVkVG9rZW46IHN0cmluZyB8IG51bGwgPSBudWxsO1xubGV0IGV4dHJhY3RlZEF0OiBudW1iZXIgPSAwO1xuXG4vKipcbiAqIEV4dHJhY3QgdGhlIENTUkYgdG9rZW4gZnJvbSB0aGUgcGFnZS5cbiAqIFRyaWVzIHNoZWxsLmdldFRva2VuRGVmZXJyZWQoKSBmaXJzdCwgdGhlbiBmYWxscyBiYWNrIHRvIERPTSBpbnB1dC5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGV4dHJhY3RDc3JmVG9rZW4oKTogUHJvbWlzZTxzdHJpbmcgfCBudWxsPiB7XG4gIC8vIFRyeSBzaGVsbC5nZXRUb2tlbkRlZmVycmVkKCkgZmlyc3QgKHN0YW5kYXJkIFBvd2VyIFBhZ2VzIHRlbXBsYXRlcylcbiAgdHJ5IHtcbiAgICAvLyBAdHMtZXhwZWN0LWVycm9yIOKAlCBzaGVsbCBpcyBhIFBvd2VyIFBhZ2VzIGdsb2JhbFxuICAgIGlmICh0eXBlb2Ygd2luZG93LnNoZWxsPy5nZXRUb2tlbkRlZmVycmVkID09PSAnZnVuY3Rpb24nKSB7XG4gICAgICBjb25zdCB0b2tlbiA9IGF3YWl0IG5ldyBQcm9taXNlPHN0cmluZz4oKHJlc29sdmUsIHJlamVjdCkgPT4ge1xuICAgICAgICAvLyBAdHMtZXhwZWN0LWVycm9yIOKAlCBzaGVsbCBnbG9iYWxcbiAgICAgICAgd2luZG93LnNoZWxsLmdldFRva2VuRGVmZXJyZWQoKS5kb25lKHJlc29sdmUpLmZhaWwocmVqZWN0KTtcbiAgICAgIH0pO1xuICAgICAgaWYgKHRva2VuKSB7XG4gICAgICAgIGNhY2hlZFRva2VuID0gdG9rZW47XG4gICAgICAgIGV4dHJhY3RlZEF0ID0gRGF0ZS5ub3coKTtcbiAgICAgICAgcmV0dXJuIHRva2VuO1xuICAgICAgfVxuICAgIH1cbiAgfSBjYXRjaCB7XG4gICAgLy8gRmFsbGJhY2sgdG8gRE9NXG4gIH1cblxuICAvLyBUcnkgRE9NIGhpZGRlbiBpbnB1dFxuICBjb25zdCBpbnB1dCA9IGRvY3VtZW50LnF1ZXJ5U2VsZWN0b3I8SFRNTElucHV0RWxlbWVudD4oXG4gICAgJ2lucHV0W25hbWU9XCJfX1JlcXVlc3RWZXJpZmljYXRpb25Ub2tlblwiXSdcbiAgKTtcbiAgaWYgKGlucHV0Py52YWx1ZSkge1xuICAgIGNhY2hlZFRva2VuID0gaW5wdXQudmFsdWU7XG4gICAgZXh0cmFjdGVkQXQgPSBEYXRlLm5vdygpO1xuICAgIHJldHVybiBpbnB1dC52YWx1ZTtcbiAgfVxuXG4gIHJldHVybiBudWxsO1xufVxuXG4vKipcbiAqIEdldCB0aGUgY3VycmVudCBDU1JGIHRva2VuIHN0YXR1cy5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGdldENzcmZTdGF0dXMoKTogQ3NyZlRva2VuSW5mbyB8IG51bGwge1xuICBpZiAoIWNhY2hlZFRva2VuKSByZXR1cm4gbnVsbDtcblxuICBjb25zdCBhZ2VNaW51dGVzID0gKERhdGUubm93KCkgLSBleHRyYWN0ZWRBdCkgLyAoMTAwMCAqIDYwKTtcblxuICByZXR1cm4ge1xuICAgIHRva2VuOiBjYWNoZWRUb2tlbixcbiAgICBleHRyYWN0ZWRBdCxcbiAgICBpc0xpa2VseUV4cGlyZWQ6IGFnZU1pbnV0ZXMgPiBDU1JGX0VYUElSWV9USFJFU0hPTERfTUlOVVRFUyxcbiAgfTtcbn1cblxuLyoqXG4gKiBGb3JjZSByZWZyZXNoIHRoZSBDU1JGIHRva2VuLiBVc2VkIGFmdGVyIDQwMyByZXNwb25zZXMuXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiByZWZyZXNoQ3NyZlRva2VuKCk6IFByb21pc2U8c3RyaW5nIHwgbnVsbD4ge1xuICBjYWNoZWRUb2tlbiA9IG51bGw7XG4gIGV4dHJhY3RlZEF0ID0gMDtcbiAgcmV0dXJuIGV4dHJhY3RDc3JmVG9rZW4oKTtcbn1cblxuLyoqXG4gKiBHZXQgdGhlIGNhY2hlZCB0b2tlbiB2YWx1ZSAobm8gZXh0cmFjdGlvbiBhdHRlbXB0KS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGdldENhY2hlZFRva2VuKCk6IHN0cmluZyB8IG51bGwge1xuICByZXR1cm4gY2FjaGVkVG9rZW47XG59XG5cbi8qKlxuICogU2V0IHRoZSB0b2tlbiBkaXJlY3RseSAodXNlZCB3aGVuIHJlY2VpdmluZyBmcm9tIGNvbnRlbnQgc2NyaXB0KS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIHNldENzcmZUb2tlbih0b2tlbjogc3RyaW5nKTogdm9pZCB7XG4gIGNhY2hlZFRva2VuID0gdG9rZW47XG4gIGV4dHJhY3RlZEF0ID0gRGF0ZS5ub3coKTtcbn1cblxuLyoqXG4gKiBGb3JtYXQgdGhlIHRva2VuIGFnZSBmb3IgZGlzcGxheS5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGZvcm1hdFRva2VuQWdlKGV4dHJhY3RlZEF0TXM6IG51bWJlcik6IHN0cmluZyB7XG4gIGNvbnN0IGFnZU1zID0gRGF0ZS5ub3coKSAtIGV4dHJhY3RlZEF0TXM7XG4gIGNvbnN0IHNlY29uZHMgPSBNYXRoLmZsb29yKGFnZU1zIC8gMTAwMCk7XG4gIGlmIChzZWNvbmRzIDwgNjApIHJldHVybiBgJHtzZWNvbmRzfXMgYWdvYDtcbiAgY29uc3QgbWludXRlcyA9IE1hdGguZmxvb3Ioc2Vjb25kcyAvIDYwKTtcbiAgaWYgKG1pbnV0ZXMgPCA2MCkgcmV0dXJuIGAke21pbnV0ZXN9IG1pbiBhZ29gO1xuICBjb25zdCBob3VycyA9IE1hdGguZmxvb3IobWludXRlcyAvIDYwKTtcbiAgcmV0dXJuIGAke2hvdXJzfWggYWdvYDtcbn1cbiIsIi8vIOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkFxuLy8gQ29udGVudCBTY3JpcHQg4oCUIFN1cmZhY2UgZGV0ZWN0aW9uICsgQ1NSRiB0b2tlbiBleHRyYWN0aW9uXG4vLyBJbmplY3RlZCBvbiBQb3dlciBQYWdlcyBhbmQgTW9kZWwtRHJpdmVuIEFwcCBkb21haW5zXG4vLyDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZBcblxuaW1wb3J0IHsgZGV0ZWN0U3VyZmFjZSB9IGZyb20gJ0AvbGliL3V0aWxzL3N1cmZhY2UtZGV0ZWN0aW9uJztcbmltcG9ydCB7IGV4dHJhY3RDc3JmVG9rZW4sIGdldENzcmZTdGF0dXMgfSBmcm9tICdAL2xpYi91dGlscy9jc3JmJztcbmltcG9ydCB0eXBlIHsgRXh0ZW5zaW9uTWVzc2FnZSB9IGZyb20gJ0AvbGliL21lc3NhZ2luZy9tZXNzYWdlcyc7XG5cbmV4cG9ydCBkZWZhdWx0IGRlZmluZUNvbnRlbnRTY3JpcHQoe1xuICBtYXRjaGVzOiBbXG4gICAgJyo6Ly8qLnBvd2VyYXBwc3BvcnRhbHMuY29tLyonLFxuICAgICcqOi8vKi5taWNyb3NvZnRjcm1wb3J0YWxzLmNvbS8qJyxcbiAgICAnKjovLyouY3JtLmR5bmFtaWNzLmNvbS8qJyxcbiAgICAnKjovLyouY3JtMi5keW5hbWljcy5jb20vKicsXG4gICAgJyo6Ly8qLmNybTMuZHluYW1pY3MuY29tLyonLFxuICAgICcqOi8vKi5jcm00LmR5bmFtaWNzLmNvbS8qJyxcbiAgICAnKjovLyouY3JtNS5keW5hbWljcy5jb20vKicsXG4gICAgJyo6Ly8qLmNybTYuZHluYW1pY3MuY29tLyonLFxuICAgICcqOi8vKi5jcm03LmR5bmFtaWNzLmNvbS8qJyxcbiAgICAnKjovLyouY3JtOC5keW5hbWljcy5jb20vKicsXG4gICAgJyo6Ly8qLmNybTkuZHluYW1pY3MuY29tLyonLFxuICAgICcqOi8vKi5jcm0xMS5keW5hbWljcy5jb20vKicsXG4gICAgJyo6Ly8qLmNybTEyLmR5bmFtaWNzLmNvbS8qJyxcbiAgICAnKjovLyouY3JtMTQuZHluYW1pY3MuY29tLyonLFxuICAgICcqOi8vKi5jcm0xNS5keW5hbWljcy5jb20vKicsXG4gICAgJyo6Ly8qLmNybTE2LmR5bmFtaWNzLmNvbS8qJyxcbiAgICAnKjovLyouY3JtMTcuZHluYW1pY3MuY29tLyonLFxuICAgICcqOi8vKi5jcm0xOS5keW5hbWljcy5jb20vKicsXG4gICAgJyo6Ly8qLmNybTIwLmR5bmFtaWNzLmNvbS8qJyxcbiAgICAnKjovLyouY3JtMjEuZHluYW1pY3MuY29tLyonLFxuICAgICcqOi8vKi5keW5hbWljcy51cy8qJyxcbiAgXSxcbiAgcnVuQXQ6ICdkb2N1bWVudF9pZGxlJyxcblxuICBhc3luYyBtYWluKCkge1xuICAgIC8vIERldGVjdCB0aGUgc3VyZmFjZVxuICAgIGNvbnN0IHN1cmZhY2VJbmZvID0gZGV0ZWN0U3VyZmFjZSgpO1xuXG4gICAgLy8gUmVwb3J0IHN1cmZhY2UgdG8gYmFja2dyb3VuZFxuICAgIHRyeSB7XG4gICAgICBjaHJvbWUucnVudGltZS5zZW5kTWVzc2FnZSh7XG4gICAgICAgIHR5cGU6ICdTVVJGQUNFX0RFVEVDVEVEJyxcbiAgICAgICAgcGF5bG9hZDogc3VyZmFjZUluZm8sXG4gICAgICB9IHNhdGlzZmllcyBFeHRlbnNpb25NZXNzYWdlKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEV4dGVuc2lvbiBjb250ZXh0IG1heSBiZSBpbnZhbGlkYXRlZFxuICAgIH1cblxuICAgIC8vIElmIFBvd2VyIFBhZ2VzLCBleHRyYWN0IENTUkYgdG9rZW5cbiAgICBpZiAoc3VyZmFjZUluZm8uc3VyZmFjZSA9PT0gJ3Bvd2VyLXBhZ2VzJykge1xuICAgICAgY29uc3QgdG9rZW4gPSBhd2FpdCBleHRyYWN0Q3NyZlRva2VuKCk7XG4gICAgICBpZiAodG9rZW4pIHtcbiAgICAgICAgY29uc3Qgc3RhdHVzID0gZ2V0Q3NyZlN0YXR1cygpO1xuICAgICAgICBpZiAoc3RhdHVzKSB7XG4gICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgIGNocm9tZS5ydW50aW1lLnNlbmRNZXNzYWdlKHtcbiAgICAgICAgICAgICAgdHlwZTogJ0NTUkZfVE9LRU4nLFxuICAgICAgICAgICAgICBwYXlsb2FkOiBzdGF0dXMsXG4gICAgICAgICAgICB9IHNhdGlzZmllcyBFeHRlbnNpb25NZXNzYWdlKTtcbiAgICAgICAgICB9IGNhdGNoIHtcbiAgICAgICAgICAgIC8vIEV4dGVuc2lvbiBjb250ZXh0IG1heSBiZSBpbnZhbGlkYXRlZFxuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cblxuICAgIC8vIExpc3RlbiBmb3IgbWVzc2FnZXMgZnJvbSB0aGUgYmFja2dyb3VuZC9wYW5lbFxuICAgIGNocm9tZS5ydW50aW1lLm9uTWVzc2FnZS5hZGRMaXN0ZW5lcigobWVzc2FnZTogRXh0ZW5zaW9uTWVzc2FnZSwgX3NlbmRlciwgc2VuZFJlc3BvbnNlKSA9PiB7XG4gICAgICBpZiAobWVzc2FnZS50eXBlID09PSAnR0VUX1NVUkZBQ0VfSU5GTycpIHtcbiAgICAgICAgc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogdHJ1ZSwgZGF0YTogZGV0ZWN0U3VyZmFjZSgpIH0pO1xuICAgICAgICByZXR1cm4gdHJ1ZTtcbiAgICAgIH1cblxuICAgICAgaWYgKG1lc3NhZ2UudHlwZSA9PT0gJ0dFVF9DU1JGX1RPS0VOJykge1xuICAgICAgICBleHRyYWN0Q3NyZlRva2VuKCkudGhlbih0b2tlbiA9PiB7XG4gICAgICAgICAgY29uc3Qgc3RhdHVzID0gZ2V0Q3NyZlN0YXR1cygpO1xuICAgICAgICAgIHNlbmRSZXNwb25zZSh7IHN1Y2Nlc3M6ICEhdG9rZW4sIGRhdGE6IHN0YXR1cyB9KTtcbiAgICAgICAgfSk7XG4gICAgICAgIHJldHVybiB0cnVlOyAvLyBBc3luYyByZXNwb25zZVxuICAgICAgfVxuXG4gICAgICByZXR1cm4gZmFsc2U7XG4gICAgfSk7XG4gIH0sXG59KTtcbiIsIi8vI3JlZ2lvbiBzcmMvdXRpbHMvaW50ZXJuYWwvbG9nZ2VyLnRzXG5mdW5jdGlvbiBwcmludChtZXRob2QsIC4uLmFyZ3MpIHtcblx0aWYgKGltcG9ydC5tZXRhLmVudi5NT0RFID09PSBcInByb2R1Y3Rpb25cIikgcmV0dXJuO1xuXHRpZiAodHlwZW9mIGFyZ3NbMF0gPT09IFwic3RyaW5nXCIpIG1ldGhvZChgW3d4dF0gJHthcmdzLnNoaWZ0KCl9YCwgLi4uYXJncyk7XG5cdGVsc2UgbWV0aG9kKFwiW3d4dF1cIiwgLi4uYXJncyk7XG59XG4vKiogV3JhcHBlciBhcm91bmQgYGNvbnNvbGVgIHdpdGggYSBcIlt3eHRdXCIgcHJlZml4ICovXG5jb25zdCBsb2dnZXIgPSB7XG5cdGRlYnVnOiAoLi4uYXJncykgPT4gcHJpbnQoY29uc29sZS5kZWJ1ZywgLi4uYXJncyksXG5cdGxvZzogKC4uLmFyZ3MpID0+IHByaW50KGNvbnNvbGUubG9nLCAuLi5hcmdzKSxcblx0d2FybjogKC4uLmFyZ3MpID0+IHByaW50KGNvbnNvbGUud2FybiwgLi4uYXJncyksXG5cdGVycm9yOiAoLi4uYXJncykgPT4gcHJpbnQoY29uc29sZS5lcnJvciwgLi4uYXJncylcbn07XG4vLyNlbmRyZWdpb25cbmV4cG9ydCB7IGxvZ2dlciB9O1xuIiwiLy8gI3JlZ2lvbiBzbmlwcGV0XG5leHBvcnQgY29uc3QgYnJvd3NlciA9IGdsb2JhbFRoaXMuYnJvd3Nlcj8ucnVudGltZT8uaWRcbiAgPyBnbG9iYWxUaGlzLmJyb3dzZXJcbiAgOiBnbG9iYWxUaGlzLmNocm9tZTtcbi8vICNlbmRyZWdpb24gc25pcHBldFxuIiwiaW1wb3J0IHsgYnJvd3NlciBhcyBicm93c2VyJDEgfSBmcm9tIFwiQHd4dC1kZXYvYnJvd3NlclwiO1xuLy8jcmVnaW9uIHNyYy9icm93c2VyLnRzXG4vKipcbiogQ29udGFpbnMgdGhlIGBicm93c2VyYCBleHBvcnQgd2hpY2ggeW91IHNob3VsZCB1c2UgdG8gYWNjZXNzIHRoZSBleHRlbnNpb25cbiogQVBJcyBpbiB5b3VyIHByb2plY3Q6XG4qXG4qIGBgYHRzXG4qIGltcG9ydCB7IGJyb3dzZXIgfSBmcm9tICd3eHQvYnJvd3Nlcic7XG4qXG4qIGJyb3dzZXIucnVudGltZS5vbkluc3RhbGxlZC5hZGRMaXN0ZW5lcigoKSA9PiB7XG4qICAgLy8gLi4uXG4qIH0pO1xuKiBgYGBcbipcbiogQG1vZHVsZSB3eHQvYnJvd3NlclxuKi9cbmNvbnN0IGJyb3dzZXIgPSBicm93c2VyJDE7XG4vLyNlbmRyZWdpb25cbmV4cG9ydCB7IGJyb3dzZXIgfTtcbiIsImltcG9ydCB7IGJyb3dzZXIgfSBmcm9tIFwid3h0L2Jyb3dzZXJcIjtcbi8vI3JlZ2lvbiBzcmMvdXRpbHMvaW50ZXJuYWwvY3VzdG9tLWV2ZW50cy50c1xudmFyIFd4dExvY2F0aW9uQ2hhbmdlRXZlbnQgPSBjbGFzcyBXeHRMb2NhdGlvbkNoYW5nZUV2ZW50IGV4dGVuZHMgRXZlbnQge1xuXHRzdGF0aWMgRVZFTlRfTkFNRSA9IGdldFVuaXF1ZUV2ZW50TmFtZShcInd4dDpsb2NhdGlvbmNoYW5nZVwiKTtcblx0Y29uc3RydWN0b3IobmV3VXJsLCBvbGRVcmwpIHtcblx0XHRzdXBlcihXeHRMb2NhdGlvbkNoYW5nZUV2ZW50LkVWRU5UX05BTUUsIHt9KTtcblx0XHR0aGlzLm5ld1VybCA9IG5ld1VybDtcblx0XHR0aGlzLm9sZFVybCA9IG9sZFVybDtcblx0fVxufTtcbi8qKlxuKiBSZXR1cm5zIGFuIGV2ZW50IG5hbWUgdW5pcXVlIHRvIHRoZSBleHRlbnNpb24gYW5kIGNvbnRlbnQgc2NyaXB0IHRoYXQnc1xuKiBydW5uaW5nLlxuKi9cbmZ1bmN0aW9uIGdldFVuaXF1ZUV2ZW50TmFtZShldmVudE5hbWUpIHtcblx0cmV0dXJuIGAke2Jyb3dzZXI/LnJ1bnRpbWU/LmlkfToke2ltcG9ydC5tZXRhLmVudi5FTlRSWVBPSU5UfToke2V2ZW50TmFtZX1gO1xufVxuLy8jZW5kcmVnaW9uXG5leHBvcnQgeyBXeHRMb2NhdGlvbkNoYW5nZUV2ZW50LCBnZXRVbmlxdWVFdmVudE5hbWUgfTtcbiIsImltcG9ydCB7IFd4dExvY2F0aW9uQ2hhbmdlRXZlbnQgfSBmcm9tIFwiLi9jdXN0b20tZXZlbnRzLm1qc1wiO1xuLy8jcmVnaW9uIHNyYy91dGlscy9pbnRlcm5hbC9sb2NhdGlvbi13YXRjaGVyLnRzXG5jb25zdCBzdXBwb3J0c05hdmlnYXRpb25BcGkgPSB0eXBlb2YgZ2xvYmFsVGhpcy5uYXZpZ2F0aW9uPy5hZGRFdmVudExpc3RlbmVyID09PSBcImZ1bmN0aW9uXCI7XG4vKipcbiogQ3JlYXRlIGEgdXRpbCB0aGF0IHdhdGNoZXMgZm9yIFVSTCBjaGFuZ2VzLCBkaXNwYXRjaGluZyB0aGUgY3VzdG9tIGV2ZW50IHdoZW5cbiogZGV0ZWN0ZWQuIFN0b3BzIHdhdGNoaW5nIHdoZW4gY29udGVudCBzY3JpcHQgaXMgaW52YWxpZGF0ZWQuIFVzZXMgTmF2aWdhdGlvblxuKiBBUEkgd2hlbiBhdmFpbGFibGUsIG90aGVyd2lzZSBmYWxscyBiYWNrIHRvIHBvbGxpbmcuXG4qL1xuZnVuY3Rpb24gY3JlYXRlTG9jYXRpb25XYXRjaGVyKGN0eCkge1xuXHRsZXQgbGFzdFVybDtcblx0bGV0IHdhdGNoaW5nID0gZmFsc2U7XG5cdHJldHVybiB7IHJ1bigpIHtcblx0XHRpZiAod2F0Y2hpbmcpIHJldHVybjtcblx0XHR3YXRjaGluZyA9IHRydWU7XG5cdFx0bGFzdFVybCA9IG5ldyBVUkwobG9jYXRpb24uaHJlZik7XG5cdFx0aWYgKHN1cHBvcnRzTmF2aWdhdGlvbkFwaSkgZ2xvYmFsVGhpcy5uYXZpZ2F0aW9uLmFkZEV2ZW50TGlzdGVuZXIoXCJuYXZpZ2F0ZVwiLCAoZXZlbnQpID0+IHtcblx0XHRcdGNvbnN0IG5ld1VybCA9IG5ldyBVUkwoZXZlbnQuZGVzdGluYXRpb24udXJsKTtcblx0XHRcdGlmIChuZXdVcmwuaHJlZiA9PT0gbGFzdFVybC5ocmVmKSByZXR1cm47XG5cdFx0XHR3aW5kb3cuZGlzcGF0Y2hFdmVudChuZXcgV3h0TG9jYXRpb25DaGFuZ2VFdmVudChuZXdVcmwsIGxhc3RVcmwpKTtcblx0XHRcdGxhc3RVcmwgPSBuZXdVcmw7XG5cdFx0fSwgeyBzaWduYWw6IGN0eC5zaWduYWwgfSk7XG5cdFx0ZWxzZSBjdHguc2V0SW50ZXJ2YWwoKCkgPT4ge1xuXHRcdFx0Y29uc3QgbmV3VXJsID0gbmV3IFVSTChsb2NhdGlvbi5ocmVmKTtcblx0XHRcdGlmIChuZXdVcmwuaHJlZiAhPT0gbGFzdFVybC5ocmVmKSB7XG5cdFx0XHRcdHdpbmRvdy5kaXNwYXRjaEV2ZW50KG5ldyBXeHRMb2NhdGlvbkNoYW5nZUV2ZW50KG5ld1VybCwgbGFzdFVybCkpO1xuXHRcdFx0XHRsYXN0VXJsID0gbmV3VXJsO1xuXHRcdFx0fVxuXHRcdH0sIDFlMyk7XG5cdH0gfTtcbn1cbi8vI2VuZHJlZ2lvblxuZXhwb3J0IHsgY3JlYXRlTG9jYXRpb25XYXRjaGVyIH07XG4iLCJpbXBvcnQgeyBsb2dnZXIgfSBmcm9tIFwiLi9pbnRlcm5hbC9sb2dnZXIubWpzXCI7XG5pbXBvcnQgeyBnZXRVbmlxdWVFdmVudE5hbWUgfSBmcm9tIFwiLi9pbnRlcm5hbC9jdXN0b20tZXZlbnRzLm1qc1wiO1xuaW1wb3J0IHsgY3JlYXRlTG9jYXRpb25XYXRjaGVyIH0gZnJvbSBcIi4vaW50ZXJuYWwvbG9jYXRpb24td2F0Y2hlci5tanNcIjtcbmltcG9ydCB7IGJyb3dzZXIgfSBmcm9tIFwid3h0L2Jyb3dzZXJcIjtcbi8vI3JlZ2lvbiBzcmMvdXRpbHMvY29udGVudC1zY3JpcHQtY29udGV4dC50c1xuLyoqXG4qIEltcGxlbWVudHNcbiogW2BBYm9ydENvbnRyb2xsZXJgXShodHRwczovL2RldmVsb3Blci5tb3ppbGxhLm9yZy9lbi1VUy9kb2NzL1dlYi9BUEkvQWJvcnRDb250cm9sbGVyKS5cbiogVXNlZCB0byBkZXRlY3QgYW5kIHN0b3AgY29udGVudCBzY3JpcHQgY29kZSB3aGVuIHRoZSBzY3JpcHQgaXMgaW52YWxpZGF0ZWQuXG4qXG4qIEl0IGFsc28gcHJvdmlkZXMgc2V2ZXJhbCB1dGlsaXRpZXMgbGlrZSBgY3R4LnNldFRpbWVvdXRgIGFuZFxuKiBgY3R4LnNldEludGVydmFsYCB0aGF0IHNob3VsZCBiZSB1c2VkIGluIGNvbnRlbnQgc2NyaXB0cyBpbnN0ZWFkIG9mXG4qIGB3aW5kb3cuc2V0VGltZW91dGAgb3IgYHdpbmRvdy5zZXRJbnRlcnZhbGAuXG4qXG4qIFRvIGNyZWF0ZSBjb250ZXh0IGZvciB0ZXN0aW5nLCB5b3UgY2FuIHVzZSB0aGUgY2xhc3MncyBjb25zdHJ1Y3RvcjpcbipcbiogYGBgdHNcbiogaW1wb3J0IHsgQ29udGVudFNjcmlwdENvbnRleHQgfSBmcm9tICd3eHQvdXRpbHMvY29udGVudC1zY3JpcHRzLWNvbnRleHQnO1xuKlxuKiB0ZXN0KCdzdG9yYWdlIGxpc3RlbmVyIHNob3VsZCBiZSByZW1vdmVkIHdoZW4gY29udGV4dCBpcyBpbnZhbGlkYXRlZCcsICgpID0+IHtcbiogICBjb25zdCBjdHggPSBuZXcgQ29udGVudFNjcmlwdENvbnRleHQoJ3Rlc3QnKTtcbiogICBjb25zdCBpdGVtID0gc3RvcmFnZS5kZWZpbmVJdGVtKCdsb2NhbDpjb3VudCcsIHsgZGVmYXVsdFZhbHVlOiAwIH0pO1xuKiAgIGNvbnN0IHdhdGNoZXIgPSB2aS5mbigpO1xuKlxuKiAgIGNvbnN0IHVud2F0Y2ggPSBpdGVtLndhdGNoKHdhdGNoZXIpO1xuKiAgIGN0eC5vbkludmFsaWRhdGVkKHVud2F0Y2gpOyAvLyBMaXN0ZW4gZm9yIGludmFsaWRhdGUgaGVyZVxuKlxuKiAgIGF3YWl0IGl0ZW0uc2V0VmFsdWUoMSk7XG4qICAgZXhwZWN0KHdhdGNoZXIpLnRvQmVDYWxsZWRUaW1lcygxKTtcbiogICBleHBlY3Qod2F0Y2hlcikudG9CZUNhbGxlZFdpdGgoMSwgMCk7XG4qXG4qICAgY3R4Lm5vdGlmeUludmFsaWRhdGVkKCk7IC8vIFVzZSB0aGlzIGZ1bmN0aW9uIHRvIGludmFsaWRhdGUgdGhlIGNvbnRleHRcbiogICBhd2FpdCBpdGVtLnNldFZhbHVlKDIpO1xuKiAgIGV4cGVjdCh3YXRjaGVyKS50b0JlQ2FsbGVkVGltZXMoMSk7XG4qIH0pO1xuKiBgYGBcbiovXG52YXIgQ29udGVudFNjcmlwdENvbnRleHQgPSBjbGFzcyBDb250ZW50U2NyaXB0Q29udGV4dCB7XG5cdHN0YXRpYyBTQ1JJUFRfU1RBUlRFRF9NRVNTQUdFX1RZUEUgPSBnZXRVbmlxdWVFdmVudE5hbWUoXCJ3eHQ6Y29udGVudC1zY3JpcHQtc3RhcnRlZFwiKTtcblx0aWQ7XG5cdGFib3J0Q29udHJvbGxlcjtcblx0bG9jYXRpb25XYXRjaGVyID0gY3JlYXRlTG9jYXRpb25XYXRjaGVyKHRoaXMpO1xuXHRjb25zdHJ1Y3Rvcihjb250ZW50U2NyaXB0TmFtZSwgb3B0aW9ucykge1xuXHRcdHRoaXMuY29udGVudFNjcmlwdE5hbWUgPSBjb250ZW50U2NyaXB0TmFtZTtcblx0XHR0aGlzLm9wdGlvbnMgPSBvcHRpb25zO1xuXHRcdHRoaXMuaWQgPSBNYXRoLnJhbmRvbSgpLnRvU3RyaW5nKDM2KS5zbGljZSgyKTtcblx0XHR0aGlzLmFib3J0Q29udHJvbGxlciA9IG5ldyBBYm9ydENvbnRyb2xsZXIoKTtcblx0XHR0aGlzLnN0b3BPbGRTY3JpcHRzKCk7XG5cdFx0dGhpcy5saXN0ZW5Gb3JOZXdlclNjcmlwdHMoKTtcblx0fVxuXHRnZXQgc2lnbmFsKCkge1xuXHRcdHJldHVybiB0aGlzLmFib3J0Q29udHJvbGxlci5zaWduYWw7XG5cdH1cblx0YWJvcnQocmVhc29uKSB7XG5cdFx0cmV0dXJuIHRoaXMuYWJvcnRDb250cm9sbGVyLmFib3J0KHJlYXNvbik7XG5cdH1cblx0Z2V0IGlzSW52YWxpZCgpIHtcblx0XHRpZiAoYnJvd3Nlci5ydW50aW1lPy5pZCA9PSBudWxsKSB0aGlzLm5vdGlmeUludmFsaWRhdGVkKCk7XG5cdFx0cmV0dXJuIHRoaXMuc2lnbmFsLmFib3J0ZWQ7XG5cdH1cblx0Z2V0IGlzVmFsaWQoKSB7XG5cdFx0cmV0dXJuICF0aGlzLmlzSW52YWxpZDtcblx0fVxuXHQvKipcblx0KiBBZGQgYSBsaXN0ZW5lciB0aGF0IGlzIGNhbGxlZCB3aGVuIHRoZSBjb250ZW50IHNjcmlwdCdzIGNvbnRleHQgaXNcblx0KiBpbnZhbGlkYXRlZC5cblx0KlxuXHQqIEBleGFtcGxlXG5cdCogICBicm93c2VyLnJ1bnRpbWUub25NZXNzYWdlLmFkZExpc3RlbmVyKGNiKTtcblx0KiAgIGNvbnN0IHJlbW92ZUludmFsaWRhdGVkTGlzdGVuZXIgPSBjdHgub25JbnZhbGlkYXRlZCgoKSA9PiB7XG5cdCogICAgIGJyb3dzZXIucnVudGltZS5vbk1lc3NhZ2UucmVtb3ZlTGlzdGVuZXIoY2IpO1xuXHQqICAgfSk7XG5cdCogICAvLyAuLi5cblx0KiAgIHJlbW92ZUludmFsaWRhdGVkTGlzdGVuZXIoKTtcblx0KlxuXHQqIEByZXR1cm5zIEEgZnVuY3Rpb24gdG8gcmVtb3ZlIHRoZSBsaXN0ZW5lci5cblx0Ki9cblx0b25JbnZhbGlkYXRlZChjYikge1xuXHRcdHRoaXMuc2lnbmFsLmFkZEV2ZW50TGlzdGVuZXIoXCJhYm9ydFwiLCBjYik7XG5cdFx0cmV0dXJuICgpID0+IHRoaXMuc2lnbmFsLnJlbW92ZUV2ZW50TGlzdGVuZXIoXCJhYm9ydFwiLCBjYik7XG5cdH1cblx0LyoqXG5cdCogUmV0dXJuIGEgcHJvbWlzZSB0aGF0IG5ldmVyIHJlc29sdmVzLiBVc2VmdWwgaWYgeW91IGhhdmUgYW4gYXN5bmMgZnVuY3Rpb25cblx0KiB0aGF0IHNob3VsZG4ndCBydW4gYWZ0ZXIgdGhlIGNvbnRleHQgaXMgZXhwaXJlZC5cblx0KlxuXHQqIEBleGFtcGxlXG5cdCogICBjb25zdCBnZXRWYWx1ZUZyb21TdG9yYWdlID0gYXN5bmMgKCkgPT4ge1xuXHQqICAgICBpZiAoY3R4LmlzSW52YWxpZCkgcmV0dXJuIGN0eC5ibG9jaygpO1xuXHQqXG5cdCogICAgIC8vIC4uLlxuXHQqICAgfTtcblx0Ki9cblx0YmxvY2soKSB7XG5cdFx0cmV0dXJuIG5ldyBQcm9taXNlKCgpID0+IHt9KTtcblx0fVxuXHQvKipcblx0KiBXcmFwcGVyIGFyb3VuZCBgd2luZG93LnNldEludGVydmFsYCB0aGF0IGF1dG9tYXRpY2FsbHkgY2xlYXJzIHRoZSBpbnRlcnZhbFxuXHQqIHdoZW4gaW52YWxpZGF0ZWQuXG5cdCpcblx0KiBJbnRlcnZhbHMgY2FuIGJlIGNsZWFyZWQgYnkgY2FsbGluZyB0aGUgbm9ybWFsIGBjbGVhckludGVydmFsYCBmdW5jdGlvbi5cblx0Ki9cblx0c2V0SW50ZXJ2YWwoaGFuZGxlciwgdGltZW91dCkge1xuXHRcdGNvbnN0IGlkID0gc2V0SW50ZXJ2YWwoKCkgPT4ge1xuXHRcdFx0aWYgKHRoaXMuaXNWYWxpZCkgaGFuZGxlcigpO1xuXHRcdH0sIHRpbWVvdXQpO1xuXHRcdHRoaXMub25JbnZhbGlkYXRlZCgoKSA9PiBjbGVhckludGVydmFsKGlkKSk7XG5cdFx0cmV0dXJuIGlkO1xuXHR9XG5cdC8qKlxuXHQqIFdyYXBwZXIgYXJvdW5kIGB3aW5kb3cuc2V0VGltZW91dGAgdGhhdCBhdXRvbWF0aWNhbGx5IGNsZWFycyB0aGUgaW50ZXJ2YWxcblx0KiB3aGVuIGludmFsaWRhdGVkLlxuXHQqXG5cdCogVGltZW91dHMgY2FuIGJlIGNsZWFyZWQgYnkgY2FsbGluZyB0aGUgbm9ybWFsIGBzZXRUaW1lb3V0YCBmdW5jdGlvbi5cblx0Ki9cblx0c2V0VGltZW91dChoYW5kbGVyLCB0aW1lb3V0KSB7XG5cdFx0Y29uc3QgaWQgPSBzZXRUaW1lb3V0KCgpID0+IHtcblx0XHRcdGlmICh0aGlzLmlzVmFsaWQpIGhhbmRsZXIoKTtcblx0XHR9LCB0aW1lb3V0KTtcblx0XHR0aGlzLm9uSW52YWxpZGF0ZWQoKCkgPT4gY2xlYXJUaW1lb3V0KGlkKSk7XG5cdFx0cmV0dXJuIGlkO1xuXHR9XG5cdC8qKlxuXHQqIFdyYXBwZXIgYXJvdW5kIGB3aW5kb3cucmVxdWVzdEFuaW1hdGlvbkZyYW1lYCB0aGF0IGF1dG9tYXRpY2FsbHkgY2FuY2Vsc1xuXHQqIHRoZSByZXF1ZXN0IHdoZW4gaW52YWxpZGF0ZWQuXG5cdCpcblx0KiBDYWxsYmFja3MgY2FuIGJlIGNhbmNlbGVkIGJ5IGNhbGxpbmcgdGhlIG5vcm1hbCBgY2FuY2VsQW5pbWF0aW9uRnJhbWVgXG5cdCogZnVuY3Rpb24uXG5cdCovXG5cdHJlcXVlc3RBbmltYXRpb25GcmFtZShjYWxsYmFjaykge1xuXHRcdGNvbnN0IGlkID0gcmVxdWVzdEFuaW1hdGlvbkZyYW1lKCguLi5hcmdzKSA9PiB7XG5cdFx0XHRpZiAodGhpcy5pc1ZhbGlkKSBjYWxsYmFjayguLi5hcmdzKTtcblx0XHR9KTtcblx0XHR0aGlzLm9uSW52YWxpZGF0ZWQoKCkgPT4gY2FuY2VsQW5pbWF0aW9uRnJhbWUoaWQpKTtcblx0XHRyZXR1cm4gaWQ7XG5cdH1cblx0LyoqXG5cdCogV3JhcHBlciBhcm91bmQgYHdpbmRvdy5yZXF1ZXN0SWRsZUNhbGxiYWNrYCB0aGF0IGF1dG9tYXRpY2FsbHkgY2FuY2VscyB0aGVcblx0KiByZXF1ZXN0IHdoZW4gaW52YWxpZGF0ZWQuXG5cdCpcblx0KiBDYWxsYmFja3MgY2FuIGJlIGNhbmNlbGVkIGJ5IGNhbGxpbmcgdGhlIG5vcm1hbCBgY2FuY2VsSWRsZUNhbGxiYWNrYFxuXHQqIGZ1bmN0aW9uLlxuXHQqL1xuXHRyZXF1ZXN0SWRsZUNhbGxiYWNrKGNhbGxiYWNrLCBvcHRpb25zKSB7XG5cdFx0Y29uc3QgaWQgPSByZXF1ZXN0SWRsZUNhbGxiYWNrKCguLi5hcmdzKSA9PiB7XG5cdFx0XHRpZiAoIXRoaXMuc2lnbmFsLmFib3J0ZWQpIGNhbGxiYWNrKC4uLmFyZ3MpO1xuXHRcdH0sIG9wdGlvbnMpO1xuXHRcdHRoaXMub25JbnZhbGlkYXRlZCgoKSA9PiBjYW5jZWxJZGxlQ2FsbGJhY2soaWQpKTtcblx0XHRyZXR1cm4gaWQ7XG5cdH1cblx0YWRkRXZlbnRMaXN0ZW5lcih0YXJnZXQsIHR5cGUsIGhhbmRsZXIsIG9wdGlvbnMpIHtcblx0XHRpZiAodHlwZSA9PT0gXCJ3eHQ6bG9jYXRpb25jaGFuZ2VcIikge1xuXHRcdFx0aWYgKHRoaXMuaXNWYWxpZCkgdGhpcy5sb2NhdGlvbldhdGNoZXIucnVuKCk7XG5cdFx0fVxuXHRcdHRhcmdldC5hZGRFdmVudExpc3RlbmVyPy4odHlwZS5zdGFydHNXaXRoKFwid3h0OlwiKSA/IGdldFVuaXF1ZUV2ZW50TmFtZSh0eXBlKSA6IHR5cGUsIGhhbmRsZXIsIHtcblx0XHRcdC4uLm9wdGlvbnMsXG5cdFx0XHRzaWduYWw6IHRoaXMuc2lnbmFsXG5cdFx0fSk7XG5cdH1cblx0LyoqXG5cdCogQGludGVybmFsXG5cdCogQWJvcnQgdGhlIGFib3J0IGNvbnRyb2xsZXIgYW5kIGV4ZWN1dGUgYWxsIGBvbkludmFsaWRhdGVkYCBsaXN0ZW5lcnMuXG5cdCovXG5cdG5vdGlmeUludmFsaWRhdGVkKCkge1xuXHRcdHRoaXMuYWJvcnQoXCJDb250ZW50IHNjcmlwdCBjb250ZXh0IGludmFsaWRhdGVkXCIpO1xuXHRcdGxvZ2dlci5kZWJ1ZyhgQ29udGVudCBzY3JpcHQgXCIke3RoaXMuY29udGVudFNjcmlwdE5hbWV9XCIgY29udGV4dCBpbnZhbGlkYXRlZGApO1xuXHR9XG5cdHN0b3BPbGRTY3JpcHRzKCkge1xuXHRcdGRvY3VtZW50LmRpc3BhdGNoRXZlbnQobmV3IEN1c3RvbUV2ZW50KENvbnRlbnRTY3JpcHRDb250ZXh0LlNDUklQVF9TVEFSVEVEX01FU1NBR0VfVFlQRSwgeyBkZXRhaWw6IHtcblx0XHRcdGNvbnRlbnRTY3JpcHROYW1lOiB0aGlzLmNvbnRlbnRTY3JpcHROYW1lLFxuXHRcdFx0bWVzc2FnZUlkOiB0aGlzLmlkXG5cdFx0fSB9KSk7XG5cdFx0aWYgKCF0aGlzLm9wdGlvbnM/Lm5vU2NyaXB0U3RhcnRlZFBvc3RNZXNzYWdlKSB3aW5kb3cucG9zdE1lc3NhZ2Uoe1xuXHRcdFx0dHlwZTogQ29udGVudFNjcmlwdENvbnRleHQuU0NSSVBUX1NUQVJURURfTUVTU0FHRV9UWVBFLFxuXHRcdFx0Y29udGVudFNjcmlwdE5hbWU6IHRoaXMuY29udGVudFNjcmlwdE5hbWUsXG5cdFx0XHRtZXNzYWdlSWQ6IHRoaXMuaWRcblx0XHR9LCBcIipcIik7XG5cdH1cblx0dmVyaWZ5U2NyaXB0U3RhcnRlZEV2ZW50KGV2ZW50KSB7XG5cdFx0Y29uc3QgaXNTYW1lQ29udGVudFNjcmlwdCA9IGV2ZW50LmRldGFpbD8uY29udGVudFNjcmlwdE5hbWUgPT09IHRoaXMuY29udGVudFNjcmlwdE5hbWU7XG5cdFx0Y29uc3QgaXNGcm9tU2VsZiA9IGV2ZW50LmRldGFpbD8ubWVzc2FnZUlkID09PSB0aGlzLmlkO1xuXHRcdHJldHVybiBpc1NhbWVDb250ZW50U2NyaXB0ICYmICFpc0Zyb21TZWxmO1xuXHR9XG5cdGxpc3RlbkZvck5ld2VyU2NyaXB0cygpIHtcblx0XHRjb25zdCBjYiA9IChldmVudCkgPT4ge1xuXHRcdFx0aWYgKCEoZXZlbnQgaW5zdGFuY2VvZiBDdXN0b21FdmVudCkgfHwgIXRoaXMudmVyaWZ5U2NyaXB0U3RhcnRlZEV2ZW50KGV2ZW50KSkgcmV0dXJuO1xuXHRcdFx0dGhpcy5ub3RpZnlJbnZhbGlkYXRlZCgpO1xuXHRcdH07XG5cdFx0ZG9jdW1lbnQuYWRkRXZlbnRMaXN0ZW5lcihDb250ZW50U2NyaXB0Q29udGV4dC5TQ1JJUFRfU1RBUlRFRF9NRVNTQUdFX1RZUEUsIGNiKTtcblx0XHR0aGlzLm9uSW52YWxpZGF0ZWQoKCkgPT4gZG9jdW1lbnQucmVtb3ZlRXZlbnRMaXN0ZW5lcihDb250ZW50U2NyaXB0Q29udGV4dC5TQ1JJUFRfU1RBUlRFRF9NRVNTQUdFX1RZUEUsIGNiKSk7XG5cdH1cbn07XG4vLyNlbmRyZWdpb25cbmV4cG9ydCB7IENvbnRlbnRTY3JpcHRDb250ZXh0IH07XG4iXSwieF9nb29nbGVfaWdub3JlTGlzdCI6WzAsNSw2LDcsOCw5LDEwXSwibWFwcGluZ3MiOiI7O0NBQ0EsU0FBUyxvQkFBb0IsWUFBWTtFQUN4QyxPQUFPO0NBQ1I7Ozs7Q0NFQSxJQUFhLG9CQUFvQjtFQUMvQjtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7Q0FDRjs7Q0FHQSxJQUFhLHNCQUFzQixDQUNqQyx3QkFDQSx5QkFDRjtDQW1DaUM7RUFDL0I7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0NBQ0YsRUFBRSxLQUFLLEdBQUc7Q0FHc0I7RUFDOUI7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7Q0FDRixFQUFFLEtBQUssR0FBRztDQUd5QjtFQUNqQztFQUNBO0VBQ0E7RUFDQTtFQUNBO0NBQ0YsRUFBRSxLQUFLLEdBQUc7Ozs7Ozs7Q0NoR1YsU0FBZ0IsZ0JBQTZCO0VBQzNDLE1BQU0sV0FBVyxPQUFPLFNBQVMsU0FBUyxZQUFZO0VBQ3RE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