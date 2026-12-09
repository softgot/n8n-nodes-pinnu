import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

/**
 * Sign in with Pinnu. n8n registers itself with Pinnu's authorization server (dynamic client
 * registration) and uses the authorization code flow with PKCE, so there is no client id or secret
 * to copy. n8n stores the tokens encrypted with its other credentials.
 */
export class PinnuOAuth2Api implements ICredentialType {
	name = 'pinnuOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'Pinnu OAuth2 API';

	icon: Icon = {
		light: 'file:../nodes/Pinnu/pinnu.svg',
		dark: 'file:../nodes/Pinnu/pinnu.dark.svg',
	};

	documentationUrl = 'https://github.com/softgot/n8n-nodes-pinnu#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Use Dynamic Client Registration',
			name: 'useDynamicClientRegistration',
			type: 'hidden',
			default: true,
		},
		{
			// n8n reads the sign-in endpoints from this address (OAuth protected resource metadata).
			displayName: 'Server URL',
			name: 'serverUrl',
			type: 'hidden',
			default: 'https://pinnu.app/mcp',
		},
		{
			displayName: 'Grant Type',
			name: 'grantType',
			type: 'hidden',
			default: 'pkce',
		},
		{
			displayName: 'Scope',
			name: 'scope',
			type: 'hidden',
			default: 'email',
		},
		{
			displayName: 'Authentication',
			name: 'authentication',
			type: 'hidden',
			default: 'body',
		},
	];
}
