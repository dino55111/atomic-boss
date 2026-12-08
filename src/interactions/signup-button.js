const {
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} = require('discord.js');
const {
  getEventById,
  getSignups,
  getSignupById,
  removeSignupById,
} = require('../db/db');
const { updateEventAnnouncement } = require('../embeds/event-embed');
const { chunkIntoActionRows } = require('../components');
const { NOT_FOUND_MESSAGE } = require('../messages');

const CLASS_OPTIONS = [
  '冰雷', '火毒', '主教', '箭神', '神射手', '暗影神偷',
  '夜使者', '黑騎士', '聖騎士', '英雄', '槍神', '拳霸',
  '聖魂', '破風', '烈焰', '閃雷', '暗夜',
];

const CLASS_EMOJIS = {
  冰雷: '❄️',
  火毒: '🔥',
  主教: '✝️',
  箭神: '🏹',
  神射手: '🎯',
  暗影神偷: '🥷',
  夜使者: { id: '1373765572973826068', name: '2070006' },
  黑騎士: '⚔️',
  聖騎士: '🛡️',
  英雄: '🦸',
  槍神: '🔱',
  拳霸: '👊',
  聖魂: '👼',
  破風: '💨',
  烈焰: '🌋',
  閃雷: '⚡',
  暗夜: '🌙',
};

const CLASS_BUTTONS_PER_ROW = 4;

function buildClassButtonRowsForCustomIds(customIdForClass) {
  const buttons = CLASS_OPTIONS.map((className) => {
    const emoji = CLASS_EMOJIS[className];
    const button = new ButtonBuilder()
      .setCustomId(customIdForClass(className))
      .setStyle(ButtonStyle.Secondary);

    // A unicode emoji is prefixed straight into the label; a custom server
    // emoji ({ id, name }) can't be embedded in label text, so it's set as
    // the button's icon instead and the label stays plain.
    return typeof emoji === 'string'
      ? button.setLabel(`${emoji} ${className}`)
      : button.setEmoji(emoji).setLabel(className);
  });

  return chunkIntoActionRows(buttons, CLASS_BUTTONS_PER_ROW);
}

function buildClassButtonRows(eventId) {
  return buildClassButtonRowsForCustomIds((className) => `class-choice:${eventId}:${className}`);
}

function buildJoinDetailsModal(eventId, className) {
  const modal = new ModalBuilder()
    .setCustomId(`join-modal:${eventId}:${className}`)
    .setTitle(`報名揪團（${className}）`);

  const levelInput = new TextInputBuilder()
    .setCustomId('level')
    .setLabel('等級')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(3)
    .setRequired(true);

  const gameIdInput = new TextInputBuilder()
    .setCustomId('game_id')
    .setLabel('遊戲 ID')
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const noteInput = new TextInputBuilder()
    .setCustomId('note')
    .setLabel('備註')
    .setPlaceholder('可以填 XXX 的小號')
    .setStyle(TextInputStyle.Short)
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder().addComponents(levelInput),
    new ActionRowBuilder().addComponents(gameIdInput),
    new ActionRowBuilder().addComponents(noteInput),
  );

  return modal;
}

async function handleSignupButton(interaction) {
  const eventId = interaction.customId.split(':')[1];
  await interaction.reply({
    content: '請選擇職業：',
    components: buildClassButtonRows(eventId),
    ephemeral: true,
  });
}

async function handleClassChoiceButton(interaction) {
  const [, eventId, className] = interaction.customId.split(':');
  await interaction.showModal(buildJoinDetailsModal(eventId, className));
}

const CANCEL_BUTTONS_PER_ROW = 5;

function findCancellableSignups(signups, event, userId) {
  const isCreator = userId === event.creator_id;
  const seen = new Set();
  const candidates = [];
  for (const signup of signups) {
    const isOwn = signup.user_id === userId;
    const isAddedByMe = signup.added_by_user_id === userId;
    const isExternalAsCreator = isCreator && !!signup.is_external;
    if ((isOwn || isAddedByMe || isExternalAsCreator) && !seen.has(signup.id)) {
      seen.add(signup.id);
      candidates.push(signup);
    }
  }
  return candidates;
}

// External signups have no Discord account, so there's no server nickname
// to look up - keep showing the name they were added with. Real signups
// show the clicker's *current* nickname in this server rather than the
// username snapshotted at signup time, falling back to that snapshot when
// the member can't be resolved (e.g. they've since left, or no guild is
// available at all).
async function resolveCancelButtonName(signup, guild) {
  if (signup.is_external || !guild) return signup.display_name;
  const member = await guild.members.fetch(signup.user_id).catch(() => null);
  return member ? member.displayName : signup.display_name;
}

async function buildCancelChoiceRows(eventId, candidates, guild) {
  const buttons = await Promise.all(candidates.map(async (signup) => {
    const name = await resolveCancelButtonName(signup, guild);
    return new ButtonBuilder()
      .setCustomId(`cancel-select:${eventId}:${signup.id}`)
      .setLabel(`${name}（${signup.class}）`.slice(0, 80))
      .setStyle(ButtonStyle.Secondary);
  }));

  return chunkIntoActionRows(buttons, CANCEL_BUTTONS_PER_ROW);
}

async function applyCancellation(interaction, db, event, signup) {
  removeSignupById(db, signup.id);

  const signups = getSignups(db, event.id);
  const nameSegment = signup.is_external ? `**${signup.display_name}**` : `<@${signup.user_id}>`;
  const assistSegment = interaction.user.id === signup.user_id ? '' : `（由 <@${interaction.user.id}> 代為取消）`;
  // Discord rejects allowed_mentions.users containing a duplicate id, which
  // happens whenever the canceller is cancelling their own signup.
  const mentionableUserIds = [...new Set([signup.user_id, interaction.user.id])];

  // The announcement edit (channel + thread copy) and the thread's
  // cancellation notice are independent targets, so they run concurrently.
  const [, thread] = await Promise.all([
    updateEventAnnouncement(interaction.client, event, signups),
    interaction.client.channels.fetch(event.thread_id),
  ]);
  await thread.send({
    content: `${nameSegment} 已取消報名${assistSegment}`,
    allowedMentions: { users: mentionableUserIds },
  });

  // The cancellation message above still @mentions the user, which Discord
  // treats as (re-)joining them to the thread, so the removal must happen
  // after the send, not before. External signups have no real Discord user
  // to remove. Best-effort: a missing permission or an already-archived
  // thread shouldn't block the cancellation itself.
  if (!signup.is_external) {
    await thread.members.remove(signup.user_id).catch(() => {});
  }
}

async function handleCancelButton(interaction, db) {
  const eventId = Number.parseInt(interaction.customId.split(':')[1], 10);
  const event = getEventById(db, eventId);

  if (!event) {
    await interaction.reply({ content: NOT_FOUND_MESSAGE, ephemeral: true });
    return;
  }

  const signups = getSignups(db, event.id);
  const candidates = findCancellableSignups(signups, event, interaction.user.id);

  if (candidates.length === 0) {
    await interaction.deferUpdate();
    return;
  }

  if (candidates.length > 1) {
    await interaction.reply({
      content: '請選擇要取消哪一筆報名：',
      components: await buildCancelChoiceRows(event.id, candidates, interaction.guild),
      ephemeral: true,
    });
    return;
  }

  await applyCancellation(interaction, db, event, candidates[0]);
  await interaction.reply({ content: '已取消報名', ephemeral: true });
}

async function handleCancelSelectButton(interaction, db) {
  const [, eventIdRaw, signupIdRaw] = interaction.customId.split(':');
  const eventId = Number.parseInt(eventIdRaw, 10);
  const signupId = Number.parseInt(signupIdRaw, 10);
  const event = getEventById(db, eventId);
  const signup = event && getSignupById(db, signupId);

  if (!event || !signup) {
    await interaction.update({ content: '這筆報名已經不存在了', components: [] });
    return;
  }

  await applyCancellation(interaction, db, event, signup);
  await interaction.update({ content: '已取消報名', components: [] });
}

module.exports = {
  buildClassButtonRows,
  buildClassButtonRowsForCustomIds,
  buildJoinDetailsModal,
  handleSignupButton,
  handleClassChoiceButton,
  handleCancelButton,
  handleCancelSelectButton,
  resolveCancelButtonName,
  CLASS_OPTIONS,
  CLASS_EMOJIS,
};
