export type OperationMode = 'multiply' | 'divide' | 'mixed';
export type Operation = 'multiply' | 'divide';

export interface SessionConfig {
  operation: OperationMode;
  tables: number[];
  length: number;
  soundOn: boolean;
}

export const DEFAULT_CONFIG: SessionConfig = {
  operation: 'mixed',
  tables: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  length: 15,
  soundOn: true,
};

export interface FactFamily {
  id: string;
  a: number;
  b: number;
  product: number;
}

export interface Attempt {
  submittedAnswer: number;
  correct: boolean;
  responseMs: number;
  hintUsedBefore: boolean;
}

export type QuestionStatus = 'pending' | 'correct' | 'assisted' | 'revealed';

export interface Question {
  factFamilyId: string;
  operation: Operation;
  /** Operands as presented: multiply => x × y; divide => dividend ÷ divisor. */
  x: number;
  y: number;
  prompt: string;
  answer: number;
  attempts: Attempt[];
  hintUsed: boolean;
  status: QuestionStatus;
}

export interface FactStats {
  factFamilyId: string;
  seen: number;
  correctFirstTry: number;
  misses: number;
  assisted: number;
  totalResponseMs: number;
  weight: number;
}

export interface RequeueEntry {
  factFamilyId: string;
  /** 1-based question position at/after which this fact may be served again. */
  availableAt: number;
}

export interface TableStats {
  table: number;
  attempts: number;
  totalResponseMs: number;
}

export interface Scheduler {
  families: FactFamily[];
  config: SessionConfig;
  stats: Record<string, FactStats>;
  /** Per-table timing for slow-table boosting (FR-019). */
  tableStats: Record<string, TableStats>;
  /** Every attempt's response time, for the session median. */
  responseTimes: number[];
  requeue: RequeueEntry[];
  /** Family ids to serve first, in order (retry-missed sessions). */
  initialQueue: string[];
  served: number;
  lastFamilyId: string | null;
  lastPrompt: string | null;
}

export type SessionState = 'configuring' | 'playing' | 'feedback' | 'complete';

export interface Session {
  config: SessionConfig;
  scheduler: Scheduler;
  questions: Question[];
  currentIndex: number;
  placedDigits: number[];
  /** Optional carry digits aligned to answer slots; ones slot always null. */
  carryDigits: (number | null)[];
  state: SessionState;
  startedAt: number;
  questionStartedAt: number;
}

export interface MissedFact {
  factFamilyId: string;
  label: string;
  correctAnswer: number;
}

export interface SlowFact {
  factFamilyId: string;
  label: string;
  averageResponseMs: number;
}

export interface TableAverage {
  table: number;
  attempts: number;
  averageResponseMs: number;
}

export interface SessionSummary {
  /** Mean attempt time across the session (FR-018); 0 when no attempts. */
  averageResponseMs: number;
  /** Per-table mean attempt times, slowest first. */
  tableAverages: TableAverage[];
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  missedFacts: MissedFact[];
  slowestFacts: SlowFact[];
  assistedCount: number;
}

export type Rng = () => number;
