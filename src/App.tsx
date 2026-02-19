import { useState } from 'react';
import Header from './components/Header';
import Editor from './components/Editor';
import SettingsModal from './components/SettingsModal';
import { Language } from './i18n/locales';

export default function App() {
  const [lang, setLang] = useState<Language>('kr');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans selection:bg-indigo-500/30">
      <Header 
        lang={lang} 
        setLang={setLang} 
        onOpenSettings={() => setIsSettingsOpen(true)} 
      />
      
      <main>
        <Editor lang={lang} />
      </main>

      <SettingsModal 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)} 
        lang={lang} 
      />
    </div>
  );
}
