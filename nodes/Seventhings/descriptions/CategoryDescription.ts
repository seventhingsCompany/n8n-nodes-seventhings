import type { INodeProperties } from 'n8n-workflow';

export const categoryOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['category'] } },
	options: [
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Get many asset categories',
			action: 'Get many categories',
		},
	],
	default: 'getAll',
};

export const categoryFields: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['category'], operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		default: 50,
		typeOptions: { minValue: 1 },
		description: 'Max number of results to return',
		displayOptions: {
			show: { resource: ['category'], operation: ['getAll'], returnAll: [false] },
		},
	},
];
