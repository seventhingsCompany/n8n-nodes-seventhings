const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { context, UUID, OTHER_UUID } = require('./context');
const { Seventhings } = require('../dist/nodes/Seventhings/Seventhings.node');
const { SeventhingsTrigger } = require('../dist/nodes/SeventhingsTrigger/SeventhingsTrigger.node');
const { SeventhingsApi } = require('../dist/credentials/SeventhingsApi.credentials');
const transport = require('../dist/nodes/Seventhings/transport');

// Contracts from customer API v0.21728_bddd33e23_20261210 (TypeScript SDK v1.6.0).
const P = '/customer-api/v1';
const THIRD_UUID = '3b9a1f10-1111-4222-8333-444455556666';
const node = new Seventhings();

const taskInputs = { title: 'Inspect', deadline: '2026-06-01T10:00:00Z', assignees: [OTHER_UUID], referenceAssetUuid: UUID, reminderValue: 0 };
const rentalInputs = { title: 'Loan', renterType: 'plain', renterValue: 'Customer', referenceAssetUuid: UUID, issueDate: '2026-06-01T10:00:00Z', dueDate: '2026-06-10T10:00:00Z', comment: 'Note', responsibleUserUuid: OTHER_UUID };
const existingTask = { uuid: UUID, title: 'Original', comment: 'Keep', deadline: '2026-06-01', reminders: [], assignees: [OTHER_UUID], references: [{ type: 'asset', uuid: OTHER_UUID, may_open: true }], tags: ['stored'], created_at: '2026-01-01T10:00:00+00:00' };
const existingRental = { uuid: UUID, title: 'Loan', status: 'requested', issue_date: '2026-06-01', due_date: '2026-06-10', renter: { type: 'plain', value: 'Customer' }, references: [{ type: 'asset', uuid: OTHER_UUID, may_open: true }], responsible_user_uuid: OTHER_UUID, comment: 'Note', tags: ['stored'], notify: true };

// ---- registration ------------------------------------------------------------

test('new resources and operations are registered on the node', () => {
  const resources = node.description.properties.find((p) => p.name === 'resource').options.map((o) => o.value);
  assert.ok(resources.includes('assetComment'));
  assert.ok(resources.includes('category'));
  const ops = (resource) => node.description.properties
    .find((p) => p.name === 'operation' && p.displayOptions?.show?.resource?.includes(resource)).options.map((o) => o.value);
  assert.deepEqual(ops('assetComment'), ['create', 'delete', 'getAll', 'reopen', 'resolve']);
  assert.deepEqual(ops('category'), ['getAll']);
  const names = resources.map((value) => node.description.properties.find((p) => p.name === 'resource').options.find((o) => o.value === value).name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), 'resource options stay alphabetical');
});

test('compiled node no longer calls the deprecated unpaged endpoints', () => {
  const files = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') && files.push(path.join(dir, e.name))));
  walk(path.join(__dirname, '../dist'));
  const source = files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.doesNotMatch(source, /task-management\/tasks['"`]/);
  assert.doesNotMatch(source, /customer-api\/v1\/users['"`]/);
  assert.doesNotMatch(source, /\$\{path\}\/\$\{uuid\}\/history|object\/\$\{[a-z]+\}\/history/);
});

test('credential test uses the paged user list', () => {
  const { request } = new SeventhingsApi().test;
  assert.equal(request.url, `${P}/user-list`);
  assert.deepEqual(request.qs, { per_page: 1 });
});

// ---- categories ----------------------------------------------------------------

test('category getAll pages through /categories', async () => {
  const cat = (id) => ({ uuid: UUID, id, name: `C${id}`, position: id });
  const h = context({ resource: 'category', operation: 'getAll', returnAll: true }, [
    { path: `${P}/categories`, check: (r) => assert.deepEqual(r.qs, { page: 1, per_page: 1000 }), response: { items: Array.from({ length: 1000 }, (_, n) => cat(n)), page: 1, per_page: 1000, total: 1001 } },
    { path: `${P}/categories`, check: (r) => assert.equal(r.qs.page, 2), response: { items: [cat(1000)], page: 2, per_page: 1000, total: 1001 } },
  ]);
  const [items] = await h.execute();
  assert.equal(items.length, 1001);
  assert.deepEqual(items[0].pairedItem, { item: 0 });
  h.done();
});

test('category getAll honours the limit', async () => {
  const h = context({ resource: 'category', operation: 'getAll', limit: 2 }, [
    { path: `${P}/categories`, check: (r) => assert.deepEqual(r.qs, { page: 1, per_page: 2 }), response: { items: [{ uuid: UUID, id: 1, name: 'A', position: 0 }, { uuid: OTHER_UUID, id: 2, name: 'B', position: 1 }], page: 1, per_page: 2, total: 4 } },
  ]);
  assert.equal((await h.execute())[0].length, 2);
  h.done();
});

// ---- object comments -------------------------------------------------------------

test('assetComment getAll lists paged comments', async () => {
  const comment = { uuid: THIRD_UUID, text: 'Jams', written_at: '2026-12-01T10:00:00+00:00', author: { uuid: UUID, name: null }, resolution: null };
  const h = context({ resource: 'assetComment', operation: 'getAll', assetId: { value: UUID }, limit: 5 }, [
    { path: `${P}/object/${UUID}/comments`, check: (r) => assert.deepEqual(r.qs, { page: 1, per_page: 5 }), response: { items: [comment], page: 1, per_page: 5, total: 1 } },
  ]);
  const [[item]] = await h.execute();
  assert.deepEqual(item.json, comment);
  h.done();
});

for (const header of [{ 'Location-UUID': THIRD_UUID }, { location: `${P}/object/${UUID}/comments/${THIRD_UUID}` }]) {
  test(`assetComment create posts {text} and reads the UUID from ${Object.keys(header)[0]}`, async () => {
    const h = context({ resource: 'assetComment', operation: 'create', assetId: UUID, commentText: 'The drawer jams.' }, [
      { method: 'POST', path: `${P}/object/${UUID}/comments`, check: (r) => assert.deepEqual(r.body, { text: 'The drawer jams.' }), response: { headers: header, body: '' } },
    ]);
    const [[item]] = await h.execute();
    assert.deepEqual(item.json, { uuid: THIRD_UUID, asset_uuid: UUID, text: 'The drawer jams.' });
    h.done();
  });
}

test('assetComment create rejects empty text and a missing Location-UUID', async () => {
  let h = context({ resource: 'assetComment', operation: 'create', assetId: UUID, commentText: '  ' });
  await assert.rejects(h.execute(), /text is required/);
  assert.equal(h.requests.length, 0);
  h = context({ resource: 'assetComment', operation: 'create', assetId: UUID, commentText: 'x' }, [
    { method: 'POST', path: `${P}/object/${UUID}/comments`, response: { headers: {}, body: '' } },
  ]);
  await assert.rejects(h.execute(), /did not return a UUID/);
});

for (const [operation, method, suffix, expected] of [
  ['delete', 'DELETE', '', { deleted: true }],
  ['resolve', 'PUT', '/resolution', { resolved: true }],
  ['reopen', 'DELETE', '/resolution', { resolved: false }],
]) {
  test(`assetComment ${operation} uses ${method} on the comment${suffix}`, async () => {
    const h = context({ resource: 'assetComment', operation, assetId: UUID, commentId: THIRD_UUID }, [
      { method, path: `${P}/object/${UUID}/comments/${THIRD_UUID}${suffix}`, check: (r) => assert.equal(r.body, undefined), response: '' },
    ]);
    const [[item]] = await h.execute();
    assert.deepEqual(item.json, { uuid: THIRD_UUID, asset_uuid: UUID, ...expected });
    h.done();
  });

  test(`assetComment ${operation} validates UUIDs before requesting`, async () => {
    const h = context({ resource: 'assetComment', operation, assetId: UUID, commentId: 'nope' });
    await assert.rejects(h.execute(), /Comment UUID/);
    assert.equal(h.requests.length, 0);
  });
}

// ---- paged object history ---------------------------------------------------------

test('asset history follows has_more on paged-history with up to 200 entries per page', async () => {
  const entries = (n, offset = 0) => Array.from({ length: n }, (_, k) => ({ type: 'asset', date: `2026-01-01T00:00:${String(k).padStart(2, '0')}+00:00`, properties: { k: k + offset } }));
  const h = context({ resource: 'asset', operation: 'getHistory', assetId: UUID, returnAll: true }, [
    { path: `${P}/object/${UUID}/paged-history`, check: (r) => assert.deepEqual(r.qs, { page: 1, per_page: 200 }), response: { items: entries(200), page: 1, per_page: 200, has_more: true } },
    { path: `${P}/object/${UUID}/paged-history`, check: (r) => assert.equal(r.qs.page, 2), response: { items: entries(3), page: 2, per_page: 200, has_more: false } },
  ]);
  assert.equal((await h.execute())[0].length, 203);
  h.done();
});

test('asset history keeps going on a short page while has_more is true, stops on an empty page', async () => {
  const h = context({ resource: 'asset', operation: 'getHistory', assetId: UUID, returnAll: true }, [
    { path: `${P}/object/${UUID}/paged-history`, response: { items: [{ type: 'asset' }], has_more: true } },
    { path: `${P}/object/${UUID}/paged-history`, response: { items: [], has_more: true } },
  ]);
  assert.equal((await h.execute())[0].length, 1);
  h.done();
});

test('asset history respects the limit as per_page', async () => {
  const h = context({ resource: 'asset', operation: 'getHistory', assetId: UUID, limit: 20 }, [
    { path: `${P}/object/${UUID}/paged-history`, check: (r) => assert.deepEqual(r.qs, { page: 1, per_page: 20 }), response: { items: Array.from({ length: 20 }, () => ({ type: 'asset' })), has_more: true } },
  ]);
  assert.equal((await h.execute())[0].length, 20);
  h.done();
});

// ---- task list ----------------------------------------------------------------------

test('task getAll uses the paged task list, newest first, with lowercase sort', async () => {
  const h = context({ resource: 'task', operation: 'getAll', limit: 10 }, [
    { path: `${P}/task-management/task-list`, check: (r) => assert.deepEqual(r.qs, { 'sort[created_at]': 'desc', page: 1, per_page: 10 }), response: { items: [{ uuid: UUID, title: 'T', created_at: '2026-01-01T00:00:00+00:00' }], page: 1, per_page: 10, total: 1, sort: [] } },
  ]);
  const [[item]] = await h.execute();
  assert.equal(item.json.uuid, UUID);
  assert.deepEqual(item.json.tags, []);
  h.done();
});

test('task getAll lowercases sort directions and maps filters to the deepObject form', async () => {
  const h = context({
    resource: 'task', operation: 'getAll', limit: 5,
    filters: { status: 'open', assignee: OTHER_UUID, author: UUID, referenceType: 'asset', deadlineFrom: '2026-01-01T00:00:00Z', deadlineTo: '2026-02-01T00:00:00Z', tags: ['Summer festival', ' Q4 '] },
    filterRows: { filters: [{ field: 'title', operator: 'like', values: 'inspect' }] },
    sortRows: { sort: [{ field: 'deadline', direction: 'DESC' }, { field: 'title', direction: 'ASC' }] },
  }, [{ path: `${P}/task-management/task-list`, check: (r) => assert.deepEqual(r.qs, {
    'filter[status][eq]': 'open',
    'filter[assignees][like][]': [OTHER_UUID],
    'filter[author][eq]': UUID,
    'filter[reference_type][eq]': 'asset',
    'filter[deadline][gte]': '2026-01-01',
    'filter[deadline][lte]': '2026-02-01',
    'filter[tags][in][]': ['Summer festival', 'Q4'],
    'filter[title][like][]': ['inspect'],
    'sort[deadline]': 'desc',
    'sort[title]': 'asc',
    page: 1,
    per_page: 5,
  }), response: { items: [], page: 1, per_page: 5, total: 0, sort: {} } }]);
  assert.deepEqual(await h.execute(), [[]]);
  h.done();
});

test('task getAll Return All follows pages of up to 1000 and tolerates sort as [] or {}', async () => {
  const task = (n) => ({ uuid: UUID, title: `T${n}` });
  const h = context({ resource: 'task', operation: 'getAll', returnAll: true }, [
    { path: `${P}/task-management/task-list`, check: (r) => assert.deepEqual([r.qs.page, r.qs.per_page], [1, 1000]), response: { items: Array.from({ length: 1000 }, (_, n) => task(n)), page: 1, per_page: 1000, total: 1001, sort: [] } },
    { path: `${P}/task-management/task-list`, check: (r) => assert.equal(r.qs.page, 2), response: { items: [task(1000)], page: 2, per_page: 1000, total: 1001, sort: { created_at: 'DESC' } } },
  ]);
  assert.equal((await h.execute())[0].length, 1001);
  h.done();
});

test('task filters: tag longer than 64 characters is a node error before any request', async () => {
  const h = context({ resource: 'task', operation: 'getAll', filters: { tags: ['x'.repeat(65)] } });
  await assert.rejects(h.execute(), /at most 64/);
  assert.equal(h.requests.length, 0);
});

// ---- task tags ------------------------------------------------------------------------

test('task create sends tags only when there are some', async () => {
  for (const [tags, expected] of [[['Summer festival', 'Summer festival', ' Q4 ', ''], ['Summer festival', 'Q4']], [[], undefined], [undefined, undefined]]) {
    const h = context({ resource: 'task', operation: 'create', ...taskInputs, additionalFields: tags === undefined ? {} : { tags } }, [
      { method: 'POST', path: `${P}/task-management/task`, check: (r) => {
        assert.deepEqual(r.body.tags, expected);
        assert.equal('tags' in r.body, expected !== undefined);
      }, response: { headers: { 'Location-UUID': UUID }, body: '' } },
      { path: `${P}/task-management/task/${UUID}`, response: { uuid: UUID } },
    ]);
    await h.execute();
    h.done();
  }
});

async function updateTask(additionalFields) {
  let sent;
  const h = context({ resource: 'task', operation: 'update', taskId: UUID, additionalFields }, [
    { path: `${P}/task-management/task/${UUID}`, response: existingTask },
    { method: 'PUT', path: `${P}/task-management/task/${UUID}`, check: (r) => { sent = r.body; }, response: '' },
    { path: `${P}/task-management/task/${UUID}`, response: existingTask },
  ]);
  const result = await h.execute();
  h.done();
  return { sent, result };
}

test('task update omits tags to keep them, never forwards stored tags and never sends null', async () => {
  const { sent } = await updateTask({ title: 'Edited' });
  assert.equal('tags' in sent, false);
  assert.equal('created_at' in sent, false);
  assert.deepEqual(sent.references, [{ type: 'asset', uuid: OTHER_UUID }]);
});

test('task update replaces tags, and Clear Tags sends an empty list', async () => {
  assert.deepEqual((await updateTask({ tags: ['a', 'b'] })).sent.tags, ['a', 'b']);
  assert.deepEqual((await updateTask({ clearTags: true })).sent.tags, []);
  assert.equal('tags' in (await updateTask({ clearTags: false, title: 'x' })).sent, false);
  assert.equal('tags' in (await updateTask({ tags: [], title: 'x' })).sent, false, 'an empty Tags list means unset, not clear');
});

test('task update rejects Tags together with Clear Tags before any request', async () => {
  const h = context({ resource: 'task', operation: 'update', taskId: UUID, additionalFields: { tags: ['a'], clearTags: true } }, [
    { path: `${P}/task-management/task/${UUID}`, response: existingTask },
  ]);
  await assert.rejects(h.execute(), /either Tags or Clear Tags/);
});

// ---- rental cases ------------------------------------------------------------------------

async function createRental(additionalFields, createResponse) {
  let sent;
  const h = context({ resource: 'rentalCase', operation: 'create', ...rentalInputs, additionalFields }, [
    { method: 'POST', path: `${P}/rental-management/rental-case`, check: (r) => { sent = r.body; }, response: createResponse },
    { path: `${P}/rental-management/rental-case/${UUID}`, response: { uuid: UUID, status: 'requested' } },
  ]);
  const [[item]] = await h.execute();
  h.done();
  return { sent, json: item.json };
}

test('rental create exposes skipped_object_uuids from the 201 body', async () => {
  const { json } = await createRental({}, { headers: { 'Location-UUID': UUID }, body: { skipped_object_uuids: [OTHER_UUID, THIRD_UUID] } });
  assert.deepEqual(json.skipped_object_uuids, [OTHER_UUID, THIRD_UUID]);
  assert.deepEqual(json.tags, [], 'older/new records always expose tags');
  assert.equal(json.notify, false);
});

for (const body of ['', undefined, '{not json', '{"skipped_object_uuids":["' + OTHER_UUID + '"]}', { other: 1 }, { skipped_object_uuids: 'nope' }]) {
  test(`rental create skipped_object_uuids is always an array: ${JSON.stringify(body)}`, async () => {
    const { json } = await createRental({}, { headers: { location: `${P}/rental-management/rental-case/${UUID}` }, body });
    assert.ok(Array.isArray(json.skipped_object_uuids));
    assert.deepEqual(json.skipped_object_uuids, typeof body === 'string' && body.startsWith('{"skipped') ? [OTHER_UUID] : []);
  });
}

test('rental create sends tags and notify only when set', async () => {
  let { sent } = await createRental({ tags: ['loan', 'event'], notify: true }, { headers: { 'Location-UUID': UUID }, body: '' });
  assert.deepEqual(sent.tags, ['loan', 'event']);
  assert.equal(sent.notify, true);
  ({ sent } = await createRental({ notify: false, tags: [] }, { headers: { 'Location-UUID': UUID }, body: '' }));
  assert.equal(sent.notify, false);
  assert.equal('tags' in sent, false);
  ({ sent } = await createRental({}, { headers: { 'Location-UUID': UUID }, body: '' }));
  assert.equal('tags' in sent, false);
  assert.equal('notify' in sent, false);
});

test('rental create surfaces the 400 for an overlapping reservation', async () => {
  const h = context({ resource: 'rentalCase', operation: 'create', ...rentalInputs }, [
    { method: 'POST', path: `${P}/rental-management/rental-case`, error: { statusCode: 400, message: 'Rental case references are not available' } },
  ]);
  await assert.rejects(h.execute(), /not available|Bad request/i);
  h.done();
});

async function updateRental(updateFields) {
  let sent;
  const h = context({ resource: 'rentalCase', operation: 'update', rentalCaseId: UUID, updateFields }, [
    { path: `${P}/rental-management/rental-case/${UUID}`, response: existingRental },
    { method: 'PUT', path: `${P}/rental-management/rental-case/${UUID}`, check: (r) => { sent = r.body; }, response: '' },
    { path: `${P}/rental-management/rental-case/${UUID}`, response: existingRental },
  ]);
  await h.execute();
  h.done();
  return sent;
}

test('rental update keeps tags and notify unless asked, clears with [], never sends null', async () => {
  const kept = await updateRental({ title: 'Edited' });
  assert.equal('tags' in kept, false);
  assert.equal('notify' in kept, false);
  assert.deepEqual((await updateRental({ clearTags: true })).tags, []);
  assert.deepEqual((await updateRental({ tags: ['x'] })).tags, ['x']);
  const quiet = await updateRental({ notify: false });
  assert.equal(quiet.notify, false);
  for (const body of [kept, quiet]) assert.ok(!Object.values(body).includes(null) || body.tags === undefined);
  assert.equal('tags' in quiet, false);
});

test('rental update rejects Tags together with Clear Tags', async () => {
  const h = context({ resource: 'rentalCase', operation: 'update', rentalCaseId: UUID, updateFields: { tags: ['a'], clearTags: true } }, [
    { path: `${P}/rental-management/rental-case/${UUID}`, response: existingRental },
  ]);
  await assert.rejects(h.execute(), /either Tags or Clear Tags/);
});

test('rental getAll filters by tags with the deepObject form', async () => {
  const h = context({ resource: 'rentalCase', operation: 'getAll', limit: 3, filters: { tags: ['loan'] } }, [
    { path: `${P}/rental-management/rental-cases`, check: (r) => assert.deepEqual(r.qs['filter[tags][in][]'], ['loan']), response: { items: [], page: 1, per_page: 3, total: 0 } },
  ]);
  await h.execute();
  h.done();
});

// ---- users ---------------------------------------------------------------------------------

test('user getAll uses user-list with sort_by, order and filters', async () => {
  const user = (id) => ({ uuid: UUID, id, email: `u${id}@example.com`, firstname: null, lastname: null, display_name: null });
  const h = context({
    resource: 'user', operation: 'getAll', returnAll: true,
    options: { sortBy: 'lastname', order: 'desc' },
    filterRows: { filters: [{ field: 'display_name', operator: 'like', values: 'miller' }, { field: 'email', operator: 'eq', values: 'a@b.de' }] },
  }, [
    { path: `${P}/user-list`, check: (r) => assert.deepEqual(r.qs, { 'filter[display_name][like][]': ['miller'], 'filter[email][eq]': 'a@b.de', sort_by: 'lastname', order: 'desc', page: 1, per_page: 100 }), response: { items: Array.from({ length: 100 }, (_, n) => user(n)), page: 1, per_page: 100, total: 101, sort_by: 'lastname', order: 'desc' } },
    { path: `${P}/user-list`, check: (r) => assert.equal(r.qs.page, 2), response: { items: [user(100)], page: 2, per_page: 100, total: 101 } },
  ]);
  assert.equal((await h.execute())[0].length, 101);
  h.done();
});

test('searchUsers searches the display name server-side and pages', async () => {
  const h = context({}, [{ path: `${P}/user-list`, check: (r) => {
    assert.deepEqual(r.qs, { 'filter[display_name][like][]': ['max'], page: 1, per_page: 100 });
  }, response: { items: [{ uuid: UUID, email: 'max@example.com', display_name: 'Max M' }], total: 150 } }]);
  const result = await node.methods.listSearch.searchUsers.call(h.ctx, 'max');
  assert.deepEqual(result.results, [{ name: `Max M (${UUID})`, value: UUID }]);
  assert.equal(result.paginationToken, '2');
  h.done();
});

// ---- files / persons -----------------------------------------------------------------------

test('file getAll is paged with filters and sends no sort', async () => {
  const file = (n) => ({ uuid: UUID, name: `f${n}.pdf`, type: 'application/pdf', size: 1, created_at: '2026-01-01T00:00:00+00:00' });
  const h = context({
    resource: 'file', operation: 'getAll', returnAll: true,
    filterRows: { filters: [{ field: 'name', operator: 'like', values: 'invoice' }, { field: 'type', operator: 'eq', values: 'application/pdf' }] },
  }, [
    { path: `${P}/files`, check: (r) => assert.deepEqual(r.qs, { 'filter[name][like][]': ['invoice'], 'filter[type][eq]': 'application/pdf', page: 1, per_page: 1000 }), response: { items: Array.from({ length: 1000 }, (_, n) => file(n)), page: 1, per_page: 1000, total: 1020 } },
    { path: `${P}/files`, check: (r) => assert.equal(r.qs.page, 2), response: { items: Array.from({ length: 20 }, (_, n) => file(n)), page: 2, per_page: 1000, total: 1020 } },
  ]);
  assert.equal((await h.execute())[0].length, 1020);
  h.done();
});

test('file getAll still accepts a bare array from an older server', async () => {
  const h = context({ resource: 'file', operation: 'getAll', returnAll: true }, [
    { path: `${P}/files`, response: [{ uuid: UUID, name: 'a' }, { uuid: OTHER_UUID, name: 'b' }] },
  ]);
  assert.equal((await h.execute())[0].length, 2);
  h.done();
});

test('searchFiles searches the name server-side', async () => {
  const h = context({}, [{ path: `${P}/files`, check: (r) => assert.deepEqual(r.qs, { 'filter[name][like][]': ['inv'], page: 1, per_page: 100 }), response: { items: [{ uuid: UUID, name: 'invoice.pdf' }], total: 1 } }]);
  const result = await node.methods.listSearch.searchFiles.call(h.ctx, 'inv');
  assert.equal(result.results[0].value, UUID);
  assert.equal(result.paginationToken, undefined);
  h.done();
});

test('node exposes no file delete operation (the API cannot delete files)', () => {
  const fileOps = node.description.properties.find((p) => p.name === 'operation' && p.displayOptions?.show?.resource?.includes('file')).options.map((o) => o.value);
  assert.ok(!fileOps.includes('delete'));
});

test('person getAll sends filters, or quick_search which replaces them', async () => {
  const run = async (options, check) => {
    const h = context({
      resource: 'person', operation: 'getAll', limit: 2, options,
      listFilterRows: { filters: [{ field: 'email', operator: 'like', values: '@example.com' }] },
    }, [{ path: `${P}/persons`, check: (r) => check(r.qs), response: { items: [{ user_uuid: UUID }], page: 1, per_page: 2, total: 1 } }]);
    await h.execute();
    h.done();
  };
  await run({}, (qs) => assert.deepEqual(qs, { 'filter[email][like][]': ['@example.com'], page: 1, per_page: 2 }));
  await run({ quickSearch: ' Max Miller ' }, (qs) => assert.deepEqual(qs, { quick_search: 'Max Miller', page: 1, per_page: 2 }));
});

test('person getAll surfaces the HTTP 500 of an unknown filter field', async () => {
  const h = context({ resource: 'person', operation: 'getAll', limit: 2, listFilterRows: { filters: [{ field: 'bogus', operator: 'eq', values: 'x' }] } }, [
    { path: `${P}/persons`, error: { statusCode: 500, message: 'Internal Server Error' } },
  ]);
  await assert.rejects(h.execute());
  h.done();
});

// ---- field types ---------------------------------------------------------------------------

test('MULTI_SELECT and CATEGORY field definitions are mapped and coerced', () => {
  const defs = [
    { field_key: 'tags', label: 'Colours', field_type: { name: 'MULTI_SELECT' } },
    { field_key: 'cat', label: 'Category', field_type: { name: 'CATEGORY' }, is_meta_field: true },
  ];
  assert.deepEqual(transport.fieldDefinitionsToResourceMapperFields(defs).map((f) => [f.id, f.type]), [['tags', 'array'], ['cat', 'string']]);
  assert.deepEqual(transport.fieldDefinitionsToMapperFields(defs).map((f) => [f.id, f.type]), [['tags', 'array'], ['cat', 'string']]);
  assert.deepEqual(transport.coerceFieldValues(defs, { tags: ['b', 'a'], cat: 'Chairs' }), { tags: ['b', 'a'], cat: 'Chairs' });
  assert.deepEqual(transport.coerceFieldValues(defs, { tags: 'b, a' }).tags, ['b', 'a'], 'selection order is kept');
  assert.deepEqual(transport.coerceFieldValues(defs, { tags: '["x","y"]' }).tags, ['x', 'y']);
  assert.deepEqual(transport.coerceFieldValues(defs, { tags: [] }), { tags: [] });
  assert.deepEqual(transport.coerceFieldValues(defs, { tags: '' }), {}, 'blank input stays dropped');
});

test('field definition create accepts MULTI_SELECT with a string-array default', async () => {
  const options = node.description.properties.find((p) => p.name === 'fieldTypeName' && p.options?.some((o) => o.value === 'MULTI_SELECT'));
  assert.ok(options, 'MULTI_SELECT is selectable');
  const h = context({ resource: 'fieldDefinition', operation: 'create', template: 'asset', label: 'Colours', fieldTypeName: 'MULTI_SELECT', defaultValue: '["red"]', possibleValues: '["red","blue"]', constraints: '[]', attributes: '[]', relations: '[]' }, [
    { method: 'POST', path: `${P}/asset-tracking/asset/field-definition`, check: (r) => {
      assert.equal(r.body.field_type.name, 'MULTI_SELECT');
      assert.deepEqual(r.body.default_value, ['red']);
      assert.deepEqual(r.body.possible_values, ['red', 'blue']);
    }, response: { headers: { Location: `${P}/asset-tracking/asset/field-definition/${UUID}` }, body: '' } },
    { path: `${P}/asset-tracking/asset/field-definition/${UUID}`, response: { uuid: UUID, is_meta_field: false, field_type: { name: 'MULTI_SELECT' } } },
  ]);
  const [[item]] = await h.execute();
  assert.equal(item.json.is_meta_field, false, 'read-only is_meta_field passes through');
  h.done();
});

// ---- helpers --------------------------------------------------------------------------------

test('tag helpers: normalize, update semantics and defaults', () => {
  assert.deepEqual(transport.normalizeTags(' a, b ,a,,'), ['a', 'b']);
  assert.deepEqual(transport.normalizeTags(undefined), []);
  assert.throws(() => transport.normalizeTags(['x'.repeat(65)]), /at most 64/);
  assert.deepEqual(transport.normalizeTags(['x'.repeat(64)]).length, 1);
  assert.equal(transport.tagsForUpdate([], false), undefined);
  assert.deepEqual(transport.tagsForUpdate([], true), []);
  assert.deepEqual(transport.tagsForUpdate(['a'], false), ['a']);
  assert.throws(() => transport.tagsForUpdate(['a'], true), /not both/);
  assert.deepEqual(transport.normalizeTask({ uuid: UUID }).tags, []);
  assert.deepEqual(transport.normalizeTask({ uuid: UUID, tags: ['a'] }).tags, ['a']);
  const rental = transport.normalizeRentalCase({ uuid: UUID });
  assert.deepEqual([rental.tags, rental.notify], [[], false]);
  assert.equal(transport.normalizeRentalCase({ uuid: UUID, notify: true }).notify, true);
});

test('locationUuidHeader reads Location-UUID case-insensitively and ignores non-UUIDs', () => {
  assert.equal(transport.locationUuidHeader({ 'location-uuid': UUID }), UUID);
  assert.equal(transport.locationUuidHeader({ 'Location-UUID': ` ${UUID} ` }), UUID);
  assert.equal(transport.locationUuidHeader({ 'Location-UUID': 'nope' }), undefined);
  assert.equal(transport.locationUuidHeader(undefined), undefined);
});

// ---- trigger ----------------------------------------------------------------------------------

async function pollTask(event, pages, state = {}, mode = 'trigger') {
  const h = context({ event, daysAhead: 3 }, pages.map((items, n) => ({
    path: `${P}/task-management/task-list`,
    check: (r) => assert.equal(r.qs.page, n + 1),
    response: { items, page: n + 1, per_page: 2, total: 5, has_more: undefined },
  })), { state, mode });
  const result = await SeventhingsTrigger.prototype.poll.call(h.ctx);
  return { result, h };
}

test('task triggers read every page of the paged task list', async () => {
  const many = (from, n) => Array.from({ length: n }, (_, k) => ({ uuid: `00000000-0000-4000-8000-${String(from + k).padStart(12, '0')}`, status: 'open' }));
  const state = {};
  const h = context({ event: 'newTask' }, [
    { path: `${P}/task-management/task-list`, check: (r) => assert.deepEqual([r.qs.page, r.qs.per_page], [1, 1000]), response: { items: many(0, 1000), total: 1001 } },
    { path: `${P}/task-management/task-list`, check: (r) => assert.equal(r.qs.page, 2), response: { items: many(1000, 1), total: 1001 } },
  ], { state });
  assert.equal(await SeventhingsTrigger.prototype.poll.call(h.ctx), null, 'first poll seeds');
  h.done();
  assert.equal(state.seen_newTask.length, 1001);
});

test('updatedTask reseeds under a new state key instead of replaying every task after upgrade', async () => {
  const state = { signatures_updatedTask: ['stale-signature-from-0.5.0'] };
  const h = context({ event: 'updatedTask' }, [{ path: `${P}/task-management/task-list`, response: { items: [{ uuid: UUID, title: 'T', tags: [] }], total: 1 } }], { state });
  assert.equal(await SeventhingsTrigger.prototype.poll.call(h.ctx), null);
  assert.ok(state.contentSignatures_v21728_updatedTask.length === 1);
  h.done();
});

test('updatedTask and updatedRentalCase notice a tag change', async () => {
  for (const [event, listPath] of [['updatedTask', 'task-management/task-list'], ['updatedRentalCase', 'rental-management/rental-cases']]) {
    const state = {};
    const poll = async (tags) => {
      const h = context({ event }, [{ path: `${P}/${listPath}`, response: { items: [{ uuid: UUID, title: 'T', tags }], total: 1 } }], { state });
      return SeventhingsTrigger.prototype.poll.call(h.ctx);
    };
    assert.equal(await poll([]), null);
    assert.equal(await poll([]), null);
    assert.equal((await poll(['new']))?.[0].length, 1, event);
  }
});

test('task deadline events filter server-side with the deepObject form', async () => {
  const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const h = context({ event: 'taskDueSoon', daysAhead: 2 }, [{ path: `${P}/task-management/task-list`, check: (r) => {
    assert.equal(r.qs['filter[status][eq]'], 'open');
    assert.equal(r.qs['filter[deadline][gte]'], day(0));
    assert.equal(r.qs['filter[deadline][lte]'], day(2));
    assert.equal(r.qs['sort[created_at]'], 'desc');
  }, response: { items: [{ uuid: UUID, status: 'open', deadline: day(1) }], total: 1 } }], { mode: 'manual' });
  const result = await SeventhingsTrigger.prototype.poll.call(h.ctx);
  assert.equal(result[0].length, 1);
  h.done();
});
