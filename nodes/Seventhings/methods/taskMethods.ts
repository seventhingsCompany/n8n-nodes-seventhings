/**
 * Dynamic-option methods for the Task resource.
 *
 *  - `searchTasks` (listSearch): pick a task from a searchable list in the
 *    resourceLocator used by Update / Get / Close / Reopen / Delete.
 *
 * Backed by the paged `task-list` endpoint. Replaces the Zapier `list_tasks` dynamic dropdown data source.
 */

import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
} from 'n8n-workflow';

import { TASK_LIST_PATH, buildTaskListQs, normalizeTask, seventhingsApiRequest } from '../transport';

/** Best-effort human label for a task row in the picker. */
function taskLabel(item: IDataObject, uuid: string): string {
	const candidate = item.title;
	const text = typeof candidate === 'string' && candidate.trim() !== '' ? candidate : uuid;
	return text === uuid ? uuid : `${text} (${uuid})`;
}

export const taskListSearch = {
	async searchTasks(
		this: ILoadOptionsFunctions,
		filter?: string,
		paginationToken?: unknown,
	): Promise<INodeListSearchResult> {
		// Paged task list (`/tasks` is deprecated since v0.21728). The title search
		// runs server-side so tenants with many tasks are searchable beyond page 1.
		const page = Number(paginationToken) > 0 ? Number(paginationToken) : 1;
		const search = (filter ?? '').trim();
		const qs = buildTaskListQs(
			{},
			search
				? { filters: [{ field: 'title', operator: 'like', values: [search] }] }
				: {},
			{},
		);
		const response = (await seventhingsApiRequest.call(this, {
			path: TASK_LIST_PATH,
			qs: { ...qs, page, per_page: 100 },
		})) as IDataObject;

		const items = Array.isArray(response.items) ? (response.items as IDataObject[]) : [];
		const results = items
			.map((item) => {
				const normalized = normalizeTask(item);
				const uuid = (normalized.uuid as string | undefined) ?? '';
				return { name: taskLabel(normalized, uuid), value: uuid };
			})
			.filter((entry) => entry.value !== '');

		const total = typeof response.total === 'number' ? response.total : undefined;
		const hasMore = total !== undefined ? page * 100 < total : items.length === 100;
		return hasMore ? { results, paginationToken: String(page + 1) } : { results };
	},
};
