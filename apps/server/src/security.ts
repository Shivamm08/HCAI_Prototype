import type { NextFunction, Request, Response } from 'express';
import { forbidden } from './http';

// Small hardening for a demo server without log-ins: a few standard response
// headers, and no changes to data from pages on other sites (CSRF).

/** Headers for every response (API and web app). */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** Sec-Fetch-Site values of requests made by the app itself (or typed into the address bar). */
const OWN_SITES = new Set(['same-origin', 'none']);

/**
 * Anyone may act as any persona here, so a page on another site must not be able to
 * change data by submitting a form to this server. Browsers say where a request comes
 * from in Sec-Fetch-Site; requests without that header (curl, tests, the browser
 * scripts' API calls) are let through.
 */
export function rejectCrossSiteWrites(req: Request, _res: Response, next: NextFunction): void {
  const site = req.header('sec-fetch-site');
  if (READ_METHODS.has(req.method) || site === undefined || OWN_SITES.has(site)) {
    next();
    return;
  }
  next(forbidden('Changes can only be made from the FairVoyage app itself.', 'cross_site'));
}
