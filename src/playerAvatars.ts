export const PLAYER_AVATARS = [
  { src: '/avatars/player_air.svg', label: 'Rulos' },
  { src: '/avatars/player_bald.svg', label: 'Calvo' },
  { src: '/avatars/player_man.svg', label: 'Jugador' },
  { src: '/avatars/player_woman.svg', label: 'Jugadora' },
  { src: '/avatars/player_x.svg', label: 'Estilo X' },
] as const;

export const DEFAULT_PLAYER_AVATAR = '/avatars/player_man.svg' as const;

export type PlayerAvatar = (typeof PLAYER_AVATARS)[number]['src'];
export type PlayerAvatarValue = PlayerAvatar | typeof DEFAULT_PLAYER_AVATAR;

export function isPlayerAvatar(value: string | null): value is PlayerAvatar {
  return PLAYER_AVATARS.some((avatar) => avatar.src === value);
}
