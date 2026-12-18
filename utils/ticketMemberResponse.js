const { EmbedBuilder } = require('discord.js');
const { embeds, format } = require('../config/texts');

function ticketMemberResponse(interaction, template, userId) {
    const bot = interaction.client.user;
    return new EmbedBuilder()
        .setColor(0x57F287)
        .setTitle(template.title)
        .setDescription(format(template.description, { userId }))
        .setFooter({ text: bot.username, iconURL: bot.displayAvatarURL() });
}

module.exports = { ticketMemberResponse };
