function createInteractionHandler({
  commands,
  db,
  handleCreateEventModal,
  handleJoinModal,
  handleSignupButton,
  handleClassChoiceButton,
  handleTitleChoiceButton,
  handleSessionChoiceButton,
  handleCancelButton,
  handleCancelSelectButton,
  handleAssistButton,
  handleAssistUserSelect,
  handleAssistExternalButton,
  handleAssistClassChoiceButton,
  handleAssistJoinModal,
  handleAssistRemoveButton,
  handleAssistRemoveSelect,
  handleEditTimeButton,
  handleEditTimeModal,
  handleCancelEventButton,
  handleCancelEventConfirmButton,
  handleCancelEventAbortButton,
  handlePostCreatePublishButton,
}) {
  // Built once per handler instance (not per interaction) so adding a new
  // button only means adding one entry here instead of another `if` line.
  const buttonHandlers = {
    signup: (interaction) => handleSignupButton(interaction),
    'class-choice': (interaction) => handleClassChoiceButton(interaction),
    'title-choice': (interaction) => handleTitleChoiceButton(interaction),
    'session-choice': (interaction) => handleSessionChoiceButton(interaction),
    cancel: (interaction) => handleCancelButton(interaction, db),
    'cancel-select': (interaction) => handleCancelSelectButton(interaction, db),
    assist: (interaction) => handleAssistButton(interaction),
    'assist-external': (interaction) => handleAssistExternalButton(interaction),
    'assist-class-choice': (interaction) => handleAssistClassChoiceButton(interaction),
    'assist-remove': (interaction) => handleAssistRemoveButton(interaction, db),
    'edit-time': (interaction) => handleEditTimeButton(interaction, db),
    'cancel-event': (interaction) => handleCancelEventButton(interaction, db),
    'cancel-event-confirm': (interaction) => handleCancelEventConfirmButton(interaction, db),
    'cancel-event-abort': (interaction) => handleCancelEventAbortButton(interaction),
    'postcreate-publish': (interaction) => handlePostCreatePublishButton(interaction, db),
  };

  const modalHandlers = {
    'create-event-modal:': (interaction) => handleCreateEventModal(interaction, db),
    'join-modal:': (interaction) => handleJoinModal(interaction, db),
    'assist-join-modal:': (interaction) => handleAssistJoinModal(interaction, db),
    'edit-time-modal:': (interaction) => handleEditTimeModal(interaction, db),
  };

  return async function handleInteraction(interaction) {
    if (interaction.isChatInputCommand()) {
      const command = commands.get(interaction.commandName);
      if (command) await command.execute(interaction, db);
      return;
    }

    if (interaction.isUserSelectMenu()) {
      const [action] = interaction.customId.split(':');
      if (action === 'assist-user-select') await handleAssistUserSelect(interaction);
      return;
    }

    if (interaction.isStringSelectMenu()) {
      const [action] = interaction.customId.split(':');
      if (action === 'assist-remove-select') await handleAssistRemoveSelect(interaction, db);
      return;
    }

    if (interaction.isButton()) {
      const [action] = interaction.customId.split(':');
      const handler = buttonHandlers[action];
      if (handler) await handler(interaction);
      return;
    }

    if (interaction.isModalSubmit()) {
      const prefix = Object.keys(modalHandlers).find((p) => interaction.customId.startsWith(p));
      if (prefix) await modalHandlers[prefix](interaction);
    }
  };
}

module.exports = { createInteractionHandler };
