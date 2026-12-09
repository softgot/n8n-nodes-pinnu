// The built node, run against an invented n8n: which calls each operation makes. Run with:
// npm run build && npm test

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, test } from 'node:test';

const require = createRequire(import.meta.url);
const built = new URL('../dist/nodes/Pinnu/Pinnu.node.js', import.meta.url);

const ID = '7e57a000-0000-4000-8000-000000000001';
const row = (fields = {}) => ({
	id: ID,
	title: 'Shopping',
	body: '- [ ] Milk',
	color: 'white',
	label_ids: [],
	pinned: false,
	archived: false,
	reminder_at: null,
	created_at: 'c',
	edited_at: 'e',
	origin: null,
	version: 1,
	edited_via: null,
	edited_by: 'me',
	...fields,
});

describe('Pinnu node', { skip: existsSync(built) ? false : 'run npm run build first' }, () => {
	async function run(
		parameters,
		answers = () => [row()],
		{ continueOnFail = false, userinfo = () => ({ sub: 'me' }) } = {},
	) {
		const { Pinnu } = require('../dist/nodes/Pinnu/Pinnu.node.js');
		const calls = [];
		const context = {
			getInputData: () => [{ json: {} }],
			getNodeParameter: (name, _item, fallback) =>
				name in parameters ? parameters[name] : fallback,
			getNode: () => ({ name: 'Pinnu', type: 'pinnu', typeVersion: 1 }),
			continueOnFail: () => continueOnFail,
			helpers: {
				async httpRequestWithAuthentication(credential, options) {
					assert.equal(credential, 'pinnuOAuth2Api');
					// The token goes to Pinnu's own project and nowhere else.
					const project = 'https://oqjtaomuhbgzqmxkyfpn.supabase.co';
					if (options.url === `${project}/auth/v1/oauth/userinfo`) return userinfo();
					assert.ok(options.url.startsWith(`${project}/rest/v1/`));
					const path = options.url.split('/rest/v1/')[1];
					calls.push({ method: options.method, path, body: options.body });
					return answers(options.method, path);
				},
			},
		};
		const [items] = await new Pinnu().execute.call(context);
		return { calls, items };
	}

	test('add checklist item appends task lines in one step', async () => {
		const { calls, items } = await run({
			operation: 'addChecklistItem',
			noteId: ID,
			items: 'Bread\nEggs',
		});
		assert.deepEqual(calls[0], {
			method: 'POST',
			path: 'rpc/append_to_note',
			body: { p_note_id: ID, p_text: '- [ ] Bread\n- [ ] Eggs' },
		});
		assert.equal(calls.at(-1).path, 'rpc/touch_ai_client');
		assert.equal(items[0].json.url, `https://pinnu.app/anteckning/${ID}`);
	});

	test('create with labels makes the missing label first', async () => {
		const { calls } = await run(
			{
				operation: 'create',
				title: 'T',
				content: 'B',
				external: false,
				additionalFields: { labels: 'Work, New' },
			},
			(method, path) => {
				if (path.startsWith('labels?select=id,name')) return [{ id: 'l1', name: 'work' }];
				if (path.startsWith('labels?select=id')) return [{ id: 'l2' }];
				return [row()];
			},
		);
		const created = calls.find((c) => c.method === 'POST' && c.path.startsWith('notes?'));
		assert.deepEqual(created.body.label_ids, ['l1', 'l2']);
		assert.equal(calls.filter((c) => c.method === 'POST' && c.path.startsWith('labels')).length, 1);
	});

	test('content from someone else goes through capture_web, which marks the note', async () => {
		const { calls } = await run(
			{ operation: 'create', title: 'Mail', content: 'text', external: true, additionalFields: {} },
			(method, path) => (path === 'rpc/capture_web' ? ID : [row({ origin: 'web' })]),
		);
		assert.equal(calls[0].path, 'rpc/capture_web');
		assert.ok(!calls.some((c) => c.method === 'POST' && c.path.startsWith('notes')));
	});

	test('the output says when another person wrote the note', async () => {
		const answers = () => [row({ edited_by: 'someone' }), row()];
		const parameters = { operation: 'getAll', returnAll: false, limit: 50, filters: {} };
		const { items } = await run(parameters, answers);
		assert.deepEqual(
			items.map((item) => item.json.writtenBy),
			['other_person', 'user'],
		);
		// If the user cannot be identified, nothing is passed off as the user's own.
		const unknown = await run(parameters, answers, {
			userinfo: () => {
				throw new Error('down');
			},
		});
		assert.deepEqual(
			unknown.items.map((item) => item.json.writtenBy),
			['other_person', 'other_person'],
		);
	});

	test('a made-up note id never reaches the server', async () => {
		await assert.rejects(run({ operation: 'get', noteId: 'x&select=*' }), /not a Pinnu note ID/);
		const { calls, items } = await run({ operation: 'get', noteId: 'nope' }, undefined, {
			continueOnFail: true,
		});
		assert.equal(calls.length, 0);
		assert.match(items[0].json.error, /not a Pinnu note ID/);
	});

	test('get many pages until the limit', async () => {
		const { calls, items } = await run(
			{ operation: 'getAll', returnAll: false, limit: 250, filters: { search: 'milk' } },
			(method, path) =>
				path.startsWith('notes?')
					? Array.from({ length: Number(/limit=(\d+)/.exec(path)[1]) }, () => row())
					: null,
		);
		assert.equal(items.length, 250);
		assert.equal(calls.filter((c) => c.path.startsWith('notes?')).length, 2);
		assert.match(calls[1].path, /limit=50&offset=200$/);
	});
});
