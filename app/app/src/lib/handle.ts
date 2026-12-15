/**
 * Handle rules.
 *
 * A handle is the only thing another person needs in order to send you money
 * (PRD.md section 4), so it is public, permanent in practice, and printed next
 * to real amounts. Two things follow: a floor on length, and a filter on what
 * the name can say.
 *
 * The filter is a screen, not a guarantee. It normalises the obvious evasions
 * (digits for letters, padding characters) and then checks a word list. A
 * determined person gets through, which is why the real build also needs a
 * report path and a reserved name list held server side. Say that plainly
 * rather than claim the list is complete.
 */

export const MIN_LENGTH = 4
export const MAX_LENGTH = 20

/** Names the product itself needs, or that would let someone pose as staff. */
const RESERVED = new Set([
	"rinde",
	"admin",
	"administrator",
	"support",
	"help",
	"helpdesk",
	"security",
	"billing",
	"payments",
	"official",
	"team",
	"staff",
	"root",
	"system",
	"stellar",
	"benji",
	"moonpay",
	"wallet",
	"null",
	"undefined",
])

/** Handles another account already holds. Real version is a live lookup. */
const TAKEN = new Set(["jules", "mira", "corner", "ade01", "nadia"])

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

export type HandleVerdict =
	| { state: "empty" }
	| { state: "invalid"; message: string }
	| { state: "taken"; message: string }
	| { state: "free"; message: string }

/** Everything a handle has to clear, in the order a person would hit it. */
export function checkHandle(raw: string): HandleVerdict {
	const value = cleanHandle(raw)
	if (!value) return { state: "empty" }

	if (value.length < MIN_LENGTH) {
		const short = MIN_LENGTH - value.length
		return {
			state: "invalid",
			message: `Handles start at ${MIN_LENGTH} characters. ${short} to go.`,
		}
	}
	if (!/^[a-z]/.test(value)) {
		return { state: "invalid", message: "Start with a letter." }
	}
	if ((value.match(/[a-z]/g) ?? []).length < 2) {
		return { state: "invalid", message: "Use at least two letters." }
	}
	if (saysSomethingBad(value)) {
		return { state: "invalid", message: "Pick a different name for this one." }
	}
	if (RESERVED.has(value)) {
		return { state: "taken", message: `@${value} is reserved.` }
	}
	if (TAKEN.has(value)) {
		return { state: "taken", message: `@${value} is taken.` }
	}
	return { state: "free", message: `@${value} is available.` }
}
