const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { messages, embeds } = require('../config/texts');

const data = new SlashCommandBuilder()
    .setName('uuid')
    .setDescription(messages.commands.uuid.description)
    .addStringOption(option => option
        .setName('username')
        .setDescription(messages.commands.uuid.username)
        .setRequired(true)
        .setMinLength(3)
        .setMaxLength(16));

async function execute({ commandName, interaction }) {
    if (commandName !== 'uuid') return;

    const username = interaction.options.getString('username', true).trim();
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) {
        return interaction.reply({ content: messages.commands.uuid.invalidUsername, ephemeral: true });
    }

    await interaction.deferReply();
    try {
        const response = await fetch(
            `https://api.mojang.com/users/profiles/minecraft/${encodeURIComponent(username)}`,
            { signal: AbortSignal.timeout(10_000) }
        );

        if (response.status === 204 || response.status === 404) {
            return interaction.editReply({ content: messages.commands.uuid.notFound });
        }
        if (!response.ok) {
            throw new Error(`Mojang API returned HTTP ${response.status}`);
        }

        const profile = await response.json();
        if (!/^[a-f0-9]{32}$/i.test(profile.id || '')) {
            throw new Error('Mojang returned an invalid UUID.');
        }

        const uuid = profile.id.toLowerCase();
        const formattedUuid = `${uuid.slice(0, 8)}-${uuid.slice(8, 12)}-${uuid.slice(12, 16)}-${uuid.slice(16, 20)}-${uuid.slice(20)}`;
        const embed = new EmbedBuilder()
            .setColor(0x3B82F6)
            .setTitle(embeds.uuid.title)
            .addFields(
                { name: embeds.uuid.usernameField, value: `\`\`\`${profile.name}\`\`\``, inline: false },
                { name: embeds.uuid.uuidField, value: `\`\`\`${formattedUuid}\`\`\``, inline: false },
                { name: embeds.uuid.shortUuidField, value: `\`\`\`${uuid}\`\`\``, inline: false }
            )
            .setFooter({ text: embeds.uuid.shortUuidFooter })
            .setTimestamp();

        return interaction.editReply({ embeds: [embed] });
    } catch (error) {
        console.error('[UUID] Failed to fetch Minecraft UUID:', error);
        return interaction.editReply({ content: messages.commands.uuid.lookupFailed });
    }
}

module.exports = { data, execute, toJSON: () => data.toJSON() };
