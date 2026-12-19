import type { IDataObject, ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';

import { encodeSdkListOptions, normalizeUser, seventhingsApiRequest } from '../transport';

function userLabel(item: IDataObject, uuid: string): string {
	const displayName =
		typeof item.display_name === 'string' && item.display_name.trim() !== ''
			? item.display_name
			: '';
	const email = typeof item.email === 'string' ? item.email : '';
	const text = displayName || email || uuid;
	return text === uuid ? uuid : `${text} (${uuid})`;
}

export const userListSearch = {
	async searchUsers(
		this: ILoadOptionsFunctions,
		filter?: string,
		paginationToken?: unknown,
	): Promise<INodeListSearchResult> {
		// Paged user list (`/users` is deprecated since v0.21728); search runs
		// server-side on the display name.
		const page = Number(paginationToken) > 0 ? Number(paginationToken) : 1;
		const search = (filter ?? '').trim();
		const response = (await seventhingsApiRequest.call(this, {
			path: '/customer-api/v1/user-list',
			qs: {
				...encodeSdkListOptions({
					filters: search ? [{ field: 'display_name', operator: 'like', values: [search] }] : [],
				}),
				page,
				per_page: 100,
			},
		})) as IDataObject;
		const items = Array.isArray(response.items) ? (response.items as IDataObject[]) : [];
		const results = items
			.map((item) => {
				const normalized = normalizeUser(item);
				const uuid = (normalized.uuid as string | undefined) ?? '';
				return { name: userLabel(normalized, uuid), value: uuid };
			})
			.filter((entry) => entry.value !== '');
		const total = typeof response.total === 'number' ? response.total : undefined;
		const hasMore = total !== undefined ? page * 100 < total : items.length === 100;
		return hasMore ? { results, paginationToken: String(page + 1) } : { results };
	},
};
