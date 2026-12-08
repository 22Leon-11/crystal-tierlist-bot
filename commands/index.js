const fs = require('fs');
const path = require('path');

const commands = fs.readdirSync(__dirname)
    .filter(file => file.endsWith('.js') && file !== 'index.js')
    .map(file => require(path.join(__dirname, file)));

module.exports = { commands };
