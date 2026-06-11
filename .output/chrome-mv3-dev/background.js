var background = (function() {
	//#region node_modules/wxt/dist/utils/define-background.mjs
	function defineBackground(arg) {
		if (arg == null || typeof arg === "function") return { main: arg };
		return arg;
	}
	//#endregion
	//#region src/lib/utils/constants.ts
	/** Dataverse Web API base path */
	var DATAVERSE_API_PATH = "/api/data/v9.2";
	/** OData headers for Dataverse */
	var ODATA_HEADERS = {
		"Accept": "application/json",
		"Content-Type": "application/json; charset=utf-8",
		"OData-Version": "4.0",
		"OData-MaxVersion": "4.0",
		"Prefer": "odata.include-annotations=\"*\""
	};
	/** Table metadata fields to select */
	var TABLE_LIST_SELECT = [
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
	/** Attribute metadata fields to select */
	var ATTRIBUTE_SELECT = [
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
	/** Relationship fields to select */
	var RELATIONSHIP_SELECT = [
		"SchemaName",
		"ReferencingAttribute",
		"ReferencedEntity",
		"ReferencedEntityNavigationPropertyName",
		"ReferencingEntityNavigationPropertyName"
	].join(",");
	//#endregion
	//#region src/lib/api/dataverse-client.ts
	/**
	* Dataverse Web API client. All methods return ApiResult with full
	* request/response metadata for the inspector panel.
	*/
	var DataverseClient = class {
		environmentUrl;
		constructor(environmentUrl) {
			this.environmentUrl = environmentUrl;
		}
		get baseUrl() {
			return `${this.environmentUrl.replace(/\/$/, "")}${DATAVERSE_API_PATH}`;
		}
		async fetchTableList() {
			const url = `${this.baseUrl}/EntityDefinitions?$select=${TABLE_LIST_SELECT}`;
			const result = await this.request("GET", url);
			if (result.success && result.data) return {
				...result,
				data: result.data.value.map(mapTableSummary)
			};
			return result;
		}
		async fetchTableMetadata(tableName) {
			const attrUrl = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')?$expand=Attributes($select=${ATTRIBUTE_SELECT})&$select=${TABLE_LIST_SELECT}`;
			const attrResult = await this.request("GET", attrUrl);
			if (!attrResult.success || !attrResult.data) return attrResult;
			const relUrl = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')?$expand=ManyToOneRelationships($select=${RELATIONSHIP_SELECT})`;
			const relResult = await this.request("GET", relUrl);
			const lookupUrl = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')/Attributes/Microsoft.Dynamics.CRM.LookupAttributeMetadata?$select=LogicalName,SchemaName,Targets`;
			const lookupResult = await this.request("GET", lookupUrl);
			const summary = mapTableSummary(attrResult.data);
			const attributes = (attrResult.data.Attributes || []).map(mapAttribute);
			const relationships = relResult.success && relResult.data ? (relResult.data.ManyToOneRelationships || []).map(mapRelationship) : [];
			const lookups = lookupResult.success && lookupResult.data ? lookupResult.data.value.map(mapLookup) : [];
			return {
				success: true,
				data: {
					...summary,
					attributes,
					relationships,
					lookups
				},
				request: attrResult.request,
				response: attrResult.response
			};
		}
		async fetchPicklistOptions(tableName, attributeName) {
			const url = `${this.baseUrl}/EntityDefinitions(LogicalName='${tableName}')/Attributes(LogicalName='${attributeName}')/Microsoft.Dynamics.CRM.PicklistAttributeMetadata?$expand=OptionSet($select=Options)`;
			const result = await this.request("GET", url);
			if (result.success && result.data?.OptionSet?.Options) return {
				...result,
				data: result.data.OptionSet.Options.map((o) => ({
					value: o.Value,
					label: o.Label?.UserLocalizedLabel?.Label ?? String(o.Value),
					color: o.Color
				}))
			};
			return result;
		}
		async fetchRecord(collectionName, recordId, columns) {
			let url = `${this.baseUrl}/${collectionName}(${recordId})`;
			if (columns?.length) url += `?$select=${columns.join(",")}`;
			return this.request("GET", url);
		}
		async createRecord(collectionName, data) {
			const url = `${this.baseUrl}/${collectionName}`;
			return this.request("POST", url, data);
		}
		async updateRecord(collectionName, recordId, data) {
			const url = `${this.baseUrl}/${collectionName}(${recordId})`;
			return this.request("PATCH", url, data);
		}
		async deleteRecord(collectionName, recordId) {
			const url = `${this.baseUrl}/${collectionName}(${recordId})`;
			return this.request("DELETE", url);
		}
		async searchRecords(collectionName, searchField, searchTerm, selectFields, top = 10) {
			let url = `${this.baseUrl}/${collectionName}?$filter=contains(${searchField},'${encodeURIComponent(searchTerm)}')&$top=${top}`;
			if (selectFields?.length) url += `&$select=${selectFields.join(",")}`;
			const result = await this.request("GET", url);
			if (result.success && result.data) return {
				...result,
				data: result.data.value
			};
			return result;
		}
		async request(method, url, body) {
			const requestMeta = {
				method,
				url,
				headers: { ...ODATA_HEADERS },
				body: body ? JSON.stringify(body, null, 2) : void 0,
				timestamp: Date.now()
			};
			try {
				const fetchOptions = {
					method,
					headers: { ...ODATA_HEADERS },
					credentials: "include"
				};
				if (body && (method === "POST" || method === "PATCH" || method === "PUT")) fetchOptions.body = JSON.stringify(body);
				const startTime = performance.now();
				const response = await fetch(url, fetchOptions);
				const timing = Math.round(performance.now() - startTime);
				const responseHeaders = {};
				response.headers.forEach((v, k) => {
					responseHeaders[k] = v;
				});
				let responseBody = "";
				let data;
				if (response.status !== 204) {
					responseBody = await response.text();
					try {
						data = JSON.parse(responseBody);
					} catch {}
				}
				const responseMeta = {
					status: response.status,
					statusText: response.statusText,
					headers: responseHeaders,
					body: responseBody,
					timing
				};
				if (!response.ok) {
					let errorBody;
					try {
						errorBody = JSON.parse(responseBody);
					} catch {
						errorBody = responseBody;
					}
					const errObj = errorBody?.error;
					return {
						success: false,
						error: {
							code: String(errObj?.code ?? response.status),
							message: String(errObj?.message ?? response.statusText),
							innererror: errObj?.innererror,
							raw: errorBody
						},
						request: requestMeta,
						response: responseMeta
					};
				}
				if (method === "POST" && response.status === 201) {
					const entityId = response.headers.get("OData-EntityId");
					if (entityId && !data) {
						const match = entityId.match(/\(([0-9a-f-]{36})\)/i);
						if (match) data = { id: match[1] };
					}
				}
				return {
					success: true,
					data,
					request: requestMeta,
					response: responseMeta
				};
			} catch (err) {
				return {
					success: false,
					error: {
						code: "NETWORK_ERROR",
						message: err instanceof Error ? err.message : "Network request failed",
						raw: err
					},
					request: requestMeta
				};
			}
		}
	};
	function mapTableSummary(raw) {
		return {
			logicalName: raw.LogicalName,
			schemaName: raw.SchemaName,
			logicalCollectionName: raw.LogicalCollectionName,
			displayName: raw.DisplayName?.UserLocalizedLabel?.Label ?? raw.SchemaName,
			primaryIdAttribute: raw.PrimaryIdAttribute,
			primaryNameAttribute: raw.PrimaryNameAttribute,
			isCustomEntity: raw.IsCustomEntity,
			isActivity: raw.IsActivity,
			isIntersect: raw.IsIntersect
		};
	}
	function mapAttribute(raw) {
		return {
			logicalName: raw.LogicalName,
			schemaName: raw.SchemaName,
			attributeType: raw.AttributeType,
			displayName: raw.DisplayName?.UserLocalizedLabel?.Label ?? raw.SchemaName,
			requiredLevel: raw.RequiredLevel?.Value ?? "None",
			isValidForCreate: raw.IsValidForCreate,
			isValidForUpdate: raw.IsValidForUpdate,
			isValidForRead: raw.IsValidForRead,
			maxLength: raw.MaxLength,
			minValue: raw.MinValue,
			maxValue: raw.MaxValue,
			precision: raw.Precision,
			format: raw.Format,
			formatName: raw.FormatName?.Value,
			description: raw.Description?.UserLocalizedLabel?.Label
		};
	}
	function mapRelationship(raw) {
		return {
			schemaName: raw.SchemaName,
			referencingAttribute: raw.ReferencingAttribute,
			referencedEntity: raw.ReferencedEntity,
			referencedEntityNavigationPropertyName: raw.ReferencedEntityNavigationPropertyName,
			referencingEntityNavigationPropertyName: raw.ReferencingEntityNavigationPropertyName
		};
	}
	function mapLookup(raw) {
		return {
			logicalName: raw.LogicalName,
			schemaName: raw.SchemaName,
			targets: raw.Targets
		};
	}
	//#endregion
	//#region src/lib/api/metadata-service.ts
	var TABLE_LIST_CACHE_KEY = "ppdt_table_list";
	var TABLE_DETAIL_PREFIX = "ppdt_table_detail_";
	/**
	* Metadata service — cache-first approach using chrome.storage.local.
	* Caches are keyed by {environmentUrl, userId} with 24h TTL.
	*/
	var MetadataService = class {
		client;
		envKey;
		constructor(environmentUrl, userId) {
			this.client = new DataverseClient(environmentUrl);
			this.envKey = `${environmentUrl}:${userId ?? "anonymous"}`;
		}
		/**
		* Get the table list. Returns from cache if fresh, otherwise fetches.
		*/
		async getTableList(forceRefresh = false) {
			const cacheKey = `${TABLE_LIST_CACHE_KEY}_${this.envKey}`;
			if (!forceRefresh) {
				const cached = await this.getFromCache(cacheKey);
				if (cached) return cached;
			}
			const result = await this.client.fetchTableList();
			if (result.success && result.data) {
				const tables = result.data.filter((t) => !t.isIntersect).sort((a, b) => a.displayName.localeCompare(b.displayName));
				await this.setCache(cacheKey, tables);
				return tables;
			}
			throw new Error(result.error?.message ?? "Failed to fetch table list");
		}
		/**
		* Get detailed metadata for a specific table.
		*/
		async getTableDetail(tableName, forceRefresh = false) {
			const cacheKey = `${TABLE_DETAIL_PREFIX}${this.envKey}_${tableName}`;
			if (!forceRefresh) {
				const cached = await this.getFromCache(cacheKey);
				if (cached) return cached;
			}
			const result = await this.client.fetchTableMetadata(tableName);
			if (result.success && result.data) {
				await this.setCache(cacheKey, result.data);
				return result.data;
			}
			throw new Error(result.error?.message ?? `Failed to fetch metadata for ${tableName}`);
		}
		/**
		* Get the navigation property name for a lookup attribute.
		* This is the key value needed for @odata.bind URLs.
		*/
		async getNavigationProperty(tableName, lookupAttributeName) {
			return (await this.getTableDetail(tableName)).relationships.find((r) => r.referencingAttribute.toLowerCase() === lookupAttributeName.toLowerCase())?.referencedEntityNavigationPropertyName ?? null;
		}
		/**
		* Get the lookup targets for a lookup attribute.
		*/
		async getLookupTargets(tableName, lookupAttributeName) {
			return (await this.getTableDetail(tableName)).lookups.find((l) => l.logicalName.toLowerCase() === lookupAttributeName.toLowerCase())?.targets ?? [];
		}
		/**
		* Get the cache age for the table list.
		*/
		async getCacheAge() {
			const cacheKey = `${TABLE_LIST_CACHE_KEY}_${this.envKey}`;
			try {
				const entry = (await chrome.storage.local.get(cacheKey))[cacheKey];
				if (entry) return Date.now() - entry.timestamp;
			} catch {}
			return null;
		}
		/**
		* Clear all cached metadata for this environment.
		*/
		async clearCache() {
			try {
				const all = await chrome.storage.local.get(null);
				const keysToRemove = Object.keys(all).filter((k) => k.includes(this.envKey));
				if (keysToRemove.length > 0) await chrome.storage.local.remove(keysToRemove);
			} catch {}
		}
		async getFromCache(key) {
			try {
				const entry = (await chrome.storage.local.get(key))[key];
				if (entry && Date.now() - entry.timestamp < 864e5) return entry.data;
			} catch {}
			return null;
		}
		async setCache(key, data) {
			try {
				const entry = {
					data,
					timestamp: Date.now(),
					key
				};
				await chrome.storage.local.set({ [key]: entry });
			} catch {}
		}
	};
	//#endregion
	//#region src/entrypoints/background.ts
	var background_default = defineBackground(() => {
		const tabSurfaces = /* @__PURE__ */ new Map();
		const tabCsrfTokens = /* @__PURE__ */ new Map();
		const metadataServices = /* @__PURE__ */ new Map();
		function getMetadataService(envUrl, userId) {
			const key = `${envUrl}:${userId ?? ""}`;
			if (!metadataServices.has(key)) metadataServices.set(key, new MetadataService(envUrl, userId));
			return metadataServices.get(key);
		}
		function getDataverseClient(envUrl) {
			return new DataverseClient(envUrl);
		}
		chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
			const tabId = sender.tab?.id;
			switch (message.type) {
				case "SURFACE_DETECTED":
					if (tabId) {
						tabSurfaces.set(tabId, message.payload);
						const badgeText = message.payload.surface === "power-pages" ? "PP" : message.payload.surface === "model-driven" ? "MD" : "";
						const badgeColor = message.payload.surface === "power-pages" ? "#7c3aed" : message.payload.surface === "model-driven" ? "#2563eb" : "#6b7280";
						chrome.action.setBadgeText({
							text: badgeText,
							tabId
						});
						chrome.action.setBadgeBackgroundColor({
							color: badgeColor,
							tabId
						});
					}
					sendResponse({ success: true });
					return false;
				case "CSRF_TOKEN":
					if (tabId) tabCsrfTokens.set(tabId, message.payload);
					sendResponse({ success: true });
					return false;
				case "FETCH_TABLE_LIST": {
					const { environmentUrl, forceRefresh } = message.payload;
					getMetadataService(environmentUrl).getTableList(forceRefresh).then((tables) => sendResponse({
						success: true,
						data: tables
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "FETCH_TABLE_METADATA": {
					const { environmentUrl, tableName, forceRefresh } = message.payload;
					getMetadataService(environmentUrl).getTableDetail(tableName, forceRefresh).then((detail) => sendResponse({
						success: true,
						data: detail
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "FETCH_RECORD": {
					const { environmentUrl, collectionName, recordId, columns } = message.payload;
					getDataverseClient(environmentUrl).fetchRecord(collectionName, recordId, columns).then((result) => sendResponse({
						success: true,
						data: result
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "CREATE_RECORD": {
					const { environmentUrl, collectionName, data } = message.payload;
					getDataverseClient(environmentUrl).createRecord(collectionName, data).then((result) => sendResponse({
						success: true,
						data: result
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "UPDATE_RECORD": {
					const { environmentUrl, collectionName, recordId, data } = message.payload;
					getDataverseClient(environmentUrl).updateRecord(collectionName, recordId, data).then((result) => sendResponse({
						success: true,
						data: result
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "DELETE_RECORD": {
					const { environmentUrl, collectionName, recordId } = message.payload;
					getDataverseClient(environmentUrl).deleteRecord(collectionName, recordId).then((result) => sendResponse({
						success: true,
						data: result
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "SEARCH_RECORDS": {
					const { environmentUrl, collectionName, searchField, searchTerm, selectFields, top } = message.payload;
					getDataverseClient(environmentUrl).searchRecords(collectionName, searchField, searchTerm, selectFields, top).then((result) => sendResponse({
						success: true,
						data: result
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "REFRESH_CACHE": {
					const { environmentUrl } = message.payload;
					const service = getMetadataService(environmentUrl);
					service.clearCache().then(() => service.getTableList(true)).then((tables) => sendResponse({
						success: true,
						data: tables
					})).catch((err) => sendResponse({
						success: false,
						error: err.message
					}));
					return true;
				}
				case "GET_SURFACE_INFO": {
					const surface = tabSurfaces.get(message.payload.tabId);
					sendResponse({
						success: !!surface,
						data: surface ?? null
					});
					return false;
				}
				case "GET_CSRF_TOKEN": {
					const csrf = tabCsrfTokens.get(message.payload.tabId);
					sendResponse({
						success: !!csrf,
						data: csrf ?? null
					});
					return false;
				}
				default: return false;
			}
		});
		chrome.tabs.onRemoved.addListener((tabId) => {
			tabSurfaces.delete(tabId);
			tabCsrfTokens.delete(tabId);
		});
	});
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
	//#region node_modules/@webext-core/match-patterns/lib/index.js
	var _MatchPattern = class {
		constructor(matchPattern) {
			if (matchPattern === "<all_urls>") {
				this.isAllUrls = true;
				this.protocolMatches = [..._MatchPattern.PROTOCOLS];
				this.hostnameMatch = "*";
				this.pathnameMatch = "*";
			} else {
				const groups = /(.*):\/\/(.*?)(\/.*)/.exec(matchPattern);
				if (groups == null) throw new InvalidMatchPattern(matchPattern, "Incorrect format");
				const [_, protocol, hostname, pathname] = groups;
				validateProtocol(matchPattern, protocol);
				validateHostname(matchPattern, hostname);
				this.protocolMatches = protocol === "*" ? ["http", "https"] : [protocol];
				this.hostnameMatch = hostname;
				this.pathnameMatch = pathname;
			}
		}
		includes(url) {
			if (this.isAllUrls) return true;
			const u = typeof url === "string" ? new URL(url) : url instanceof Location ? new URL(url.href) : url;
			return !!this.protocolMatches.find((protocol) => {
				if (protocol === "http") return this.isHttpMatch(u);
				if (protocol === "https") return this.isHttpsMatch(u);
				if (protocol === "file") return this.isFileMatch(u);
				if (protocol === "ftp") return this.isFtpMatch(u);
				if (protocol === "urn") return this.isUrnMatch(u);
			});
		}
		isHttpMatch(url) {
			return url.protocol === "http:" && this.isHostPathMatch(url);
		}
		isHttpsMatch(url) {
			return url.protocol === "https:" && this.isHostPathMatch(url);
		}
		isHostPathMatch(url) {
			if (!this.hostnameMatch || !this.pathnameMatch) return false;
			const hostnameMatchRegexs = [this.convertPatternToRegex(this.hostnameMatch), this.convertPatternToRegex(this.hostnameMatch.replace(/^\*\./, ""))];
			const pathnameMatchRegex = this.convertPatternToRegex(this.pathnameMatch);
			return !!hostnameMatchRegexs.find((regex) => regex.test(url.hostname)) && pathnameMatchRegex.test(url.pathname);
		}
		isFileMatch(url) {
			throw Error("Not implemented: file:// pattern matching. Open a PR to add support");
		}
		isFtpMatch(url) {
			throw Error("Not implemented: ftp:// pattern matching. Open a PR to add support");
		}
		isUrnMatch(url) {
			throw Error("Not implemented: urn:// pattern matching. Open a PR to add support");
		}
		convertPatternToRegex(pattern) {
			const starsReplaced = this.escapeForRegex(pattern).replace(/\\\*/g, ".*");
			return RegExp(`^${starsReplaced}$`);
		}
		escapeForRegex(string) {
			return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		}
	};
	var MatchPattern = _MatchPattern;
	MatchPattern.PROTOCOLS = [
		"http",
		"https",
		"file",
		"ftp",
		"urn"
	];
	var InvalidMatchPattern = class extends Error {
		constructor(matchPattern, reason) {
			super(`Invalid match pattern "${matchPattern}": ${reason}`);
		}
	};
	function validateProtocol(matchPattern, protocol) {
		if (!MatchPattern.PROTOCOLS.includes(protocol) && protocol !== "*") throw new InvalidMatchPattern(matchPattern, `${protocol} not a valid protocol (${MatchPattern.PROTOCOLS.join(", ")})`);
	}
	function validateHostname(matchPattern, hostname) {
		if (hostname.includes(":")) throw new InvalidMatchPattern(matchPattern, `Hostname cannot include a port`);
		if (hostname.includes("*") && hostname.length > 1 && !hostname.startsWith("*.")) throw new InvalidMatchPattern(matchPattern, `If using a wildcard (*), it must go at the start of the hostname`);
	}
	//#endregion
	//#region \0virtual:wxt-background-entrypoint?D:/Personal/Timepass/Extension/src/entrypoints/background.ts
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
	var ws;
	/** Connect to the websocket and listen for messages. */
	function getDevServerWebSocket() {
		if (ws == null) {
			const serverUrl = "ws://localhost:3000";
			logger.debug("Connecting to dev server @", serverUrl);
			ws = new WebSocket(serverUrl, "vite-hmr");
			ws.addWxtEventListener = ws.addEventListener.bind(ws);
			ws.sendCustom = (event, payload) => ws?.send(JSON.stringify({
				type: "custom",
				event,
				payload
			}));
			ws.addEventListener("open", () => {
				logger.debug("Connected to dev server");
			});
			ws.addEventListener("close", () => {
				logger.debug("Disconnected from dev server");
			});
			ws.addEventListener("error", (event) => {
				logger.error("Failed to connect to dev server", event);
			});
			ws.addEventListener("message", (e) => {
				try {
					const message = JSON.parse(e.data);
					if (message.type === "custom") ws?.dispatchEvent(new CustomEvent(message.event, { detail: message.data }));
				} catch (err) {
					logger.error("Failed to handle message", err);
				}
			});
		}
		return ws;
	}
	/** https://developer.chrome.com/blog/longer-esw-lifetimes/ */
	function keepServiceWorkerAlive() {
		setInterval(async () => {
			await browser.runtime.getPlatformInfo();
		}, 5e3);
	}
	function reloadContentScript(payload) {
		if (browser.runtime.getManifest().manifest_version == 2) reloadContentScriptMv2(payload);
		else reloadContentScriptMv3(payload);
	}
	async function reloadContentScriptMv3({ registration, contentScript }) {
		if (registration === "runtime") await reloadRuntimeContentScriptMv3(contentScript);
		else await reloadManifestContentScriptMv3(contentScript);
	}
	async function reloadManifestContentScriptMv3(contentScript) {
		const id = `wxt:${contentScript.js[0]}`;
		logger.log("Reloading content script:", contentScript);
		const registered = await browser.scripting.getRegisteredContentScripts();
		logger.debug("Existing scripts:", registered);
		const existing = registered.find((cs) => cs.id === id);
		if (existing) {
			logger.debug("Updating content script", existing);
			await browser.scripting.updateContentScripts([{
				...contentScript,
				id,
				css: contentScript.css ?? []
			}]);
		} else {
			logger.debug("Registering new content script...");
			await browser.scripting.registerContentScripts([{
				...contentScript,
				id,
				css: contentScript.css ?? []
			}]);
		}
		await reloadTabsForContentScript(contentScript);
	}
	async function reloadRuntimeContentScriptMv3(contentScript) {
		logger.log("Reloading content script:", contentScript);
		const registered = await browser.scripting.getRegisteredContentScripts();
		logger.debug("Existing scripts:", registered);
		const matches = registered.filter((cs) => {
			const hasJs = contentScript.js?.find((js) => cs.js?.includes(js));
			const hasCss = contentScript.css?.find((css) => cs.css?.includes(css));
			return hasJs || hasCss;
		});
		if (matches.length === 0) {
			logger.log("Content script is not registered yet, nothing to reload", contentScript);
			return;
		}
		await browser.scripting.updateContentScripts(matches);
		await reloadTabsForContentScript(contentScript);
	}
	async function reloadTabsForContentScript(contentScript) {
		const allTabs = await browser.tabs.query({});
		const matchPatterns = contentScript.matches.map((match) => new MatchPattern(match));
		const matchingTabs = allTabs.filter((tab) => {
			const url = tab.url;
			if (!url) return false;
			return !!matchPatterns.find((pattern) => pattern.includes(url));
		});
		await Promise.all(matchingTabs.map(async (tab) => {
			try {
				await browser.tabs.reload(tab.id);
			} catch (err) {
				logger.warn("Failed to reload tab:", err);
			}
		}));
	}
	async function reloadContentScriptMv2(_payload) {
		throw Error("TODO: reloadContentScriptMv2");
	}
	try {
		const ws = getDevServerWebSocket();
		ws.addWxtEventListener("wxt:reload-extension", () => {
			browser.runtime.reload();
		});
		ws.addWxtEventListener("wxt:reload-content-script", (event) => {
			reloadContentScript(event.detail);
		});
		ws.addEventListener("open", () => ws.sendCustom("wxt:background-initialized"));
		keepServiceWorkerAlive();
	} catch (err) {
		logger.error("Failed to setup web socket connection with dev server", err);
	}
	browser.commands.onCommand.addListener((command) => {
		if (command === "wxt:reload-extension") browser.runtime.reload();
	});
	var result;
	try {
		result = background_default.main();
		if (result instanceof Promise) console.warn("The background's main() function return a promise, but it must be synchronous");
	} catch (err) {
		logger.error("The background crashed on startup!");
		throw err;
	}
	//#endregion
	return result;
})();

//# sourceMappingURL=data:application/json;charset=utf-8;base64,eyJ2ZXJzaW9uIjozLCJmaWxlIjoiYmFja2dyb3VuZC5qcyIsIm5hbWVzIjpbImJyb3dzZXIiXSwic291cmNlcyI6WyIuLi8uLi9ub2RlX21vZHVsZXMvd3h0L2Rpc3QvdXRpbHMvZGVmaW5lLWJhY2tncm91bmQubWpzIiwiLi4vLi4vc3JjL2xpYi91dGlscy9jb25zdGFudHMudHMiLCIuLi8uLi9zcmMvbGliL2FwaS9kYXRhdmVyc2UtY2xpZW50LnRzIiwiLi4vLi4vc3JjL2xpYi9hcGkvbWV0YWRhdGEtc2VydmljZS50cyIsIi4uLy4uL3NyYy9lbnRyeXBvaW50cy9iYWNrZ3JvdW5kLnRzIiwiLi4vLi4vbm9kZV9tb2R1bGVzL0B3eHQtZGV2L2Jyb3dzZXIvc3JjL2luZGV4Lm1qcyIsIi4uLy4uL25vZGVfbW9kdWxlcy93eHQvZGlzdC9icm93c2VyLm1qcyIsIi4uLy4uL25vZGVfbW9kdWxlcy9Ad2ViZXh0LWNvcmUvbWF0Y2gtcGF0dGVybnMvbGliL2luZGV4LmpzIl0sInNvdXJjZXNDb250ZW50IjpbIi8vI3JlZ2lvbiBzcmMvdXRpbHMvZGVmaW5lLWJhY2tncm91bmQudHNcbmZ1bmN0aW9uIGRlZmluZUJhY2tncm91bmQoYXJnKSB7XG5cdGlmIChhcmcgPT0gbnVsbCB8fCB0eXBlb2YgYXJnID09PSBcImZ1bmN0aW9uXCIpIHJldHVybiB7IG1haW46IGFyZyB9O1xuXHRyZXR1cm4gYXJnO1xufVxuLy8jZW5kcmVnaW9uXG5leHBvcnQgeyBkZWZpbmVCYWNrZ3JvdW5kIH07XG4iLCIvLyDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZBcbi8vIENvbnN0YW50cyDigJQgUmVnaW9uYWwgZG9tYWlucywgQVBJIHBhdGhzLCBkZWZhdWx0c1xuLy8g4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQXG5cbi8qKiBBbGwga25vd24gRGF0YXZlcnNlIHJlZ2lvbmFsIGRvbWFpbiBzdWZmaXhlcyAqL1xuZXhwb3J0IGNvbnN0IERBVEFWRVJTRV9ET01BSU5TID0gW1xuICAnY3JtLmR5bmFtaWNzLmNvbScsICAgICAvLyBOQU1cbiAgJ2NybTIuZHluYW1pY3MuY29tJywgICAgLy8gU0FNXG4gICdjcm0zLmR5bmFtaWNzLmNvbScsICAgIC8vIENBTlxuICAnY3JtNC5keW5hbWljcy5jb20nLCAgICAvLyBFVVJcbiAgJ2NybTUuZHluYW1pY3MuY29tJywgICAgLy8gQVBKXG4gICdjcm02LmR5bmFtaWNzLmNvbScsICAgIC8vIE9DRVxuICAnY3JtNy5keW5hbWljcy5jb20nLCAgICAvLyBKUE5cbiAgJ2NybTguZHluYW1pY3MuY29tJywgICAgLy8gSU5EXG4gICdjcm05LmR5bmFtaWNzLmNvbScsICAgIC8vIEdDQ1xuICAnY3JtMTEuZHluYW1pY3MuY29tJywgICAvLyBHQlJcbiAgJ2NybTEyLmR5bmFtaWNzLmNvbScsICAgLy8gRlJBXG4gICdjcm0xNC5keW5hbWljcy5jb20nLCAgIC8vIFpBRlxuICAnY3JtMTUuZHluYW1pY3MuY29tJywgICAvLyBVQUVcbiAgJ2NybTE2LmR5bmFtaWNzLmNvbScsICAgLy8gR0VSXG4gICdjcm0xNy5keW5hbWljcy5jb20nLCAgIC8vIENIRVxuICAnY3JtMTkuZHluYW1pY3MuY29tJywgICAvLyBOT1JcbiAgJ2NybTIwLmR5bmFtaWNzLmNvbScsICAgLy8gU0dQXG4gICdjcm0yMS5keW5hbWljcy5jb20nLCAgIC8vIEtPUlxuICAnZHluYW1pY3MudXMnLCAgICAgICAgICAvLyBHQ0MgSGlnaFxuICAnZHluYW1pY3MuY24nLCAgICAgICAgICAvLyBDaGluYVxuICAnbWljcm9zb2Z0ZHluYW1pY3MuZGUnLCAvLyBHZXJtYW55IChsZWdhY3kpXG5dIGFzIGNvbnN0O1xuXG4vKiogUG93ZXIgUGFnZXMgZG9tYWluIHN1ZmZpeGVzICovXG5leHBvcnQgY29uc3QgUE9XRVJfUEFHRVNfRE9NQUlOUyA9IFtcbiAgJ3Bvd2VyYXBwc3BvcnRhbHMuY29tJyxcbiAgJ21pY3Jvc29mdGNybXBvcnRhbHMuY29tJyxcbl0gYXMgY29uc3Q7XG5cbi8qKiBEYXRhdmVyc2UgV2ViIEFQSSBiYXNlIHBhdGggKi9cbmV4cG9ydCBjb25zdCBEQVRBVkVSU0VfQVBJX1BBVEggPSAnL2FwaS9kYXRhL3Y5LjInO1xuXG4vKiogUG93ZXIgUGFnZXMgV2ViIEFQSSBiYXNlIHBhdGggKi9cbmV4cG9ydCBjb25zdCBQT1dFUl9QQUdFU19BUElfUEFUSCA9ICcvX2FwaSc7XG5cbi8qKiBNZXRhZGF0YSBjYWNoZSBUVEwgaW4gbWlsbGlzZWNvbmRzICgyNCBob3VycykgKi9cbmV4cG9ydCBjb25zdCBNRVRBREFUQV9DQUNIRV9UVEwgPSAyNCAqIDYwICogNjAgKiAxMDAwO1xuXG4vKiogQ1NSRiB0b2tlbiBsaWtlbHktZXhwaXJlZCB0aHJlc2hvbGQgaW4gbWludXRlcyAqL1xuZXhwb3J0IGNvbnN0IENTUkZfRVhQSVJZX1RIUkVTSE9MRF9NSU5VVEVTID0gMjA7XG5cbi8qKiBNYXhpbXVtIG51bWJlciBvZiByZXF1ZXN0IGhpc3RvcnkgZW50cmllcyB0byBrZWVwICovXG5leHBvcnQgY29uc3QgTUFYX0hJU1RPUllfRU5UUklFUyA9IDIwMDtcblxuLyoqIE9EYXRhIGhlYWRlcnMgZm9yIERhdGF2ZXJzZSAqL1xuZXhwb3J0IGNvbnN0IE9EQVRBX0hFQURFUlMgPSB7XG4gICdBY2NlcHQnOiAnYXBwbGljYXRpb24vanNvbicsXG4gICdDb250ZW50LVR5cGUnOiAnYXBwbGljYXRpb24vanNvbjsgY2hhcnNldD11dGYtOCcsXG4gICdPRGF0YS1WZXJzaW9uJzogJzQuMCcsXG4gICdPRGF0YS1NYXhWZXJzaW9uJzogJzQuMCcsXG4gICdQcmVmZXInOiAnb2RhdGEuaW5jbHVkZS1hbm5vdGF0aW9ucz1cIipcIicsXG59IGFzIGNvbnN0O1xuXG4vKiogUG93ZXIgUGFnZXMgc3BlY2lmaWMgaGVhZGVycyAqL1xuZXhwb3J0IGNvbnN0IFBQX0hFQURFUlMgPSB7XG4gICdBY2NlcHQnOiAnYXBwbGljYXRpb24vanNvbicsXG4gICdDb250ZW50LVR5cGUnOiAnYXBwbGljYXRpb24vanNvbicsXG4gICdPRGF0YS1WZXJzaW9uJzogJzQuMCcsXG4gICdPRGF0YS1NYXhWZXJzaW9uJzogJzQuMCcsXG59IGFzIGNvbnN0O1xuXG4vKiogVGFibGUgbWV0YWRhdGEgZmllbGRzIHRvIHNlbGVjdCAqL1xuZXhwb3J0IGNvbnN0IFRBQkxFX0xJU1RfU0VMRUNUID0gW1xuICAnTG9naWNhbE5hbWUnLFxuICAnU2NoZW1hTmFtZScsXG4gICdMb2dpY2FsQ29sbGVjdGlvbk5hbWUnLFxuICAnRGlzcGxheU5hbWUnLFxuICAnUHJpbWFyeUlkQXR0cmlidXRlJyxcbiAgJ1ByaW1hcnlOYW1lQXR0cmlidXRlJyxcbiAgJ0lzQ3VzdG9tRW50aXR5JyxcbiAgJ0lzQWN0aXZpdHknLFxuICAnSXNJbnRlcnNlY3QnLFxuXS5qb2luKCcsJyk7XG5cbi8qKiBBdHRyaWJ1dGUgbWV0YWRhdGEgZmllbGRzIHRvIHNlbGVjdCAqL1xuZXhwb3J0IGNvbnN0IEFUVFJJQlVURV9TRUxFQ1QgPSBbXG4gICdMb2dpY2FsTmFtZScsXG4gICdTY2hlbWFOYW1lJyxcbiAgJ0F0dHJpYnV0ZVR5cGUnLFxuICAnRGlzcGxheU5hbWUnLFxuICAnUmVxdWlyZWRMZXZlbCcsXG4gICdJc1ZhbGlkRm9yQ3JlYXRlJyxcbiAgJ0lzVmFsaWRGb3JVcGRhdGUnLFxuICAnSXNWYWxpZEZvclJlYWQnLFxuICAnTWF4TGVuZ3RoJyxcbiAgJ01pblZhbHVlJyxcbiAgJ01heFZhbHVlJyxcbiAgJ1ByZWNpc2lvbicsXG4gICdGb3JtYXQnLFxuICAnRm9ybWF0TmFtZScsXG4gICdJbWVNb2RlJyxcbiAgJ0Rlc2NyaXB0aW9uJyxcbl0uam9pbignLCcpO1xuXG4vKiogUmVsYXRpb25zaGlwIGZpZWxkcyB0byBzZWxlY3QgKi9cbmV4cG9ydCBjb25zdCBSRUxBVElPTlNISVBfU0VMRUNUID0gW1xuICAnU2NoZW1hTmFtZScsXG4gICdSZWZlcmVuY2luZ0F0dHJpYnV0ZScsXG4gICdSZWZlcmVuY2VkRW50aXR5JyxcbiAgJ1JlZmVyZW5jZWRFbnRpdHlOYXZpZ2F0aW9uUHJvcGVydHlOYW1lJyxcbiAgJ1JlZmVyZW5jaW5nRW50aXR5TmF2aWdhdGlvblByb3BlcnR5TmFtZScsXG5dLmpvaW4oJywnKTtcbiIsIi8vIOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkFxuLy8gRGF0YXZlcnNlIFdlYiBBUEkgQ2xpZW50XG4vLyBVc2VkIGJ5IHRoZSBzZXJ2aWNlIHdvcmtlciBmb3IgY3Jvc3Mtb3JpZ2luIG1ldGFkYXRhICsgQ1JVRFxuLy8g4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQXG5cbmltcG9ydCB0eXBlIHtcbiAgQXBpUmVzdWx0LFxuICBSZXF1ZXN0TWV0YWRhdGEsXG4gIFJlc3BvbnNlTWV0YWRhdGEsXG4gIFRhYmxlU3VtbWFyeSxcbiAgVGFibGVEZXRhaWwsXG4gIEF0dHJpYnV0ZU1ldGFkYXRhLFxuICBSZWxhdGlvbnNoaXBNZXRhZGF0YSxcbiAgTG9va3VwTWV0YWRhdGEsXG4gIE9wdGlvbk1ldGFkYXRhLFxuICBSZWNvcmREYXRhLFxufSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB7XG4gIERBVEFWRVJTRV9BUElfUEFUSCxcbiAgVEFCTEVfTElTVF9TRUxFQ1QsXG4gIEFUVFJJQlVURV9TRUxFQ1QsXG4gIFJFTEFUSU9OU0hJUF9TRUxFQ1QsXG4gIE9EQVRBX0hFQURFUlMsXG59IGZyb20gJy4uL3V0aWxzL2NvbnN0YW50cyc7XG5cbi8qKlxuICogRGF0YXZlcnNlIFdlYiBBUEkgY2xpZW50LiBBbGwgbWV0aG9kcyByZXR1cm4gQXBpUmVzdWx0IHdpdGggZnVsbFxuICogcmVxdWVzdC9yZXNwb25zZSBtZXRhZGF0YSBmb3IgdGhlIGluc3BlY3RvciBwYW5lbC5cbiAqL1xuZXhwb3J0IGNsYXNzIERhdGF2ZXJzZUNsaWVudCB7XG4gIGNvbnN0cnVjdG9yKHByaXZhdGUgcmVhZG9ubHkgZW52aXJvbm1lbnRVcmw6IHN0cmluZykge31cblxuICBwcml2YXRlIGdldCBiYXNlVXJsKCk6IHN0cmluZyB7XG4gICAgcmV0dXJuIGAke3RoaXMuZW52aXJvbm1lbnRVcmwucmVwbGFjZSgvXFwvJC8sICcnKX0ke0RBVEFWRVJTRV9BUElfUEFUSH1gO1xuICB9XG5cbiAgLy8g4pSA4pSAIE1ldGFkYXRhIOKUgOKUgFxuXG4gIGFzeW5jIGZldGNoVGFibGVMaXN0KCk6IFByb21pc2U8QXBpUmVzdWx0PFRhYmxlU3VtbWFyeVtdPj4ge1xuICAgIGNvbnN0IHVybCA9IGAke3RoaXMuYmFzZVVybH0vRW50aXR5RGVmaW5pdGlvbnM/JHNlbGVjdD0ke1RBQkxFX0xJU1RfU0VMRUNUfWA7XG4gICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5yZXF1ZXN0PHsgdmFsdWU6IFJhd0VudGl0eURlZltdIH0+KCdHRVQnLCB1cmwpO1xuXG4gICAgaWYgKHJlc3VsdC5zdWNjZXNzICYmIHJlc3VsdC5kYXRhKSB7XG4gICAgICByZXR1cm4ge1xuICAgICAgICAuLi5yZXN1bHQsXG4gICAgICAgIGRhdGE6IHJlc3VsdC5kYXRhLnZhbHVlLm1hcChtYXBUYWJsZVN1bW1hcnkpLFxuICAgICAgfTtcbiAgICB9XG4gICAgcmV0dXJuIHJlc3VsdCBhcyB1bmtub3duIGFzIEFwaVJlc3VsdDxUYWJsZVN1bW1hcnlbXT47XG4gIH1cblxuICBhc3luYyBmZXRjaFRhYmxlTWV0YWRhdGEodGFibGVOYW1lOiBzdHJpbmcpOiBQcm9taXNlPEFwaVJlc3VsdDxUYWJsZURldGFpbD4+IHtcbiAgICAvLyBGZXRjaCBlbnRpdHkgZGVmaW5pdGlvbiB3aXRoIGF0dHJpYnV0ZXNcbiAgICBjb25zdCBhdHRyVXJsID0gYCR7dGhpcy5iYXNlVXJsfS9FbnRpdHlEZWZpbml0aW9ucyhMb2dpY2FsTmFtZT0nJHt0YWJsZU5hbWV9Jyk/JGV4cGFuZD1BdHRyaWJ1dGVzKCRzZWxlY3Q9JHtBVFRSSUJVVEVfU0VMRUNUfSkmJHNlbGVjdD0ke1RBQkxFX0xJU1RfU0VMRUNUfWA7XG4gICAgY29uc3QgYXR0clJlc3VsdCA9IGF3YWl0IHRoaXMucmVxdWVzdDxSYXdFbnRpdHlEZWZXaXRoQXR0cnM+KCdHRVQnLCBhdHRyVXJsKTtcblxuICAgIGlmICghYXR0clJlc3VsdC5zdWNjZXNzIHx8ICFhdHRyUmVzdWx0LmRhdGEpIHtcbiAgICAgIHJldHVybiBhdHRyUmVzdWx0IGFzIHVua25vd24gYXMgQXBpUmVzdWx0PFRhYmxlRGV0YWlsPjtcbiAgICB9XG5cbiAgICAvLyBGZXRjaCByZWxhdGlvbnNoaXBzXG4gICAgY29uc3QgcmVsVXJsID0gYCR7dGhpcy5iYXNlVXJsfS9FbnRpdHlEZWZpbml0aW9ucyhMb2dpY2FsTmFtZT0nJHt0YWJsZU5hbWV9Jyk/JGV4cGFuZD1NYW55VG9PbmVSZWxhdGlvbnNoaXBzKCRzZWxlY3Q9JHtSRUxBVElPTlNISVBfU0VMRUNUfSlgO1xuICAgIGNvbnN0IHJlbFJlc3VsdCA9IGF3YWl0IHRoaXMucmVxdWVzdDxSYXdFbnRpdHlEZWZXaXRoUmVscz4oJ0dFVCcsIHJlbFVybCk7XG5cbiAgICAvLyBGZXRjaCBsb29rdXAgbWV0YWRhdGFcbiAgICBjb25zdCBsb29rdXBVcmwgPSBgJHt0aGlzLmJhc2VVcmx9L0VudGl0eURlZmluaXRpb25zKExvZ2ljYWxOYW1lPScke3RhYmxlTmFtZX0nKS9BdHRyaWJ1dGVzL01pY3Jvc29mdC5EeW5hbWljcy5DUk0uTG9va3VwQXR0cmlidXRlTWV0YWRhdGE/JHNlbGVjdD1Mb2dpY2FsTmFtZSxTY2hlbWFOYW1lLFRhcmdldHNgO1xuICAgIGNvbnN0IGxvb2t1cFJlc3VsdCA9IGF3YWl0IHRoaXMucmVxdWVzdDx7IHZhbHVlOiBSYXdMb29rdXBBdHRyW10gfT4oJ0dFVCcsIGxvb2t1cFVybCk7XG5cbiAgICBjb25zdCBzdW1tYXJ5ID0gbWFwVGFibGVTdW1tYXJ5KGF0dHJSZXN1bHQuZGF0YSk7XG4gICAgY29uc3QgYXR0cmlidXRlcyA9IChhdHRyUmVzdWx0LmRhdGEuQXR0cmlidXRlcyB8fCBbXSkubWFwKG1hcEF0dHJpYnV0ZSk7XG4gICAgY29uc3QgcmVsYXRpb25zaGlwcyA9IHJlbFJlc3VsdC5zdWNjZXNzICYmIHJlbFJlc3VsdC5kYXRhXG4gICAgICA/IChyZWxSZXN1bHQuZGF0YS5NYW55VG9PbmVSZWxhdGlvbnNoaXBzIHx8IFtdKS5tYXAobWFwUmVsYXRpb25zaGlwKVxuICAgICAgOiBbXTtcbiAgICBjb25zdCBsb29rdXBzID0gbG9va3VwUmVzdWx0LnN1Y2Nlc3MgJiYgbG9va3VwUmVzdWx0LmRhdGFcbiAgICAgID8gbG9va3VwUmVzdWx0LmRhdGEudmFsdWUubWFwKG1hcExvb2t1cClcbiAgICAgIDogW107XG5cbiAgICByZXR1cm4ge1xuICAgICAgc3VjY2VzczogdHJ1ZSxcbiAgICAgIGRhdGE6IHsgLi4uc3VtbWFyeSwgYXR0cmlidXRlcywgcmVsYXRpb25zaGlwcywgbG9va3VwcyB9LFxuICAgICAgcmVxdWVzdDogYXR0clJlc3VsdC5yZXF1ZXN0LFxuICAgICAgcmVzcG9uc2U6IGF0dHJSZXN1bHQucmVzcG9uc2UsXG4gICAgfTtcbiAgfVxuXG4gIGFzeW5jIGZldGNoUGlja2xpc3RPcHRpb25zKHRhYmxlTmFtZTogc3RyaW5nLCBhdHRyaWJ1dGVOYW1lOiBzdHJpbmcpOiBQcm9taXNlPEFwaVJlc3VsdDxPcHRpb25NZXRhZGF0YVtdPj4ge1xuICAgIGNvbnN0IHVybCA9IGAke3RoaXMuYmFzZVVybH0vRW50aXR5RGVmaW5pdGlvbnMoTG9naWNhbE5hbWU9JyR7dGFibGVOYW1lfScpL0F0dHJpYnV0ZXMoTG9naWNhbE5hbWU9JyR7YXR0cmlidXRlTmFtZX0nKS9NaWNyb3NvZnQuRHluYW1pY3MuQ1JNLlBpY2tsaXN0QXR0cmlidXRlTWV0YWRhdGE/JGV4cGFuZD1PcHRpb25TZXQoJHNlbGVjdD1PcHRpb25zKWA7XG4gICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5yZXF1ZXN0PFJhd1BpY2tsaXN0TWV0YT4oJ0dFVCcsIHVybCk7XG5cbiAgICBpZiAocmVzdWx0LnN1Y2Nlc3MgJiYgcmVzdWx0LmRhdGE/Lk9wdGlvblNldD8uT3B0aW9ucykge1xuICAgICAgcmV0dXJuIHtcbiAgICAgICAgLi4ucmVzdWx0LFxuICAgICAgICBkYXRhOiByZXN1bHQuZGF0YS5PcHRpb25TZXQuT3B0aW9ucy5tYXAobyA9PiAoe1xuICAgICAgICAgIHZhbHVlOiBvLlZhbHVlLFxuICAgICAgICAgIGxhYmVsOiBvLkxhYmVsPy5Vc2VyTG9jYWxpemVkTGFiZWw/LkxhYmVsID8/IFN0cmluZyhvLlZhbHVlKSxcbiAgICAgICAgICBjb2xvcjogby5Db2xvcixcbiAgICAgICAgfSkpLFxuICAgICAgfTtcbiAgICB9XG4gICAgcmV0dXJuIHJlc3VsdCBhcyB1bmtub3duIGFzIEFwaVJlc3VsdDxPcHRpb25NZXRhZGF0YVtdPjtcbiAgfVxuXG4gIC8vIOKUgOKUgCBDUlVEIOKUgOKUgFxuXG4gIGFzeW5jIGZldGNoUmVjb3JkKFxuICAgIGNvbGxlY3Rpb25OYW1lOiBzdHJpbmcsXG4gICAgcmVjb3JkSWQ6IHN0cmluZyxcbiAgICBjb2x1bW5zPzogc3RyaW5nW11cbiAgKTogUHJvbWlzZTxBcGlSZXN1bHQ8UmVjb3JkRGF0YT4+IHtcbiAgICBsZXQgdXJsID0gYCR7dGhpcy5iYXNlVXJsfS8ke2NvbGxlY3Rpb25OYW1lfSgke3JlY29yZElkfSlgO1xuICAgIGlmIChjb2x1bW5zPy5sZW5ndGgpIHtcbiAgICAgIHVybCArPSBgPyRzZWxlY3Q9JHtjb2x1bW5zLmpvaW4oJywnKX1gO1xuICAgIH1cbiAgICByZXR1cm4gdGhpcy5yZXF1ZXN0PFJlY29yZERhdGE+KCdHRVQnLCB1cmwpO1xuICB9XG5cbiAgYXN5bmMgY3JlYXRlUmVjb3JkKFxuICAgIGNvbGxlY3Rpb25OYW1lOiBzdHJpbmcsXG4gICAgZGF0YTogUmVjb3JkRGF0YVxuICApOiBQcm9taXNlPEFwaVJlc3VsdDxSZWNvcmREYXRhPj4ge1xuICAgIGNvbnN0IHVybCA9IGAke3RoaXMuYmFzZVVybH0vJHtjb2xsZWN0aW9uTmFtZX1gO1xuICAgIHJldHVybiB0aGlzLnJlcXVlc3Q8UmVjb3JkRGF0YT4oJ1BPU1QnLCB1cmwsIGRhdGEpO1xuICB9XG5cbiAgYXN5bmMgdXBkYXRlUmVjb3JkKFxuICAgIGNvbGxlY3Rpb25OYW1lOiBzdHJpbmcsXG4gICAgcmVjb3JkSWQ6IHN0cmluZyxcbiAgICBkYXRhOiBSZWNvcmREYXRhXG4gICk6IFByb21pc2U8QXBpUmVzdWx0PHZvaWQ+PiB7XG4gICAgY29uc3QgdXJsID0gYCR7dGhpcy5iYXNlVXJsfS8ke2NvbGxlY3Rpb25OYW1lfSgke3JlY29yZElkfSlgO1xuICAgIHJldHVybiB0aGlzLnJlcXVlc3Q8dm9pZD4oJ1BBVENIJywgdXJsLCBkYXRhKTtcbiAgfVxuXG4gIGFzeW5jIGRlbGV0ZVJlY29yZChcbiAgICBjb2xsZWN0aW9uTmFtZTogc3RyaW5nLFxuICAgIHJlY29yZElkOiBzdHJpbmdcbiAgKTogUHJvbWlzZTxBcGlSZXN1bHQ8dm9pZD4+IHtcbiAgICBjb25zdCB1cmwgPSBgJHt0aGlzLmJhc2VVcmx9LyR7Y29sbGVjdGlvbk5hbWV9KCR7cmVjb3JkSWR9KWA7XG4gICAgcmV0dXJuIHRoaXMucmVxdWVzdDx2b2lkPignREVMRVRFJywgdXJsKTtcbiAgfVxuXG4gIGFzeW5jIHNlYXJjaFJlY29yZHMoXG4gICAgY29sbGVjdGlvbk5hbWU6IHN0cmluZyxcbiAgICBzZWFyY2hGaWVsZDogc3RyaW5nLFxuICAgIHNlYXJjaFRlcm06IHN0cmluZyxcbiAgICBzZWxlY3RGaWVsZHM/OiBzdHJpbmdbXSxcbiAgICB0b3A6IG51bWJlciA9IDEwXG4gICk6IFByb21pc2U8QXBpUmVzdWx0PFJlY29yZERhdGFbXT4+IHtcbiAgICBsZXQgdXJsID0gYCR7dGhpcy5iYXNlVXJsfS8ke2NvbGxlY3Rpb25OYW1lfT8kZmlsdGVyPWNvbnRhaW5zKCR7c2VhcmNoRmllbGR9LCcke2VuY29kZVVSSUNvbXBvbmVudChzZWFyY2hUZXJtKX0nKSYkdG9wPSR7dG9wfWA7XG4gICAgaWYgKHNlbGVjdEZpZWxkcz8ubGVuZ3RoKSB7XG4gICAgICB1cmwgKz0gYCYkc2VsZWN0PSR7c2VsZWN0RmllbGRzLmpvaW4oJywnKX1gO1xuICAgIH1cbiAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLnJlcXVlc3Q8eyB2YWx1ZTogUmVjb3JkRGF0YVtdIH0+KCdHRVQnLCB1cmwpO1xuICAgIGlmIChyZXN1bHQuc3VjY2VzcyAmJiByZXN1bHQuZGF0YSkge1xuICAgICAgcmV0dXJuIHsgLi4ucmVzdWx0LCBkYXRhOiByZXN1bHQuZGF0YS52YWx1ZSB9O1xuICAgIH1cbiAgICByZXR1cm4gcmVzdWx0IGFzIHVua25vd24gYXMgQXBpUmVzdWx0PFJlY29yZERhdGFbXT47XG4gIH1cblxuICAvLyDilIDilIAgQ29yZSBSZXF1ZXN0IOKUgOKUgFxuXG4gIHByaXZhdGUgYXN5bmMgcmVxdWVzdDxUPihcbiAgICBtZXRob2Q6IHN0cmluZyxcbiAgICB1cmw6IHN0cmluZyxcbiAgICBib2R5PzogdW5rbm93blxuICApOiBQcm9taXNlPEFwaVJlc3VsdDxUPj4ge1xuICAgIGNvbnN0IHJlcXVlc3RNZXRhOiBSZXF1ZXN0TWV0YWRhdGEgPSB7XG4gICAgICBtZXRob2QsXG4gICAgICB1cmwsXG4gICAgICBoZWFkZXJzOiB7IC4uLk9EQVRBX0hFQURFUlMgfSxcbiAgICAgIGJvZHk6IGJvZHkgPyBKU09OLnN0cmluZ2lmeShib2R5LCBudWxsLCAyKSA6IHVuZGVmaW5lZCxcbiAgICAgIHRpbWVzdGFtcDogRGF0ZS5ub3coKSxcbiAgICB9O1xuXG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGZldGNoT3B0aW9uczogUmVxdWVzdEluaXQgPSB7XG4gICAgICAgIG1ldGhvZCxcbiAgICAgICAgaGVhZGVyczogeyAuLi5PREFUQV9IRUFERVJTIH0sXG4gICAgICAgIGNyZWRlbnRpYWxzOiAnaW5jbHVkZScsXG4gICAgICB9O1xuXG4gICAgICBpZiAoYm9keSAmJiAobWV0aG9kID09PSAnUE9TVCcgfHwgbWV0aG9kID09PSAnUEFUQ0gnIHx8IG1ldGhvZCA9PT0gJ1BVVCcpKSB7XG4gICAgICAgIGZldGNoT3B0aW9ucy5ib2R5ID0gSlNPTi5zdHJpbmdpZnkoYm9keSk7XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IHN0YXJ0VGltZSA9IHBlcmZvcm1hbmNlLm5vdygpO1xuICAgICAgY29uc3QgcmVzcG9uc2UgPSBhd2FpdCBmZXRjaCh1cmwsIGZldGNoT3B0aW9ucyk7XG4gICAgICBjb25zdCB0aW1pbmcgPSBNYXRoLnJvdW5kKHBlcmZvcm1hbmNlLm5vdygpIC0gc3RhcnRUaW1lKTtcblxuICAgICAgY29uc3QgcmVzcG9uc2VIZWFkZXJzOiBSZWNvcmQ8c3RyaW5nLCBzdHJpbmc+ID0ge307XG4gICAgICByZXNwb25zZS5oZWFkZXJzLmZvckVhY2goKHYsIGspID0+IHsgcmVzcG9uc2VIZWFkZXJzW2tdID0gdjsgfSk7XG5cbiAgICAgIGxldCByZXNwb25zZUJvZHkgPSAnJztcbiAgICAgIGxldCBkYXRhOiBUIHwgdW5kZWZpbmVkO1xuXG4gICAgICBpZiAocmVzcG9uc2Uuc3RhdHVzICE9PSAyMDQpIHtcbiAgICAgICAgcmVzcG9uc2VCb2R5ID0gYXdhaXQgcmVzcG9uc2UudGV4dCgpO1xuICAgICAgICB0cnkge1xuICAgICAgICAgIGRhdGEgPSBKU09OLnBhcnNlKHJlc3BvbnNlQm9keSk7XG4gICAgICAgIH0gY2F0Y2gge1xuICAgICAgICAgIC8vIE5vbi1KU09OIHJlc3BvbnNlXG4gICAgICAgIH1cbiAgICAgIH1cblxuICAgICAgY29uc3QgcmVzcG9uc2VNZXRhOiBSZXNwb25zZU1ldGFkYXRhID0ge1xuICAgICAgICBzdGF0dXM6IHJlc3BvbnNlLnN0YXR1cyxcbiAgICAgICAgc3RhdHVzVGV4dDogcmVzcG9uc2Uuc3RhdHVzVGV4dCxcbiAgICAgICAgaGVhZGVyczogcmVzcG9uc2VIZWFkZXJzLFxuICAgICAgICBib2R5OiByZXNwb25zZUJvZHksXG4gICAgICAgIHRpbWluZyxcbiAgICAgIH07XG5cbiAgICAgIGlmICghcmVzcG9uc2Uub2spIHtcbiAgICAgICAgbGV0IGVycm9yQm9keTogdW5rbm93bjtcbiAgICAgICAgdHJ5IHsgZXJyb3JCb2R5ID0gSlNPTi5wYXJzZShyZXNwb25zZUJvZHkpOyB9IGNhdGNoIHsgZXJyb3JCb2R5ID0gcmVzcG9uc2VCb2R5OyB9XG5cbiAgICAgICAgY29uc3QgZXJyT2JqID0gKGVycm9yQm9keSBhcyBhbnkpPy5lcnJvcjtcbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICBzdWNjZXNzOiBmYWxzZSxcbiAgICAgICAgICBlcnJvcjoge1xuICAgICAgICAgICAgY29kZTogU3RyaW5nKGVyck9iaj8uY29kZSA/PyByZXNwb25zZS5zdGF0dXMpLFxuICAgICAgICAgICAgbWVzc2FnZTogU3RyaW5nKGVyck9iaj8ubWVzc2FnZSA/PyByZXNwb25zZS5zdGF0dXNUZXh0KSxcbiAgICAgICAgICAgIGlubmVyZXJyb3I6IGVyck9iaj8uaW5uZXJlcnJvcixcbiAgICAgICAgICAgIHJhdzogZXJyb3JCb2R5LFxuICAgICAgICAgIH0sXG4gICAgICAgICAgcmVxdWVzdDogcmVxdWVzdE1ldGEsXG4gICAgICAgICAgcmVzcG9uc2U6IHJlc3BvbnNlTWV0YSxcbiAgICAgICAgfTtcbiAgICAgIH1cblxuICAgICAgLy8gRm9yIFBPU1Qgd2l0aCAyMDEsIGV4dHJhY3QgdGhlIG5ldyByZWNvcmQgSUQgZnJvbSB0aGUgT0RhdGEtRW50aXR5SWQgaGVhZGVyXG4gICAgICBpZiAobWV0aG9kID09PSAnUE9TVCcgJiYgcmVzcG9uc2Uuc3RhdHVzID09PSAyMDEpIHtcbiAgICAgICAgY29uc3QgZW50aXR5SWQgPSByZXNwb25zZS5oZWFkZXJzLmdldCgnT0RhdGEtRW50aXR5SWQnKTtcbiAgICAgICAgaWYgKGVudGl0eUlkICYmICFkYXRhKSB7XG4gICAgICAgICAgY29uc3QgbWF0Y2ggPSBlbnRpdHlJZC5tYXRjaCgvXFwoKFswLTlhLWYtXXszNn0pXFwpL2kpO1xuICAgICAgICAgIGlmIChtYXRjaCkge1xuICAgICAgICAgICAgZGF0YSA9IHsgaWQ6IG1hdGNoWzFdIH0gYXMgdW5rbm93biBhcyBUO1xuICAgICAgICAgIH1cbiAgICAgICAgfVxuICAgICAgfVxuXG4gICAgICByZXR1cm4ge1xuICAgICAgICBzdWNjZXNzOiB0cnVlLFxuICAgICAgICBkYXRhLFxuICAgICAgICByZXF1ZXN0OiByZXF1ZXN0TWV0YSxcbiAgICAgICAgcmVzcG9uc2U6IHJlc3BvbnNlTWV0YSxcbiAgICAgIH07XG4gICAgfSBjYXRjaCAoZXJyKSB7XG4gICAgICByZXR1cm4ge1xuICAgICAgICBzdWNjZXNzOiBmYWxzZSxcbiAgICAgICAgZXJyb3I6IHtcbiAgICAgICAgICBjb2RlOiAnTkVUV09SS19FUlJPUicsXG4gICAgICAgICAgbWVzc2FnZTogZXJyIGluc3RhbmNlb2YgRXJyb3IgPyBlcnIubWVzc2FnZSA6ICdOZXR3b3JrIHJlcXVlc3QgZmFpbGVkJyxcbiAgICAgICAgICByYXc6IGVycixcbiAgICAgICAgfSxcbiAgICAgICAgcmVxdWVzdDogcmVxdWVzdE1ldGEsXG4gICAgICB9O1xuICAgIH1cbiAgfVxufVxuXG4vLyDilIDilIAgUmF3IHJlc3BvbnNlIHR5cGUgbWFwcGVycyDilIDilIBcblxuaW50ZXJmYWNlIFJhd0VudGl0eURlZiB7XG4gIExvZ2ljYWxOYW1lOiBzdHJpbmc7XG4gIFNjaGVtYU5hbWU6IHN0cmluZztcbiAgTG9naWNhbENvbGxlY3Rpb25OYW1lOiBzdHJpbmc7XG4gIERpc3BsYXlOYW1lOiB7IFVzZXJMb2NhbGl6ZWRMYWJlbD86IHsgTGFiZWw6IHN0cmluZyB9IH07XG4gIFByaW1hcnlJZEF0dHJpYnV0ZTogc3RyaW5nO1xuICBQcmltYXJ5TmFtZUF0dHJpYnV0ZTogc3RyaW5nO1xuICBJc0N1c3RvbUVudGl0eTogYm9vbGVhbjtcbiAgSXNBY3Rpdml0eTogYm9vbGVhbjtcbiAgSXNJbnRlcnNlY3Q6IGJvb2xlYW47XG59XG5cbmludGVyZmFjZSBSYXdFbnRpdHlEZWZXaXRoQXR0cnMgZXh0ZW5kcyBSYXdFbnRpdHlEZWYge1xuICBBdHRyaWJ1dGVzOiBSYXdBdHRyaWJ1dGVbXTtcbn1cblxuaW50ZXJmYWNlIFJhd0VudGl0eURlZldpdGhSZWxzIGV4dGVuZHMgUmF3RW50aXR5RGVmIHtcbiAgTWFueVRvT25lUmVsYXRpb25zaGlwczogUmF3UmVsYXRpb25zaGlwW107XG59XG5cbmludGVyZmFjZSBSYXdBdHRyaWJ1dGUge1xuICBMb2dpY2FsTmFtZTogc3RyaW5nO1xuICBTY2hlbWFOYW1lOiBzdHJpbmc7XG4gIEF0dHJpYnV0ZVR5cGU6IHN0cmluZztcbiAgRGlzcGxheU5hbWU6IHsgVXNlckxvY2FsaXplZExhYmVsPzogeyBMYWJlbDogc3RyaW5nIH0gfTtcbiAgUmVxdWlyZWRMZXZlbDogeyBWYWx1ZTogc3RyaW5nIH07XG4gIElzVmFsaWRGb3JDcmVhdGU6IGJvb2xlYW47XG4gIElzVmFsaWRGb3JVcGRhdGU6IGJvb2xlYW47XG4gIElzVmFsaWRGb3JSZWFkOiBib29sZWFuO1xuICBNYXhMZW5ndGg/OiBudW1iZXI7XG4gIE1pblZhbHVlPzogbnVtYmVyO1xuICBNYXhWYWx1ZT86IG51bWJlcjtcbiAgUHJlY2lzaW9uPzogbnVtYmVyO1xuICBGb3JtYXQ/OiBzdHJpbmc7XG4gIEZvcm1hdE5hbWU/OiB7IFZhbHVlOiBzdHJpbmcgfTtcbiAgRGVzY3JpcHRpb24/OiB7IFVzZXJMb2NhbGl6ZWRMYWJlbD86IHsgTGFiZWw6IHN0cmluZyB9IH07XG59XG5cbmludGVyZmFjZSBSYXdSZWxhdGlvbnNoaXAge1xuICBTY2hlbWFOYW1lOiBzdHJpbmc7XG4gIFJlZmVyZW5jaW5nQXR0cmlidXRlOiBzdHJpbmc7XG4gIFJlZmVyZW5jZWRFbnRpdHk6IHN0cmluZztcbiAgUmVmZXJlbmNlZEVudGl0eU5hdmlnYXRpb25Qcm9wZXJ0eU5hbWU6IHN0cmluZztcbiAgUmVmZXJlbmNpbmdFbnRpdHlOYXZpZ2F0aW9uUHJvcGVydHlOYW1lOiBzdHJpbmc7XG59XG5cbmludGVyZmFjZSBSYXdMb29rdXBBdHRyIHtcbiAgTG9naWNhbE5hbWU6IHN0cmluZztcbiAgU2NoZW1hTmFtZTogc3RyaW5nO1xuICBUYXJnZXRzOiBzdHJpbmdbXTtcbn1cblxuaW50ZXJmYWNlIFJhd1BpY2tsaXN0TWV0YSB7XG4gIE9wdGlvblNldDoge1xuICAgIE9wdGlvbnM6IEFycmF5PHtcbiAgICAgIFZhbHVlOiBudW1iZXI7XG4gICAgICBMYWJlbDogeyBVc2VyTG9jYWxpemVkTGFiZWw/OiB7IExhYmVsOiBzdHJpbmcgfSB9O1xuICAgICAgQ29sb3I/OiBzdHJpbmc7XG4gICAgfT47XG4gIH07XG59XG5cbmZ1bmN0aW9uIG1hcFRhYmxlU3VtbWFyeShyYXc6IFJhd0VudGl0eURlZik6IFRhYmxlU3VtbWFyeSB7XG4gIHJldHVybiB7XG4gICAgbG9naWNhbE5hbWU6IHJhdy5Mb2dpY2FsTmFtZSxcbiAgICBzY2hlbWFOYW1lOiByYXcuU2NoZW1hTmFtZSxcbiAgICBsb2dpY2FsQ29sbGVjdGlvbk5hbWU6IHJhdy5Mb2dpY2FsQ29sbGVjdGlvbk5hbWUsXG4gICAgZGlzcGxheU5hbWU6IHJhdy5EaXNwbGF5TmFtZT8uVXNlckxvY2FsaXplZExhYmVsPy5MYWJlbCA/PyByYXcuU2NoZW1hTmFtZSxcbiAgICBwcmltYXJ5SWRBdHRyaWJ1dGU6IHJhdy5QcmltYXJ5SWRBdHRyaWJ1dGUsXG4gICAgcHJpbWFyeU5hbWVBdHRyaWJ1dGU6IHJhdy5QcmltYXJ5TmFtZUF0dHJpYnV0ZSxcbiAgICBpc0N1c3RvbUVudGl0eTogcmF3LklzQ3VzdG9tRW50aXR5LFxuICAgIGlzQWN0aXZpdHk6IHJhdy5Jc0FjdGl2aXR5LFxuICAgIGlzSW50ZXJzZWN0OiByYXcuSXNJbnRlcnNlY3QsXG4gIH07XG59XG5cbmZ1bmN0aW9uIG1hcEF0dHJpYnV0ZShyYXc6IFJhd0F0dHJpYnV0ZSk6IEF0dHJpYnV0ZU1ldGFkYXRhIHtcbiAgcmV0dXJuIHtcbiAgICBsb2dpY2FsTmFtZTogcmF3LkxvZ2ljYWxOYW1lLFxuICAgIHNjaGVtYU5hbWU6IHJhdy5TY2hlbWFOYW1lLFxuICAgIGF0dHJpYnV0ZVR5cGU6IHJhdy5BdHRyaWJ1dGVUeXBlIGFzIEF0dHJpYnV0ZU1ldGFkYXRhWydhdHRyaWJ1dGVUeXBlJ10sXG4gICAgZGlzcGxheU5hbWU6IHJhdy5EaXNwbGF5TmFtZT8uVXNlckxvY2FsaXplZExhYmVsPy5MYWJlbCA/PyByYXcuU2NoZW1hTmFtZSxcbiAgICByZXF1aXJlZExldmVsOiByYXcuUmVxdWlyZWRMZXZlbD8uVmFsdWUgYXMgQXR0cmlidXRlTWV0YWRhdGFbJ3JlcXVpcmVkTGV2ZWwnXSA/PyAnTm9uZScsXG4gICAgaXNWYWxpZEZvckNyZWF0ZTogcmF3LklzVmFsaWRGb3JDcmVhdGUsXG4gICAgaXNWYWxpZEZvclVwZGF0ZTogcmF3LklzVmFsaWRGb3JVcGRhdGUsXG4gICAgaXNWYWxpZEZvclJlYWQ6IHJhdy5Jc1ZhbGlkRm9yUmVhZCxcbiAgICBtYXhMZW5ndGg6IHJhdy5NYXhMZW5ndGgsXG4gICAgbWluVmFsdWU6IHJhdy5NaW5WYWx1ZSxcbiAgICBtYXhWYWx1ZTogcmF3Lk1heFZhbHVlLFxuICAgIHByZWNpc2lvbjogcmF3LlByZWNpc2lvbixcbiAgICBmb3JtYXQ6IHJhdy5Gb3JtYXQsXG4gICAgZm9ybWF0TmFtZTogcmF3LkZvcm1hdE5hbWU/LlZhbHVlLFxuICAgIGRlc2NyaXB0aW9uOiByYXcuRGVzY3JpcHRpb24/LlVzZXJMb2NhbGl6ZWRMYWJlbD8uTGFiZWwsXG4gIH07XG59XG5cbmZ1bmN0aW9uIG1hcFJlbGF0aW9uc2hpcChyYXc6IFJhd1JlbGF0aW9uc2hpcCk6IFJlbGF0aW9uc2hpcE1ldGFkYXRhIHtcbiAgcmV0dXJuIHtcbiAgICBzY2hlbWFOYW1lOiByYXcuU2NoZW1hTmFtZSxcbiAgICByZWZlcmVuY2luZ0F0dHJpYnV0ZTogcmF3LlJlZmVyZW5jaW5nQXR0cmlidXRlLFxuICAgIHJlZmVyZW5jZWRFbnRpdHk6IHJhdy5SZWZlcmVuY2VkRW50aXR5LFxuICAgIHJlZmVyZW5jZWRFbnRpdHlOYXZpZ2F0aW9uUHJvcGVydHlOYW1lOiByYXcuUmVmZXJlbmNlZEVudGl0eU5hdmlnYXRpb25Qcm9wZXJ0eU5hbWUsXG4gICAgcmVmZXJlbmNpbmdFbnRpdHlOYXZpZ2F0aW9uUHJvcGVydHlOYW1lOiByYXcuUmVmZXJlbmNpbmdFbnRpdHlOYXZpZ2F0aW9uUHJvcGVydHlOYW1lLFxuICB9O1xufVxuXG5mdW5jdGlvbiBtYXBMb29rdXAocmF3OiBSYXdMb29rdXBBdHRyKTogTG9va3VwTWV0YWRhdGEge1xuICByZXR1cm4ge1xuICAgIGxvZ2ljYWxOYW1lOiByYXcuTG9naWNhbE5hbWUsXG4gICAgc2NoZW1hTmFtZTogcmF3LlNjaGVtYU5hbWUsXG4gICAgdGFyZ2V0czogcmF3LlRhcmdldHMsXG4gIH07XG59XG4iLCIvLyDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZDilZBcbi8vIE1ldGFkYXRhIFNlcnZpY2Ug4oCUIE9yY2hlc3RyYXRlcyBmZXRjaGluZyArIGNhY2hpbmdcbi8vIOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkFxuXG5pbXBvcnQgdHlwZSB7IFRhYmxlU3VtbWFyeSwgVGFibGVEZXRhaWwsIE1ldGFkYXRhQ2FjaGVLZXksIENhY2hlRW50cnkgfSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB7IERhdGF2ZXJzZUNsaWVudCB9IGZyb20gJy4vZGF0YXZlcnNlLWNsaWVudCc7XG5pbXBvcnQgeyBNRVRBREFUQV9DQUNIRV9UVEwgfSBmcm9tICcuLi91dGlscy9jb25zdGFudHMnO1xuXG5jb25zdCBUQUJMRV9MSVNUX0NBQ0hFX0tFWSA9ICdwcGR0X3RhYmxlX2xpc3QnO1xuY29uc3QgVEFCTEVfREVUQUlMX1BSRUZJWCA9ICdwcGR0X3RhYmxlX2RldGFpbF8nO1xuXG4vKipcbiAqIE1ldGFkYXRhIHNlcnZpY2Ug4oCUIGNhY2hlLWZpcnN0IGFwcHJvYWNoIHVzaW5nIGNocm9tZS5zdG9yYWdlLmxvY2FsLlxuICogQ2FjaGVzIGFyZSBrZXllZCBieSB7ZW52aXJvbm1lbnRVcmwsIHVzZXJJZH0gd2l0aCAyNGggVFRMLlxuICovXG5leHBvcnQgY2xhc3MgTWV0YWRhdGFTZXJ2aWNlIHtcbiAgcHJpdmF0ZSBjbGllbnQ6IERhdGF2ZXJzZUNsaWVudDtcbiAgcHJpdmF0ZSBlbnZLZXk6IHN0cmluZztcblxuICBjb25zdHJ1Y3RvcihlbnZpcm9ubWVudFVybDogc3RyaW5nLCB1c2VySWQ/OiBzdHJpbmcpIHtcbiAgICB0aGlzLmNsaWVudCA9IG5ldyBEYXRhdmVyc2VDbGllbnQoZW52aXJvbm1lbnRVcmwpO1xuICAgIHRoaXMuZW52S2V5ID0gYCR7ZW52aXJvbm1lbnRVcmx9OiR7dXNlcklkID8/ICdhbm9ueW1vdXMnfWA7XG4gIH1cblxuICAvKipcbiAgICogR2V0IHRoZSB0YWJsZSBsaXN0LiBSZXR1cm5zIGZyb20gY2FjaGUgaWYgZnJlc2gsIG90aGVyd2lzZSBmZXRjaGVzLlxuICAgKi9cbiAgYXN5bmMgZ2V0VGFibGVMaXN0KGZvcmNlUmVmcmVzaCA9IGZhbHNlKTogUHJvbWlzZTxUYWJsZVN1bW1hcnlbXT4ge1xuICAgIGNvbnN0IGNhY2hlS2V5ID0gYCR7VEFCTEVfTElTVF9DQUNIRV9LRVl9XyR7dGhpcy5lbnZLZXl9YDtcblxuICAgIGlmICghZm9yY2VSZWZyZXNoKSB7XG4gICAgICBjb25zdCBjYWNoZWQgPSBhd2FpdCB0aGlzLmdldEZyb21DYWNoZTxUYWJsZVN1bW1hcnlbXT4oY2FjaGVLZXkpO1xuICAgICAgaWYgKGNhY2hlZCkgcmV0dXJuIGNhY2hlZDtcbiAgICB9XG5cbiAgICBjb25zdCByZXN1bHQgPSBhd2FpdCB0aGlzLmNsaWVudC5mZXRjaFRhYmxlTGlzdCgpO1xuICAgIGlmIChyZXN1bHQuc3VjY2VzcyAmJiByZXN1bHQuZGF0YSkge1xuICAgICAgLy8gRmlsdGVyIG91dCBpbnRlcnNlY3Rpb24vc3lzdGVtLW9ubHkgdGFibGVzLCBzb3J0IGJ5IGRpc3BsYXkgbmFtZVxuICAgICAgY29uc3QgdGFibGVzID0gcmVzdWx0LmRhdGFcbiAgICAgICAgLmZpbHRlcih0ID0+ICF0LmlzSW50ZXJzZWN0KVxuICAgICAgICAuc29ydCgoYSwgYikgPT4gYS5kaXNwbGF5TmFtZS5sb2NhbGVDb21wYXJlKGIuZGlzcGxheU5hbWUpKTtcblxuICAgICAgYXdhaXQgdGhpcy5zZXRDYWNoZShjYWNoZUtleSwgdGFibGVzKTtcbiAgICAgIHJldHVybiB0YWJsZXM7XG4gICAgfVxuXG4gICAgdGhyb3cgbmV3IEVycm9yKHJlc3VsdC5lcnJvcj8ubWVzc2FnZSA/PyAnRmFpbGVkIHRvIGZldGNoIHRhYmxlIGxpc3QnKTtcbiAgfVxuXG4gIC8qKlxuICAgKiBHZXQgZGV0YWlsZWQgbWV0YWRhdGEgZm9yIGEgc3BlY2lmaWMgdGFibGUuXG4gICAqL1xuICBhc3luYyBnZXRUYWJsZURldGFpbCh0YWJsZU5hbWU6IHN0cmluZywgZm9yY2VSZWZyZXNoID0gZmFsc2UpOiBQcm9taXNlPFRhYmxlRGV0YWlsPiB7XG4gICAgY29uc3QgY2FjaGVLZXkgPSBgJHtUQUJMRV9ERVRBSUxfUFJFRklYfSR7dGhpcy5lbnZLZXl9XyR7dGFibGVOYW1lfWA7XG5cbiAgICBpZiAoIWZvcmNlUmVmcmVzaCkge1xuICAgICAgY29uc3QgY2FjaGVkID0gYXdhaXQgdGhpcy5nZXRGcm9tQ2FjaGU8VGFibGVEZXRhaWw+KGNhY2hlS2V5KTtcbiAgICAgIGlmIChjYWNoZWQpIHJldHVybiBjYWNoZWQ7XG4gICAgfVxuXG4gICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgdGhpcy5jbGllbnQuZmV0Y2hUYWJsZU1ldGFkYXRhKHRhYmxlTmFtZSk7XG4gICAgaWYgKHJlc3VsdC5zdWNjZXNzICYmIHJlc3VsdC5kYXRhKSB7XG4gICAgICBhd2FpdCB0aGlzLnNldENhY2hlKGNhY2hlS2V5LCByZXN1bHQuZGF0YSk7XG4gICAgICByZXR1cm4gcmVzdWx0LmRhdGE7XG4gICAgfVxuXG4gICAgdGhyb3cgbmV3IEVycm9yKHJlc3VsdC5lcnJvcj8ubWVzc2FnZSA/PyBgRmFpbGVkIHRvIGZldGNoIG1ldGFkYXRhIGZvciAke3RhYmxlTmFtZX1gKTtcbiAgfVxuXG4gIC8qKlxuICAgKiBHZXQgdGhlIG5hdmlnYXRpb24gcHJvcGVydHkgbmFtZSBmb3IgYSBsb29rdXAgYXR0cmlidXRlLlxuICAgKiBUaGlzIGlzIHRoZSBrZXkgdmFsdWUgbmVlZGVkIGZvciBAb2RhdGEuYmluZCBVUkxzLlxuICAgKi9cbiAgYXN5bmMgZ2V0TmF2aWdhdGlvblByb3BlcnR5KFxuICAgIHRhYmxlTmFtZTogc3RyaW5nLFxuICAgIGxvb2t1cEF0dHJpYnV0ZU5hbWU6IHN0cmluZ1xuICApOiBQcm9taXNlPHN0cmluZyB8IG51bGw+IHtcbiAgICBjb25zdCBkZXRhaWwgPSBhd2FpdCB0aGlzLmdldFRhYmxlRGV0YWlsKHRhYmxlTmFtZSk7XG4gICAgY29uc3QgcmVsID0gZGV0YWlsLnJlbGF0aW9uc2hpcHMuZmluZChcbiAgICAgIHIgPT4gci5yZWZlcmVuY2luZ0F0dHJpYnV0ZS50b0xvd2VyQ2FzZSgpID09PSBsb29rdXBBdHRyaWJ1dGVOYW1lLnRvTG93ZXJDYXNlKClcbiAgICApO1xuICAgIHJldHVybiByZWw/LnJlZmVyZW5jZWRFbnRpdHlOYXZpZ2F0aW9uUHJvcGVydHlOYW1lID8/IG51bGw7XG4gIH1cblxuICAvKipcbiAgICogR2V0IHRoZSBsb29rdXAgdGFyZ2V0cyBmb3IgYSBsb29rdXAgYXR0cmlidXRlLlxuICAgKi9cbiAgYXN5bmMgZ2V0TG9va3VwVGFyZ2V0cyhcbiAgICB0YWJsZU5hbWU6IHN0cmluZyxcbiAgICBsb29rdXBBdHRyaWJ1dGVOYW1lOiBzdHJpbmdcbiAgKTogUHJvbWlzZTxzdHJpbmdbXT4ge1xuICAgIGNvbnN0IGRldGFpbCA9IGF3YWl0IHRoaXMuZ2V0VGFibGVEZXRhaWwodGFibGVOYW1lKTtcbiAgICBjb25zdCBsb29rdXAgPSBkZXRhaWwubG9va3Vwcy5maW5kKFxuICAgICAgbCA9PiBsLmxvZ2ljYWxOYW1lLnRvTG93ZXJDYXNlKCkgPT09IGxvb2t1cEF0dHJpYnV0ZU5hbWUudG9Mb3dlckNhc2UoKVxuICAgICk7XG4gICAgcmV0dXJuIGxvb2t1cD8udGFyZ2V0cyA/PyBbXTtcbiAgfVxuXG4gIC8qKlxuICAgKiBHZXQgdGhlIGNhY2hlIGFnZSBmb3IgdGhlIHRhYmxlIGxpc3QuXG4gICAqL1xuICBhc3luYyBnZXRDYWNoZUFnZSgpOiBQcm9taXNlPG51bWJlciB8IG51bGw+IHtcbiAgICBjb25zdCBjYWNoZUtleSA9IGAke1RBQkxFX0xJU1RfQ0FDSEVfS0VZfV8ke3RoaXMuZW52S2V5fWA7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IGNocm9tZS5zdG9yYWdlLmxvY2FsLmdldChjYWNoZUtleSk7XG4gICAgICBjb25zdCBlbnRyeSA9IHJlc3VsdFtjYWNoZUtleV0gYXMgQ2FjaGVFbnRyeTx1bmtub3duPiB8IHVuZGVmaW5lZDtcbiAgICAgIGlmIChlbnRyeSkge1xuICAgICAgICByZXR1cm4gRGF0ZS5ub3coKSAtIGVudHJ5LnRpbWVzdGFtcDtcbiAgICAgIH1cbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIFN0b3JhZ2Ugbm90IGF2YWlsYWJsZVxuICAgIH1cbiAgICByZXR1cm4gbnVsbDtcbiAgfVxuXG4gIC8qKlxuICAgKiBDbGVhciBhbGwgY2FjaGVkIG1ldGFkYXRhIGZvciB0aGlzIGVudmlyb25tZW50LlxuICAgKi9cbiAgYXN5bmMgY2xlYXJDYWNoZSgpOiBQcm9taXNlPHZvaWQ+IHtcbiAgICB0cnkge1xuICAgICAgY29uc3QgYWxsID0gYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwuZ2V0KG51bGwpO1xuICAgICAgY29uc3Qga2V5c1RvUmVtb3ZlID0gT2JqZWN0LmtleXMoYWxsKS5maWx0ZXIoXG4gICAgICAgIGsgPT4gay5pbmNsdWRlcyh0aGlzLmVudktleSlcbiAgICAgICk7XG4gICAgICBpZiAoa2V5c1RvUmVtb3ZlLmxlbmd0aCA+IDApIHtcbiAgICAgICAgYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwucmVtb3ZlKGtleXNUb1JlbW92ZSk7XG4gICAgICB9XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBTdG9yYWdlIG5vdCBhdmFpbGFibGVcbiAgICB9XG4gIH1cblxuICAvLyDilIDilIAgQ2FjaGUgSGVscGVycyDilIDilIBcblxuICBwcml2YXRlIGFzeW5jIGdldEZyb21DYWNoZTxUPihrZXk6IHN0cmluZyk6IFByb21pc2U8VCB8IG51bGw+IHtcbiAgICB0cnkge1xuICAgICAgY29uc3QgcmVzdWx0ID0gYXdhaXQgY2hyb21lLnN0b3JhZ2UubG9jYWwuZ2V0KGtleSk7XG4gICAgICBjb25zdCBlbnRyeSA9IHJlc3VsdFtrZXldIGFzIENhY2hlRW50cnk8VD4gfCB1bmRlZmluZWQ7XG4gICAgICBpZiAoZW50cnkgJiYgRGF0ZS5ub3coKSAtIGVudHJ5LnRpbWVzdGFtcCA8IE1FVEFEQVRBX0NBQ0hFX1RUTCkge1xuICAgICAgICByZXR1cm4gZW50cnkuZGF0YTtcbiAgICAgIH1cbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIFN0b3JhZ2Ugbm90IGF2YWlsYWJsZSAoZS5nLiwgaW4gdW5pdCB0ZXN0cylcbiAgICB9XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIHNldENhY2hlPFQ+KGtleTogc3RyaW5nLCBkYXRhOiBUKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IGVudHJ5OiBDYWNoZUVudHJ5PFQ+ID0ge1xuICAgICAgICBkYXRhLFxuICAgICAgICB0aW1lc3RhbXA6IERhdGUubm93KCksXG4gICAgICAgIGtleSxcbiAgICAgIH07XG4gICAgICBhd2FpdCBjaHJvbWUuc3RvcmFnZS5sb2NhbC5zZXQoeyBba2V5XTogZW50cnkgfSk7XG4gICAgfSBjYXRjaCB7XG4gICAgICAvLyBTdG9yYWdlIG5vdCBhdmFpbGFibGVcbiAgICB9XG4gIH1cbn1cbiIsIi8vIOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkOKVkFxuLy8gU2VydmljZSBXb3JrZXIgKEJhY2tncm91bmQpIOKAlCBDcm9zcy1vcmlnaW4gZmV0Y2ggZW5naW5lXG4vLyBIYW5kbGVzIG1ldGFkYXRhIGZldGNoaW5nLCBDUlVEIHByb3h5aW5nLCBhbmQgY2FjaGUgbWFuYWdlbWVudFxuLy8g4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQ4pWQXG5cbmltcG9ydCB7IERhdGF2ZXJzZUNsaWVudCB9IGZyb20gJ0AvbGliL2FwaS9kYXRhdmVyc2UtY2xpZW50JztcbmltcG9ydCB7IE1ldGFkYXRhU2VydmljZSB9IGZyb20gJ0AvbGliL2FwaS9tZXRhZGF0YS1zZXJ2aWNlJztcbmltcG9ydCB0eXBlIHsgRXh0ZW5zaW9uTWVzc2FnZSB9IGZyb20gJ0AvbGliL21lc3NhZ2luZy9tZXNzYWdlcyc7XG5pbXBvcnQgdHlwZSB7IFN1cmZhY2VJbmZvLCBDc3JmVG9rZW5JbmZvIH0gZnJvbSAnQC9saWIvYXBpL3R5cGVzJztcblxuZXhwb3J0IGRlZmF1bHQgZGVmaW5lQmFja2dyb3VuZCgoKSA9PiB7XG4gIC8vIFRyYWNrIHN1cmZhY2UgaW5mbyBwZXIgdGFiXG4gIGNvbnN0IHRhYlN1cmZhY2VzID0gbmV3IE1hcDxudW1iZXIsIFN1cmZhY2VJbmZvPigpO1xuICBjb25zdCB0YWJDc3JmVG9rZW5zID0gbmV3IE1hcDxudW1iZXIsIENzcmZUb2tlbkluZm8+KCk7XG4gIGNvbnN0IG1ldGFkYXRhU2VydmljZXMgPSBuZXcgTWFwPHN0cmluZywgTWV0YWRhdGFTZXJ2aWNlPigpO1xuXG4gIGZ1bmN0aW9uIGdldE1ldGFkYXRhU2VydmljZShlbnZVcmw6IHN0cmluZywgdXNlcklkPzogc3RyaW5nKTogTWV0YWRhdGFTZXJ2aWNlIHtcbiAgICBjb25zdCBrZXkgPSBgJHtlbnZVcmx9OiR7dXNlcklkID8/ICcnfWA7XG4gICAgaWYgKCFtZXRhZGF0YVNlcnZpY2VzLmhhcyhrZXkpKSB7XG4gICAgICBtZXRhZGF0YVNlcnZpY2VzLnNldChrZXksIG5ldyBNZXRhZGF0YVNlcnZpY2UoZW52VXJsLCB1c2VySWQpKTtcbiAgICB9XG4gICAgcmV0dXJuIG1ldGFkYXRhU2VydmljZXMuZ2V0KGtleSkhO1xuICB9XG5cbiAgZnVuY3Rpb24gZ2V0RGF0YXZlcnNlQ2xpZW50KGVudlVybDogc3RyaW5nKTogRGF0YXZlcnNlQ2xpZW50IHtcbiAgICByZXR1cm4gbmV3IERhdGF2ZXJzZUNsaWVudChlbnZVcmwpO1xuICB9XG5cbiAgLy8gTGlzdGVuIGZvciBtZXNzYWdlc1xuICBjaHJvbWUucnVudGltZS5vbk1lc3NhZ2UuYWRkTGlzdGVuZXIoKG1lc3NhZ2U6IEV4dGVuc2lvbk1lc3NhZ2UsIHNlbmRlciwgc2VuZFJlc3BvbnNlKSA9PiB7XG4gICAgY29uc3QgdGFiSWQgPSBzZW5kZXIudGFiPy5pZDtcblxuICAgIHN3aXRjaCAobWVzc2FnZS50eXBlKSB7XG4gICAgICAvLyDilIDilIAgRnJvbSBDb250ZW50IFNjcmlwdCDilIDilIBcbiAgICAgIGNhc2UgJ1NVUkZBQ0VfREVURUNURUQnOiB7XG4gICAgICAgIGlmICh0YWJJZCkge1xuICAgICAgICAgIHRhYlN1cmZhY2VzLnNldCh0YWJJZCwgbWVzc2FnZS5wYXlsb2FkKTtcbiAgICAgICAgICAvLyBVcGRhdGUgZXh0ZW5zaW9uIGljb24gYmFkZ2VcbiAgICAgICAgICBjb25zdCBiYWRnZVRleHQgPSBtZXNzYWdlLnBheWxvYWQuc3VyZmFjZSA9PT0gJ3Bvd2VyLXBhZ2VzJyA/ICdQUCdcbiAgICAgICAgICAgIDogbWVzc2FnZS5wYXlsb2FkLnN1cmZhY2UgPT09ICdtb2RlbC1kcml2ZW4nID8gJ01EJyA6ICcnO1xuICAgICAgICAgIGNvbnN0IGJhZGdlQ29sb3IgPSBtZXNzYWdlLnBheWxvYWQuc3VyZmFjZSA9PT0gJ3Bvd2VyLXBhZ2VzJyA/ICcjN2MzYWVkJ1xuICAgICAgICAgICAgOiBtZXNzYWdlLnBheWxvYWQuc3VyZmFjZSA9PT0gJ21vZGVsLWRyaXZlbicgPyAnIzI1NjNlYicgOiAnIzZiNzI4MCc7XG5cbiAgICAgICAgICBjaHJvbWUuYWN0aW9uLnNldEJhZGdlVGV4dCh7IHRleHQ6IGJhZGdlVGV4dCwgdGFiSWQgfSk7XG4gICAgICAgICAgY2hyb21lLmFjdGlvbi5zZXRCYWRnZUJhY2tncm91bmRDb2xvcih7IGNvbG9yOiBiYWRnZUNvbG9yLCB0YWJJZCB9KTtcbiAgICAgICAgfVxuICAgICAgICBzZW5kUmVzcG9uc2UoeyBzdWNjZXNzOiB0cnVlIH0pO1xuICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgICB9XG5cbiAgICAgIGNhc2UgJ0NTUkZfVE9LRU4nOiB7XG4gICAgICAgIGlmICh0YWJJZCkge1xuICAgICAgICAgIHRhYkNzcmZUb2tlbnMuc2V0KHRhYklkLCBtZXNzYWdlLnBheWxvYWQpO1xuICAgICAgICB9XG4gICAgICAgIHNlbmRSZXNwb25zZSh7IHN1Y2Nlc3M6IHRydWUgfSk7XG4gICAgICAgIHJldHVybiBmYWxzZTtcbiAgICAgIH1cblxuICAgICAgLy8g4pSA4pSAIEZyb20gRGV2VG9vbHMgUGFuZWwg4pSA4pSAXG4gICAgICBjYXNlICdGRVRDSF9UQUJMRV9MSVNUJzoge1xuICAgICAgICBjb25zdCB7IGVudmlyb25tZW50VXJsLCBmb3JjZVJlZnJlc2ggfSA9IG1lc3NhZ2UucGF5bG9hZDtcbiAgICAgICAgY29uc3Qgc2VydmljZSA9IGdldE1ldGFkYXRhU2VydmljZShlbnZpcm9ubWVudFVybCk7XG4gICAgICAgIHNlcnZpY2UuZ2V0VGFibGVMaXN0KGZvcmNlUmVmcmVzaClcbiAgICAgICAgICAudGhlbih0YWJsZXMgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogdHJ1ZSwgZGF0YTogdGFibGVzIH0pKVxuICAgICAgICAgIC5jYXRjaChlcnIgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiBlcnIubWVzc2FnZSB9KSk7XG4gICAgICAgIHJldHVybiB0cnVlOyAvLyBBc3luY1xuICAgICAgfVxuXG4gICAgICBjYXNlICdGRVRDSF9UQUJMRV9NRVRBREFUQSc6IHtcbiAgICAgICAgY29uc3QgeyBlbnZpcm9ubWVudFVybCwgdGFibGVOYW1lLCBmb3JjZVJlZnJlc2ggfSA9IG1lc3NhZ2UucGF5bG9hZDtcbiAgICAgICAgY29uc3Qgc2VydmljZSA9IGdldE1ldGFkYXRhU2VydmljZShlbnZpcm9ubWVudFVybCk7XG4gICAgICAgIHNlcnZpY2UuZ2V0VGFibGVEZXRhaWwodGFibGVOYW1lLCBmb3JjZVJlZnJlc2gpXG4gICAgICAgICAgLnRoZW4oZGV0YWlsID0+IHNlbmRSZXNwb25zZSh7IHN1Y2Nlc3M6IHRydWUsIGRhdGE6IGRldGFpbCB9KSlcbiAgICAgICAgICAuY2F0Y2goZXJyID0+IHNlbmRSZXNwb25zZSh7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogZXJyLm1lc3NhZ2UgfSkpO1xuICAgICAgICByZXR1cm4gdHJ1ZTtcbiAgICAgIH1cblxuICAgICAgY2FzZSAnRkVUQ0hfUkVDT1JEJzoge1xuICAgICAgICBjb25zdCB7IGVudmlyb25tZW50VXJsLCBjb2xsZWN0aW9uTmFtZSwgcmVjb3JkSWQsIGNvbHVtbnMgfSA9IG1lc3NhZ2UucGF5bG9hZDtcbiAgICAgICAgY29uc3QgY2xpZW50ID0gZ2V0RGF0YXZlcnNlQ2xpZW50KGVudmlyb25tZW50VXJsKTtcbiAgICAgICAgY2xpZW50LmZldGNoUmVjb3JkKGNvbGxlY3Rpb25OYW1lLCByZWNvcmRJZCwgY29sdW1ucylcbiAgICAgICAgICAudGhlbihyZXN1bHQgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogdHJ1ZSwgZGF0YTogcmVzdWx0IH0pKVxuICAgICAgICAgIC5jYXRjaChlcnIgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiBlcnIubWVzc2FnZSB9KSk7XG4gICAgICAgIHJldHVybiB0cnVlO1xuICAgICAgfVxuXG4gICAgICBjYXNlICdDUkVBVEVfUkVDT1JEJzoge1xuICAgICAgICBjb25zdCB7IGVudmlyb25tZW50VXJsLCBjb2xsZWN0aW9uTmFtZSwgZGF0YSB9ID0gbWVzc2FnZS5wYXlsb2FkO1xuICAgICAgICBjb25zdCBjbGllbnQgPSBnZXREYXRhdmVyc2VDbGllbnQoZW52aXJvbm1lbnRVcmwpO1xuICAgICAgICBjbGllbnQuY3JlYXRlUmVjb3JkKGNvbGxlY3Rpb25OYW1lLCBkYXRhKVxuICAgICAgICAgIC50aGVuKHJlc3VsdCA9PiBzZW5kUmVzcG9uc2UoeyBzdWNjZXNzOiB0cnVlLCBkYXRhOiByZXN1bHQgfSkpXG4gICAgICAgICAgLmNhdGNoKGVyciA9PiBzZW5kUmVzcG9uc2UoeyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6IGVyci5tZXNzYWdlIH0pKTtcbiAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICB9XG5cbiAgICAgIGNhc2UgJ1VQREFURV9SRUNPUkQnOiB7XG4gICAgICAgIGNvbnN0IHsgZW52aXJvbm1lbnRVcmwsIGNvbGxlY3Rpb25OYW1lLCByZWNvcmRJZCwgZGF0YSB9ID0gbWVzc2FnZS5wYXlsb2FkO1xuICAgICAgICBjb25zdCBjbGllbnQgPSBnZXREYXRhdmVyc2VDbGllbnQoZW52aXJvbm1lbnRVcmwpO1xuICAgICAgICBjbGllbnQudXBkYXRlUmVjb3JkKGNvbGxlY3Rpb25OYW1lLCByZWNvcmRJZCwgZGF0YSlcbiAgICAgICAgICAudGhlbihyZXN1bHQgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogdHJ1ZSwgZGF0YTogcmVzdWx0IH0pKVxuICAgICAgICAgIC5jYXRjaChlcnIgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiBlcnIubWVzc2FnZSB9KSk7XG4gICAgICAgIHJldHVybiB0cnVlO1xuICAgICAgfVxuXG4gICAgICBjYXNlICdERUxFVEVfUkVDT1JEJzoge1xuICAgICAgICBjb25zdCB7IGVudmlyb25tZW50VXJsLCBjb2xsZWN0aW9uTmFtZSwgcmVjb3JkSWQgfSA9IG1lc3NhZ2UucGF5bG9hZDtcbiAgICAgICAgY29uc3QgY2xpZW50ID0gZ2V0RGF0YXZlcnNlQ2xpZW50KGVudmlyb25tZW50VXJsKTtcbiAgICAgICAgY2xpZW50LmRlbGV0ZVJlY29yZChjb2xsZWN0aW9uTmFtZSwgcmVjb3JkSWQpXG4gICAgICAgICAgLnRoZW4ocmVzdWx0ID0+IHNlbmRSZXNwb25zZSh7IHN1Y2Nlc3M6IHRydWUsIGRhdGE6IHJlc3VsdCB9KSlcbiAgICAgICAgICAuY2F0Y2goZXJyID0+IHNlbmRSZXNwb25zZSh7IHN1Y2Nlc3M6IGZhbHNlLCBlcnJvcjogZXJyLm1lc3NhZ2UgfSkpO1xuICAgICAgICByZXR1cm4gdHJ1ZTtcbiAgICAgIH1cblxuICAgICAgY2FzZSAnU0VBUkNIX1JFQ09SRFMnOiB7XG4gICAgICAgIGNvbnN0IHsgZW52aXJvbm1lbnRVcmwsIGNvbGxlY3Rpb25OYW1lLCBzZWFyY2hGaWVsZCwgc2VhcmNoVGVybSwgc2VsZWN0RmllbGRzLCB0b3AgfSA9IG1lc3NhZ2UucGF5bG9hZDtcbiAgICAgICAgY29uc3QgY2xpZW50ID0gZ2V0RGF0YXZlcnNlQ2xpZW50KGVudmlyb25tZW50VXJsKTtcbiAgICAgICAgY2xpZW50LnNlYXJjaFJlY29yZHMoY29sbGVjdGlvbk5hbWUsIHNlYXJjaEZpZWxkLCBzZWFyY2hUZXJtLCBzZWxlY3RGaWVsZHMsIHRvcClcbiAgICAgICAgICAudGhlbihyZXN1bHQgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogdHJ1ZSwgZGF0YTogcmVzdWx0IH0pKVxuICAgICAgICAgIC5jYXRjaChlcnIgPT4gc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogZmFsc2UsIGVycm9yOiBlcnIubWVzc2FnZSB9KSk7XG4gICAgICAgIHJldHVybiB0cnVlO1xuICAgICAgfVxuXG4gICAgICBjYXNlICdSRUZSRVNIX0NBQ0hFJzoge1xuICAgICAgICBjb25zdCB7IGVudmlyb25tZW50VXJsIH0gPSBtZXNzYWdlLnBheWxvYWQ7XG4gICAgICAgIGNvbnN0IHNlcnZpY2UgPSBnZXRNZXRhZGF0YVNlcnZpY2UoZW52aXJvbm1lbnRVcmwpO1xuICAgICAgICBzZXJ2aWNlLmNsZWFyQ2FjaGUoKVxuICAgICAgICAgIC50aGVuKCgpID0+IHNlcnZpY2UuZ2V0VGFibGVMaXN0KHRydWUpKVxuICAgICAgICAgIC50aGVuKHRhYmxlcyA9PiBzZW5kUmVzcG9uc2UoeyBzdWNjZXNzOiB0cnVlLCBkYXRhOiB0YWJsZXMgfSkpXG4gICAgICAgICAgLmNhdGNoKGVyciA9PiBzZW5kUmVzcG9uc2UoeyBzdWNjZXNzOiBmYWxzZSwgZXJyb3I6IGVyci5tZXNzYWdlIH0pKTtcbiAgICAgICAgcmV0dXJuIHRydWU7XG4gICAgICB9XG5cbiAgICAgIGNhc2UgJ0dFVF9TVVJGQUNFX0lORk8nOiB7XG4gICAgICAgIGNvbnN0IHN1cmZhY2UgPSB0YWJTdXJmYWNlcy5nZXQobWVzc2FnZS5wYXlsb2FkLnRhYklkKTtcbiAgICAgICAgc2VuZFJlc3BvbnNlKHsgc3VjY2VzczogISFzdXJmYWNlLCBkYXRhOiBzdXJmYWNlID8/IG51bGwgfSk7XG4gICAgICAgIHJldHVybiBmYWxzZTtcbiAgICAgIH1cblxuICAgICAgY2FzZSAnR0VUX0NTUkZfVE9LRU4nOiB7XG4gICAgICAgIGNvbnN0IGNzcmYgPSB0YWJDc3JmVG9rZW5zLmdldChtZXNzYWdlLnBheWxvYWQudGFiSWQpO1xuICAgICAgICBzZW5kUmVzcG9uc2UoeyBzdWNjZXNzOiAhIWNzcmYsIGRhdGE6IGNzcmYgPz8gbnVsbCB9KTtcbiAgICAgICAgcmV0dXJuIGZhbHNlO1xuICAgICAgfVxuXG4gICAgICBkZWZhdWx0OlxuICAgICAgICByZXR1cm4gZmFsc2U7XG4gICAgfVxuICB9KTtcblxuICAvLyBDbGVhbiB1cCB3aGVuIHRhYnMgY2xvc2VcbiAgY2hyb21lLnRhYnMub25SZW1vdmVkLmFkZExpc3RlbmVyKCh0YWJJZCkgPT4ge1xuICAgIHRhYlN1cmZhY2VzLmRlbGV0ZSh0YWJJZCk7XG4gICAgdGFiQ3NyZlRva2Vucy5kZWxldGUodGFiSWQpO1xuICB9KTtcbn0pO1xuIiwiLy8gI3JlZ2lvbiBzbmlwcGV0XG5leHBvcnQgY29uc3QgYnJvd3NlciA9IGdsb2JhbFRoaXMuYnJvd3Nlcj8ucnVudGltZT8uaWRcbiAgPyBnbG9iYWxUaGlzLmJyb3dzZXJcbiAgOiBnbG9iYWxUaGlzLmNocm9tZTtcbi8vICNlbmRyZWdpb24gc25pcHBldFxuIiwiaW1wb3J0IHsgYnJvd3NlciBhcyBicm93c2VyJDEgfSBmcm9tIFwiQHd4dC1kZXYvYnJvd3NlclwiO1xuLy8jcmVnaW9uIHNyYy9icm93c2VyLnRzXG4vKipcbiogQ29udGFpbnMgdGhlIGBicm93c2VyYCBleHBvcnQgd2hpY2ggeW91IHNob3VsZCB1c2UgdG8gYWNjZXNzIHRoZSBleHRlbnNpb25cbiogQVBJcyBpbiB5b3VyIHByb2plY3Q6XG4qXG4qIGBgYHRzXG4qIGltcG9ydCB7IGJyb3dzZXIgfSBmcm9tICd3eHQvYnJvd3Nlcic7XG4qXG4qIGJyb3dzZXIucnVudGltZS5vbkluc3RhbGxlZC5hZGRMaXN0ZW5lcigoKSA9PiB7XG4qICAgLy8gLi4uXG4qIH0pO1xuKiBgYGBcbipcbiogQG1vZHVsZSB3eHQvYnJvd3NlclxuKi9cbmNvbnN0IGJyb3dzZXIgPSBicm93c2VyJDE7XG4vLyNlbmRyZWdpb25cbmV4cG9ydCB7IGJyb3dzZXIgfTtcbiIsIi8vIHNyYy9pbmRleC50c1xudmFyIF9NYXRjaFBhdHRlcm4gPSBjbGFzcyB7XG4gIGNvbnN0cnVjdG9yKG1hdGNoUGF0dGVybikge1xuICAgIGlmIChtYXRjaFBhdHRlcm4gPT09IFwiPGFsbF91cmxzPlwiKSB7XG4gICAgICB0aGlzLmlzQWxsVXJscyA9IHRydWU7XG4gICAgICB0aGlzLnByb3RvY29sTWF0Y2hlcyA9IFsuLi5fTWF0Y2hQYXR0ZXJuLlBST1RPQ09MU107XG4gICAgICB0aGlzLmhvc3RuYW1lTWF0Y2ggPSBcIipcIjtcbiAgICAgIHRoaXMucGF0aG5hbWVNYXRjaCA9IFwiKlwiO1xuICAgIH0gZWxzZSB7XG4gICAgICBjb25zdCBncm91cHMgPSAvKC4qKTpcXC9cXC8oLio/KShcXC8uKikvLmV4ZWMobWF0Y2hQYXR0ZXJuKTtcbiAgICAgIGlmIChncm91cHMgPT0gbnVsbClcbiAgICAgICAgdGhyb3cgbmV3IEludmFsaWRNYXRjaFBhdHRlcm4obWF0Y2hQYXR0ZXJuLCBcIkluY29ycmVjdCBmb3JtYXRcIik7XG4gICAgICBjb25zdCBbXywgcHJvdG9jb2wsIGhvc3RuYW1lLCBwYXRobmFtZV0gPSBncm91cHM7XG4gICAgICB2YWxpZGF0ZVByb3RvY29sKG1hdGNoUGF0dGVybiwgcHJvdG9jb2wpO1xuICAgICAgdmFsaWRhdGVIb3N0bmFtZShtYXRjaFBhdHRlcm4sIGhvc3RuYW1lKTtcbiAgICAgIHZhbGlkYXRlUGF0aG5hbWUobWF0Y2hQYXR0ZXJuLCBwYXRobmFtZSk7XG4gICAgICB0aGlzLnByb3RvY29sTWF0Y2hlcyA9IHByb3RvY29sID09PSBcIipcIiA/IFtcImh0dHBcIiwgXCJodHRwc1wiXSA6IFtwcm90b2NvbF07XG4gICAgICB0aGlzLmhvc3RuYW1lTWF0Y2ggPSBob3N0bmFtZTtcbiAgICAgIHRoaXMucGF0aG5hbWVNYXRjaCA9IHBhdGhuYW1lO1xuICAgIH1cbiAgfVxuICBpbmNsdWRlcyh1cmwpIHtcbiAgICBpZiAodGhpcy5pc0FsbFVybHMpXG4gICAgICByZXR1cm4gdHJ1ZTtcbiAgICBjb25zdCB1ID0gdHlwZW9mIHVybCA9PT0gXCJzdHJpbmdcIiA/IG5ldyBVUkwodXJsKSA6IHVybCBpbnN0YW5jZW9mIExvY2F0aW9uID8gbmV3IFVSTCh1cmwuaHJlZikgOiB1cmw7XG4gICAgcmV0dXJuICEhdGhpcy5wcm90b2NvbE1hdGNoZXMuZmluZCgocHJvdG9jb2wpID0+IHtcbiAgICAgIGlmIChwcm90b2NvbCA9PT0gXCJodHRwXCIpXG4gICAgICAgIHJldHVybiB0aGlzLmlzSHR0cE1hdGNoKHUpO1xuICAgICAgaWYgKHByb3RvY29sID09PSBcImh0dHBzXCIpXG4gICAgICAgIHJldHVybiB0aGlzLmlzSHR0cHNNYXRjaCh1KTtcbiAgICAgIGlmIChwcm90b2NvbCA9PT0gXCJmaWxlXCIpXG4gICAgICAgIHJldHVybiB0aGlzLmlzRmlsZU1hdGNoKHUpO1xuICAgICAgaWYgKHByb3RvY29sID09PSBcImZ0cFwiKVxuICAgICAgICByZXR1cm4gdGhpcy5pc0Z0cE1hdGNoKHUpO1xuICAgICAgaWYgKHByb3RvY29sID09PSBcInVyblwiKVxuICAgICAgICByZXR1cm4gdGhpcy5pc1Vybk1hdGNoKHUpO1xuICAgIH0pO1xuICB9XG4gIGlzSHR0cE1hdGNoKHVybCkge1xuICAgIHJldHVybiB1cmwucHJvdG9jb2wgPT09IFwiaHR0cDpcIiAmJiB0aGlzLmlzSG9zdFBhdGhNYXRjaCh1cmwpO1xuICB9XG4gIGlzSHR0cHNNYXRjaCh1cmwpIHtcbiAgICByZXR1cm4gdXJsLnByb3RvY29sID09PSBcImh0dHBzOlwiICYmIHRoaXMuaXNIb3N0UGF0aE1hdGNoKHVybCk7XG4gIH1cbiAgaXNIb3N0UGF0aE1hdGNoKHVybCkge1xuICAgIGlmICghdGhpcy5ob3N0bmFtZU1hdGNoIHx8ICF0aGlzLnBhdGhuYW1lTWF0Y2gpXG4gICAgICByZXR1cm4gZmFsc2U7XG4gICAgY29uc3QgaG9zdG5hbWVNYXRjaFJlZ2V4cyA9IFtcbiAgICAgIHRoaXMuY29udmVydFBhdHRlcm5Ub1JlZ2V4KHRoaXMuaG9zdG5hbWVNYXRjaCksXG4gICAgICB0aGlzLmNvbnZlcnRQYXR0ZXJuVG9SZWdleCh0aGlzLmhvc3RuYW1lTWF0Y2gucmVwbGFjZSgvXlxcKlxcLi8sIFwiXCIpKVxuICAgIF07XG4gICAgY29uc3QgcGF0aG5hbWVNYXRjaFJlZ2V4ID0gdGhpcy5jb252ZXJ0UGF0dGVyblRvUmVnZXgodGhpcy5wYXRobmFtZU1hdGNoKTtcbiAgICByZXR1cm4gISFob3N0bmFtZU1hdGNoUmVnZXhzLmZpbmQoKHJlZ2V4KSA9PiByZWdleC50ZXN0KHVybC5ob3N0bmFtZSkpICYmIHBhdGhuYW1lTWF0Y2hSZWdleC50ZXN0KHVybC5wYXRobmFtZSk7XG4gIH1cbiAgaXNGaWxlTWF0Y2godXJsKSB7XG4gICAgdGhyb3cgRXJyb3IoXCJOb3QgaW1wbGVtZW50ZWQ6IGZpbGU6Ly8gcGF0dGVybiBtYXRjaGluZy4gT3BlbiBhIFBSIHRvIGFkZCBzdXBwb3J0XCIpO1xuICB9XG4gIGlzRnRwTWF0Y2godXJsKSB7XG4gICAgdGhyb3cgRXJyb3IoXCJOb3QgaW1wbGVtZW50ZWQ6IGZ0cDovLyBwYXR0ZXJuIG1hdGNoaW5nLiBPcGVuIGEgUFIgdG8gYWRkIHN1cHBvcnRcIik7XG4gIH1cbiAgaXNVcm5NYXRjaCh1cmwpIHtcbiAgICB0aHJvdyBFcnJvcihcIk5vdCBpbXBsZW1lbnRlZDogdXJuOi8vIHBhdHRlcm4gbWF0Y2hpbmcuIE9wZW4gYSBQUiB0byBhZGQgc3VwcG9ydFwiKTtcbiAgfVxuICBjb252ZXJ0UGF0dGVyblRvUmVnZXgocGF0dGVybikge1xuICAgIGNvbnN0IGVzY2FwZWQgPSB0aGlzLmVzY2FwZUZvclJlZ2V4KHBhdHRlcm4pO1xuICAgIGNvbnN0IHN0YXJzUmVwbGFjZWQgPSBlc2NhcGVkLnJlcGxhY2UoL1xcXFxcXCovZywgXCIuKlwiKTtcbiAgICByZXR1cm4gUmVnRXhwKGBeJHtzdGFyc1JlcGxhY2VkfSRgKTtcbiAgfVxuICBlc2NhcGVGb3JSZWdleChzdHJpbmcpIHtcbiAgICByZXR1cm4gc3RyaW5nLnJlcGxhY2UoL1suKis/XiR7fSgpfFtcXF1cXFxcXS9nLCBcIlxcXFwkJlwiKTtcbiAgfVxufTtcbnZhciBNYXRjaFBhdHRlcm4gPSBfTWF0Y2hQYXR0ZXJuO1xuTWF0Y2hQYXR0ZXJuLlBST1RPQ09MUyA9IFtcImh0dHBcIiwgXCJodHRwc1wiLCBcImZpbGVcIiwgXCJmdHBcIiwgXCJ1cm5cIl07XG52YXIgSW52YWxpZE1hdGNoUGF0dGVybiA9IGNsYXNzIGV4dGVuZHMgRXJyb3Ige1xuICBjb25zdHJ1Y3RvcihtYXRjaFBhdHRlcm4sIHJlYXNvbikge1xuICAgIHN1cGVyKGBJbnZhbGlkIG1hdGNoIHBhdHRlcm4gXCIke21hdGNoUGF0dGVybn1cIjogJHtyZWFzb259YCk7XG4gIH1cbn07XG5mdW5jdGlvbiB2YWxpZGF0ZVByb3RvY29sKG1hdGNoUGF0dGVybiwgcHJvdG9jb2wpIHtcbiAgaWYgKCFNYXRjaFBhdHRlcm4uUFJPVE9DT0xTLmluY2x1ZGVzKHByb3RvY29sKSAmJiBwcm90b2NvbCAhPT0gXCIqXCIpXG4gICAgdGhyb3cgbmV3IEludmFsaWRNYXRjaFBhdHRlcm4oXG4gICAgICBtYXRjaFBhdHRlcm4sXG4gICAgICBgJHtwcm90b2NvbH0gbm90IGEgdmFsaWQgcHJvdG9jb2wgKCR7TWF0Y2hQYXR0ZXJuLlBST1RPQ09MUy5qb2luKFwiLCBcIil9KWBcbiAgICApO1xufVxuZnVuY3Rpb24gdmFsaWRhdGVIb3N0bmFtZShtYXRjaFBhdHRlcm4sIGhvc3RuYW1lKSB7XG4gIGlmIChob3N0bmFtZS5pbmNsdWRlcyhcIjpcIikpXG4gICAgdGhyb3cgbmV3IEludmFsaWRNYXRjaFBhdHRlcm4obWF0Y2hQYXR0ZXJuLCBgSG9zdG5hbWUgY2Fubm90IGluY2x1ZGUgYSBwb3J0YCk7XG4gIGlmIChob3N0bmFtZS5pbmNsdWRlcyhcIipcIikgJiYgaG9zdG5hbWUubGVuZ3RoID4gMSAmJiAhaG9zdG5hbWUuc3RhcnRzV2l0aChcIiouXCIpKVxuICAgIHRocm93IG5ldyBJbnZhbGlkTWF0Y2hQYXR0ZXJuKFxuICAgICAgbWF0Y2hQYXR0ZXJuLFxuICAgICAgYElmIHVzaW5nIGEgd2lsZGNhcmQgKCopLCBpdCBtdXN0IGdvIGF0IHRoZSBzdGFydCBvZiB0aGUgaG9zdG5hbWVgXG4gICAgKTtcbn1cbmZ1bmN0aW9uIHZhbGlkYXRlUGF0aG5hbWUobWF0Y2hQYXR0ZXJuLCBwYXRobmFtZSkge1xuICByZXR1cm47XG59XG5leHBvcnQge1xuICBJbnZhbGlkTWF0Y2hQYXR0ZXJuLFxuICBNYXRjaFBhdHRlcm5cbn07XG4iXSwieF9nb29nbGVfaWdub3JlTGlzdCI6WzAsNSw2LDddLCJtYXBwaW5ncyI6Ijs7Q0FDQSxTQUFTLGlCQUFpQixLQUFLO0VBQzlCLElBQUksT0FBTyxRQUFRLE9BQU8sUUFBUSxZQUFZLE9BQU8sRUFBRSxNQUFNLElBQUk7RUFDakUsT0FBTztDQUNSOzs7O0NDZ0NBLElBQWEscUJBQXFCOztDQWVsQyxJQUFhLGdCQUFnQjtFQUMzQixVQUFVO0VBQ1YsZ0JBQWdCO0VBQ2hCLGlCQUFpQjtFQUNqQixvQkFBb0I7RUFDcEIsVUFBVTtDQUNaOztDQVdBLElBQWEsb0JBQW9CO0VBQy9CO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtDQUNGLEVBQUUsS0FBSyxHQUFHOztDQUdWLElBQWEsbUJBQW1CO0VBQzlCO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0VBQ0E7RUFDQTtFQUNBO0NBQ0YsRUFBRSxLQUFLLEdBQUc7O0NBR1YsSUFBYSxzQkFBc0I7RUFDakM7RUFDQTtFQUNBO0VBQ0E7RUFDQTtDQUNGLEVBQUUsS0FBSyxHQUFHOzs7Ozs7O0NDOUVWLElBQWEsa0JBQWIsTUFBNkI7RUFDRTtFQUE3QixZQUFZLGdCQUF5QztHQUF4QixLQUFBLGlCQUFBO0VBQXlCO0VBRXRELElBQVksVUFBa0I7R0FDNUIsT0FBTyxHQUFHLEtBQUssZUFBZSxRQUFRLE9BQU8sRUFBRSxJQUFJO0VBQ3JEO0VBSUEsTUFBTSxpQkFBcUQ7R0FDekQsTUFBTSxNQUFNLEdBQUcsS0FBSyxRQUFRLDZCQUE2QjtHQUN6RCxNQUFNLFNBQVMsTUFBTSxLQUFLLFFBQW1DLE9BQU8sR0FBRztHQUV2RSxJQUFJLE9BQU8sV0FBVyxPQUFPLE1BQzNCLE9BQU87SUFDTCxHQUFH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