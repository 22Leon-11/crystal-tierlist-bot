const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const leaveCommand = new SlashCommandBuilder()
    .setName('leave')
    .setDescription(messages.commands.leave.description);

module.exports = leaveCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'leave') {
        const userId = interaction.user.id;

        // Find which region queue the user is in
        const activeRegion = Object.keys(queues).find(region => queues[region].queue.includes(userId));

        if (!activeRegion) {
            return interaction.reply({
                content: messages.leave.notInQueue,
                ephemeral: true
            });
        }

        // Remove from queue
        const regionData = queues[activeRegion];
        regionData.queue = regionData.queue.filter(id => id !== userId);

        // Update the queue embed
        try {
            const queueChannel = interaction.guild.channels.cache.get(regionData.channelId);
            if (queueChannel && regionData.messageId) {
                const msg = await queueChannel.messages.fetch(regionData.messageId).catch(() => null);
                if (msg) await msg.edit(renderQueueEmbed(activeRegion));
            }
        } catch (err) {
            console.error('Failed to update queue embed after /leave:', err);
        }

        return interaction.reply({
            content: messages.leave.success,
            ephemeral: true
        });
    }

    // --- /leavewaitlist COMMAND ---
    }
}

module.exports = { data: leaveCommand, execute, toJSON: () => leaveCommand.toJSON() };
