/**
 * Tag helpers for tasks and rental cases (API v0.21728).
 *
 * Update semantics are deliberately asymmetric and must be preserved:
 *   - omit `tags` from a PUT body  -> the API keeps the stored tags,
 *   - send `tags: []`              -> the API clears them,
 *   - never send `tags: null`      -> older servers reject it.
 * Create bodies omit `tags` when there are none.
 */

import { valuesFromUnknown } from './sdkListOptions';

export const TAG_MIN_LENGTH = 1;
export const TAG_MAX_LENGTH = 64;

/**
 * Turn node input (a list, a comma-separated string or nothing) into a clean tag
 * list: trimmed, empties dropped, exact duplicates removed. The API deduplicates
 * case-insensitively itself, so only the length limit is enforced here.
 */
export function normalizeTags(input: unknown): string[] {
	const tags: string[] = [];
	for (const raw of valuesFromUnknown(input)) {
		const tag = raw.trim();
		if (tag.length < TAG_MIN_LENGTH) continue;
		if (tag.length > TAG_MAX_LENGTH) {
			throw new Error(`A tag can have at most ${TAG_MAX_LENGTH} characters: "${tag.slice(0, 20)}..."`);
		}
		if (!tags.includes(tag)) tags.push(tag);
	}
	return tags;
}

/**
 * Resolve the `tags` value for an update body.
 *
 * @returns `undefined` to omit the key (keep stored tags), `[]` to clear, or the
 * new list. `clear` together with a non-empty list is ambiguous and rejected.
 */
export function tagsForUpdate(tagsInput: unknown, clear: unknown): string[] | undefined {
	const tags = normalizeTags(tagsInput);
	if (clear === true) {
		if (tags.length > 0) {
			throw new Error('Set either Tags or Clear Tags, not both.');
		}
		return [];
	}
	return tags.length > 0 ? tags : undefined;
}

/** Records returned by older servers have no tags; expose them as an empty list. */
export function ensureTags<T extends { tags?: unknown }>(record: T): T {
	if (!Array.isArray(record.tags)) {
		record.tags = [];
	}
	return record;
}
