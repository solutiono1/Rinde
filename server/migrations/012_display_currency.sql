/*
 * The currency a person reads their balance in.
 *
 * It was in the browser, which meant it was really a property of a laptop
 * rather than of a person: a phone showed dollars to somebody who had
 * already said naira, and clearing site data forgot the choice entirely.
 *
 * Null means never chosen, which is not the same as choosing the dollar.
 * The app can tell the difference and fall back without overwriting a
 * choice that was never made.
 */
alter table accounts
	add column display_currency text
		check (display_currency ~ '^[a-z]{3}$');
