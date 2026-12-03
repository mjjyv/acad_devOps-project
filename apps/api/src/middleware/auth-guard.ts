import { type FullJWTClaims, TokenManager } from '@acad/auth-service';
import type { NextFunction, Request, Response } from 'express';

declare global {
  namespace Express {
    interface Request {
      user?: FullJWTClaims;
    }
  }
}

export type AccessContextVerifier = (
  userId: string,
  sessionId: string,
) => Promise<{ valid: true } | { valid: false; status: 401 | 403; title: string; detail: string }>;

export function authGuard(
  jwtSecret: string = TokenManager.DEFAULT_SECRET,
  accessVerifier?: AccessContextVerifier,
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const authHeader = req.headers.authorization;

    if (!authHeader?.startsWith('Bearer ')) {
      res.setHeader('Content-Type', 'application/problem+json');
      res.status(401).json({
        type: 'https://api.acad.vn/errors/unauthorized',
        title: 'Missing Authorization Token',
        status: 401,
        detail: 'A valid Bearer access token is required in the Authorization header.',
        instance: req.originalUrl || req.url,
        correlationId: req.correlationId,
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    const payload = TokenManager.verifyAccessToken(token, jwtSecret);

    if (!payload) {
      res.setHeader('Content-Type', 'application/problem+json');
      res.status(401).json({
        type: 'https://api.acad.vn/errors/unauthorized',
        title: 'Invalid or Expired Token',
        status: 401,
        detail: 'The provided access token is invalid or has expired.',
        instance: req.originalUrl || req.url,
        correlationId: req.correlationId,
      });
      return;
    }

    if (accessVerifier) {
      try {
        const check = await accessVerifier(payload.sub, payload.sessionId);
        if (!check.valid) {
          res.setHeader('Content-Type', 'application/problem+json');
          res.status(check.status).json({
            type:
              check.status === 403
                ? 'https://api.acad.vn/errors/forbidden'
                : 'https://api.acad.vn/errors/unauthorized',
            title: check.title,
            status: check.status,
            detail: check.detail,
            instance: req.originalUrl || req.url,
            correlationId: req.correlationId,
          });
          return;
        }
      } catch (err) {
        next(err);
        return;
      }
    }

    req.user = payload;
    next();
  };
}
