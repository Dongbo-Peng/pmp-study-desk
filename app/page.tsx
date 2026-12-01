'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Check,
  CheckCircle2,
  CircleAlert,
  ClipboardPaste,
  Clock3,
  Download,
  Flame,
  Home as HomeIcon,
  Library,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { parsePastedQuestion } from '@/lib/question-parser';

type Letter = 'A' | 'B' | 'C' | 'D' | 'E';
type Question = {
  id: string;
  type: 'single' | 'multiple';
  prompt: string;
  options: Partial<Record<Letter, string>>;
  answers: Letter[];
  explanation: string;
  attempts: number;
  wrongCount: number;
  mastered: boolean;
  createdAt: number;
};
type View = 'home' | 'add' | 'bank' | 'practice';
type PracticeMode =
  | 'all'
  | 'wrong'
  | 'hard'
  | 'perfect'
  | 'wrong1'
  | 'wrong2'
  | 'wrong3plus';

const STORAGE_KEY = 'pmp-study-desk-v1';
const demoQuestions: Question[] = [
  {
    id: 'demo-1',
    type: 'single',
    prompt:
      '一个关键相关方对项目的新交付成果表示担忧。项目经理下一步应该怎么做？',
    options: {
      A: '立即更新项目进度计划',
      B: '查阅相关方参与计划并与其沟通',
      C: '要求发起人解决该问题',
      D: '将该相关方从沟通名单中移除',
    },
    answers: ['B'],
    explanation:
      '项目经理应先依据相关方参与计划了解其期望与参与策略，并通过沟通澄清担忧，而不是直接升级或变更计划。',
    attempts: 0,
    wrongCount: 0,
    mastered: false,
    createdAt: 1,
  },
  {
    id: 'demo-2',
    type: 'multiple',
    prompt:
      '在敏捷项目中，团队希望持续提高交付质量。项目经理应该采取哪些行动？（选择两项）',
    options: {
      A: '在每次迭代结束后开展回顾',
      B: '将全部测试留到项目结束时进行',
      C: '鼓励团队识别并消除流程障碍',
      D: '由项目经理单独决定改进措施',
      E: '冻结产品待办事项',
    },
    answers: ['A', 'C'],
    explanation:
      '回顾会议用于持续改进，团队共同识别和消除障碍能提升过程与质量。集中测试、单方面决策和冻结待办事项都不符合敏捷原则。',
    attempts: 0,
    wrongCount: 0,
    mastered: false,
    createdAt: 2,
  },
  {
    id: 'demo-3',
    type: 'multiple',
    prompt:
      '项目进入执行阶段后发生重大组织变更。为妥善应对，项目经理应该关注哪些方面？（选择三项）',
    options: {
      A: '重新评估相关方',
      B: '评估对项目目标的影响',
      C: '更新相关项目文件',
      D: '忽略变更直到下次阶段评审',
      E: '停止所有沟通',
    },
    answers: ['A', 'B', 'C'],
    explanation:
      '组织变更可能改变相关方、权力关系和项目约束，应重新评估相关方、分析影响，并更新项目文件。',
    attempts: 0,
    wrongCount: 0,
    mastered: false,
    createdAt: 3,
  },
];

type PracticeSession = { queue: string[]; index: number };
type PracticeSessions = Partial<Record<PracticeMode, PracticeSession>>;
const emptySession: PracticeSession = { queue: [], index: 0 };

function filterSession(session: PracticeSession, keep: (id: string) => boolean): PracticeSession {
  return {
    queue: session.queue.filter(keep),
    index: session.queue.slice(0, session.index).filter(keep).length,
  };
}

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

const blankOptions = (): Record<Letter, string> => ({
  A: '',
  B: '',
  C: '',
  D: '',
  E: '',
});
const sortLetters = (letters: Letter[]) => [...letters].sort();
const sameAnswers = (a: Letter[], b: Letter[]) =>
  JSON.stringify(sortLetters(a)) === JSON.stringify(sortLetters(b));
const allowedLetters = (type: Question['type']): Letter[] =>
  type === 'single' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

function normalizeQuestion(question: Question): Question {
  const letters = allowedLetters(question.type);
  const options = Object.fromEntries(
    letters.map((letter) => [letter, question.options?.[letter] || '']),
  ) as Partial<Record<Letter, string>>;
  return {
    ...question,
    options,
    answers: question.answers.filter((answer) => letters.includes(answer)),
  };
}

export default function Home() {
  const [questions, setQuestions] = useState<Question[]>(demoQuestions);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>('home');
  const [mode, setMode] = useState<PracticeMode>('all');
  const [sessions, setSessions] = useState<PracticeSessions>({});
  const { queue, index } = sessions[mode] ?? emptySession;
  function canResumeMode(practiceMode: PracticeMode) {
    const session = sessions[practiceMode];
    return !!session && session.index < session.queue.length;
  }
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const data = JSON.parse(saved);
        if (Array.isArray(data.questions)) {
          const loadedQuestions = data.questions.map(normalizeQuestion);
          setQuestions(loadedQuestions);
          const savedMode = data.session?.mode || 'all';
          const stored: PracticeSessions = { [savedMode]: data.session, ...data.sessions };
          const restored: PracticeSessions = {};
          const validIds = new Set(loadedQuestions.map((question) => question.id));
          for (const practiceMode of Object.keys(stored) as PracticeMode[]) {
            const saved = stored[practiceMode];
            if (Array.isArray(saved?.queue)) {
              restored[practiceMode] = filterSession(
                { queue: saved.queue, index: Math.max(0, Number(saved.index) || 0) },
                (id) => validIds.has(id),
              );
            }
          }
          setSessions(restored);
          setMode(savedMode);
        }
      } catch {
        /* keep demo data */
      }
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ questions, session: { queue, index, mode }, sessions }),
    );
  }, [questions, queue, index, mode, ready, sessions]);

  const stats = useMemo(() => {
    const attempts = questions.reduce((sum, q) => sum + q.attempts, 0);
    const wrong = questions.reduce((sum, q) => sum + q.wrongCount, 0);
    const pending = questions.filter(
      (q) => q.wrongCount > 0 && !q.mastered,
    ).length;
    return {
      attempts,
      accuracy: attempts
        ? Math.round(((attempts - wrong) / attempts) * 100)
        : 0,
      pending,
      groups: {
        perfect: questions.filter((q) => q.attempts > 0 && q.wrongCount === 0)
          .length,
        wrong1: questions.filter((q) => q.wrongCount === 1).length,
        wrong2: questions.filter((q) => q.wrongCount === 2).length,
        wrong3plus: questions.filter((q) => q.wrongCount >= 3).length,
      },
    };
  }, [questions]);

  function openPractice(practiceMode: PracticeMode, session: PracticeSession) {
    setSessions((saved) => ({ ...saved, [practiceMode]: session }));
    setMode(practiceMode);
    setView('practice');
  }

  function startPractice(nextMode: PracticeMode) {
    const previous = sessions[nextMode];
    if (previous && canResumeMode(nextMode)) {
      openPractice(nextMode, previous);
      return;
    }
    const candidates = questions.filter((q) => {
      switch (nextMode) {
        case 'wrong': return q.wrongCount > 0 && !q.mastered;
        case 'hard': return q.wrongCount > 0;
        case 'perfect': return q.attempts > 0 && q.wrongCount === 0;
        case 'wrong1': return q.wrongCount === 1;
        case 'wrong2': return q.wrongCount === 2;
        case 'wrong3plus': return q.wrongCount >= 3;
        default: return true;
      }
    });
    shuffle(candidates);
    if (nextMode === 'hard') candidates.sort((a, b) => b.wrongCount - a.wrongCount);
    openPractice(nextMode, { queue: candidates.map((q) => q.id), index: 0 });
  }

  function startPracticeAt(questionNumber: number) {
    const question = questions[questionNumber - 1];
    if (!question) return;
    const saved = sessions.all;
    if (saved && canResumeMode('all')) {
      const position = saved.queue.indexOf(question.id);
      const queue = position === -1 ? [...saved.queue, question.id] : saved.queue;
      openPractice('all', { queue, index: position === -1 ? saved.queue.length : position });
      return;
    }
    const remaining = shuffle(questions.filter((q) => q.id !== question.id).map((q) => q.id));
    openPractice('all', { queue: [question.id, ...remaining], index: 0 });
  }

  function deleteQuestion(id: string) {
    setQuestions((items) => items.filter((q) => q.id !== id));
    setSessions((saved) => {
      const updated: PracticeSessions = {};
      for (const practiceMode of Object.keys(saved) as PracticeMode[]) {
        const session = saved[practiceMode];
        if (session) updated[practiceMode] = filterSession(session, (questionId) => questionId !== id);
      }
      return updated;
    });
  }

  function saveQuestion(question: Question) {
    const normalized = normalizeQuestion(question);
    setQuestions((items) =>
      editingId
        ? items.map((q) => (q.id === editingId ? normalized : q))
        : [...items, normalized],
    );
    setEditingId(null);
    setView('bank');
  }

  function replaceQuestions(raw: string) {
    const parsed = JSON.parse(raw);
    const imported = Array.isArray(parsed) ? parsed : parsed?.questions;
    if (!Array.isArray(imported) || imported.length === 0)
      throw new Error('备份中没有题目');
    const valid = imported
      .filter(
        (q) =>
          (q?.type === 'single' || q?.type === 'multiple') &&
          typeof q.prompt === 'string' &&
          q.options &&
          Array.isArray(q.answers) &&
          typeof q.explanation === 'string',
      )
      .map((q, i) =>
        normalizeQuestion({
          ...q,
          id: typeof q.id === 'string' ? q.id : `imported-${Date.now()}-${i}`,
          attempts: Number.isFinite(q.attempts) ? q.attempts : 0,
          wrongCount: Number.isFinite(q.wrongCount) ? q.wrongCount : 0,
          mastered: Boolean(q.mastered),
          createdAt: Number.isFinite(q.createdAt)
            ? q.createdAt
            : Date.now() + i,
        }),
      );
    if (!valid.length) throw new Error('备份格式不正确');
    setQuestions(valid);
    setSessions({});
    return valid.length;
  }

  function finishAnswer(id: string, correct: boolean) {
    setQuestions((items) =>
      items.map((q) =>
        q.id !== id
          ? q
          : {
              ...q,
              attempts: q.attempts + 1,
              wrongCount: q.wrongCount + (correct ? 0 : 1),
              mastered:
                correct && (mode === 'wrong' || q.wrongCount > 0)
                  ? true
                  : correct
                    ? q.mastered
                    : false,
            },
      ),
    );
  }

  const current = questions.find((q) => q.id === queue[index]);
  return (
    <main className="min-h-screen bg-background text-foreground">
      <AppHeader
        view={view}
        setView={setView}
        onAdd={() => {
          setEditingId(null);
          setView('add');
        }}
      />
      {view === 'home' && (
        <Dashboard
          questions={questions}
          stats={stats}
          canResume={queue.length > 0 && index < queue.length}
          resumeLabel={
            queue.length > 0 && index < queue.length
              ? `继续第 ${index + 1} / ${queue.length} 题`
              : ''
          }
          startPractice={startPractice} canResumeMode={canResumeMode}
          resumePractice={() => startPractice(mode)}
          startPracticeAt={startPracticeAt}
          setView={setView}
        />
      )}
      {view === 'add' && (
        <QuestionForm
          initial={
            editingId ? questions.find((q) => q.id === editingId) : undefined
          }
          onSave={saveQuestion}
          onCancel={() => {
            setEditingId(null);
            setView('bank');
          }}
        />
      )}
      {view === 'bank' && (
        <QuestionBank
          questions={questions}
          onAdd={() => {
            setEditingId(null);
            setView('add');
          }}
          onEdit={(id) => {
            setEditingId(id);
            setView('add');
          }}
          onDelete={deleteQuestion}
          onStartAt={(id) =>
            startPracticeAt(questions.findIndex((q) => q.id === id) + 1)
          }
          onReplace={replaceQuestions}
        />
      )}
      {view === 'practice' && (
        <Practice
          question={current}
          index={index}
          total={queue.length}
          mode={mode}
          onAnswer={finishAnswer}
          onNext={() => setSessions((saved) => ({ ...saved, [mode]: { queue, index: index + 1 } }))}
          onExit={() => setView('home')}
          onRestartWrong={() => startPractice('wrong')}
        />
      )}
      <footer className="mx-auto max-w-7xl px-5 pb-8 pt-3 text-center text-xs text-muted-foreground sm:px-8">
        题库与进度仅保存在当前浏览器 · 请勿在无痕模式中长期使用
      </footer>
    </main>
  );
}

function AppHeader({
  view,
  setView,
  onAdd,
}: {
  view: View;
  setView: (v: View) => void;
  onAdd: () => void;
}) {
  const nav = [
    { id: 'home' as View, label: '学习概览', icon: HomeIcon },
    { id: 'bank' as View, label: '我的题库', icon: Library },
  ];
  return (
    <header className="sticky top-0 z-20 border-b border-border/70 bg-card/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-5 py-3 sm:px-8">
        <button
          onClick={() => setView('home')}
          className="mr-auto flex items-center gap-3 text-left"
        >
          <span className="grid size-10 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <BookOpenCheck className="size-5" />
          </span>
          <div className="hidden sm:block">
            <p className="font-bold tracking-tight">PMP 学习台</p>
            <p className="text-[11px] text-muted-foreground">
              把错题练成得分题
            </p>
          </div>
        </button>
        <nav className="flex items-center gap-1">
          {nav.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant={view === id ? 'secondary' : 'ghost'}
              onClick={() => setView(id)}
            >
              <Icon className="size-4" />
              <span className="hidden sm:inline">{label}</span>
            </Button>
          ))}
        </nav>
        <Button onClick={onAdd}>
          <Plus className="size-4" />
          <span className="hidden sm:inline">录入新题</span>
        </Button>
      </div>
    </header>
  );
}

function Dashboard({
  questions,
  stats,
  canResume,
  resumeLabel,
  startPractice,
  canResumeMode,
  resumePractice,
  startPracticeAt,
  setView,
}: {
  questions: Question[];
  stats: {
    attempts: number;
    accuracy: number;
    pending: number;
    groups: Record<'perfect' | 'wrong1' | 'wrong2' | 'wrong3plus', number>;
  };
  canResume: boolean;
  resumeLabel: string;
  startPractice: (m: PracticeMode) => void; canResumeMode: (m: PracticeMode) => boolean;
  resumePractice: () => void;
  startPracticeAt: (questionNumber: number) => void;
  setView: (v: View) => void;
}) {
  const [startNumber, setStartNumber] = useState(1);
  return (
    <section className="mx-auto max-w-7xl px-5 py-7 sm:px-8 sm:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="eyebrow">学习概览</span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            今天，再攻克一组题
          </h1>
          <p className="mt-2 text-muted-foreground">
            每次提交后立即查看答案和解析，让知识点记得更牢。
          </p>
        </div>
        {canResume && (
          <Button variant="outline" size="lg" onClick={resumePractice}>
            <RotateCcw />
            {resumeLabel}
          </Button>
        )}
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.45fr_.8fr]">
        <article className="rounded-[28px] border bg-card p-6 shadow-[0_18px_60px_-36px_rgba(25,67,57,.35)] sm:p-8">
          <div className="rounded-[22px] border border-primary/15 bg-primary/[.045] p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground">
                <Target />
              </span>
              <div>
                <p className="text-sm font-semibold text-primary">推荐练习</p>
                <h2 className="mt-1 text-xl font-bold">
                  优先练习最容易出错的题目
                </h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  按错误次数从高到低排列，集中突破薄弱点。
                </p>
              </div>
            </div>
            <Button
              size="lg"
              className="mt-6 min-h-11 w-full sm:w-auto"
              disabled={!stats.pending && !canResumeMode('hard')}
              onClick={() => startPractice('hard')}
            >
              <Flame />
              开始高频错题练习
            </Button>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button
              onClick={() => startPractice('all')}
              disabled={!questions.length}
              className="action-card"
            >
              <span className="icon-chip">
                <BookOpenCheck />
              </span>
              <span>
                <strong>全部题目</strong>
                <small>{questions.length} 道题，随机练习</small>
              </span>
              <ArrowRight />
            </button>
            <button
              onClick={() => startPractice('wrong')}
              disabled={!stats.pending && !canResumeMode('wrong')}
              className="action-card"
            >
              <span className="icon-chip warm">
                <CircleAlert />
              </span>
              <span>
                <strong>只做错题</strong>
                <small>{stats.pending} 道待攻克</small>
              </span>
              <ArrowRight />
            </button>
          </div>
          <div className="mt-5 rounded-[20px] border bg-background p-4 sm:flex sm:items-center sm:justify-between sm:gap-5">
            <div>
              <p className="font-semibold">从指定题号开始</p>
              <p className="mt-1 text-sm text-muted-foreground">
                退出、删题或想优先练后面的题时，可直接跳到对应题号。
              </p>
            </div>
            <div className="mt-3 flex items-center gap-2 sm:mt-0">
              <Input
                aria-label="开始题号"
                type="number"
                min={1}
                max={Math.max(questions.length, 1)}
                value={startNumber}
                onChange={(e) => setStartNumber(Number(e.target.value))}
                className="h-11 w-24 bg-card text-center"
              />
              <span className="shrink-0 text-sm text-muted-foreground">
                / {questions.length}
              </span>
              <Button
                disabled={
                  !questions.length ||
                  startNumber < 1 ||
                  startNumber > questions.length
                }
                onClick={() => startPracticeAt(startNumber)}
              >
                <Play />
                开始
              </Button>
            </div>
          </div>
          <div className="mt-5">
            <div className="mb-3">
              <p className="font-semibold">按答题表现刷题</p>
              <p className="mt-1 text-sm text-muted-foreground">
                题目会根据累计答题情况自动归组。
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <PerformanceGroup
                label="始终答对"
                description="做过且从未答错"
                count={stats.groups.perfect} resumable={canResumeMode('perfect')}
                tone="good"
                onClick={() => startPractice('perfect')}
              />
              <PerformanceGroup
                label="错 1 次"
                description="累计答错一次"
                count={stats.groups.wrong1} resumable={canResumeMode('wrong1')}
                onClick={() => startPractice('wrong1')}
              />
              <PerformanceGroup
                label="错 2 次"
                description="累计答错两次"
                count={stats.groups.wrong2} resumable={canResumeMode('wrong2')}
                tone="warm"
                onClick={() => startPractice('wrong2')}
              />
              <PerformanceGroup
                label="错 3 次及以上"
                description="优先强化薄弱题"
                count={stats.groups.wrong3plus} resumable={canResumeMode('wrong3plus')}
                tone="hot"
                onClick={() => startPractice('wrong3plus')}
              />
            </div>
          </div>
        </article>
        <aside className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
          {canResume && (
            <button
              onClick={resumePractice}
              className="rounded-[22px] border border-primary/20 bg-primary/[.055] p-5 text-left transition hover:border-primary/40 sm:col-span-3 lg:col-span-1"
            >
              <span className="mb-3 grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
                <RotateCcw />
              </span>
              <p className="font-bold">{resumeLabel}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                接着上次的位置继续
              </p>
            </button>
          )}
          <Stat icon={<Library />} value={questions.length} label="题库题目" />
          <Stat icon={<Target />} value={stats.pending} label="待攻克题" warm />
          <Stat
            icon={<CheckCircle2 />}
            value={`${stats.accuracy}%`}
            label={`${stats.attempts} 次作答的正确率`}
          />
          <Button
            variant="outline"
            className="min-h-11 sm:col-span-3 lg:col-span-1"
            onClick={() => setView('bank')}
          >
            管理我的题库
          </Button>
        </aside>
      </div>
    </section>
  );
}

function PerformanceGroup({
  label,
  description,
  count,
  resumable,
  tone,
  onClick,
}: {
  label: string;
  description: string;
  count: number;
  resumable: boolean;
  tone?: 'good' | 'warm' | 'hot';
  onClick: () => void;
}) {
  const colors =
    tone === 'good'
      ? 'bg-emerald-50 text-emerald-700'
      : tone === 'hot'
        ? 'bg-rose-50 text-rose-700'
        : tone === 'warm'
          ? 'bg-amber-50 text-amber-700'
          : 'bg-secondary text-primary';
  return (
    <button
      disabled={!count && !resumable}
      onClick={onClick}
      className="flex min-h-24 items-center gap-4 rounded-[18px] border bg-card p-4 text-left transition hover:border-primary/35 hover:shadow-sm disabled:cursor-not-allowed disabled:opacity-45"
    >
      <span
        className={`grid size-12 shrink-0 place-items-center rounded-2xl text-xl font-bold ${colors}`}
      >
        {count}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block">{label}</strong>
        <small className="mt-1 block text-sm text-muted-foreground">
          {description}
        </small>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function Stat({
  icon,
  value,
  label,
  warm,
}: {
  icon: React.ReactNode;
  value: string | number;
  label: string;
  warm?: boolean;
}) {
  return (
    <div className="rounded-[22px] border bg-card p-5">
      <span
        className={`mb-5 grid size-9 place-items-center rounded-xl ${warm ? 'bg-amber-100 text-amber-700' : 'bg-secondary text-primary'}`}
      >
        {icon}
      </span>
      <p className="text-3xl font-bold">{value}</p>
      <p className="mt-1 text-sm text-muted-foreground">{label}</p>
    </div>
  );
}

function QuestionForm({
  initial,
  onSave,
  onCancel,
}: {
  initial?: Question;
  onSave: (q: Question) => void;
  onCancel: () => void;
}) {
  const [type, setType] = useState<'single' | 'multiple'>(
    initial?.type || 'single',
  );
  const [prompt, setPrompt] = useState(initial?.prompt || '');
  const [options, setOptions] = useState<Record<Letter, string>>({
    ...blankOptions(),
    ...initial?.options,
  });
  const [answers, setAnswers] = useState<Letter[]>(initial?.answers || []);
  const [explanation, setExplanation] = useState(initial?.explanation || '');
  const [bulk, setBulk] = useState('');
  const [message, setMessage] = useState('');
  const letters: Letter[] =
    type === 'single' ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

  function switchType(next: 'single' | 'multiple') {
    setType(next);
    setAnswers([]);
    setMessage('');
  }
  function toggleAnswer(letter: Letter) {
    setAnswers((now) =>
      type === 'single'
        ? [letter]
        : now.includes(letter)
          ? now.filter((x) => x !== letter)
          : now.length < 3
            ? [...now, letter]
            : now,
    );
  }
  function parseBulk() {
    const parsed = parsePastedQuestion(bulk);
    setType(parsed.type);
    setPrompt(parsed.prompt);
    setOptions(parsed.options);
    setAnswers(parsed.answers);
    setExplanation(parsed.explanation);
    const expectedOptions = parsed.type === 'single' ? 4 : 5;
    const complete =
      parsed.prompt &&
      parsed.optionCount === expectedOptions &&
      parsed.answers.length > 0 &&
      parsed.explanation;
    setMessage(
      complete
        ? `识别成功：${parsed.type === 'single' ? '单选题' : '多选题'}、${parsed.optionCount} 个选项、答案 ${parsed.answers.join('、')}，请检查后保存。`
        : `已识别题干、${parsed.optionCount} 个选项和${parsed.answers.length ? `答案 ${parsed.answers.join('、')}` : '答案未识别'}；请检查缺失内容。`,
    );
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const required = type === 'single' ? 4 : 5;
    const validAnswerCount =
      type === 'single'
        ? answers.length === 1
        : answers.length === 2 || answers.length === 3;
    if (
      !prompt.trim() ||
      letters.some((l) => !options[l].trim()) ||
      !validAnswerCount ||
      !explanation.trim()
    ) {
      setMessage(`请完整填写题目、${required} 个选项、正确答案和解析。`);
      return;
    }
    const cleanOptions = Object.fromEntries(
      letters.map((letter) => [letter, options[letter].trim()]),
    ) as Partial<Record<Letter, string>>;
    onSave({
      id: initial?.id || crypto.randomUUID(),
      type,
      prompt: prompt.trim(),
      options: cleanOptions,
      answers: sortLetters(answers),
      explanation: explanation.trim(),
      attempts: initial?.attempts || 0,
      wrongCount: initial?.wrongCount || 0,
      mastered: initial?.mastered || false,
      createdAt: initial?.createdAt || Date.now(),
    });
  }
  return (
    <section className="mx-auto max-w-5xl px-5 py-7 sm:px-8 sm:py-10">
      <button
        onClick={onCancel}
        className="mb-5 flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft />
        返回题库
      </button>
      <div className="mb-7">
        <span className="eyebrow">{initial ? '编辑题目' : '添加题目'}</span>
        <h1 className="mt-2 text-3xl font-bold tracking-tight">
          复制粘贴，快速建立题库
        </h1>
      </div>
      {!initial && (
        <div className="mb-6 rounded-[24px] border bg-card p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <ClipboardPaste className="mt-1 text-primary" />
            <div className="flex-1">
              <h2 className="font-bold">智能粘贴整道题</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                可直接粘贴考试页面内容，支持选项字母和内容分行、正确答案、你的答案及解析等常见格式。
              </p>
              <Textarea
                value={bulk}
                onChange={(e) => setBulk(e.target.value)}
                className="mt-4 min-h-40 bg-background"
                placeholder={
                  '单选题\n/1分\n项目经理首先应该做什么？\nA\n更新风险登记册\nB\n与团队沟通\nC\n上报发起人\nD\n忽略问题\n正确答案：B\n你的答案：D\n解析\n先沟通并了解实际情况。'
                }
              />
              <Button
                type="button"
                variant="secondary"
                className="mt-3"
                onClick={parseBulk}
              >
                <ClipboardPaste />
                识别并填入
              </Button>
            </div>
          </div>
        </div>
      )}
      <form
        onSubmit={submit}
        className="rounded-[28px] border bg-card p-5 sm:p-8"
      >
        <div className="mb-6">
          <label className="field-label">题型</label>
          <div className="mt-2 grid max-w-md grid-cols-2 rounded-xl bg-muted p-1">
            <button
              type="button"
              onClick={() => switchType('single')}
              className={`type-tab ${type === 'single' ? 'active' : ''}`}
            >
              单选题 · 4项选1
            </button>
            <button
              type="button"
              onClick={() => switchType('multiple')}
              className={`type-tab ${type === 'multiple' ? 'active' : ''}`}
            >
              多选题 · 5项选2/3
            </button>
          </div>
        </div>
        <label className="field-label">题目</label>
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="mt-2 min-h-28"
          placeholder="粘贴题目正文"
        />
        <div className="mt-6 space-y-3">
          <label className="field-label">备选答案</label>
          {letters.map((letter) => (
            <div key={letter} className="grid grid-cols-[46px_1fr] gap-3">
              <button
                type="button"
                aria-label={`设为正确答案 ${letter}`}
                onClick={() => toggleAnswer(letter)}
                className={`answer-key ${answers.includes(letter) ? 'selected' : ''}`}
              >
                {answers.includes(letter) ? <Check /> : letter}
              </button>
              <Input
                value={options[letter]}
                onChange={(e) =>
                  setOptions({ ...options, [letter]: e.target.value })
                }
                className="h-11 bg-background"
                placeholder={`${letter} 选项内容`}
              />
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          点击左侧字母标记正确答案。
          {type === 'multiple' &&
            `当前选择 ${answers.length} 项，须选择 2 项或 3 项。`}
        </p>
        <div className="mt-6">
          <label className="field-label">答案解析</label>
          <Textarea
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            className="mt-2 min-h-32"
            placeholder="粘贴答案解析，说明为什么正确以及其他选项的问题"
          />
        </div>
        {message && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            {message}
          </p>
        )}
        <div className="mt-7 flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={onCancel}>
            取消
          </Button>
          <Button type="submit" size="lg">
            <Save />
            保存题目
          </Button>
        </div>
      </form>
    </section>
  );
}

function QuestionBank({
  questions,
  onAdd,
  onEdit,
  onDelete,
  onStartAt,
  onReplace,
}: {
  questions: Question[];
  onAdd: () => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onStartAt: (id: string) => void;
  onReplace: (raw: string) => number;
}) {
  const [backup, setBackup] = useState('');
  const [backupMessage, setBackupMessage] = useState('');
  function downloadBackup() {
    const blob = new Blob([JSON.stringify({ questions }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pmp题库备份-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  function importBackup() {
    try {
      const count = onReplace(backup);
      setBackup('');
      setBackupMessage(`已恢复 ${count} 道题。`);
    } catch {
      setBackupMessage('无法识别该备份，请确认粘贴了完整的题库备份内容。');
    }
  }
  return (
    <section className="mx-auto max-w-5xl px-5 py-7 sm:px-8 sm:py-10">
      <div className="mb-7 flex items-end justify-between gap-4">
        <div>
          <span className="eyebrow">我的题库</span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">
            共 {questions.length} 道题
          </h1>
        </div>
        <Button onClick={onAdd}>
          <Plus />
          继续录题
        </Button>
      </div>
      <details className="mb-5 rounded-[20px] border bg-card p-4">
        <summary className="cursor-pointer font-semibold">
          题库备份与迁移
        </summary>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">
          题目仅保存在当前浏览器。建议定期下载备份；更换设备或网址时，可粘贴备份内容恢复。
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="outline" onClick={downloadBackup}>
            <Download />
            下载题库备份
          </Button>
        </div>
        <Textarea
          aria-label="粘贴题库备份"
          value={backup}
          onChange={(e) => setBackup(e.target.value)}
          className="mt-4 min-h-28 bg-background"
          placeholder="在这里粘贴题库备份内容"
        />
        <Button
          className="mt-3"
          disabled={!backup.trim()}
          onClick={importBackup}
        >
          <Upload />
          替换并恢复题库
        </Button>
        {backupMessage && (
          <p className="mt-3 text-sm font-medium text-primary">
            {backupMessage}
          </p>
        )}
      </details>
      {questions.length === 0 ? (
        <div className="empty-state">
          <Library />
          <h2>题库还是空的</h2>
          <p>添加第一道题，开始你的 PMP 学习。</p>
          <Button onClick={onAdd}>录入新题</Button>
        </div>
      ) : (
        <div className="space-y-3">
          {questions.map((q, i) => (
            <article key={q.id} className="rounded-[22px] border bg-card p-5">
              <div className="flex items-start gap-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted text-sm font-bold">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="tag">
                      {q.type === 'single'
                        ? '单选题'
                        : `多选题 · ${q.answers.length}项`}
                    </span>
                    {q.wrongCount > 0 && (
                      <span className="tag wrong">错过 {q.wrongCount} 次</span>
                    )}
                    {q.mastered && <span className="tag mastered">已攻克</span>}
                  </div>
                  <h2 className="line-clamp-2 font-semibold leading-7">
                    {q.prompt}
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    正确答案：{q.answers.join('、')} · 已作答 {q.attempts} 次
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`从第 ${i + 1} 题开始练习`}
                    title="从本题开始"
                    onClick={() => onStartAt(q.id)}
                  >
                    <Play />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="编辑题目"
                    onClick={() => onEdit(q.id)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="删除题目"
                    onClick={() => {
                      if (confirm('确定删除这道题吗？')) onDelete(q.id);
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function Practice({
  question,
  index,
  total,
  mode,
  onAnswer,
  onNext,
  onExit,
  onRestartWrong,
}: {
  question?: Question;
  index: number;
  total: number;
  mode: PracticeMode;
  onAnswer: (id: string, correct: boolean) => void;
  onNext: () => void;
  onExit: () => void;
  onRestartWrong: () => void;
}) {
  const [selected, setSelected] = useState<Letter[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const startedAt = useRef(Date.now());
  useEffect(() => {
    startedAt.current = Date.now();
    setSelected([]);
    setSubmitted(false);
    setCorrect(false);
    setElapsedSeconds(0);
  }, [question?.id]);
  useEffect(() => {
    if (!question || submitted) return;
    const timer = window.setInterval(
      () =>
        setElapsedSeconds(
          Math.floor((Date.now() - startedAt.current) / 1000),
        ),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [question?.id, submitted]);
  if (!question)
    return (
      <section className="mx-auto max-w-3xl px-5 py-12 sm:px-8">
        <div className="empty-state">
          <CheckCircle2 className="text-primary" />
          <h1>{total ? '本轮练习完成' : '目前没有符合条件的题目'}</h1>
          <p>
            {total
              ? '做得好！可以继续只做错题，直到全部攻克。'
              : '先去做一轮全部题目，错题会自动收集在这里。'}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button variant="outline" onClick={onExit}>
              返回概览
            </Button>
            {total > 0 && (
              <Button onClick={onRestartWrong}>继续攻克错题</Button>
            )}
          </div>
        </div>
      </section>
    );
  const letters = allowedLetters(question.type);
  const need = question.type === 'single' ? 1 : question.answers.length;
  function choose(letter: Letter) {
    if (submitted) return;
    setSelected((now) =>
      question.type === 'single'
        ? [letter]
        : now.includes(letter)
          ? now.filter((x) => x !== letter)
          : now.length < need
            ? [...now, letter]
            : now,
    );
  }
  function submit() {
    const ok = sameAnswers(selected, question.answers);
    setElapsedSeconds(Math.floor((Date.now() - startedAt.current) / 1000));
    setCorrect(ok);
    setSubmitted(true);
    onAnswer(question.id, ok);
  }
  return (
    <section className="mx-auto max-w-4xl px-5 py-7 sm:px-8 sm:py-10">
      <div className="mb-5 flex items-center justify-between">
        <button
          onClick={onExit}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <X />
          退出并保存
        </button>
        <div className="flex items-center gap-3">
          <span
            className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${submitted ? 'bg-secondary text-primary' : 'bg-amber-50 text-amber-700'}`}
            aria-live="polite"
          >
            <Clock3 className="size-4" />
            {elapsedSeconds} 秒
          </span>
          <span className="shrink-0 text-sm font-semibold">
            {index + 1} / {total}
          </span>
        </div>
      </div>
      <Progress
        value={total ? ((index + 1) / total) * 100 : 0}
        className="mb-6"
      />
      <article className="rounded-[28px] border bg-card p-5 shadow-[0_18px_60px_-40px_rgba(25,67,57,.35)] sm:p-8">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="tag">
            {question.type === 'single' ? '单选题' : '多选题'}
          </span>
          <span className="text-sm text-muted-foreground">
            {question.type === 'single' ? '请选择 1 项' : `请选择 ${need} 项`}
          </span>
          {mode === 'hard' && (
            <span className="tag wrong">
              <Flame />
              高频错题
            </span>
          )}
        </div>
        <h1 className="text-xl font-bold leading-9 sm:text-2xl">
          {question.prompt}
        </h1>
        <div className="mt-7 space-y-3">
          {letters.map((letter) => {
            const picked = selected.includes(letter);
            const isAnswer = question.answers.includes(letter);
            const state = submitted
              ? isAnswer
                ? 'correct'
                : picked
                  ? 'incorrect'
                  : ''
              : picked
                ? 'picked'
                : '';
            return (
              <button
                key={letter}
                disabled={submitted}
                onClick={() => choose(letter)}
                className={`option-row ${state}`}
              >
                <span className="option-letter">{letter}</span>
                <span className="flex-1 text-left">
                  {question.options[letter]}
                </span>
                {submitted && isAnswer && <CheckCircle2 />}
                {submitted && picked && !isAnswer && <X />}
              </button>
            );
          })}
        </div>
        {!submitted ? (
          <div className="mt-7 flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              已选择 {selected.length} / {need} 项
            </p>
            <Button
              size="lg"
              className="min-w-28"
              disabled={selected.length !== need}
              onClick={submit}
            >
              提交答案
            </Button>
          </div>
        ) : (
          <div className={`feedback ${correct ? 'success' : 'error'}`}>
            <div className="flex items-center gap-3">
              {correct ? <CheckCircle2 /> : <CircleAlert />}
              <div>
                <p className="font-bold">
                  {correct
                    ? '回答正确'
                    : `回答有误，正确答案是 ${question.answers.join('、')}`}
                </p>
                  <p className="mt-1 text-sm opacity-80">
                    本题用时 {elapsedSeconds} 秒 ·{' '}
                    {correct && question.wrongCount > 0
                    ? '这道错题已被标记为“已攻克”。'
                    : '查看解析，加深理解。'}
                </p>
              </div>
            </div>
            <div className="mt-5 border-t border-current/10 pt-5">
              <p className="text-xs font-bold uppercase tracking-[.15em] opacity-65">
                答案解析
              </p>
              <p className="mt-2 whitespace-pre-line leading-7">
                {question.explanation}
              </p>
            </div>
            <Button className="mt-6 w-full sm:w-auto" onClick={onNext}>
              {index + 1 < total ? '下一题' : '查看练习结果'}
              <ArrowRight />
            </Button>
          </div>
        )}
      </article>
    </section>
  );
}
