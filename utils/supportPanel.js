const { ActionRowBuilder, EmbedBuilder, StringSelectMenuBuilder } = require('discord.js');

function renderSupportPanel(text) {
    const menu = new StringSelectMenuBuilder()
        .setCustomId('support_panel_category')
        .setPlaceholder(text.placeholder)
        .addOptions(Object.entries(text.categories).map(([value, label]) => ({
            value, label, emoji: '🟡'
        })));
    return {
        embeds: [new EmbedBuilder().setColor(0x3B82F6).setTitle(text.title).setDescription(text.description)],
        components: [new ActionRowBuilder().addComponents(menu)]
    };
}

module.exports = { renderSupportPanel };
