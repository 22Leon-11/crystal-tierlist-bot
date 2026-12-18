const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { ticketName } = require('../utils/ticketNames');

const closeCommand = new SlashCommandBuilder()
    .setName('close')
    .setDescription(messages.commands.close.description)
    .addStringOption(option =>
        option
            .setName('tier')
            .setDescription(messages.commands.close.tier)
            .setRequired(true)
            .addChoices(
                { name: messages.choices.tiers.ht1, value: 'ht1' },
                { name: messages.choices.tiers.lt1, value: 'lt1' },
                { name: messages.choices.tiers.ht2, value: 'ht2' },
                { name: messages.choices.tiers.lt2, value: 'lt2' },
                { name: messages.choices.tiers.ht3, value: 'ht3' },
                { name: messages.choices.tiers.lt3, value: 'lt3' },
                { name: messages.choices.tiers.ht4, value: 'ht4' },
                { name: messages.choices.tiers.lt4, value: 'lt4' },
                { name: messages.choices.tiers.ht5, value: 'ht5' },
                { name: messages.choices.tiers.lt5, value: 'lt5' },
                { name: messages.choices.tiers.discontinued, value: 'discontinued' }
            )
    );

module.exports = closeCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'close') {
        const hasCloseRole = executorMember && CLOSE_ALLOWED_ROLES.some(roleId => executorMember.roles.cache.has(roleId));
        if (!hasCloseRole) {
            return replyMissingPermissions(interaction);
        }

        const currentChannel = interaction.channel;
        const channelNameLower = currentChannel.name.toLowerCase();
        const ticketInfo = db.activeTickets && db.activeTickets[currentChannel.id];

        const isHighTierTicket = (ticketInfo && ticketInfo.isHighTier) || channelNameLower.includes('hightest');
        const hasRegionInName = ['eu', 'na', 'as', 'au'].some(r => channelNameLower.endsWith(`-${r}`) || channelNameLower.includes(r));

        if (!ticketInfo || (!hasRegionInName && !isHighTierTicket)) {
            return interaction.reply({
                content: messages.errors.wrongChannel,
                flags: MessageFlags.Ephemeral
            });
        }

        const tierKey = interaction.options.getString('tier');
        if (tierKey === 'discontinued') {
            await interaction.reply({ content: messages.tickets.closeInFive, flags: MessageFlags.Ephemeral });
            scheduleTicketDeletion(currentChannel, interaction.guild, db, saveData, 'Test discontinued via /close');
            return;
        }
        const selectedRegion = ticketInfo.region || db.waitlistUsers[ticketInfo.playerId]?.region;
        if (!selectedRegion || !['EU', 'NA', 'AS', 'AU'].includes(selectedRegion)) {
            return interaction.reply({
                content: messages.errors.invalidTicketRegion,
                flags: MessageFlags.Ephemeral
            });
        }

        const tierObj = TIERS.find(t => t.value === tierKey);
        if (!tierObj) {
            return interaction.reply({ content: messages.errors.invalidTier, flags: MessageFlags.Ephemeral });
        }

        await interaction.reply({
            content: messages.tickets.closeInFive,
            flags: MessageFlags.Ephemeral
        });

        const playerId = ticketInfo.playerId;
        const testerId = interaction.user.id;

        const playerVerified = db.verifiedUsers[playerId];
        const playerIgn = playerVerified ? playerVerified.ign : 'Unknown';

        const playerUser = await client.users.fetch(playerId).catch(() => null);
        const playerAvatarUrl = playerUser ? playerUser.displayAvatarURL({ dynamic: true, size: 64 }) : undefined;

        const playerMember = await interaction.guild.members.fetch(playerId).catch(() => null);

        let previousRank = db.userRanks[playerId] || 'Unranked';
        if (playerMember) {
            for (const tierItem of TIERS) {
                if (playerMember.roles.cache.has(tierItem.id)) {
                    previousRank = tierItem.name;
                    break;
                }
            }
        }

        const rankEarned = tierObj.name;
        const playerWaitlistForProfile = db.waitlistUsers[playerId];
        const resultsEmbed = buildTestResultsEmbed({
            playerIgn,
            playerId,
            testerMention: `<@${testerId}>`,
            region: selectedRegion,
            playerServer: playerWaitlistForProfile?.preferredServer || 'Unknown',
            previousRank,
            rankEarned,
            playerAvatarUrl
        });
        const emojisToReact = ['👑', '🥳', '😱', '😭', '😂', '💀'];

        let ticketResult;
        try {
            ticketResult = await currentChannel.send({
                content: `<@${playerId}>`,
                embeds: [resultsEmbed]
            });
        } catch (error) {
            console.error('Error sending ticket result embed:', error);
            if (interaction.editReply) {
                return interaction.editReply({ content: messages.tickets.resultSendFailed });
            }
            throw error;
        }
        addResultReactions(ticketResult, emojisToReact);

        const userProfile = db.users[playerId] || {
            userId: String(playerId),
            minecraftUsername: playerIgn === 'Unknown' ? null : playerIgn,
            lastTest: null,
            previousTier: null,
            currentTier: null,
            region: null,
            lastUsedServer: null
        };
        userProfile.minecraftUsername = playerIgn === 'Unknown' ? userProfile.minecraftUsername : playerIgn;
        userProfile.lastTest = new Date().toISOString();
        userProfile.previousTier = previousRank === 'Unranked' ? null : previousRank;
        userProfile.currentTier = rankEarned;
        userProfile.previousTierShort = previousRank === 'Unranked' ? 'Unranked' : toShortTier(previousRank);
        userProfile.currentTierShort = toShortTier(rankEarned);
        userProfile.region = selectedRegion;
        userProfile.lastUsedServer = playerWaitlistForProfile?.preferredServer || userProfile.lastUsedServer;
        db.users[playerId] = userProfile;
        db.userRanks[playerId] = rankEarned;

        db.recentTests ||= [];
        db.recentTests.unshift({
            username: playerIgn === 'Unknown' ? userProfile.minecraftUsername : playerIgn,
            previousTierShort: userProfile.previousTierShort,
            earnedTierShort: userProfile.currentTierShort,
            testedAt: userProfile.lastTest
        });
        db.recentTests = db.recentTests.slice(0, 10);

        // High Tier cooldown is 72 hours (3 days), normal cooldown is 24 hours (1 day)
        const cooldownDuration = isHighTierTicket ? (72 * 60 * 60 * 1000) : (24 * 60 * 60 * 1000);
        db.cooldowns[playerId] = Date.now() + cooldownDuration;
        saveData();

        if (playerMember) {
            for (const waitlistRoleId of ALL_WAITLIST_ROLES) {
                if (playerMember.roles.cache.has(waitlistRoleId)) {
                    await playerMember.roles.remove(waitlistRoleId).catch(() => {});
                }
            }
            for (const oldTierId of ALL_TIER_ROLE_IDS) {
                if (playerMember.roles.cache.has(oldTierId)) {
                    await playerMember.roles.remove(oldTierId).catch(() => {});
                }
            }
            await playerMember.roles.add(tierObj.id).catch(() => {});
        }

        // Send the same result to the permanent results channel.
        const permChannel = interaction.guild.channels.cache.get(RESULTS_CHANNEL_ID);
        if (permChannel) {
            permChannel.send({
                content: `<@${playerId}>`,
                embeds: [resultsEmbed]
            }).then(msg => addResultReactions(msg, emojisToReact))
                .catch(e => console.error('Error sending permanent result embed:', e));
        }

        scheduleTicketDeletion(currentChannel, interaction.guild, db, saveData, 'Ticket closed via /close');

        return;
    }

    // --- /cdreset COMMAND ---
    }
}

async function addResultReactions(message, emojis) {
    for (const emoji of emojis) {
        await message.react(emoji).catch(() => {});
    }
}

function scheduleTicketDeletion(channel, guild, db, saveData, reason) {
    channel.setName(ticketName(channel.name, true)).catch(() => {});
    setTimeout(async () => {
        try {
            if (db.activeTickets[channel.id]) {
                delete db.activeTickets[channel.id];
                saveData();
            }
            const ticket = await guild.channels.fetch(channel.id).catch(() => null);
            if (ticket) await ticket.delete(reason);
        } catch (error) {
            console.error('Failed to delete ticket channel:', error);
        }
    }, 5000);
}

function toShortTier(tier) {
    if (!tier) return null;
    const match = String(tier).match(/^(High|Low) Tier ([1-5])$/i) || String(tier).match(/^([HL])T([1-5])$/i);
    if (!match) return null;
    const prefix = match[1].length === 1 ? match[1].toUpperCase() : (match[1].toLowerCase() === 'high' ? 'H' : 'L');
    return `${prefix}T${match[2]}`;
}

module.exports = { data: closeCommand, execute, toJSON: () => closeCommand.toJSON() };
