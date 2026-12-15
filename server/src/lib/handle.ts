/**
 * Handle rules, server side. This file is the authority.
 *
 * The browser has a copy in app/app/src/lib/handle.ts so the field can answer
 * while you type. That copy is a convenience and nothing more: a request that
 * skips the browser still lands here, so every rule below is applied again on
 * the way in. test/handle-parity.test.ts fails if the two word lists drift
 * apart, which is the only way a copy stays honest.
 *
 * What is NOT in this file: whether a name is already taken, and whether it is
 * reserved. Those are rows in Postgres, because scarcity is a fact about the
 * database and not about a list in a bundle.
 */

export const MIN_LENGTH = 4
export const MAX_LENGTH = 20

/**
 * Long enough that a legitimate word is unlikely to contain one. Checked
 * anywhere in the normalised handle.
 */
const BLOCKED_ANYWHERE = [
	"anal",
	"anus",
	"bastard",
	"bitch",
	"blowjob",
	"bollock",
	"boner",
	"cocaine",
	"cunt",
	"dildo",
	"ejacul",
	"erotic",
	"fag",
	"fellat",
	"fuck",
	"handjob",
	"hentai",
	"hitler",
	"incest",
	"jizz",
	"kkk",
	"masturb",
	"molest",
	"nazi",
	"nigg",
	"nude",
	"orgasm",
	"paedo",
	"pedo",
	"penis",
	"porn",
	"pussy",
	"rape",
	"rapist",
	"retard",
	"scrotum",
	"semen",
	"sexy",
	"shit",
	"slut",
	"sperm",
	"testicle",
	"titty",
	"vagina",
	"wanker",
	"whore",
]

/**
 * Short enough that a substring check would fire on innocent words, so these
 * only match when they are the whole handle or sit between separators.
 * "Hassan" keeps his handle; "ass" does not get one.
 */
const BLOCKED_WHOLE = [
	"arse",
	"ass",
	"clit",
	"cock",
	"coon",
	"crap",
	"cum",
	"damn",
	"dick",
	"fuk",
	"hoe",
	"kill",
	"piss",
	"prick",
	"sex",
	"tits",
	"turd",
	"twat",
	"wank",
]

/**
 * Innocent words that happen to contain a blocked one. Without these the
 * filter refuses Scunthorpe, analysis and shiitake, which is the oldest known
 * failure mode of a word list. They are removed from the handle before the
 * list is applied, so what is left is only what the person actually added.
 */
const SAFE_WORDS = [
	"analy",
	"analo",
	"canal",
	"banal",
	"arsenal",
	"scunthorpe",
	"shitake",
	"shiitake",
	"assassin",
	"assess",
	"asset",
	"assign",
	"assist",
	"class",
	"grass",
	"brass",
	"glass",
	"cassie",
	"sussex",
	"essex",
	"cockburn",
	"hancock",
	"peacock",
	"cocktail",
	"cockpit",
	"titan",
	"titus",
	"therapist",
	"grape",
	"drape",
	"scrape",
]

/** Digits and symbols people use to spell a word they know is blocked. */
const LEET: Record<string, string> = {
	"0": "o",
	"1": "i",
	"3": "e",
	"4": "a",
	"5": "s",
	"6": "g",
	"7": "t",
	"8": "b",
	"9": "g",
	"@": "a",
	$: "s",
	"!": "i",
	"+": "t",
}

/** Leetspeak back to letters, separators dropped. */
function letters(value: string) {
	return value
		.toLowerCase()
		.split("")
		.map((ch) => LEET[ch] ?? ch)
		.join("")
		.replace(/[^a-z]/g, "")
}

/**
 * Two readings of the same handle. The plain one catches "kkk"; the collapsed
 * one catches "fuuuck" and "a_s_s". The word list itself is never collapsed,
 * or a single letter would match every handle that contains it.
 */
function readings(value: string) {
	const flat = letters(value)
	return [flat, flat.replace(/(.)\1+/g, "$1")]
}

function stripSafe(value: string) {
	let out = value
	for (const safe of SAFE_WORDS) out = out.split(safe).join("")
	return out
}

function saysSomethingBad(value: string) {
	const forms = readings(value).map(stripSafe)
	if (BLOCKED_ANYWHERE.some((word) => forms.some((f) => f.includes(word)))) {
		return true
	}
	const parts = value
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean)
		.flatMap((part) => readings(part))
	const words = new Set([...forms, ...parts])
	return BLOCKED_WHOLE.some((word) => words.has(word))
}

/** Strips anything a handle cannot contain, as the field is typed into. */
export function cleanHandle(value: string) {
	return value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, MAX_LENGTH)
}

export type HandleProblem =
	| "too-short"
	| "too-long"
	| "charset"
	| "must-start-with-letter"
	| "needs-two-letters"
	| "blocked"

/**
 * Everything we can decide without asking the database.
 *
 * Returns null when the handle passes. The caller then checks the reserved
 * table and the handles table, in that order.
 */
export function checkShape(raw: string): HandleProblem | null {
	const value = raw.toLowerCase()
	if (value.length < MIN_LENGTH) return "too-short"
	if (value.length > MAX_LENGTH) return "too-long"
	if (!/^[a-z0-9_]+$/.test(value)) return "charset"
	if (!/^[a-z]/.test(value)) return "must-start-with-letter"
	if ((value.match(/[a-z]/g) ?? []).length < 2) return "needs-two-letters"
	if (saysSomethingBad(value)) return "blocked"
	return null
}

/** One sentence a person can read, for each shape problem. */
export const SHAPE_MESSAGE: Record<HandleProblem, string> = {
	"too-short": `Handles start at ${MIN_LENGTH} characters.`,
	"too-long": `Handles stop at ${MAX_LENGTH} characters.`,
	charset: "Letters, numbers and underscores only.",
	"must-start-with-letter": "Start with a letter.",
	"needs-two-letters": "Use at least two letters.",
	blocked: "Pick a different name for this one.",
}

/**
 * Candidates close to a name that is gone, in the order a person would have
 * tried them. The caller filters these against the database; everything here
 * has already passed checkShape.
 */
export function candidates(raw: string, howMany = 24): string[] {
	const base = cleanHandle(raw).slice(0, MAX_LENGTH - 4)
	if (!base) return []
	const year = new Date().getFullYear() % 100
	const seeds = [
		`${base}1`,
		`real${base}`,
		`${base}${year}`,
		`its${base}`,
		`${base}_`,
		`${base}hq`,
		`the${base}`,
		`${base}pay`,
		`${base}00`,
		`my${base}`,
		`${base}x`,
	]
	for (let n = 2; seeds.length < howMany; n++) seeds.push(`${base}${n}`)
	const out: string[] = []
	for (const seed of seeds) {
		const handle = cleanHandle(seed)
		if (out.includes(handle)) continue
		if (checkShape(handle) === null) out.push(handle)
		if (out.length === howMany) break
	}
	return out
}
