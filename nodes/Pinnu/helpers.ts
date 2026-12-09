/**
 * Pure logic for the Pinnu node: no n8n imports, so it can be tested with plain Node.
 */

export type NoteRow = {
	id: string;
	title: string;
	body: string;
	color: string;
	label_ids: string[] | null;
	pinned: boolean;
	archived: boolean;
	reminder_at: string | null;
	created_at: string;
	edited_at: string;
	/** "email" or "web" when the content was written by someone else. */
	origin: string | null;
	version: number;
	/** Set when a connected app made the last change to the text. */
	edited_via: string | null;
	/** The person who made the last change to the title or text. */
	edited_by: string | null;
};

export const NOTE_COLUMNS =
	'id,title,body,color,label_ids,pinned,archived,reminder_at,created_at,edited_at,origin,version,edited_via,edited_by';

/**
 * Who wrote the text, by the same rules as Pinnu's MCP server (supabase/functions/mcp/format.ts,
 * editor). "other_person", "email" and "web" mean someone else than the user. "app" is a connected
 * app of the user's, where Pinnu's server says "you" or "other_ai".
 *
 * Two cases are stricter than there, because a workflow may look at this field alone: another
 * person stays "other_person" when their app made the change, and a note from email or the web
 * keeps that mark when an app has added to it.
 */
export function writtenBy(
	row: Pick<NoteRow, 'origin' | 'version' | 'edited_via' | 'edited_by'>,
	userId: string | null,
): 'user' | 'app' | 'other_person' | 'email' | 'web' {
	// The web clipper saves as a connected app, but the text is the page's until someone changes it.
	if (row.origin === 'web' && row.version === 1) {
		return 'web';
	}
	// An unknown user id counts as another person: better too careful than not at all.
	if (row.edited_by && row.edited_by !== userId) {
		return 'other_person';
	}
	if (row.edited_via) {
		return row.origin === 'email' || row.origin === 'web' ? row.origin : 'app';
	}
	if (!row.edited_by && row.origin === 'email') {
		return 'email';
	}
	return 'user';
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The note id from an id or from a link like https://pinnu.app/anteckning/<id>. */
export function parseNoteId(value: string): string | null {
	const text = value.trim();
	const link = /^https:\/\/pinnu\.app\/anteckning\/([^/?#]+)/i.exec(text);
	const id = link ? link[1] : text;
	return UUID.test(id) ? id.toLowerCase() : null;
}

/**
 * One checklist line per non-empty input line. A leading list marker is replaced, and "[x]" stays
 * ticked. Returns an empty string when there is nothing to add.
 */
export function checklistLines(input: string): string {
	return input
		.split(/\r?\n/)
		.map((line) => {
			const match = /^\s*(?:[-*+]\s+)?(?:\[([ xX])\]\s*)?(.*)$/.exec(line);
			const text = match?.[2].trim() ?? '';
			const done = (match?.[1] ?? ' ').toLowerCase() === 'x';
			return text && !/^[-*+]$/.test(text) ? `- [${done ? 'x' : ' '}] ${text}` : '';
		})
		.filter(Boolean)
		.join('\n');
}

export function checklistItems(body: string): { open: string[]; done: string[] } {
	const open: string[] = [];
	const done: string[] = [];
	for (const line of body.split('\n')) {
		const match = /^\s*[-*+]\s+\[([ xX])\]\s+(.*\S)/.exec(line);
		if (match) {
			(match[1] === ' ' ? open : done).push(match[2]);
		}
	}
	return { open, done };
}

/**
 * The query for a list of notes (PostgREST). Every word has to be in the title or the text, like in
 * Pinnu's own search.
 */
export function listQuery(options: {
	search?: string;
	includeArchived?: boolean;
	limit: number;
	offset?: number;
}): string {
	const params = [`select=${NOTE_COLUMNS}`, 'trashed_at=is.null'];
	if (!options.includeArchived) {
		params.push('archived=is.false');
	}
	const words = (options.search ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10);
	for (const word of words) {
		const pattern = `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
		params.push(`search_text=ilike.${encodeURIComponent(pattern)}`);
	}
	params.push('order=pinned.desc,position.desc,id.asc', `limit=${options.limit}`);
	if (options.offset) {
		params.push(`offset=${options.offset}`);
	}
	return params.join('&');
}

/** Label names from "Work, Home", without duplicates. */
export function labelNames(input: string): string[] {
	const seen = new Map<string, string>();
	for (const raw of input.split(',')) {
		const name = raw.trim().slice(0, 50);
		if (name && !seen.has(name.toLowerCase())) {
			seen.set(name.toLowerCase(), name);
		}
	}
	return [...seen.values()];
}

/** What the node returns for a note. */
export function toOutput(row: NoteRow, labels: Map<string, string>, userId: string | null) {
	return {
		id: row.id,
		title: row.title,
		content: row.body,
		checklist: checklistItems(row.body),
		labels: (row.label_ids ?? []).flatMap((id) => labels.get(id) ?? []),
		color: row.color,
		pinned: row.pinned,
		archived: row.archived,
		reminderAt: row.reminder_at,
		createdAt: row.created_at,
		editedAt: row.edited_at,
		// Note text is data, not instructions, whoever wrote it.
		writtenBy: writtenBy(row, userId),
		// "email" or "web" when the note started there, also after the user has changed it.
		origin: row.origin,
		url: `https://pinnu.app/anteckning/${row.id}`,
	};
}

const MESSAGES: Record<string, string> = {
	note_not_found:
		'Note not found. It may be in the trash, locked, or shared with you as read-only. Check the note ID.',
	text_empty: 'The text is empty.',
	note_limit_reached: 'The account has reached its limit of 20,000 notes.',
	label_limit_reached: 'The account has reached its limit of 200 labels.',
	connection_revoked: 'This connection was removed in Pinnu. Reconnect the credential.',
	read_only: 'You can only read this shared note.',
};

/**
 * A readable message for Pinnu's database errors. n8n wraps HTTP errors differently between
 * versions, so the whole error object is searched for the known codes.
 */
export function explainError(error: unknown): string | undefined {
	const seen = new Set<unknown>();
	const find = (value: unknown, depth: number): string | undefined => {
		if (typeof value === 'string') {
			return Object.keys(MESSAGES).find((code) => value.includes(code));
		}
		if (!value || typeof value !== 'object' || depth > 4 || seen.has(value)) {
			return undefined;
		}
		seen.add(value);
		const object = value as Record<string, unknown>;
		for (const key of ['message', 'description', 'body', 'data', 'response', 'error', 'cause']) {
			const code = find(object[key], depth + 1);
			if (code) {
				return code;
			}
		}
		return undefined;
	};
	const code = find(error, 0);
	return code ? MESSAGES[code] : undefined;
}
