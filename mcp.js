const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const store = require('./db');

function baseUrlFrom(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

function buildServer(baseUrl) {
  const server = new McpServer({ name: 'tutorbridge', version: '1.0.0' });

  server.registerTool(
    'list_classes',
    {
      title: 'List classes',
      description: 'List every class (subject/group) that already exists in TutorBridge, with how many lessons each has.',
      inputSchema: {},
    },
    async () => {
      const classes = store.listClasses();
      const withCounts = classes.map((c) => ({
        id: c.id,
        name: c.name,
        lesson_count: store.listLessonsByClass(c.id).length,
      }));
      return { content: [{ type: 'text', text: JSON.stringify(withCounts, null, 2) }] };
    }
  );

  server.registerTool(
    'list_lessons',
    {
      title: 'List lessons in a class',
      description: 'List lessons already drafted or published for a given class name, so you know what already exists before writing something new.',
      inputSchema: { class_name: z.string().describe('The class/subject name, e.g. "Grade 9 Algebra"') },
    },
    async ({ class_name }) => {
      const cls = store.findClassByName ? null : null; // placeholder not used
      const existing = store.listClasses().find((c) => c.name.toLowerCase() === class_name.toLowerCase());
      if (!existing) {
        return { content: [{ type: 'text', text: `No class named "${class_name}" yet. Create a lesson for it and it will be created automatically.` }] };
      }
      const lessons = store.listLessonsByClass(existing.id).map((l) => ({
        id: l.id,
        title: l.title,
        status: l.status,
        has_quiz: !!store.getQuizByLesson(l.id),
      }));
      return { content: [{ type: 'text', text: JSON.stringify(lessons, null, 2) }] };
    }
  );

  server.registerTool(
    'create_lesson',
    {
      title: 'Create a draft lesson',
      description:
        'Draft a new lesson for a class. The lesson is saved as a DRAFT in TutorBridge — the tutor will review, edit and publish it from their dashboard before students ever see it. Write content_markdown as a complete, ready-to-teach lesson (explanation, examples, a short summary).',
      inputSchema: {
        class_name: z.string().describe('The class/subject name, e.g. "Grade 9 Algebra". Created automatically if it does not exist yet.'),
        title: z.string().describe('Lesson title'),
        content_markdown: z.string().describe('Full lesson content, in markdown'),
      },
    },
    async ({ class_name, title, content_markdown }) => {
      const classId = store.getOrCreateClass(class_name);
      const lessonId = store.createLesson({ classId, title, contentMarkdown: content_markdown });
      return {
        content: [
          {
            type: 'text',
            text: `Draft lesson #${lessonId} ("${title}") created in class "${class_name}". The tutor can review and publish it here: ${baseUrl}/dashboard.html#lesson-${lessonId}`,
          },
        ],
      };
    }
  );

  server.registerTool(
    'update_lesson',
    {
      title: 'Revise a draft lesson',
      description: 'Rewrite the content of an existing lesson by its id. Only works while the lesson is still a draft or if the tutor asked for a revision; it does not re-publish it.',
      inputSchema: {
        lesson_id: z.number().describe('The lesson id, e.g. from list_lessons'),
        content_markdown: z.string().describe('The new full lesson content, in markdown'),
      },
    },
    async ({ lesson_id, content_markdown }) => {
      const lesson = store.getLesson(lesson_id);
      if (!lesson) return { content: [{ type: 'text', text: `No lesson with id ${lesson_id}.` }], isError: true };
      store.updateLesson(lesson_id, { title: lesson.title, contentMarkdown: content_markdown });
      return { content: [{ type: 'text', text: `Lesson #${lesson_id} updated.` }] };
    }
  );

  server.registerTool(
    'create_quiz',
    {
      title: 'Create a draft quiz for a lesson',
      description:
        'Attach a multiple-choice quiz to an existing lesson. Each question needs 2-6 options and a zero-based correct_index. Grading itself is done by TutorBridge, not by AI. Saved as a draft until the tutor publishes the lesson.',
      inputSchema: {
        lesson_id: z.number().describe('The lesson id to attach this quiz to'),
        questions: z
          .array(
            z.object({
              question: z.string(),
              options: z.array(z.string()).min(2).max(6),
              correct_index: z.number().int().min(0),
              explanation: z.string().optional(),
            })
          )
          .min(1)
          .describe('The quiz questions'),
      },
    },
    async ({ lesson_id, questions }) => {
      const lesson = store.getLesson(lesson_id);
      if (!lesson) return { content: [{ type: 'text', text: `No lesson with id ${lesson_id}.` }], isError: true };
      for (const q of questions) {
        if (q.correct_index >= q.options.length) {
          return { content: [{ type: 'text', text: `correct_index out of range for question: "${q.question}"` }], isError: true };
        }
      }
      const existing = store.getQuizByLesson(lesson_id);
      let quizId;
      if (existing) {
        store.updateQuiz(existing.id, questions);
        quizId = existing.id;
      } else {
        quizId = store.createQuiz({ lessonId: lesson_id, questions });
      }
      return {
        content: [
          {
            type: 'text',
            text: `Draft quiz #${quizId} with ${questions.length} question(s) saved for lesson #${lesson_id} ("${lesson.title}"). Review it here: ${baseUrl}/dashboard.html#lesson-${lesson_id}`,
          },
        ],
      };
    }
  );

  return server;
}

// Stateless mode: one transport+server per request, per MCP streamable-HTTP best practice.
async function handleMcpRequest(req, res) {
  const baseUrl = baseUrlFrom(req);
  const server = buildServer(baseUrl);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}

module.exports = { handleMcpRequest };
