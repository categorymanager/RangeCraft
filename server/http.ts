import { type Request, type Response, type NextFunction } from 'express';
import type { AuthedUser } from './firestoreStore';

export type AuthedRequest = Request & { user?: AuthedUser };

/** In-memory rate limiter per server instance. */
export function rateLimit(max: number, windowMs: number, key: (req: AuthedRequest) => string) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > 10000) {
      for (const [k, v] of hits) {
        if (v.reset < now) hits.delete(k);
      }
    }
    const k = key(req);
    let h = hits.get(k);
    if (!h || h.reset < now) {
      h = { n: 0, reset: now + windowMs };
      hits.set(k, h);
    }
    if (++h.n > max) {
      return res.status(429).json({ error: 'Too many requests. Try again shortly.' });
    }
    next();
  };
}

export function requireAuth(verify: (token: string) => Promise<AuthedUser>) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    if (!token) return res.status(401).json({ error: 'Please sign in first' });
    try {
      req.user = await verify(token);
    } catch {
      return res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' });
    }
    next();
  };
}

export function sendError(res: Response, error: unknown) {
  console.error(error);
  return res.status(500).json({ error: 'Something went wrong on our side' });
}
