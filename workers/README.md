# Cloudflare account sync

Deploy `account-sync.js` as the account-only sync Worker. Bind a KV namespace as `VOLTA_ACCOUNT_SYNC`, set `FIREBASE_PROJECT_ID`, and set `APP_ORIGINS` to a comma-separated allowlist of the exact HTTPS app origins. Configure the web app's `window.VOLTA_SYNC_API` to the Worker origin (or same-origin `/api` route).

The Worker validates Firebase ID-token signatures against Google's rotating JWKS, derives storage keys from the verified Firebase `sub`, ignores client-supplied storage keys for authorization, bounds request bodies, hides account responses from caches, and rejects unapproved origins. It stores only user account data and diet logs; payment and AI secrets are not used by this Worker.
