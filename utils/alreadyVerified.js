const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder } = require('discord.js');

async function findSupportChannelId(guild, configuredId) {
    if (/^\d{17,20}$/.test(configuredId || '')) return configuredId;
    if (!guild) return null;
    const find = channels => channels.find(channel =>
        channel?.type === ChannelType.GuildText &&
        /^(support|support-channel|contact-support|help-support|hilfe|support-ticket)$/i.test(
            channel.name.replace(/^[^\p{L}\p{N}]+/u, '')
        )
    );
    const cached = find(guild.channels.cache);
    if (cached) return cached.id;
    const channels = await guild.channels.fetch().catch(() => null);
    return channels ? find(channels)?.id || null : null;
}

async function buildAlreadyVerifiedReply({ ign, userId, guildId, guild, supportChannelId, text }) {
    supportChannelId = await findSupportChannelId(guild, supportChannelId);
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
        .setDescription(supportChannelId ? text.description : text.noSupportDescription)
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
