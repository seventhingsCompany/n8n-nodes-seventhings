/**
 * Shared "Filter Rows" / "Sort Rows" fixed collections for the paged list
 * endpoints added in API v0.21728 (task list, user list, files, persons).
 */

import type { INodeProperties } from 'n8n-workflow';

import {
	FILTER_OPERATOR_OPTIONS,
	LOWERCASE_SORT_DIRECTION_OPTIONS,
} from '../transport/sdkListOptions';

export function filterRowsProperty(
	resource: string,
	fieldHint: string,
	operations: string[] = ['getAll'],
): INodeProperties {
	return {
		displayName: 'Filter Rows',
		name: 'filterRows',
		type: 'fixedCollection',
		placeholder: 'Add Filter',
		default: {},
		typeOptions: { multipleValues: true },
		description: `Additional filters. Filterable fields: ${fieldHint.replace(/\.$/, '')}.`,
		displayOptions: { show: { resource: [resource], operation: operations } },
		options: [
			{
				displayName: 'Filter',
				name: 'filters',
				values: [
					{ displayName: 'Field', name: 'field', type: 'string', default: '', required: true },
					{
						displayName: 'Operator',
						name: 'operator',
						type: 'options',
						default: 'eq',
						options: FILTER_OPERATOR_OPTIONS,
					},
					{
						displayName: 'Values',
						name: 'values',
						type: 'string',
						default: '',
						required: true,
						description: 'Comma-separated values for multi-value operators',
					},
				],
			},
		],
	};
}

/** Sort rows with the lowercase directions the task list requires (defaults to Created At). */
export function lowercaseSortRowsProperty(
	resource: string,
	fields: Array<{ name: string; value: string }>,
	operations: string[] = ['getAll'],
): INodeProperties {
	return {
		displayName: 'Sort',
		name: 'sortRows',
		type: 'fixedCollection',
		placeholder: 'Add Sort',
		default: {},
		typeOptions: { multipleValues: true },
		displayOptions: { show: { resource: [resource], operation: operations } },
		options: [
			{
				displayName: 'Sort',
				name: 'sort',
				values: [
					{
						displayName: 'Field',
						name: 'field',
						type: 'options',
						default: 'created_at',
						options: fields,
					},
					{
						displayName: 'Direction',
						name: 'direction',
						type: 'options',
						default: 'desc',
						options: LOWERCASE_SORT_DIRECTION_OPTIONS,
					},
				],
			},
		],
	};
}
