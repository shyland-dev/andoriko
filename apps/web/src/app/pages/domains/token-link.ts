import { CLOUDFLARE_PERMISSIONS } from '@andoriko/contracts';

const permissions = CLOUDFLARE_PERMISSIONS.map(({ key, type }) => ({ key, type }));

/**
 * Abre a criação de um token da conta, já com as permissões. Só o token da conta aceita o id delas:
 * no de usuário, as de e-mail sumiriam sem aviso.
 */
export const TOKEN_LINK = `https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=${encodeURIComponent(JSON.stringify(permissions))}&name=Andoriko`;
