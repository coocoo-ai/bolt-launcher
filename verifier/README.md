# Minecraft identity verifier

This service verifies the Minecraft access token against Minecraft's profile API and returns the verified UUID plus the cape collection from that same profile response. The Worker stores the verified collection in D1 and checks cape equips against it. The launcher refreshes that inventory at most once every six hours per linked player; normal capes-page opens and equip changes use the D1 copy and do not send a Minecraft access token.

The launcher requests the `openid profile` scopes through its existing Azure public-client registration. No Azure client secret is needed in the launcher. If Microsoft does not return an ID token for an existing saved sign-in, sign out and sign in again once to grant the added scopes.

## Render free-tier setup

Render's free web services sleep after 15 minutes without traffic and can take about a minute to wake. They have monthly usage limits and are intended for testing, not production. Keep a payment method off the Render account to avoid overage billing; Render documents that services are suspended at certain limits when no payment method is attached.

1. Apply the migrations to the Worker's D1 database in order:
   - `cloudflare/migrations/0002_player_identities.sql`
   - `cloudflare/migrations/0003_cosmetic_balances.sql`
   - `cloudflare/migrations/0004_moon_cape.sql`
   - `cloudflare/migrations/0005_alpha_cape_grants.sql`
   - `cloudflare/migrations/0006_minecraft_cape_selections.sql`
   - `cloudflare/migrations/0007_minecraft_cape_ownership.sql`
2. Upload `cloudflare/assets/moon-cape.png` to the Worker's `ASSETS` R2 bucket with the object key `moon-cape.png`.
3. Put this `verifier` folder in a GitHub repository that Render can access.
4. In Render, create a **Web Service** for that repository and set its root directory to `verifier`.
5. Set the build command to `npm install`, the start command to `npm start`, and select the **Free** instance type.
6. Generate a random secret locally in PowerShell:

   ```powershell
   $bytes = New-Object byte[] 32
   $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
   $rng.GetBytes($bytes)
   $secret = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
   $rng.Dispose()
   $secret
   ```

7. Add `MINECRAFT_VERIFIER_SECRET` to the Render service's environment variables and set it to that secret. Do not put the secret in source control or chat.
8. In the Cloudflare Worker settings, add:
   - `MICROSOFT_CLIENT_ID` as a variable, using the Application (client) ID from `src/main/auth/config.ts`.
   - `MINECRAFT_VERIFIER_URL` as a variable (`https://<your-render-service>.onrender.com/verify`).
   - `MINECRAFT_VERIFIER_SECRET` as a secret using the same generated value.
9. Deploy the updated Worker. When the launcher opens with a signed-in account (or after sign-in), it checks the verifier's `/health` endpoint in the background. A first-time account link waits for that warm-up, so it can proceed while Render wakes. You can also open `https://<your-render-service>.onrender.com/health` yourself to check or wake it. A free service can still take up to about a minute to start; if startup exceeds the warm-up timeout, wait for it to finish waking and retry once.

The verifier never logs or stores the access token. For initial account linking and an expired six-hour cape cache, the launcher sends its current Minecraft access token to the Worker, which forwards it to Render over HTTPS. Render uses it for one Minecraft profile read, then returns only the UUID and cape collection; the Worker checks the UUID against the linked account before storing the capes. Cape equip and unequip requests do not include a Minecraft access token. A Minecraft rate-limit response is returned without automatic retrying.
