const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { messages } = require('../config/texts');

const data = new SlashCommandBuilder()
    .setName('signups')
    .setDescription(messages.commands.signups.description)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(option => option
        .setName('status')
        .setDescription(messages.commands.signups.status)
        .setRequired(true)
        .addChoices(
            { name: 'Open', value: 'open' },
            { name: 'Close', value: 'close' }
        ));

async function execute(context) {
    with (context) {
        if (commandName !== 'signups') return;
        if (!executorMember?.permissions?.has(PermissionFlagsBits.Administrator)) {
            return replyMissingPermissions(interaction);
        }

        if (!SIGNUPS_CHANNEL_ID || !SIGNUP_BLACKLIST_ROLE_ID || !OVERSEER_ROLE_ID) {
            return interaction.reply({ content: messages.commands.signups.missingConfig, ephemeral: true });
        }

        const guild = interaction.guild;
        const channel = await guild.channels.fetch(SIGNUPS_CHANNEL_ID).catch(() => null);
        const blacklistRole = await guild.roles.fetch(SIGNUP_BLACKLIST_ROLE_ID).catch(() => null);
        const overseerRole = await guild.roles.fetch(OVERSEER_ROLE_ID).catch(() => null);
        if (!channel?.isTextBased() || !channel.permissionOverwrites || !blacklistRole || !overseerRole) {
            return interaction.reply({ content: messages.commands.signups.invalidConfig, ephemeral: true });
        }

        const status = interaction.options.getString('status');
        const everyoneId = guild.roles.everyone.id;
        if (status === 'open') {
            await channel.permissionOverwrites.edit(everyoneId, { SendMessages: true });
            await channel.permissionOverwrites.edit(SIGNUP_BLACKLIST_ROLE_ID, { SendMessages: false });
            await channel.permissionOverwrites.edit(OVERSEER_ROLE_ID, { SendMessages: null });
        } else {
            await channel.permissionOverwrites.edit(everyoneId, { SendMessages: false });
            await channel.permissionOverwrites.edit(SIGNUP_BLACKLIST_ROLE_ID, { SendMessages: false });
            await channel.permissionOverwrites.edit(OVERSEER_ROLE_ID, {
                ViewChannel: true,
                SendMessages: true,
                ReadMessageHistory: true
            });
        }

        const previous = db.signupsMessageId
            ? await channel.messages.fetch(db.signupsMessageId).catch(() => null)
            : null;
        const statusEmbed = new EmbedBuilder()
            .setColor(status === 'open' ? 0x57F287 : 0xED4245)
            .setTitle(status === 'open' ? embeds.signups.openTitle : embeds.signups.closedTitle)
            .setDescription(format(
                status === 'open' ? embeds.signups.openDescription : embeds.signups.closedDescription,
                { userId: interaction.user.id }
            ))
            .setTimestamp();
        if (previous) {
            await previous.edit({ embeds: [statusEmbed] });
        } else {
            const sent = await channel.send({ embeds: [statusEmbed] });
            db.signupsMessageId = sent.id;
        }
        saveData();

        return interaction.reply({
            content: format(messages.commands.signups.updated, { status: status === 'open' ? 'open' : 'closed', channelId: channel.id }),
            ephemeral: true
        });
    }
}

module.exports = { data, execute, toJSON: () => data.toJSON() };
