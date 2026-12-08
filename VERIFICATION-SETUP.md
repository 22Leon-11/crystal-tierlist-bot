# Minecraft and Discord verification

The bot exposes a token-protected HTTP endpoint for the VPrac Core `/verify <code>` command.

1. In the Discord bot's `.env`, set `VERIFY_API_TOKEN` to a long random secret. `VERIFY_API_PORT` is optional and defaults to `31871`.
2. In the Minecraft server's `plugins/VPrac-Core/config.yml`, set `verification.api-url` to the bot endpoint reachable from that server (for example `http://BOT_HOST:31871/verify`) and set `verification.api-token` to the same secret.
3. Allow inbound TCP traffic to that port on the bot host/firewall, then restart both services.
4. Click **Verify Account** in Discord, join the Minecraft server, and run `/verify CODE`.

On success the bot updates `data.json` (`verified: true`, `verificationStatus: "verified"`, `verifiedAt`, `minecraftUsername`, and the Minecraft player's IP address), removes the one-time code, and assigns the configured Verified role. It updates the original ephemeral Discord verification response with an embed containing the Discord ID/name and Minecraft name. If the ephemeral response has expired, it sends the confirmation as a DM instead. Codes expire after 15 minutes. The bot refuses to link a Minecraft username already linked to a different Discord account.

The first bot start after installing this update marks all existing profiles as unverified and clears their old Minecraft-account links. Their waitlist and rank data remain stored.

Use HTTPS or a private/restricted network when the bot API is reachable over the public internet. Keep the API token secret and identical in both configurations.
