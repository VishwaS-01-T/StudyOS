"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activeDuels = void 0;
exports.startDuel = startDuel;
exports.handleBuzz = handleBuzz;
exports.handleAnswer = handleAnswer;
const supabase_1 = require("../services/supabase");
exports.activeDuels = new Map();
function startDuel(io, duelState, emitToUser) {
    exports.activeDuels.set(duelState.duelId, duelState);
    const firstQuestion = duelState.questions[0];
    emitToUser(duelState.challengerId, "duel_started", {
        duelId: duelState.duelId,
        question: firstQuestion,
        questionNumber: 1,
        total: duelState.questions.length,
    });
    emitToUser(duelState.opponentId, "duel_started", {
        duelId: duelState.duelId,
        question: firstQuestion,
        questionNumber: 1,
        total: duelState.questions.length,
    });
}
function handleBuzz(io, duelId, userId, getUsername, emitToUser) {
    const duel = exports.activeDuels.get(duelId);
    if (!duel || duel.buzzLocked)
        return;
    duel.buzzLocked = true;
    duel.buzzerId = userId;
    getUsername(userId).then((buzzerName) => {
        emitToUser(duel.challengerId, "buzz_locked", {
            duelId,
            buzzerId: userId,
            buzzerName,
        });
        emitToUser(duel.opponentId, "buzz_locked", {
            duelId,
            buzzerId: userId,
            buzzerName,
        });
    });
    duel.answerTimer = setTimeout(() => {
        handleTimeout(io, duelId, emitToUser);
    }, 4000);
}
function handleAnswer(io, duelId, userId, answerIndex, emitToUser) {
    const duel = exports.activeDuels.get(duelId);
    if (!duel || !duel.buzzLocked || duel.buzzerId !== userId)
        return;
    if (duel.answerTimer)
        clearTimeout(duel.answerTimer);
    const q = duel.questions[duel.currentIndex];
    const correct = answerIndex === q.correct;
    if (correct)
        duel.scores[userId] = (duel.scores[userId] || 0) + 1;
    emitToUser(duel.challengerId, "answer_result", {
        duelId,
        correct,
        correctIndex: q.correct,
        explanation: q.explanation,
        scores: {
            challenger: duel.scores[duel.challengerId] || 0,
            opponent: duel.scores[duel.opponentId] || 0,
        },
    });
    emitToUser(duel.opponentId, "answer_result", {
        duelId,
        correct,
        correctIndex: q.correct,
        explanation: q.explanation,
        scores: {
            challenger: duel.scores[duel.challengerId] || 0,
            opponent: duel.scores[duel.opponentId] || 0,
        },
    });
    nextQuestionOrEnd(io, duelId, emitToUser);
}
function handleTimeout(io, duelId, emitToUser) {
    const duel = exports.activeDuels.get(duelId);
    if (!duel)
        return;
    const q = duel.questions[duel.currentIndex];
    emitToUser(duel.challengerId, "answer_result", {
        duelId,
        correct: false,
        correctIndex: q.correct,
        explanation: q.explanation,
        scores: {
            challenger: duel.scores[duel.challengerId] || 0,
            opponent: duel.scores[duel.opponentId] || 0,
        },
    });
    emitToUser(duel.opponentId, "answer_result", {
        duelId,
        correct: false,
        correctIndex: q.correct,
        explanation: q.explanation,
        scores: {
            challenger: duel.scores[duel.challengerId] || 0,
            opponent: duel.scores[duel.opponentId] || 0,
        },
    });
    nextQuestionOrEnd(io, duelId, emitToUser);
}
function nextQuestionOrEnd(io, duelId, emitToUser) {
    const duel = exports.activeDuels.get(duelId);
    if (!duel)
        return;
    duel.buzzLocked = false;
    duel.buzzerId = null;
    duel.answerTimer = null;
    duel.currentIndex++;
    if (duel.currentIndex >= duel.questions.length) {
        endDuel(io, duelId, emitToUser);
    }
    else {
        const nextQ = duel.questions[duel.currentIndex];
        emitToUser(duel.challengerId, "duel_started", {
            duelId,
            question: nextQ,
            questionNumber: duel.currentIndex + 1,
            total: duel.questions.length,
        });
        emitToUser(duel.opponentId, "duel_started", {
            duelId,
            question: nextQ,
            questionNumber: duel.currentIndex + 1,
            total: duel.questions.length,
        });
    }
}
async function endDuel(io, duelId, emitToUser) {
    const duel = exports.activeDuels.get(duelId);
    if (!duel)
        return;
    duel.status = "completed";
    let winnerId = duel.challengerId;
    if ((duel.scores[duel.opponentId] || 0) > (duel.scores[duel.challengerId] || 0)) {
        winnerId = duel.opponentId;
    }
    if (!supabase_1.supabase)
        return;
    await supabase_1.supabase.from("duels").update({
        status: "completed",
        winner_id: winnerId,
        score_challenger: duel.scores[duel.challengerId] || 0,
        score_opponent: duel.scores[duel.opponentId] || 0,
    }).eq("id", duelId);
    await supabase_1.supabase.from("users").update({
        score: (duel.scores[winnerId] || 0) + 1,
    }).eq("id", winnerId);
    emitToUser(duel.challengerId, "duel_ended", {
        duelId,
        winnerId,
        finalScores: {
            challenger: duel.scores[duel.challengerId] || 0,
            opponent: duel.scores[duel.opponentId] || 0,
        },
    });
    emitToUser(duel.opponentId, "duel_ended", {
        duelId,
        winnerId,
        finalScores: {
            challenger: duel.scores[duel.challengerId] || 0,
            opponent: duel.scores[duel.opponentId] || 0,
        },
    });
    exports.activeDuels.delete(duelId);
}
