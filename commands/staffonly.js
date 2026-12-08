const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { messages } = require('../config/texts');

const roleChoices = ['staff', 'srstaff', 'mod', 'srmod', 'regulator', 'overseer', 'admin'];
const allowedChannelPermissions = {
    ViewChannel: true,
    ReadMessageHistory: true,
    SendMessages: true,
    ManageMessages: true,
    PinMessages: true,
    AddReactions: true,
    EmbedLinks: true,
    AttachFiles: true,
    UseExternalEmojis: true,
    UseExternalStickers: true,
    SendMessagesInThreads: true,
    CreatePublicThreads: true
};
const everyoneChannelPermissions = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.ReadMessageHistory,
    PermissionFlagsBits.AddReactions
];
const data = new SlashCommandBuilder()
    .setName('staffonly')
    .setDescription(messages.commands.staffonly.description)
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(option => option
        .setName('role')
        .setDescription(messages.commands.staffonly.role)
        .setRequired(true)
        .addChoices(...roleChoices.map(name => ({ name, value: name }))));

async function execute(context) {
    const {
        commandName,
        executorMember,
        replyMissingPermissions,
        interaction,
        STAFF_ONLY_ROLES,
        format,
        messages
    } = context;
    if (commandName !== 'staffonly') return;
    if (!executorMember?.permissions?.has(PermissionFlagsBits.Administrator)) {
        return replyMissingPermissions(interaction);
    }

    await interaction.deferReply({ ephemeral: true });
    try {
        const channel = interaction.channel;
        if (!channel?.permissionOverwrites || !interaction.guild) {
            return interaction.editReply({ content: messages.commands.staffonly.channelOnly });
        }

        const configuredRoles = STAFF_ONLY_ROLES;
        if (configuredRoles.some(role => !role.id)) {
            return interaction.editReply({ content: messages.commands.staffonly.missingRoleIds });
        }
        const guildRoles = await Promise.all(configuredRoles.map(({ id }) => interaction.guild.roles.fetch(id).catch(() => null)));
        if (guildRoles.some(role => !role)) {
            return interaction.editReply({ content: messages.commands.staffonly.invalidRole });
        }

        const minimumRole = interaction.options.getString('role');
        const minimumIndex = roleChoices.indexOf(minimumRole);
        const allowedRoleIds = new Set(configuredRoles.slice(minimumIndex).map(role => role.id));
        const deniedBits = Object.values(PermissionFlagsBits)
            .filter(bit => bit !== PermissionFlagsBits.Administrator);
        const allowedBits = Object.entries(allowedChannelPermissions)
            .filter(([, allowed]) => allowed)
            .map(([name]) => PermissionFlagsBits[name]);

        // Keep only @everyone and the configured staff hierarchy in the channel
        // overwrites. This also removes stale overwrites for unrelated roles/users.
        const overwrites = [{
            id: interaction.guild.roles.everyone.id,
            type: 0,
            allow: everyoneChannelPermissions,
            deny: deniedBits.filter(bit => !everyoneChannelPermissions.includes(bit))
        }];
        for (const role of configuredRoles) {
            const allowed = allowedRoleIds.has(role.id);
            overwrites.push({
                id: role.id,
                type: 0,
                allow: allowed ? allowedBits : [],
                deny: allowed ? [] : deniedBits
            });
        }

        await channel.permissionOverwrites.set(overwrites, `Staff-only access set to ${minimumRole}`);
        return interaction.editReply({
            content: format(messages.commands.staffonly.updated, { role: minimumRole })
        });
    } catch (error) {
        console.error('[STAFFONLY] Failed to update channel permissions:', error);
        return interaction.editReply({ content: messages.commands.staffonly.failed });
    }
}

module.exports = { data, execute, toJSON: () => data.toJSON() };
