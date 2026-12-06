export interface User {
  id: string;
  email: string;
  displayName: string | null;
  dailyMinutes: number;
  timezone: string;
  createdAt: string;
}

export interface Subject {
  id: string;
  name: string;
  color: string;
  cardCount: number;
  dueCount: number;
  createdAt: string;
}

export interface Card {
  id: string;
  subjectId: string;
  front: string;
  back: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewCard extends Card {
  subjectName: string;
  subjectColor: string;
}

export type Rating = 'again' | 'hard' | 'good' | 'easy';

export interface Budget {
  dailyMinutes: number;
  timezone: string;
  avgSecondsPerCard: number;
  dailyCardCapacity: number;
  reviewedToday: number;
  remainingToday: number;
}

export interface Task {
  id: string;
  subjectId: string | null;
  title: string;
  notes: string;
  plannedDate: string; // YYYY-MM-DD
  startTime: string | null; // HH:MM
  durationMinutes: number | null;
  completedAt: string | null;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  reviewDueAt: string | null;
  createdAt: string;
  subjectName: string | null;
  subjectColor: string | null;
}

export interface TaskPayload {
  title: string;
  notes: string;
  plannedDate: string;
  startTime: string | null;
  durationMinutes: number | null;
  subjectId: string | null;
  repeatWeeks?: number;
}

export interface Stats {
  totalCards: number;
  dueNow: number;
  matureCards: number;
  tasks: { plannedToday: number; doneToday: number; overdue: number; revisionsDue: number };
  streakDays: number;
  last7Days: { date: string; count: number }[];
  budget: Budget;
}
