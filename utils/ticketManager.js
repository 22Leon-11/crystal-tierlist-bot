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
    return {
        ticketId,
        channelName: channel?.name || null,
        playerDiscordId: info.playerId || null,
        playerUsername: info.playerId ? playerName(profile, info.playerId) : null,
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
    return {
        testerDiscordId: tester.discordUserId,
        testerUsername: tester.verified.ign,
        selected: ticketDetails(profile, match.ticketId, match.info, match.channel)
    };
}

async function deselectTicket(profile, client, testerUsername) {
    const tester = await getTester(profile, client, testerUsername);
    if (tester.error) return tester;
    const selections = selectionMap(profile);
    const ticketId = selections.get(tester.discordUserId) || null;
    selections.delete(tester.discordUserId);
    return { testerDiscordId: tester.discordUserId, deselectedTicketId: ticketId };
}

function getTicketOptions(profile) {
    return {
        tiers: profile.config.TIERS.map(tier => ({ value: tier.value, name: tier.name })),
        actions: ['select', 'close', 'passeval', 'deselect', 'skip']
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
    runSelectedAction
};
