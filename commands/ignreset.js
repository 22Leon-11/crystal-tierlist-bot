const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const ignResetCommand = new SlashCommandBuilder()
    .setName('ignreset')
    .setDescription(messages.commands.ignreset.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.commands.ignreset.username)
            .setRequired(true)
    );

module.exports = ignResetCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'ignreset') {
        const hasRole = executorMember && executorMember.roles.cache.has(IGN_RESET_ROLE_ID);
        if (!hasRole) {
            return replyMissingPermissions(interaction);
        }

        const targetUser = interaction.options.getUser('username');

        if (db.verifiedUsers[targetUser.id]) {
            delete db.verifiedUsers[targetUser.id];
            saveData();
        }

        await interaction.deferReply({ ephemeral: true });
        return interaction.deleteReply().catch(() => {});
    }

    // --- /start COMMAND ---
    }
}

module.exports = { data: ignResetCommand, execute, toJSON: () => ignResetCommand.toJSON() };
