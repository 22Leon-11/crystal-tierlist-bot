const { commands } = require('../commands');
const path = require('path');
const { MessageFlags } = require('discord.js');
const { sendTicketWelcome } = require('../utils/ticketWelcome');
const { ticketName } = require('../utils/ticketNames');
const { buildAlreadyVerifiedReply } = require('../utils/alreadyVerified');
const { createSupportTicket } = require('../utils/supportTickets');
module.exports = function registerInteractionHandlers(context) {
    const crypto = require('crypto');
    const { client, queues, db, saveData, messages, embeds, format, renderQueueEmbed, renderClosedEmbed, renderWaitlistPanel, buildTestResultsEmbed, getFormattedTimestamp, formatCooldownRemaining, replyMissingPermissions, GUILD_ID, WAITLIST_PANEL_CHANNEL_ID, RESULTS_CHANNEL_ID, TICKET_PARENT_ID, STAFF_ROLE_IDS, START_BASE_ROLES, TICKET_STAFF_ROLES, CLOSE_ALLOWED_ROLES, IGN_CHANGE_ROLE_ID, IGN_RESET_ROLE_ID, CD_RESET_ROLE_ID, HIGH_CD_RESET_ROLE_ID, HT1_ROLE_ID, REGION_ROLES, WAITLIST_REGION_ROLES, ALL_WAITLIST_ROLES, HIGH_TIER_ROLE_IDS, HIGH_TIER_TICKET_ROLES, TIERS, ALL_TIER_ROLE_IDS, REGION_CHANNELS, ROLES, EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, ChannelType, PermissionFlagsBits } = context;

client.on('interactionCreate', async interaction => {
    // Each server profile registers its own handler; ignore interactions from other guilds.
    if (interaction.guildId !== GUILD_ID) return;

    if (interaction.isStringSelectMenu() && interaction.customId === 'support_panel_category') {
        const categoryKey = interaction.values[0];
        const category = embeds.supportPanel.categories[categoryKey];
        if (!category) return;
        await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        try {
            const result = await createSupportTicket(interaction, categoryKey, context.SUPPORT_CATEGORIES, db, saveData);
            return interaction.editReply({ content: result
                ? format(embeds.supportPanel.created, result)
                : embeds.supportPanel.missingCategory });
        } catch (error) {
            console.error('Failed to create support ticket:', error.message);
            return interaction.editReply({ content: 'Could not create the support ticket.' });
        }
    }

    // ==========================================
    // 1. BUTTON INTERACTIONS
    // ==========================================
    if (interaction.isButton()) {
        const customId = interaction.customId;
        const userId = interaction.user.id;

        if (customId.startsWith('support_ticket_action_')) {
            const action = customId.slice('support_ticket_action_'.length);
            if (!['exempt', 'close', 'lower', 'elevate'].includes(action)) return;
            const ticketsCommand = commands.find(command => command.data.name === 'tickets');
            return ticketsCommand.execute({ ...context, interaction, executorMember: interaction.member, actionOverride: action });
        }

        // --- BUTTON: JOIN QUEUE ---
        if (customId.startsWith('join_queue_')) {
            const region = customId.replace('join_queue_', '');
            const regionData = queues[region];

            if (!regionData) {
                return interaction.reply({
                    content: messages.queue.unavailable,
                    flags: MessageFlags.Ephemeral
                });
            }

            const isCurrentlyTesting = Object.values(queues).some(q => q.testers.includes(userId));
            if (isCurrentlyTesting) {
                return interaction.reply({
                    content: messages.queue.alreadyTesting,
                    flags: MessageFlags.Ephemeral
                });
            }

            // Accept either the configured region waitlist role or the saved waitlist record.
            // The saved region is authoritative if a Discord role was removed or became stale.
            const requiredWaitlistRole = WAITLIST_REGION_ROLES[region];
            const hasWaitlistRole = Boolean(requiredWaitlistRole && interaction.member?.roles?.cache?.has(requiredWaitlistRole));
            const savedWaitlistRegion = String(db.waitlistUsers?.[userId]?.region || '').toUpperCase();
            if (!hasWaitlistRole && savedWaitlistRegion !== region) {
                return interaction.reply({
                    content: format(messages.queue.waitlistRequired, { region }),
                    flags: MessageFlags.Ephemeral
                });
            }

            if (regionData.queue.includes(userId)) {
                return interaction.reply({
                    content: messages.queue.alreadyQueued,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (regionData.queue.length >= 20) {
                return interaction.reply({
                    content: messages.queue.full,
                    flags: MessageFlags.Ephemeral
                });
            }

            // Updating the public queue message calls Discord's API and may exceed
            // the interaction response deadline. Acknowledge before that request.
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });
            regionData.queue.push(userId);

            try {
                const channel = interaction.guild.channels.cache.get(regionData.channelId);
                if (channel && regionData.messageId) {
                    const msg = await channel.messages.fetch(regionData.messageId).catch(() => null);
                    if (msg) await msg.edit(renderQueueEmbed(region));
                }
            } catch (err) {
                console.error('[BUTTON ERROR] Failed to update queue embed:', err);
            }

            return interaction.editReply({ content: messages.queue.joined });
        }

        // --- BUTTON: VERIFY ACCOUNT ---
        if (customId === 'btn_verify_account') {
            if (db.verifiedUsers[userId]) {
                await interaction.deferReply({ flags: MessageFlags.Ephemeral });
                const reply = await buildAlreadyVerifiedReply({
                    ign: db.verifiedUsers[userId].ign,
                    userId,
                    guildId: interaction.guildId,
                    guild: interaction.guild,
                    supportChannelId: context.SUPPORT_CHANNEL_ID,
                    text: embeds.alreadyVerified
                });
                return interaction.editReply(reply);
            }

            // Sending the verification image can take longer than the initial
            // interaction window, so acknowledge before building/uploading it.
            await interaction.deferReply({ flags: MessageFlags.Ephemeral });

            const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
            const randomPart = Array.from(crypto.randomBytes(12), byte => alphabet[byte % alphabet.length]).join('');
            const code = `${randomPart.slice(0, 4)}-${randomPart.slice(4, 8)}-${randomPart.slice(8, 12)}`;
            const expiresAt = Date.now() + 15 * 60 * 1000;
            db.pendingVerificationCodes[userId] = {
                code,
                expiresAt,
                applicationId: interaction.applicationId,
                interactionToken: interaction.token,
                discordUsername: interaction.user.username,
                discordDisplayName: interaction.user.globalName || interaction.user.username
            };
            saveData();

            const verificationEmbed = new EmbedBuilder()
                .setColor(0x3B82F6)
                .setTitle(embeds.verification.title)
                .setDescription(embeds.verification.description)
                .setImage('attachment://server-address.png')
                .addFields(
                    { name: embeds.verification.serverLabel, value: '```' + embeds.verification.serverValue + '```', inline: false },
                    { name: embeds.verification.commandLabel, value: '```' + format(embeds.verification.commandTemplate, { code }) + '```', inline: false },
                    { name: embeds.verification.expirationLabel, value: `<t:${Math.floor(expiresAt / 1000)}:R>`, inline: false }
                );

            const addressImage = new AttachmentBuilder(path.join(__dirname, '../assets/server-address.png'), { name: 'server-address.png' });
            return interaction.editReply({ embeds: [verificationEmbed], files: [addressImage] });
        }

        // --- BUTTON: ENTER WAITLIST ---
        if (customId === 'btn_enter_waitlist') {
            if (!db.verifiedUsers[userId]) {
                return interaction.reply({
                    content: messages.waitlist.verifyFirst,
                    flags: MessageFlags.Ephemeral
                });
            }

            const userRegions = Object.entries(REGION_ROLES)
                .filter(([, roleId]) => interaction.member?.roles.cache.has(roleId))
                .map(([region]) => region);
            if (userRegions.length === 0) {
                return interaction.reply({ content: messages.waitlist.regionRoleRequired, flags: MessageFlags.Ephemeral });
            }
            if (userRegions.length > 1) {
                return interaction.reply({ content: messages.waitlist.multipleRegionRoles, flags: MessageFlags.Ephemeral });
            }

            // Check if user has HT1 role
            if (interaction.member && interaction.member.roles.cache.has(HT1_ROLE_ID)) {
                return interaction.reply({
                    content: messages.waitlist.ht1NoHigher,
                    flags: MessageFlags.Ephemeral
                });
            }

            const isHighTier = interaction.member && HIGH_TIER_ROLE_IDS.some(roleId => interaction.member.roles.cache.has(roleId));

            // If user has a high tier cooldown (> 24h remaining) but NO LONGER has any of the 4 high tier roles, remove the high tier cooldown
            if (db.cooldowns[userId] && !isHighTier) {
                const remaining = db.cooldowns[userId] - Date.now();
                if (remaining > 24 * 60 * 60 * 1000) {
                    delete db.cooldowns[userId];
                    saveData();
                }
            }

            const cooldownExpiry = db.cooldowns[userId];
            if (cooldownExpiry && Date.now() < cooldownExpiry) {
                const remaining = cooldownExpiry - Date.now();
                return interaction.reply({
                    content: format(messages.cooldown.active, { remaining: formatCooldownRemaining(remaining) }),
                    flags: MessageFlags.Ephemeral
                });
            }

            if (isHighTier) {
                // Check if user already has an active high tier ticket open
                const existingTicket = Object.values(db.activeTickets || {}).find(t => t.playerId === userId && t.isHighTier);
                if (existingTicket) {
                    return interaction.reply({
                        content: messages.tickets.alreadyHighOpen,
                        flags: MessageFlags.Ephemeral
                    });
                }

                // Detect user region from REGION_ROLES or waitlist / fallback
                let detectedRegion = 'EU';
                if (interaction.member) {
                    for (const [rKey, rRoleId] of Object.entries(REGION_ROLES)) {
                        if (interaction.member.roles.cache.has(rRoleId)) {
                            detectedRegion = rKey;
                            break;
                        }
                    }
                    // Also check if they have waitlist role
                    if (!detectedRegion || detectedRegion === 'EU') {
                        for (const [wKey, wRoleId] of Object.entries(WAITLIST_REGION_ROLES)) {
                            if (interaction.member.roles.cache.has(wRoleId)) {
                                detectedRegion = wKey;
                                break;
                            }
                        }
                    }
                }

                const username = interaction.user.username;
                const cleanStr = str => str.toLowerCase().replace(/[^a-z0-9_-]/g, '');
                const channelName = `${cleanStr(username)}-hightest-${detectedRegion.toLowerCase()}`;

                const permissionOverwrites = [
                    {
                        id: interaction.guild.roles.everyone.id,
                        deny: [PermissionFlagsBits.ViewChannel]
                    },
                    {
                        id: userId,
                        allow: [
                            PermissionFlagsBits.ViewChannel,
                            PermissionFlagsBits.SendMessages,
                            PermissionFlagsBits.ReadMessageHistory,
                            PermissionFlagsBits.AttachFiles
                        ]
                    }
                ];

                for (const roleId of HIGH_TIER_TICKET_ROLES) {
                    if (interaction.guild.roles.cache.has(roleId)) {
                        permissionOverwrites.push({
                            id: roleId,
                            allow: [
                                PermissionFlagsBits.ViewChannel,
                                PermissionFlagsBits.SendMessages,
                                PermissionFlagsBits.ReadMessageHistory,
                                PermissionFlagsBits.AttachFiles
                            ]
                        });
                    }
                }

                // Creating a Discord channel can take longer than Discord's 3-second
                // interaction response window. Acknowledge now, then edit the reply.
                await interaction.deferReply({ flags: MessageFlags.Ephemeral });

                try {
                    let parentCategory = null;
                    const targetParent = interaction.guild.channels.cache.get(TICKET_PARENT_ID);
                    if (targetParent && targetParent.type === ChannelType.GuildCategory) {
                        parentCategory = targetParent.id;
                    }

                    const ticketChannel = await interaction.guild.channels.create({
                        name: ticketName(channelName),
                        type: ChannelType.GuildText,
                        parent: parentCategory || undefined,
                        permissionOverwrites: permissionOverwrites
                    });

                    db.activeTickets[ticketChannel.id] = {
                        playerId: userId,
                        region: detectedRegion,
                        isHighTier: true
                    };
                    saveData();

                    // Find current tier of user
                    let currentTierName = db.userRanks[userId] || 'Unranked';
                    if (interaction.member) {
                        for (const tierObj of TIERS) {
                            if (interaction.member.roles.cache.has(tierObj.id)) {
                                currentTierName = tierObj.name;
                                break;
                            }
                        }
                    }

                    const verifiedIgn = db.verifiedUsers[userId] ? db.verifiedUsers[userId].ign : interaction.user.username;

                    await sendTicketWelcome(ticketChannel, {
                        playerId: userId,
                        playerMember: interaction.member,
                        username: verifiedIgn,
                        region: detectedRegion,
                        server: db.waitlistUsers[userId]?.preferredServer,
                        previousRank: currentTierName
                    });

                    return interaction.editReply({
                        content: format(messages.tickets.highCreated, { channelId: ticketChannel.id }),
                    });
                } catch (err) {
                    console.error('Failed to create high tier ticket channel:', err);
                    return interaction.editReply({
                        content: format(messages.tickets.highCreateError, { error: err.message })
                    });
                }
            }

            const modal = new ModalBuilder()
                .setCustomId('modal_join_waitlist')
                .setTitle(messages.modals.joinWaitlistTitle);

            const preferredServerInput = new TextInputBuilder()
                .setCustomId('input_preferred_server')
                .setLabel(messages.modals.preferredServerLabel)
                .setStyle(TextInputStyle.Short)
                .setPlaceholder(messages.modals.preferredServerPlaceholder)
                .setRequired(true)
                .setMinLength(1)
                .setMaxLength(100);

            const row = new ActionRowBuilder().addComponents(preferredServerInput);
            modal.addComponents(row);

            return interaction.showModal(modal);
        }

        // --- BUTTON: VIEW COOLDOWN ---
        if (customId === 'btn_view_cooldown') {
            const cooldownExpiry = db.cooldowns[userId];
            if (cooldownExpiry && Date.now() < cooldownExpiry) {
                const remaining = cooldownExpiry - Date.now();
                return interaction.reply({
                    content: format(messages.cooldown.active, { remaining: formatCooldownRemaining(remaining) }),
                    flags: MessageFlags.Ephemeral
                });
            }

            return interaction.reply({
                content: messages.cooldown.none,
                flags: MessageFlags.Ephemeral
            });
        }
    }

    // ==========================================
    // 2. MODAL SUBMISSIONS
    // ==========================================
    if (interaction.isModalSubmit()) {
        const customId = interaction.customId;
        const userId = interaction.user.id;

        // Modal 1: Verify Account
        if (customId === 'modal_verify_account') {
            const rawIgn = interaction.fields.getTextInputValue('input_minecraft_ign').trim();

            if (/\s/.test(rawIgn)) {
                return interaction.reply({
                    content: messages.verification.ignSpaces,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (!/^[a-zA-Z0-9_]{3,16}$/.test(rawIgn)) {
                return interaction.reply({
                    content: messages.verification.invalidIgn,
                    flags: MessageFlags.Ephemeral
                });
            }

            db.verifiedUsers[userId] = {
                ign: rawIgn,
                verifiedAt: Date.now()
            };
            db.users ||= {};
            db.users[userId] ||= { userId };
            Object.assign(db.users[userId], {
                userId,
                minecraftUsername: rawIgn,
                verified: true,
                verificationStatus: 'verified',
                verifiedAt: db.verifiedUsers[userId].verifiedAt
            });
            saveData();

            return interaction.reply({
                content: format(messages.verification.success, { ign: rawIgn }),
                flags: MessageFlags.Ephemeral
            });
        }

        // Modal 2: Join Waitlist
        if (customId === 'modal_join_waitlist') {
            const userRegions = Object.entries(REGION_ROLES)
                .filter(([, roleId]) => interaction.member?.roles.cache.has(roleId))
                .map(([region]) => region);
            if (userRegions.length === 0) {
                return interaction.reply({ content: messages.waitlist.regionRoleRequired, flags: MessageFlags.Ephemeral });
            }
            if (userRegions.length > 1) {
                return interaction.reply({ content: messages.waitlist.multipleRegionRoles, flags: MessageFlags.Ephemeral });
            }
            const rawRegion = userRegions[0];
            const preferredServer = interaction.fields.getTextInputValue('input_preferred_server').trim();

            if (!['EU', 'NA', 'AS', 'AU'].includes(rawRegion)) {
                return interaction.reply({
                    content: messages.waitlist.invalidRegion,
                    flags: MessageFlags.Ephemeral
                });
            }

            if (!preferredServer) {
                return interaction.reply({
                    content: messages.waitlist.preferredServerRequired,
                    flags: MessageFlags.Ephemeral
                });
            }

            const roleIdToAssign = WAITLIST_REGION_ROLES[rawRegion];
            if (roleIdToAssign && interaction.member) {
                try {
                    await interaction.member.roles.add(roleIdToAssign);
                } catch (e) {
                    console.error(`Failed to assign waitlist role ${roleIdToAssign}:`, e);
                }
            }

            db.waitlistUsers[userId] = {
                region: rawRegion,
                preferredServer: preferredServer,
                enteredAt: Date.now()
            };
            saveData();

            return interaction.reply({
                content: messages.waitlist.added,
                flags: MessageFlags.Ephemeral
            });
        }
    }

    // ==========================================
    // 3. CHAT INPUT COMMANDS
    // ==========================================
    if (!interaction.isChatInputCommand()) return;

    const { commandName } = interaction;
    const executorMember = interaction.member;

    // --- /close COMMAND ---
    const command = commands.find(item => item.data.name === commandName);
    if (!command) return;
    return command.execute({ ...context, interaction, commandName, executorMember });
});


};
