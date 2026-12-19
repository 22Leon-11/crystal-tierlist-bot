const { ChannelType } = require('discord.js');

const CATEGORY_NAMES = {
    general: 'General Support Tickets',
    report: 'Report Player Tickets',
    change: 'Change User Tickets',
    partnership: 'Partnership Tickets'
};
const pendingCategories = new Map();
const CATEGORY_ALIASES = {
    general: ['general support tickets', 'general support'],
    report: ['report player tickets', 'report player'],
    change: ['change user tickets', 'change user'],
    partnership: ['partnership tickets', 'partnership']
};
const normalizeName = name => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function ensureSupportCategory(guild, key, configuredIds, db, saveData) {
    if (!Object.hasOwn(CATEGORY_NAMES, key)) throw new Error('Unknown support category');
    const lockKey = `${guild.id}:${key}`;
    if (pendingCategories.has(lockKey)) return pendingCategories.get(lockKey);

    const operation = (async () => {
        const channels = await guild.channels.fetch();
        const storedId = db.supportCategoryIds[key];
        const existing = [configuredIds[key], storedId]
            .filter(Boolean)
            .map(id => channels.get(id))
            .find(channel => channel?.type === ChannelType.GuildCategory)
            || channels.find(channel => channel?.type === ChannelType.GuildCategory &&
                CATEGORY_ALIASES[key].includes(normalizeName(channel.name)));
        const category = existing || await guild.channels.create({
            name: CATEGORY_NAMES[key],
            type: ChannelType.GuildCategory
        });
        if (db.supportCategoryIds[key] !== category.id) {
            db.supportCategoryIds[key] = category.id;
            saveData();
        }
        return category;
    })();
    pendingCategories.set(lockKey, operation);
    try {
        return await operation;
    } finally {
        pendingCategories.delete(lockKey);
    }
}

module.exports = { CATEGORY_NAMES, ensureSupportCategory };
