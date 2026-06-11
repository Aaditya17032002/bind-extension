// ═══════════════════════════════════════════════════════════════
// Message Bridge — Type-safe wrappers for chrome.runtime messaging
// ═══════════════════════════════════════════════════════════════

import type { ExtensionMessage, MessageResponse } from './messages';

const DEFAULT_MESSAGE_TIMEOUT_MS = 60_000;

function sendToBackgroundOnce<T = unknown>(
  message: ExtensionMessage
): Promise<MessageResponse<T>> {
  return new Promise((resolve) => {
    try {
      if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
        resolve({
          success: false,
          error: 'Extension context invalidated or unavailable',
        });
        return;
      }
      chrome.runtime.sendMessage(message, (response: MessageResponse<T>) => {
        if (chrome.runtime?.lastError) {
          resolve({
            success: false,
            error: chrome.runtime.lastError.message || 'Message send failed',
          });
          return;
        }
        resolve(response || { success: false, error: 'No response received' });
      });
    } catch (error: any) {
      resolve({
        success: false,
        error: error?.message || 'Extension context invalidated',
      });
    }
  });
}

/**
 * Send a message to the background service worker and await a typed response.
 */
export async function sendToBackground<T = unknown>(
  message: ExtensionMessage,
  options?: { timeoutMs?: number }
): Promise<MessageResponse<T>> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_MESSAGE_TIMEOUT_MS;
  return Promise.race([
    sendToBackgroundOnce<T>(message),
    new Promise<MessageResponse<T>>((resolve) => {
      setTimeout(() => {
        resolve({
          success: false,
          error: `Request timed out after ${Math.round(timeoutMs / 1000)}s (${message.type})`,
        });
      }, timeoutMs);
    }),
  ]);
}

/**
 * Send a message to a specific tab's content script.
 */
export async function sendToTab<T = unknown>(
  tabId: number,
  message: ExtensionMessage
): Promise<MessageResponse<T>> {
  return new Promise((resolve) => {
    try {
      if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
        resolve({
          success: false,
          error: 'Extension context invalidated or unavailable',
        });
        return;
      }
      chrome.tabs.sendMessage(tabId, message, (response: MessageResponse<T>) => {
        if (chrome.runtime?.lastError) {
          resolve({
            success: false,
            error: chrome.runtime.lastError.message || 'Tab message send failed',
          });
          return;
        }
        resolve(response || { success: false, error: 'No response from content script' });
      });
    } catch (error: any) {
      resolve({
        success: false,
        error: error?.message || 'Extension context invalidated',
      });
    }
  });
}

/**
 * Register a typed message handler. Returns cleanup function.
 */
export function onMessage(
  handler: (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: MessageResponse) => void
  ) => boolean | void
): () => void {
  const listener = (
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void
  ) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
      return false;
    }
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return false;
    }
    try {
      return handler(
        message as ExtensionMessage,
        sender,
        sendResponse as (response: MessageResponse) => void
      );
    } catch (error) {
      console.warn('[DevTools] Message handler error:', error);
      return false;
    }
  };

  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener(listener);
    }
  } catch (e) {
    console.warn('[DevTools] Failed to add message listener:', e);
  }

  return () => {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.runtime?.onMessage) {
        chrome.runtime.onMessage.removeListener(listener);
      }
    } catch (e) {
      // Ignore: extension context might be invalidated during cleanup
    }
  };
}

/**
 * Get the currently inspected tab's ID (from DevTools context).
 */
export function getInspectedTabId(): number {
  if (typeof chrome === 'undefined' || !chrome.devtools?.inspectedWindow) {
    return -1;
  }
  return chrome.devtools.inspectedWindow.tabId ?? -1;
}

/**
 * Execute a script in the inspected page context (from DevTools).
 */
export async function evalInPage<T = unknown>(expression: string): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      if (typeof chrome === 'undefined' || !chrome.devtools?.inspectedWindow) {
        reject(new Error('chrome.devtools.inspectedWindow is unavailable'));
        return;
      }
      chrome.devtools.inspectedWindow.eval(expression, (result, exceptionInfo) => {
        if (exceptionInfo) {
          reject(new Error(exceptionInfo.value || exceptionInfo.description || 'Eval failed'));
        } else {
          resolve(result as T);
        }
      });
    } catch (error: any) {
      reject(error);
    }
  });
}
