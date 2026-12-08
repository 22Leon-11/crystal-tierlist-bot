const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const regionMessageUpdates = new Map();

const startCommand = new SlashCommandBuilder()
    .setName('start')
    .setDescription(messages.commands.start.description);

module.exports = startCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'start') {
        const hasBaseRole = executorMember && START_BASE_ROLES.some(roleId => executorMember.roles.cache.has(roleId));
        if (!hasBaseRole) {
            return replyMissingPermissions(interaction);
        }

        const userRegions = Object.keys(REGION_ROLES).filter(region =>
            executorMember?.roles.cache.has(REGION_ROLES[region])
        );
        if (userRegions.length !== 1) {
            const message = userRegions.length === 0
                ? messages.start.needRegionRole
                : messages.start.multipleRegionRoles;
            return interaction.reply({ content: message, ephemeral: true });
        }

        const selectedRegion = userRegions[0];
        const channelId = REGION_CHANNELS[selectedRegion];
        const regionData = queues[selectedRegion];

        const isInAnyQueue = Object.values(queues).some(q => q.queue.includes(interaction.user.id));
        if (isInAnyQueue) {
            return interaction.reply({
                content: messages.queue.startAlreadyQueued,
                ephemeral: true
            });
        }

        const alreadyActive = Object.values(queues).some(q => q.testers.includes(interaction.user.id));
        if (alreadyActive) {
            return interaction.reply({
                content: messages.queue.startAlreadyTesting,
                ephemeral: true
            });
        }

        const targetChannel = interaction.guild.channels.cache.get(channelId);
        if (!targetChannel) {
            return interaction.reply({
                content: format(messages.queue.channelNotFound, { region: selectedRegion }),
                ephemeral: true
            });
        }

        const wasOpen = regionData.testers.length > 0;
        regionData.testers.push(interaction.user.id);

        await interaction.deferReply({ ephemeral: true });
        await interaction.deleteReply().catch(() => {});

        await updateQueueMessage(selectedRegion, regionData, targetChannel, renderQueueEmbed, !wasOpen, db, saveData);

        return;
    }

    // --- /stop COMMAND ---
    }
}

async function updateQueueMessage(region, regionData, targetChannel, renderQueueEmbed, newQueueSession, db, saveData) {
    const previousUpdate = regionMessageUpdates.get(region) || Promise.resolve();
    const currentUpdate = previousUpdate.catch(() => {}).then(async () => {
        let existingMessage = null;
        if (regionData.messageId) {
            existingMessage = await targetChannel.messages.fetch(regionData.messageId).catch(() => null);
        }

        if (existingMessage && !newQueueSession) {
            await existingMessage.edit(renderQueueEmbed(region));
        } else {
            const sentMessage = await targetChannel.send(renderQueueEmbed(region));
            regionData.messageId = sentMessage.id;
            if (existingMessage) {
                await existingMessage.delete().catch(error => console.error(`Failed to replace old ${region} queue panel:`, error));
            }
        }
        db.queueMessages ||= {};
        db.queueMessages[region] = { messageId: regionData.messageId };
        saveData();
    });

    regionMessageUpdates.set(region, currentUpdate);
    try {
        await currentUpdate;
    } finally {
        if (regionMessageUpdates.get(region) === currentUpdate) {
            regionMessageUpdates.delete(region);
        }
    }
}

module.exports = { data: startCommand, execute, toJSON: () => startCommand.toJSON() };
