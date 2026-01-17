import { useEffect, useMemo, useState } from "react";
import { Link, Route, Routes, useNavigate, useParams } from "react-router-dom";
import { createStory, fetchStories, fetchStory, telegramAuth, audioUrl } from "./api";

const DURATION_OPTIONS = [
  { id: "free", label: "5 минут (Free)" },
  { id: "premium", label: "20 минут (Premium)" }
];
const AGE_OPTIONS = ["3-5", "6-8", "9-12"];
const STYLE_OPTIONS = ["Смешная", "Приключение", "Спокойная", "Загадка", "Сказка"];
const ENDING_OPTIONS = ["Счастливая", "Открытая", "Сюрприз", "Урок"];

const THEME_CHIPS = ["Космос", "Лесные животные", "Подводные приключения", "Драконы", "Роботы"];

type AuthState = {
  token: string;
  premiumUntil?: string;
};

function useAuth() {
  const [state, setState] = useState<AuthState | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem("session");
    if (stored) {
      setState(JSON.parse(stored));
      setLoading(false);
      return;
    }

    const initData = window.Telegram?.WebApp?.initData;
    if (!initData) {
      setLoading(false);
      return;
    }

    telegramAuth(initData)
      .then((data) => {
        const next = { token: data.token, premiumUntil: data.premiumUntil };
        localStorage.setItem("session", JSON.stringify(next));
        setState(next);
      })
      .catch(() => {
        setState(null);
      })
      .finally(() => setLoading(false));
  }, []);

  return { state, loading, setState };
}

function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-2xl px-5 py-6">
        <header className="flex items-center justify-between">
          <Link to="/" className="text-lg font-semibold">Сказки</Link>
          <nav className="flex gap-3 text-sm">
            <Link to="/create" className="hover:text-indigo-300">Создать</Link>
            <Link to="/library" className="hover:text-indigo-300">Библиотека</Link>
          </nav>
        </header>
        <main className="mt-6">{children}</main>
      </div>
    </div>
  );
}

function PremiumBanner({ premiumUntil }: { premiumUntil?: string }) {
  if (premiumUntil) {
    return (
      <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm">
        Premium активен до {new Date(premiumUntil).toLocaleDateString("ru-RU")}.
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-indigo-500/40 bg-indigo-500/10 p-4 text-sm flex items-center justify-between">
      <div>
        Премиум даёт 20 минут сказки и больше генераций.
      </div>
      <Link to="/premium" className="text-indigo-300 underline">Улучшить</Link>
    </div>
  );
}

function Home() {
  return (
    <Layout>
      <h1 className="text-2xl font-semibold">Создай новую сказку</h1>
      <p className="mt-2 text-sm text-slate-300">Пошаговый мастер поможет сделать историю для ребёнка.</p>
      <div className="mt-6 flex gap-3">
        <Link to="/create" className="rounded-lg bg-indigo-500 px-4 py-2 text-white">Начать</Link>
        <Link to="/library" className="rounded-lg border border-slate-700 px-4 py-2">Библиотека</Link>
      </div>
    </Layout>
  );
}

function CreateWizard({ token, premiumUntil }: { token: string; premiumUntil?: string }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [theme, setTheme] = useState("");
  const [ageGroup, setAgeGroup] = useState(AGE_OPTIONS[0]);
  const [style, setStyle] = useState(STYLE_OPTIONS[0]);
  const [duration, setDuration] = useState("free");
  const [narrator, setNarrator] = useState("klaus");
  const [moral, setMoral] = useState("");
  const [ending, setEnding] = useState(ENDING_OPTIONS[0]);
  const [loading, setLoading] = useState(false);

  const canUsePremium = Boolean(premiumUntil && new Date(premiumUntil) > new Date());

  const create = async () => {
    setLoading(true);
    try {
      const payload = {
        theme,
        ageGroup,
        style,
        duration: duration === "premium" ? "premium" : "free",
        narrator,
        moral,
        ending
      };
      const story = await createStory(token, payload);
      navigate(`/story/${story.id}`);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Ошибка создания");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <PremiumBanner premiumUntil={premiumUntil} />
      <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex justify-between text-xs uppercase text-slate-400">
          <span>Шаг {step} из 3</span>
        </div>
        {step === 1 && (
          <div className="mt-4">
            <h2 className="text-xl font-semibold">Выберите тему</h2>
            <input
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
              placeholder="Например: волшебный лес"
              className="mt-3 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {THEME_CHIPS.map((chip) => (
                <button
                  key={chip}
                  onClick={() => setTheme(chip)}
                  className="rounded-full border border-slate-700 px-3 py-1 text-xs hover:border-indigo-400"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-4 space-y-4">
            <div>
              <h2 className="text-xl font-semibold">Возраст</h2>
              <div className="mt-2 flex gap-2">
                {AGE_OPTIONS.map((option) => (
                  <button
                    key={option}
                    onClick={() => setAgeGroup(option)}
                    className={`rounded-full px-3 py-1 text-sm ${ageGroup === option ? "bg-indigo-500" : "border border-slate-700"}`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h2 className="text-xl font-semibold">Стиль</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {STYLE_OPTIONS.map((option) => (
                  <button
                    key={option}
                    onClick={() => setStyle(option)}
                    className={`rounded-full px-3 py-1 text-sm ${style === option ? "bg-indigo-500" : "border border-slate-700"}`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h2 className="text-xl font-semibold">Длительность</h2>
              <div className="mt-2 flex flex-col gap-2">
                {DURATION_OPTIONS.map((option) => {
                  const disabled = option.id === "premium" && !canUsePremium;
                  return (
                    <button
                      key={option.id}
                      onClick={() => !disabled && setDuration(option.id)}
                      className={`rounded-lg px-3 py-2 text-sm text-left ${
                        duration === option.id ? "bg-indigo-500" : "border border-slate-700"
                      } ${disabled ? "opacity-50" : ""}`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-4 space-y-4">
            <div>
              <h2 className="text-xl font-semibold">Рассказчик</h2>
              <div className="mt-2 flex gap-2">
                {["klaus", "cooper"].map((option) => (
                  <button
                    key={option}
                    onClick={() => setNarrator(option)}
                    className={`rounded-full px-3 py-1 text-sm ${narrator === option ? "bg-indigo-500" : "border border-slate-700"}`}
                  >
                    {option === "klaus" ? "Клаус" : "Купер"}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h2 className="text-xl font-semibold">Мораль (опционально)</h2>
              <input
                value={moral}
                onChange={(event) => setMoral(event.target.value)}
                placeholder="Например: дружба важнее всего"
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <h2 className="text-xl font-semibold">Концовка</h2>
              <select
                value={ending}
                onChange={(event) => setEnding(event.target.value)}
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              >
                {ENDING_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={create}
              disabled={!theme || loading}
              className="w-full rounded-lg bg-indigo-500 px-4 py-3 text-white disabled:opacity-60"
            >
              {loading ? "Создаём..." : "Создать сказку"}
            </button>
          </div>
        )}

        <div className="mt-6 flex justify-between">
          <button
            onClick={() => setStep((prev) => Math.max(prev - 1, 1))}
            className="text-sm text-slate-400"
            disabled={step === 1}
          >
            Назад
          </button>
          <button
            onClick={() => setStep((prev) => Math.min(prev + 1, 3))}
            className="text-sm text-slate-200"
            disabled={step === 3 || (step === 1 && !theme)}
          >
            Далее
          </button>
        </div>
      </div>
    </Layout>
  );
}

function Library({ token }: { token: string }) {
  const [stories, setStories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStories(token)
      .then((data) => setStories(data))
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <Layout>
      <h1 className="text-xl font-semibold">Последние сказки</h1>
      <div className="mt-4 space-y-3">
        {loading && <div className="text-sm text-slate-400">Загрузка...</div>}
        {!loading && stories.length === 0 && (
          <div className="text-sm text-slate-400">Пока нет историй.</div>
        )}
        {stories.map((story) => (
          <Link
            key={story.id}
            to={`/story/${story.id}`}
            className="block rounded-lg border border-slate-800 bg-slate-900/60 p-4"
          >
            <div className="text-sm text-slate-400">{new Date(story.createdAt).toLocaleString("ru-RU")}</div>
            <div className="font-semibold">{story.theme}</div>
            <div className="text-xs text-slate-500">{story.status}</div>
          </Link>
        ))}
      </div>
    </Layout>
  );
}

function StoryView({ token }: { token: string }) {
  const navigate = useNavigate();
  const params = useParams();
  const storyId = params.id || "";
  const [story, setStory] = useState<any | null>(null);
  const [statusText, setStatusText] = useState("");

  useEffect(() => {
    let timer: number | undefined;

    const load = async () => {
      try {
        const data = await fetchStory(token, storyId);
        setStory(data);
        if (data.status === "generating_text") {
          setStatusText("Генерируем текст...");
        } else if (data.status === "generating_audio") {
          setStatusText("Создаём аудио... (~30 сек)");
        } else if (data.status === "error") {
          setStatusText(data.errorMessage || "Ошибка");
        }

        if (data.status === "generating_text" || data.status === "generating_audio") {
          timer = window.setTimeout(load, 2000);
        }
      } catch (error) {
        setStatusText("Не удалось загрузить историю");
      }
    };

    load();
    return () => timer && window.clearTimeout(timer);
  }, [token, storyId]);

  if (!story) {
    return (
      <Layout>
        <div className="text-sm text-slate-400">{statusText || "Загрузка..."}</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <button onClick={() => navigate(-1)} className="text-xs text-slate-400">← назад</button>
      <h1 className="mt-2 text-2xl font-semibold">{story.theme}</h1>
      {story.status !== "ready" && (
        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm">
          {statusText}
        </div>
      )}
      {story.status === "ready" && (
        <div className="mt-4 space-y-4">
          <audio controls className="w-full">
            <source src={audioUrl(story.id)} />
          </audio>
          <a
            href={audioUrl(story.id)}
            className="inline-flex rounded-lg border border-slate-700 px-3 py-2 text-sm"
          >
            Скачать MP3
          </a>
          <div className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-900/60 p-4 text-sm">
            {story.text}
          </div>
        </div>
      )}
    </Layout>
  );
}

function PremiumSoon() {
  return (
    <Layout>
      <h1 className="text-xl font-semibold">Premium скоро</h1>
      <p className="mt-2 text-sm text-slate-300">
        Чтобы получить премиум в MVP, попросите администратора добавить вас командой:
        <span className="block mt-2 rounded bg-slate-900/60 p-2 text-xs">/admin_premium &lt;telegramId&gt; &lt;days&gt;</span>
      </p>
    </Layout>
  );
}

export default function App() {
  const { state, loading } = useAuth();
  const ready = useMemo(() => !loading && state?.token, [loading, state]);

  if (loading) {
    return (
      <Layout>
        <div className="text-sm text-slate-400">Авторизация...</div>
      </Layout>
    );
  }

  if (!ready) {
    return (
      <Layout>
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          Откройте приложение внутри Telegram, чтобы продолжить.
        </div>
      </Layout>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/create" element={<CreateWizard token={state!.token} premiumUntil={state?.premiumUntil} />} />
      <Route path="/library" element={<Library token={state!.token} />} />
      <Route path="/story/:id" element={<StoryView token={state!.token} />} />
      <Route path="/premium" element={<PremiumSoon />} />
    </Routes>
  );
}
