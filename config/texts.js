const fs = require('fs');
const path = require('path');
const YAML = require('yaml');

function loadYaml(filename) {
    const filePath = path.join(__dirname, filename);
    return YAML.parse(fs.readFileSync(filePath, 'utf8'));
}

const messages = loadYaml('messages.yml');
const embeds = loadYaml('embeds.yml');

function format(template, values = {}) {
    return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) =>
        Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match
    );
}

module.exports = { messages, embeds, format };
