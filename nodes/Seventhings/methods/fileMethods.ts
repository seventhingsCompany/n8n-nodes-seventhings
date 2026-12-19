import type { IDataObject, ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';

import { encodeSdkListOptions, normalizeFile, seventhingsApiRequest } from '../transport';

function fileLabel(item: IDataObject, uuid: string): string {
	const name = typeof item.name === 'string' && item.name.trim() !== '' ? item.name : uuid;
	return name === uuid ? uuid : `${name} (${uuid})`;
}

export const fileListSearch = {
	async searchFiles(
		this: ILoadOptionsFunctions,
		filter?: string,
		paginationToken?: unknown,
	): Promise<INodeListSearchResult> {
		// Paged, filterable file list (v0.21728): search runs server-side on the name.
		const page = Number(paginationToken) > 0 ? Number(paginationToken) : 1;
		const search = (filter ?? '').trim();
		const response = (await seventhingsApiRequest.call(this, {
			path: '/customer-api/v1/files',
			qs: {
				...encodeSdkListOptions({
					filters: search ? [{ field: 'name', operator: 'like', values: [search] }] : [],
				}),
				page,
				per_page: 100,
			},
		})) as IDataObject;
		const items = Array.isArray(response)
			? (response as IDataObject[])
			: Array.isArray(response.items) ? (response.items as IDataObject[]) : [];
		const results = items
			.map((item) => {
				const normalized = normalizeFile(item);
				const uuid = (normalized.uuid as string | undefined) ?? '';
				return { name: fileLabel(normalized, uuid), value: uuid };
			})
			.filter((entry) => entry.value !== '');
		const total = typeof response.total === 'number' ? response.total : undefined;
		const hasMore = total !== undefined ? page * 100 < total : false;
		return hasMore ? { results, paginationToken: String(page + 1) } : { results };
	},
};
