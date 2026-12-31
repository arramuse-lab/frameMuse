import {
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
  Newspaper,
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
    case 'globe':
    default:
      return <Globe className={className} />;
  }
}

export const APP_ICON_OPTIONS: { key: AppIconKey; label: string }[] = [
  { key: 'file-text', label: 'Dokumen' },
  { key: 'mail', label: 'Surel' },
  { key: 'newspaper', label: 'Berita' },
  { key: 'check-square', label: 'Catatan' },
  { key: 'globe', label: 'Web' },
  { key: 'code', label: 'Kode' },
  { key: 'book-open', label: 'Buku' },
  { key: 'compass', label: 'Riset' },
  { key: 'layers', label: 'Ruang Kerja' },
  { key: 'calendar', label: 'Kalender' },
  { key: 'message-square', label: 'Diskusi' },
  { key: 'database', label: 'Data' },
];
