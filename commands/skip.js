const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const skipCommand = new SlashCommandBuilder()
    .setName('skip')
    .setDescription(messages.commands.skip.description);

module.exports = skipCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'skip') {
        const hasStaffRole = executorMember && TICKET_STAFF_ROLES.some(roleId => executorMember.roles.cache.has(roleId));
        if (!hasStaffRole) {
            return replyMissingPermissions(interaction);
        }

        const currentChannel = interaction.channel;
        const ticketInfo = db.activeTickets && db.activeTickets[currentChannel.id];

        if (!ticketInfo) {
            return interaction.reply({
                content: messages.errors.wrongChannel,
                ephemeral: true
            });
        }

        const playerId = typeof ticketInfo === 'object' ? ticketInfo.playerId : null;

        if (playerId) {
            await currentChannel.send({
                content: format(messages.tickets.skipPlayer, { playerId })
            }).catch(() => {});
        } else {
            await currentChannel.send({
                content: messages.tickets.skip
            }).catch(() => {});
        }

        await interaction.reply({
            content: messages.tickets.closing,
            ephemeral: true
        });

        setTimeout(async () => {
            try {
                if (db.activeTickets[currentChannel.id]) {
                    delete db.activeTickets[currentChannel.id];
                    saveData();
                }
                const ch = await interaction.guild.channels.fetch(currentChannel.id).catch(() => null);
                if (ch) {
                    await ch.delete('Ticket closed via /skip').catch(err => console.error('Channel delete error:', err));
                }
            } catch (err) {
                console.error('Failed to delete ticket channel:', err);
            }
        }, 5000);

        return;
    }

    // --- /leave COMMAND ---
    }
}

module.exports = { data: skipCommand, execute, toJSON: () => skipCommand.toJSON() };
