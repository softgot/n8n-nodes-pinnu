/**
 * Calls to Pinnu's database API with the signed-in user's token. Row level security applies, so the
 * node only reaches notes the user can open, never locked notes, and cannot delete anything
 * permanently.
 */
import {
	NodeApiError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestMethods,
	type ILoadOptionsFunctions,
	type JsonObject,
} from 'n8n-workflow';

import { explainError } from './helpers';

const API = 'https://oqjtaomuhbgzqmxkyfpn.supabase.co';
// The publishable identifier of Pinnu's project, sent as the "apikey" header. It is not a secret:
// the web app ships the same value, and it grants nothing without a signed-in user.
const PUBLIC_PROJECT_ID = 'sb_publishable_-ykfmtb2aatOENvYURJNTw_OVcunZjr';

/**
 * The signed-in user's id, from the standard OpenID userinfo endpoint. Null if it cannot be read:
 * the node then still works (the change may already be saved) and marks the text as another person's.
 */
export async function pinnuUserId(this: IExecuteFunctions): Promise<string | null> {
	try {
		const info = (await this.helpers.httpRequestWithAuthentication.call(this, 'pinnuOAuth2Api', {
			method: 'GET',
			url: `${API}/auth/v1/oauth/userinfo`,
			headers: { apikey: PUBLIC_PROJECT_ID },
			json: true,
		})) as { sub?: unknown } | undefined;
		return typeof info?.sub === 'string' ? info.sub : null;
	} catch {
		return null;
	}
}

export async function pinnuRequest<T>(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	headers: Record<string, string> = {},
): Promise<T> {
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(this, 'pinnuOAuth2Api', {
			method,
			url: `${API}/rest/v1/${path}`,
			headers: { apikey: PUBLIC_PROJECT_ID, ...headers },
			body,
			json: true,
		})) as T;
	} catch (error) {
		const message = explainError(error);
		throw new NodeApiError(this.getNode(), error as JsonObject, message ? { message } : {});
	}
}
