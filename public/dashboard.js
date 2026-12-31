let currentClassId = null;

async function loadClasses() {
  const classes = await fetch('/api/classes').then((r) => r.json());
  const box = document.getElementById('class-selector');
  if (classes.length === 0) {
    box.innerHTML = `<div class="empty-state">No classes yet. Connect Claude via MCP and ask it to draft a lesson — a class will appear here automatically.</div>`;
    return;
  }
  box.innerHTML = '<ul class="class-list">' + classes
    .map((c) => `<li data-id="${c.id}"><span>${escapeHtml(c.name)}</span><span class="muted">View lessons →</span></li>`)
    .join('') + '</ul>';
  box.querySelectorAll('li').forEach((li) => {
    li.addEventListener('click', () => selectClass(Number(li.dataset.id), classes.find((c) => c.id == li.dataset.id).name));
  });
}

async function selectClass(classId, className) {
  currentClassId = classId;
  document.getElementById('class-heading').textContent = className;
  document.getElementById('lessons-title').style.display = 'block';
  document.getElementById('lesson-detail').innerHTML = '';
  const lessons = await fetch(`/api/classes/${classId}/lessons`).then((r) => r.json());
  renderLessonList(lessons);
}

function renderLessonList(lessons) {
  const list = document.getElementById('lesson-list');
  if (lessons.length === 0) {
    list.innerHTML = '<div class="empty-state">No lessons in this class yet.</div>';
    return;
  }
  list.innerHTML = lessons
    .map(
      (l) => `<li data-id="${l.id}">
        <span>${escapeHtml(l.title)}</span>
        <span class="badge ${l.status}">${l.status}</span>
      </li>`
    )
    .join('');
  list.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => openLesson(Number(li.dataset.id))));
}

async function openLesson(id) {
  const lesson = await fetch(`/api/lessons/${id}`).then((r) => r.json());
  if (currentClassId === null) currentClassId = lesson.class_id;
  const detail = document.getElementById('lesson-detail');
  detail.innerHTML = `
    <div class="card lesson-editor" id="lesson-${lesson.id}">
      <div class="actions-row">
        <span class="badge ${lesson.status}">${lesson.status}</span>
        <span class="muted">Lesson #${lesson.id}</span>
      </div>
      <label class="muted">Title</label>
      <input type="text" id="title-input" value="${escapeAttr(lesson.title)}" />
      <label class="muted">Content (markdown)</label>
      <textarea id="content-input">${escapeHtml(lesson.content_markdown)}</textarea>
      <div class="actions-row">
        <button class="btn" id="save-lesson">Save changes</button>
        <button class="btn secondary" id="toggle-publish">${lesson.status === 'published' ? 'Unpublish' : 'Publish'}</button>
        ${lesson.status === 'published' ? `<a class="btn secondary" href="class.html?id=${currentClassId}" target="_blank">View live page</a>` : ''}
      </div>
      <p class="muted" id="save-status"></p>
    </div>
    <div id="quiz-section"></div>
    <div id="gradebook-section"></div>
  `;

  document.getElementById('save-lesson').addEventListener('click', async () => {
    const title = document.getElementById('title-input').value;
    const content_markdown = document.getElementById('content-input').value;
    await fetch(`/api/lessons/${lesson.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, content_markdown }),
    });
    document.getElementById('save-status').textContent = 'Saved ✓ ' + new Date().toLocaleTimeString();
  });

  document.getElementById('toggle-publish').addEventListener('click', async () => {
    const path = lesson.status === 'published' ? 'unpublish' : 'publish';
    await fetch(`/api/lessons/${lesson.id}/${path}`, { method: 'POST' });
    openLesson(lesson.id);
    const lessons = await fetch(`/api/classes/${currentClassId}/lessons`).then((r) => r.json());
    renderLessonList(lessons);
  });

  if (lesson.quiz) renderQuizEditor(lesson.quiz);
  loadGradebook(lesson.quiz);
}

function renderQuizEditor(quiz) {
  const section = document.getElementById('quiz-section');
  section.innerHTML =
    '<p class="section-title">Quiz</p>' +
    quiz.questions
      .map(
        (q, qi) => `
    <div class="quiz-q" data-qi="${qi}">
      <input type="text" class="q-text" value="${escapeAttr(q.question)}" />
      ${q.options
        .map(
          (opt, oi) => `
        <div class="opt-row">
          <input type="radio" name="correct-${qi}" value="${oi}" ${oi === q.correct_index ? 'checked' : ''} />
          <input type="text" class="opt-text" value="${escapeAttr(opt)}" />
        </div>`
        )
        .join('')}
    </div>`
      )
      .join('') +
    '<div class="actions-row"><button class="btn" id="save-quiz">Save quiz</button><p class="muted" id="quiz-save-status"></p></div>';

  document.getElementById('save-quiz').addEventListener('click', async () => {
    const blocks = section.querySelectorAll('.quiz-q');
    const questions = Array.from(blocks).map((block, qi) => {
      const question = block.querySelector('.q-text').value;
      const optionInputs = Array.from(block.querySelectorAll('.opt-text'));
      const options = optionInputs.map((i) => i.value);
      const checked = block.querySelector(`input[name="correct-${qi}"]:checked`);
      const correct_index = checked ? Number(checked.value) : 0;
      const original = quiz.questions[qi];
      return { question, options, correct_index, explanation: original ? original.explanation : undefined };
    });
    await fetch(`/api/quizzes/${quiz.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions }),
    });
    document.getElementById('quiz-save-status').textContent = 'Saved ✓';
  });
}

async function loadGradebook(quiz) {
  const section = document.getElementById('gradebook-section');
  if (!quiz) {
    section.innerHTML = '';
    return;
  }
  const attempts = await fetch(`/api/lessons/${quiz.lesson_id}/attempts`).then((r) => r.json());
  section.innerHTML =
    '<p class="section-title">Gradebook</p>' +
    (attempts.length === 0
      ? '<p class="muted">No student attempts yet.</p>'
      : '<div class="card">' +
        attempts
          .map(
            (a) =>
              `<div class="gradebook-row"><span>${escapeHtml(a.student_name)}</span><span>${a.score}/${a.total} — ${new Date(a.created_at).toLocaleString()}</span></div>`
          )
          .join('') +
        '</div>');
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/"/g, '&quot;');
}

loadClasses().then(() => {
  const m = location.hash.match(/lesson-(\d+)/);
  if (m) openLesson(Number(m[1]));
});
