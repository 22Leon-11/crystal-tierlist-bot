const { messages, embeds, format } = require('../config/texts');
const { SlashCommandBuilder } = require('discord.js');

const removeTesterCommand = new SlashCommandBuilder()
    .setName('removetester')
    .setDescription(messages.commands.removetester.description)
    .addUserOption(option =>
        option
            .setName('username')
            .setDescription(messages.commands.removetester.username)
            .setRequired(true)
    )
    .addStringOption(option =>
        option
            .setName('role')
            .setDescription(messages.commands.removetester.role)
            .setRequired(true)
            .addChoices(
                { name: messages.choices.roles.verified, value: 'verified' },
                { name: messages.choices.roles.senior, value: 'senior' },
                { name: messages.choices.roles.super, value: 'super' }
            )
    );

module.exports = removeTesterCommand;

module.exports = { data: removeTesterCommand, execute: context => require('./addtester').execute(context), toJSON: () => removeTesterCommand.toJSON() };
