const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const ignChangeCommand = new SlashCommandBuilder()
    .setName('ignchange')
    .setDescription(messages.commands.ignchange.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.commands.ignchange.username)
            .setRequired(true)
    )
    .addStringOption(option =>
        option
            .setName('new_ign')
            .setDescription(messages.commands.ignchange.newIgn)
            .setRequired(true)
    );

module.exports = ignChangeCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'ignchange') {
        const hasRole = executorMember && executorMember.roles.cache.has(IGN_CHANGE_ROLE_ID);
        if (!hasRole) {
            return replyMissingPermissions(interaction);
        }

        const targetUser = interaction.options.getUser('username');
        const newIgn = interaction.options.getString('new_ign').trim();

        if (db.verifiedUsers[targetUser.id]) {
            db.verifiedUsers[targetUser.id].ign = newIgn;
        } else {
            db.verifiedUsers[targetUser.id] = {
                ign: newIgn,
                verifiedAt: Date.now()
            };
        }
        saveData();

        await interaction.deferReply({ ephemeral: true });
        return interaction.deleteReply().catch(() => {});
    }

    // --- /ignreset COMMAND ---
    }
}

module.exports = { data: ignChangeCommand, execute, toJSON: () => ignChangeCommand.toJSON() };
