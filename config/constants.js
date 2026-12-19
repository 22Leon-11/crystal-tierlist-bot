function loadConstants(env) {
    function required(name) {
        const value = env[name];
        if (!value) throw new Error(`Missing required environment variable: ${name}`);
        return value;
    }
    function list(prefix, isRequired = true) {
        const values = Object.entries(env)
            .filter(([name, value]) => new RegExp(`^${prefix}_\\d+$`).test(name) && value?.trim())
            .sort(([a], [b]) => Number(a.match(/(\d+)$/)[1]) - Number(b.match(/(\d+)$/)[1]))
            .map(([, value]) => value.trim());
        if (!values.length && isRequired) throw new Error(`Missing required environment variables: ${prefix}_1, ${prefix}_2, ...`);
        return values;
    }
    const optional = name => env[name]?.trim() || null;
    const tiers = [
        { name: 'High Tier 1', value: 'ht1', id: required('HT1_ROLE_ID') },
        { name: 'Low Tier 1', value: 'lt1', id: required('LT1_ROLE_ID') },
        { name: 'High Tier 2', value: 'ht2', id: required('HT2_ROLE_ID') },
        { name: 'Low Tier 2', value: 'lt2', id: required('LT2_ROLE_ID') },
        { name: 'High Tier 3', value: 'ht3', id: required('HT3_ROLE_ID') },
        { name: 'Low Tier 3', value: 'lt3', id: required('LT3_ROLE_ID') },
        { name: 'High Tier 4', value: 'ht4', id: required('HT4_ROLE_ID') },
        { name: 'Low Tier 4', value: 'lt4', id: required('LT4_ROLE_ID') },
        { name: 'High Tier 5', value: 'ht5', id: required('HT5_ROLE_ID') },
        { name: 'Low Tier 5', value: 'lt5', id: required('LT5_ROLE_ID') }
    ];
    const extraStaffRoleIds = list('EXTRA_STAFF_ROLE_ID', false);
    const staffOnlyRoles = [
        { name: 'staff', id: required('STAFF_ROLE_ID') },
        { name: 'srstaff', id: required('SRSTAFF_ROLE_ID') },
        { name: 'mod', id: required('MOD_ROLE_ID') },
        { name: 'srmod', id: required('SRMOD_ROLE_ID') },
        { name: 'regulator', id: required('REGULATOR_ROLE_ID') },
        { name: 'overseer', id: required('OVERSEER_ROLE_ID') },
        { name: 'admin', id: required('ADMIN_ROLE_ID') }
    ];
    const roles = {
        verified: { id: required('VERIFIED_ROLE_ID'), name: 'Verified Tester' },
        senior: { id: required('SENIOR_ROLE_ID'), name: 'Senior Tester' },
        super: { id: required('SUPER_ROLE_ID'), name: 'Super Tester' }
    };
    const extraStaffInReverseOrder = [...extraStaffRoleIds].reverse();
    const waitlistRegionRoles = {
        EU: required('WAITLIST_ROLE_EU'),
        NA: required('WAITLIST_ROLE_NA'),
        AS: required('WAITLIST_ROLE_AS'),
        AU: required('WAITLIST_ROLE_AU')
    };

    return {
        GUILD_ID: required('GUILD_ID'),
        WAITLIST_PANEL_CHANNEL_ID: required('WAITLIST_PANEL_CHANNEL_ID'),
        RESULTS_CHANNEL_ID: required('RESULTS_CHANNEL_ID'),
        TICKET_PARENT_ID: required('TICKET_PARENT_ID'),
        STAFF_ROLE_IDS: [...extraStaffRoleIds, staffOnlyRoles[6].id],
        START_BASE_ROLES: [roles.verified.id, roles.senior.id, roles.super.id, staffOnlyRoles[6].id, ...extraStaffInReverseOrder],
        TICKET_STAFF_ROLES: [roles.verified.id, roles.senior.id, roles.super.id, ...staffOnlyRoles.map(role => role.id), ...extraStaffInReverseOrder],
        CLOSE_ALLOWED_ROLES: [roles.super.id, ...staffOnlyRoles.map(role => role.id), ...extraStaffInReverseOrder],
        IGN_CHANGE_ROLE_ID: required('IGN_CHANGE_ROLE_ID'),
        IGN_RESET_ROLE_ID: required('IGN_RESET_ROLE_ID'),
        CD_RESET_ROLE_ID: required('CD_RESET_ROLE_ID'),
        HIGH_CD_RESET_ROLE_ID: required('HIGH_CD_RESET_ROLE_ID'),
        HT1_ROLE_ID: required('HT1_ROLE_ID'),
        REGION_ROLES: { EU: required('REGION_ROLE_EU'), NA: required('REGION_ROLE_NA'), AS: required('REGION_ROLE_AS'), AU: required('REGION_ROLE_AU') },
        WAITLIST_REGION_ROLES: waitlistRegionRoles,
        ALL_WAITLIST_ROLES: Object.values(waitlistRegionRoles),
        HIGH_TIER_ROLE_IDS: ['ht3', 'lt2', 'ht2', 'lt1'].map(value => tiers.find(tier => tier.value === value).id),
        HIGH_TIER_TICKET_ROLES: [...staffOnlyRoles.slice(1).map(role => role.id), ...extraStaffInReverseOrder],
        TIERS: tiers,
        ALL_TIER_ROLE_IDS: tiers.map(tier => tier.id),
        REGION_CHANNELS: { EU: required('REGION_CHANNEL_EU'), NA: required('REGION_CHANNEL_NA'), AS: required('REGION_CHANNEL_AS'), AU: required('REGION_CHANNEL_AU') },
        ROLES: roles,
        LEAVE_COMMAND_ID: optional('LEAVE_COMMAND_ID'),
        SIGNUPS_CHANNEL_ID: optional('SIGNUPS_CHANNEL_ID'),
        SUPPORT_CHANNEL_ID: optional('SUPPORT_CHANNEL_ID'),
        SUPPORT_PANEL_CHANNEL_ID: optional('SUPPORT_PANEL_CHANNEL_ID'),
        SUPPORT_CATEGORIES: {
            general: optional('SUPPORT_GENERAL_CATEGORY_ID'),
            report: optional('SUPPORT_REPORT_CATEGORY_ID'),
            change: optional('SUPPORT_CHANGE_CATEGORY_ID'),
            partnership: optional('SUPPORT_PARTNERSHIP_CATEGORY_ID')
        },
        SIGNUP_BLACKLIST_ROLE_ID: optional('SIGNUP_BLACKLIST_ROLE_ID'),
        OVERSEER_ROLE_ID: optional('OVERSEER_ROLE_ID'),
        // Can be overridden per .env.<profile> when Crystal and Mace use different guild roles.
        TIERTEST_ACCESS_ROLE_ID: optional('TIERTEST_ACCESS_ROLE_ID') || '1536445654417801226',
        STAFF_ONLY_ROLES: staffOnlyRoles
    };
}

module.exports = { loadConstants };
