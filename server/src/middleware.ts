import { getCookie } from "hono/cookie"
import type { MiddlewareHandler } from "hono"
import { env } from "./env.js"
import {
	COOKIE_NAME,
	readSession,
	rotateIfStale,
	sessionCookie,
	type Session,
} from "./sessions.js"

export type AppEnv = { Variables: { session: Session | null } }

/** The request's own fingerprint, for the session row and the rate limiter. */
export function meta(c: { req: { header: (name: string) => string | undefined } }) {
	return {
		userAgent: c.req.header("user-agent") ?? null,
		ip:
			c.req.header("cf-connecting-ip") ??
			c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
			null,
	}
}

/**
 * Resolves the session cookie on every request, and rotates it when it is old.
 *
 * Rotation happens here rather than at sign-in because that is the only place
 * that sees every request. A token older than a day is replaced on its next
 * use and the old one dies in the same statement.
 */
export const withSession: MiddlewareHandler<AppEnv> = async (c, next) => {
	const token = getCookie(c, COOKIE_NAME) ?? null
	const session = await readSession(token)
	c.set("session", session)

	if (session) {
		const fresh = await rotateIfStale(session, meta(c))
		if (fresh) {
			c.set("session", fresh.session)
			c.header(
				"Set-Cookie",
				sessionCookie(fresh.token, fresh.session.expiresAt),
				{ append: true },
			)
		}
	}

	await next()
}

/** 401 rather than a redirect: the caller is a fetch, not a browser address bar. */
export const requireSession: MiddlewareHandler<AppEnv> = async (c, next) => {
	if (!c.get("session")) {
		return c.json({ error: "Sign in first." }, 401)
	}
	await next()
}

/**
 * Refuses a state-changing request that came from somewhere else.
 *
 * SameSite=Lax already stops a cross-site POST from carrying the cookie. This
 * is the second lock, and it is the one that still holds if a browser ever
 * gets Lax wrong or a future route needs SameSite=None.
 */
export const sameOrigin: MiddlewareHandler<AppEnv> = async (c, next) => {
	if (["GET", "HEAD", "OPTIONS"].includes(c.req.method)) return next()

	const origin = c.req.header("origin")
	/* A same-origin fetch from an older browser may send no Origin at all.
	   Allowing that is the standard compromise; everything else must match. */
	if (origin && origin !== env.appOrigin && origin !== env.apiOrigin) {
		return c.json({ error: "That request came from the wrong place." }, 403)
	}
	await next()
}
