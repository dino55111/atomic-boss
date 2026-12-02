const {
  getEventById,
  addSignup,
  getSignups,
  getSignupByEventAndUser,
  ADD_SIGNUP_FULL,
  ADD_SIGNUP_DUPLICATE,
} = require('../db/db');
const { updateEventAnnouncement } = require('../embeds/event-embed');
const { tryAcknowledgeAndDeleteReply, followUpIfAcked } = require('./ack');
const { NOT_FOUND_MESSAGE } = require('../messages');

// An optional TextInput left blank is omitted from the modal submission
// entirely, so ModalSubmitFields#getTextInputValue throws for it instead
// of returning an empty string. This reads it safely.
function getOptionalTextInputValue(fields, customId) {
  const field = fields.fields.get(customId);
  return field ? field.value : '';
}

function isValidLevel(value) {
  return /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 200;
}

async function handleJoinModal(interaction, db) {
  const [, eventIdRaw, className] = interaction.customId.split(':');
  const eventId = Number.parseInt(eventIdRaw, 10);
  const event = getEventById(db, eventId);

  // If the ack fails (stale interaction), we can no longer message the user
  // via this interaction, but the signup itself must still be recorded and
  // the roster still updated — those don't depend on this interaction's token.
  const acked = await tryAcknowledgeAndDeleteReply(interaction);

  if (!event) {
    await followUpIfAcked(interaction, acked, NOT_FOUND_MESSAGE);
    return;
  }

  const level = interaction.fields.getTextInputValue('level');
  const gameId = interaction.fields.getTextInputValue('game_id');
  const note = getOptionalTextInputValue(interaction.fields, 'note');

  if (!isValidLevel(level)) {
    await followUpIfAcked(interaction, acked, '等級請輸入 1~200 之間的數字');
    return;
  }

  const result = addSignup(db, event, {
    userId: interaction.user.id,
    displayName: interaction.user.username,
    className,
    level,
    gameId,
    note,
  });

  if (result === ADD_SIGNUP_DUPLICATE) {
    if (acked) {
      const existing = getSignupByEventAndUser(db, event.id, interaction.user.id);
      if (existing.added_by_user_id) {
        await interaction.followUp({
          content: `你已經被 <@${existing.added_by_user_id}> 代報名了，如需修改請先「取消報名」再重新填寫`,
          ephemeral: true,
        });
      }
    }
    return;
  }
  if (result === ADD_SIGNUP_FULL) {
    await followUpIfAcked(interaction, acked, '已經額滿了');
    return;
  }

  const signups = getSignups(db, event.id);
  const noteSegment = note ? `／備註：${note}` : '';

  // The announcement edit (channel + thread copy) and the thread's signup
  // notice are independent targets, so they run concurrently.
  const [, thread] = await Promise.all([
    updateEventAnnouncement(interaction.client, event, signups),
    interaction.client.channels.fetch(event.thread_id),
  ]);
  await thread.send({
    content: `<@${interaction.user.id}> 已報名（職業：${className}／等級：${level}／ID：${gameId}${noteSegment}）`,
    allowedMentions: { users: [interaction.user.id] },
  });
}

module.exports = { handleJoinModal, getOptionalTextInputValue, isValidLevel };
