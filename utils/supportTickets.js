const { ChannelType, EmbedBuilder } = require('discord.js');

const INACTIVITY_MS = 24 * 60 * 60 * 1000;

function closeSupportTicket(channel, record, saveData, reason) {
    record.closed = true;
    record.closedAt = Date.now();
    saveData();
    return Promise.allSettled([
        channel.send({ embeds: [new EmbedBuilder().setColor(0xED4245).setTitle('Support Ticket Closed').setDescription(reason)] }),
        channel.setName(`🔴-closed-${channel.name.replace(/^[🟡🔴]+[-\s]*/u, '')}`.slice(0, 100))
    ]);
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

async function createSupportTicket(interaction, categoryKey, categoryId, db, saveData) {
    if (!categoryId) return null;
    const existing = Object.entries(db.supportTickets).find(([, ticket]) =>
        ticket.ownerId === interaction.user.id && ticket.category === categoryKey && !ticket.closed
    );
    if (existing) return { channelId: existing[0] };
    const parent = await interaction.guild.channels.fetch(categoryId).catch(() => null);
    if (parent?.type !== ChannelType.GuildCategory) return null;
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
    return { channelId: channel.id };
}

module.exports = { closeSupportTicket, startSupportActivity, createSupportTicket, INACTIVITY_MS };
