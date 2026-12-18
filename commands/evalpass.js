const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');
const { ticketName } = require('../utils/ticketNames');

const evalPassCommand = new SlashCommandBuilder()
    .setName('evalpass')
    .setDescription(messages.commands.evalpass.description);

module.exports = evalPassCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'evalpass') {
        const hasStaffRole = executorMember && TICKET_STAFF_ROLES.some(roleId => executorMember.roles.cache.has(roleId));
        if (!hasStaffRole) {
            return replyMissingPermissions(interaction);
        }

        const currentChannel = interaction.channel;
        const ticketInfo = db.activeTickets && db.activeTickets[currentChannel.id];

        // Must be in an active evaluation ticket and NOT a high tier ticket
        if (!ticketInfo || ticketInfo.isHighTier) {
            return interaction.reply({
                content: messages.tickets.addWrongChannel,
                ephemeral: true
            });
        }

        const playerId = ticketInfo.playerId;
        const playerVerified = db.verifiedUsers[playerId];
        const playerIgn = playerVerified ? playerVerified.ign : 'unknown';
        const region = (ticketInfo.region || 'eu').toLowerCase();

        const cleanStr = str => str.toLowerCase().replace(/[^a-z0-9_-]/g, '');
        const newChannelName = ticketName(`${cleanStr(playerIgn)}-evalpass-${cleanStr(region)}`);

        try {
            await currentChannel.setName(newChannelName);
            return interaction.reply({
                content: format(messages.tickets.passSuccess, { channelName: newChannelName }),
                ephemeral: true
            });
        } catch (err) {
            console.error('Failed to rename channel with /evalpass:', err);
            return interaction.reply({
                content: format(messages.tickets.passError, { error: err.message }),
                ephemeral: true
            });
        }
    }

    // --- /add COMMAND ---
    }
}

module.exports = { data: evalPassCommand, execute, toJSON: () => evalPassCommand.toJSON() };
