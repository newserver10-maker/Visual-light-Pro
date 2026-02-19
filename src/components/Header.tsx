import { Settings, Globe } from 'lucide-react';
import { translations, Language } from '../i18n/locales';

interface HeaderProps {
  lang: Language;
  setLang: (lang: Language) => void;
  onOpenSettings: () => void;
}

export default function Header({ lang, setLang, onOpenSettings }: HeaderProps) {
  const t = translations[lang];

  return (
    <header className="h-16 border-b border-zinc-800 bg-zinc-950/50 backdrop-blur-md flex items-center justify-between px-6 sticky top-0 z-40">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
          <span className="font-bold text-white text-lg">A</span>
        </div>
        <h1 className="text-lg font-semibold text-zinc-100 tracking-tight">
          {t.title}
        </h1>
      </div>

      <div className="flex items-center gap-4">
        <button
          onClick={() => setLang(lang === 'en' ? 'kr' : 'en')}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-400 hover:text-white hover:border-zinc-700 transition-all"
        >
          <Globe size={14} />
          <span>{lang === 'en' ? 'KR' : 'EN'}</span>
        </button>

        <button
          onClick={onOpenSettings}
          className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
          title={t.settings}
        >
          <Settings size={20} />
        </button>
      </div>
    </header>
  );
}
