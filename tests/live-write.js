// Opt-in WRITE checks for the v0.21728 operations against a real instance. Everything it creates
// is deleted again (files cannot be deleted by the API, so no file is uploaded).
// Run: node --env-file=/path/to/.env tests/live-write.js  (see live-smoke.js for variables;
// SEVENTHINGS_BASE_URL overrides the origin for this harness only).
const assert = require('node:assert/strict');
const { Seventhings } = require('../dist/nodes/Seventhings/Seventhings.node');
const { SeventhingsApi } = require('../dist/credentials/SeventhingsApi.credentials');

const env = process.env;
const credentials = {
  subdomain: env.SEVENTHINGS_SUBDOMAIN || 'conformance',
  username: env.SEVENTHINGS_USERNAME, password: env.SEVENTHINGS_PASSWORD, clientId: env.SEVENTHINGS_CLIENT_ID,
};
let token;
async function request(options, authenticated = false) {
  if (authenticated) options = await new SeventhingsApi().authenticate({ ...credentials, sessionToken: token }, options);
  const url = new URL(options.url, options.baseURL);
  if (env.SEVENTHINGS_BASE_URL) { const t = new URL(env.SEVENTHINGS_BASE_URL); url.protocol = t.protocol; url.host = t.host; }
  for (const [k, v] of Object.entries(options.qs || {})) for (const e of Array.isArray(v) ? v : [v]) url.searchParams.append(k, String(e));
  const headers = { ...options.headers };
  let body = options.body;
  if (body && !(body instanceof URLSearchParams) && typeof body !== 'string') { body = JSON.stringify(body); headers['Content-Type'] ||= 'application/json'; }
  const res = await fetch(url, { method: options.method || 'GET', headers, body, signal: AbortSignal.timeout(30000), redirect: 'error' });
  const text = await res.text();
  if (!res.ok) { const e = new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`); e.statusCode = res.status; throw e; }
  const data = text ? JSON.parse(text) : '';
  return options.returnFullResponse ? { body: data, headers: Object.fromEntries(res.headers), statusCode: res.status } : data;
}
function context(parameters) {
  return {
    getNode: () => ({ name: 'live', type: 'seventhings', typeVersion: 1, parameters: {}, position: [0, 0] }),
    getCredentials: async () => credentials,
    getNodeParameter(name, _i, fallback, settings) {
      const v = parameters[name] ?? fallback;
      return settings?.extractValue && v && typeof v === 'object' ? v.value : v;
    },
    getInputData: () => [{ json: {} }], continueOnFail: () => false,
    helpers: { httpRequest: (o) => request(o), httpRequestWithAuthentication: (_n, o) => request(o, true) },
  };
}
const node = new Seventhings();
const run = async (p) => (await node.execute.call(context(p)))[0].map((i) => i.json);

async function main() {
  const session = await new SeventhingsApi().preAuthentication.call(context({}), credentials);
  token = session.sessionToken;
  const cleanup = [];
  const stamp = `n8n-live-${Date.now()}`;
  try {
    const [asset] = await run({ resource: 'asset', operation: 'getAll', returnAll: false, limit: 1 });
    const assetId = asset.uuid || asset.asset_uuid;
    const [user] = await run({ resource: 'user', operation: 'getAll', returnAll: false, limit: 1, options: { sortBy: 'id' } });

    // categories
    const cats = await run({ resource: 'category', operation: 'getAll', returnAll: true });
    assert.ok(cats.length > 0 && cats[0].name && cats[0].uuid); console.log(`PASS category.getAll: ${cats.length}`);

    // comments: create -> list -> resolve -> reopen -> delete
    const [created] = await run({ resource: 'assetComment', operation: 'create', assetId, commentText: stamp });
    assert.match(created.uuid, /^[0-9a-f-]{36}$/);
    cleanup.push(() => run({ resource: 'assetComment', operation: 'delete', assetId, commentId: created.uuid }).catch(() => {}));
    let list = await run({ resource: 'assetComment', operation: 'getAll', assetId, returnAll: true });
    assert.equal(list.find((c) => c.uuid === created.uuid)?.resolution, null);
    await run({ resource: 'assetComment', operation: 'resolve', assetId, commentId: created.uuid });
    list = await run({ resource: 'assetComment', operation: 'getAll', assetId, returnAll: true });
    assert.ok(list.find((c) => c.uuid === created.uuid).resolution?.at);
    await run({ resource: 'assetComment', operation: 'reopen', assetId, commentId: created.uuid });
    list = await run({ resource: 'assetComment', operation: 'getAll', assetId, returnAll: true });
    assert.equal(list.find((c) => c.uuid === created.uuid).resolution, null);
    await run({ resource: 'assetComment', operation: 'delete', assetId, commentId: created.uuid });
    list = await run({ resource: 'assetComment', operation: 'getAll', assetId, returnAll: true });
    assert.ok(!list.some((c) => c.uuid === created.uuid)); console.log('PASS assetComment create/list/resolve/reopen/delete');

    // paged history
    const hist = await run({ resource: 'asset', operation: 'getHistory', assetId, returnAll: true });
    assert.ok(hist.length > 0 && hist[0].type); console.log(`PASS asset.getHistory (paged-history): ${hist.length}`);

    // task with tags: create, keep on update, replace, clear, filter, sort
    const base = { resource: 'task', title: stamp, deadline: '2030-01-01T00:00:00Z', assignees: [user.uuid], referenceAssetUuid: assetId, reminderMode: 'none' };
    const [task] = await run({ ...base, operation: 'create', additionalFields: { tags: [stamp, 'n8n-live-b'] } });
    cleanup.push(() => run({ resource: 'task', operation: 'delete', taskId: task.uuid }).catch(() => {}));
    assert.deepEqual([...task.tags].sort(), ['n8n-live-b', stamp].sort());
    let [t] = await run({ resource: 'task', operation: 'update', taskId: task.uuid, additionalFields: { comment: 'kept' } });
    assert.equal(t.tags.length, 2, 'omitted tags are kept');
    [t] = await run({ resource: 'task', operation: 'update', taskId: task.uuid, additionalFields: { tags: ['only-one'] } });
    assert.deepEqual(t.tags, ['only-one']);
    const byTag = await run({ resource: 'task', operation: 'getAll', returnAll: true, filters: { tags: ['only-one'] }, sortRows: { sort: [{ field: 'deadline', direction: 'DESC' }] } });
    assert.ok(byTag.some((x) => x.uuid === task.uuid));
    [t] = await run({ resource: 'task', operation: 'update', taskId: task.uuid, additionalFields: { clearTags: true } });
    assert.deepEqual(t.tags, []); console.log('PASS task tags create/keep/replace/filter/clear + task-list sort');
    await run({ resource: 'task', operation: 'delete', taskId: task.uuid });

    // rental: tags + notify, then overlapping create -> 400
    const rental = { resource: 'rentalCase', title: stamp, renterType: 'plain', renterValue: 'n8n live', referenceAssetUuid: assetId, issueDate: '2031-03-01', dueDate: '2031-03-02', issueDateReminderUnit: 'days', issueDateReminderValue: 1, dueDateReminderUnit: 'days', dueDateReminderValue: 1, comment: 'live', responsibleUserUuid: user.uuid };
    const [rc] = await run({ ...rental, operation: 'create', additionalFields: { tags: [stamp], notify: false } });
    cleanup.push(() => run({ resource: 'rentalCase', operation: 'delete', rentalCaseId: rc.uuid }).catch(() => {}));
    assert.ok(Array.isArray(rc.skipped_object_uuids)); assert.deepEqual(rc.tags, [stamp]);
    let [ru] = await run({ resource: 'rentalCase', operation: 'update', rentalCaseId: rc.uuid, updateFields: { comment: 'edited' } });
    assert.deepEqual(ru.tags, [stamp], 'omitted tags are kept');
    [ru] = await run({ resource: 'rentalCase', operation: 'update', rentalCaseId: rc.uuid, updateFields: { notify: false, clearTags: true } });
    assert.deepEqual(ru.tags, []); assert.equal(ru.notify, false);
    await assert.rejects(run({ ...rental, operation: 'create' }), (e) => /400|Bad request|not available/i.test(e.message));
    console.log('PASS rentalCase tags/notify/skipped_object_uuids; overlapping create rejected');
    await run({ resource: 'rentalCase', operation: 'delete', rentalCaseId: rc.uuid });
  } finally {
    for (const fn of cleanup.reverse()) await fn();
  }
  console.log('Live write checks complete; created records were cleaned up.');
}
main().catch((e) => { console.error('FAIL', e.message); process.exitCode = 1; });
