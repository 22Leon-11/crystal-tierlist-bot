const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const stopCommand = new SlashCommandBuilder()
    .setName('stop')
    .setDescription(messages.commands.stop.description);

module.exports = stopCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'stop') {
        const userId = interaction.user.id;

        const testingRegion = Object.keys(queues).find(region => queues[region].testers.includes(userId));
        const waitingRegion = Object.keys(queues).find(region => queues[region].queue.includes(userId));

        if (!testingRegion && !waitingRegion) {
            return interaction.reply({
                content: messages.stop.noActiveSession,
                ephemeral: true
            });
        }

        await interaction.deferReply({ ephemeral: true });
        await interaction.deleteReply().catch(() => {});

        if (testingRegion) {
            const regionData = queues[testingRegion];
            const targetChannel = interaction.guild.channels.cache.get(regionData.channelId);

            regionData.testers = regionData.testers.filter(id => id !== userId);

            let existingMessage = null;
            if (regionData.messageId && targetChannel) {
                existingMessage = await targetChannel.messages.fetch(regionData.messageId).catch(() => null);
            }

            if (regionData.testers.length > 0) {
                if (existingMessage) {
                    await existingMessage.edit(renderQueueEmbed(testingRegion));
                }
            } else {
                regionData.queue = [];
                const closedEmbed = renderClosedEmbed(interaction.guild);

                if (existingMessage) {
                    await existingMessage.edit({
                        content: '',
                        embeds: [closedEmbed],
                        components: [],
                        allowedMentions: { parse: [] }
                    });
                } else if (targetChannel) {
                    const sentMessage = await targetChannel.send({
                        content: '',
                        embeds: [closedEmbed],
                        components: []
                    });
                    regionData.messageId = sentMessage.id;
                }
            }

            db.queueMessages ||= {};
            db.queueMessages[testingRegion] = { messageId: regionData.messageId };
            saveData();
        }

        if (waitingRegion) {
            const regionData = queues[waitingRegion];
            const targetChannel = interaction.guild.channels.cache.get(regionData.channelId);

            regionData.queue = regionData.queue.filter(id => id !== userId);

            if (regionData.messageId && targetChannel) {
                const existingMessage = await targetChannel.messages.fetch(regionData.messageId).catch(() => null);
                if (existingMessage) {
                    await existingMessage.edit(renderQueueEmbed(waitingRegion));
                }
            }
        }

        return;
    }

    // --- /addtester and /removetester COMMANDS ---
    }
}

module.exports = { data: stopCommand, execute, toJSON: () => stopCommand.toJSON() };
