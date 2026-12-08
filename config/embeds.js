const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { messages, embeds, format } = require('./texts');

module.exports = function createEmbedBuilders({ queues, LEAVE_COMMAND_ID, getFormattedTimestamp }) {
const leaveInstruction = LEAVE_COMMAND_ID
    ? format(embeds.queue.leaveInstruction, { commandId: LEAVE_COMMAND_ID })
    : embeds.queue.leaveInstructionFallback;
// Helper: Build the Active Queue Embed & Button
function renderQueueEmbed(region) {
    const data = queues[region];

    let queueText = '';
    if (data.queue.length === 0) {
        queueText = embeds.queue.queueEmpty;
    } else {
        queueText = data.queue.map((userId, index) => `${index + 1}. <@${userId}>`).join('\n');
    }

    let testersText = '';
    if (data.testers.length === 0) {
        testersText = embeds.queue.testersEmpty;
    } else {
        testersText = data.testers.map((userId, index) => `${index + 1}. <@${userId}>`).join('\n');
    }

    const embed = new EmbedBuilder()
        .setTitle(embeds.queue.title)
        .setDescription(
            embeds.queue.refresh +
            leaveInstruction +
            embeds.queue.queueHeading +
            queueText + '\n\n' +
            embeds.queue.activeTestersHeading +
            testersText
        )
        .setColor(0x3B82F6);

    const joinButton = new ButtonBuilder()
        .setCustomId(`join_queue_${region}`)
        .setLabel(embeds.queue.joinButton)
        .setStyle(ButtonStyle.Primary);

    const row = new ActionRowBuilder().addComponents(joinButton);

    return {
        content: messages.queue.panelPing,
        embeds: [embed],
        components: [row],
        allowedMentions: { parse: ['everyone'] }
    };
}

// Helper: Build the "No Testers Online" Closed Embed
function renderClosedEmbed(guild) {
    return new EmbedBuilder()
        .setAuthor({
            name: embeds.closed.author,
            iconURL: guild.iconURL() || undefined
        })
        .setTitle(embeds.closed.title)
        .setDescription(
            format(embeds.closed.description, { timestamp: getFormattedTimestamp() })
        )
        .setColor(0xFF0000);
}

// Helper: Build the "Evaluation Testing Waitlist" Panel Embed & Buttons
function renderWaitlistPanel() {
    const embed = new EmbedBuilder()
        .setTitle(embeds.waitlistPanel.title)
        .setDescription(
            embeds.waitlistPanel.description
        )
        .setColor(0xFF0000);

    const verifyBtn = new ButtonBuilder()
        .setCustomId('btn_verify_account')
        .setLabel(embeds.waitlistPanel.verifyButton)
        .setStyle(ButtonStyle.Primary);

    const waitlistBtn = new ButtonBuilder()
        .setCustomId('btn_enter_waitlist')
        .setLabel(embeds.waitlistPanel.waitlistButton)
        .setStyle(ButtonStyle.Primary);

    const cooldownBtn = new ButtonBuilder()
        .setCustomId('btn_view_cooldown')
        .setLabel(embeds.waitlistPanel.cooldownButton)
        .setStyle(ButtonStyle.Primary);

    const row = new ActionRowBuilder().addComponents(verifyBtn, waitlistBtn, cooldownBtn);

    return { embeds: [embed], components: [row] };
}

// Helper: Build the formatted Test Results Embed using addFields
function buildTestResultsEmbed(options) {
    const { playerIgn, playerId, testerMention, region, playerServer, previousRank, rankEarned, playerAvatarUrl } = options;
    const skinBustUrl = `https://visage.surgeplay.com/bust/500/${encodeURIComponent(playerIgn)}`;

    const embed = new EmbedBuilder()
        .setAuthor({
            name: format(embeds.results.author, { ign: playerIgn }),
            iconURL: playerAvatarUrl || undefined
        })
        .addFields(
            { name: embeds.results.testerField, value: `${testerMention}`, inline: false },
            { name: embeds.results.regionField, value: `${region}`, inline: false },
            { name: embeds.results.usernameField, value: `${playerIgn}`, inline: false },
            { name: embeds.results.previousTierField, value: `${previousRank}`, inline: false },
            { name: embeds.results.rankEarnedField, value: `${rankEarned}`, inline: false }
        )
        .setColor(0xFF0000)
        .setThumbnail(skinBustUrl);

    return embed;
}

return { renderQueueEmbed, renderClosedEmbed, renderWaitlistPanel, buildTestResultsEmbed };
};
