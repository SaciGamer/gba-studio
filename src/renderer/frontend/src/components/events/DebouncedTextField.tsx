import { Input } from 'antd';
import { useLayoutEffect, useRef } from 'react';
import useThrottledTextDraft from './useThrottledTextDraft';

type Props = {
  value: string;
  onCommit: (value: string) => string | void;
  onDraftChange?: (value: string | undefined) => void;
  multiline?: boolean;
  rows?: number;
  dir?: 'auto' | 'ltr' | 'rtl';
  'aria-label'?: string;
  disabled?: boolean;
  maxLength?: number;
  showCount?: any;
  placeholder?: string;
  style?: React.CSSProperties;
};

export default function DebouncedTextField({ value, onCommit, onDraftChange, multiline = false, rows, dir, ...inputProps }: Props) {
  const { draft, changeDraft, focus, blur } = useThrottledTextDraft(value, onCommit);
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  useLayoutEffect(() => () => { onDraftChangeRef.current?.(undefined); }, []);
  const common = {
    ...inputProps,
    dir,
    value: draft,
    onFocus: () => { focus(); onDraftChange?.(draft); },
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { changeDraft(event.target.value); onDraftChange?.(event.target.value); },
    onBlur: () => { blur(); onDraftChange?.(undefined); },
  };
  return multiline
    ? <Input.TextArea {...common} rows={rows} />
    : <Input {...common} />;
}
