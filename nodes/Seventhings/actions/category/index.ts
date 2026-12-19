/**
 * Category operation handlers (API v0.21728).
 *
 *   getAll  GET /customer-api/v1/categories   (paged: items[{ uuid, id, name, position }], total)
 */

import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { seventhingsApiRequestAllItems } from '../../transport';

const CATEGORIES_PATH = '/customer-api/v1/categories';

type CategoryHandler = (this: IExecuteFunctions, i: number) => Promise<INodeExecutionData[]>;

const handlers: Record<string, CategoryHandler> = {
	async getAll(this: IExecuteFunctions, i: number) {
		const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
		const limit = returnAll
			? Number.POSITIVE_INFINITY
			: (this.getNodeParameter('limit', i, 50) as number);
		const items = await seventhingsApiRequestAllItems.call(
			this,
			{ path: CATEGORIES_PATH },
			limit,
			{ maxPerPage: 1000 },
		);
		return items.map((json) => ({ json, pairedItem: { item: i } }));
	},
};

export function isCategoryOperationSupported(operation: string): boolean {
	return operation in handlers;
}

export async function executeCategoryOperation(
	this: IExecuteFunctions,
	operation: string,
	i: number,
): Promise<INodeExecutionData[]> {
	const handler = handlers[operation];
	if (!handler) {
		throw new NodeOperationError(
			this.getNode(),
			`The category operation "${operation}" is not implemented yet.`,
			{ itemIndex: i },
		);
	}
	return handler.call(this, i);
}
