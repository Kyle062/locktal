import { useCallback, useEffect, useRef } from "react";

const BOTTOM_THRESHOLD = 80;

// Keeps a chat scrolled to the newest message while the reader is already at
// the bottom, and leaves their position alone when they scroll up to read.
export default function useStickToBottom(dependency) {
  const endRef = useRef(null);
  const scrollerRef = useRef(null);
  const pinnedRef = useRef(true);

  useEffect(() => {
    const scroller = endRef.current?.closest(".ws-body");
    if (!scroller) return undefined;

    scrollerRef.current = scroller;

    function handleScroll() {
      pinnedRef.current =
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <
        BOTTOM_THRESHOLD;
    }

    handleScroll();
    scroller.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      scroller.removeEventListener("scroll", handleScroll);
      scrollerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !pinnedRef.current) return;

    scroller.scrollTop = scroller.scrollHeight;
  }, [dependency]);

  const pinToBottom = useCallback(() => {
    pinnedRef.current = true;

    const scroller = scrollerRef.current;
    if (!scroller) return;

    scroller.scrollTop = scroller.scrollHeight;
  }, []);

  return { endRef, pinToBottom };
}
