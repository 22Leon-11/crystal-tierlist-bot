const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const leaveWaitlistCommand = new SlashCommandBuilder()
    .setName('leavewaitlist')
    .setDescription(messages.commands.leavewaitlist.description);

module.exports = leaveWaitlistCommand;

async function execute(context) {
    with (context) {
    if (commandName === 'leavewaitlist') {
        const userId = interaction.user.id;
        let removedAny = false;

        if (executorMember) {
            for (const roleId of ALL_WAITLIST_ROLES) {
                if (executorMember.roles.cache.has(roleId)) {
                    await executorMember.roles.remove(roleId).catch(err => console.error(`Error removing waitlist role ${roleId}:`, err));
                    removedAny = true;
                }
            }
        }

        if (db.waitlistUsers[userId]) {
            delete db.waitlistUsers[userId];
            saveData();
            removedAny = true;
        }

        if (!removedAny) {
            return interaction.reply({
                content: messages.waitlist.notInWaitlist,
                ephemeral: true
            });
        }

        return interaction.reply({
            content: messages.waitlist.left,
            ephemeral: true
        });
    }

    // --- /evalpass COMMAND ---
    }
}

module.exports = { data: leaveWaitlistCommand, execute, toJSON: () => leaveWaitlistCommand.toJSON() };
