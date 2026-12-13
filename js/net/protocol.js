export const MsgType = {
  CREATE_ROOM: 'create_room',
  JOIN_ROOM: 'join_room',
  ROOM_CREATED: 'room_created',
  ROOM_JOINED: 'room_joined',
  ROOM_ERROR: 'room_error',
  PLAYER_LIST: 'player_list',
  START_GAME: 'start_game',
  STATE_UPDATE: 'state_update',
  INTENT: 'intent',
  GAME_OVER: 'game_over',
  ERROR: 'error',
  DISCONNECTED: 'disconnected',
};

export function encode(type, payload = {}) {
  return JSON.stringify({ type, ...payload });
}

export function decode(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}