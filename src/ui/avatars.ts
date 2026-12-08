/** Icons a player can pick to represent themselves. */
export const AVATARS = [
  '👤', '🧙', '🥷', '🤖', '👽', '🦸', '🧛', '🧜', '🧝', '🤠', '🏴‍☠️', '🧑‍🚀',
  '🐱', '🐶', '🦊', '🐼', '🐸', '🦁', '🐲', '🦄', '🐙', '🦉', '🐧', '🐺',
  '⚔️', '🛡️', '👑', '🚀', '🔥', '⚡', '💀', '🌟',
  // One Piece themed
  '👒', '🍖', '⚓', '🗡️', '🧭', '🍊', '🦌', '🎻', '🍇', '🚢', '🌊', '🔱', '🦴', '🐍', '🦈', '💰',
];

export const DEFAULT_AVATAR = AVATARS[0]!;

export function avatarOf(profile: { avatar?: string }): string {
  return profile.avatar && AVATARS.includes(profile.avatar) ? profile.avatar : DEFAULT_AVATAR;
}
