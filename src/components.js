const { ActionRowBuilder } = require('discord.js');

function chunkIntoActionRows(components, perRow) {
  const rows = [];
  for (let i = 0; i < components.length; i += perRow) {
    rows.push(new ActionRowBuilder().addComponents(components.slice(i, i + perRow)));
  }
  return rows;
}

module.exports = { chunkIntoActionRows };
