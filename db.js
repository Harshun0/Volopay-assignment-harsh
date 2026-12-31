const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(process.env.DB_PATH || path.join(__dirname, 'tutorbridge.db'));
db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS lessons (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER NOT NULL REFERENCES classes(id),
    title TEXT NOT NULL,
    content_markdown TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lesson_id INTEGER NOT NULL REFERENCES lessons(id),
    questions_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id INTEGER NOT NULL REFERENCES quizzes(id),
    student_name TEXT NOT NULL,
    answers_json TEXT NOT NULL,
    score INTEGER NOT NULL,
    total INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

function createClass(name) {
  const stmt = db.prepare('INSERT INTO classes (name) VALUES (?)');
  const info = stmt.run(name);
  return info.lastInsertRowid;
}

function findClassByName(name) {
  return db.prepare('SELECT * FROM classes WHERE name = ?').get(name);
}

function getOrCreateClass(name) {
  const existing = findClassByName(name);
  if (existing) return existing.id;
  return createClass(name);
}

function listClasses() {
  return db.prepare('SELECT * FROM classes ORDER BY created_at DESC').all();
}

function getClass(id) {
  return db.prepare('SELECT * FROM classes WHERE id = ?').get(id);
}

function createLesson({ classId, title, contentMarkdown }) {
  const stmt = db.prepare(
    'INSERT INTO lessons (class_id, title, content_markdown) VALUES (?, ?, ?)'
  );
  const info = stmt.run(classId, title, contentMarkdown);
  return info.lastInsertRowid;
}

function listLessonsByClass(classId) {
  return db
    .prepare('SELECT * FROM lessons WHERE class_id = ? ORDER BY created_at DESC')
    .all(classId);
}

function listPublishedLessonsByClass(classId) {
  return db
    .prepare(
      "SELECT * FROM lessons WHERE class_id = ? AND status = 'published' ORDER BY created_at DESC"
    )
    .all(classId);
}

function getLesson(id) {
  return db.prepare('SELECT * FROM lessons WHERE id = ?').get(id);
}

function updateLesson(id, { title, contentMarkdown }) {
  db.prepare(
    "UPDATE lessons SET title = ?, content_markdown = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(title, contentMarkdown, id);
}

function publishLesson(id) {
  db.prepare("UPDATE lessons SET status = 'published', updated_at = datetime('now') WHERE id = ?").run(id);
}

function unpublishLesson(id) {
  db.prepare("UPDATE lessons SET status = 'draft', updated_at = datetime('now') WHERE id = ?").run(id);
}

function createQuiz({ lessonId, questions }) {
  const stmt = db.prepare('INSERT INTO quizzes (lesson_id, questions_json) VALUES (?, ?)');
  const info = stmt.run(lessonId, JSON.stringify(questions));
  return info.lastInsertRowid;
}

function getQuizByLesson(lessonId) {
  const row = db.prepare('SELECT * FROM quizzes WHERE lesson_id = ?').get(lessonId);
  if (!row) return null;
  return { ...row, questions: JSON.parse(row.questions_json) };
}

function getQuiz(id) {
  const row = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(id);
  if (!row) return null;
  return { ...row, questions: JSON.parse(row.questions_json) };
}

function updateQuiz(id, questions) {
  db.prepare("UPDATE quizzes SET questions_json = ?, updated_at = datetime('now') WHERE id = ?").run(
    JSON.stringify(questions),
    id
  );
}

function recordAttempt({ quizId, studentName, answers, score, total }) {
  const stmt = db.prepare(
    'INSERT INTO attempts (quiz_id, student_name, answers_json, score, total) VALUES (?, ?, ?, ?, ?)'
  );
  const info = stmt.run(quizId, studentName, JSON.stringify(answers), score, total);
  return info.lastInsertRowid;
}

function listAttemptsByQuiz(quizId) {
  return db
    .prepare('SELECT * FROM attempts WHERE quiz_id = ? ORDER BY created_at DESC')
    .all(quizId);
}

module.exports = {
  db,
  createClass,
  getOrCreateClass,
  listClasses,
  getClass,
  createLesson,
  listLessonsByClass,
  listPublishedLessonsByClass,
  getLesson,
  updateLesson,
  publishLesson,
  unpublishLesson,
  createQuiz,
  getQuizByLesson,
  getQuiz,
  updateQuiz,
  recordAttempt,
  listAttemptsByQuiz,
};
