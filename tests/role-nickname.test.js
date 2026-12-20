const { buildRoleNickname, handleRoleNickname } = require('../src/role-nickname');

const REQUIRED = '1479552714516988044';
const DRAGON = '1583088509902786590';
const KUNLA = '1583088563786878996';
const TREE = '1583088613070209166';
const AKA = '1583088680766279691';
const BUTTERFLY = '1583088710797238413';

function makeMember(roleIds, overrides = {}) {
  return {
    id: 'user-1',
    displayName: '小明',
    roles: { cache: new Map(roleIds.map((id) => [id, {}])) },
    setNickname: jest.fn(async () => {}),
    ...overrides,
  };
}

describe('buildRoleNickname', () => {
  test('appends every label in order', () => {
    expect(buildRoleNickname('小明', ['龍王', '樹王'])).toBe('小明 龍王 樹王');
  });

  test('does not repeat a label the name already ends with', () => {
    expect(buildRoleNickname('小明 龍王', ['龍王'])).toBe('小明 龍王');
    expect(buildRoleNickname('小明 龍王', ['龍王', '樹王'])).toBe('小明 龍王 樹王');
  });

  test('truncates the original name, not the label, at 32 characters', () => {
    expect(buildRoleNickname('a'.repeat(32), ['龍王'])).toBe(`${'a'.repeat(29)} 龍王`);
  });

  test('does not cut an emoji in half when truncating', () => {
    expect(buildRoleNickname(`${'a'.repeat(28)}😀bb`, ['龍王'])).toBe(`${'a'.repeat(28)} 龍王`);
  });
});

describe('handleRoleNickname', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  test.each([
    [DRAGON, '小明 龍王'],
    [KUNLA, '小明 困拉'],
    [TREE, '小明 樹王'],
    [AKA, '小明 阿卡'],
    [BUTTERFLY, '小明 蝴蝶'],
  ])('renames a joining member holding role %s to %s', async (roleId, expected) => {
    const member = makeMember([REQUIRED, roleId]);
    await handleRoleNickname(member);
    expect(member.setNickname).toHaveBeenCalledWith(expected);
  });

  test('uses the listed order regardless of the order of the member\'s roles', async () => {
    const member = makeMember([TREE, DRAGON, REQUIRED]);
    await handleRoleNickname(member);
    expect(member.setNickname).toHaveBeenCalledWith('小明 龍王 樹王');
  });

  test('does nothing without the required role', async () => {
    const member = makeMember([DRAGON]);
    await handleRoleNickname(member);
    expect(member.setNickname).not.toHaveBeenCalled();
  });

  test('does nothing without any labelled role', async () => {
    const member = makeMember([REQUIRED]);
    await handleRoleNickname(member);
    expect(member.setNickname).not.toHaveBeenCalled();
  });

  test('does nothing when the name is already right', async () => {
    const member = makeMember([REQUIRED, DRAGON], { displayName: '小明 龍王' });
    await handleRoleNickname(member);
    expect(member.setNickname).not.toHaveBeenCalled();
  });

  test('logs a failed nickname change instead of throwing', async () => {
    const member = makeMember([REQUIRED, DRAGON], {
      setNickname: jest.fn(async () => { throw new Error('Missing Permissions'); }),
    });
    await expect(handleRoleNickname(member)).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });
});
