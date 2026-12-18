function ticketName(name, closed = false) {
    const base = String(name).replace(/^[🟢🔴]+[-\s]*/u, '');
    return `${closed ? '🔴' : '🟢'}-${base}`.slice(0, 100);
}

module.exports = { ticketName };
