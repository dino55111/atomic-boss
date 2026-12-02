const { getEventsPendingCleanup, markEventCleaned } = require('./db/db');
const { resolveEventStartDateTime } = require('./reminders');
const { ignoreIfAlreadyGone } = require('./discord-errors');

// "結束" has no explicit tracking of its own — an event is considered over
// CLEANUP_DELAY_MS after its start_time, same as the reminder's lead time is
// measured from start_time.
const CLEANUP_DELAY_MS = 2 * 60 * 60 * 1000;
const CLEANUP_POLL_INTERVAL_MS = 60 * 1000;

const deleteIfPresent = ignoreIfAlreadyGone;

async function cleanupEvent(client, db, event, now) {
  try {
    const startAt = resolveEventStartDateTime(event);
    const msSinceStart = now.getTime() - startAt.getTime();

    if (msSinceStart < CLEANUP_DELAY_MS) {
      return;
    }

    await Promise.all([
      deleteIfPresent(async () => {
        const channel = await client.channels.fetch(event.channel_id);
        const message = await channel.messages.fetch(event.message_id);
        await message.delete();
      }),
      event.thread_id
        ? deleteIfPresent(async () => {
            const thread = await client.channels.fetch(event.thread_id);
            await thread.delete();
          })
        : Promise.resolve(),
    ]);

    markEventCleaned(db, event.id, now.toISOString());
  } catch (error) {
    console.error(`Failed to clean up event ${event.id}:`, error);
  }
}

async function checkAndCleanupEvents(client, db, now = new Date()) {
  const pendingEvents = getEventsPendingCleanup(db);
  await Promise.all(pendingEvents.map((event) => cleanupEvent(client, db, event, now)));
}

module.exports = { checkAndCleanupEvents, deleteIfPresent, CLEANUP_DELAY_MS, CLEANUP_POLL_INTERVAL_MS };
