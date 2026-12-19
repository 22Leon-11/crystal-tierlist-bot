const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder } = require('discord.js');
const { ensureSupportCategory } = require('./supportCategories');
const { embeds, format } = require('../config/texts');

const INACTIVITY_MS = 24 * 60 * 60 * 1000;

function closeSupportTicket(channel, record, saveData, reason) {
    record.closed = true;
    record.closedAt = Date.now();
    saveData();
    return Promise.allSettled([
        channel.send({ embeds: [new EmbedBuilder().setColor(0xED4245).setTitle('Support Ticket Closed').setDescription(reason)] }),
        channel.setName(`🔴-closed-${channel.name.replace(/^[🟡🔴]+[-\s]*/u, '')}`.slice(0, 100)),
        record.welcomeMessageId
            ? channel.messages.fetch(record.welcomeMessageId).then(message => message.edit({ components: [] }))
            : Promise.resolve()
    ]);
}

function renderSupportWelcome(category, userId) {
    const text = embeds.supportTicket;
    const values = { category: embeds.supportPanel.categories[category], userId };
    const embed = new EmbedBuilder().setColor(0xFEE75C)
        .setTitle(format(text.welcomeTitle, values))
        .setDescription(format(text.welcomeDescription, values));
    const styles = { exempt: ButtonStyle.Secondary, close: ButtonStyle.Danger, lower: ButtonStyle.Primary, elevate: ButtonStyle.Primary };
    const row = new ActionRowBuilder().addComponents(Object.entries(styles).map(([action, style]) =>
        new ButtonBuilder().setCustomId(`support_ticket_action_${action}`).setLabel(text.buttons[action]).setStyle(style)
    ));
    return { embeds: [embed], components: [row] };
}

function startSupportActivity({ client, config, db, saveData }) {
    const guildId = config.GUILD_ID;
    client.on('messageCreate', message => {
        if (message.guildId !== guildId || message.author.bot) return;
        const record = db.supportTickets[message.channelId];
        if (!record || record.closed) return;
        record.lastActivity = message.createdTimestamp;
        saveData();
    });
    let checking = false;
    const timer = setInterval(async () => {
        if (checking) return;
        checking = true;
        try {
            for (const [channelId, record] of Object.entries(db.supportTickets)) {
                if (record.closed || record.exempt || Date.now() - record.lastActivity < INACTIVITY_MS) continue;
                const channel = await client.channels.fetch(channelId).catch(() => null);
                if (channel?.guildId === guildId && !record.exempt && !record.closed && Date.now() - record.lastActivity >= INACTIVITY_MS) {
                    await closeSupportTicket(channel, record, saveData, 'Closed after 24 hours of inactivity.');
                }
            }
        } finally {
            checking = false;
        }
    }, 60_000);
    timer.unref();
}

async function createSupportTicket(interaction, categoryKey, configuredIds, db, saveData) {
    const existing = Object.entries(db.supportTickets).find(([, ticket]) =>
        ticket.ownerId === interaction.user.id && ticket.category === categoryKey && !ticket.closed
    );
    if (existing) return { channelId: existing[0] };
    const parent = await ensureSupportCategory(interaction.guild, categoryKey, configuredIds, db, saveData);
    const username = interaction.user.username.toLowerCase().replace(/[^a-z0-9_-]/g, '');
    const channel = await interaction.guild.channels.create({
        name: `🟡-${categoryKey}-${username || interaction.user.id}`.slice(0, 100),
        type: ChannelType.GuildText,
        parent: parent.id
    });
    db.supportTickets[channel.id] = {
        ownerId: interaction.user.id, category: categoryKey,
        lastActivity: Date.now(), exempt: false, closed: false
    };
    saveData();
    try {
        const welcome = await channel.send(renderSupportWelcome(categoryKey, interaction.user.id));
        db.supportTickets[channel.id].welcomeMessageId = welcome.id;
        saveData();
    } catch (error) {
        console.error('Could not send support welcome:', error.message);
    }
    return { channelId: channel.id };
}

module.exports = { closeSupportTicket, startSupportActivity, createSupportTicket, INACTIVITY_MS };
