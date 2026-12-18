const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');

async function buildAlreadyVerifiedReply({ ign, userId, guildId, supportChannelId, text }) {
    let uuid = null;
    if (/^[a-zA-Z0-9_]{3,16}$/.test(ign || '')) {
        try {
            const response = await fetch(`https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(ign)}`, {
                signal: AbortSignal.timeout(8000)
            });
            if (response.ok && response.status !== 204) {
                const profile = await response.json();
                if (/^[a-f0-9]{32}$/i.test(profile.id || '')) uuid = profile.id.toLowerCase();
            }
        } catch {
            // The account details remain visible if the public profile service is unavailable.
        }
    }

    const embed = new EmbedBuilder()
        .setColor(0x3B82F6)
        .setTitle(text.title)
        .setDescription(text.description)
        .addFields(
            { name: text.usernameField, value: ign || 'Unknown' },
            { name: text.discordField, value: `<@${userId}>` },
            { name: text.uuidField, value: uuid || text.uuidUnavailable }
        );
    if (/^[a-zA-Z0-9_]{3,16}$/.test(ign || '')) {
        embed.setThumbnail(`https://visage.surgeplay.com/bust/500/${encodeURIComponent(uuid || ign)}`);
    }
    const components = [];
    if (/^\d{17,20}$/.test(guildId || '') && /^\d{17,20}$/.test(supportChannelId || '')) {
        components.push(new ActionRowBuilder().addComponents(new ButtonBuilder()
            .setLabel(text.changeNameButton)
            .setStyle(ButtonStyle.Link)
            .setURL(`https://discord.com/channels/${guildId}/${supportChannelId}`)));
    }
    return { embeds: [embed], components, allowedMentions: { parse: [] } };
}

module.exports = { buildAlreadyVerifiedReply };
