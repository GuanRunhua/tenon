import { authClient } from "#/lib/instances/auth.instance.ts";
import { AUTH_FETCH_OPTIONS } from "#/lib/utils/auth-exception.util.ts";

// Native Auth answers null instead of 401 without a session and loads no Tenon permissions, so
// session recovery can tell a reply sent with an older cookie from an ended session.
export async function loadSession() {
  return authClient.getSession({}, AUTH_FETCH_OPTIONS);
}
