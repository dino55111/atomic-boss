const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getActiveEventsWithSignupCounts } = require('../db/db');
const { resolveEventStartDateTime } = require('../reminders');

const data = new SlashCommandBuilder()
  .setName('list')
  .setDescription('查詢目前有哪些揪團');

// Ephemeral, so only the caller sees it — this just tidies it up after
// they've had time to read it, well within Discord's 15-minute interaction
// token lifetime that deleteReply() needs.
const LIST_REPLY_TTL_MS = 5 * 60 * 1000;

function buildEventLine(event, signupCount) {
  return `**${event.title}（${event.session}場）** ${event.start_time}｜${signupCount}/${event.capacity}｜開團主：<@${event.creator_id}>｜<#${event.thread_id}>`;
}

// The cleanup job doesn't remove an event (or mark it cleaned_at) until
// CLEANUP_DELAY_MS after it starts, so "cleaned_at IS NULL" alone still
// includes events that have already started — those read as already-over
// to anyone looking for groups that are still forming, so they're filtered
// out here by start_time instead.
async function execute(interaction, db, now = new Date()) {
  const events = getActiveEventsWithSignupCounts(db, interaction.guildId)
    .filter((event) => resolveEventStartDateTime(event).getTime() > now.getTime());

  if (events.length === 0) {
    await interaction.reply({ content: '目前沒有進行中的揪團', ephemeral: true });
  } else {
    const description = events
      .map((event) => buildEventLine(event, event.signup_count))
      .join('\n');

    await interaction.reply({ embeds: [new EmbedBuilder().setDescription(description)], ephemeral: true });
  }

  // unref() so this pending timer never keeps the process (or a test
  // runner) alive on its own.
  setTimeout(() => {
    interaction.deleteReply().catch(() => {});
  }, LIST_REPLY_TTL_MS).unref();
}

module.exports = { data, execute, buildEventLine, LIST_REPLY_TTL_MS };
