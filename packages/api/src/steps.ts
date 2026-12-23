import { apiPath } from "./http"

export const steps = (
  appOrigin: string,
) => String.raw`Call this API from a terminal with curl and openssl. Run every step in the same terminal.

## Connect

Open the address this prints, sign in and choose **Allow**. The browser then fails to load a page at 127.0.0.1, which is expected. Copy that page's address and paste it into the terminal.

~~~sh
APP=${appOrigin}
REDIRECT=http://127.0.0.1:8400/callback
VERIFIER=$(openssl rand -hex 32)
CHALLENGE=$(printf %s "$VERIFIER" | openssl dgst -sha256 -binary | openssl base64 -A | tr '+/' '-_' | tr -d '=')
echo "$APP/api/auth/oauth2/authorize?response_type=code&client_id=direct&redirect_uri=$REDIRECT&scope=api%20offline_access&code_challenge=$CHALLENGE&code_challenge_method=S256"
printf 'Paste the address: '; read -r CALLBACK
~~~

Then exchange its code for tokens, which stay in this terminal's variables. This prints only errors.

~~~sh
CODE=$(printf %s "$CALLBACK" | sed 's/.*[?&]code=//; s/&.*//')
field() { sed -n 's/.*"'"$1"'": *"\([^"]*\)".*/\1/p'; }
save() {
  NEW=$(printf %s "$1" | field access_token)
  if [ -n "$NEW" ]; then ACCESS=$NEW; REFRESH=$(printf %s "$1" | field refresh_token); else printf 'Failed: %s\n' "$1"; fi
}
save "$(curl -sS "$APP/api/auth/oauth2/token" -d client_id=direct -d grant_type=authorization_code -d "redirect_uri=$REDIRECT" -d "code_verifier=$VERIFIER" --data-urlencode "code=$CODE")"
~~~

## Read and update

This prints your organization, then renames it to Acme Labs.

~~~sh
LIST=$(curl -sS "$APP${apiPath}/organizations" -H "Authorization: Bearer $ACCESS"); printf '%s\n' "$LIST"
ID=$(printf %s "$LIST" | field id)
curl -sS -X PUT "$APP${apiPath}/organizations/$ID" -H "Authorization: Bearer $ACCESS" -H 'Content-Type: application/json' -d '{"name":"Acme Labs"}'; echo
~~~

## Renew

When a call returns 401, get new tokens. If this prints an error, try once more, then connect again.

~~~sh
save "$(curl -sS "$APP/api/auth/oauth2/token" -d client_id=direct -d grant_type=refresh_token --data-urlencode "refresh_token=$REFRESH")"
~~~

## Revoke access

In [the app](${appOrigin}/app), under **Connected clients**, choose **Disconnect**. Its tokens stop working at once.
`
