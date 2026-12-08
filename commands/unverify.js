const { messages, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const unverifyCommand = new SlashCommandBuilder()
    .setName('unverify')
    .setDescription(messages.unverify.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.unverify.username)
            .setRequired(true)
    );

module.exports = unverifyCommand;

async function execute(context) {
    with (context) {
        if (commandName !== 'unverify') return;

        const hasPermission = executorMember && executorMember.roles.cache.has(IGN_RESET_ROLE_ID);
        if (!hasPermission) return replyMissingPermissions(interaction);

        const targetUser = interaction.options.getUser('username');
        const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);
        if (targetMember) {
            const rolesToRemove = [ROLES.verified.id, ...ALL_WAITLIST_ROLES]
                .filter(roleId => targetMember.roles.cache.has(roleId));
            if (rolesToRemove.length) {
                try {
                    await targetMember.roles.remove(rolesToRemove, 'User unverified with /unverify');
                } catch (error) {
                    return interaction.reply({
                        content: format(messages.unverify.roleRemovalFailed, {
                            userId: targetUser.id,
                            error: error.message
                        }),
                        ephemeral: true
                    });
                }
            }
        }

        delete db.verifiedUsers[targetUser.id];
        delete db.pendingVerificationCodes[targetUser.id];
        delete db.waitlistUsers[targetUser.id];

        db.users ||= {};
        const userProfile = db.users[targetUser.id] ||= { userId: String(targetUser.id) };
        userProfile.minecraftUsername = null;
        userProfile.verified = false;
        userProfile.verificationStatus = 'unverified';
        userProfile.verifiedAt = null;
        userProfile.ipAddress = null;

        for (const [region, regionData] of Object.entries(queues)) {
            if (!regionData.queue.includes(targetUser.id)) continue;
            regionData.queue = regionData.queue.filter(userId => userId !== targetUser.id);

            if (regionData.messageId) {
                const queueChannel = interaction.guild.channels.cache.get(regionData.channelId);
                if (queueChannel) {
                    const queueMessage = await queueChannel.messages.fetch(regionData.messageId).catch(() => null);
                    if (queueMessage) {
                        await queueMessage.edit(renderQueueEmbed(region)).catch(error =>
                            console.error(`[UNVERIFY] Failed to update ${region} queue panel:`, error)
                        );
                    }
                }
            }
        }

        saveData();
        return interaction.reply({
            content: format(messages.unverify.success, { userId: targetUser.id }),
            ephemeral: true
        });
    }
}

module.exports = { data: unverifyCommand, execute, toJSON: () => unverifyCommand.toJSON() };
