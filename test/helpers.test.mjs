// Pure logic of the node. Run with: npm test

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
	checklistItems,
	checklistLines,
	explainError,
	labelNames,
	listQuery,
	parseNoteId,
	toOutput,
	writtenBy,
} from '../nodes/Pinnu/helpers.ts';

const ID = '7e57a000-0000-4000-8000-000000000001';

test('a note id, or a link to a note, and nothing else', () => {
	assert.equal(parseNoteId(` ${ID} `), ID);
	assert.equal(parseNoteId(`https://pinnu.app/anteckning/${ID}?x=1`), ID);
	assert.equal(parseNoteId(`https://example.com/anteckning/${ID}`), null);
	// Nothing that could add filters to the query gets through.
	assert.equal(parseNoteId(`${ID}&owner_id=neq.x`), null);
	assert.equal(parseNoteId(''), null);
});

test('checklist lines: one per line, markers replaced, ticked stays ticked', () => {
	assert.equal(
		checklistLines('Milk\n- Bread\n\n- [x] Eggs\n* [ ] Coffee  \n- \n'),
		'- [ ] Milk\n- [ ] Bread\n- [x] Eggs\n- [ ] Coffee',
	);
	assert.equal(checklistLines('  \n-\n'), '');
	assert.equal(checklistLines('-5 degrees'), '- [ ] -5 degrees');
});

test('the checklist is read from the note text', () => {
	assert.deepEqual(checklistItems('Shop\n- [ ] Milk\n  - [X] Bread\n- plain\n- [ ] '), {
		open: ['Milk'],
		done: ['Bread'],
	});
});

test('search: every word, with wildcards taken literally and nothing breaking out', () => {
	const query = new URLSearchParams(listQuery({ search: 'Rent 50% a&b=c', limit: 10, offset: 20 }));
	assert.deepEqual(query.getAll('search_text'), ['ilike.%rent%', 'ilike.%50\\%%', 'ilike.%a&b=c%']);
	assert.equal(query.get('trashed_at'), 'is.null');
	assert.equal(query.get('archived'), 'is.false');
	assert.equal(query.get('limit'), '10');
	assert.equal(query.get('offset'), '20');
	assert.equal(
		new URLSearchParams(listQuery({ includeArchived: true, limit: 1 })).get('archived'),
		null,
	);
});

test('label names without duplicates', () => {
	assert.deepEqual(labelNames('Work, home ,work,,Home'), ['Work', 'home']);
});

test('the output has label names, the link and where the content came from', () => {
	const out = toOutput(
		{
			id: ID,
			title: 'T',
			body: '- [ ] a',
			color: 'white',
			label_ids: ['l1', 'gone'],
			pinned: false,
			archived: false,
			reminder_at: null,
			created_at: 'c',
			edited_at: 'e',
			origin: 'email',
			version: 1,
			edited_via: null,
			edited_by: null,
		},
		new Map([['l1', 'Work']]),
		'me',
	);
	assert.deepEqual(out.labels, ['Work']);
	assert.equal(out.writtenBy, 'email');
	assert.equal(out.origin, 'email');
	assert.ok(!('edited_by' in out), "no other person's account id in the output");
	assert.equal(out.url, `https://pinnu.app/anteckning/${ID}`);
});

test('who wrote the note', () => {
	const by = (fields, user = 'me') =>
		writtenBy({ origin: null, version: 2, edited_via: null, edited_by: 'me', ...fields }, user);
	assert.equal(by({}), 'user');
	assert.equal(by({ edited_by: 'someone' }), 'other_person');
	assert.equal(by({ edited_by: 'someone', edited_via: 'their-app' }), 'other_person');
	assert.equal(by({}, null), 'other_person');
	assert.equal(by({ edited_via: 'app-1' }), 'app');
	// A saved web page is the page's text until someone changes it, whichever app saved it.
	assert.equal(by({ origin: 'web', version: 1, edited_via: 'clipper' }), 'web');
	assert.equal(by({ origin: 'web' }), 'user');
	assert.equal(by({ origin: 'email', edited_by: null }), 'email');
	assert.equal(by({ origin: 'email' }), 'user');
	assert.equal(by({ origin: 'email', edited_via: 'app-1' }), 'email');
});

test('database errors become readable, however the HTTP error is wrapped', () => {
	assert.match(
		explainError({ response: { body: { message: 'note_not_found' } } }),
		/Note not found/,
	);
	assert.match(
		explainError({ cause: { response: { data: { message: 'connection_revoked' } } } }),
		/Reconnect/,
	);
	assert.equal(explainError(new Error('socket hang up')), undefined);
	const loop = {};
	loop.cause = loop;
	assert.equal(explainError(loop), undefined);
});
