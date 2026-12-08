const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const nextCommand = new SlashCommandBuilder()
    .setName('next')
    .setDescription(messages.commands.next.description);

module.exports = nextCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'next') {
        const userId = interaction.user.id;

        const hasBaseRole = executorMember && START_BASE_ROLES.some(roleId => executorMember.roles.cache.has(roleId));
        if (!hasBaseRole) {
            return replyMissingPermissions(interaction);
        }

        const activeRegion = Object.keys(queues).find(region => queues[region].testers.includes(userId));
        if (!activeRegion) {
            return interaction.reply({
                content: messages.queue.notTesting,
                ephemeral: true
            });
        }

        const regionData = queues[activeRegion];

        if (regionData.queue.length === 0) {
            return interaction.reply({
                content: messages.queue.empty,
                ephemeral: true
            });
        }

        const pulledUserId = regionData.queue.shift();

        try {
            const queueChannel = interaction.guild.channels.cache.get(regionData.channelId);
            if (queueChannel && regionData.messageId) {
                const msg = await queueChannel.messages.fetch(regionData.messageId).catch(() => null);
                if (msg) await msg.edit(renderQueueEmbed(activeRegion));
            }
        } catch (err) {
            console.error('Failed to update queue embed during next:', err);
        }

        const testerIgn = (db.verifiedUsers[userId] && db.verifiedUsers[userId].ign)
            ? db.verifiedUsers[userId].ign
            : interaction.user.username;

        const pulledUserVerified = db.verifiedUsers[pulledUserId];
        const playerIgn = (pulledUserVerified && pulledUserVerified.ign)
            ? pulledUserVerified.ign
            : 'Unknown';

        const waitlistInfo = db.waitlistUsers[pulledUserId] || {};
        const playerRegion = waitlistInfo.region || activeRegion;
        const playerServer = waitlistInfo.preferredServer || 'Not specified';
        const previousTier = db.userRanks[pulledUserId] || 'Unranked';

        const cleanStr = str => str.toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const channelName = `${cleanStr(testerIgn)}-${cleanStr(playerIgn)}-${cleanStr(playerRegion)}`;

        const permissionOverwrites = [
            {
                id: interaction.guild.roles.everyone.id,
                deny: [PermissionFlagsBits.ViewChannel]
            },
            {
                id: pulledUserId,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.AttachFiles
                ]
            },
            {
                id: userId,
                allow: [
                    PermissionFlagsBits.ViewChannel,
                    PermissionFlagsBits.SendMessages,
                    PermissionFlagsBits.ReadMessageHistory,
                    PermissionFlagsBits.AttachFiles
                ]
            }
        ];

        for (const roleId of TICKET_STAFF_ROLES) {
            if (interaction.guild.roles.cache.has(roleId)) {
                permissionOverwrites.push({
                    id: roleId,
                    allow: [
                        PermissionFlagsBits.ViewChannel,
                        PermissionFlagsBits.SendMessages,
                        PermissionFlagsBits.ReadMessageHistory,
                        PermissionFlagsBits.AttachFiles
                    ]
                });
            }
        }

        try {
            let parentCategory = null;
            const targetParent = interaction.guild.channels.cache.get(TICKET_PARENT_ID);
            if (targetParent && targetParent.type === ChannelType.GuildCategory) {
                parentCategory = targetParent.id;
            }

            const ticketChannel = await interaction.guild.channels.create({
                name: channelName,
                type: ChannelType.GuildText,
                parent: parentCategory || undefined,
                permissionOverwrites: permissionOverwrites
            });

            db.activeTickets[ticketChannel.id] = {
                playerId: pulledUserId,
                testerId: userId,
                region: playerRegion
            };
            saveData();

            const ticketEmbed = new EmbedBuilder()
                .setTitle(embeds.evaluationTicket.title)
                .setColor(0x3B82F6)
                .addFields(
                    { name: embeds.evaluationTicket.usernameField, value: `${playerIgn} (<@${pulledUserId}>)`, inline: true },
                    { name: embeds.evaluationTicket.regionField, value: `${playerRegion}`, inline: true },
                    { name: embeds.evaluationTicket.serverField, value: `${playerServer}`, inline: true },
                    { name: embeds.evaluationTicket.previousTierField, value: `${previousTier}`, inline: true },
                    { name: embeds.evaluationTicket.testerField, value: `<@${userId}>`, inline: true }
                )
                .setTimestamp();

            await ticketChannel.send({
                content: `<@${pulledUserId}> <@${userId}>`,
                embeds: [ticketEmbed]
            });

            await interaction.deferReply({ ephemeral: true });
            return interaction.deleteReply().catch(() => {});
        } catch (err) {
            console.error('Failed to create ticket channel:', err);
            return interaction.reply({
                content: format(messages.tickets.createError, { error: err.message }),
                ephemeral: true
            });
        }
    }

    // --- /skip COMMAND ---
    }
}

module.exports = { data: nextCommand, execute, toJSON: () => nextCommand.toJSON() };
