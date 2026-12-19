const fs = require('fs');
const VERIFICATION_RESET_VERSION = 1;

function emptyUser(userId) {
    return {
        userId: String(userId),
        discordUsername: null,
        discordDisplayName: null,
        minecraftUsername: null,
        verified: false,
        verificationStatus: 'unverified',
        verifiedAt: null,
        ipAddress: null,
        lastTest: null,
        previousTier: null,
        previousTierShort: null,
        currentTier: null,
        currentTierShort: null,
        region: null,
        lastUsedServer: null
    };
}

function toShortTier(tier) {
    if (!tier) return null;
    const match = String(tier).match(/^(High|Low) Tier ([1-5])$/i) || String(tier).match(/^([HL])T([1-5])$/i);
    if (!match) return null;
    const prefix = match[1].length === 1 ? match[1].toUpperCase() : (match[1].toLowerCase() === 'high' ? 'H' : 'L');
    return `${prefix}T${match[2]}`;
}

function loadDatabase(filePath) {
    let stored = {};
    if (fs.existsSync(filePath)) {
        try {
            stored = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch (error) {
            console.error('Failed to parse data.json, starting with empty data:', error);
        }
    }

    const db = {
        users: {},
        verifiedUsers: stored.verifiedUsers || {},
        waitlistUsers: stored.waitlistUsers || {},
        cooldowns: stored.cooldowns || {},
        userRanks: stored.userRanks || {},
        activeTickets: stored.activeTickets || {},
        waitlistPanelMessageId: stored.waitlistPanelMessageId || null,
        supportPanelMessageId: stored.supportPanelMessageId || null,
        supportTickets: stored.supportTickets || {},
        supportCategoryIds: stored.supportCategoryIds || {},
        signupsMessageId: stored.signupsMessageId || null,
        queueMessages: stored.queueMessages || {},
        pendingVerificationCodes: stored.pendingVerificationCodes || {},
        recentTests: Array.isArray(stored.recentTests) ? stored.recentTests.slice(0, 10) : [],
        verificationResetVersion: Number(stored.verificationResetVersion || 0)
    };

    // Keep already-migrated user records and fill any fields added to the API schema later.
    for (const [userId, savedUser] of Object.entries(stored.users || {})) {
        db.users[userId] = { ...emptyUser(userId), ...savedUser, userId: String(userId) };
    }

    // One-time reset requested for the new in-game code verification flow.
    if (db.verificationResetVersion < VERIFICATION_RESET_VERSION) {
        for (const user of Object.values(db.users)) {
            user.minecraftUsername = null;
            user.verified = false;
            user.verificationStatus = 'unverified';
            user.verifiedAt = null;
            user.ipAddress = null;
        }
        db.verifiedUsers = {};
        db.verificationResetVersion = VERIFICATION_RESET_VERSION;
    }

    // Migrate records from the old parallel maps into the API-friendly user object.
    const userIds = new Set([
        ...Object.keys(db.users),
        ...Object.keys(db.verifiedUsers),
        ...Object.keys(db.waitlistUsers),
        ...Object.keys(db.userRanks)
    ]);
    for (const userId of userIds) {
        const user = db.users[userId] || (db.users[userId] = emptyUser(userId));
        const verified = db.verifiedUsers[userId];
        const waitlist = db.waitlistUsers[userId];
        if (verified?.ign) user.minecraftUsername = verified.ign;
        if (verified?.ign) {
            user.verified = true;
            user.verificationStatus = 'verified';
            user.verifiedAt = verified.verifiedAt || user.verifiedAt || null;
        }
        if (db.userRanks[userId]) user.currentTier = db.userRanks[userId];
        if (waitlist) {
            user.region = waitlist.region || user.region;
            user.lastUsedServer = waitlist.preferredServer || user.lastUsedServer;
        }
    }

    // Recreate the old internal lookup maps from canonical records for existing bot logic.
    for (const [userId, user] of Object.entries(db.users)) {
        if (user.minecraftUsername) {
            db.verifiedUsers[userId] = {
                ...(db.verifiedUsers[userId] || {}),
                ign: user.minecraftUsername,
                verifiedAt: user.verifiedAt || db.verifiedUsers[userId]?.verifiedAt || null,
                ipAddress: user.ipAddress || db.verifiedUsers[userId]?.ipAddress || null,
                discordUsername: user.discordUsername || db.verifiedUsers[userId]?.discordUsername || null,
                discordDisplayName: user.discordDisplayName || db.verifiedUsers[userId]?.discordDisplayName || null
            };
        }
        if (user.currentTier) db.userRanks[userId] = user.currentTier;
    }

    for (const user of Object.values(db.users)) {
        user.currentTierShort = toShortTier(user.currentTier);
        user.previousTierShort = toShortTier(user.previousTier);
    }

    return db;
}

function saveDatabase(filePath, db) {
    const userIds = new Set([
        ...Object.keys(db.users || {}),
        ...Object.keys(db.verifiedUsers || {}),
        ...Object.keys(db.waitlistUsers || {}),
        ...Object.keys(db.userRanks || {})
    ]);

    const users = {};
    for (const userId of userIds) {
        const user = { ...emptyUser(userId), ...(db.users[userId] || {}), userId: String(userId) };
        const verified = db.verifiedUsers[userId];
        const waitlist = db.waitlistUsers[userId];
        user.minecraftUsername = verified?.ign || null;
        user.verified = Boolean(verified?.ign);
        user.verificationStatus = verified?.ign ? 'verified' : 'unverified';
        user.verifiedAt = verified?.verifiedAt || null;
        user.ipAddress = verified?.ipAddress || null;
        user.discordUsername = verified?.discordUsername || user.discordUsername || null;
        if (db.userRanks[userId]) user.currentTier = db.userRanks[userId];
        if (waitlist) {
            user.region = waitlist.region || user.region;
            user.lastUsedServer = waitlist.preferredServer || user.lastUsedServer;
        }
        user.currentTierShort = toShortTier(user.currentTier);
        user.previousTierShort = toShortTier(user.previousTier);
        users[userId] = user;
    }

    const data = {
        users,
        cooldowns: db.cooldowns || {},
        waitlistUsers: db.waitlistUsers || {},
        activeTickets: db.activeTickets || {},
        waitlistPanelMessageId: db.waitlistPanelMessageId || null,
        supportPanelMessageId: db.supportPanelMessageId || null,
        supportTickets: db.supportTickets || {},
        supportCategoryIds: db.supportCategoryIds || {},
        signupsMessageId: db.signupsMessageId || null,
        queueMessages: db.queueMessages || {},
        pendingVerificationCodes: db.pendingVerificationCodes || {},
        recentTests: Array.isArray(db.recentTests) ? db.recentTests.slice(0, 10) : [],
        verificationResetVersion: db.verificationResetVersion || VERIFICATION_RESET_VERSION
    };
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

module.exports = { loadDatabase, saveDatabase };
