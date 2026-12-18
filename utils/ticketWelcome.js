const { EmbedBuilder } = require('discord.js');
const { embeds, format } = require('../config/texts');

async function sendTicketWelcome(channel, { playerId, playerMember, username, region, server, previousRank, testerId }) {
    const text = embeds.ticketWelcome;
    const displayName = playerMember?.displayName || playerMember?.user?.globalName || playerMember?.user?.username || username;
    const avatar = playerMember?.displayAvatarURL?.({ size: 64 });
    const information = new EmbedBuilder()
        .setColor(0x3B82F6)
        .setAuthor({ name: format(text.author, { displayName }).slice(0, 256), ...(avatar ? { iconURL: avatar } : {}) })
        .setDescription(format(text.description, {
            playerId,
            region: region || 'Unknown',
            server: server || 'Not specified',
            username: username || 'Unknown',
            previousRank: previousRank || 'Unranked'
        }));

    await channel.send({
        content: testerId ? format(text.mentions, { playerId, testerId }) : `<@${playerId}>`,
        embeds: [information],
        allowedMentions: { users: testerId ? [playerId, testerId] : [playerId] }
    });

    if (testerId) {
        const commenced = new EmbedBuilder()
            .setColor(0x3B82F6)
            .setTitle(text.commencedTitle)
            .setDescription(format(text.commencedDescription, { playerId, testerId }));
        await channel.send({ embeds: [commenced] });
    }
}

module.exports = { sendTicketWelcome };
