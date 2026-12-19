const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { loadConstants } = require('./config/constants');

const baseEnvPath = path.join(__dirname, '.env');
const baseEnv = fs.existsSync(baseEnvPath) ? dotenv.parse(fs.readFileSync(baseEnvPath)) : {};
dotenv.populate(process.env, baseEnv, { override: false });

const profileFiles = fs.readdirSync(__dirname)
    .filter(file => /^\.env\.[a-z0-9_-]+$/i.test(file))
    .sort((a, b) => a.localeCompare(b));
if (!profileFiles.length) throw new Error('Create at least one profile file, for example .env.crystal.');

const profiles = profileFiles.flatMap(file => {
    const name = file.slice('.env.'.length);
    const profileEnv = dotenv.parse(fs.readFileSync(path.join(__dirname, file)));
    const env = { ...baseEnv, ...profileEnv };
    try {
        const config = loadConstants(env);
        return [{ name, gameMode: env.GAME_MODE || name, env, config }];
    } catch (error) {
        console.error(`[CONFIG] Skipping .env.${name}: ${error.message}`);
        return [];
    }
});
if (!profiles.length) throw new Error('No complete .env.<profile> configurations were found.');

const guildIds = profiles.map(profile => profile.config.GUILD_ID);
if (new Set(guildIds).size !== guildIds.length) {
    throw new Error('Each profile must have a unique GUILD_ID.');
}
if (!baseEnv.DISCORD_TOKEN) throw new Error('Missing DISCORD_TOKEN in the shared .env file.');

const { commands } = require('./commands');
const { messages, embeds, format } = require('./config/texts');
const { loadDatabase, saveDatabase } = require('./storage/database');
const { createVerificationApi } = require('./verification/api');
const {
    Client,
    GatewayIntentBits,
    Routes,
    REST,
    EmbedBuilder,
    AttachmentBuilder,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ModalBuilder,
    TextInputBuilder,
    TextInputStyle,
    ChannelType,
    PermissionFlagsBits
} = require('discord.js');

const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages]
});
const activeProfiles = profiles.map(profile => createProfileRuntime(profile));
let verificationApi;

process.on('unhandledRejection', (reason, promise) => {
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});
process.on('uncaughtException', error => console.error('Uncaught Exception thrown:', error));

function createProfileRuntime(profile) {
    const { name, gameMode, config } = profile;
    const dataFile = path.join(__dirname, name === 'crystal' ? 'data.json' : `data.${name}.json`);
    const db = loadDatabase(dataFile);
    db.queueMessages ||= {};
    const saveData = () => {
        try {
            saveDatabase(dataFile, db);
        } catch (error) {
            console.error(`[${name}] Failed to save ${path.basename(dataFile)}:`, error);
        }
    };
    saveData();

    const queues = Object.fromEntries(['EU', 'NA', 'AS', 'AU'].map(region => [region, {
        messageId: db.queueMessages[region]?.messageId || null,
        channelId: config.REGION_CHANNELS[region],
        testers: [],
        queue: []
    }]));
    const getFormattedTimestamp = () => `<t:${Math.floor(Date.now() / 1000)}:f>`;
    const formatCooldownRemaining = ms => {
        const totalMinutes = Math.ceil(ms / (1000 * 60));
        return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
    };
    const renderers = require('./config/embeds')({
        queues,
        LEAVE_COMMAND_ID: config.LEAVE_COMMAND_ID,
        getFormattedTimestamp
    });
    const replyMissingPermissions = interaction => interaction.reply({
        content: messages.permissions.missing,
        ephemeral: true
    });

    const context = {
        client, queues, db, saveData, messages, embeds, format,
        ...renderers,
        getFormattedTimestamp,
        formatCooldownRemaining,
        replyMissingPermissions,
        ...config,
        PROFILE_NAME: name,
        GAME_MODE: gameMode,
        EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ButtonBuilder,
        ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle,
        ChannelType, PermissionFlagsBits
    };
    require('./handlers/interactions')(context);
    require('./utils/supportTickets').startSupportActivity({ client, config, db, saveData });
    return { ...profile, db, dataFile, saveData, queues, context, renderers };
}

async function registerCommands(profile) {
    const rest = new REST({ version: '10' }).setToken(baseEnv.DISCORD_TOKEN);
    try {
        await rest.put(
            Routes.applicationGuildCommands(client.user.id, profile.config.GUILD_ID),
            { body: commands.map(command => command.toJSON()) }
        );
        console.log(`[${profile.name}] Registered ${commands.length} commands for guild ${profile.config.GUILD_ID}.`);
    } catch (error) {
        console.error(`[${profile.name}] Failed to register commands:`, error);
    }
}

async function initWaitlistPanel(profile) {
    const { name, config, db, saveData, renderers } = profile;
    try {
        const channel = await client.channels.fetch(config.WAITLIST_PANEL_CHANNEL_ID).catch(() => null);
        if (!channel?.messages) {
            console.error(`[${name}] Waitlist panel channel ${config.WAITLIST_PANEL_CHANNEL_ID} was not found.`);
            return;
        }
        const existing = db.waitlistPanelMessageId
            ? await channel.messages.fetch(db.waitlistPanelMessageId).catch(() => null)
            : null;
        if (existing) {
            await existing.edit(renderers.renderWaitlistPanel());
        } else {
            const sent = await channel.send(renderers.renderWaitlistPanel());
            db.waitlistPanelMessageId = sent.id;
            saveData();
        }
    } catch (error) {
        console.error(`[${name}] Failed to initialize waitlist panel:`, error);
    }
}

async function initSupportPanel(profile) {
    const { name, config, db, saveData } = profile;
    const panelChannelId = config.SUPPORT_PANEL_CHANNEL_ID || config.SUPPORT_CHANNEL_ID || config.WAITLIST_PANEL_CHANNEL_ID;
    if (!panelChannelId) return;
    try {
        const channel = await client.channels.fetch(panelChannelId);
        if (!channel?.messages || channel.guildId !== config.GUILD_ID) {
            console.error(`[${name}] Support panel channel was not found in this server.`);
            return;
        }
        const { renderSupportPanel } = require('./utils/supportPanel');
        const panel = renderSupportPanel(embeds.supportPanel);
        const existing = db.supportPanelMessageId
            ? await channel.messages.fetch(db.supportPanelMessageId).catch(() => null)
            : null;
        const message = existing ? await existing.edit(panel) : await channel.send(panel);
        db.supportPanelMessageId = message.id;
        saveData();
    } catch (error) {
        console.error(`[${name}] Failed to initialize support panel:`, error.message);
    }
}

async function initSupportCategories(profile) {
    const { CATEGORY_NAMES, ensureSupportCategory } = require('./utils/supportCategories');
    const guild = await client.guilds.fetch(profile.config.GUILD_ID).catch(() => null);
    if (!guild) return;
    for (const key of Object.keys(CATEGORY_NAMES)) {
        await ensureSupportCategory(guild, key, profile.config.SUPPORT_CATEGORIES, profile.db, profile.saveData)
            .catch(error => console.error(`[${profile.name}] Could not initialize ${key} support category:`, error.message));
    }
}

async function recoverQueuePanels(profile) {
    const { name, config, db, saveData, queues, renderers } = profile;
    const guild = await client.guilds.fetch(config.GUILD_ID).catch(() => null);
    if (!guild) {
        console.error(`[${name}] Could not load guild ${config.GUILD_ID} while recovering queue panels.`);
        return;
    }
    const queueTitles = new Set([embeds.queue.title, embeds.closed.title]);
    for (const [region, regionData] of Object.entries(queues)) {
        const channel = await guild.channels.fetch(regionData.channelId).catch(() => null);
        if (!channel?.messages) {
            console.error(`[${name}] Queue channel for ${region} was not found.`);
            continue;
        }
        let panel = regionData.messageId
            ? await channel.messages.fetch(regionData.messageId).catch(() => null)
            : null;
        const recent = await channel.messages.fetch({ limit: 100 }).catch(() => null);
        const isQueuePanel = message => message.author.id === client.user.id && (
            message.components.some(row => row.components.some(component => component.customId === `join_queue_${region}`))
            || message.embeds.some(embed => queueTitles.has(embed.title))
        );
        if (recent) {
            const panels = [...recent.values()].filter(isQueuePanel);
            if (!panel) panel = panels[0] || null;
            for (const stalePanel of panels) {
                if (stalePanel.id !== panel?.id) await stalePanel.delete().catch(() => {});
            }
            for (const message of recent.values()) {
                if (message.author.id === client.user.id && message.content.trim() === '@here' && message.embeds.length === 0) {
                    await message.delete().catch(() => {});
                }
            }
        }
        regionData.testers = [];
        regionData.queue = [];
        regionData.messageId = panel?.id || null;
        if (panel) {
            await panel.edit({
                content: '',
                embeds: [renderers.renderClosedEmbed(guild)],
                components: [],
                allowedMentions: { parse: [] }
            }).catch(error => console.error(`[${name}] Could not close the ${region} queue panel:`, error));
        }
        db.queueMessages[region] = { messageId: regionData.messageId };
    }
    saveData();
}

client.once('ready', async () => {
    console.log(`[BOT] Logged in as ${client.user.tag}; serving ${activeProfiles.length} tierlist(s).`);
    for (const profile of activeProfiles) {
        console.log(`[${profile.name}] Guild ${profile.config.GUILD_ID}; game mode ${profile.gameMode}.`);
        await registerCommands(profile);
        await recoverQueuePanels(profile);
        await initWaitlistPanel(profile);
        await initSupportCategories(profile);
        await initSupportPanel(profile);
    }

    verificationApi = createVerificationApi({
        client,
        profiles: activeProfiles,
        token: baseEnv.VERIFY_API_TOKEN,
        port: baseEnv.VERIFY_API_PORT
    });
});

process.once('SIGINT', () => verificationApi?.close());
process.once('SIGTERM', () => verificationApi?.close());
client.login(baseEnv.DISCORD_TOKEN);
