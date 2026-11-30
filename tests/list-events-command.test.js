const { initDb, createEvent, updateEventThreadId, addSignup, markEventCleaned } = require('../src/db/db');
const { data, execute, LIST_REPLY_TTL_MS } = require('../src/commands/list-events');

function makeEvent(db, overrides = {}) {
  return createEvent(db, {
    guildId: 'guild-1',
    channelId: 'channel-1',
    messageId: 'message-1',
    title: '週三夜間團',
    capacity: 6,
    session: 1,
    startTime: '7/12 20:00',
    creatorId: 'creator-1',
    ...overrides,
  });
}

// Before every event's default '7/12 20:00' startTime, so tests that aren't
// specifically about the start-time filter keep seeing their events as
// upcoming regardless of the real wall-clock date the suite runs on.
const BEFORE_EVENT_START = new Date('2026-07-12T19:00:00+08:00');

describe('list-events command', () => {
  test('command name is list', () => {
    expect(data.name).toBe('list');
  });

  test('replies ephemeral with a placeholder when there are no active events', async () => {
    const db = initDb(':memory:');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}) };

    await execute(interaction, db);

    expect(interaction.reply).toHaveBeenCalledWith({ content: '目前沒有進行中的揪團', ephemeral: true });
  });

  test('lists an active event with title, session, time, headcount, creator and a thread link', async () => {
    const db = initDb(':memory:');
    const event = makeEvent(db);
    updateEventThreadId(db, event.id, 'thread-1');
    addSignup(db, event, { userId: 'user-1', displayName: 'Alice', className: '戰士', level: '70', gameId: 'a#1' });
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}) };

    await execute(interaction, db, BEFORE_EVENT_START);

    const payload = interaction.reply.mock.calls[0][0];
    expect(payload.ephemeral).toBe(true);
    const description = payload.embeds[0].data.description;
    expect(description).toContain('週三夜間團（1場）');
    expect(description).toContain('7/12 20:00');
    expect(description).toContain('1/6');
    expect(description).toContain('開團主：<@creator-1>');
    expect(description).toContain('<#thread-1>');
  });

  test('lists multiple active events in creation order', async () => {
    const db = initDb(':memory:');
    const first = makeEvent(db, { title: '普拉', messageId: 'message-1' });
    const second = makeEvent(db, { title: '龍王', messageId: 'message-2' });
    updateEventThreadId(db, first.id, 'thread-1');
    updateEventThreadId(db, second.id, 'thread-2');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}) };

    await execute(interaction, db, BEFORE_EVENT_START);

    const description = interaction.reply.mock.calls[0][0].embeds[0].data.description;
    const lines = description.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('普拉');
    expect(lines[1]).toContain('龍王');
  });

  test('excludes events that have already been cleaned up', async () => {
    const db = initDb(':memory:');
    const cleanedEvent = makeEvent(db, { messageId: 'message-1' });
    updateEventThreadId(db, cleanedEvent.id, 'thread-1');
    markEventCleaned(db, cleanedEvent.id, '2026-07-12T22:00:00.000Z');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}) };

    await execute(interaction, db);

    expect(interaction.reply).toHaveBeenCalledWith({ content: '目前沒有進行中的揪團', ephemeral: true });
  });

  // Cleanup only deletes the thread/message (and marks cleaned_at) up to
  // CLEANUP_DELAY_MS after start_time — until then the event is still
  // "active" in the DB sense, but it has already started, so it shouldn't
  // be listed among the groups still forming/open.
  test('excludes events whose start time has already passed, even before the cleanup job removes them', async () => {
    const db = initDb(':memory:');
    const pastEvent = makeEvent(db, { messageId: 'message-1', startTime: '7/12 20:00' });
    updateEventThreadId(db, pastEvent.id, 'thread-1');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}) };
    const now = new Date('2026-07-12T21:00:00+08:00');

    await execute(interaction, db, now);

    expect(interaction.reply).toHaveBeenCalledWith({ content: '目前沒有進行中的揪團', ephemeral: true });
  });

  test('still includes an event whose start time has not yet arrived', async () => {
    const db = initDb(':memory:');
    const upcomingEvent = makeEvent(db, { messageId: 'message-1', startTime: '7/12 20:00' });
    updateEventThreadId(db, upcomingEvent.id, 'thread-1');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}) };
    const now = new Date('2026-07-12T19:00:00+08:00');

    await execute(interaction, db, now);

    const description = interaction.reply.mock.calls[0][0].embeds[0].data.description;
    expect(description).toContain('週三夜間團');
  });

  test('excludes events from a different guild', async () => {
    const db = initDb(':memory:');
    const otherGuildEvent = makeEvent(db, { guildId: 'guild-2', messageId: 'message-1' });
    updateEventThreadId(db, otherGuildEvent.id, 'thread-1');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}) };

    await execute(interaction, db);

    expect(interaction.reply).toHaveBeenCalledWith({ content: '目前沒有進行中的揪團', ephemeral: true });
  });
});

describe('list-events command auto-delete', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('does not delete the reply before LIST_REPLY_TTL_MS has passed', async () => {
    const db = initDb(':memory:');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}), deleteReply: jest.fn(async () => {}) };

    await execute(interaction, db);
    jest.advanceTimersByTime(LIST_REPLY_TTL_MS - 1);

    expect(interaction.deleteReply).not.toHaveBeenCalled();
  });

  test('deletes the reply once LIST_REPLY_TTL_MS has passed', async () => {
    const db = initDb(':memory:');
    const interaction = { guildId: 'guild-1', reply: jest.fn(async () => {}), deleteReply: jest.fn(async () => {}) };

    await execute(interaction, db);
    jest.advanceTimersByTime(LIST_REPLY_TTL_MS);

    expect(interaction.deleteReply).toHaveBeenCalledTimes(1);
  });

  test('a deleteReply failure (e.g. already dismissed) does not throw', async () => {
    const db = initDb(':memory:');
    const interaction = {
      guildId: 'guild-1',
      reply: jest.fn(async () => {}),
      deleteReply: jest.fn(async () => { throw new Error('Unknown Message'); }),
    };

    await execute(interaction, db);

    expect(() => jest.advanceTimersByTime(LIST_REPLY_TTL_MS)).not.toThrow();
  });
});
