export interface ClientToServerEvents {
  join_room: (roomId: string) => void;
  send_message: (payload: { roomId: string; content: string }) => void;
  leave_room: (roomId: string) => void;
  send_challenge: (payload: { roomId: string; opponentId: string }) => void;
  respond_challenge: (payload: { duelId: string; accept: boolean }) => void;
  player_buzz: (payload: { duelId: string; userId: string }) => void;
  submit_answer: (payload: { duelId: string; userId: string; answerIndex: number }) => void;
}

export type MessageRow = {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  type: string;
  created_at: string;
};

export interface Question {
  id: string;           // uuid
  text: string;         // the question
  options: string[];    // exactly 4 options
  correct: number;      // index of correct option (0–3)
  explanation: string;  // shown after answer
  topic: string;        // e.g. "Binary Trees"
}

export interface ServerToClientEvents {
  new_message: (message: MessageRow) => void;
  room_presence: (payload: { roomId: string; onlineUserIds: string[] }) => void;
  error: (message: string) => void;
  challenge_received: (payload: { duelId: string; challengerId: string; challengerName: string }) => void;
  challenge_sent: (payload: { duelId: string; roomId: string; opponentId: string }) => void;
  duel_started: (payload: { duelId: string; question: Question; questionNumber: number; total: number }) => void;
  buzz_locked: (payload: { duelId: string; buzzerId: string; buzzerName: string }) => void;
  answer_result: (payload: { duelId: string; correct: boolean; correctIndex: number; explanation: string; scores: { challenger: number; opponent: number } }) => void;
  duel_ended: (payload: { duelId: string; winnerId: string; finalScores: { challenger: number; opponent: number } }) => void;
}
