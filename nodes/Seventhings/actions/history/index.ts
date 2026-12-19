import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { seventhingsApiRequestAllItems, validateUuid } from '../../transport';

interface HistoryResourceConfig {
	path: string;
	suffix?: string;
	maxPerPage?: number;
	parameter: string;
	label: string;
}

const historyResources = {
	// Object history moved to the paged endpoint (`/history` is deprecated since v0.21728).
	asset: {
		path: 'object',
		suffix: 'paged-history',
		maxPerPage: 200,
		parameter: 'assetId',
		label: 'Asset UUID',
	},
	location: { path: 'location', parameter: 'locationId', label: 'Location UUID' },
	person: { path: 'person', parameter: 'personId', label: 'Person UUID' },
	rentalCase: {
		path: 'rental-management/rental-case',
		parameter: 'rentalCaseId',
		label: 'Rental Case UUID',
	},
	room: { path: 'room', parameter: 'roomId', label: 'Room UUID' },
	task: { path: 'task-management/task', parameter: 'taskId', label: 'Task UUID' },
} satisfies Record<string, HistoryResourceConfig>;

type HistoryResource = keyof typeof historyResources;

export function isHistoryResource(resource: string): resource is HistoryResource {
	return Object.prototype.hasOwnProperty.call(historyResources, resource);
}

/** History payloads are deliberately kept intact, including dynamic merge events. */
export async function executeHistoryOperation(
	this: IExecuteFunctions,
	resource: HistoryResource,
	i: number,
): Promise<INodeExecutionData[]> {
	const config: HistoryResourceConfig = historyResources[resource];
	const { path, suffix = 'history', maxPerPage, parameter, label } = config;
	let uuid: string;
	try {
		uuid = validateUuid(this.getNodeParameter(parameter, i, undefined, { extractValue: true }), label);
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
	}
	const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
	const limit = returnAll ? Number.POSITIVE_INFINITY : (this.getNodeParameter('limit', i, 50) as number);
	if (!returnAll && (!Number.isInteger(limit) || limit < 1)) {
		throw new NodeOperationError(this.getNode(), 'Limit must be a positive integer.', { itemIndex: i });
	}
	// The shared collector follows `has_more` (paged object history has no total).
	const items = await seventhingsApiRequestAllItems.call(this, {
		path: `/customer-api/v1/${path}/${uuid}/${suffix}`,
	}, limit, { maxPerPage });
	return items.map((json) => ({ json, pairedItem: { item: i } }));
}
