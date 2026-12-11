import { FileText } from 'lucide-react';
import s from './Shell.module.css';

export function Logo() {
  return (
    <div className={s.logo}>
      <FileText size={21} strokeWidth={1.7} />
    </div>
  );
}
