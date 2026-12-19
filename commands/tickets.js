const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { closeSupportTicket } = require('../utils/supportTickets');

const data = new SlashCommandBuilder()
    .setName('tickets')
    .setDescription('Manage support tickets')
    .addSubcommand(sub => sub.setName('close').setDescription('Close this support ticket'))
    .addSubcommand(sub => sub.setName('exempt').setDescription('Exclude this ticket from automatic closing'))
    .addSubcommand(sub => sub.setName('elevate').setDescription('Move this ticket to the top of its category'))
    .addSubcommand(sub => sub.setName('lower').setDescription('Move this ticket to the bottom of its category'));

async function execute({ interaction, executorMember, TICKET_STAFF_ROLES, db, saveData, embeds, replyMissingPermissions }) {
    if (!executorMember?.roles?.cache?.some(role => TICKET_STAFF_ROLES.includes(role.id))) {
        return replyMissingPermissions(interaction);
    }
    const channel = interaction.channel;
    const record = db.supportTickets[channel?.id];
    if (!record || record.closed) {
        return interaction.reply({ content: 'This is not an open support ticket.', flags: MessageFlags.Ephemeral });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
        const action = interaction.options.getSubcommand();
        const text = embeds.supportTicket;
        if (action === 'close') {
            await closeSupportTicket(channel, record, saveData, 'Closed by staff.');
        } else if (action === 'exempt') {
            record.exempt = true;
            saveData();
        } else {
            const siblings = [...channel.guild.channels.cache.values()]
                .filter(item => item.parentId === channel.parentId && item.id !== channel.id)
                .sort((a, b) => a.rawPosition - b.rawPosition);
            const target = action === 'elevate' ? siblings[0] : siblings.at(-1);
            if (target) await channel.setPosition(target.rawPosition);
        }
        const key = { close: 'closed', exempt: 'exempt', elevate: 'elevated', lower: 'lowered' }[action];
        return interaction.editReply({ embeds: [new EmbedBuilder()
            .setColor(0x57F287).setTitle(text.title).setDescription(text[key])] });
    } catch (error) {
        console.error('Support ticket command failed:', error.message);
        return interaction.editReply({ content: 'Could not complete the ticket action.' });
    }
}

module.exports = { data, execute, toJSON: () => data.toJSON() };
