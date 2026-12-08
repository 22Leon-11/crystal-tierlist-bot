# Crystal Tierlist Discord Bot

Discord.js v14 bot for the Crystal and Mace tierlists. A single process can serve multiple Discord guilds using one `.env.<profile>` file per tierlist.

## Setup

1. Install Node.js 20 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and add the Discord bot token. Add an API token if the verification/queue/ticket API will be used.
4. Copy `.env.crystal.example` to `.env.crystal` and fill in the Crystal guild, role, and channel IDs.
5. To add another tierlist, copy its profile example (for example `.env.mace.example` to `.env.mace`) and fill in that server's IDs.
6. Start the bot with `npm start`.

Keep `.env` and actual `.env.<profile>` files private. The checked-in `.example` files are blank templates. User records and verification state are saved to local `data*.json` files and are intentionally not committed.

## API

Protected endpoints use `Authorization: Bearer <VERIFY_API_TOKEN>`. Profile-specific API routes include:

- `/api/<profile>/verify`
- `/api/<profile>/recent-tests`
- `/api/<profile>/queue`
- `/api/<profile>/tiertest/...`

See [TIERTEST-API.md](TIERTEST-API.md) for the in-game ticket manager routes and payloads, and [VERIFICATION-SETUP.md](VERIFICATION-SETUP.md) for Minecraft verification setup.

## Configuration and text

- Commands are individual modules in `commands/` and are auto-loaded.
- Discord message text lives in `config/messages.yml`.
- Embed text lives in `config/embeds.yml`.
- API user data is profile-specific (`data.json` for Crystal and `data.<profile>.json` for other profiles).
