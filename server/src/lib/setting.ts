/**
 * An environment variable, where blank means absent.
 *
 * `process.env.THING ?? fallback` looks right and is not, because `??` only
 * falls back on undefined. A variable set to nothing is an empty string, and
 * an empty string sails straight past it.
 *
 * That matters here because `.env.example` is mostly blank lines on purpose:
 * a key nobody has yet, an RPC override nobody needs. Copying it, which the
 * file tells you to do, used to switch off every chain whose RPC line was
 * blank, because `""` beat the default endpoint. Nothing said so. The chains
 * just quietly reported that Rinde could not move money off them.
 *
 * So every optional setting is read through here, and blank is the same as
 * missing, which is what a reader of that file would expect it to mean.
 */
export function setting(name: string): string | undefined {
	const raw = process.env[name]
	if (raw === undefined) return undefined
	const trimmed = raw.trim()
	return trimmed === "" ? undefined : trimmed
}
