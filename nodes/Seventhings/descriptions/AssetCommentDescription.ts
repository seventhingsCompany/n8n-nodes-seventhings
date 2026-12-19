/**
 * UI properties for the Asset Comment resource (object comments, API v0.21728).
 */

import type { INodeProperties } from 'n8n-workflow';

const UUID_REGEX =
	'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';

export const assetCommentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['assetComment'] } },
	options: [
		{
			name: 'Create',
			value: 'create',
			description: 'Add a comment to an asset',
			action: 'Create an asset comment',
		},
		{
			name: 'Delete',
			value: 'delete',
			description: 'Delete a comment of an asset',
			action: 'Delete an asset comment',
		},
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Get the comments of an asset',
			action: 'Get many asset comments',
		},
		{
			name: 'Reopen',
			value: 'reopen',
			description: 'Mark a resolved comment as open again',
			action: 'Reopen an asset comment',
		},
		{
			name: 'Resolve',
			value: 'resolve',
			description: 'Mark a comment as resolved',
			action: 'Resolve an asset comment',
		},
	],
	default: 'getAll',
};

const ALL_OPERATIONS = ['create', 'delete', 'getAll', 'reopen', 'resolve'];

export const assetCommentFields: INodeProperties[] = [
	{
		displayName: 'Asset',
		name: 'assetId',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		description: 'The asset the comment belongs to',
		displayOptions: { show: { resource: ['assetComment'], operation: ALL_OPERATIONS } },
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: { searchListMethod: 'searchAssets', searchable: true },
			},
			{
				displayName: 'By UUID',
				name: 'id',
				type: 'string',
				placeholder: 'f4849c54-0437-477a-913c-479c4aebd928',
				validation: [
					{
						type: 'regex',
						properties: { regex: UUID_REGEX, errorMessage: 'Not a valid asset UUID' },
					},
				],
			},
		],
	},
	{
		displayName: 'Comment Text',
		name: 'commentText',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		required: true,
		description: 'The text of the comment',
		displayOptions: { show: { resource: ['assetComment'], operation: ['create'] } },
	},
	{
		displayName: 'Comment UUID',
		name: 'commentId',
		type: 'string',
		default: '',
		required: true,
		placeholder: '8b5d8c3e-3f7c-4a1a-9f5b-2e6a1c0d4b11',
		description: 'The UUID of the comment, for example from Get Many',
		displayOptions: {
			show: { resource: ['assetComment'], operation: ['delete', 'reopen', 'resolve'] },
		},
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show: { resource: ['assetComment'], operation: ['getAll'] } },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		default: 50,
		typeOptions: { minValue: 1 },
		description: 'Max number of results to return',
		displayOptions: {
			show: { resource: ['assetComment'], operation: ['getAll'], returnAll: [false] },
		},
	},
];
