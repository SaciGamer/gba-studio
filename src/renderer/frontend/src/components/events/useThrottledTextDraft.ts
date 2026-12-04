import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Keep keystrokes local; publish only after typing pauses or the field blurs. */
export default function useThrottledTextDraft(value: string, onCommit: (value: string) => string | void, interval = 450) {
  const [draft, setDraft] = useState(value);
  const draftRef = useRef(value);
  const lastCommittedRef = useRef(value);
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const focusedRef = useRef(false);
  const onCommitRef = useRef(onCommit);
  const flushRef = useRef<() => void>(() => undefined);
  onCommitRef.current = onCommit;

  const flush = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = undefined;
    if (draftRef.current === lastCommittedRef.current) return;
    const committed = onCommitRef.current(draftRef.current) ?? draftRef.current;
    lastCommittedRef.current = committed;
    if (committed !== draftRef.current) {
      draftRef.current = committed;
      setDraft(committed);
    }
  };
  flushRef.current = flush;

  const changeDraft = (next: string) => {
    draftRef.current = next;
    setDraft(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => flushRef.current(), interval);
  };
  const focus = () => { focusedRef.current = true; };
  const blur = () => { flushRef.current(); focusedRef.current = false; };

  useEffect(() => {
    if (focusedRef.current) return;
    if (value === lastCommittedRef.current) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = undefined;
    draftRef.current = value;
    lastCommittedRef.current = value;
    setDraft(value);
  }, [value]);

  // Commit while this field still belongs to its original event. A passive
  // cleanup can run after the next trigger/actor has already been displayed.
  useLayoutEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (draftRef.current !== lastCommittedRef.current) {
      lastCommittedRef.current = onCommitRef.current(draftRef.current) ?? draftRef.current;
    }
  }, []);

  return { draft, changeDraft, flush, focus, blur };
}
