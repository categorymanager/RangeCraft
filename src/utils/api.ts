import { auth, ensureAuthInitialized } from '../lib/firebase';

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('Timed out')), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function safeFetch<T>(
  url: string,
  options: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const { timeoutMs = 15000, signal: externalSignal, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);

  // Best-effort attach Firebase sign-in token without letting Auth IndexedDB hang API requests
  if (url.startsWith('/api/')) {
    try {
      await withTimeout(ensureAuthInitialized(), 800);
      if (auth.currentUser) {
        const token = await withTimeout(auth.currentUser.getIdToken(), 1200);
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
      }
    } catch {
      // Proceed cleanly even if Firebase Auth initialization or token retrieval stalls
    }
  }

  const controller = new AbortController();
  const timeoutTimer = window.setTimeout(() => {
    controller.abort(new Error('Request timed out'));
  }, timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (controller.signal.aborted) {
      throw new Error(
        externalSignal?.aborted
          ? 'Lookup cancelled.'
          : 'Lookup timed out — please retry or use Quick Add.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timeoutTimer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  let data: any;
  try {
    const text = await response.text();
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error('Failed to parse API response');
  }

  if (typeof window !== 'undefined' && data && typeof data === 'object' && data.creditStatus) {
    window.dispatchEvent(
      new CustomEvent('rangecraft:credit-status', {
        detail: data.creditStatus,
      })
    );
  }

  if (!response.ok) {
    throw new Error(data.error || 'API request failed');
  }

  return data as T;
}
