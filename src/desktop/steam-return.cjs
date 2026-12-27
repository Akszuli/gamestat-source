const failureReasons = new Set([
  'invalid_state',
  'steam_response_invalid',
  'steam_signature_invalid',
  'invalid_return_origin',
  'return_url_invalid',
  'return_url_mismatch',
  'return_state_mismatch',
  'state_not_found',
  'steam_already_linked',
  'profile_save',
  'server_error',
]);

function parseSteamReturnLink(value) {
  try {
    const url = new URL(String(value).trim().replace(/^"|"$/g, ''));
    if (url.protocol !== 'gamestats:' || url.hostname !== 'steam-connected' || (url.pathname !== '' && url.pathname !== '/')) return null;
    const status = url.searchParams.get('status');
    if (status === 'connected') return { status };
    if (status === 'error') {
      const requestedReason = url.searchParams.get('reason') ?? '';
      return { status, reason: failureReasons.has(requestedReason) ? requestedReason : 'server_error' };
    }
    return { status: 'focus' };
  } catch {
    return null;
  }
}

module.exports = { parseSteamReturnLink };
