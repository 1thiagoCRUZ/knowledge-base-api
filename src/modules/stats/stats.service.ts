import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { addDays, todayIn } from '../../common/utils/date';
import { computeStreaks } from '../../common/utils/streak';
import { PomodoroSettingsService } from '../pomodoro/pomodoro-settings.service';

/** Quanto do histórico olhar para achar a maior sequência. */
const STREAK_WINDOW_DAYS = 365;
const toMinutes = (seconds: number) => Math.round(seconds / 60);

interface DailyRow {
  date: string;
  focusSeconds: number;
  flashcardReviews: number;
  topicsCompleted: number;
  notesReviewed: number;
}

/** Visão geral do estudo: foco, revisões, tópicos concluídos e sequência de dias. */
@Injectable()
export class StatsService {
  constructor(
    @InjectEntityManager() private readonly manager: EntityManager,
    private readonly settingsService: PomodoroSettingsService,
  ) {}

  async study(userId: number, days: number) {
    const { timezone } = await this.settingsService.get(userId);
    const today = todayIn(timezone);
    const since = addDays(today, -(days - 1));

    const [daily, activeDates, byPlan, byTag] = await Promise.all([
      this.manager.query<DailyRow[]>(
        `WITH
           focus AS (
             SELECT (s."startedAt" AT TIME ZONE $2)::date AS day,
                    SUM(s."durationSeconds")::int AS seconds
               FROM pomodoro_session s
              WHERE s."userId" = $1 AND s.type = 'focus'
              GROUP BY 1),
           reviews AS (
             SELECT "reviewedOn" AS day, COUNT(*)::int AS n
               FROM flashcard_review WHERE "userId" = $1 GROUP BY 1),
           topics AS (
             SELECT (t."completedAt" AT TIME ZONE $2)::date AS day, COUNT(*)::int AS n
               FROM study_topic t JOIN study_plan p ON p.id = t."planId"
              WHERE p."userId" = $1 AND t."completedAt" IS NOT NULL GROUP BY 1),
           notes AS (
             SELECT (a."lastReviewedAt" AT TIME ZONE $2)::date AS day, COUNT(*)::int AS n
               FROM article a
              WHERE a."userId" = $1 AND a."lastReviewedAt" IS NOT NULL GROUP BY 1)
         SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
                COALESCE(focus.seconds, 0) AS "focusSeconds",
                COALESCE(reviews.n, 0) AS "flashcardReviews",
                COALESCE(topics.n, 0) AS "topicsCompleted",
                COALESCE(notes.n, 0) AS "notesReviewed"
           FROM generate_series($3::date, $4::date, interval '1 day') AS d(day)
           LEFT JOIN focus ON focus.day = d.day::date
           LEFT JOIN reviews ON reviews.day = d.day::date
           LEFT JOIN topics ON topics.day = d.day::date
           LEFT JOIN notes ON notes.day = d.day::date
          ORDER BY d.day`,
        [userId, timezone, since, today],
      ),
      this.manager.query<{ date: string }[]>(
        `SELECT to_char(day, 'YYYY-MM-DD') AS date FROM (
           SELECT (s."startedAt" AT TIME ZONE $2)::date AS day
             FROM pomodoro_session s
            WHERE s."userId" = $1 AND s.type = 'focus' AND s.completed
           UNION SELECT "reviewedOn" FROM flashcard_review WHERE "userId" = $1
           UNION SELECT (t."completedAt" AT TIME ZONE $2)::date
             FROM study_topic t JOIN study_plan p ON p.id = t."planId"
            WHERE p."userId" = $1 AND t."completedAt" IS NOT NULL
           UNION SELECT (a."lastReviewedAt" AT TIME ZONE $2)::date
             FROM article a WHERE a."userId" = $1 AND a."lastReviewedAt" IS NOT NULL
         ) days WHERE day >= $3::date`,
        [userId, timezone, addDays(today, -STREAK_WINDOW_DAYS)],
      ),
      this.manager.query<{ id: number; title: string; seconds: number }[]>(
        `SELECT p.id, p.title, SUM(s."durationSeconds")::int AS seconds
           FROM pomodoro_session s
           JOIN study_topic t ON t.id = s."topicId"
           JOIN study_plan p ON p.id = t."planId" AND p."userId" = s."userId"
          WHERE s."userId" = $1 AND s.type = 'focus'
            AND (s."startedAt" AT TIME ZONE $2)::date >= $3::date
          GROUP BY p.id ORDER BY seconds DESC`,
        [userId, timezone, since],
      ),
      this.manager.query<
        { id: number; name: string; slug: string; seconds: number }[]
      >(
        `SELECT tag.id, tag.name, tag.slug, SUM(s."durationSeconds")::int AS seconds
           FROM pomodoro_session s
           JOIN article a ON a.id = s."articleId" AND a."userId" = s."userId"
                         AND a."deletedAt" IS NULL
           JOIN article_tags at ON at."articleId" = a.id
           JOIN tag ON tag.id = at."tagId" AND tag."userId" = s."userId"
          WHERE s."userId" = $1 AND s.type = 'focus'
            AND (s."startedAt" AT TIME ZONE $2)::date >= $3::date
          GROUP BY tag.id ORDER BY seconds DESC`,
        [userId, timezone, since],
      ),
    ]);

    const rows = daily.map((row) => ({
      date: row.date,
      focusMinutes: toMinutes(row.focusSeconds),
      flashcardReviews: row.flashcardReviews,
      topicsCompleted: row.topicsCompleted,
      notesReviewed: row.notesReviewed,
    }));
    const isActive = (row: (typeof rows)[number]) =>
      row.focusMinutes > 0 ||
      row.flashcardReviews > 0 ||
      row.topicsCompleted > 0 ||
      row.notesReviewed > 0;

    return {
      timezone,
      days,
      streak: computeStreaks(
        activeDates.map((row) => row.date),
        today,
      ),
      totals: {
        focusMinutes: rows.reduce((sum, r) => sum + r.focusMinutes, 0),
        flashcardReviews: rows.reduce((sum, r) => sum + r.flashcardReviews, 0),
        topicsCompleted: rows.reduce((sum, r) => sum + r.topicsCompleted, 0),
        notesReviewed: rows.reduce((sum, r) => sum + r.notesReviewed, 0),
        activeDays: rows.filter(isActive).length,
      },
      daily: rows,
      byPlan: byPlan.map((row) => ({
        id: row.id,
        title: row.title,
        focusMinutes: toMinutes(row.seconds),
      })),
      // Uma sessão conta para cada tag da nota estudada.
      byTag: byTag.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        focusMinutes: toMinutes(row.seconds),
      })),
    };
  }
}
