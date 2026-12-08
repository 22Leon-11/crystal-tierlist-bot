const { commands } = require('../commands');

const selectedTickets = new WeakMap();

function selectionMap(profile) {
    let selections = selectedTickets.get(profile);
    if (!selections) {
        selections = new Map();
        selectedTickets.set(profile, selections);
    }
    return selections;
}

function findVerifiedTester(profile, minecraftUsername) {
    const username = String(minecraftUsername || '').trim().toLowerCase();
    if (!username) return null;
    const match = Object.entries(profile.db.verifiedUsers || {}).find(([, verified]) =>
        verified?.ign?.toLowerCase() === username);
    if (!match) return null;
    return { discordUserId: match[0], verified: match[1] };
}

async function getTester(profile, client, minecraftUsername) {
    const linked = findVerifiedTester(profile, minecraftUsername);
    if (!linked) return { error: 'tester_not_verified', status: 404 };
    const guild = await client.guilds.fetch(profile.config.GUILD_ID).catch(() => null);
    if (!guild) return { error: 'guild_unavailable', status: 503 };
    const member = await guild.members.fetch(linked.discordUserId).catch(() => null);
    if (!member) return { error: 'tester_not_in_guild', status: 403 };
    // This shared API role gates every in-game tier-test ticket endpoint.
    const accessRoleId = profile.config.TIERTEST_ACCESS_ROLE_ID || '1536445654417801226';
    if (!member.roles.cache.has(accessRoleId)) {
        return { error: 'tester_missing_tiertest_role', status: 403 };
    }
    return { ...linked, guild, member };
}

function playerName(profile, userId) {
    return profile.db.verifiedUsers?.[userId]?.ign
        || profile.db.users?.[userId]?.minecraftUsername
        || null;
}

function ticketDetails(profile, ticketId, info, channel = null) {
    const username = info.playerId ? playerName(profile, info.playerId) : null;
    return {
        ticketId,
        channelName: channel?.name || null,
        playerDiscordId: info.playerId || null,
        playerUsername: username,
        playerDisplay: username || (info.playerId ? `Discord user ${info.playerId}` : 'Unknown player'),
        testerDiscordId: info.testerId || null,
        region: info.region || null,
        isHighTier: Boolean(info.isHighTier)
    };
}

async function listTesterTickets(profile, client, testerUsername) {
    const tester = await getTester(profile, client, testerUsername);
    if (tester.error) return tester;
    const tickets = [];
    for (const [ticketId, info] of Object.entries(profile.db.activeTickets || {})) {
        if (info?.testerId !== tester.discordUserId) continue;
        const channel = await client.channels.fetch(ticketId).catch(() => null);
        if (!channel || channel.guildId !== profile.config.GUILD_ID) continue;
        tickets.push(ticketDetails(profile, ticketId, info, channel));
    }
    const selectedTicketId = selectionMap(profile).get(tester.discordUserId) || null;
    return {
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        selectedTicketId,
        tickets
    };
}

async function selectTicket(profile, client, testerUsername, playerUsername) {
    const tester = await getTester(profile, client, testerUsername);
    if (tester.error) return tester;
    const wanted = String(playerUsername || '').trim().toLowerCase();
    if (!wanted) return { error: 'player_username_required', status: 400 };

    const matches = [];
    for (const [ticketId, info] of Object.entries(profile.db.activeTickets || {})) {
        if (info?.testerId !== tester.discordUserId) continue;
        const ign = info.playerId ? playerName(profile, info.playerId) : null;
        if (ign?.toLowerCase() !== wanted && info.playerId !== playerUsername) continue;
        const channel = await client.channels.fetch(ticketId).catch(() => null);
        if (channel?.guildId === profile.config.GUILD_ID) {
            matches.push({ ticketId, info, channel });
        }
    }
    if (!matches.length) return { error: 'tester_ticket_not_found', status: 404 };
    if (matches.length > 1) return { error: 'multiple_tickets_for_player', status: 409 };

    const [match] = matches;
    selectionMap(profile).set(tester.discordUserId, match.ticketId);
    const selectedTicket = ticketDetails(profile, match.ticketId, match.info, match.channel);
    return {
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        selected: selectedTicket,
        player: {
            username: selectedTicket.playerUsername,
            discordUserId: selectedTicket.playerDiscordId,
            region: selectedTicket.region,
            ticketId: selectedTicket.ticketId,
            ticketChannel: selectedTicket.channelName
        },
        message: `Selected ${selectedTicket.playerDisplay} in #${match.channel.name}.`
    };
}

async function deselectTicket(profile, client, testerUsername) {
    const tester = await getTester(profile, client, testerUsername);
    if (tester.error) return tester;
    const selections = selectionMap(profile);
    const ticketId = selections.get(tester.discordUserId) || null;
    let deselected = null;
    if (ticketId) {
        const info = profile.db.activeTickets?.[ticketId];
        const channel = await client.channels.fetch(ticketId).catch(() => null);
        if (info) deselected = ticketDetails(profile, ticketId, info, channel);
    }
    selections.delete(tester.discordUserId);
    return {
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        deselectedTicketId: ticketId,
        deselected,
        playerUsername: deselected?.playerUsername || null,
        player: deselected ? {
            username: deselected.playerUsername,
            discordUserId: deselected.playerDiscordId,
            region: deselected.region,
            ticketId: deselected.ticketId,
            ticketChannel: deselected.channelName
        } : null,
        message: deselected
            ? `Deselected ${deselected.playerDisplay} from #${deselected.channelName || ticketId}.`
            : 'No ticket was selected.'
    };
}

function getTicketOptions(profile) {
    return {
        tiers: profile.config.TIERS.map(tier => ({ value: tier.value, name: tier.name })),
        actions: ['select', 'close', 'passeval', 'deselect', 'skip', 'next', 'queue open', 'queue close']
    };
}

function queueSummary(profile, region) {
    const queue = profile.queues[region];
    return {
        region,
        open: queue.testers.length > 0,
        testerCount: queue.testers.length,
        queuedCount: queue.queue.length,
        testers: queue.testers.map(id => playerName(profile, id) || id),
        players: queue.queue.map((id, index) => ({
            position: index + 1,
            discordUserId: id,
            username: playerName(profile, id)
        }))
    };
}

function testerRegion(profile, member, requestedRegion) {
    const availableRegions = Object.entries(profile.config.REGION_ROLES)
        .filter(([, roleId]) => member.roles.cache.has(roleId))
        .map(([region]) => region);
    if (requestedRegion) {
        const region = String(requestedRegion).toUpperCase();
        if (!['EU', 'NA', 'AS', 'AU'].includes(region)) return { error: 'invalid_region', status: 400 };
        if (!availableRegions.includes(region)) return { error: 'tester_missing_region_role', status: 403 };
        return { region };
    }
    if (availableRegions.length !== 1) {
        return {
            error: availableRegions.length ? 'tester_has_multiple_region_roles' : 'tester_missing_region_role',
            status: 403,
            availableRegions
        };
    }
    return { region: availableRegions[0] };
}

async function setQueueOpen(profile, client, tester, region) {
    const regionResult = testerRegion(profile, tester.member, region);
    if (regionResult.error) return regionResult;
    const selectedRegion = regionResult.region;
    const queue = profile.queues[selectedRegion];
    if (Object.values(profile.queues).some(state => state.testers.includes(tester.discordUserId))) {
        return { error: 'tester_already_testing', status: 409 };
    }
    if (Object.values(profile.queues).some(state => state.queue.includes(tester.discordUserId))) {
        return { error: 'tester_already_queued', status: 409 };
    }
    if (!profile.config.START_BASE_ROLES.some(roleId => tester.member.roles.cache.has(roleId))) {
        return { error: 'tester_missing_start_role', status: 403 };
    }

    const channel = await client.channels.fetch(queue.channelId).catch(() => null);
    if (!channel?.messages || channel.guildId !== profile.config.GUILD_ID) {
        return { error: 'queue_channel_not_found', status: 404 };
    }
    const wasOpen = queue.testers.length > 0;
    queue.testers.push(tester.discordUserId);

    let existing = queue.messageId
        ? await channel.messages.fetch(queue.messageId).catch(() => null)
        : null;
    if (existing && wasOpen) {
        await existing.edit(profile.renderers.renderQueueEmbed(selectedRegion));
    } else {
        const sent = await channel.send(profile.renderers.renderQueueEmbed(selectedRegion));
        queue.messageId = sent.id;
        if (existing) await existing.delete().catch(() => {});
    }
    profile.db.queueMessages ||= {};
    profile.db.queueMessages[selectedRegion] = { messageId: queue.messageId };
    profile.saveData();

    return {
        action: 'open',
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        queue: queueSummary(profile, selectedRegion)
    };
}

async function setQueueClosed(profile, client, tester, region) {
    const activeRegion = Object.keys(profile.queues).find(key =>
        profile.queues[key].testers.includes(tester.discordUserId));
    if (!activeRegion) return { error: 'tester_queue_not_open', status: 409 };
    if (region && String(region).toUpperCase() !== activeRegion) {
        return { error: 'tester_queue_region_mismatch', status: 409, activeRegion };
    }
    const queue = profile.queues[activeRegion];
    if (!profile.config.START_BASE_ROLES.some(roleId => tester.member.roles.cache.has(roleId))) {
        return { error: 'tester_missing_start_role', status: 403 };
    }

    const channel = await client.channels.fetch(queue.channelId).catch(() => null);
    if (!channel?.messages || channel.guildId !== profile.config.GUILD_ID) {
        return { error: 'queue_channel_not_found', status: 404 };
    }

    queue.testers = queue.testers.filter(id => id !== tester.discordUserId);
    if (queue.testers.length === 0) queue.queue = [];

    let message = queue.messageId
        ? await channel.messages.fetch(queue.messageId).catch(() => null)
        : null;
    if (queue.testers.length > 0) {
        if (message) await message.edit(profile.renderers.renderQueueEmbed(activeRegion));
    } else if (channel?.messages) {
        const guild = await client.guilds.fetch(profile.config.GUILD_ID).catch(() => null);
        if (message) {
            await message.edit({
                content: '',
                embeds: [profile.renderers.renderClosedEmbed(tester.guild)],
                components: [],
                allowedMentions: { parse: [] }
            });
        } else {
            message = await channel.send({
                content: '',
                embeds: [profile.renderers.renderClosedEmbed(tester.guild)],
                components: []
            });
            queue.messageId = message.id;
        }
    }
    profile.db.queueMessages ||= {};
    profile.db.queueMessages[activeRegion] = { messageId: queue.messageId };
    profile.saveData();

    return {
        action: 'close',
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        queue: queueSummary(profile, activeRegion)
    };
}

async function runQueueAction(profile, client, testerUsername, action, region = null) {
    const tester = await getTester(profile, client, testerUsername);
    if (tester.error) return tester;
    if (action === 'open') return setQueueOpen(profile, client, tester, region);
    if (action === 'close') return setQueueClosed(profile, client, tester, region);
    return { error: 'unknown_queue_action', status: 404 };
}

async function runNext(profile, client, testerUsername) {
    const tester = await getTester(profile, client, testerUsername);
    if (tester.error) return tester;
    if (!profile.config.START_BASE_ROLES.some(roleId => tester.member.roles.cache.has(roleId))) {
        return { error: 'tester_missing_start_role', status: 403 };
    }
    const region = Object.keys(profile.queues).find(key =>
        profile.queues[key].testers.includes(tester.discordUserId));
    if (!region) return { error: 'tester_queue_not_open', status: 409 };
    if (profile.queues[region].queue.length === 0) return { error: 'queue_empty', status: 409 };

    const channels = await Promise.all(Object.values(profile.queues).map(queue =>
        client.channels.fetch(queue.channelId).catch(() => null)));
    if (channels.some(channel => !channel)) return { error: 'queue_channel_not_found', status: 404 };

    const before = new Set(Object.keys(profile.db.activeTickets || {}));
    let replyContent = null;
    let deferred = false;
    const interaction = {
        guild: tester.guild,
        guildId: tester.guild.id,
        member: tester.member,
        user: tester.member.user,
        options: { getString: () => null },
        reply: async payload => { replyContent = payload?.content || null; return {}; },
        deferReply: async () => { deferred = true; return {}; },
        deleteReply: async () => {}
    };
    const next = commands.find(command => command.data.name === 'next');
    if (!next) return { error: 'discord_command_unavailable', status: 500 };
    try {
        await next.execute({ ...profile.context, commandName: 'next', interaction, executorMember: tester.member });
    } catch (error) {
        console.error(`[${profile.name}] API /next action failed:`, error);
        return { error: 'next_action_failed', status: 500 };
    }

    const ticketEntry = Object.entries(profile.db.activeTickets || {}).find(([id, info]) =>
        !before.has(id) && info?.testerId === tester.discordUserId);
    if (!ticketEntry) {
        return { error: replyContent ? 'next_action_rejected' : 'ticket_creation_failed', status: replyContent ? 409 : 500, message: replyContent };
    }
    const [ticketId, info] = ticketEntry;
    const channel = await client.channels.fetch(ticketId).catch(() => null);
    selectionMap(profile).set(tester.discordUserId, ticketId);
    return {
        action: 'next',
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        ticket: ticketDetails(profile, ticketId, info, channel),
        queue: queueSummary(profile, region),
        autoSelected: true,
        acknowledged: deferred
    };
}

async function runSelectedAction(profile, client, testerUsername, action, tierValue = null) {
    const tester = await getTester(profile, client, testerUsername);
    if (tester.error) return tester;

    const selections = selectionMap(profile);
    const ticketId = selections.get(tester.discordUserId);
    if (!ticketId) return { error: 'no_ticket_selected', status: 409 };

    const info = profile.db.activeTickets?.[ticketId];
    if (!info || info.testerId !== tester.discordUserId) {
        selections.delete(tester.discordUserId);
        return { error: 'selected_ticket_no_longer_active', status: 404 };
    }
    const channel = await client.channels.fetch(ticketId).catch(() => null);
    if (!channel || channel.guildId !== profile.config.GUILD_ID) {
        selections.delete(tester.discordUserId);
        return { error: 'selected_ticket_no_longer_active', status: 404 };
    }

    let commandName;
    let tier = null;
    if (action === 'close') {
        tier = profile.config.TIERS.find(item =>
            item.value.toLowerCase() === String(tierValue || '').toLowerCase()
            || item.name.toLowerCase() === String(tierValue || '').toLowerCase()
            || item.value.toLowerCase() === String(tierValue || '').replace(/[^a-z0-9]/gi, '').toLowerCase());
        if (!tier) return { error: 'invalid_tier', status: 400, validTiers: getTicketOptions(profile).tiers };
        if (!profile.config.CLOSE_ALLOWED_ROLES.some(roleId => tester.member.roles.cache.has(roleId))) {
            return { error: 'tester_missing_close_role', status: 403 };
        }
        commandName = 'close';
    } else if (action === 'passeval') {
        if (info.isHighTier) return { error: 'evalpass_not_allowed_for_high_tier', status: 409 };
        if (!profile.config.TICKET_STAFF_ROLES.some(roleId => tester.member.roles.cache.has(roleId))) {
            return { error: 'tester_missing_ticket_role', status: 403 };
        }
        commandName = 'evalpass';
    } else if (action === 'skip') {
        if (!profile.config.TICKET_STAFF_ROLES.some(roleId => tester.member.roles.cache.has(roleId))) {
            return { error: 'tester_missing_ticket_role', status: 403 };
        }
        commandName = 'skip';
    } else {
        return { error: 'unknown_ticket_action', status: 404 };
    }

    if (!commands.some(command => command.data.name === commandName)) {
        return { error: 'discord_command_unavailable', status: 500 };
    }

    let commandReply = null;
    const fakeInteraction = {
        guild: tester.guild,
        guildId: tester.guild.id,
        member: tester.member,
        user: tester.member.user,
        channel,
        channelId: channel.id,
        options: { getString: name => name === 'tier' ? tier?.value : null },
        reply: async payload => {
            commandReply = payload?.content || null;
            return { delete: async () => {} };
        }
    };

    const command = commands.find(item => item.data.name === commandName);
    try {
        await command.execute({
            ...profile.context,
            commandName,
            interaction: fakeInteraction,
            executorMember: tester.member
        });
    } catch (error) {
        console.error(`[${profile.name}] API /${commandName} action failed:`, error);
        return { error: 'discord_action_failed', status: 500 };
    }

    if (action === 'close' || action === 'skip') selections.delete(tester.discordUserId);
    return {
        action,
        commandName,
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        ticket: ticketDetails(profile, ticketId, info, channel),
        tier: tier ? { value: tier.value, name: tier.name } : null,
        status: action === 'close' || action === 'skip' ? 'closing' : 'completed',
        discordReply: commandReply
    };
}

module.exports = {
    findVerifiedTester,
    getTester,
    listTesterTickets,
    selectTicket,
    deselectTicket,
    getTicketOptions,
    runSelectedAction,
    runQueueAction,
    runNext
};
