const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const highCdResetCommand = new SlashCommandBuilder()
    .setName('highcdreset')
    .setDescription(messages.commands.highcdreset.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.commands.highcdreset.username)
            .setRequired(true)
    );

module.exports = highCdResetCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'highcdreset') {
        const hasHighCdRole = executorMember && executorMember.roles.cache.has(HIGH_CD_RESET_ROLE_ID);
        if (!hasHighCdRole) {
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

    // --- /next COMMAND ---
    }
}

module.exports = { data: highCdResetCommand, execute, toJSON: () => highCdResetCommand.toJSON() };
