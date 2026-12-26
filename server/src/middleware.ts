import { getConnInfo } from "@hono/node-server/conninfo"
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

type Caller = { req: { header: (name: string) => string | undefined } }

/**
 * The address to hold a caller to.
 *
 * A header is worth only as much as the set of people who can write it, and
 * anyone at all can send `x-forwarded-for`. Trusting it hands every rate
 * limit to the first person who puts a different number in each request, so
 * the only header read here is the one our own proxy sets, named in
 * CLIENT_IP_HEADER and empty by default. With no such proxy we take the
 * socket's address, which the sender does not get to choose.
 */
function clientIp(c: Caller): string | null {
	if (env.clientIpHeader) {
		const stamped = c.req.header(env.clientIpHeader)?.split(",")[0]?.trim()
		if (stamped) return stamped
	}
	try {
		return getConnInfo(c as never).remote.address ?? null
	} catch {
		/* No socket behind this request, as in a test that calls the handler
		   directly. An unknown address is better than a guessed one. */
		return null
	}
}

/** The request's own fingerprint, for the session row and the rate limiter. */
export function meta(c: Caller) {
	return {
		userAgent: c.req.header("user-agent") ?? null,
		ip: clientIp(c),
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
