// Members joining through certain invite links already hold these roles, so
// they're readable in guildMemberAdd without waiting for a role update.
const REQUIRED_ROLE_ID = '1479552714516988044';
const ROLE_LABELS = [
  ['1583088509902786590', '龍王'],
  ['1583088563786878996', '困拉'],
  ['1583088613070209166', '樹王'],
  ['1583088680766279691', '阿卡'],
  ['1583088710797238413', '蝴蝶'],
];
const MAX_NICKNAME_LENGTH = 32;

function buildRoleNickname(originalName, labels) {
  // Drop labels already at the end so they aren't repeated.
  let base = originalName;
  let existing;
  while ((existing = labels.find((label) => base.endsWith(` ${label}`)))) {
    base = base.slice(0, -(existing.length + 1));
  }

  const suffix = ` ${labels.join(' ')}`;
  // Trim by code point so an emoji is never cut in half.
  const chars = Array.from(base);
  while (chars.join('').length + suffix.length > MAX_NICKNAME_LENGTH) {
    chars.pop();
  }
  return `${chars.join('').trimEnd()}${suffix}`;
}

async function handleRoleNickname(member) {
  const roles = member.roles.cache;
  if (!roles.has(REQUIRED_ROLE_ID)) {
    return;
  }
  const labels = ROLE_LABELS.filter(([roleId]) => roles.has(roleId)).map(([, label]) => label);
  if (labels.length === 0) {
    return;
  }

  const nickname = buildRoleNickname(member.displayName, labels);
  if (nickname === member.displayName) {
    return;
  }

  await member
    .setNickname(nickname)
    .then(() => console.log(`[role-nickname] set nickname for ${member.id} to ${nickname}`))
    .catch((error) => console.error(`[role-nickname] failed to set nickname for ${member.id}:`, error));
}

module.exports = { buildRoleNickname, handleRoleNickname };
