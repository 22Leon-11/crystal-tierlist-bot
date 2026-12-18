const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');
const { ticketMemberResponse } = require('../utils/ticketMemberResponse');

const addCommand = new SlashCommandBuilder()
    .setName('add')
    .setDescription(messages.commands.add.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.commands.add.username)
            .setRequired(true)
    );

module.exports = addCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'add') {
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
            await currentChannel.permissionOverwrites.edit(targetUser.id, {
                ViewChannel: true,
                SendMessages: true,
                ReadMessageHistory: true,
                AttachFiles: true
            });

            return interaction.reply({
                embeds: [ticketMemberResponse(interaction, embeds.ticketMemberAdded, targetUser.id)]
            });
        } catch (err) {
            console.error('Failed to add user to ticket:', err);
            return interaction.reply({
                content: format(messages.tickets.addError, { error: err.message }),
                ephemeral: true
            });
        }
    }

    // --- /remove COMMAND ---
    }
}

module.exports = { data: addCommand, execute, toJSON: () => addCommand.toJSON() };
