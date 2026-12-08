const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const cdResetCommand = new SlashCommandBuilder()
    .setName('cdreset')
    .setDescription(messages.commands.cdreset.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.commands.cdreset.username)
            .setRequired(true)
    );

module.exports = cdResetCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'cdreset') {
        const hasCdRole = executorMember && executorMember.roles.cache.has(CD_RESET_ROLE_ID);
        if (!hasCdRole) {
            return replyMissingPermissions(interaction);
        }

        const targetUser = interaction.options.getUser('username');
        if (db.cooldowns[targetUser.id]) {
            delete db.cooldowns[targetUser.id];
            saveData();
        }

        await interaction.deferReply({ ephemeral: true });
        return interaction.deleteReply().catch(() => {});
    }

    // --- /highcdreset COMMAND ---
    }
}

module.exports = { data: cdResetCommand, execute, toJSON: () => cdResetCommand.toJSON() };
