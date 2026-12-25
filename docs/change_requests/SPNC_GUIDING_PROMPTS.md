# DCR SPNC_GUIDING_PROMPTS — Câu hỏi gợi mở

Date:
2026-12-17

Status:
APPROVED_REQUIREMENT_AND_DESIGN_CHANGE

Approval Source:
Project Owner instruction recording the team's finalized scope

Scope:
- New specification: `docs/58_GUIDING_PROMPTS.md`
- Future implementation impact: student practice sessions, teacher problem authoring, teacher session observation and class/problem summaries, exam configuration, trace/event and retention policy.

Context:
SPNC needs a non-evaluative way to ask learners what they are thinking during practice and to let teachers review those responses alongside objective session evidence. The feature must not become automated tutoring, grading, or a judgment of learner understanding. In-session prompts are selected from prepared question banks; AI is never called while a student is working.

Approved Change:
- Show and record open-ended questions during practice sessions, with shared situation prompts and optional per-problem prompts prepared once during teacher authoring. AI may inspect only the problem statement and public sample tests; it must not receive hidden tests or learner data. Generated questions pass automatic filters and may be reviewed or hidden by the teacher.
- Add confidence (1–5) after each trial run or submission, expand the student planning note to include intended steps, and ask retrospective questions after submission or session end.
- Trigger questions only at the phases/events, cooldown, timing, display limits, skip behavior, and exam defaults specified in `docs/58_GUIDING_PROMPTS.md`.
- Record prompt lifecycle events and immutable session prompt/answer facts sufficient for teacher timeline playback and aggregate review.
- Teachers may review factual question/answer activity, contemporaneous code snapshots, confidence and objective attention evidence. The interface must not infer or state that a learner understands, misunderstands, is weak, or is cheating.
- Machine-scored questions (direction C) are excluded from V1; no prompt answer is stored as correct/incorrect.

Requirements and Ethical Invariants:
- Preserve NG2, NG3 and `REQ-SIGNAL-004`; this change does not relax or reinterpret them.
- Preserve PROJECT_RULES #20–22: no learner judgment from traces; show objective attention signals with evidence; teacher interprets evidence.
- Do not call AI during a learner session. Do not send learner data or hidden tests to AI.
- Display plain text safely; responses are not rendered as HTML or Markdown.
- Obtain school approval and consent from participating university students before collecting responses. Inform participants that teachers can read responses and that responses do not affect grades, anonymize analysis, and apply `docs/18_DATABASE_RETENTION_AND_CLEANUP.md` and `docs/45_RETENTION_PURGE.md`.

Compatibility Risks:
- New prompt and session-prompt persistence plus trace event types require additive migration/API work in a future implementation phase.
- Existing session playback must resolve the code snapshot associated with each prompt response without changing run/submission grading contracts.
- Per-exam opt-in must default off. Existing exams and sessions remain unchanged unless explicitly configured.
- Prompt filtering is a safety floor, not a guarantee that generated text is pedagogically appropriate; teacher review remains optional in V1 and hide controls must be available.

Resolved Pilot Decision:
- Pilot population: university students who are novice programmers.

Open Decisions (must be resolved during pilot planning, not guessed in implementation):
- Which class is the pilot class.
- Thresholds for factual “needs attention” lists; calibrate during the pilot and avoid diagnostic labels.

Out of Scope:
- Direction C: questions automatically scored by a machine.
- Correct/incorrect evaluation of prompt answers.
- AI feedback, hints, explanations, diagnosis, or conclusions about understanding.
- Any AI request during active student work.

Implementation Gate:
This DCR records the approved product change and design scope. Implementation must be separately planned against the acceptance contract in `docs/58_GUIDING_PROMPTS.md`, use additive migrations, enforce authorization server-side, and pass feature-specific tests before merge.
