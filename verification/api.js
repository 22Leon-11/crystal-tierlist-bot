const http = require('http');
const net = require('net');
const { EmbedBuilder, WebhookClient } = require('discord.js');
const { embeds } = require('../config/texts');
const ticketManager = require('../utils/ticketManager');

const MC_NAME = /^[A-Za-z0-9_]{3,16}$/;

function createVerificationApi({ client, profiles, token, port: configuredPort }) {
    if (!token) {
        console.warn('[VERIFY API] Disabled: set VERIFY_API_TOKEN in the bot .env and the same token in VPrac Core config.yml.');
        return null;
    }

    const port = Number.parseInt(configuredPort || '31871', 10);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('VERIFY_API_PORT must be a valid TCP port.');
    }

    const server = http.createServer(async (request, response) => {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        const url = new URL(request.url, 'http://localhost');
        const route = /^\/api\/(?:([a-z0-9_-]+)\/)?(verify|recent-tests|queue(?:\/join|\/leave)?|tiertest\/(?:tickets|options|select|deselect|close|passeval|skip|next|queue\/(?:open|close)))$/i.exec(url.pathname);
        const legacyAction = request.method === 'POST' && url.pathname === '/verify'
            ? 'verify'
            : request.method === 'GET' && url.pathname === '/recent-tests'
                ? 'recent-tests'
                : null;
        if (!route && !legacyAction) return respond(response, 404, { ok: false, error: 'not_found' });
        const profileName = route?.[1];
        const action = route?.[2] || legacyAction;
        const isOverall = profileName?.toLowerCase() === 'overall';
        if (isOverall && (request.method !== 'GET' || action !== 'recent-tests')) {
            return respond(response, 404, { ok: false, error: 'not_found' });
        }
        const profile = isOverall ? null : profileName
            ? profiles.find(item => item.name.toLowerCase() === profileName.toLowerCase())
            : action === 'recent-tests'
                ? profiles.find(item => item.name.toLowerCase() === 'crystal') || profiles[0]
                : null;
        if (profileName && !profile && !isOverall) return respond(response, 404, { ok: false, error: 'unknown_profile' });

        if (action.startsWith('tiertest/')) {
            if (request.headers.authorization !== `Bearer ${token}`) {
                return respond(response, 401, { ok: false, error: 'unauthorized' });
            }
            if (!profile) return respond(response, 400, { ok: false, error: 'profile_required' });

            try {
                let result;
                if (request.method === 'GET' && action === 'tiertest/options') {
                    result = ticketManager.getTicketOptions(profile);
                } else if (request.method === 'GET' && action === 'tiertest/tickets') {
                    const testerUsername = url.searchParams.get('testerUsername') || url.searchParams.get('tester');
                    if (!testerUsername) return respond(response, 400, { ok: false, error: 'tester_username_required' });
                    result = await ticketManager.listTesterTickets(profile, client, testerUsername);
                } else if (request.method === 'POST' && [
                    'tiertest/select', 'tiertest/deselect', 'tiertest/close',
                    'tiertest/passeval', 'tiertest/skip', 'tiertest/next',
                    'tiertest/queue/open', 'tiertest/queue/close'
                ].includes(action)) {
                    const body = await readJson(request);
                    const testerUsername = String(body.testerUsername || body.tester || '').trim();
                    if (!testerUsername) return respond(response, 400, { ok: false, error: 'tester_username_required' });

                    if (action === 'tiertest/select') {
                        result = await ticketManager.selectTicket(
                            profile,
                            client,
                            testerUsername,
                            body.playerUsername || body.player
                        );
                    } else if (action === 'tiertest/deselect') {
                        result = await ticketManager.deselectTicket(profile, client, testerUsername);
                    } else if (action === 'tiertest/next') {
                        result = await ticketManager.runNext(profile, client, testerUsername);
                    } else if (action === 'tiertest/queue/open' || action === 'tiertest/queue/close') {
                        result = await ticketManager.runQueueAction(
                            profile,
                            client,
                            testerUsername,
                            action.endsWith('/open') ? 'open' : 'close',
                            body.region
                        );
                    } else {
                        const commandAction = action.slice('tiertest/'.length);
                        result = await ticketManager.runSelectedAction(
                            profile,
                            client,
                            testerUsername,
                            commandAction,
                            body.tierEarned || body.tier
                        );
                    }
                } else {
                    return respond(response, 405, { ok: false, error: 'method_not_allowed' });
                }

                if (result?.error) {
                    const { error, status = 400, ...details } = result;
                    return respond(response, status, { ok: false, error, ...details });
                }
                return respond(response, 200, {
                    ok: true,
                    profile: profile.name,
                    gameMode: profile.gameMode,
                    ...result
                });
            } catch (error) {
                console.error(`[${profile.name}] /tiertest API request failed:`, error);
                return respond(response, 500, { ok: false, error: 'ticket_request_failed' });
            }
        }

        const isQueueRead = request.method === 'GET' && action === 'queue';
        const isQueueMutation = request.method === 'POST' && ['queue/join', 'queue/leave'].includes(action);
        if (isQueueRead || isQueueMutation) {
            if (request.headers.authorization !== `Bearer ${token}`) {
                return respond(response, 401, { ok: false, error: 'unauthorized' });
            }
            if (!profile) return respond(response, 400, { ok: false, error: 'profile_required' });

            if (isQueueRead) {
                const requestedRegion = url.searchParams.get('region')?.toUpperCase();
                if (requestedRegion && !['EU', 'NA', 'AS', 'AU'].includes(requestedRegion)) {
                    return respond(response, 400, { ok: false, error: 'invalid_region' });
                }
                const regions = requestedRegion ? [requestedRegion] : ['EU', 'NA', 'AS', 'AU'];
                return respond(response, 200, {
                    ok: true,
                    profile: profile.name,
                    gameMode: profile.gameMode,
                    regions: regions.map(region => queueSnapshot(profile, region))
                });
            }

            try {
                const body = await readJson(request);
                const region = String(body.region || '').toUpperCase();
                const minecraftUsername = String(body.minecraftUsername || body.username || '').trim();
                if (!['EU', 'NA', 'AS', 'AU'].includes(region)) {
                    return respond(response, 400, { ok: false, error: 'invalid_region' });
                }
                if (!MC_NAME.test(minecraftUsername)) {
                    return respond(response, 400, { ok: false, error: 'invalid_username' });
                }

                const match = Object.entries(profile.db.verifiedUsers || {}).find(([, verified]) =>
                    verified?.ign?.toLowerCase() === minecraftUsername.toLowerCase());
                if (!match) return respond(response, 404, { ok: false, error: 'account_not_verified' });
                const [discordUserId, verified] = match;
                const regionData = profile.queues[region];

                if (action === 'queue/join') {
                    if (!regionData.testers.length) {
                        return respond(response, 409, { ok: false, error: 'queue_closed', queue: queueSnapshot(profile, region) });
                    }
                    if (Object.values(profile.queues).some(queue => queue.testers.includes(discordUserId))) {
                        return respond(response, 409, { ok: false, error: 'already_testing' });
                    }
                    if (Object.values(profile.queues).some(queue => queue.queue.includes(discordUserId))) {
                        return respond(response, 409, { ok: false, error: 'already_queued' });
                    }

                    const guild = await client.guilds.fetch(profile.config.GUILD_ID);
                    const member = await guild.members.fetch(discordUserId).catch(() => null);
                    const hasRegionRole = Boolean(member?.roles.cache.has(profile.config.WAITLIST_REGION_ROLES[region]));
                    const savedRegion = String(profile.db.waitlistUsers?.[discordUserId]?.region || '').toUpperCase();
                    if (!hasRegionRole && savedRegion !== region) {
                        return respond(response, 403, { ok: false, error: 'waitlist_required' });
                    }
                    if (regionData.queue.length >= 20) {
                        return respond(response, 409, { ok: false, error: 'queue_full' });
                    }

                    // Re-check after async member fetching so duplicate calls cannot add twice.
                    if (Object.values(profile.queues).some(queue => queue.queue.includes(discordUserId))) {
                        return respond(response, 409, { ok: false, error: 'already_queued' });
                    }
                    regionData.queue.push(discordUserId);
                    await refreshQueuePanel(client, profile, region);
                    return respond(response, 200, {
                        ok: true,
                        action: 'joined',
                        minecraftUsername: verified.ign,
                        queue: queueSnapshot(profile, region)
                    });
                }

                const removed = regionData.queue.includes(discordUserId);
                regionData.queue = regionData.queue.filter(id => id !== discordUserId);
                if (removed) await refreshQueuePanel(client, profile, region);
                return respond(response, 200, {
                    ok: true,
                    action: removed ? 'left' : 'not_queued',
                    minecraftUsername: verified.ign,
                    queue: queueSnapshot(profile, region)
                });
            } catch (error) {
                console.error(`[${profile.name}] Queue API request failed:`, error);
                return respond(response, 500, { ok: false, error: 'queue_request_failed' });
            }
        }

        if (request.method === 'GET' && action === 'recent-tests') {
            if (request.headers.authorization !== `Bearer ${token}`) {
                return respond(response, 401, { ok: false, error: 'unauthorized' });
            }
            const sources = isOverall ? profiles : [profile];
            const recentTests = sources.flatMap(source =>
                (Array.isArray(source.db.recentTests) ? source.db.recentTests : []).map(test => ({
                    username: typeof test.username === 'string' ? test.username : '',
                    previousTierShort: typeof test.previousTierShort === 'string' ? test.previousTierShort : 'Unranked',
                    earnedTierShort: typeof test.earnedTierShort === 'string' ? test.earnedTierShort : '',
                    testedAt: typeof test.testedAt === 'string' ? test.testedAt : '',
                    gameMode: source.gameMode,
                    profile: source.name
                }))
            ).sort((a, b) => Date.parse(b.testedAt) - Date.parse(a.testedAt)).slice(0, 10);
            return respond(response, 200, {
                ok: true,
                profile: isOverall ? 'overall' : profile.name,
                gameMode: isOverall ? 'overall' : profile.gameMode,
                recentTests
            });
        }
        if (request.method !== 'POST' || action !== 'verify') {
            return respond(response, 404, { ok: false, error: 'not_found' });
        }
        if (request.headers.authorization !== `Bearer ${token}`) {
            return respond(response, 401, { ok: false, error: 'unauthorized' });
        }

        try {
            const body = await readJson(request);
            const code = String(body.code || '').trim();
            const codeKey = normalizeCode(code);
            const minecraftUsername = String(body.minecraftUsername || '').trim();
            const ipAddress = typeof body.ipAddress === 'string' && net.isIP(body.ipAddress) ? body.ipAddress : null;
            if (!MC_NAME.test(minecraftUsername)) {
                return respond(response, 400, { ok: false, error: 'invalid_username' });
            }

            const codeProfile = profile || profiles.find(candidate =>
                Object.values(candidate.db.pendingVerificationCodes || {}).some(pending =>
                    pending && normalizeCode(pending.code) === codeKey));
            if (!codeProfile) return respond(response, 404, { ok: false, error: 'invalid_code' });
            const { db, saveData, config, name, gameMode } = codeProfile;
            const entry = Object.entries(db.pendingVerificationCodes || {}).find(([, pending]) =>
                pending && normalizeCode(pending.code) === codeKey);
            if (!entry) return respond(response, 404, { ok: false, error: 'invalid_code' });

            const [discordUserId, pending] = entry;
            if (!codeKey || !pending.expiresAt || Date.now() > Number(pending.expiresAt)) {
                delete db.pendingVerificationCodes[discordUserId];
                saveData();
                return respond(response, 410, { ok: false, error: 'expired_code' });
            }
            const nameTaken = Object.entries(db.verifiedUsers || {}).some(([userId, verified]) =>
                userId !== discordUserId && verified?.ign?.toLowerCase() === minecraftUsername.toLowerCase());
            if (nameTaken) return respond(response, 409, { ok: false, error: 'username_already_linked' });

            const verifiedAt = Date.now();
            const discordUsername = pending.discordUsername || null;
            const discordDisplayName = pending.discordDisplayName || discordUsername;
            db.verifiedUsers[discordUserId] = {
                ign: minecraftUsername,
                verifiedAt,
                ipAddress,
                discordUsername,
                discordDisplayName
            };
            db.users ||= {};
            db.users[discordUserId] ||= { userId: discordUserId };
            Object.assign(db.users[discordUserId], {
                userId: discordUserId,
                discordUsername,
                discordDisplayName,
                minecraftUsername,
                verified: true,
                verificationStatus: 'verified',
                verifiedAt,
                ipAddress
            });
            delete db.pendingVerificationCodes[discordUserId];
            saveData();

            await notifyVerifiedUser(client, discordUserId, minecraftUsername, verifiedAt, ipAddress, pending, config);
            return respond(response, 200, { ok: true, profile: name, gameMode, minecraftUsername });
        } catch (error) {
            console.error('[VERIFY API] Request failed:', error);
            return respond(response, 400, { ok: false, error: 'bad_request' });
        }
    });

    server.on('error', error => console.error('[VERIFY API] Server error:', error));
    server.listen(port, '0.0.0.0', () => console.log(`[VERIFY API] Listening on port ${port}.`));
    return server;
}

function queueSnapshot(profile, region) {
    const state = profile.queues[region];
    const toPlayer = (discordUserId, position = null) => {
        const verified = profile.db.verifiedUsers?.[discordUserId];
        const minecraftUsername = verified?.ign || profile.db.users?.[discordUserId]?.minecraftUsername || null;
        return {
            ...(position === null ? {} : { position }),
            discordUserId,
            minecraftUsername
        };
    };
    const queuedPlayers = state.queue.map((discordUserId, index) => toPlayer(discordUserId, index + 1));
    const testers = state.testers.map(discordUserId => toPlayer(discordUserId));
    return {
        region,
        open: testers.length > 0,
        testerCount: testers.length,
        queuedCount: queuedPlayers.length,
        capacity: 20,
        availableSlots: Math.max(0, 20 - queuedPlayers.length),
        testers,
        queue: queuedPlayers
    };
}

async function refreshQueuePanel(client, profile, region) {
    const state = profile.queues[region];
    if (!state?.messageId) return false;
    try {
        const channel = await client.channels.fetch(state.channelId).catch(() => null);
        if (!channel?.messages) return false;
        const message = await channel.messages.fetch(state.messageId).catch(() => null);
        if (!message) return false;
        await message.edit(profile.renderers.renderQueueEmbed(region));
        return true;
    } catch (error) {
        console.warn(`[${profile.name}] Could not refresh the ${region} queue panel after API update:`, error.message);
        return false;
    }
}

async function notifyVerifiedUser(client, userId, minecraftUsername, verifiedAt, ipAddress, pending, config) {
    let guild;
    try {
        guild = await client.guilds.fetch(config.GUILD_ID);
        if (config.ROLES.verified.id) {
            const member = await guild.members.fetch(userId);
            await member.roles.add(config.ROLES.verified.id, 'Minecraft account verified');
        }
    } catch (error) {
        console.warn(`[VERIFY API] Linked ${minecraftUsername}, but could not assign the Verified role to ${userId}:`, error.message);
    }
    try {
        const discordUser = await client.users.fetch(userId);
        const embed = new EmbedBuilder()
            .setColor(0x22C55E)
            .setTitle(embeds.verificationSuccess.title)
            .setDescription(embeds.verificationSuccess.description)
            .addFields(
                { name: embeds.verificationSuccess.discordIdField, value: `\`${userId}\``, inline: true },
                { name: embeds.verificationSuccess.discordNameField, value: discordUser.globalName || discordUser.username, inline: true },
                { name: embeds.verificationSuccess.minecraftNameField, value: `\`${minecraftUsername}\``, inline: true },
                { name: embeds.verificationSuccess.statusField, value: embeds.verificationSuccess.verifiedStatus, inline: true },
                { name: embeds.verificationSuccess.verifiedAtField, value: `<t:${Math.floor(verifiedAt / 1000)}:F>`, inline: false }
            )
            .setTimestamp(verifiedAt);

        if (pending.applicationId && pending.interactionToken) {
            try {
                const webhook = new WebhookClient({ id: pending.applicationId, token: pending.interactionToken });
                await webhook.editMessage('@original', { embeds: [embed], components: [] });
                webhook.destroy();
                return;
            } catch (error) {
                console.warn(`[VERIFY API] Could not update the ephemeral verification response for ${userId}:`, error.message);
            }
        }
        await discordUser.send({ embeds: [embed] });
    } catch (error) {
        console.warn(`[VERIFY API] Linked ${minecraftUsername}, but could not send the confirmation DM to ${userId}:`, error.message);
    }
}

function normalizeCode(code) {
    return String(code || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function readJson(request) {
    return new Promise((resolve, reject) => {
        let body = '';
        request.setEncoding('utf8');
        request.on('data', chunk => {
            body += chunk;
            if (body.length > 4096) reject(new Error('Request body too large.'));
        });
        request.on('end', () => {
            try { resolve(JSON.parse(body)); }
            catch (error) { reject(error); }
        });
        request.on('error', reject);
    });
}

function respond(response, status, body) {
    response.writeHead(status);
    response.end(JSON.stringify(body));
}

module.exports = { createVerificationApi };
