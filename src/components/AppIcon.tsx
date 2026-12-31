import {
  AppWindow,
  BookOpen,
  Calendar,
  CheckSquare,
  Code2,
  Compass,
  Database,
  FileText,
  Globe,
  Layers,
  Mail,
  MessageSquare,
  Monitor,
  Newspaper,
  Terminal,
} from 'lucide-react';
import type { AppIconKey } from '../types/browser';

interface AppIconProps {
  name: AppIconKey;
  className?: string;
}

export function AppIcon({ name, className = 'w-4 h-4' }: AppIconProps) {
  switch (name) {
    case 'file-text':
      return <FileText className={className} />;
    case 'mail':
      return <Mail className={className} />;
    case 'newspaper':
      return <Newspaper className={className} />;
    case 'check-square':
      return <CheckSquare className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'book-open':
      return <BookOpen className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'message-square':
      return <MessageSquare className={className} />;
    case 'database':
      return <Database className={className} />;
    case 'monitor':
      return <Monitor className={className} />;
    case 'app-window':
      return <AppWindow className={className} />;
    case 'terminal':
      return <Terminal className={className} />;
    case 'globe':
    default:
      return <Globe className={className} />;
  }
}

export const APP_ICON_OPTIONS: { key: AppIconKey; label: string }[] = [
  { key: 'monitor', label: 'Aplikasi Desktop' },
  { key: 'app-window', label: 'Jendela Lokal' },
  { key: 'terminal', label: 'Terminal / CLI' },
  { key: 'globe', label: 'Web' },
  { key: 'file-text', label: 'Dokumen' },
  { key: 'mail', label: 'Surel' },
  { key: 'newspaper', label: 'Berita' },
  { key: 'check-square', label: 'Catatan' },
  { key: 'code', label: 'Kode' },
  { key: 'book-open', label: 'Buku' },
  { key: 'compass', label: 'Riset' },
  { key: 'layers', label: 'Ruang Kerja' },
  { key: 'calendar', label: 'Kalender' },
  { key: 'message-square', label: 'Diskusi' },
  { key: 'database', label: 'Data' },
];
