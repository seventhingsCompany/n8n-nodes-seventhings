/**
 * Asset Comment operation handlers (object comments, API v0.21728).
 *
 *   getAll   GET    /customer-api/v1/object/{asset}/comments                          (paged)
 *   create   POST   /customer-api/v1/object/{asset}/comments  { text }                (201 + Location-UUID)
 *   delete   DELETE /customer-api/v1/object/{asset}/comments/{comment}
 *   resolve  PUT    /customer-api/v1/object/{asset}/comments/{comment}/resolution
 *   reopen   DELETE /customer-api/v1/object/{asset}/comments/{comment}/resolution
 *
 * There is no "get one comment" endpoint, so write operations return a small
 * confirmation object rather than the comment.
 */

import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import {
	locationHeader,
	locationUuidHeader,
	seventhingsApiRequest,
	seventhingsApiRequestAllItems,
	uuidFromLocation,
	validateUuid,
} from '../../transport';

const OBJECT_PATH = '/customer-api/v1/object';

type CommentHandler = (this: IExecuteFunctions, i: number) => Promise<INodeExecutionData[]>;

function uuidParameter(this: IExecuteFunctions, i: number, name: string, label: string): string {
	const value = this.getNodeParameter(name, i, undefined, { extractValue: true });
	try {
		return validateUuid(value, label);
	} catch (error) {
		throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
	}
}

function commentsPath(asset: string, comment?: string, suffix = ''): string {
	return `${OBJECT_PATH}/${asset}/comments${comment ? `/${comment}` : ''}${suffix}`;
}

const handlers: Record<string, CommentHandler> = {
	async getAll(this: IExecuteFunctions, i: number) {
		const asset = uuidParameter.call(this, i, 'assetId', 'Asset UUID');
		const returnAll = this.getNodeParameter('returnAll', i, false) as boolean;
		const limit = returnAll
			? Number.POSITIVE_INFINITY
			: (this.getNodeParameter('limit', i, 50) as number);
		const items = await seventhingsApiRequestAllItems.call(
			this,
			{ path: commentsPath(asset) },
			limit,
			{ maxPerPage: 1000 },
		);
		return items.map((json) => ({ json, pairedItem: { item: i } }));
	},

	async create(this: IExecuteFunctions, i: number) {
		const asset = uuidParameter.call(this, i, 'assetId', 'Asset UUID');
		const text = String(this.getNodeParameter('commentText', i, '') ?? '');
		if (text.trim() === '') {
			throw new NodeOperationError(this.getNode(), 'Create comment: the comment text is required.', {
				itemIndex: i,
			});
		}
		const response = (await seventhingsApiRequest.call(this, {
			method: 'POST',
			path: commentsPath(asset),
			body: { text },
			headers: { 'Content-Type': 'application/json' },
			returnFullResponse: true,
		})) as { headers?: IDataObject };
		const uuid =
			locationUuidHeader(response.headers) ?? uuidFromLocation(locationHeader(response.headers));
		if (!uuid) {
			throw new NodeOperationError(
				this.getNode(),
				'Create comment: the API did not return a UUID for the new comment.',
				{ itemIndex: i },
			);
		}
		return [{ json: { uuid, asset_uuid: asset, text }, pairedItem: { item: i } }];
	},

	async delete(this: IExecuteFunctions, i: number) {
		const asset = uuidParameter.call(this, i, 'assetId', 'Asset UUID');
		const comment = uuidParameter.call(this, i, 'commentId', 'Comment UUID');
		await seventhingsApiRequest.call(this, { method: 'DELETE', path: commentsPath(asset, comment) });
		return [
			{ json: { uuid: comment, asset_uuid: asset, deleted: true }, pairedItem: { item: i } },
		];
	},

	async resolve(this: IExecuteFunctions, i: number) {
		const asset = uuidParameter.call(this, i, 'assetId', 'Asset UUID');
		const comment = uuidParameter.call(this, i, 'commentId', 'Comment UUID');
		await seventhingsApiRequest.call(this, {
			method: 'PUT',
			path: commentsPath(asset, comment, '/resolution'),
		});
		return [
			{ json: { uuid: comment, asset_uuid: asset, resolved: true }, pairedItem: { item: i } },
		];
	},

	async reopen(this: IExecuteFunctions, i: number) {
		const asset = uuidParameter.call(this, i, 'assetId', 'Asset UUID');
		const comment = uuidParameter.call(this, i, 'commentId', 'Comment UUID');
		await seventhingsApiRequest.call(this, {
			method: 'DELETE',
			path: commentsPath(asset, comment, '/resolution'),
		});
		return [
			{ json: { uuid: comment, asset_uuid: asset, resolved: false }, pairedItem: { item: i } },
		];
	},
};

export function isAssetCommentOperationSupported(operation: string): boolean {
	return operation in handlers;
}

export async function executeAssetCommentOperation(
	this: IExecuteFunctions,
	operation: string,
	i: number,
): Promise<INodeExecutionData[]> {
	const handler = handlers[operation];
	if (!handler) {
		throw new NodeOperationError(
			this.getNode(),
			`The asset comment operation "${operation}" is not implemented yet.`,
			{ itemIndex: i },
		);
	}
	return handler.call(this, i);
}
