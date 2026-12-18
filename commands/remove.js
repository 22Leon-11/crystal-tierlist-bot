const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');
const { ticketMemberResponse } = require('../utils/ticketMemberResponse');

const removeCommand = new SlashCommandBuilder()
    .setName('remove')
    .setDescription(messages.commands.remove.description)
    .addUserOption(option => option.setName('username').setDescription(messages.commands.remove.username).setRequired(true));

module.exports = { data: removeCommand, toJSON: () => removeCommand.toJSON() };

async function execute(context) {
    with (context) {
    if (commandName === 'remove') {
        const hasStaffRole = executorMember && TICKET_STAFF_ROLES.some(roleId => executorMember.roles.cache.has(roleId));
        if (!hasStaffRole) {
            return replyMissingPermissions(interaction);
        }

        const currentChannel = interaction.channel;
        const channelNameLower = currentChannel.name.toLowerCase();
        const ticketInfo = db.activeTickets && db.activeTickets[currentChannel.id];
        const isHighTierTicket = (ticketInfo && ticketInfo.isHighTier) || channelNameLower.includes('hightest');
        const isEvalTicket = ticketInfo && !ticketInfo.isHighTier;

        if (!isEvalTicket && !isHighTierTicket) {
            return interaction.reply({
                content: messages.tickets.addWrongChannel,
                ephemeral: true
            });
        }

        const targetUser = interaction.options.getUser('username');

        try {
            await currentChannel.permissionOverwrites.delete(targetUser.id);

            return interaction.reply({
                embeds: [ticketMemberResponse(interaction, embeds.ticketMemberRemoved, targetUser.id)]
            });
        } catch (err) {
            console.error('Failed to remove user from ticket:', err);
            return interaction.reply({
                content: format(messages.tickets.removeError, { error: err.message }),
                ephemeral: true
            });
        }
    }

    // --- /ignchange COMMAND ---
    }
}

module.exports = { data: removeCommand, execute, toJSON: () => removeCommand.toJSON() };
