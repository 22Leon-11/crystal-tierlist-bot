const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const addTesterCommand = new SlashCommandBuilder()
    .setName('addtester')
    .setDescription(messages.commands.addtester.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.commands.addtester.username)
            .setRequired(true)
    )
    .addStringOption(option =>
        option
            .setName('role')
            .setDescription(messages.commands.addtester.role)
            .setRequired(true)
            .addChoices(
                { name: messages.choices.roles.verified, value: 'verified' },
                { name: messages.choices.roles.senior, value: 'senior' },
                { name: messages.choices.roles.super, value: 'super' }
            )
    );

module.exports = addTesterCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'addtester' || commandName === 'removetester') {
        const hasStaffPermission = executorMember && STAFF_ROLE_IDS.some(roleId => executorMember.roles.cache.has(roleId));
        if (!hasStaffPermission) {
            return replyMissingPermissions(interaction);
        }

        const targetUser = interaction.options.getUser('username');
        const roleKey = interaction.options.getString('role');
        const roleConfig = ROLES[roleKey];

        if (!roleConfig) {
            return interaction.reply({
                content: messages.admin.invalidRole,
                ephemeral: true
            });
        }

        const member = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
        if (!member) {
            return interaction.reply({
                content: format(messages.admin.userNotFound, { userId: targetUser.id }),
                ephemeral: true
            });
        }

        const botMember = interaction.guild.members.me;
        const role = interaction.guild.roles.cache.get(roleConfig.id);
        if (!role) {
            return interaction.reply({
                content: format(messages.admin.roleNotFound, { roleName: roleConfig.name }),
                ephemeral: true
            });
        }

        if (botMember.roles.highest.position <= role.position) {
            return interaction.reply({
                content: format(messages.admin.botRoleTooLow, { roleName: role.name }),
                ephemeral: true
            });
        }

        try {
            if (commandName === 'addtester') {
                if (!member.roles.cache.has(roleConfig.id)) {
                    await member.roles.add(roleConfig.id);
                }
                return interaction.reply({
                    content: messages.admin.done,
                    ephemeral: true
                });
            } else if (commandName === 'removetester') {
                if (!member.roles.cache.has(roleConfig.id)) {
                    return interaction.reply({
                        content: messages.admin.userMissingRole,
                        ephemeral: true
                    });
                }
                await member.roles.remove(roleConfig.id);

                return interaction.reply({
                    content: messages.admin.done,
                    ephemeral: true
                });
            }
        } catch (error) {
            console.error('Role management error:', error);
            return interaction.reply({
                content: format(messages.admin.error, { error: error.message }),
                ephemeral: true
            });
        }
    }
    }
}

module.exports = { data: addTesterCommand, execute, toJSON: () => addTesterCommand.toJSON() };
