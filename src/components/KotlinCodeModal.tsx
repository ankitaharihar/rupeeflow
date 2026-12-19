import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

import mainActivityKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/MainActivity.kt?raw';
import entityKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/data/ExpenseEntity.kt?raw';
import daoKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/data/ExpenseDao.kt?raw';
import dbKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/data/ExpenseDatabase.kt?raw';
import viewModelKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/ui/ExpenseViewModel.kt?raw';
import reportsKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/ui/ReportsScreen.kt?raw';
import addSheetKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/ui/AddExpenseSheet.kt?raw';
import settingsKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/ui/SettingsScreen.kt?raw';
import themeKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/ui/theme/Theme.kt?raw';
import formatCsvKt from '../../android/app/src/main/java/com/rupeeflow/expensetracker/util/FormatAndCsv.kt?raw';
import appGradle from '../../android/app/build.gradle.kts?raw';
import rootGradle from '../../android/build.gradle.kts?raw';
import settingsGradle from '../../android/settings.gradle.kts?raw';
import manifestXml from '../../android/app/src/main/AndroidManifest.xml?raw';

interface SourceFile {
  id: string;
  label: string;
  path: string;
  content: string;
}

const SOURCE_FILES: SourceFile[] = [
  { id: 'main', label: 'MainActivity.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/MainActivity.kt', content: mainActivityKt },
  { id: 'reports', label: 'ReportsScreen.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/ui/ReportsScreen.kt', content: reportsKt },
  { id: 'sheet', label: 'AddExpenseSheet.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/ui/AddExpenseSheet.kt', content: addSheetKt },
  { id: 'settings', label: 'SettingsScreen.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/ui/SettingsScreen.kt', content: settingsKt },
  { id: 'vm', label: 'ExpenseViewModel.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/ui/ExpenseViewModel.kt', content: viewModelKt },
  { id: 'entity', label: 'ExpenseEntity.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/data/ExpenseEntity.kt', content: entityKt },
  { id: 'dao', label: 'ExpenseDao.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/data/ExpenseDao.kt', content: daoKt },
  { id: 'db', label: 'ExpenseDatabase.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/data/ExpenseDatabase.kt', content: dbKt },
  { id: 'theme', label: 'Theme.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/ui/theme/Theme.kt', content: themeKt },
  { id: 'util', label: 'FormatAndCsv.kt', path: 'android/app/src/main/java/com/rupeeflow/expensetracker/util/FormatAndCsv.kt', content: formatCsvKt },
  { id: 'appgradle', label: 'app/build.gradle.kts', path: 'android/app/build.gradle.kts', content: appGradle },
  { id: 'rootgradle', label: 'build.gradle.kts', path: 'android/build.gradle.kts', content: rootGradle },
  { id: 'settingsgradle', label: 'settings.gradle.kts', path: 'android/settings.gradle.kts', content: settingsGradle },
  { id: 'manifest', label: 'AndroidManifest.xml', path: 'android/app/src/main/AndroidManifest.xml', content: manifestXml },
];

interface KotlinCodeModalProps {
  onClose: () => void;
}

export function KotlinCodeModal({ onClose }: KotlinCodeModalProps) {
  const [selectedId, setSelectedId] = useState(SOURCE_FILES[0].id);
  const [copied, setCopied] = useState(false);

  const current = SOURCE_FILES.find((f) => f.id === selectedId) ?? SOURCE_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(current.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Android Kotlin and Jetpack Compose source code"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl h-[86vh] rounded-3xl bg-white dark:bg-[#151D30] shadow-2xl flex flex-col overflow-hidden animate-modal-fade"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              Android Project — Kotlin + Jetpack Compose + Room
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
              {current.path}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="h-10 px-3.5 rounded-full bg-[#153E75] hover:bg-[#10305B] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied' : 'Copy file'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close code viewer"
              className="w-10 h-10 flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
          <nav
            aria-label="Android project files"
            className="sm:w-56 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-slate-800 overflow-x-auto sm:overflow-y-auto p-2 flex sm:flex-col gap-1 bg-slate-50 dark:bg-slate-900/40 hide-scrollbar"
          >
            {SOURCE_FILES.map((file) => {
              const active = file.id === selectedId;
              return (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(file.id);
                    setCopied(false);
                  }}
                  className={`px-3 py-2 rounded-xl text-left text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#153E75] text-white dark:bg-blue-500 dark:text-slate-950'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
                  }`}
                >
                  {file.label}
                </button>
              );
            })}
          </nav>

          <div className="flex-1 min-w-0 min-h-0 overflow-auto bg-[#0F172A] text-slate-100 p-4">
            <pre className="text-xs leading-relaxed font-mono whitespace-pre">
              <code>{current.content}</code>
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
