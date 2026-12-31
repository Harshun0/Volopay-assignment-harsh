const params = new URLSearchParams(location.search);
const classId = Number(params.get('id'));

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function init() {
  if (!classId) {
    document.getElementById('class-heading').textContent = 'No class selected';
    return;
  }
  const classes = await fetch('/api/public/classes').then((r) => r.json());
  const cls = classes.find((c) => c.id === classId);
  document.getElementById('class-heading').textContent = cls ? cls.name : 'Class';

  const lessons = await fetch(`/api/public/classes/${classId}/lessons`).then((r) => r.json());
  const list = document.getElementById('lesson-list');
  if (lessons.length === 0) {
    list.innerHTML = '<div class="empty-state">No published lessons yet. Check back soon.</div>';
    return;
  }
  list.innerHTML = lessons
    .map((l) => `<li data-id="${l.id}"><span>${escapeHtml(l.title)}</span><span class="muted">Open →</span></li>`)
    .join('');
  list.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => openLesson(Number(li.dataset.id))));
}

async function openLesson(id) {
  const lesson = await fetch(`/api/public/lessons/${id}`).then((r) => r.json());
  const view = document.getElementById('lesson-view');
  view.innerHTML = `
    <div class="card">
      <h2>${escapeHtml(lesson.title)}</h2>
      <div class="lesson-content">${renderMarkdown(lesson.content_markdown)}</div>
    </div>
    <div id="quiz-area"></div>
  `;
  if (lesson.quiz) renderQuiz(lesson.quiz);
}

function renderQuiz(quiz) {
  const area = document.getElementById('quiz-area');
  area.innerHTML = `
    <div class="card" style="margin-top:20px;">
      <p class="section-title">Quiz</p>
      <input type="text" id="student-name" placeholder="Your name" style="padding:8px;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:16px;width:100%;" />
      <div class="quiz-take" id="quiz-take">
        ${quiz.questions
          .map(
            (q, qi) => `
          <div class="q-block" data-qi="${qi}">
            <strong>${qi + 1}. ${escapeHtml(q.question)}</strong>
            ${q.options
              .map(
                (opt, oi) => `<label><input type="radio" name="q-${qi}" value="${oi}" /> ${escapeHtml(opt)}</label>`
              )
              .join('')}
          </div>`
          )
          .join('')}
      </div>
      <div class="actions-row">
        <button class="btn" id="submit-quiz">Submit answers</button>
      </div>
      <div id="quiz-result"></div>
    </div>
  `;

  document.getElementById('submit-quiz').addEventListener('click', async () => {
    const blocks = area.querySelectorAll('.q-block');
    const answers = Array.from(blocks).map((block, qi) => {
      const checked = block.querySelector(`input[name="q-${qi}"]:checked`);
      return checked ? Number(checked.value) : -1;
    });
    const student_name = document.getElementById('student-name').value || 'Anonymous';
    const result = await fetch(`/api/public/quizzes/${quiz.id}/attempt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ student_name, answers }),
    }).then((r) => r.json());

    blocks.forEach((block, qi) => {
      const fb = result.feedback[qi];
      const chosen = answers[qi];
      block.querySelectorAll('label').forEach((label, oi) => {
        if (oi === fb.correct_index) label.classList.add('correct');
        else if (oi === chosen) label.classList.add('incorrect');
      });
    });

    document.getElementById('quiz-result').innerHTML = `<div class="score-banner">Score: ${result.score} / ${result.total}</div>`;
  });
}

init();
