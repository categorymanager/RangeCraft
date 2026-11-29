import { auth } from '../lib/firebaseApp';

export async function safeFetch<T>(url: string, options: RequestInit): Promise<T> {
  const headers = new Headers(options.headers);
  // Our own API only: never send the sign-in token anywhere else.
  if (url.startsWith('/api/') && auth.currentUser) {
    headers.set('Authorization', `Bearer ${await auth.currentUser.getIdToken()}`);
  }
  const response = await fetch(url, { ...options, headers });
  
  let data: any;
  try {
    const text = await response.text();
    data = text ? JSON.parse(text) : {};
  } catch (e) {
    throw new Error('Failed to parse API response');
  }

  if (!response.ok) {
    throw new Error(data.error || 'API request failed');
  }

  return data as T;
}
