const express = require('express');
const path = require('path');
const store = require('./db');
const { handleMcpRequest } = require('./mcp');

const app = express();
app.use(express.json({ limit: '2mb' }));

// --- Health check (for uptime monitors; keeps the free-tier instance from sleeping) ---
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

// --- MCP endpoint (this is what Claude connects to) ---
app.post('/mcp', handleMcpRequest);
app.get('/mcp', (req, res) => {
  res.status(405).json({ error: 'Method not allowed. MCP clients should POST here.' });
});

// --- Tutor-side API (dashboard reads/writes everything, including drafts) ---
app.get('/api/classes', (req, res) => {
  res.json(store.listClasses());
});

app.get('/api/classes/:id/lessons', (req, res) => {
  res.json(store.listLessonsByClass(Number(req.params.id)));
});

app.get('/api/lessons/:id', (req, res) => {
  const lesson = store.getLesson(Number(req.params.id));
  if (!lesson) return res.status(404).json({ error: 'not found' });
  const quiz = store.getQuizByLesson(lesson.id);
  res.json({ ...lesson, quiz });
});

app.put('/api/lessons/:id', (req, res) => {
  const { title, content_markdown } = req.body;
  store.updateLesson(Number(req.params.id), { title, contentMarkdown: content_markdown });
  res.json({ ok: true });
});

app.post('/api/lessons/:id/publish', (req, res) => {
  store.publishLesson(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/lessons/:id/unpublish', (req, res) => {
  store.unpublishLesson(Number(req.params.id));
  res.json({ ok: true });
});

app.put('/api/quizzes/:id', (req, res) => {
  store.updateQuiz(Number(req.params.id), req.body.questions);
  res.json({ ok: true });
});

app.get('/api/lessons/:id/attempts', (req, res) => {
  const quiz = store.getQuizByLesson(Number(req.params.id));
  if (!quiz) return res.json([]);
  res.json(store.listAttemptsByQuiz(quiz.id));
});

// --- Public, student-facing API (no draft content, no correct answers) ---
app.get('/api/public/classes', (req, res) => {
  res.json(store.listClasses().map((c) => ({ id: c.id, name: c.name })));
});

app.get('/api/public/classes/:id/lessons', (req, res) => {
  const lessons = store.listPublishedLessonsByClass(Number(req.params.id));
  res.json(lessons.map((l) => ({ id: l.id, title: l.title })));
});

app.get('/api/public/lessons/:id', (req, res) => {
  const lesson = store.getLesson(Number(req.params.id));
  if (!lesson || lesson.status !== 'published') return res.status(404).json({ error: 'not found' });
  const quiz = store.getQuizByLesson(lesson.id);
  const safeQuiz = quiz
    ? {
        id: quiz.id,
        questions: quiz.questions.map((q) => ({ question: q.question, options: q.options })),
      }
    : null;
  res.json({ id: lesson.id, title: lesson.title, content_markdown: lesson.content_markdown, quiz: safeQuiz });
});

app.post('/api/public/quizzes/:id/attempt', (req, res) => {
  const quiz = store.getQuiz(Number(req.params.id));
  if (!quiz) return res.status(404).json({ error: 'not found' });
  const { student_name, answers } = req.body;
  let score = 0;
  const feedback = quiz.questions.map((q, i) => {
    const correct = answers[i] === q.correct_index;
    if (correct) score += 1;
    return { correct, correct_index: q.correct_index, explanation: q.explanation || null };
  });
  store.recordAttempt({
    quizId: quiz.id,
    studentName: student_name || 'Anonymous',
    answers,
    score,
    total: quiz.questions.length,
  });
  res.json({ score, total: quiz.questions.length, feedback });
});

// --- Static frontend ---
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`TutorBridge running on http://localhost:${PORT}`);
  console.log(`MCP endpoint: http://localhost:${PORT}/mcp`);
});
