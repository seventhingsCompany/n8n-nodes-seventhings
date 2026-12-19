/**
 * Task record normalization, ported from the Zapier integration's
 * `lib/tasks.js` `normalizeTask`.
 *
 * Tasks come back from the API with space-separated datetimes and an optional
 * `id`. We normalize every record before returning it so downstream nodes get a
 * stable shape: ISO-8601 UTC timestamps and a guaranteed `uuid` / `id`.
 */

import type { IDataObject } from 'n8n-workflow';

import { ensureTags, normalizeTags } from './tags';
import { normalizeTimestamps, toApiDate } from './timestamps';
import {
	encodeSdkListOptions,
	readFilterRows,
	readSortRows,
	type SdkFilterEntry,
	type SdkSortEntry,
} from './sdkListOptions';

export const TASK_LIST_PATH = '/customer-api/v1/task-management/task-list';

/** Sort fields the live task list honours (an unknown field is silently ignored). */
export const TASK_SORT_FIELDS = [
	{ name: 'Author', value: 'author' },
	{ name: 'Created At', value: 'created_at' },
	{ name: 'Deadline', value: 'deadline' },
	{ name: 'Status', value: 'status' },
	{ name: 'Title', value: 'title' },
];

/**
 * Normalize a task record: ensure `uuid` and `id` are present and convert the
 * `created_at` / `updated_at` timestamps to ISO-8601 UTC. Mirrors
 * `normalizeAsset`.
 */
export function normalizeTask(item: IDataObject, fallbackUuid?: string): IDataObject {
	const uuid = (item.uuid as string | undefined) ?? fallbackUuid;
	const normalized = normalizeTimestamps(item);
	normalized.uuid = uuid;
	normalized.id = item.id != null ? item.id : uuid;
	return ensureTags(normalized);
}

/**
 * Translate the Filters collection of Task Get Many / the trigger into
 * `filter[field][op]` entries for the paged task list.
 *
 * Live quirk: `assignees` ignores `eq`/`in` (always no match) but `like` with the
 * assignee UUID works, so the assignee filter uses `like`.
 */
export function taskListFilterEntries(filters: IDataObject): SdkFilterEntry[] {
	const entries: SdkFilterEntry[] = [];
	const add = (field: string, operator: string, value: unknown): void => {
		if (value === undefined || value === null || value === '') return;
		entries.push({ field, operator, values: [String(value)] });
	};
	add('status', 'eq', filters.status);
	add('assignees', 'like', filters.assignee);
	add('author', 'eq', filters.author);
	add('reference_type', 'eq', filters.referenceType);
	add('deadline', 'gte', toApiDate(filters.deadlineFrom));
	add('deadline', 'lte', toApiDate(filters.deadlineTo));
	const tags = normalizeTags(filters.tags);
	if (tags.length > 0) entries.push({ field: 'tags', operator: 'in', values: tags });
	return entries;
}

/**
 * Build the task-list query string. The server accepts only lowercase sort
 * directions (uppercase answers 400), so directions are always lowercased.
 * Without an explicit sort, newest tasks come first.
 */
export function buildTaskListQs(
	filters: IDataObject,
	filterRows: unknown,
	sortRows: unknown,
): IDataObject {
	const sort: SdkSortEntry[] = readSortRows(sortRows).map((entry) => ({
		field: entry.field,
		direction: entry.direction.toLowerCase(),
	}));
	return encodeSdkListOptions({
		filters: [...taskListFilterEntries(filters), ...readFilterRows(filterRows)],
		sort: sort.length > 0 ? sort : [{ field: 'created_at', direction: 'desc' }],
	});
}
